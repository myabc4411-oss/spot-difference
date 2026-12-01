/* 틀린그림 돋보기 — 화면과 동작
 * 뒤로가기 순서: 확대 보기·영역 지정 → 결과 → 첫 화면 → 앱 종료
 */
const $ = id => document.getElementById(id);
let photo = null, res = null, items = [], limit = 5, mode = 'num', sel = null, tick = 0, timer = null, runId = 0, worker = null;
let stage = 'result';             // 'work' 단계에서 보여줄 화면: busy | result | manual
let afterPop = null;
const A = document.createElement('canvas'), B = document.createElement('canvas');

function say(t, err) { $('status').textContent = t; $('status').classList.toggle('err', !!err); }

/* ───────── 알림 ───────── */
let toastT = null;
function toast(msg, label, fn, ms) {
  clearTimeout(toastT);
  $('toastText').textContent = msg; $('toast').hidden = false;
  const b = $('toastBtn'); b.hidden = !label; b.textContent = label || '';
  b.onclick = () => { $('toast').hidden = true; if (fn) fn(); };
  toastT = setTimeout(() => { $('toast').hidden = true; }, ms || 2600);
}

/* ───────── 화면 전환과 뒤로가기 (d: 0 첫 화면, 1 작업, 2 확대·영역) ───────── */
const view = () => (history.state && history.state.v) || 'home';
function push(v, d) { history.pushState({ v, d }, '', '#/' + v); render(); }
function replace(v, d) { history.replaceState({ v, d }, '', v === 'home' ? location.pathname + location.search : '#/' + v); render(); }
// 작업 화면(d=1)으로 이동한 뒤 fn 실행
function toWork(fn) {
  const v = view();
  if (v === 'home') { push('work', 1); fn(); }
  else if (v === 'work') fn();
  else { afterPop = fn; history.back(); }
}
function render() {
  let v = view();
  if (v === 'zoom' && !(res && sel)) v = 'work';
  if (v === 'manual' && !photo) v = 'work';
  const manual = v === 'manual' || (v === 'work' && stage === 'manual');
  const result = (v === 'zoom' || (v === 'work' && stage === 'result')) && !!res;
  $('back').hidden = v === 'home';
  $('intro').hidden = v !== 'home';
  $('status').hidden = v === 'home';
  $('result').hidden = !result;
  $('manual').hidden = !manual;
  $('manualRow').hidden = !result;
  $('again').hidden = !res;
  if (v !== 'zoom') sel = null;
  $('zoom').hidden = !(v === 'zoom' && result);
  if (manual) openPick();
  if (result) { if (mode === 'flick' && !timer) startFlick(); renderList(); } else stopFlick();
  if (v === 'home') releaseAwake(); else keepAwake();
}
window.addEventListener('popstate', () => {
  // 분석 중에 첫 화면으로 나가면 분석 취소
  if (view() === 'home') { cancelJob(); say(''); }
  const fn = afterPop; afterPop = null;
  render();
  if (fn) fn();
});
$('back').onclick = () => history.back();
$('again').onclick = () => { stage = 'result'; push('work', 1); };

/* ───────── 분석 ───────── */
function cancelJob() { runId++; if (worker) { worker.terminate(); worker = null; } }

function runJob(img, area) {
  const main = () => new Promise((ok, no) => setTimeout(() => { try { ok(analyze(img, area, say)); } catch (e) { no(e); } }, 60));
  let w;
  try { w = new Worker('worker.js'); } catch (e) { return main(); }
  worker = w;
  return new Promise((ok, no) => {
    w.onmessage = e => { const d = e.data; if (d.t) say(d.t); else { w.terminate(); d.e ? no(new Error(d.e)) : ok(d.r); } };
    w.onerror = e => { e.preventDefault(); w.terminate(); main().then(ok, no); };
    w.postMessage({ img: { width: img.width, height: img.height, data: img.data }, area });
  });
}

