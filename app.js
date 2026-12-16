'use strict';
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const DAY = 864e5, IVL = [1, 5, 25, 120, 730];
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

// ---------- état (localStorage) ----------
let S = {xp: 0, streak: 0, last: 0, done: {}, srs: {}};
const save = () => { try { localStorage.setItem('zeri1', JSON.stringify(S)); } catch (e) {} };
try { Object.assign(S, JSON.parse(localStorage.getItem('zeri1') || '{}')); } catch (e) {}

// ---------- audio pré-généré (voix neuronales) ----------
let IDX = {};
const idxReady = fetch('audio/index.json').then(r => r.json()).then(j => { IDX = j; }).catch(() => {});
const player = new Audio(); player.preload = 'auto';
let curFin = null;
function stopAll() { try { player.pause(); } catch (e) {} try { speechSynthesis.cancel(); } catch (e) {} if (curFin) { const f = curFin; curFin = null; f(); } }
function unlock() { // iOS : débloquer la lecture depuis un geste
  try { player.src = 'silence.mp3'; player.play().catch(() => {}); } catch (e) {}
}
function fallbackSpeak(text, lang) { return new Promise(res => {
  let done = false; const fin = () => { if (!done) { done = true; clearTimeout(t); res(text.length * 0.07); } };
  const t = setTimeout(fin, 1500 + text.length * 80); curFin = fin;
  try { const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.onend = fin; u.onerror = fin; speechSynthesis.speak(u); } catch (e) { fin(); }
}); }
// voice : n = narrateur français, f / m = albanais
function say(text, voice) {
  text = String(text).trim();
  const f = IDX[voice + '|' + text] || (voice !== 'n' && (IDX['m|' + text] || IDX['f|' + text]));
  if (!f) return fallbackSpeak(text, voice === 'n' ? 'fr-FR' : 'sq-AL');
  return new Promise(res => {
    let ok = false; const fin = () => { if (!ok) { ok = true; curFin = null; player.onended = player.onerror = null; res(player.duration || 1.2); } };
    curFin = fin; player.onended = fin; player.onerror = fin; player.src = 'audio/' + f;
    player.play().catch(fin);
  });
}
const narr = t => say(t, 'n');
const sq = (t, v) => say(t, v || 'm');

// ---------- micro : reconnaissance vocale ----------
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const MIC = {mode: SR ? 'sr' : (navigator.mediaDevices && window.MediaRecorder ? 'rec' : 'off'), stream: null, rec: null, chunks: [], lastUrl: null, srFails: 0};
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) { const m = a.length, n = b.length; if (!m || !n) return Math.max(m, n); let p = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[n]; }
const sim = (a, b) => { a = norm(a); b = norm(b); if (!a || !b) return 0; return 1 - lev(a, b) / Math.max(a.length, b.length); };
async function primeMic() { // demande l'autorisation une fois, depuis le clic « Commencer »
  if (!$('optMic').checked || MIC.mode === 'off') return false;
  try { MIC.stream = await navigator.mediaDevices.getUserMedia({audio: true}); meter(MIC.stream); return true; }
  catch (e) { $('optMic').checked = false; toast('Micro refusé : la leçon continue sans.'); return false; }
}
let anaRaf = 0;
function meter(stream) { try { const ac = new (window.AudioContext || window.webkitAudioContext)(); const an = ac.createAnalyser(); an.fftSize = 512;
  ac.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.fftSize);
  const tick = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
    const on = $('orb').classList.contains('listen'), l = $('lvl'); l.style.opacity = on ? Math.min(1, m / 40) : 0; l.style.transform = `scale(${1 + Math.min(.18, m / 300)})`; anaRaf = requestAnimationFrame(tick); };
  cancelAnimationFrame(anaRaf); tick(); } catch (e) {} }
