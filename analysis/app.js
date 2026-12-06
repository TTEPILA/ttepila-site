import { PoseLandmarker, FilesetResolver } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/vision_bundle.mjs';
import { L, ITEMS, tilt, forwardHead, shoulderShift, kneeRatio, hipY, median, grade, score as calcScore } from './metrics.js';
import { pickTrack } from './plan.js';
import { buildSheet, EXTRA_CSS } from './sheet.js';
import { API } from './config.js';

// ───────── 상태 ─────────
const A = { goals: [], did: [], quit: [], style: [], painAreas: [], painWhen: [], dx: [], pain: 0, surgery: '없음' };
const R = {};                 // 측정 결과 {front, side, squat}
let last = null, count = 0, pose, stepIdx = 0, memberOk = false;
const $ = (id) => document.getElementById(id);
const stage = $('stage');

function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k === 'html') e.innerHTML = v; else if (k.startsWith('on')) e[k] = v; else e.setAttribute(k, v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}

// ───────── 저장소: 구글 시트(Apps Script) 또는 이 기기 ─────────
const HEAD = { head: '머리 기울기(°)', sh: '어깨 높이차(°)', hip: '골반 높이차(°)', fwd: '거북목(°)', shift: '어깨 전방이동(%)', knee: '스쿼트 무릎모임', sqhip: '스쿼트 골반비대칭(°)' };
function localCall(action, { name, phone4, record }) {
  let all = []; try { all = JSON.parse(localStorage.getItem('ttepila_rec') || '[]'); } catch {}
  const mine = all.filter((r) => r['회원이름'] === name && r['연락처 뒷4자리'] === phone4);
  if (action === 'lookup') return { ok: true, count: mine.length, last: mine[mine.length - 1] || null };
  all.push({ ...record, '회원이름': name, '연락처 뒷4자리': phone4, '회차': mine.length + 1, '측정일시': new Date().toLocaleString('sv-SE').slice(0, 16) });
  localStorage.setItem('ttepila_rec', JSON.stringify(all));
  return { ok: true, count: mine.length + 1 };
}
async function call(action, payload) {
  if (!API) return localCall(action, payload);
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, pin: sessionStorage.getItem('tp_pin'), ...payload }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error === 'pin' ? '비밀번호가 맞지 않아요' : '저장소 오류: ' + j.error);
  return j;
}

