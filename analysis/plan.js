// 문진 답변 + 측정값 → 수업 추천, 목표, 로드맵 문구를 만드는 순수 함수 모음 (화면과 무관)
import { ITEMS } from './metrics.js';

const r1 = (x) => Math.round(x * 10) / 10;

// 수업 추천: solo(개인 우선) / mix(병행) / group(그룹 중심). 떼필라 운영 기준
export function pickTrack({ pain = 0, surgeryWhen = '', score = 100, pilates = '', dx = [], goals = [] }) {
  const first = pilates === '처음이에요';
  const hasDx = dx.some((d) => d && d !== '없음');
  const solo = [];
  if (pain >= 5) solo.push(`통증 ${pain}점`);
  if (surgeryWhen === '6개월 이내') solo.push('최근 수술·시술');
  if (score < 55) solo.push('측정 점수 55점 미만');
  if (pain >= 3 && first) solo.push('통증 3점 이상 + 필라테스 처음');
  if (solo.length) return { id: 'solo', reasons: solo };
  const mix = [];
  if (pain >= 3) mix.push(`통증 ${pain}점`);
  if (first) mix.push('필라테스 처음');
  if (hasDx) mix.push('진단받은 질환');
  if (score < 75 && goals.includes('자세·체형 교정')) mix.push('교정 목적');
  if (mix.length) return { id: 'mix', reasons: mix };
  return { id: 'group', reasons: ['통증이 거의 없고 운동 경험이 있어요'] };
}

// 점수 전망: 95점까지 남은 폭의 43% / 78% / 91% (3·6·12개월)
export function projection(s) {
  const gap = Math.max(95 - s, 3);
  const at = (f) => Math.min(100, Math.round(s + Math.max(gap * f, 1)));
  return { m3: at(0.43), m6: at(0.78), m12: at(0.91) };
}

// 통증 목표: 3개월 · 6개월 (3점 미만이면 목표 없음)
export function painGoal(p) {
  if (p < 3) return null;
  return { t3: Math.max(2, Math.round(p * 0.65)), t6: Math.max(2, Math.round(p * 0.35)) };
}

// 항목별 6개월 · 12개월 목표: 정상 범위의 90% 지점까지 초과분의 75% → 100%
export function goalRows(items) {
  return Object.entries(items)
    .filter(([, it]) => it.g > 0)
    .sort((a, b) => b[1].g - a[1].g)
    .slice(0, 4)
    .map(([k, it]) => {
      const I = ITEMS[k], v = it.value;
      if (I.low) {
        const N = 0.93, t6 = v + (N - v) * 0.75;
        return { k, name: I.name, now: v.toFixed(2), t6: t6.toFixed(2), t12: '정상 범위' };
      }
      const N = I.t[0] * 0.9, t6 = v - (v - N) * 0.75;
      return { k, name: I.name, now: r1(v) + I.unit, t6: r1(t6) + I.unit, t12: r1(N) + I.unit };
    });
}

const HOME = {
  head: ['머리 기울기', '턱 당기기 · 벽 천사', '벽에 등을 대고 턱을 살짝 당겨요 10회 × 2세트'],
  fwd: ['거북목', '턱 당기기 · 벽 천사', '벽에 등을 대고 턱을 살짝 당겨요 10회 × 2세트'],
  sh: ['어깨 높이 차이', '옆구리 늘리기', '앉아서 한쪽 팔을 머리 위로 길게 좌우 30초씩'],
  shift: ['어깨 전방 이동', '벽 천사 · 가슴 열기', '벽에 등을 대고 팔을 천천히 올려요 10회'],
  hip: ['골반', '브릿지 · 클램쉘', '누워서 엉덩이를 들어 올려요 12회 × 2세트'],
  sqhip: ['골반 좌우 차이', '브릿지 · 클램쉘', '누워서 엉덩이를 들어 올려요 12회 × 2세트'],
  knee: ['무릎 모임', '무릎 바깥으로 스쿼트', '무릎이 안쪽으로 모이지 않게 천천히 10회'],
};
const HOME_DEFAULT = [HOME.fwd, HOME.sh, HOME.hip, HOME.knee];

