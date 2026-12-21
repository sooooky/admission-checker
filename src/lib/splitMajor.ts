// "모집단위" 칸에 전형(세부유형)과 학과·학부가 함께 적힌 경우 나눕니다.
// 예) "학생부종합(네오르네상스) 경영학과" → 세부유형 "학생부종합(네오르네상스)", 모집단위 "경영학과"
//     "경영학과(학생부교과-지역균형)"     → 세부유형 "학생부교과-지역균형", 모집단위 "경영학과"

/** 전형(세부유형)을 나타내는 말 */
const TRACK = /(학생부|교과|종합|논술|실기|실적|특기|전형|추천|지역균형|지역인재|기회균형|고른기회|농어촌|특성화|재직자|사회통합|사회배려|저소득|기초생활|차상위|장애인|특수교육|서해5도|만학도|일반고|일반학생|일반전형|면접|서류|수능|정원외|정원내|국가보훈|보훈|다문화|군위탁|탐구|인재|우수자|창의|잠재|학교장|학교생활|단계|성인학습자)/;
/** 학과·학부(모집단위)를 나타내는 끝말 */
const MAJOR_END = /(학과|학부|전공|계열|과정|대학|학|과|부|광역|자율전공|자유전공|단과대)$/;

const clean = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s\-–·/|,]+|[\s\-–·/|,]+$/g, '').trim();

/** 괄호 묶음을 깨지 않고 공백·구분자로 나눔 */
function tokens(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of s) {
    if ('([{（［'.includes(ch)) depth++;
    if (')]}）］'.includes(ch)) depth = Math.max(0, depth - 1);
    if (depth === 0 && /[\s/|·,]/.test(ch)) {
      if (cur) out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const looksTrack = (t: string) => TRACK.test(t);
const STRONG_MAJOR_END = /(학과|학부|전공|계열|과정)$/;
const looksMajor = (t: string) => {
  const base = t.replace(/\(.*\)$/, '');
  // "학과·학부·전공"으로 끝나면 이름에 "창의·인재" 등이 있어도 모집단위로 (단, "전형"이 들어가면 전형)
  if (STRONG_MAJOR_END.test(base) && !/전형/.test(base)) return true;
  return !looksTrack(base) && MAJOR_END.test(base);
};

export interface SplitResult {
  track: string;
  major: string;
}

/** 나눌 것이 없으면 null */
export function splitMajor(raw: string): SplitResult | null {
  const s = clean(raw);
  if (!s || !looksTrack(s)) return null;

  // 1) "경영학과(학생부교과-지역균형)" : 학과 뒤 괄호 안이 전형
  const paren = s.match(/^([^()]+?)\s*[(（]([^()]+)[)）]$/);
  if (paren && looksMajor(paren[1].trim()) && looksTrack(paren[2])) return { major: clean(paren[1]), track: clean(paren[2]) };

  // 2) 낱말로 나눠 학과 끝말로 끝나는 쪽을 모집단위로
  const ts = tokens(s);
  if (ts.length >= 2) {
    // 뒤쪽부터 학과 낱말을 모음 (예: "... 컴퓨터 공학과" 처럼 띄어 쓴 경우 포함)
    let i = ts.length - 1;
    if (looksMajor(ts[i])) {
      while (i - 1 >= 0 && !looksTrack(ts[i - 1]) && !/[()]/.test(ts[i - 1])) i--;
      const major = clean(ts.slice(i).join(' '));
      const track = clean(ts.slice(0, i).join(' '));
      if (track && looksTrack(track)) return { track, major };
    }
    // 앞쪽이 학과, 뒤쪽이 전형 (예: "경영학과 학생부교과")
    let j = 0;
    while (j < ts.length && looksMajor(ts[j])) j++;
    if (j > 0 && j < ts.length) {
      const major = clean(ts.slice(0, j).join(' '));
      const track = clean(ts.slice(j).join(' '));
      if (looksTrack(track)) return { track, major };
    }
  }
  // 3) 붙여 쓴 경우 "학생부교과경영학과" 같은 건 안전하게 나누기 어려워 그대로 둠
  return null;
}