// ───────── 문진 항목 정의 ─────────
const BODY = ['목', '어깨(오른쪽)', '어깨(왼쪽)', '등', '허리', '골반·엉덩이', '무릎', '발목·발', '손목·팔꿈치', '두통'];
const STEPS = [
  { id: 'member', title: '회원 확인' },
  { id: 'goal', title: '운동 목적', sub: '여러 개 고르고, 먼저 누른 것이 1순위가 돼요', blocks: [
    { k: 'goals', multi: true, ordered: true, opts: ['자세·체형 교정', '통증 완화', '체중·체지방 감량', '근력·체력 향상', '유연성', '수술 후 회복', '임신·출산 후 회복', '스트레스 해소'] },
    { k: 'want', type: 'text', label: '내가 원하는 모습 (한 줄)', ph: '예: 퇴근할 때 어깨가 안 뭉치고 싶어요' },
    { k: 'period', label: '언제까지', opts: ['3개월', '6개월', '1년', '꾸준히 평생'] }] },
  { id: 'exp', title: '운동 경험', sub: '어떤 운동을 해 보셨는지 알려 주세요. 운동 성향을 파악해서 수업을 설계해요', blocks: [
    { k: 'did', multi: true, label: '해 본 운동 (여러 개 가능)', opts: ['헬스·웨이트', '필라테스', '요가', '러닝', '수영', '크로스핏', '골프', '홈트', '걷기', '해 본 적 없음'] },
    { k: 'pilates', label: '필라테스 경험', opts: ['처음이에요', '6개월 미만', '6개월~2년', '2년 이상'] },
    { k: 'longest', type: 'text', label: '가장 오래 한 운동과 기간', ph: '예: 헬스 6개월' },
    { k: 'satisf', label: '그 운동, 만족하셨나요?', other: false, opts: ['1 · 별로', '2', '3 · 보통', '4', '5 · 아주 만족'] },
    { k: 'quit', multi: true, label: '지금은 왜 안 하세요? (그만둔 이유)', opts: ['효과를 모르겠어서', '시간이 없어서', '비용 부담', '통증·부상', '지루해서', '이사·환경 변화', '강사·분위기가 안 맞아서', '지금도 하고 있어요'] },
    { k: 'style', multi: true, label: '나에게 맞았던 운동 방식', opts: ['같이 하는 분위기', '혼자 집중', '땀나는 강한 운동', '천천히 부드러운 운동', '정해진 시간 수업', '내가 정하는 자유 일정', '기록·숫자로 확인'] }] },
  { id: 'life', title: '생활 습관', blocks: [
    { k: 'work', label: '하루 일하는 모습', opts: ['주로 앉아서 (6시간 이상)', '서서 일함', '활동이 많음', '육아·집안일'] },
    { k: 'exercise', label: '평소 운동', opts: ['거의 안 함', '주 1~2회', '주 3회 이상'] }] },
  { id: 'pain', title: '통증', sub: '지금 불편한 곳을 알려 주세요 (없으면 0점으로 두세요)', blocks: [
    { k: 'painAreas', ok: 'painAreaOther', multi: true, label: '아픈 곳 (여러 곳 가능)', opts: BODY },
    { k: 'painWhen', multi: true, label: '언제 아프세요', opts: ['오래 앉아 있을 때', '아침에', '운동 후', '퇴근 무렵', '밤에'] },
    { k: 'pain', type: 'slider', label: '얼마나 아프세요' },
    { k: 'painSince', label: '얼마나 됐나요', opts: ['1개월 이내', '3개월', '1년 이상'] }] },
  { id: 'hist', title: '병력', blocks: [
    { k: 'surgery', label: '수술·시술 이력', other: false, opts: ['없음', '있음'], rerender: true },
    { k: 'surgeryWhen', label: '언제', other: false, opts: ['6개월 이내', '6개월~2년', '2년 이상'], show: () => A.surgery === '있음' },
    { k: 'surgeryText', type: 'text', label: '어떤 수술·시술인가요', ph: '예: 허리 디스크 시술', show: () => A.surgery === '있음' },
    { k: 'dx', multi: true, label: '진단받은 질환', opts: ['디스크', '척추측만', '협착증', '골다공증', '없음'] }] },
  { id: 'shoot', title: '촬영' },
  { id: 'result', title: '결과지' },
];
const REUSE_SKIP = ['goal', 'exp', 'life', 'hist'];
const activeSteps = () => STEPS.filter((s) => !(count > 0 && A.reuse && REUSE_SKIP.includes(s.id)));

// ───────── 문진 블록 그리기 ─────────
function chipBlock(b) {
  const box = h('div'), g = h('div', { class: 'chips' }), k = b.k, ok = b.ok || k + 'Other', on = k + 'OtherOn';
  const oin = h('input', { type: 'text', class: 'oin', placeholder: '직접 적어 주세요' });
  if (b.label) box.append(h('div', { class: 'lbl' }, b.label));
  box.append(g);
  const sel = (o) => (b.multi ? A[k].includes(o) : A[k] === o);
  const paint = () => {
    for (const c of g.children) {
      const o = c.dataset.o; c.className = 'chip';
      if (o === '__other') { c.classList.add('other'); if (A[on]) c.classList.add('on'); continue; }
      if (sel(o)) { c.classList.add('on'); if (b.ordered) { const i = A[k].indexOf(o); if (i < 2) c.classList.add('p' + (i + 1)); } }
    }
    oin.style.display = A[on] ? 'block' : 'none';
  };
  for (const o of b.opts) g.append(h('span', { class: 'chip', 'data-o': o, onclick: () => {
    if (b.multi) { const i = A[k].indexOf(o); i >= 0 ? A[k].splice(i, 1) : A[k].push(o); } else { A[k] = o; A[on] = false; }
    paint(); if (b.rerender) renderStep();
  } }, o));
  if (b.other !== false) {
    g.append(h('span', { class: 'chip', 'data-o': '__other', onclick: () => { A[on] = !A[on]; if (!b.multi && A[on]) A[k] = ''; paint(); } }, '기타'));
    oin.value = A[ok] || ''; oin.oninput = () => (A[ok] = oin.value); box.append(oin);
  }
  paint(); return box;
}
function block(b) {
  if (b.show && !b.show()) return null;
  if (b.type === 'text') { const i = h('input', { type: 'text', class: 't', placeholder: b.ph || '' }); i.value = A[b.k] || ''; i.oninput = () => (A[b.k] = i.value); return h('div', {}, h('div', { class: 'lbl' }, b.label), i); }
  if (b.type === 'slider') {
    const out = h('b', {}, `${A.pain}점`), s = h('input', { type: 'range', min: 0, max: 10, value: A.pain, class: 'rng' });
    s.oninput = () => { A.pain = +s.value; out.textContent = `${A.pain}점`; };
    return h('div', {}, h('div', { class: 'lbl' }, b.label, ' · ', out), s, h('div', { class: 'range' }, h('span', {}, '0 없음'), h('span', {}, '10 매우 심함')));
  }
  return chipBlock(b);
}

