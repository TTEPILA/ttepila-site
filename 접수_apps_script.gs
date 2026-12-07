// 본사 홈페이지 폼 → 해당 지점 구글시트. 새 지점은 BRANCHES에 한 줄만 추가.
const BRANCHES = {
  '대구': '1L7t13ndSo2se9Z9QB9gZCYY2_Inh1CcMZINgsbkBKec', // 1호점 지점 시트
};
const KINDS = {
  crew:  { tab: '크루문의', cols: [['name','이름'],['phone','연락처'],['interest','관심 수업'],['slots','운동 희망 시간대'],['way','연락 방법'],['ctime','연락 편한 시간'],['type','구분']] },
  apply: { tab: '강사지원', cols: [['name','이름'],['phone','연락처'],['role','지원 분야'],['career','경력'],['message','자기소개']] },
};

function doPost(e) {
  const p = Object.fromEntries(Object.entries(e.parameters).map(([k, v]) => [k, v.join(', ')])); // 체크박스 복수 선택은 쉼표로 합침
  const kind = KINDS[p.kind], id = BRANCHES[p.branch];
  if (p['bot-field'] || !kind || !id) return out('ignored'); // 스팸·잘못된 요청은 조용히 무시
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const ss = SpreadsheetApp.openById(id);
    const sh = ss.getSheetByName(kind.tab) || ss.insertSheet(kind.tab);
    if (!sh.getLastRow()) sh.appendRow(['접수일시', ...kind.cols.map(c => c[1]), '처리상태', '메모']);
    const safe = v => { v = String(v || '').slice(0, 1000); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    const d = String(p.phone || '').replace(/\D/g, '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
    sh.appendRow([new Date(), ...kind.cols.map(c => safe(c[0] === 'phone' ? d : p[c[0]])), '신규', '']);
  } finally { lock.releaseLock(); }
  return out('ok');
}
function out(s) { return ContentService.createTextOutput(s); }
