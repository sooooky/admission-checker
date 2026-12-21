// "모집단위" 칸에서 학과·학부 이름만 모집단위로 남기고, 나머지는 모두 세부유형(전형 등)으로 나눕니다.
// 예) "학생부종합(네오르네상스) 경영학과" → 세부유형 "학생부종합(네오르네상스)", 모집단위 "경영학과"
//     "경영학과(학생부교과-지역균형)"     → 세부유형 "학생부교과-지역균형", 모집단위 "경영학과"
//     "간호학과 지역인재 야간"            → 세부유형 "지역인재 야간", 모집단위 "간호학과"

/** 전형(세부유형)을 나타내는 말 */
const TRACK = /(학생부|교과|종합|논술|실기|실적|특기|전형|추천|지역균형|지역인재|기회균형|고른기회|농어촌|특성화|재직자|사회통합|사회배려|저소득|기초생활|차상위|장애인|특수교육|서해5도|만학도|일반고|일반학생|일반전형|^일반$|면접|서류|수능|정원외|정원내|국가보훈|보훈|다문화|군위탁|탐구|인재|우수자|창의|잠재|학교장|학교생활|단계|성인학습자|최저|교과성적|적성|대안학교|선교사|자녀|추가|수시|정시)/;
/** 붙여 쓴 값에서 앞쪽 전형 이름 (예: "학생부교과경영학과") */
const GLUED_TRACK_PREFIX =
  /^(학생부\s*교과|학생부\s*종합|학생부|교과\s*성적\s*우수자?|교과|종합|논술\s*우수자?|논술|실기\s*우수자?|실기|특기자|지역\s*균형|지역\s*인재|기회\s*균형|고른\s*기회|농어촌\s*학생|농어촌|특성화고|일반고|일반\s*학생|일반\s*전형|면접\s*전형|서류\s*전형)/;
/** 학과·학부(모집단위)를 나타내는 끝말 */
const MAJOR_END = /(학과|학부|전공|계열|과정|대학|학|과|부|광역|자율전공|자유전공|단과대)$/;
const STRONG_MAJOR_END = /(학과|학부|전공|계열|과정|자율전공|자유전공)$/;
/** 괄호 안이 전공 이름이면 모집단위에 남김 (예: "디자인학부(시각디자인전공)") */
const MAJOR_PAREN = /(전공|학과|트랙|과정|계열)$/;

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
const baseOf = (t: string) => t.replace(/[(（][^()（）]*[)）]$/, '').trim();
const looksMajor = (t: string) => {
  const base = baseOf(t);
  if (!base) return false;
  // "학과·학부·전공"으로 끝나면 이름에 "창의·인재" 등이 있어도 모집단위 (단, "전형"이 들어가면 전형)
  if (STRONG_MAJOR_END.test(base) && !/전형/.test(base)) return true;
  return !looksTrack(base) && MAJOR_END.test(base);
};

/** 학과 낱말 뒤 괄호: 전공 이름이면 모집단위에, 그 밖이면 세부유형으로 */
function splitParen(t: string): { major: string; extra: string } {
  const m = t.match(/^(.*?)[(（]([^()（）]*)[)）]$/);
  if (!m || !looksMajor(m[1])) return { major: t, extra: '' };
  return MAJOR_PAREN.test(m[2].trim()) ? { major: t, extra: '' } : { major: m[1].trim(), extra: m[2].trim() };
}

export interface SplitResult {
  track: string;
  major: string;
}

/** 학과 이름 외에 나눌 것이 없으면 null */
export function splitMajor(raw: string): SplitResult | null {
  const s = clean(raw);
  if (!s) return null;
  const ts = tokens(s);

  // 모집단위가 될 낱말: 학과 끝말로 끝나는 마지막 낱말
  let mi = -1;
  for (let i = ts.length - 1; i >= 0; i--) {
    if (looksMajor(ts[i])) {
      mi = i;
      break;
    }
  }

  if (mi < 0) {
    // 붙여 쓴 경우: 알려진 전형 이름으로 시작하고 나머지가 학과 이름이면 나눔
    const g = s.match(GLUED_TRACK_PREFIX);
    if (g && ts.length === 1) {
      const rest = s.slice(g[0].length).trim();
      if (rest && looksMajor(rest)) {
        const p = splitParen(rest);
        return { track: clean([g[0], p.extra].filter(Boolean).join(' ')), major: p.major };
      }
    }
    return null;
  }

  // 학과 낱말 바로 앞의 전형 아닌 짧은 낱말은 학과 이름의 일부로 (예: "컴퓨터 공학과")
  let start = mi;
  while (start - 1 >= 0 && !looksTrack(ts[start - 1]) && !/[()（）]/.test(ts[start - 1]) && !looksMajor(ts[start - 1])) start--;
  // 단, 맨 앞까지 다 붙여지면(나머지가 없으면) 원래대로 학과 낱말만
  const majorTokens = ts.slice(start, mi + 1);
  let majorWord = majorTokens.join(' ');

  // 붙여 쓴 첫 낱말 처리 (예: "학생부교과경영학과 지역균형")
  const extraTrack: string[] = [];
  if (majorTokens.length === 1) {
    const g = majorWord.match(GLUED_TRACK_PREFIX);
    const rest = g ? majorWord.slice(g[0].length).trim() : '';
    if (g && rest && looksMajor(rest)) {
      extraTrack.push(g[0]);
      majorWord = rest;
    }
  }
  const p = splitParen(majorWord);
  const track = clean([...ts.slice(0, start), ...extraTrack, ...ts.slice(mi + 1), p.extra].filter(Boolean).join(' '));
  if (!track) return null;
  return { track, major: clean(p.major) };
}

/** 기존 세부유형에 나눈 내용을 덧붙임 (겹치는 말은 한 번만) */
export function mergeTrack(existing: string, add: string): string {
  const e = existing.trim();
  const a = add.trim();
  if (!e) return a;
  if (!a) return e;
  const squash = (x: string) => x.replace(/\s/g, '');
  if (squash(e).includes(squash(a))) return e;
  if (squash(a).includes(squash(e))) return a;
  const seen = new Set<string>();
  return [...tokens(e), ...tokens(a)].filter((t) => (seen.has(squash(t)) ? false : (seen.add(squash(t)), true))).join(' ');
}
