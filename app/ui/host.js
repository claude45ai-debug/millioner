const PRIZES = [1000, 2000, 3000, 5000, 10000, 15000, 25000, 35000, 50000, 100000, 150000, 200000, 400000, 700000, 1000000];
const SAFE = [5, 10]; // несгораемые вопросы
const $ = id => document.getElementById(id);
let questions = DEFAULT_QUESTIONS, s, board, cam, pc, remoteCam, timerId, send = () => {};
const cams = { player: { r: 0, m: false }, host: { r: 0, m: false } };
let lost = 0, soundId = 0, volume = 0.7;
// Два канала: music (длинные, по одному) и fx (короткие, поверх). Звук едет в state, поэтому играет у обоих.
const music = (name, loop = false) => { s.music = { name, loop, id: Date.now() + '-' + ++soundId }; };
const fx = name => { s.fx = { name, id: Date.now() + '-' + ++soundId }; };
const background = () => music(s.index >= 10 ? 'bg_big' : 'bg', true);
const MANUAL = { welcome: 'Приветствие игрока', rules: 'Объяснение правил', rules_end: 'Правила объяснены', start: 'Начало игры',
  first_question: 'Итак, первый вопрос', clock: 'Часы (игрок думает)', accepted: 'Ответ принят на рассмотрение',
  accepted_host: 'Ответ принят, говорит ведущий', intrigue: 'Интрига перед ответом' };

function newGame() {
  clearInterval(timerId);
  s = { hostName: params.get('name'), playerName: s ? s.playerName : 'Игрок', index: 0, used: [false, false, false, false], win: 0 };
  setQuestion(0);
  music(null); update();
}
function setQuestion(i) {
  clearInterval(timerId);
  const q = questions[i];
  Object.assign(s, { index: i, number: i + 1, stake: PRIZES[i], circle: 'number', question: q.q, answers: q.answers,
    shown: false, selected: null, correct: null, wrong: [], hidden: [], heart: false, status: '', timer: 0, result: null });
  update();
}

function update() {
  const q = questions[s.index], playing = s.result === null && s.shown;
  s.volume = volume;
  s.cams = cams;
  orient($('playerCam'), cams.player);
  orient($('hostCam'), cams.host);
  if (cam && $('hostCam').srcObject !== cam) $('hostCam').srcObject = cam;
  $('title').textContent = `Вопрос ${s.number}: на кону ${money(s.stake)} · выигрыш ${money(s.win)}`;
  $('q').textContent = s.question;
  document.querySelectorAll('.ans button').forEach((b, i) => {
    b.textContent = 'ABCD'[i] + ') ' + s.answers[i];
    b.className = (i === q.correct ? 'correct ' : '') + (s.selected === i ? 'sel' : '');
    b.disabled = !playing || s.hidden.includes(i) || s.wrong.includes(i);
  });
  $('reveal').disabled = !playing || s.selected === null;
  $('next').disabled = s.result !== 'right' || s.index === 14;
  $('show').disabled = s.shown || s.result !== null;
  $('take').disabled = !(playing || (s.result === 'right' && s.index < 14));
  ['fifty', 'hall', 'call', 'heart'].forEach((id, i) => $(id).disabled = !playing || s.used[i]);
  $('pickup').disabled = !playing || !s.used[2] || s.timer > 0;
  $('stopTimer').disabled = !playing || !(s.timer > 0 || s.music?.name === 'calling');
  $('info').textContent = s.status;
  // Верный ответ не попадает в state до открытия, поэтому игрок не может его подсмотреть
  // Пока вопрос не открыт, игрок и эфир его не получают
  const view = s.shown ? s : { ...s, question: '', answers: [] };
  playSounds(view);
  send({ type: 'state', state: view });
  if (board && !board.closed && board.document.querySelector('#stage')) {
    renderBoard(board.document, view);
    const vp = board.document.querySelector('#camPlayer video'), vh = board.document.querySelector('#camHost video');
    if (remoteCam && vp.srcObject !== remoteCam) vp.srcObject = remoteCam;
    if (cam && vh.srcObject !== cam) vh.srcObject = cam;
  }
}

