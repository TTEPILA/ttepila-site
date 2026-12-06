// 결과지 HTML 만들기 (승인된 미리보기 디자인 · sheet.css 사용)
import { ITEMS, scoreLabel, addDays, improvement } from './metrics.js';
import { pickTrack, projection, painGoal, goalRows, homePicks, chain, experienceNote, roadmap } from './plan.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const r1 = (x) => Math.round(x * 10) / 10;
const GT = ['정상', '주의', '교정 필요'], GC = ['var(--g)', 'var(--a)', 'var(--r)'];
const val = (k, v) => (k === 'knee' ? v.toFixed(2) : r1(v) + ITEMS[k].unit);
const join = (arr) => arr.filter(Boolean).join(' · ');
const areaText = (a) => [...(a.painAreas || []), a.painAreaOther].filter(Boolean).join('·');

// 막대 위 내 위치(0~100%). 초록 0~35, 주황 35~60, 빨강 60~100
function pos(k, v) {
  const [t0, t1] = ITEMS[k].t;
  if (ITEMS[k].low) return v >= t0 ? (Math.max(1 - v, 0) / (1 - t0)) * 35 : v >= t1 ? 35 + ((t0 - v) / (t0 - t1)) * 25 : 60 + Math.min((t1 - v) / (t1 - 0.5), 1) * 40;
  return v <= t0 ? (v / t0) * 35 : v <= t1 ? 35 + ((v - t0) / (t1 - t0)) * 25 : 60 + Math.min((v - t1) / t1, 1) * 40;
}

function prevNote(k, cur, prev) {
  if (prev === undefined || prev === '' || isNaN(prev)) return '';
  const d = improvement(k, prev, cur), tiny = k === 'knee' ? 0.02 : 0.3;
  const arrow = ITEMS[k].low ? '▲' : '▼';
  if (Math.abs(d) < tiny) return `<br><span style="font-size:16px;color:var(--mut)">지난번 ${val(k, prev)} → 변화 적음</span>`;
  return d > 0
    ? `<br><span class="up" style="font-size:16px">지난번 ${val(k, prev)} → 개선 ${arrow}</span>`
    : `<br><span style="font-size:16px;color:var(--mut)">지난번 ${val(k, prev)} → 조금 올라갔어요, 함께 관리해요</span>`;
}

export const EXTRA_CSS = `
body{background:#fff !important;margin:0}.sheet{margin:0 !important}
.ring2{width:170px;height:170px;flex:none;position:relative}.ring2 b{position:absolute;inset:0;display:grid;place-items:center;font-size:54px;font-weight:800}
.ring2 small{position:absolute;left:0;right:0;bottom:44px;text-align:center;font-size:16px;color:var(--mut)}`;