// écoute pendant ms ; résout {text, alts} (ou null)
function listen(ms, expected) {
  if (!$('optMic').checked || !MIC.stream) return sleep(ms).then(() => null);
  if (MIC.mode === 'sr') return new Promise(res => {
    let r; try { r = new SR(); } catch (e) { MIC.mode = 'rec'; return listen(ms, expected).then(res); }
    r.lang = 'sq-AL'; r.interimResults = true; r.maxAlternatives = 5; r.continuous = false;
    let best = null, done = false;
    const fin = () => { if (done) return; done = true; clearTimeout(t); try { r.abort(); } catch (e) {} res(best); };
    const t = setTimeout(fin, ms + 600);
    r.onresult = e => { const alts = []; let fin2 = false;
      for (let i = e.resultIndex; i < e.results.length; i++) { for (const a of e.results[i]) alts.push(a.transcript); if (e.results[i].isFinal) fin2 = true; }
      const top = alts.sort((a, b) => sim(b, expected) - sim(a, expected))[0] || '';
      best = {text: top, score: sim(top, expected)}; heard(top, null);
      if (fin2) setTimeout(fin, 250); };
    r.onerror = e => { if (e.error === 'language-not-supported' || e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'network') { if (++MIC.srFails >= 1 && e.error !== 'no-speech') { MIC.mode = 'rec'; } } };
    r.onend = () => { if (!done) { if (Date.now() - t0 < ms - 400 && !best) { try { r.start(); return; } catch (e) {} } fin(); } };
    const t0 = Date.now(); try { r.start(); } catch (e) { fin(); }
    const chk = () => { if (done) return; if (run.stop || run.skip || run.back) return fin(); setTimeout(chk, 100); }; chk();
  });
  // mode enregistrement : on garde votre voix pour la réécouter
  return new Promise(res => { try { MIC.chunks = []; const rec = new MediaRecorder(MIC.stream); MIC.rec = rec;
      rec.ondataavailable = e => e.data.size && MIC.chunks.push(e.data);
      rec.onstop = () => { if (MIC.lastUrl) URL.revokeObjectURL(MIC.lastUrl); MIC.lastUrl = MIC.chunks.length ? URL.createObjectURL(new Blob(MIC.chunks, {type: rec.mimeType})) : null; res(null); };
      rec.start(); sleep(ms).then(() => { try { rec.stop(); } catch (e) { res(null); } });
    } catch (e) { sleep(ms).then(() => res(null)); } });
}
function heard(text, cls, extra) { const h = $('pHeard'); h.className = 'heard' + (cls ? ' ' + cls : ''); h.innerHTML = text ? `${extra ? esc(extra) + ' ' : ''}<i>Entendu : « ${esc(text)} »</i>` : (extra ? esc(extra) : ''); }

