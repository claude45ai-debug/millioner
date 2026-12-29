"""Сервер-посредник: соединяет ведущего и игрока по коду комнаты. Без сторонних библиотек."""
import asyncio, base64, hashlib, json, os, struct

rooms = {}  # код комнаты -> {"host": writer, "player": writer}
MAX = 1_000_000


def frame(data: bytes, op=1) -> bytes:
    n = len(data)
    if n < 126:
        head = bytes([0x80 | op, n])
    elif n < 65536:
        head = bytes([0x80 | op, 126]) + struct.pack(">H", n)
    else:
        head = bytes([0x80 | op, 127]) + struct.pack(">Q", n)
    return head + data


def send(w, obj):
    if w and not w.is_closing():
        w.write(frame(json.dumps(obj).encode()))


async def read_message(r, w):
    buf = b""
    while True:
        b1, b2 = await r.readexactly(2)
        op, n = b1 & 0x0F, b2 & 0x7F
        if n == 126:
            n = struct.unpack(">H", await r.readexactly(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", await r.readexactly(8))[0]
        if n + len(buf) > MAX or not b2 & 0x80:
            return None
        mask = await r.readexactly(4)
        data = bytes(c ^ mask[i % 4] for i, c in enumerate(await r.readexactly(n)))
        if op == 8:
            return None
        if op == 9:
            w.write(frame(data, 10))
            continue
        if op == 10:
            continue
        buf += data
        if b1 & 0x80:
            return buf.decode()


async def handle(r, w):
    room = role = None
    try:
        lines = (await r.readuntil(b"\r\n\r\n")).decode("latin1").split("\r\n")
        headers = {k.lower(): v.strip() for k, _, v in (l.partition(":") for l in lines[1:])}
        key = headers.get("sec-websocket-key")
        if not key:  # проверка «живой ли сервер» от Render
            w.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok")
            return
        acc = base64.b64encode(hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest())
        w.write(b"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                b"Sec-WebSocket-Accept: " + acc + b"\r\n\r\n")
        hello = json.loads(await read_message(r, w) or "{}")
        code, want = str(hello.get("room", ""))[:40], hello.get("role")
        if hello.get("type") != "join" or not code or want not in ("host", "player"):
            return
        if want in rooms.get(code, {}):
            send(w, {"type": "error", "text": "Эта роль в комнате уже занята"})
            return
        room, role = code, want
        peers = rooms.setdefault(room, {})
        peers[role] = w
        other = "player" if role == "host" else "host"
        if other in peers:
            send(w, {"type": "peer", "online": True})
            send(peers[other], {"type": "peer", "online": True})
        while (text := await read_message(r, w)) is not None:
            target = rooms[room].get(other)
            if target and not target.is_closing():
                target.write(frame(text.encode()))
                await target.drain()
    except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, ConnectionError, ValueError):
        pass
    finally:
        if room:
            peers = rooms.get(room, {})
            peers.pop(role, None)
            for p in peers.values():
                send(p, {"type": "peer", "online": False})
            if not peers:
                rooms.pop(room, None)
        w.close()


async def main():
    server = await asyncio.start_server(handle, "0.0.0.0", int(os.environ.get("PORT", 8765)))
    async with server:
        await server.serve_forever()


asyncio.run(main())
