// 체형분석 계산식 (MediaPipe Pose 33개 관절, 좌표는 0~1 정규화 → w,h로 픽셀 환산)
// 스크리닝용 추정치: 의료 진단 아님.
export const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28 };

const px = (p, w, h) => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 1 });
const deg = (r) => (r * 180) / Math.PI;

// 두 점을 이은 선이 수평에서 기운 각도(절댓값)와 더 낮은 쪽
export function tilt(lm, li, ri, w, h) {
  const a = px(lm[li], w, h), b = px(lm[ri], w, h);
  const angle = Math.abs(deg(Math.atan2(a.y - b.y, Math.abs(a.x - b.x))));
  return { value: angle, side: a.y > b.y ? '왼쪽' : '오른쪽' };
}

// 측면: 귀-어깨 선이 수직에서 앞으로 기운 각도 (카메라 쪽 귀/어깨 사용)
export function forwardHead(lm, w, h) {
  const left = (lm[L.lEar].visibility ?? 1) >= (lm[L.rEar].visibility ?? 1);
  const e = px(lm[left ? L.lEar : L.rEar], w, h), s = px(lm[left ? L.lSh : L.rSh], w, h);
  return { value: deg(Math.atan2(Math.abs(e.x - s.x), Math.abs(s.y - e.y))) };
}

// 측면: 어깨가 골반보다 앞(또는 뒤)으로 나간 정도, 몸통 길이 대비 %
export function shoulderShift(lm, w, h) {
  const left = (lm[L.lSh].visibility ?? 1) >= (lm[L.rSh].visibility ?? 1);
  const s = px(lm[left ? L.lSh : L.rSh], w, h), p = px(lm[left ? L.lHip : L.rHip], w, h);
  return { value: (Math.abs(s.x - p.x) / Math.hypot(s.x - p.x, s.y - p.y)) * 100 };
}

// 정면 스쿼트: 무릎 간격 / 발목 간격 (1 미만이면 무릎이 안쪽으로 모임)
export function kneeRatio(lm, w, h) {
  const d = (i, j) => Math.abs(px(lm[i], w, h).x - px(lm[j], w, h).x);
  return { value: d(L.lKnee, L.rKnee) / Math.max(d(L.lAnk, L.rAnk), 1) };
}

export const hipY = (lm) => (lm[L.lHip].y + lm[L.rHip].y) / 2;

export function median(xs) {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// 등급: 0 정상, 1 주의, 2 교정 필요. lowerIsWorse면 값이 작을수록 나쁨
export function grade(v, t1, t2, lowerIsWorse = false) {
  if (lowerIsWorse) return v >= t1 ? 0 : v >= t2 ? 1 : 2;
  return v < t1 ? 0 : v < t2 ? 1 : 2;
}

// 항목 정의: 기준값, 추천 떼필라 동작
export const ITEMS = {
  head:  { name: '머리 기울기',       unit: '°', t: [2.5, 5],  test: 'front', fix: '시팅 넥 스트레칭 · 머메이드' },
  sh:    { name: '어깨 높이 차이',     unit: '°', t: [2, 4],    test: 'front', fix: '머메이드 · 암워크 스트랩 다운' },
  hip:   { name: '골반 높이 차이',     unit: '°', t: [2, 4],    test: 'front', fix: '브릿지 · 사이드 라잉 풋워크' },
  fwd:   { name: '거북목 (머리 전방)', unit: '°', t: [15, 25],  test: 'side',  fix: '체스트 리프트 · 스완' },
  shift: { name: '어깨 전방 이동',     unit: '%', t: [10, 20],  test: 'side',  fix: '암워크 스트랩 다운 · 스완' },
  knee:  { name: '스쿼트 무릎 모임',   unit: '',  t: [0.9, 0.75], low: true, test: 'squat', fix: '풋워크 V포지션 · 사이드 스플릿' },
  sqhip: { name: '스쿼트 골반 비대칭', unit: '°', t: [3, 6],    test: 'squat', fix: '싱글 레그 풋워크 · 브릿지' },
};

// 교정 필요 2개 이상 또는 주의 4개 이상이면 베이직부터
export function recommendLevel(grades) {
  const bad = grades.filter((g) => g === 2).length, warn = grades.filter((g) => g === 1).length;
  if (bad >= 2 || warn >= 4) return '떼 베이직';
  if (bad === 1 || warn >= 2) return '떼 코어';
  return '떼 파워';
}

// 체형 점수: 정상 0 · 주의 25 · 교정 필요 60 감점의 평균을 100에서 뺌
const PENALTY = [0, 0.25, 0.6];
export const score = (gs) => Math.round(100 - (100 * gs.reduce((s, g) => s + PENALTY[g], 0)) / gs.length);
export const scoreLabel = (s) => (s >= 85 ? '안정적인 정렬' : s >= 70 ? '관리가 필요한 정렬' : '집중 교정이 필요한 정렬');

// 4주 맞춤 프로그램: 집중 동작 2개를 2·3주차에 배치
export function program(fixes) {
  return [
    ['1주차', '호흡과 골반 중립 익히기', '풋워크 V포지션 · 브릿지'],
    ['2주차', '집중 교정 ①', fixes[0] ?? '코어 안정화 · 풋워크'],
    ['3주차', '집중 교정 ②', fixes[1] ?? fixes[0] ?? '전신 연결 동작'],
    ['4주차', '통합 · 재측정', '배운 동작 통합 후 같은 방법으로 재측정'],
  ];
}

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('sv-SE');
}

// 지난 측정 대비: 양수면 개선 (knee는 클수록 좋음)
export const improvement = (k, prev, cur) => (ITEMS[k].low ? cur - prev : prev - cur);
