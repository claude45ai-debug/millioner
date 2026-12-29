// Общее для ведущего и игрока
const params = new URLSearchParams(location.search);
const money = n => n.toLocaleString('ru-RU') + ' ₽';

function renderBoard(doc, s) {
  const $ = q => doc.querySelector(q);
  $('#camHost span').textContent = s.hostName;
  $('#camPlayer span').textContent = s.playerName;
  $('#win i').textContent = money(s.win);
  $('#label').textContent = s.circle === 'stake' ? 'НА КОНУ' : 'ВОПРОС';
  $('#value').textContent = s.circle === 'stake' ? money(s.stake) : s.number;
  $('#status').textContent = s.timer > 0 ? `Звонок другу: ${s.timer} сек` : s.status;
  doc.querySelectorAll('#lines b').forEach((b, i) => {
    b.className = i === 3 && s.heart ? 'on' : s.used[i] ? 'used' : '';
  });
  $('#question').textContent = s.question;
  doc.querySelectorAll('#answers div').forEach((d, i) => {
    d.textContent = s.answers[i] ? 'ABCD'[i] + '   ' + s.answers[i] : '';
    d.className = 'hex ' + (s.correct === i ? 'correct' : s.wrong.includes(i) ? 'wrong' : s.hidden.includes(i) ? 'gone' : s.selected === i ? 'sel' : '');
  });
}

const players = { music: new Audio(), fx: new Audio() }, played = {};
function playSounds(s) {
  for (const [channel, audio] of Object.entries(players)) {
    audio.volume = s.volume ?? 0.7;
    const cue = s[channel];
    if (!cue || played[channel] === cue.id) continue;
    played[channel] = cue.id;
    audio.pause();
    if (!cue.name) continue;
    audio.src = 'sounds/' + cue.name + '.mp3';
    audio.loop = !!cue.loop;
    audio.play().catch(() => {});
  }
}

function connect(role, onMessage) {
  let ws, stopped = false;
  const send = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  (function open() {
    ws = new WebSocket(params.get('server'));
    ws.onopen = () => send({ type: 'join', room: params.get('room'), role });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'error') stopped = true; onMessage(m); };
    ws.onclose = () => { onMessage({ type: 'peer', online: false, server: true }); if (!stopped) setTimeout(open, 3000); };
  })();
  setInterval(() => send({ type: 'ping' }), 25000);
  return send;
}

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

async function localMedia() {
  const audio = { echoCancellation: true }, video = { width: 640 };
  // Камеры может не быть (или она занята): тогда берём хотя бы микрофон
  for (const want of [{ audio, video }, { audio }, { video }]) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(want);
      if (!want.audio) alert('Микрофон не найден, вас не будет слышно');
      return stream;
    } catch (e) { console.warn(e.name, e.message); }
  }
  alert('Не найдены ни микрофон, ни камера');
  return new MediaStream();
}