// ---------- accueil ----------
const PATH = [
  {id: 'u1l1', t: 'Më falni', s: 'Excusez-moi, parlez-vous albanais ?', ico: 'i-hp'},
  {id: 'u1l2', t: 'Nga jeni?', s: 'D\'où venez-vous ?', ico: 'i-star'},
  {culture: true},
  {id: 'u1l3', t: 'Si jeni?', s: 'Comment allez-vous ?', ico: 'i-star'},
  {id: 'u1l4', t: 'Numrat', s: 'Compter de 0 à 12', ico: 'i-star'},
  {id: 'u1r', t: 'Përsëritje', s: 'Révision de l\'unité', ico: 'i-chest'},
];
const offs = [0, -70, 0, 70, 0, -60];
const BERAT = `<svg viewBox="0 0 330 170" aria-hidden="true"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9b27a"/><stop offset="1" stop-color="#f4d9b0"/></linearGradient><linearGradient id="hill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7c8a5a"/><stop offset="1" stop-color="#4c5a3a"/></linearGradient></defs><rect width="330" height="170" fill="url(#sky)"/><path d="M0 96Q90 70 180 88T330 74V170H0z" fill="#b7a07c" opacity=".6"/><path d="M0 112Q120 84 330 100V170H0z" fill="url(#hill)"/>${Array.from({length: 22}, (_, i) => { const c = i % 8, r = Math.floor(i / 8), x = 8 + c * 40 + (r % 2) * 18, y = 106 + r * 22 - c * 1.5; return `<g><rect x="${x}" y="${y}" width="34" height="24" fill="#f6efe2"/><path d="M${x - 3} ${y}l20-9 20 9z" fill="#8b4a32"/>${[0, 1, 2, 3].map(k => `<rect x="${x + 3 + k * 8}" y="${y + 5}" width="4" height="7" fill="#3a2f2a"/>`).join('')}<rect x="${x}" y="${y + 18}" width="34" height="6" fill="#d9ccb6"/></g>`; }).join('')}</svg>`;
function renderHome() {
  $('hStreak').textContent = S.streak; $('hXp').textContent = S.xp;
  $('path').innerHTML = PATH.map((p, i) => {
    const x = `style="transform:translateX(${offs[i]}px)"`;
    if (p.culture) return `<div class="culture" ${x}>${BERAT}<div class="c"><small>Culture · après la leçon 2</small><b>Les ruelles de Berat</b></div></div>`;
    const done = S.done[p.id], on = !done && p.id === 'u1l1', cls = done ? 'done' : on ? 'on' : 'lock';
    const ic = done ? 'i-chk' : cls === 'lock' ? 'i-lock' : p.ico;
    return `<div class="node ${cls}" ${x}>${on ? '<span class="start">Commencer</span>' : ''}<button class="b" data-l="${p.id}" aria-label="${esc(p.t)}"><svg><use href="#${ic}"/></svg></button><span class="t">${esc(p.t)}</span><span class="s">${esc(p.s)}</span></div>`;
  }).join('');
  const due = dueItems(); $('dueN').textContent = due.length; $('revBtn').disabled = !due.length;
  $('dueTxt').textContent = Object.keys(S.srs).length ? (due.length ? 'phrases à rappeler maintenant' : 'Rien pour l\'instant. Revenez demain.') : 'Terminez la leçon 1 pour lancer vos rappels.';
}
$('path').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (!b) return;
  if (b.dataset.l === 'u1l1') openIntro(); else toast('Cette leçon se débloque après la précédente.'); });
$('wordPlay').onclick = () => { stopAll(); sq('Ujë', 'f'); };
document.querySelectorAll('[data-soon]').forEach(b => b.onclick = () => toast('Bientôt dans l\'application.'));
let tt; function toast(m) { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 2600); }
function show(id) { document.querySelectorAll('.scr').forEach(s => s.classList.toggle('on', s.id === id)); document.body.style.overflow = id ? 'hidden' : ''; }
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { run.stop = true; stopAll(); show(null); renderHome(); });

// ---------- révisions espacées long terme ----------
function dueItems() { const t = Date.now(); return Object.entries(S.srs).filter(([, v]) => v.due <= t).map(([k]) => k); }
function grade(id, ok) { const v = S.srs[id] || {lvl: -1, due: 0};
  if (ok) { v.lvl = Math.min(v.lvl + 1, IVL.length - 1); v.due = today() + IVL[v.lvl] * DAY; } else { v.lvl = -1; v.due = 0; }
  S.srs[id] = v; }

// ---------- timeline : rappels à intervalles croissants ----------
function build(L) {
  const out = [], due = {}, nb = L.blocks.length, usage = {};
  const pv = id => { usage[id] = (usage[id] || 0) + 1; const p = L.items[id].prompts; return p[(usage[id] - 1) % p.length]; };
  L.blocks.forEach((b, i) => {
    const recalls = due[i] || [];
    if (recalls.length) { out.push({k: 'n', a: L.lines.recall, blk: 'Rappel'}); recalls.forEach(id => out.push({k: 'ant', id, sq: L.items[id].sq, fr: pv(id), wait: 5, blk: 'Rappel'})); }
    let lastN = '';
    b.steps.forEach(([k, a, w]) => {
      if (k === 'n') lastN = a;
      if (k === 'bu') a.forEach(p => out.push({k: 'rep', a: p, bu: 1, blk: b.title}));
      else if (k === 'ant') { const id = typeof a === 'string' ? a : a.id, s = typeof a === 'string' ? L.items[a].sq : a.sq; out.push({k: 'ant', id, sq: s, fr: null, cap: lastN, wait: w || 5, blk: b.title}); }
      else out.push({k, a, blk: b.title});
    });
    (b.teach || []).forEach(id => [1, 3, 7].forEach(g => { const j = i + g; if (j <= nb - 2) (due[j] = due[j] || []).includes(id) || due[j].push(id); }));
  });
  return out;
}