async function process(area) {
  cancelJob();
  const id = runId, t0 = Date.now();
  stopFlick(); res = null; sel = null; stage = 'busy'; render();
  say('분석 준비 중…'); scrollTo(0, 0);
  try {
    const img = photo.getContext('2d').getImageData(0, 0, photo.width, photo.height);
    const r = await runJob(img, area);
    if (id !== runId) return;
    if (!r || !r.found.length) { fail('두 그림을 자동으로 맞추지 못했어요. 아래에서 왼쪽 그림을 감싸 주세요.'); return; }
    show(r);
    say('분석 완료 (' + ((Date.now() - t0) / 1000).toFixed(1) + '초). 1번부터 확인하세요.');
    if (navigator.vibrate) { try { navigator.vibrate(20); } catch (e) { /* 무시 */ } }
  } catch (e) {
    if (id !== runId) return;
    fail('분석하지 못했어요. 다시 찍거나 영역을 직접 지정해 주세요.');
  }
}
function fail(msg) { say(msg, true); drag = null; stage = 'manual'; render(); }

function show(r) {
  res = r; limit = 5; mode = 'num'; sel = null;
  for (const [c, d] of [[A, r.A], [B, r.B]]) { c.width = r.W; c.height = r.H; c.getContext('2d').putImageData(new ImageData(d, r.W, r.H), 0, 0); }
  items = r.found.map(f => ({ ...f, state: '' }));
  $('view').width = r.W; $('view').height = r.H;
  stage = 'result'; setMode('num'); render(); scrollTo(0, 0);
}

/* ───────── 결과 ───────── */
// 화면에 보이는 후보: '같아요'로 지운 것은 빼고 상위 limit개
function visible() {
  const out = []; let n = 0;
  for (const it of items) {
    if (it.state === 'no') continue;
    if (n >= limit) break;
    n++; it.num = n; out.push(it);
  }
  return out;
}

function draw() {
  if (!res) return;
  const c = $('view'), g = c.getContext('2d'), right = mode === 'flick' && tick % 2;
  g.drawImage(right ? B : A, 0, 0);
  $('side').hidden = mode !== 'flick'; $('side').textContent = right ? '오른쪽' : '왼쪽';
  if (mode !== 'num') return;
  const u = c.width / 400;
  visible().forEach(it => {
    const col = it.state === 'ok' ? '#5be38a' : it.num <= 5 ? '#ffe11f' : '#7fe3ff';
    g.setLineDash(it.num > 5 && it.state !== 'ok' ? [6 * u, 4 * u] : []);
    g.beginPath(); g.arc(it.x, it.y, it.r, 0, 7);
    g.lineWidth = 5 * u; g.strokeStyle = '#000'; g.stroke(); g.lineWidth = (it === sel ? 4 : 2.5) * u; g.strokeStyle = col; g.stroke();
    g.setLineDash([]);
    const bx = Math.max(10 * u, it.x - it.r * 0.8), by = Math.max(10 * u, it.y - it.r * 0.8);
    g.beginPath(); g.arc(bx, by, 9.5 * u, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = u; g.strokeStyle = '#000'; g.stroke();
    g.fillStyle = '#000'; g.font = '700 ' + 12 * u + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.num, bx, by + u);
  });
}

function pair(canvas, it) {
  const s = Math.round(it.r * 2.5), W = 360, gap = 8;
  canvas.width = W * 2 + gap; canvas.height = W;
  const g = canvas.getContext('2d');
  const x = Math.max(0, Math.min(res.W - s, it.x - s / 2)), y = Math.max(0, Math.min(res.H - s, it.y - s / 2));
  g.imageSmoothingQuality = 'high';
  g.drawImage(A, x, y, s, s, 0, 0, W, W); g.drawImage(B, x, y, s, s, W + gap, 0, W, W);
}

function renderList() {
  const box = $('list'); box.textContent = '';
  const v = visible();
  v.forEach(it => {
    const d = document.createElement('div');
    d.className = 'item' + (it.num > 5 ? ' maybe' : '') + (it.state === 'ok' ? ' done' : '') + (it === sel ? ' on' : '');
    d.tabIndex = 0; d.setAttribute('role', 'button'); d.setAttribute('aria-label', it.num + '번 확대');
    const b = document.createElement('b'); b.textContent = it.num;
    const c = document.createElement('canvas'); pair(c, it);
    d.append(b, c);
    d.onclick = () => select(it, true);
    d.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(it, true); } };
    box.append(d);
  });
  $('more').hidden = !(items.filter(i => i.state !== 'no').length > v.length);
  draw();
}