// ───────── 단계 표시 / 이동 ─────────
function renderProgress() {
  const list = activeSteps();
  $('steps').replaceChildren(...list.map((s, i) => h('span', { class: i === stepIdx ? 'on' : i < stepIdx ? 'done' : '' }, `${i + 1} ${s.title}`)));
}
function renderStep() {
  const list = activeSteps(), s = list[stepIdx];
  renderProgress(); stage.replaceChildren();
  const nav = h('div', { class: 'nav' },
    stepIdx > 0 ? h('button', { class: 'ghost', onclick: () => { stepIdx--; renderStep(); } }, '← 이전') : h('span'),
    s.id === 'member' || s.id === 'result' ? h('span') : h('button', { id: 'nextBtn', onclick: () => { if (s.id === 'shoot' && !Object.keys(R).length) return toast('사진이나 영상을 하나 이상 넣어 주세요'); stepIdx++; renderStep(); } }, '다음 →'));
  if (s.id === 'member') memberStep(); else if (s.id === 'shoot') shootStep(); else if (s.id === 'result') resultStep();
  else { const card = h('div', { class: 'card' }, h('h2', {}, s.title)); if (s.sub) card.append(h('p', { class: 'sub' }, s.sub)); s.blocks.forEach((b) => card.append(block(b))); stage.append(card); }
  stage.append(nav); scrollTo(0, 0);
}
function toast(m) { const t = $('toast'); t.textContent = m; t.style.display = 'block'; setTimeout(() => (t.style.display = 'none'), 2500); }