// 집에서 5분 운동: 나쁜 항목 순으로 최대 4개(같은 동작은 한 번만), 모자라면 기본 동작으로 채움
export function homePicks(items) {
  const out = [], seen = new Set();
  const add = (h) => { if (!seen.has(h[1]) && out.length < 4) { seen.add(h[1]); out.push(h); } };
  Object.entries(items).filter(([, it]) => it.g > 0).sort((a, b) => b[1].g - a[1].g).forEach(([k]) => add(HOME[k]));
  HOME_DEFAULT.forEach(add);
  return out;
}

const WORK = {
  '주로 앉아서 (6시간 이상)': ['하루 6시간 이상 앉기', '머리가 앞으로 나가고 어깨가 말려요'],
  '서서 일함': ['오래 서서 일하기', '체중이 한쪽 다리와 골반에 쏠려요'],
  '활동이 많음': ['활동량이 많은 일', '한쪽 근육을 반복해서 쓰게 돼요'],
  '육아·집안일': ['안고 들고 숙이는 동작', '어깨와 허리가 한쪽으로 쏠려요'],
};
const MEAN = {
  fwd: '목과 어깨 근육이 계속 당겨져요', sh: '한쪽 어깨 근육이 더 긴장해요', hip: '골반이 기울어 허리에 부담이 가요',
  knee: '무릎에 체중이 안쪽으로 실려요', head: '목 한쪽에 힘이 쏠려요', shift: '어깨가 앞으로 말려요', sqhip: '좌우 힘의 차이가 생겨요',
};

// 생활 → 측정 → 통증 연결 3칸
export function chain(ans, items, score) {
  const w = WORK[ans.work] || [ans.workOther || ans.work || '평소 생활 자세', '몸이 한쪽 습관에 익숙해져요'];
  const bad = Object.entries(items).filter(([, it]) => it.g > 0).sort((a, b) => b[1].g - a[1].g).slice(0, 2);
  const mid = bad.length
    ? [bad.map(([k, it]) => `${ITEMS[k].name} ${k === 'knee' ? it.value.toFixed(2) : r1(it.value) + ITEMS[k].unit}`).join(' · '), MEAN[bad[0][0]]]
    : ['정렬이 대체로 양호해요', '지금의 균형을 지키는 게 목표예요'];
  const area = [...(ans.painAreas || []), ans.painAreaOther].filter(Boolean).join('·');
  const right = ans.pain > 0
    ? [`${area || '불편한 곳'} 통증 ${ans.pain}점`, '쌓인 긴장이 뭉침과 통증으로 나타나요']
    : ['지금은 통증이 없어요', '미리 관리하면 통증을 예방할 수 있어요'];
  return { left: w, mid, right, score };
}

const QUIT = {
  '효과를 모르겠어서': '4주마다 숫자로 변화를 확인하고',
  '시간이 없어서': '수업 사이는 집 5분 운동으로 부담을 줄이고',
  '비용 부담': '단계에 맞춰 수업 횟수를 조절하고',
  '통증·부상': '통증을 먼저 낮추는 순서로 시작하고',
  '지루해서': '단계마다 새로운 동작과 목표를 두고',
  '이사·환경 변화': '가까운 곳에서 꾸준히 이어갈 수 있게 하고',
  '강사·분위기가 안 맞아서': '내 상태를 아는 담당 강사와 함께하고',
};
const STYLE = {
  '혼자 집중': '개인레슨으로 집중해서', '같이 하는 분위기': '함께하는 그룹 수업 분위기를 살려', '땀나는 강한 운동': '후반부엔 강도를 올려',
  '천천히 부드러운 운동': '천천히 부드럽게 시작해', '정해진 시간 수업': '정해진 시간에 꾸준히', '내가 정하는 자유 일정': '일정에 맞춰 유연하게', '기록·숫자로 확인': '숫자로 확인하며',
};