function select(it, scroll) {
  sel = it; pair($('zc'), it);
  $('ok').textContent = it.state === 'ok' ? '찾음 취소' : '찾았어요';
  if (mode !== 'num') setMode('num');
  if (view() === 'zoom') render(); else push('zoom', 2);   // 다른 번호를 눌러도 기록은 한 칸만
  if (scroll) $('viewWrap').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function mark(state) {
  const it = sel;
  if (!it) return;
  sel = null;                                               // 빠르게 두 번 눌러도 뒤로가기는 한 번만
  it.state = state === 'ok' && it.state === 'ok' ? '' : state;
  history.back();
}

function stopFlick() { clearInterval(timer); timer = null; }
function startFlick() { stopFlick(); timer = setInterval(() => { tick++; draw(); }, 450); }
function setMode(m) {
  mode = m; tick = 0; stopFlick();
  for (const [id, k] of [['mNum', 'num'], ['mFlick', 'flick'], ['mRaw', 'raw']]) $(id).setAttribute('aria-pressed', k === m);
  if (m === 'flick') startFlick();
  draw();
}
$('mNum').onclick = () => setMode('num');
$('mFlick').onclick = () => setMode('flick');
$('mRaw').onclick = () => setMode('raw');
$('view').onclick = e => {
  if (mode === 'flick') { if (timer) stopFlick(); else startFlick(); return; }
  if (mode !== 'num') { setMode('num'); return; }
  const c = $('view'), b = c.getBoundingClientRect(), x = (e.clientX - b.left) * c.width / b.width, y = (e.clientY - b.top) * c.height / b.height;
  const hit = visible().map(i => [Math.hypot(i.x - x, i.y - y), i]).sort((p, q) => p[0] - q[0])[0];
  if (hit && hit[0] < hit[1].r * 1.5) select(hit[1], false);
};
$('ok').onclick = () => mark('ok');
$('no').onclick = () => mark('no');
$('more').onclick = () => { limit += 5; renderList(); };

/* ───────── 사진 불러오기 ───────── */
async function load(file) {
  if (!file) return;
  const url = URL.createObjectURL(file);
  let next = null;
  try {
    const im = new Image(); im.src = url; await im.decode();
    const s = Math.min(1, 1600 / im.naturalWidth, 2200 / im.naturalHeight);
    next = document.createElement('canvas');
    next.width = Math.round(im.naturalWidth * s); next.height = Math.round(im.naturalHeight * s);
    const g = next.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, next.width, next.height);
  } catch (e) { toast('이 파일은 열 수 없어요. JPG나 PNG 사진을 골라 주세요.', null, null, 4000); return; }
  finally { URL.revokeObjectURL(url); }
  toWork(() => { photo = next; process(null); });
}
let picking = false;              // 카메라·앨범을 여는 중에는 자동 새로고침 금지 (고른 사진이 사라짐)
for (const id of ['cam', 'alb']) {
  $(id).onclick = () => { picking = true; };
  $(id).onchange = e => { const f = e.target.files[0]; e.target.value = ''; load(f); };
}