// ───────── 0. 회원 확인 ─────────
function memberStep() {
  const nm = h('input', { type: 'text', class: 't', placeholder: '홍길동' }), ph = h('input', { type: 'text', class: 't', placeholder: '1234', inputmode: 'numeric', maxlength: 4 }),
    co = h('input', { type: 'text', class: 't', placeholder: '강사 이름' });
  nm.value = A.name || ''; ph.value = A.phone4 || ''; co.value = A.coach || localStorage.getItem('tp_coach') || '';
  const c1 = h('input', { type: 'checkbox' }), c2 = h('input', { type: 'checkbox' }); c1.checked = !!A.cPhoto; c2.checked = !!A.cHealth;
  const info = h('div', { class: 'who' });
  const go = h('button', { onclick: async () => {
    A.name = nm.value.trim(); A.phone4 = ph.value.trim(); A.coach = co.value.trim(); A.cPhoto = c1.checked; A.cHealth = c2.checked;
    if (!A.name || !/^\d{4}$/.test(A.phone4)) return toast('이름과 연락처 뒷 4자리(숫자)를 입력해 주세요');
    if (!A.cPhoto || !A.cHealth) return toast('두 가지 동의에 모두 체크해 주세요');
    try { localStorage.setItem('tp_coach', A.coach); } catch {}
    go.disabled = true; go.textContent = '확인 중…';
    try {
      const r = await call('lookup', { name: A.name, phone4: A.phone4 });
      count = r.count; last = r.last; memberOk = true;
      if (!count) { A.reuse = false; stepIdx = 1; return renderStep(); }
      info.replaceChildren(h('div', { class: 'badge' }, `${count + 1}회차 측정이에요`),
        h('p', {}, `지난 측정 ${String(last['측정일시'] || '').slice(0, 10)} · ${last['체형점수'] || '-'}점`),
        h('p', {}, '지난 문진(운동 목적·경험·생활·병력)을 그대로 쓰고 통증만 다시 물어볼까요?'),
        h('div', { class: 'two' }, h('button', { onclick: () => { reuseLast(); stepIdx = 1; renderStep(); } }, '지난 문진 그대로 사용'), h('button', { class: 'ghost', onclick: () => { A.reuse = false; stepIdx = 1; renderStep(); } }, '새로 작성')));
      go.style.display = 'none';
    } catch (e) { toast(e.message); go.disabled = false; go.textContent = '회원 확인'; }
  } }, '회원 확인');
  stage.append(h('div', { class: 'card' }, h('h2', {}, '회원 확인'), h('p', { class: 'sub' }, '이름과 연락처 뒷 4자리로 지난 측정 기록을 찾아요'),
    h('div', { class: 'lbl' }, '회원 이름'), nm, h('div', { class: 'lbl' }, '연락처 뒷 4자리'), ph, h('div', { class: 'lbl' }, '담당 강사'), co,
    h('div', { class: 'consent' },
      h('label', {}, c1, ' 촬영 영상·사진 분석 및 결과지 전송에 동의합니다 (영상은 이 기기에서만 분석되고 저장되지 않아요)'),
      h('label', {}, c2, ' 통증·병력 등 건강 정보를 수업 설계 목적으로 수집·보관하는 데 동의합니다')),
    go, info));
}
function reuseLast() {
  const L_ = last, sp = (v) => String(v || '').split(', ').filter(Boolean);
  A.reuse = true; A.goals = [L_['운동목적 1순위'], L_['운동목적 2순위·기타']].filter(Boolean); A.want = L_['원하는 모습'] || ''; A.period = L_['목표 기간'] || '';
  A.did = sp(L_['해 본 운동']); A.pilates = L_['필라테스 경험'] || ''; A.quit = sp(L_['그만둔 이유']); A.style = sp(L_['맞았던 운동방식']);
  A.work = L_['일하는 모습'] || ''; A.exercise = L_['평소 운동'] || ''; A.dx = sp(L_['진단 질환']);
  const sg = String(L_['수술 이력'] || '없음').split(' | '); A.surgery = sg[0] === '있음' ? '있음' : '없음'; A.surgeryWhen = sg[1] || ''; A.surgeryText = sg[2] || '';
  A.painAreas = sp(L_['통증 부위']);
}

// ───────── 6. 촬영·분석 ─────────
const TESTS = {
  front: { title: '① 정면 서기', how: '정면에서 머리부터 발끝까지 나오게, 차렷 자세로 3초 촬영 (사진도 가능)' },
  side: { title: '② 측면 서기', how: '옆에서 전신이 나오게, 편하게 선 자세로 3초 촬영 (사진도 가능)' },
  squat: { title: '③ 스쿼트', how: '정면에서 전신이 나오게, 팔을 앞으로 뻗고 스쿼트 3회 촬영' },
};
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [7, 8]];
const MARK = { front: [[L.lEar, L.rEar], [L.lSh, L.rSh], [L.lHip, L.rHip]], side: [[L.lEar, L.lSh], [L.rEar, L.rSh], [L.lSh, L.lHip], [L.rSh, L.rHip]], squat: [[L.lKnee, L.rKnee], [L.lAnk, L.rAnk], [L.lHip, L.rHip]] };
const GT = ['정상', '주의', '교정 필요'];

