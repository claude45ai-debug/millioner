let pc, cam, screenStream, state, guard = null;
const frame = document.getElementById('frame');
const doc = () => frame.contentDocument;
const note = text => { doc().querySelector('#status').textContent = text; };
let send = () => {};

function paint() {
  if (!state) return;
  renderBoard(doc(), state);
  playSounds(state);
}

async function onMessage(m) {
  if (m.type === 'error') note(m.text);
  if (m.type === 'peer') {
    if (!m.online) { if (pc) pc.close(); pc = null; note(m.server ? 'Нет связи с сервером…' : 'Ждём ведущего…'); }
    else { send({ type: 'hello', name: params.get('name') }); if (guard) send(guard); }
  }
  if (m.type === 'state') { state = m.state; paint(); }
  if (m.type === 'offer') {
    if (pc) pc.close();
    const peer = pc = new RTCPeerConnection(ICE);
    const remote = new MediaStream();
    peer.onicecandidate = e => e.candidate && send({ type: 'ice', candidate: e.candidate });
    peer.ontrack = e => {
      if (e.track.kind === 'audio') { document.getElementById('voice').srcObject = new MediaStream([e.track]); return; }
      remote.addTrack(e.track);
      doc().querySelector('#camHost video').srcObject = remote;
    };
    await peer.setRemoteDescription(m.sdp);
    const tracks = [cam.getAudioTracks()[0], cam.getVideoTracks()[0], screenStream && screenStream.getVideoTracks()[0]];
    for (const [i, t] of peer.getTransceivers().entries()) {
      t.direction = i < 2 ? 'sendrecv' : 'sendonly';
      if (tracks[i]) await t.sender.replaceTrack(tracks[i]);
    }
    await peer.setLocalDescription(await peer.createAnswer());
    send({ type: 'answer', sdp: peer.localDescription });
  }
  if (m.type === 'ice' && pc) pc.addIceCandidate(m.candidate).catch(() => {});
}

frame.addEventListener('load', start, { once: true });
if (doc() && doc().readyState === 'complete' && doc().querySelector('#stage')) start();

let started = false;
async function start() {
  if (started) return;
  started = true;
  cam = await localMedia();
  try { screenStream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false }); }
  catch { screenStream = null; }
  doc().querySelector('#camPlayer video').srcObject = cam;
  send = connect('player', onMessage);
  window.api.onGuard(g => { guard = { type: 'guard', ...g }; send(guard); });
  window.api.playerMode();
}