// ---------- lecteur ----------
const run = {stop: false, paused: false, i: 0, steps: [], skip: false, back: false, stats: {ok: 0, tot: 0, combo: 0}, mode: 'lesson', xp: 0, graded: {}};
function sleep(ms) { return new Promise(r => { const t0 = Date.now(); let paused = 0, ps = 0;
  const tick = () => { if (run.stop || run.skip || run.back) return r();
    if (run.paused) { if (!ps) ps = Date.now(); setTimeout(tick, 100); return; } if (ps) { paused += Date.now() - ps; ps = 0; }
    if (Date.now() - t0 - paused >= ms) return r(); setTimeout(tick, 60); }; tick(); }); }
const gate = () => new Promise(r => { const t = () => run.paused && !run.stop ? setTimeout(t, 100) : r(); t(); });
const slow = () => $('optSlow').checked ? 1.5 : 1;
function setUI(state, {cap = '', sqText = '', play = false, you = false, listen = false, blk = ''} = {}) {
  $('pState').textContent = state; $('pCap').textContent = cap;
  $('pSq').textContent = sqText; $('pSq').classList.toggle('hide', !!sqText && !$('optText').checked && state !== 'Réponse');
  $('orb').classList.toggle('play', play); $('orb').classList.toggle('you', you); $('orb').classList.toggle('listen', listen);
  if (blk) $('pBlock').textContent = blk;
  $('orbIco').innerHTML = `<svg><use href="#${you ? 'i-mic' : 'i-hp'}"/></svg>`;
}
function countdown(ms) { const c = $('cdc'); c.style.transition = 'none'; c.style.strokeDashoffset = '0'; void c.getBoundingClientRect(); c.style.transition = `stroke-dashoffset ${ms}ms linear`; c.style.strokeDashoffset = '295.3'; }
function clearCd() { const c = $('cdc'); c.style.transition = 'none'; c.style.strokeDashoffset = '295.3'; }
let rated = null;
function rateUI(on, auto) {
  if (!on) { $('pRate').innerHTML = ''; rated = null; return; }
  const myRec = MIC.mode === 'rec' && MIC.lastUrl && $('optMic').checked;
  $('pRate').innerHTML = (myRec ? '<button class="n" data-me="1">Réécouter ma voix</button>' : '') +
    `<button class="y${auto === true ? ' sel' : ''}" data-r="1">Je l'avais</button><button class="n${auto === false ? ' sel' : ''}" data-r="0">Pas encore</button>`;
  rated = auto ?? null;
}
$('pRate').addEventListener('click', e => {
  if (e.target.closest('[data-me]')) { const a = new Audio(MIC.lastUrl); a.play().catch(() => {}); return; }
  const b = e.target.closest('[data-r]'); if (!b) return; rated = b.dataset.r === '1';
  $('pRate').querySelectorAll('[data-r]').forEach(x => x.classList.toggle('sel', x === b)); });