function shootStep() {
  const card = h('div', { class: 'card' }, h('h2', {}, '촬영 · 분석'), h('p', { class: 'sub' }, '아이패드 카메라로 바로 찍거나, 찍어 둔 파일을 고르세요'));
  const model = h('div', { class: 'model' }, pose ? '✓ AI 준비 완료' : 'AI 자세 인식 준비 중…'); card.append(model);
  if (!pose) modelReady.then(() => (model.textContent = '✓ AI 준비 완료')).catch((e) => (model.textContent = 'AI를 불러오지 못했어요: ' + e.message));
  for (const [key, t] of Object.entries(TESTS)) {
    const res = h('div'), st = h('span', { class: 'st' }, R[key] ? '완료' : ''), inp = h('input', { type: 'file', accept: 'video/*,image/*' });
    const draw = () => { if (R[key]) { res.replaceChildren(h('ul', { class: 'vals' }, Object.entries(R[key].items).map(([k, it]) => h('li', {}, `${ITEMS[k].name}: `, h('b', {}, fmt(k, it.value)), ' ', h('span', { class: 'g' + it.g }, GT[it.g])))), R[key].snap); R[key].snap.className = 'snap'; } };
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return; st.className = 'st'; st.textContent = '분석 중…';
      try { await modelReady; R[key] = await analyze(key, f, (m) => (st.textContent = m)); st.textContent = '완료'; draw(); } catch (e) { st.className = 'st err'; st.textContent = e.message; }
      inp.value = '';
    };
    draw();
    card.append(h('div', { class: 'test' }, h('h3', {}, t.title), h('p', { class: 'how' }, t.how), h('label', { class: 'pick' }, '촬영 / 파일 선택', inp), st, res));
  }
  stage.append(card);
}
const fmt = (k, v) => (k === 'knee' ? v.toFixed(2) : v.toFixed(1) + ITEMS[k].unit);
const modelReady = (async () => {
  const fs = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm');
  const opts = (delegate) => ({ baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task', delegate }, runningMode: 'IMAGE', numPoses: 1 });
  try { pose = await PoseLandmarker.createFromOptions(fs, opts('GPU')); } catch { pose = await PoseLandmarker.createFromOptions(fs, opts('CPU')); }
})();
modelReady.catch(() => {});

function toCanvas(src, w, hh) {
  const k = Math.min(1, 720 / Math.max(w, hh)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(hh * k); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height); return c;
}
async function grabFrames(file, maxN) {
  if (file.type.startsWith('image/')) { const b = await createImageBitmap(file); return [toCanvas(b, b.width, b.height)]; }
  const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(file);
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('영상을 열 수 없어요')); });
  try { await v.play(); v.pause(); } catch {}
  const n = Math.max(1, Math.min(maxN, Math.round(v.duration * 6))), out = [];
  for (let i = 0; i < n; i++) { v.currentTime = ((i + 0.5) * v.duration) / n; await new Promise((r) => (v.onseeked = r)); out.push(toCanvas(v, v.videoWidth, v.videoHeight)); }
  URL.revokeObjectURL(v.src); return out;
}
async function analyze(test, file, say) {
  const frames = await grabFrames(file, test === 'squat' ? 60 : 20), dets = [];
  for (const [i, c] of frames.entries()) { say(`분석 중… ${i + 1}/${frames.length}`); const lm = pose.detect(c).landmarks[0]; if (lm) dets.push({ c, lm }); await new Promise((r) => setTimeout(r)); }
  if (!dets.length) throw new Error('사람을 찾지 못했어요. 전신이 나오게 다시 찍어주세요');
  const items = {}, W = (d) => [d.c.width, d.c.height]; let pick = dets[dets.length >> 1];
  if (test === 'front') {
    for (const [key, a, b] of [['head', L.lEar, L.rEar], ['sh', L.lSh, L.rSh], ['hip', L.lHip, L.rHip]]) {
      const ts = dets.map((d) => tilt(d.lm, a, b, ...W(d))), left = ts.filter((t) => t.side === '왼쪽').length;
      items[key] = { value: median(ts.map((t) => t.value)), side: left * 2 >= ts.length ? '왼쪽' : '오른쪽' };
    }
  } else if (test === 'side') {
    items.fwd = { value: median(dets.map((d) => forwardHead(d.lm, ...W(d)).value)) };
    items.shift = { value: median(dets.map((d) => shoulderShift(d.lm, ...W(d)).value)) };
  } else {
    const ys = dets.map((d) => hipY(d.lm));
    if (Math.max(...ys) - Math.min(...ys) < 0.05) throw new Error('앉았다 일어나는 동작이 잡히지 않았어요. 스쿼트 영상으로 다시 찍어주세요');
    pick = dets[ys.indexOf(Math.max(...ys))];
    items.knee = kneeRatio(pick.lm, ...W(pick)); items.sqhip = tilt(pick.lm, L.lHip, L.rHip, ...W(pick));
  }
  for (const [k, it] of Object.entries(items)) it.g = grade(it.value, ...ITEMS[k].t, ITEMS[k].low);
  return { items, snap: drawSnap(pick, test) };
}
function drawSnap({ c, lm }, test) {
  const s = document.createElement('canvas'); s.width = c.width; s.height = c.height;
  const g = s.getContext('2d'), P = (i) => [lm[i].x * s.width, lm[i].y * s.height]; g.drawImage(c, 0, 0);
  const line = (pairs, col, w) => { g.strokeStyle = col; g.lineWidth = w; for (const [a, b] of pairs) { g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); } };
  line(BONES, 'rgba(255,255,255,.85)', 3); line(MARK[test], '#D2561C', 5); g.fillStyle = '#D2561C';
  for (const i of [7, 8, 11, 12, 23, 24, 25, 26, 27, 28]) { g.beginPath(); g.arc(...P(i), 5, 0, 7); g.fill(); }
  return s;
}