/* ───────── 영역 직접 지정 ───────── */
let drag = null, sx = null;
function paintPick() {
  const c = $('pickc'), g = c.getContext('2d'); g.drawImage(photo, 0, 0);
  if (drag) { g.lineWidth = c.width / 200; g.strokeStyle = '#ffe11f'; g.strokeRect(drag.x0, drag.y0, drag.x1 - drag.x0, drag.y1 - drag.y0); }
}
function openPick() {
  if (!photo) return;
  $('pickc').width = photo.width; $('pickc').height = photo.height; paintPick();
}
$('manualBtn').onclick = () => {
  drag = null; say('');
  if (view() === 'zoom') replace('manual', 2); else push('manual', 2);
  scrollTo(0, 0);
};
const pos = e => { const c = $('pickc'), b = c.getBoundingClientRect(); return [Math.max(0, Math.min(c.width, (e.clientX - b.left) * c.width / b.width)), Math.max(0, Math.min(c.height, (e.clientY - b.top) * c.height / b.height))]; };
$('pickc').onpointerdown = e => { sx = pos(e); $('pickc').setPointerCapture(e.pointerId); };
$('pickc').onpointermove = e => { if (!sx) return; const p = pos(e); drag = { x0: Math.min(sx[0], p[0]), y0: Math.min(sx[1], p[1]), x1: Math.max(sx[0], p[0]), y1: Math.max(sx[1], p[1]) }; paintPick(); };
$('pickc').onpointercancel = () => { sx = null; };
$('pickc').onpointerup = () => {
  if (!sx) return;
  sx = null;
  if (!drag || drag.x1 - drag.x0 < photo.width * 0.15 || drag.y1 - drag.y0 < photo.height * 0.15) { say('네모가 너무 작아요. 왼쪽 그림 전체를 감싸 주세요.', true); return; }
  const a = { x0: Math.round(drag.x0), y0: Math.round(drag.y0), x1: Math.round(drag.x1), y1: Math.round(drag.y1) };
  toWork(() => process(a));
};

/* ───────── 설치 / 공유 ───────── */
let deferredPrompt = null;
const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
function paintInstall() {
  const standalone = isStandalone();
  $('install').hidden = standalone || !deferredPrompt;
  $('iosHint').hidden = standalone || !/iphone|ipad|ipod/i.test(navigator.userAgent);
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; paintInstall(); });
window.addEventListener('appinstalled', () => { deferredPrompt = null; paintInstall(); toast('설치가 끝났어요'); });
$('install').onclick = () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.finally(() => { deferredPrompt = null; paintInstall(); });
};
$('share').onclick = () => {
  const url = location.origin + location.pathname;
  if (navigator.share) { navigator.share({ title: '틀린그림 돋보기', text: '사진 한 장으로 틀린그림 찾기', url }).catch(() => { /* 취소 */ }); return; }
  const done = () => toast('앱 주소를 복사했어요'), no = () => toast(url, null, null, 6000);
  if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, no); else no();
};

/* ───────── 게임 중 화면 꺼짐 방지 (결과를 볼 때) ───────── */
let wake = null, waking = false;
async function keepAwake() {
  if (!('wakeLock' in navigator) || wake || waking || document.visibilityState !== 'visible') return;
  waking = true;
  try {
    wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; });
    if (view() === 'home') releaseAwake();                // 받는 사이에 첫 화면으로 나간 경우
  }
  catch (e) { /* 지원하지 않거나 절전 모드 */ }
  waking = false;
}
function releaseAwake() { if (wake) { wake.release().catch(() => {}); wake = null; } }

/* ───────── 서비스워커 & 자동 업데이트 ───────── */
let pendingReload = false;
if ('serviceWorker' in navigator) {
  let hadController = !!navigator.serviceWorker.controller;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      const check = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => { /* 등록에 실패해도 앱은 정상 동작 */ });
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) { hadController = true; return; }   // 최초 설치는 알림 없이 통과
    pendingReload = true;
    toast('새 버전이 준비됐어요', '새로고침', () => location.reload(), 12000);
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { if (view() !== 'home') keepAwake(); if (mode === 'flick' && res && !$('result').hidden) startFlick(); return; }
  stopFlick();                                              // 화면 밖에서는 깜빡임 중지 (배터리 절약)
  // 보던 결과나 고르는 중인 사진이 없을 때만 조용히 새 버전 적용
  if (pendingReload && !picking && view() === 'home' && !res && !photo) location.reload();
});

/* ───────── 시작 ───────── */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
paintInstall();
if (history.state && history.state.d > 0) history.go(-history.state.d);   // 새로고침하면 첫 화면부터
else replace('home', 0);