async function step(s) {
  heard('');
  if (s.k === 'n') { setUI('Écoutez', {cap: s.a, play: true, blk: s.blk}); await narr(s.a); await sleep(250); }
  else if (s.k === 'f' || s.k === 'm') { setUI('Écoutez', {sqText: s.a, play: true, blk: s.blk}); await sq(s.a, s.k); await sleep(500); }
  else if (s.k === 'rep') { setUI('Répétez', {sqText: s.a, play: true, blk: s.blk}); const d = await sq(s.a, 'm'); if (run.stop || run.back) return;
    setUI('Répétez', {sqText: s.a, you: true}); const ms = (1300 + (d || s.a.length * .09) * 1000 * 1.4) * slow(); countdown(ms); await sleep(ms); clearCd(); }
  else if (s.k === 'ant') {
    if (s.fr) { setUI('Écoutez', {cap: s.fr, play: true, blk: s.blk}); await narr(s.fr); }
    if (run.stop || run.skip || run.back) return;
    const ms = s.wait * 1000 * slow(), mic = $('optMic').checked && MIC.stream;
    setUI('À vous', {cap: s.fr || s.cap || 'Répondez à voix haute.', you: true, listen: !!mic, blk: s.blk}); countdown(ms);
    const got = await listen(ms, s.sq); clearCd();
    if (run.stop || run.back) return;
    let auto = null;
    if (got) { auto = got.score >= .7 ? true : got.score >= .45 ? null : false;
      heard(got.text, got.score >= .7 ? 'ok' : got.score >= .45 ? 'mid' : 'no', got.score >= .7 ? 'Shumë mirë !' : got.score >= .45 ? 'Presque.' : 'Pas tout à fait.'); }
    else if (mic && MIC.mode === 'sr') heard('', 'no', 'Je n\'ai rien entendu.');
    rateUI(true, auto); setUI('Réponse', {sqText: s.sq, play: true}); await sq(s.sq, 'm');
    if (run.stop || run.back) return;
    setUI('Répétez', {sqText: s.sq, you: true}); const ms2 = (1700 + s.sq.length * 80) * slow(); countdown(ms2); await sleep(ms2); clearCd();
    const w0 = Date.now(); while (rated === null && Date.now() - w0 < 1200 && !run.stop && !run.skip) await sleep(100);
    run.stats.tot++; if (rated) { run.stats.ok++; run.stats.combo++; run.xp += 5; } else run.stats.combo = 0;
    run.graded[s.id] = (run.graded[s.id] ?? true) && rated !== false;
    $('pCombo').textContent = run.stats.combo > 1 ? `×${run.stats.combo}` : ''; rateUI(false);
  }
}
async function play(steps, mode) {
  Object.assign(run, {stop: false, paused: false, i: 0, steps, skip: false, back: false, stats: {ok: 0, tot: 0, combo: 0}, mode, xp: 0, graded: {}});
  $('cPauseI').innerHTML = '<use href="#i-pause"/>'; $('pCombo').textContent = ''; rateUI(false); show('sPlay');
  await idxReady;
  while (run.i < run.steps.length && !run.stop) {
    $('pBar').style.width = (run.i / run.steps.length * 100) + '%';
    await gate(); if (run.stop) break; run.skip = false; run.back = false;
    await step(run.steps[run.i]);
    if (run.stop) break;
    if (run.back) { run.back = false; stopAll(); continue; }
    run.skip = false; run.i++;
  }
  if (run.stop) return;
  $('pBar').style.width = '100%';
  if (mode === 'lesson') startDrills(); else finish();
}
$('cPause').onclick = () => { run.paused = !run.paused; $('cPauseI').innerHTML = `<use href="#i-${run.paused ? 'play' : 'pause'}"/>`;
  if (run.paused) player.pause(); else if (curFin) player.play().catch(() => {}); };
$('cNext').onclick = () => { run.skip = true; stopAll(); };
$('cBack').onclick = () => { run.back = true; stopAll(); if (run.paused) $('cPause').click(); };

// ---------- avant la leçon ----------
function openIntro() { $('iTitle').textContent = L1.title; $('iSub').textContent = L1.sub;
  if (MIC.mode === 'off') { $('optMic').checked = false; $('optMic').disabled = true; $('micInfo').textContent = 'Micro indisponible dans ce navigateur.'; }
  else if (MIC.mode === 'rec') $('micInfo').textContent = 'Ce navigateur ne transcrit pas l\'albanais : l\'app enregistre votre réponse pour que vous la compariez au modèle.';
  show('sIntro'); }
