// Общее для ведущего и игрока
const params = new URLSearchParams(location.search);
const money = n => n.toLocaleString('ru-RU') + ' ₽';

// Меняет текст и плавно показывает новый
function setText(el, text, delay = 0) {
  if (el.textContent === text) return;
  el.textContent = text;
  if (text) el.animate([{ opacity: 0, transform: 'translateY(.4em)' }, { opacity: 1, transform: 'none' }], { duration: 500, delay, easing: 'ease-out', fill: 'backwards' });
}

// Круг: 8 секунд показывает вопрос или сумму, 4 секунды логотип
function spinCircle(doc, key) {
  const card = doc.querySelector('#card');
  if (card.dataset.key !== key) { card.dataset.key = key; card.dataset.since = Date.now(); card.classList.remove('flip'); }
  if (!card.dataset.timer) card.dataset.timer = setInterval(() => card.classList.toggle('flip', (Date.now() - card.dataset.since) % 12000 > 8000), 500);
}

// Поворот по 90° и зеркало. Боком ширина и высота видео меняются местами (cqw/cqh — размеры рамки)
function orient(video, o = { r: 0, m: false }) {
  const side = o.r % 180 !== 0;
  Object.assign(video.style, {
    position: 'absolute', left: '50%', top: '50%',
    width: side ? '100cqh' : '100%', height: side ? '100cqw' : '100%',
    transform: `translate(-50%, -50%) scaleX(${o.m ? -1 : 1}) rotate(${o.r}deg)`
  });
}

function renderBoard(doc, s) {
  const $ = q => doc.querySelector(q);
  $('#camHost span').textContent = s.hostName;
  $('#camPlayer span').textContent = s.playerName;
  orient($('#camHost video'), s.cams?.host);
  orient($('#camPlayer video'), s.cams?.player);
  setText($('#win i'), money(s.win));
  setText($('#label'), s.circle === 'stake' ? 'НА КОНУ' : 'ВОПРОС');
  setText($('#value'), String(s.circle === 'stake' ? money(s.stake) : s.number));
  spinCircle(doc, s.circle + s.number);
  if (s.timer > 0) $('#status').textContent = `Звонок другу: ${s.timer} сек`;
  else setText($('#status'), s.status);
  doc.querySelectorAll('#lines b').forEach((b, i) => {
    b.className = i === 3 && s.heart ? 'on' : s.used[i] ? 'used' : '';
  });
  setText($('#question'), s.question);
  doc.querySelectorAll('#answers div').forEach((d, i) => {
    setText(d, s.answers[i] && !s.hidden.includes(i) ? 'ABCD'[i] + '   ' + s.answers[i] : '', 250 + i * 180);
    d.className = 'hex ' + (s.correct === i ? 'correct' : s.wrong.includes(i) ? 'wrong' : s.selected === i ? 'sel' : '');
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
