// "기존 목록에 추가" 불러오기: 같은 학생·같은 원서를 찾아 빈칸·더 자세한 값만 보완하고, 없는 원서만 추가합니다.
// 결과 기록·메모·등록 표시는 건드리지 않습니다. 수험번호가 없는 파일도 대학·모집단위로 같은 원서를 찾습니다.
import type { Application, Student, VaultData } from './types';
import { hasMinReq, newId, parseAdm, parseMinReq } from './types';
import { normalizeBirth, normalizePhone, normalizeUniv } from './format';
import { findUniversity } from './univLookup';
import { splitMajor } from './splitMajor';
import type { ColumnMapping, SheetData } from './excel';
import { periodOf, splitTrackMajor } from './excel';

// ───────── 들어온 자료 ─────────
export interface InStudent {
  key: string;
  name: string;
  birth: string;
  phone: string;
  memo: string;
  grade: string;
  classNo: string;
  number: string;
}
export interface InApp {
  key: string;
  student: InStudent;
  university: string;
  track: string;
  major: string;
  examNo: string;
  minReq: Application['minReq'];
  admType?: Application['admType'];
  gun?: Application['gun'];
  period?: Application['period'];
}

export function parseIncoming(sheet: SheetData, m: ColumnMapping) {
  const get = (row: string[], i: number) => (i >= 0 ? (row[i] ?? '').trim() : '');
  const students = new Map<string, InStudent>();
  const apps: InApp[] = [];
  let skippedRows = 0;
  sheet.rows.forEach((row, ri) => {
    const name = get(row, m.name);
    if (!name) {
      skippedRows++;
      return;
    }
    const birth = normalizeBirth(get(row, m.birth));
    const phone = normalizePhone(get(row, m.phone));
    const key = `${name}|${birth}|${phone}`;
    const st = students.get(key) ?? { key, name, birth, phone, memo: '', grade: '', classNo: '', number: '' };
    st.memo ||= get(row, m.memo);
    st.grade ||= get(row, m.grade);
    st.classNo ||= get(row, m.classNo);
    st.number ||= get(row, m.number);
    students.set(key, st);
    m.groups.forEach((g, gi) => {
      const university = normalizeUniv(get(row, g.univ));
      if (!university) return;
      const tm = splitTrackMajor(get(row, g.track), get(row, g.major));
      apps.push({
        key: `${ri}:${gi}`,
        student: st,
        university,
        ...tm,
        examNo: get(row, g.examNo).replace(/\s/g, ''),
        minReq: parseMinReq(get(row, g.minReq)),
        ...parseAdm(get(row, g.admType), get(row, g.gun)),
        ...periodOf(get(row, g.admType)),
      });
    });
  });
  return { students: [...students.values()], apps, skippedRows };
}