$('goLesson').onclick = async () => { stopAll(); unlock(); await primeMic(); play(build(L1), 'lesson'); };
$('revBtn').onclick = async () => { const ids = dueItems(); if (!ids.length) return; unlock(); await primeMic();
  const st = [{k: 'n', a: L1.lines.review, blk: 'Révision'}];
  ids.forEach(id => st.push({k: 'ant', id, sq: L1.items[id].sq, fr: L1.items[id].prompts[0], wait: 5, blk: 'Révision'}));
  play(st, 'review'); };

// ---------- exercices ----------
const D = {i: 0, list: [], sel: null, ok: 0, combo: 0, state: 'check', tray: []};
const shuf = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
function startDrills() { Object.assign(D, {i: 0, list: L1.drills, ok: 0, combo: 0}); show('sDrill'); drill(); }
function setFb(cls, msg, btn, dis) { $('dFb').className = 'fb ' + (cls || ''); $('dMsg').innerHTML = msg || ''; $('dGo').textContent = btn; $('dGo').disabled = !!dis; }
function drill() {
  const d = D.list[D.i]; D.sel = null; D.tray = []; D.state = 'check'; $('dBar').style.width = (D.i / D.list.length * 100) + '%';
  $('dCombo').textContent = D.combo > 1 ? `×${D.combo}` : ''; setFb('', '', 'Vérifier', true); const B = $('dBody'); B.onclick = null;
  if (d.t === 'listen') {
    D.opts = shuf([d.ok, ...d.no]);
    B.innerHTML = `<div class="dq">Écoutez et choisissez la traduction</div><div class="play"><button class="spk" id="dPlay" aria-label="Écouter"><svg><use href="#i-spk"/></svg></button><span class="small">Touchez pour réécouter</span></div><div class="choices">${D.opts.map((o, i) => `<button class="ch" data-o="${i}">${esc(o)}</button>`).join('')}</div>`;
    $('dPlay').onclick = () => { stopAll(); sq(d.sq, 'f'); }; setTimeout(() => sq(d.sq, 'f'), 250);
    B.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { if (D.state !== 'check') return; D.sel = +b.dataset.o; B.querySelectorAll('.ch').forEach(x => x.classList.toggle('sel', x === b)); $('dGo').disabled = false; });
  } else if (d.t === 'build') {
    D.tiles = shuf([...d.ok, ...d.extra]);
    B.innerHTML = `<div class="dq">Traduisez en albanais</div><div class="serif" style="font-size:24px;text-align:left;width:100%">« ${esc(d.fr)} »</div><div class="tray" id="tray"></div><div class="bank">${D.tiles.map((w, i) => `<button class="tile" data-t="${i}">${esc(w)}</button>`).join('')}</div>`;
    const draw = () => { $('tray').innerHTML = D.tray.map(i => `<button class="tile" data-u="${i}">${esc(D.tiles[i])}</button>`).join('');
      B.querySelectorAll('.bank .tile').forEach(t => t.classList.toggle('used', D.tray.includes(+t.dataset.t))); $('dGo').disabled = !D.tray.length; };
    B.onclick = e => { if (D.state !== 'check') return; const t = e.target.closest('[data-t]'), u = e.target.closest('[data-u]');
      if (t && !D.tray.includes(+t.dataset.t)) { D.tray.push(+t.dataset.t); stopAll(); sq(D.tiles[+t.dataset.t].replace(/[.,]/g, ''), 'f'); draw(); }
      if (u) { D.tray = D.tray.filter(i => i !== +u.dataset.u); draw(); } };
    draw();
  } else if (d.t === 'pairs') {
    const L = shuf(d.pairs.map((p, i) => ({w: p[0], i}))), R = shuf(d.pairs.map((p, i) => ({w: p[1], i}))); D.found = 0;
    B.innerHTML = `<div class="dq">Associez les paires</div><div class="pairs">${L.map((l, k) => `<button class="ch" data-p="${l.i}" data-s="l">${esc(l.w)}</button><button class="ch" data-p="${R[k].i}" data-s="r">${esc(R[k].w)}</button>`).join('')}</div>`;
    B.onclick = e => { const b = e.target.closest('[data-p]'); if (!b || b.classList.contains('gone') || b.classList.contains('good')) return;
      if (b.dataset.s === 'l') { stopAll(); sq(b.textContent, 'f'); }
      const prev = B.querySelector('.ch.sel');
      if (!prev || prev.dataset.s === b.dataset.s) { B.querySelectorAll('.ch.sel').forEach(x => x.classList.remove('sel')); b.classList.add('sel'); return; }
      if (prev.dataset.p === b.dataset.p) { [prev, b].forEach(x => { x.classList.remove('sel'); x.classList.add('good'); setTimeout(() => x.classList.add('gone'), 250); }); D.found++;
        if (D.found === d.pairs.length) { D.ok++; D.combo++; run.xp += 10; D.state = 'next'; setFb('good', 'Parfait !', 'Continuer'); } }
      else { [prev, b].forEach(x => { x.classList.remove('sel'); x.classList.add('badc'); setTimeout(() => x.classList.remove('badc'), 400); }); } };
  }
}
$('dGo').onclick = () => { const d = D.list[D.i];
  if (D.state === 'next') { D.i++; if (D.i < D.list.length) drill(); else finish(); return; }
  let ok, ans;
  if (d.t === 'listen') { ok = D.opts[D.sel] === d.ok; ans = d.ok; $('dBody').querySelectorAll('.ch').forEach((x, i) => { if (D.opts[i] === d.ok) x.classList.add('good'); else if (i === D.sel) x.classList.add('badc'); }); }
  else if (d.t === 'build') { const got = D.tray.map(i => D.tiles[i]).join(' '); ans = d.ok.join(' '); ok = norm(got) === norm(ans); stopAll(); sq(ans, 'f'); }
  D.state = 'next'; if (ok) { D.ok++; D.combo++; run.xp += 10; } else D.combo = 0;
  setFb(ok ? 'good' : 'badf', ok ? 'Shumë mirë !<small>Très bien.</small>' : `Pas tout à fait.<small>Réponse : ${esc(ans)}</small>`, 'Continuer');
};