export function buildSheet(c) {
  const { ans: A, items, score, prev, round, track, photos, comment, coach, date } = c;
  const p = projection(score), pg = painGoal(A.pain || 0), rm = roadmap(track.id, { score, pain: A.pain || 0 });
  const next = addDays(date, 28), gr = goalRows(items), ch = chain(A, items, score), expNote = experienceNote(A);
  const goals = A.goals || [], want = A.want || goals[0] || '건강한 몸 만들기';
  const workText = A.work || A.workOther || '';
  const sitting = (A.work || '').startsWith('주로 앉아서');
  const surg = A.surgery === '있음';
  const dx = [...(A.dx || []).filter((d) => d !== '없음'), A.dxOther].filter(Boolean);

  const tags = [workText && `<span>${esc(workText)}</span>`,
    ...goals.slice(0, 2).map((g, i) => `<span class="hot">${i ? '' : '목표 · '}${esc(g)}</span>`),
    A.pain > 0 && `<span>${esc(areaText(A) || '통증')} 통증 ${A.pain}점</span>`, A.painSince && `<span>${esc(A.painSince)}</span>`].filter(Boolean).join('');
  const cautions = [];
  if (surg || dx.length) cautions.push(`${surg ? `수술·시술 이력(${esc(join([A.surgeryWhen, A.surgeryText]))})` : ''}${surg && dx.length ? '과 ' : ''}${dx.length ? `진단 이력(${esc(dx.join(', '))})` : ''}이 있어 수업 시작 전 강사와 상담 후 동작 강도를 정해요.`);
  if ((A.pain || 0) >= 7) cautions.push('통증이 심한 편이라 병원 진료 여부를 먼저 확인해 보세요.');
  const caut = cautions.length ? `<div class="caut">⚠ ${cautions.join(' ')} 병원 진료가 필요한 증상은 의료진과 먼저 상담하세요.</div>` : '';
  const exp = (A.did?.length || expNote) ? `<div class="exp2"><b>지난 운동 경험</b>${[...(A.did || []), A.didOther].filter(Boolean).map((d) => `<span>${esc(d)}</span>`).join('')}${A.pilates ? `<span>필라테스 ${esc(A.pilates)}</span>` : ''}${expNote ? `<p>${esc(expNote)}</p>` : ''}</div>` : '';

  const circ = 2 * Math.PI * 68;
  const delta = prev ? score - prev.score : null;
  const prevLine = prev ? `<p>지난 측정(${esc(prev.date)}) ${prev.score}점 → ${delta > 0 ? `<span class="up">+${delta}점 상승 ▲</span>` : delta < 0 ? `${delta}점 · 함께 원인을 살펴볼게요` : '변화 없음'}</p>` : '<p>오늘이 첫 측정이에요. 이 점수가 앞으로 변화를 비교하는 기준이 돼요.</p>';
  const phrase = score >= 85 ? '지금의 좋은 정렬을 지켜가요' : score >= 70 ? '조금만 관리하면 더 좋아져요' : '꾸준한 관리가 필요해요';

  const figs = [['front', '정면 서기'], ['side', '측면 서기'], ['squat', '스쿼트']].filter(([k]) => photos[k]).map(([k, t]) => `<figure><img src="${photos[k]}"><figcaption>${t}</figcaption></figure>`).join('');
  const rows = Object.entries(items).map(([k, it]) => {
    const t = ITEMS[k].t;
    return `<div class="row"><div class="nm">${ITEMS[k].name}</div><div class="bar"><s style="left:35%"></s><u style="left:${pos(k, it.value).toFixed(0)}%"></u></div><div class="val"><b>${val(k, it.value)}</b> <span class="tag" style="color:${GC[it.g]}">${GT[it.g]}</span>${it.side && it.g ? ` <small style="color:var(--mut)">(${it.side} 낮음)</small>` : ''}${prevNote(k, it.value, prev?.items?.[k])}</div></div>`;
  }).join('');

  const kpi = [pg && `<div><span>${esc(areaText(A) || '통증')}</span><i>${A.pain}점 → ${pg.t6}점 이하</i></div>`,
    ...gr.slice(0, 3).map((r) => `<div><span>${r.name}</span><i>${r.now} → ${r.t6}</i></div>`),
    `<div><span>체형 점수</span><i>${score} → ${p.m6}점</i></div>`].filter(Boolean).join('');
  const heights = [100, 160, 215, 255];
  const road = `<div class="rc s0"><div class="rb" style="height:${heights[0]}px"><b>${score}</b><small>지금</small></div><h5>현재</h5><p class="e">${esc(ch.mid[0])}</p></div>` + rm.map((s, i) => `<div class="rc"><div class="rb${i === 2 ? ' top' : ''}" style="height:${heights[i + 1]}px"><b>${s.to}</b><small>+${s.to - score}${s.goal ? ' · 목표' : ''}</small></div><h5>${s.range}<em>${s.title}</em></h5><span class="kind ${s.kc}">${s.kind}</span><dl><dt>몸에서</dt><dd>${s.body}</dd><dt>이렇게 느껴요</dt><dd>${s.feel}</dd><dt>집 5분</dt><dd>${s.home}</dd></dl><div class="chk">${s.arrow ? '→ 다음 단계로<br>' : ''}${s.checks.join('<br>')}</div></div>`).join('');
  const goalLines = gr.map((r) => `<div class="goal"><span>${r.name}</span><i>${r.now}</i><em>→</em><i>${r.t6}</i><em>→</em><i class="ok">${r.t12}</i><small>6개월 · 12개월</small></div>`).join('');

  const study = '한 사람에게 맞춰 설계하고 지도자가 직접 보며 하는 운동이 효과적이라는 연구가 있어요 (만성 요통 분석).';
  const e1 = track.id === 'group'
    ? ['지금 상태에 맞는 시작점이에요', `${esc(track.reasons[0])}. 단계별 그룹 수업으로 시작하고, 분기마다 1:1로 변화를 점검해요.`]
    : [track.id === 'solo' ? '통증이 있을 땐 개인레슨부터' : '내 몸에 맞춘 지도로 시작해요',
      `${esc(track.reasons.join(' · '))} 이어서 ${track.id === 'solo' ? '개인레슨으로 먼저' : '개인 지도와 그룹 수업을 함께'} 시작해요. ${track.id === 'solo' && (A.pain || 0) >= 5 ? '떼필라는 통증이 5점 이상이면 개인레슨을 3개월 이상 먼저 권해요. ' : ''}${study}`];
  const evid = [e1,
    ['정렬 운동은 8주 이상에서 효과가 커져요', '거북목 운동 프로그램을 분석한 연구에서 8주 이상 이어간 프로그램의 개선 폭이 더 큰 경향을 보였어요. 그래서 첫 단계를 3개월로 잡았어요.'],
    ['처음엔 \'신경\', 그다음 \'근육\'이 바뀌어요', '운동 초반 몇 주는 몸이 근육 쓰는 법을 배우는 단계고, 이후 근육 자체가 변해요. 그래서 4~6개월에 자세 변화가 눈에 보이기 시작해요.'],
    ['필라테스는 앉아 일하는 분의 거북목에도 연구됐어요', '앉아서 생활하는 성인의 거북목에 필라테스를 권장할 수 있다고 결론 낸 임상시험이 있어요.']]
    .map((e, i) => `<div><i>${i + 1}</i><b>${e[0]}</b><p>${e[1]}</p></div>`).join('');

  const homes = homePicks(items).map((h) => `<div><span>${h[0]}</span><b>${h[1]}</b><p>${h[2]}</p></div>`).join('');
  const start = { solo: '강사와 상담 후 <b>개인레슨 주 2회</b>로 시작 (3개월)', mix: '<b>개인 주 1회 + 그룹 주 1~2회</b>로 시작', group: '<b>떼 베이직 그룹 수업 주 2~3회</b>로 시작' }[track.id];

  return `<div class="sheet">
  <div class="hd"><b>떼필라 체형분석 결과지</b><p>${esc(c.name)} 님 · ${esc(date)}${coach ? ` · 담당 ${esc(coach)} 강사` : ''} · ${round > 1 ? round + '회차 측정' : '첫 측정'}</p></div>
  <div class="sec"><div class="me"><h2>${esc(c.name)} 님의 이야기를 먼저 정리했어요</h2><div class="tags">${tags}</div>
    <p>"${esc(want)}"라고 하셨죠. ${esc(ch.left[0])}이 몸에 어떤 변화를 만들었는지, 오늘 측정으로 확인했어요.</p>${exp}${caut}</div></div>
  <div class="sec"><h3>지금 내 몸은 이래요</h3><div class="score"><div class="ring2"><svg viewBox="0 0 170 170" width="170" height="170"><circle cx="85" cy="85" r="68" fill="none" stroke="#f0d9c8" stroke-width="20"/><circle cx="85" cy="85" r="68" fill="none" stroke="#D2561C" stroke-width="20" stroke-linecap="round" stroke-dasharray="${(circ * score / 100).toFixed(1)} ${circ.toFixed(1)}" transform="rotate(-90 85 85)"/></svg><b>${score}</b><small>/ 100점</small></div><div><h2>${scoreLabel(score)}이에요</h2>${prevLine}<p>${phrase}.</p></div></div></div>
  <div class="sec"><div class="th">${figs}</div></div>
  <div class="sec"><h3 style="font-size:23px">항목별 상태 <small style="font-size:15px;color:var(--mut);font-weight:400">검은 막대 = 내 위치 · 초록 구간이 정상 범위</small></h3>${rows}</div>
  <div class="sec"><h3>이 결과가 통증과 이렇게 이어져요</h3><div class="link"><div><b>${esc(ch.left[0])}</b>${esc(ch.left[1])}</div><em>→</em><div><b>${esc(ch.mid[0])}</b>${esc(ch.mid[1])}</div><em>→</em><div><b>${esc(ch.right[0])}</b>${esc(ch.right[1])}</div></div>
    ${comment ? `<div class="cm">${esc(comment).replace(/\n/g, '<br>')}${coach ? `<span>- ${esc(coach)} 강사</span>` : ''}</div>` : ''}</div>
  <div class="sec"><h3>${esc(c.name)} 님의 목표를 이루는 1년 로드맵</h3>
    <div class="goalbox"><div class="gb"><small>회원님의 목표 · ${esc(A.period || '6개월')}</small><h4>${esc(want)}</h4><p>${goals[0] ? `1순위 ${esc(goals[0])}` : ''}${goals[1] ? ` → 2순위 ${esc(goals[1])}` : ''}. 오늘 측정한 몸 상태에서 출발해 단계별로 올라가요.</p></div><div class="kpi"><b>목표를 이뤘는지는 이 숫자로 확인해요</b>${kpi}</div></div>
    <h4 class="sub2">1년 동안 이렇게 올라가요 <small>수업 순서 · 몸의 변화 · 다음 단계로 넘어가는 조건</small></h4><div class="road4">${road}</div>
    <div class="trans2">단계 이동은 정해진 날짜가 아니라 <b>재측정 결과</b>로 정해요. 아직 목표에 못 닿았다면 그 단계를 더 이어가요.</div>
    ${goalLines ? `<div style="margin-top:22px">${goalLines}</div>` : ''}
    <h4 class="sub2">왜 이렇게 설계했을까요? <small>운동 연구에서 알려진 내용이에요</small></h4><div class="evid">${evid}</div></div>
  <div class="sec"><h3>그런데, 왜 계속 해야 할까요?</h3>
    <div class="vs"><div class="keep"><b>꾸준히 (수업 + 집에서 5분)</b><big>${p.m12}점</big><p>12개월 뒤에도 유지하고 더 올라가요</p></div><div class="stop"><b>2~3개월 이상 쉬면</b><big>다시 내려가요</big><p>근력이 줄고 생활 습관이 돌아와 점수도 내려가기 쉬워요</p></div></div>
    <div class="why2"><div><b>${sitting ? '하루 6시간 이상 앉는 습관이 매일 되돌려요' : '수업 밖의 생활 습관이 매일 되돌려요'}</b>일주일 수업 시간보다 일상 시간이 훨씬 길어요. 수업 없는 날의 집 5분이 그 사이를 이어 줘요.</div><div><b>잠깐 쉬는 건 괜찮지만, 오래 쉬면 돌아가요</b>몇 주 쉬는 정도는 대부분 유지되지만 2~3개월 이상 쉬면 근력이 줄어든다고 알려져 있어요. 그래서 4주마다 재측정으로 확인해요.</div></div></div>
  <div class="sec"><h3>수업 없는 날은 집에서 5분 · 맨몸운동</h3><div class="home">${homes}</div><p class="tiny">통증이 있으면 바로 멈추고 강사에게 알려 주세요. 5분 운동은 수업 사이를 이어 주는 보조예요.</p></div>
  <div class="next"><h4>지금 바로 이렇게 시작해요</h4><ol><li>${start}</li><li>수업 없는 날, 위 5분 운동 따라 하기</li><li><b>${next}</b> 첫 재측정 · 그 결과로 다음 단계를 정해요</li></ol><small>다음 측정에서 오늘보다 얼마나 달라졌는지 숫자로 보여 드릴게요.</small></div>
  <div class="ft"><b>참고한 연구</b> (1:1과 그룹 수업을 직접 비교한 연구는 많지 않아, 처음 시작하는 분께 개인 지도를 권하는 부분은 현장 지도 원칙을 함께 반영했어요) · 거북목 운동 프로그램 효과 메타분석(근거 수준 낮음~보통) · 앉아 생활하는 성인의 거북목 필라테스 임상시험(J Phys Ther Sci, 2016) · 개인별 맞춤·지도 운동의 만성 요통 효과 체계적 문헌고찰(Ann Intern Med, 2005) · 근력 운동 적응과 중단 관련 연구(신경 적응, 장기 중단 시 근력 감소)<br>※ 본 결과는 운동 참고용 자세 추정치와 목표 시뮬레이션이며 의료 진단이나 효과 보장이 아닙니다. 개인의 생활습관과 운동 빈도에 따라 달라질 수 있어요.</div>
</div>`;
}