// ───────── 7. 결과지 만들기 · 저장 ─────────
function loadScript(src) { return new Promise((ok, no) => { if (window.html2canvas) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('이미지 도구를 불러오지 못했어요')); document.head.append(s); }); }

function resultStep() {
  const ta = h('textarea', { class: 't', rows: 3, placeholder: '회원님께 전할 한마디 (결과지에 들어가요)' }), out = h('div', { id: 'out' }), btn = h('button', { id: 'make' }, '결과지 만들기');
  ta.value = A.comment || ''; ta.oninput = () => (A.comment = ta.value);
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = '만드는 중…'; out.replaceChildren();
    try { await makeSheet(out); btn.textContent = '결과지 다시 만들기'; } catch (e) { out.replaceChildren(h('p', { class: 'err' }, e.message)); btn.textContent = '결과지 만들기'; }
    btn.disabled = false;
  };
  stage.append(h('div', { class: 'card' }, h('h2', {}, '강사 코멘트 · 결과지'), h('p', { class: 'sub' }, '코멘트를 쓰고 결과지를 만들면 기록도 함께 저장돼요'), ta, btn, out));
}

function allItems() { const o = {}; for (const r of Object.values(R)) Object.assign(o, r.items); return o; }
function prevInfo() {
  if (!last) return null;
  const items = {}; for (const [k, col] of Object.entries(HEAD)) { const v = last[col]; if (v !== '' && v != null && !isNaN(+v)) items[k] = +v; }
  return { score: +last['체형점수'], date: String(last['측정일시'] || '').slice(0, 10), items };
}
const TRACK_NAME = { solo: '개인레슨 우선(3개월 이상)', mix: '개인+그룹 병행', group: '그룹 중심' };