// ---------- résultats ----------
function finish() {
  const t = today();
  if (S.last !== t) { S.streak = S.last === t - DAY ? S.streak + 1 : 1; S.last = t; }
  const gain = (run.mode === 'lesson' ? 20 : 10) + run.xp; S.xp += gain;
  if (run.mode === 'lesson') { S.done.u1l1 = true; Object.keys(L1.items).forEach(id => grade(id, run.graded[id] !== false)); }
  else Object.keys(run.graded).forEach(id => grade(id, run.graded[id]));
  save();
  const tot = run.stats.tot + (run.mode === 'lesson' ? D.list.length : 0), ok = run.stats.ok + (run.mode === 'lesson' ? D.ok : 0);
  $('rXp').textContent = '+' + gain; $('rAcc').textContent = (tot ? Math.round(ok / tot * 100) : 0) + ' %'; $('rStreak').textContent = S.streak;
  $('rTitle').textContent = run.mode === 'lesson' ? 'Shumë mirë !' : 'Përsëritje e kryer !';
  $('rWords').innerHTML = Object.values(L1.items).map(it => `<button data-w="${esc(it.sq)}">${esc(it.sq)} <i>${esc(it.fr)}</i></button>`).join('');
  show('sRes');
}
$('rWords').addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) { stopAll(); sq(b.dataset.w, 'm'); } });

// ---------- installation (PWA) ----------
let instEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instEvt = e; $('instBtn').classList.add('on'); });
$('instBtn').onclick = async () => { if (!instEvt) return; instEvt.prompt(); await instEvt.userChoice; instEvt = null; $('instBtn').classList.remove('on'); };
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

renderHome();
}