// 지난 운동 경험 한 단락 (그만둔 이유와 선호 방식 반영)
export function experienceNote(ans) {
  const quit = [...(ans.quit || []).filter((q) => q !== '지금도 하고 있어요'), ans.quitOther].filter(Boolean);
  const fixes = quit.map((q) => QUIT[q]).filter(Boolean);
  const styles = (ans.style || []).map((s) => STYLE[s]).filter(Boolean);
  if (quit.length && (fixes.length || styles.length)) {
    const parts = [...fixes, ...styles.slice(0, 1).map((s) => s.replace(/([가-힣])$/, '$1') )];
    return `"${quit.join(', ')}" 이유로 그만두셨다고 하셨어요. 그래서 이번엔 ${parts.join(' ')} 설계했어요.`;
  }
  if (styles.length) return `${(ans.style || []).slice(0, 2).join(', ')}을(를) 좋아하신다고 하셔서 ${styles.slice(0, 2).join(' ')} 설계했어요.`;
  return '';
}

// 수업 로드맵 3단계 (추천 유형별)
export function roadmap(trackId, ctx) {
  const { score, pain } = ctx;
  const p = projection(score), pg = painGoal(pain);
  const cond = pg ? `통증 ${Math.min(4, pg.t3)}점 이하` : '통증 없이 유지';
  const base = [
    { range: '1~3개월', title: '통증 줄이기 · 기본기', body: '올바른 근육 쓰는 법을 배워요', feel: '어깨 으쓱하는 습관을 스스로 알아차려요', home: '턱 당기기 · 브릿지', to: p.m3 },
    { range: '4~6개월', title: '자세 바로잡기', body: '약한 등·복부 근육에 힘이 붙어요', feel: '오래 앉아도 덜 뻐근하고, 사진 속 자세가 달라져요', home: '옆구리 늘리기 · 벽 천사', to: p.m6, goal: true },
    { range: '7~12개월', title: '내 것으로 굳히기', body: '근력과 습관이 자리 잡아요', feel: '수업 없는 날도 바른 자세가 유지돼요', home: '주 3회로 유지', to: p.m12 },
  ];
  const K = {
    solo: [['개인레슨 · 주 2회', 'k1'], ['개인 1회 + 그룹 1~2회', 'k2'], ['그룹 2~3회 + 분기별 1:1', 'k3']],
    mix: [['개인 1회 + 그룹 1~2회', 'k1'], ['그룹 2~3회 + 개인 월 1회', 'k2'], ['그룹 2~3회 + 분기별 1:1', 'k3']],
    group: [['그룹 떼 베이직 · 주 2~3회', 'k1'], ['그룹 떼 코어 · 주 2~3회', 'k2'], ['그룹 코어→파워 + 분기별 1:1', 'k3']],
  }[trackId];
  const next = {
    solo: [[`☐ ${cond}`, '☐ 기본 동작 익힘'], [pg ? '☐ 통증 2점 이하' : '☐ 통증 없이 유지', `☐ 체형 점수 ${p.m6}점`], ['☐ 점수 유지', '☐ 분기마다 1:1로 재점검']],
    mix: [['☐ 기본 동작 익힘', pg ? `☐ ${cond}` : '☐ 통증 없이 유지'], [pg ? '☐ 통증 2점 이하' : '☐ 자세 변화 확인', `☐ 체형 점수 ${p.m6}점`], ['☐ 점수 유지', '☐ 분기마다 1:1로 재점검']],
    group: [['☐ 기본 동작 익힘', '☐ 4주 재측정 확인'], [`☐ 체형 점수 ${p.m6}점`, '☐ 더 높은 단계 도전'], ['☐ 점수 유지', '☐ 분기마다 1:1로 재점검']],
  }[trackId];
  return base.map((b, i) => ({ ...b, kind: K[i][0], kc: K[i][1], checks: next[i], arrow: i < 2 }));
}

export const TRACK_TEXT = {
  solo: { title: '통증이 있을 땐 개인레슨부터', evidence: true },
  mix: { title: '내 몸에 맞춘 지도로 시작해요', evidence: true },
  group: { title: '지금 상태에 맞는 시작점이에요', evidence: false },
};