async function makeSheet(out) {
  const items = allItems(), sc = calcScore(Object.values(items).map((i) => i.g));
  const ans = { ...A, goals: [...A.goals, A.goalsOther].filter(Boolean) };
  const track = pickTrack({ pain: A.pain, surgeryWhen: A.surgery === '있음' ? A.surgeryWhen : '', score: sc, pilates: A.pilates, dx: A.dx, goals: ans.goals });
  const date = new Date().toLocaleDateString('sv-SE'), photos = {};
  for (const [k, r] of Object.entries(R)) photos[k] = r.snap.toDataURL('image/jpeg', 0.85);
  const html = buildSheet({ ans, items, score: sc, prev: prevInfo(), round: count + 1, track, photos, comment: A.comment, coach: A.coach, date, name: A.name });
  const css = await (await fetch('./sheet.css')).text();
  await loadScript('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
  const fr = h('iframe', { style: 'position:fixed;left:-99999px;top:0;width:1080px;height:800px;border:0' }); document.body.append(fr);
  fr.srcdoc = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;800&display=swap"><style>${css}${EXTRA_CSS}</style></head><body>${html}</body></html>`;
  await new Promise((r) => (fr.onload = r));
  const d = fr.contentDocument; await d.fonts.ready; await Promise.all([...d.images].map((i) => (i.complete ? 1 : new Promise((r) => (i.onload = i.onerror = r)))));
  fr.style.height = d.body.scrollHeight + 'px';
  const cv = await window.html2canvas(d.body, { scale: 1, backgroundColor: '#fff', windowWidth: 1080, width: 1080, height: d.body.scrollHeight });
  fr.remove();
  const url = cv.toDataURL('image/jpeg', 0.9), fname = `떼필라_체형분석_${A.name}_${date}.jpg`;
  const saveMsg = h('p', { class: 'st' }, '기록 저장 중…');
  out.replaceChildren(saveMsg, h('img', { src: url, class: 'sheetimg', alt: '체형분석 결과지' }),
    h('p', { class: 'hint' }, '아이패드: 이미지를 길게 눌러 ', h('b', {}, '사진에 저장'), ' → 카톡으로 전송 · PC: ', h('a', { href: url, download: fname }, '이미지 저장')),
    h('button', { class: 'ghost', onclick: () => location.reload() }, '새 회원 시작'));
  try {
    const rec = toRecord(items, sc, track, ans, date);
    const r = await call('save', { name: A.name, phone4: A.phone4, record: rec });
    saveMsg.textContent = `✓ 기록 저장 완료 (${r.count}회차)${API ? '' : ' · 이 기기에만 저장됨'}`;
  } catch (e) { saveMsg.className = 'st err'; saveMsg.textContent = '기록 저장 실패: ' + e.message + ' · 결과지 이미지는 위에서 저장하세요'; }
}
function toRecord(items, sc, track, ans, date) {
  const j = (arr, other) => [...(arr || []), other].filter(Boolean).join(', ');
  const rec = {
    '담당강사': A.coach, '체형점수': sc, '운동목적 1순위': ans.goals[0] || '', '운동목적 2순위·기타': ans.goals.slice(1).join(', '), '원하는 모습': A.want || '', '목표 기간': A.period || '',
    '해 본 운동': j(A.did, A.didOther), '필라테스 경험': A.pilates || '', '그만둔 이유': j(A.quit, A.quitOther), '맞았던 운동방식': j(A.style, A.styleOther),
    '일하는 모습': A.work || A.workOther || '', '평소 운동': A.exercise || '', '통증 부위': j(A.painAreas, A.painAreaOther), '통증 시점': j(A.painWhen, A.painWhenOther),
    '통증 점수': A.pain, '통증 기간': A.painSince || '', '수술 이력': A.surgery === '있음' ? ['있음', A.surgeryWhen, A.surgeryText].filter(Boolean).join(' | ') : '없음',
    '진단 질환': j(A.dx, A.dxOther), '추천 수업': `${TRACK_NAME[track.id]} (${track.reasons.join(', ')})`, '강사 코멘트': A.comment || '',
    '다음 측정일': new Date(Date.now() + 28 * 864e5).toLocaleDateString('sv-SE'), '동의(촬영·분석)': '동의', '동의(건강정보)': '동의',
  };
  for (const [k, col] of Object.entries(HEAD)) rec[col] = items[k] ? Math.round(items[k].value * 100) / 100 : '';
  return rec;
}

// ───────── 시작 (비밀번호 확인 후) ─────────
async function start() {
  if (API && !sessionStorage.getItem('tp_pin')) {
    const pin = h('input', { type: 'password', class: 't', placeholder: '강사 비밀번호', autocomplete: 'off' }), msg = h('p', { class: 'err' });
    const ok = async () => { sessionStorage.setItem('tp_pin', pin.value); try { await call('lookup', { name: '-', phone4: '0000' }); renderStep(); } catch (e) { sessionStorage.removeItem('tp_pin'); msg.textContent = e.message; } };
    pin.onkeydown = (e) => e.key === 'Enter' && ok();
    stage.append(h('div', { class: 'card' }, h('h2', {}, '강사 로그인'), h('p', { class: 'sub' }, '회원 기록을 보호하기 위해 비밀번호가 필요해요'), pin, h('button', { onclick: ok }, '확인'), msg));
    return;
  }
  if (!API) $('mode').textContent = '※ 구글 시트 연결 전이라 기록이 이 기기에만 저장돼요';
  renderStep();
}
start();