// ───────── 비교 규칙 ─────────
const squash = (s: string) => s.replace(/\s/g, '');
const univBase = (s: string) => squash(s).replace(/[(（].*$/, '').replace(/(대학교|대학|대)$/, '');

/** 같은 대학인지 ("경희대" = "경희대학교", "건국대학교" ⊃ "건국대학교(서울)") */
export function sameUniv(a: string, b: string): boolean {
  if (squash(a) === squash(b)) return true;
  const A = findUniversity(a).map((d) => d.name);
  const B = findUniversity(b).map((d) => d.name);
  if (A.length && B.length) return A.some((x) => B.includes(x));
  // 목록에 없는 대학(전문대 등): 대학교·대학·대 끝말과 괄호를 빼고 비교, 괄호(캠퍼스)가 둘 다 있으면 같아야 함
  const ca = squash(a).match(/[(（](.*?)[)）]/)?.[1];
  const cb = squash(b).match(/[(（](.*?)[)）]/)?.[1];
  return univBase(a) === univBase(b) && (!ca || !cb || ca === cb);
}

/** b 가 a 보다 더 자세한 대학 이름인지 (캠퍼스가 정해짐) */
function moreSpecificUniv(old: string, neu: string): boolean {
  if (squash(old) === squash(neu)) return false;
  const A = findUniversity(old);
  const B = findUniversity(neu);
  if (A.length > 1 && B.length === 1 && A.some((x) => x.name === B[0].name)) return true;
  return !/[(（]/.test(old) && /[(（]/.test(neu) && univBase(old) === univBase(neu);
}

const majorKey = (m: string) => squash(splitMajor(m)?.major ?? m).replace(/(학과|학부|전공|과|부)$/, '');
function sameMajor(a: string, b: string): boolean {
  const x = majorKey(a);
  const y = majorKey(b);
  if (!x || !y) return false;
  return x === y || (Math.min(x.length, y.length) >= 2 && (x.includes(y) || y.includes(x)));
}

/** 새 값이 기존 값을 포함하면서 더 길면 "더 자세한 값" */
const isRefinement = (old: string, neu: string) => !!old && !!neu && squash(neu) !== squash(old) && squash(neu).includes(squash(old));

// ───────── 계획 ─────────
export interface FieldChange {
  field: 'university' | 'track' | 'major' | 'examNo' | 'period' | 'minReq' | 'admType';
  label: string;
  from: string;
  to: string;
  /** fill: 빈칸 채우기, refine: 더 자세한 값으로 바꾸기 */
  kind: 'fill' | 'refine';
}

export type StudentChoice = Record<string, string>; // 들어온 학생 key → 기존 student id | 'new' | 'skip'

export interface PlanItem {
  inc: InApp;
  /** 같은 학생: 기존 학생 (없으면 새 학생) */
  student?: Student;
  /** skip: 학생을 건너뛰어 불러오지 않음 */
  kind: 'same' | 'similar' | 'new' | 'skip';
  target?: Application;
  /** 비슷한 원서 후보 (같은 대학의 원서들) */
  candidates: Application[];
  /** similar 의 기본 선택: 합칠 원서 id 또는 'new' */
  suggestion?: string;
  changes: FieldChange[];
}

export interface StudentPlan {
  inc: InStudent;
  /** same: 기존 학생 / new: 새 학생 / ambiguous: 확인 필요 / skip: 건너뜀 */
  kind: 'same' | 'new' | 'ambiguous' | 'skip';
  /**
   * 새 학생·확인 필요·건너뜀인 이유
   * noName: 같은 이름 없음 / birthDiff: 이름은 같고 생년월일이 다름 / dupName: 같은 이름이 여럿
   */
  reason?: 'noName' | 'birthDiff' | 'dupName';
  /** 선생님이 직접 고른 경우 */
  chosen?: boolean;
  student?: Student;
  candidates: Student[];
  changes: { field: string; label: string; from: string; to: string }[];
}

export interface Plan {
  students: StudentPlan[];
  items: PlanItem[];
  skippedRows: number;
}

/** 이름 비교용: 공백·괄호 안 내용(예: 홍길동(1), 홍길동 (A))·끝 숫자/기호를 뺌 */
export const nameKey = (n: string) =>
  n
    .replace(/[(（[].*?[)）\]]/g, '')
    .replace(/[\s·.]/g, '')
    .replace(/(?<=[가-힣])[0-9A-Za-z*]+$/, '');

type Match = Pick<StudentPlan, 'kind' | 'student' | 'candidates' | 'reason' | 'chosen'>;

function matchStudent(inc: InStudent, base: Student[], choice: StudentChoice, onlyExisting: boolean): Match {
  const key = nameKey(inc.name);
  const sameName = key ? base.filter((s) => nameKey(s.name) === key) : [];
  const chosen = choice[inc.key];
  if (chosen === 'new') return { kind: 'new', candidates: sameName, chosen: true, reason: sameName.length ? 'birthDiff' : 'noName' };
  if (chosen === 'skip') return { kind: 'skip', candidates: sameName, chosen: true, reason: sameName.length ? 'birthDiff' : 'noName' };
  if (chosen) {
    const s = base.find((x) => x.id === chosen);
    if (s) return { kind: 'same', student: s, candidates: sameName, chosen: true };
  }
  const r = autoMatch(inc, sameName);
  // "기존 학생만 보완": 목록에 없는 학생은 건너뜀 (확인 필요는 그대로 두어 선생님이 고를 수 있게)
  if (onlyExisting && r.kind === 'new') return { ...r, kind: 'skip' };
  return r;
}

function autoMatch(inc: InStudent, sameName: Student[]): Match {
  if (!sameName.length) return { kind: 'new', candidates: [], reason: 'noName' };
  if (inc.birth) {
    const b = sameName.filter((s) => s.birth === inc.birth);
    if (b.length === 1) return { kind: 'same', student: b[0], candidates: [] };
    if (b.length > 1) return { kind: 'ambiguous', candidates: b, reason: 'dupName' };
    // 기존 학생에 생년월일이 비어 있고 같은 이름이 한 명뿐이면 같은 학생
    if (sameName.length === 1 && !sameName[0].birth) return { kind: 'same', student: sameName[0], candidates: [] };
    // 이름은 같은데 생년월일이 다름 → 바로 새 학생으로 넣지 않고 선생님 확인
    return { kind: 'ambiguous', candidates: sameName, reason: 'birthDiff' };
  }
  if (inc.phone) {
    const p = sameName.filter((s) => s.phone === inc.phone);
    if (p.length === 1) return { kind: 'same', student: p[0], candidates: [] };
  }
  if (sameName.length === 1) return { kind: 'same', student: sameName[0], candidates: [] };
  return { kind: 'ambiguous', candidates: sameName, reason: 'dupName' };
}

function studentChanges(s: Student, inc: InStudent): StudentPlan['changes'] {
  const out: StudentPlan['changes'] = [];
  const add = (field: keyof Student, label: string, v: string) => {
    if (v && !s[field]) out.push({ field, label, from: '', to: v });
  };
  add('birth', '생년월일', inc.birth);
  add('phone', '핸드폰', inc.phone);
  add('grade', '학년', inc.grade);
  add('classNo', '반', inc.classNo);
  add('number', '번호', inc.number);
  add('memo', '학생 메모', inc.memo);
  return out;
}

function appChanges(t: Application, inc: InApp, refine: boolean): FieldChange[] {
  const out: FieldChange[] = [];
  const text = (field: 'track' | 'major' | 'examNo', label: string) => {
    const old = (t[field] ?? '').trim();
    const neu = inc[field].trim();
    if (!neu || squash(old) === squash(neu)) return;
    if (!old) out.push({ field, label, from: '', to: neu, kind: 'fill' });
    else if (refine && field !== 'examNo' && isRefinement(old, neu)) out.push({ field, label, from: old, to: neu, kind: 'refine' });
  };
  if (refine && moreSpecificUniv(t.university, inc.university))
    out.push({ field: 'university', label: '대학명', from: t.university, to: inc.university, kind: 'refine' });
  text('track', '세부유형');
  text('major', '모집단위');
  text('examNo', '수험번호');
  if (!t.period && inc.period) out.push({ field: 'period', label: '시기', from: '', to: inc.period, kind: 'fill' });
  if (!hasMinReq(t.minReq) && hasMinReq(inc.minReq)) out.push({ field: 'minReq', label: '수능최저', from: '', to: inc.minReq ?? '', kind: 'fill' });
  if (!t.admType && inc.admType && inc.admType !== '수시')
    out.push({ field: 'admType', label: '모집시기', from: '', to: inc.admType + (inc.gun ? ` ${inc.gun}군` : ''), kind: 'fill' });
  return out;
}

export function buildPlan(sheet: SheetData, mapping: ColumnMapping, base: VaultData, opt: { refine: boolean; studentChoice: StudentChoice; onlyExisting?: boolean }): Plan {
  const { students: incStudents, apps, skippedRows } = parseIncoming(sheet, mapping);
  const sp = new Map<string, StudentPlan>();
  for (const inc of incStudents) {
    const r = matchStudent(inc, base.students, opt.studentChoice, !!opt.onlyExisting);
    sp.set(inc.key, { inc, ...r, changes: r.student ? studentChanges(r.student, inc) : [] });
  }
  const items: PlanItem[] = [];
  for (const inc of apps) {
    const s = sp.get(inc.student.key)!;
    if (s.kind === 'skip' || (s.kind === 'ambiguous' && opt.onlyExisting)) {
      items.push({ inc, kind: 'skip', candidates: [], changes: [] });
      continue;
    }
    if (s.kind !== 'same' || !s.student) {
      items.push({ inc, kind: 'new', candidates: [], changes: [] });
      continue;
    }
    const mine = base.applications.filter((a) => a.studentId === s.student!.id && sameUniv(a.university, inc.university));
    const byExam = inc.examNo ? mine.filter((a) => a.examNo && a.examNo === inc.examNo) : [];
    const byMajor = mine.filter((a) => sameMajor(a.major, inc.major));
    const exact = byMajor.filter((a) => majorKey(a.major) === majorKey(inc.major));
    let target: Application | undefined;
    if (byExam.length === 1) target = byExam[0];
    else if (exact.length === 1) target = exact[0];
    else if (byMajor.length === 1) target = byMajor[0];
    else if (mine.length === 1 && (!inc.major || !mine[0].major)) target = mine[0];
    else if (!inc.major) {
      // 모집단위가 없는 원서끼리: 세부유형이 같으면 같은 원서
      const blank = mine.filter((a) => !a.major && squash(a.track ?? '') === squash(inc.track));
      if (blank.length === 1) target = blank[0];
    }
    if (target) {
      items.push({ inc, student: s.student, kind: 'same', target, candidates: [], changes: appChanges(target, inc, opt.refine) });
    } else if (mine.length) {
      // 같은 대학에 원서가 있지만 모집단위로 하나를 정할 수 없음 → 선생님 확인
      // 모집단위가 비슷한 원서가 있으면 그 원서에 합치기를, 없으면 새로 추가를 기본으로 (선생님이 바꿀 수 있음)
      items.push({ inc, student: s.student, kind: 'similar', candidates: mine, suggestion: byMajor[0]?.id ?? 'new', changes: [] });
    } else {
      items.push({ inc, student: s.student, kind: 'new', candidates: [], changes: [] });
    }
  }
  return { students: [...sp.values()], items, skippedRows };
}

export type AppDecision = Record<string, string>; // inc.key → 합칠 원서 id | 'new' | 'skip'

export interface ApplyResult {
  data: VaultData;
  added: number;
  updated: number;
  newStudents: number;
  /** 원서 대학명을 더 자세한 이름으로 바꾼 경우 [이전, 새] (대학 정보 옮기기용) */
  renamedUnivs: [string, string][];
}

export function applyPlan(base: VaultData, plan: Plan, decisions: AppDecision, opt: { refine: boolean }): ApplyResult {
  const students = base.students.map((s) => ({ ...s }));
  const applications = base.applications.map((a) => ({ ...a }));
  const sById = new Map(students.map((s) => [s.id, s]));
  const aById = new Map(applications.map((a) => [a.id, a]));
  const newStudentIds = new Map<string, string>();
  let newStudents = 0;
  let added = 0;
  const updatedIds = new Set<string>();
  const renamed = new Map<string, string>();

  // 학생 보완 / 새 학생
  for (const p of plan.students) {
    if (p.kind === 'same' && p.student) {
      const s = sById.get(p.student.id)!;
      for (const c of p.changes) (s as unknown as Record<string, string>)[c.field] = c.to;
    }
  }
  const studentIdFor = (inc: InStudent, planned?: Student) => {
    if (planned) return planned.id;
    let id = newStudentIds.get(inc.key);
    if (!id) {
      id = newId();
      const s: Student = { id, name: inc.name, birth: inc.birth, phone: inc.phone, memo: inc.memo };
      for (const k of ['grade', 'classNo', 'number'] as const) if (inc[k]) s[k] = inc[k];
      students.push(s);
      sById.set(id, s);
      newStudentIds.set(inc.key, id);
      newStudents++;
    }
    return id;
  };

  const applyChanges = (a: Application, inc: InApp, changes: FieldChange[]) => {
    for (const c of changes) {
      if (c.field === 'university') {
        renamed.set(a.university, c.to);
        a.university = c.to;
      } else if (c.field === 'track') a.track = c.to;
      else if (c.field === 'major') a.major = c.to;
      else if (c.field === 'examNo') a.examNo = c.to;
      else if (c.field === 'period') a.period = inc.period;
      else if (c.field === 'minReq') a.minReq = inc.minReq;
      else if (c.field === 'admType') {
        a.admType = inc.admType;
        a.gun = inc.gun;
      }
    }
    if (changes.length) updatedIds.add(a.id);
  };

  // 이번 파일 안에서 같은 새 원서가 반복되면 한 번만 추가
  const addedKeys = new Map<string, Application>();
  for (const it of plan.items) {
    if (it.kind === 'skip') continue;
    const d =
      it.kind === 'similar'
        ? decisions[it.inc.key] ?? it.suggestion ?? 'new'
        : it.kind === 'same'
          ? it.target!.id
          : decisions[it.inc.key] === 'skip' // 새 원서는 체크를 풀면 건너뜀
            ? 'skip'
            : 'new';
    if (d === 'skip') continue;
    if (d !== 'new') {
      const a = aById.get(d);
      if (a) applyChanges(a, it.inc, it.kind === 'same' ? it.changes : appChanges(a, it.inc, opt.refine));
      continue;
    }
    const sid = studentIdFor(it.inc.student, it.student);
    const dupKey = `${sid}|${univBase(it.inc.university)}|${majorKey(it.inc.major)}`;
    const prev = addedKeys.get(dupKey);
    if (prev) {
      applyChanges(prev, it.inc, appChanges(prev, it.inc, opt.refine));
      continue;
    }
    const app: Application = {
      id: newId(),
      studentId: sid,
      university: it.inc.university,
      track: it.inc.track,
      major: it.inc.major,
      examNo: it.inc.examNo,
      status: '미조회',
      waitNo: '',
      round: '',
      note: '',
      minReq: it.inc.minReq,
      admType: it.inc.admType,
      gun: it.inc.gun,
      period: it.inc.period,
      checkedAt: null,
      history: [],
    };
    applications.push(app);
    addedKeys.set(dupKey, app);
    added++;
  }
  return {
    data: { version: 2, students, applications },
    added,
    updated: updatedIds.size,
    newStudents,
    renamedUnivs: [...renamed.entries()],
  };
}