document.querySelectorAll('.ans button').forEach((b, i) => b.onclick = () => { if (s.selected !== i) { s.selected = i; music('lock'); } update(); });
$('reveal').onclick = () => {
  const right = questions[s.index].correct, pick = s.selected;
  clearInterval(timerId); s.timer = 0;
  if (pick === right) {
    Object.assign(s, { correct: right, result: 'right', win: s.stake, circle: 'stake', status: `Верно! Ваш выигрыш — ${money(s.stake)}` });
    music(s.index === 14 ? 'win' : s.index === 0 ? 'correct_first' : 'correct');
  } else if (s.heart) {
    s.wrong.push(pick); Object.assign(s, { selected: null, heart: false, status: 'Неверно, но ♥ даёт ещё одну попытку' });
    fx(Math.random() < 0.5 ? 'wrong1' : 'wrong2'); background();
  } else {
    const safe = SAFE.filter(n => n <= s.index).pop();
    s.wrong.push(pick);
    Object.assign(s, { correct: right, result: 'lost', win: safe ? PRIZES[safe - 1] : 0 });
    s.status = `Неверно. Игра окончена, выигрыш — ${money(s.win)}`;
    music(Math.random() < 0.5 ? 'wrong1' : 'wrong2');
  }
  update();
};
$('next').onclick = () => { setQuestion(s.index + 1); music('next'); update(); };
$('show').onclick = () => { s.shown = true; background(); update(); };
$('take').onclick = () => { clearInterval(timerId); Object.assign(s, { result: 'taken', timer: 0, status: `Игрок забирает ${money(s.win)}` }); music('leave'); update(); };
$('reset').onclick = () => { if (confirm('Начать новую игру?')) newGame(); };
// 50:50: остаются верный и один случайный неверный
$('fifty').onclick = () => {
  const right = questions[s.index].correct;
  const wrong = [0, 1, 2, 3].filter(i => i !== right && !s.wrong.includes(i));
  const keep = wrong[Math.floor(Math.random() * wrong.length)];
  s.hidden = [0, 1, 2, 3].filter(i => i !== right && i !== keep);
  s.used[0] = true;
  if (s.hidden.includes(s.selected)) s.selected = null;
  fx('fifty');
  update();
};
$('hall').onclick = () => { s.used[1] = true; s.status = 'Помощь зала'; update(); };
$('call').onclick = () => { s.used[2] = true; s.status = 'Звоните другу!'; music('calling', true); update(); };
$('pickup').onclick = () => {
  clearInterval(timerId);
  const end = Date.now() + 30000;
  s.timer = 30; music('clock', true); update();
  timerId = setInterval(() => {
    s.timer = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    if (!s.timer) { clearInterval(timerId); s.status = 'Время звонка вышло'; music('lock'); }
    update();
  }, 500);
};
$('stopTimer').onclick = () => { clearInterval(timerId); s.timer = 0; s.status = 'Звонок окончен'; background(); update(); };
$('heart').onclick = () => { s.used[3] = true; s.heart = true; s.status = 'Право на ошибку включено'; update(); };

for (const [name, label] of Object.entries(MANUAL)) {
  const b = document.createElement('button');
  b.textContent = '▶ ' + label;
  b.onclick = () => { music(name); update(); };
  $('sounds').append(b);
}
$('stopSound').onclick = () => { music(null); update(); };
$('volume').oninput = e => { volume = Number(e.target.value); update(); };

document.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => {
  const c = cams[b.dataset.cam];
  if (b.dataset.act === 'turn') c.r = (c.r + 90) % 360;
  else c.m = !c.m;
  update();
});

$('openBoard').onclick = () => { board = window.open('board.html', 'board'); setTimeout(update, 500); setTimeout(update, 1500); };
$('file').onchange = async e => {
  try {
    const list = JSON.parse(await e.target.files[0].text());
    const ok = Array.isArray(list) && list.length === 15 && list.every(x => typeof x.q === 'string' && Array.isArray(x.answers) && x.answers.length === 4 && [0, 1, 2, 3].includes(x.correct));
    if (!ok) throw new Error('нужно ровно 15 вопросов: q, answers (4 штуки), correct (0–3)');
    questions = list; s = null; newGame();
  } catch (err) { alert('Файл не подошёл: ' + err.message); }
};

function alarm(text) {
  $('alarmText').textContent = text;
  $('alarm').hidden = false;
  window.api.flash();
  const a = new AudioContext(), o = a.createOscillator();
  o.connect(a.destination); o.start(); o.stop(a.currentTime + 0.6); o.onended = () => a.close();
}
$('alarmOk').onclick = () => $('alarm').hidden = true;

async function call() {
  if (pc) pc.close();
  const peer = pc = new RTCPeerConnection(ICE);
  remoteCam = new MediaStream();
  const audio = cam.getAudioTracks()[0], video = cam.getVideoTracks()[0];
  const slots = [
    peer.addTransceiver(audio || 'audio', { direction: 'sendrecv' }),
    peer.addTransceiver(video || 'video', { direction: 'sendrecv' }),
    peer.addTransceiver('video', { direction: 'recvonly' })
  ];
  peer.onicecandidate = e => e.candidate && send({ type: 'ice', candidate: e.candidate });
  peer.ontrack = e => {
    if (e.transceiver === slots[2]) { $('playerScreen').srcObject = new MediaStream([e.track]); return; }
    // Звук играем отдельно: без камеры пустая видеодорожка блокирует весь плеер
    if (e.track.kind === 'audio') $('playerVoice').srcObject = new MediaStream([e.track]);
    else { remoteCam.addTrack(e.track); $('playerCam').srcObject = remoteCam; }
    update();
  };
  await peer.setLocalDescription(await peer.createOffer());
  send({ type: 'offer', sdp: peer.localDescription });
}

function onMessage(m) {
  if (m.type === 'error') alert(m.text);
  if (m.type === 'peer') {
    if (m.online) { $('online').textContent = 'Игрок подключён'; call(); update(); }
    else {
      if ($('online').textContent === 'Игрок подключён') alarm('Игрок отключился!');
      $('online').textContent = m.server ? 'Нет связи с сервером' : 'Игрок не подключён';
    }
  }
  if (m.type === 'answer' && pc) pc.setRemoteDescription(m.sdp);
  if (m.type === 'ice' && pc) pc.addIceCandidate(m.candidate).catch(() => {});
  if (m.type === 'hello') { s.playerName = String(m.name).slice(0, 20); update(); }
  if (m.type === 'guard') {
    if (m.kind === 'blur' || m.kind === 'close') { lost++; alarm(m.kind === 'blur' ? 'Игрок вышел из окна игры!' : 'Игрок пытается закрыть игру!'); }
    if (m.displays > 1) alarm(`У игрока мониторов: ${m.displays}`);
    $('guardText').textContent = `Выходов из игры: ${lost} · мониторов: ${m.displays}`;
  }
}

(async () => {
  cam = await localMedia();
  s = null; newGame();
  send = connect('host', onMessage);
})();
