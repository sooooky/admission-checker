// NEIS(대교협 수시진학관리) 진학결과 입력 양식으로 변환·점검·내보내기
import type * as ExcelJSType from 'exceljs';
import type { Application, NeisFailReason, NeisPeriod, Student, VaultData } from './types';
import { NEIS_FAIL_REASONS, NEIS_PERIODS, admTypeOf } from './types';
import { univKind } from './insights';
import { downloadBlob } from './storage';

export const NEIS_HEADERS = [
  '학년', '반', '번호', '이름', '대학명', '시기', '세부유형', '모집단위', '1단계', '최종결과', '불합격사유', '최초후보순위', '등록여부', '비고', '저장점검(자동)',
] as const;

export interface NeisRow {
  app: Application;
  student?: Student;
  grade: string;
  classNo: string;
  number: string;
  name: string;
  university: string;
  period: NeisPeriod | '';
  /** 시기를 직접 고르지 않아 자동으로 정한 값인지 */
  periodAuto: boolean;
  track: string;
  major: string;
  stage1: '' | '합격' | '불합격';
  result: '' | '합격' | '충원합격' | '불합격';
  failReason: NeisFailReason | '';
  failReasonAuto: boolean;
  rank: number | '후보순위없음' | '';
  enrolled: '' | 'Y' | 'N';
  note: string;
  check: string;
}

/** 처음 받은 예비번호 (없으면 null) */
export function firstWaitNo(a: Application): number | null {
  const h = a.history.find((x) => x.status === '예비' && x.waitNo);
  return h ? Number(h.waitNo) : null;
}

export interface NeisOptions {
  /** 아직 '예비'인 원서를 불합격(+최초후보순위)으로 처리 (충원 마감 후) */
  waitAsFail: boolean;
}

export function toNeisRow(a: Application, s: Student | undefined, opt: NeisOptions): NeisRow {
  const stage1 = a.stage1 ?? '';
  // 최종결과
  let result: NeisRow['result'] = '';
  if (a.status === '합격') result = '합격';
  else if (a.status === '충원합격') result = '충원합격';
  else if (a.status === '불합격') result = '불합격';
  else if (a.status === '예비' && opt.waitAsFail) result = '불합격';
  if (stage1 === '불합격') result = '불합격';

  // 불합격사유
  let failReason: NeisRow['failReason'] = '';
  let failReasonAuto = false;
  if (result === '불합격') {
    if (stage1 === '불합격') failReason = '1단계 불합격';
    else if (a.failReason) failReason = a.failReason;
    else {
      failReason = a.minReq === '미충족' ? '최저미충족' : '불합격';
      failReasonAuto = true;
    }
  }

  // 최초후보순위
  const w = firstWaitNo(a);
  let rank: NeisRow['rank'] = '';
  if (result === '충원합격') rank = w ?? '';
  else if (result === '불합격') rank = stage1 === '불합격' ? '후보순위없음' : (w ?? '후보순위없음');

  // 시기
  const periodAuto = !a.period;
  const period: NeisRow['period'] = a.period || (univKind(a.university) === '4년제' ? '수시' : '');

  const enrolled: NeisRow['enrolled'] = result ? (s?.enrolledAppId === a.id ? 'Y' : 'N') : '';

  const row: NeisRow = {
    app: a,
    student: s,
    grade: s?.grade ?? '',
    classNo: s?.classNo ?? '',
    number: s?.number ?? '',
    name: s?.name ?? '',
    university: a.university,
    period,
    periodAuto,
    track: a.track ?? '',
    major: a.major,
    stage1,
    result,
    failReason,
    failReasonAuto,
    rank,
    enrolled,
    note: a.note,
    check: '',
  };
  row.check = neisCheck(row);
  return row;
}

/** 양식의 '저장점검(자동)' 수식과 같은 규칙 + 빈칸 안내 */
export function neisCheck(r: Pick<NeisRow, 'stage1' | 'result' | 'failReason' | 'rank'>): string {
  const I = r.stage1, J = r.result, K = r.failReason, L = r.rank;
  if (!I && !J) return '';
  if (I === '불합격') return J === '불합격' && K === '1단계 불합격' && L === '후보순위없음' ? 'OK' : '⚠ 1단계불합격: 최종·사유·순위없음 확인';
  if (J === '불합격') {
    if (!K) return '⚠ 불합격사유 필수';
    if (L === '') return '⚠ 후보순위(숫자/없음) 필수';
    if (K === '1단계 불합격') return '⚠ 1단계도 불합격 선택';
    return 'OK';
  }
  if (J === '합격') return K || L !== '' ? '⚠ 최초합격: 사유·순위 비움' : 'OK';
  if (J === '충원합격') return K ? '⚠ 충원합격: 사유 비움' : L === '' ? '△ 후보순위 입력 권장' : 'OK';
  return 'OK';
}

/** 내보낼 원서 (수시만, 학년·반·번호·이름·대학 순) */
export function neisRows(d: VaultData, opt: NeisOptions): NeisRow[] {
  const byId = new Map(d.students.map((s) => [s.id, s]));
  const num = (v: string | undefined) => (v && /^\d+$/.test(v) ? Number(v) : Number.MAX_SAFE_INTEGER);
  return d.applications
    .filter((a) => admTypeOf(a) === '수시')
    .map((a) => toNeisRow(a, byId.get(a.studentId), opt))
    .sort(
      (x, y) =>
        num(x.grade) - num(y.grade) ||
        num(x.classNo) - num(y.classNo) ||
        num(x.number) - num(y.number) ||
        x.name.localeCompare(y.name, 'ko') ||
        x.university.localeCompare(y.university, 'ko'),
    );
}

/** 빈칸 요약 */
export function neisGaps(rows: NeisRow[]) {
  const studentsNoClass = new Set(rows.filter((r) => !r.grade || !r.classNo || !r.number).map((r) => r.app.studentId));
  return {
    noClass: studentsNoClass.size,
    noPeriod: rows.filter((r) => !r.period).length,
    noTrack: rows.filter((r) => !r.track).length,
    noResult: rows.filter((r) => !r.result).length,
    warnings: rows.filter((r) => r.check.startsWith('⚠') || r.check.startsWith('△')).length,
  };
}

// ───────────────────────── 엑셀 만들기 (양식과 같은 구성) ─────────────────────────

const CHECK_FORMULA = (n: number) =>
  `IF(AND(I${n}="",J${n}=""),"",IF(I${n}="불합격",IF(AND(J${n}="불합격",K${n}="1단계 불합격",L${n}="후보순위없음"),"OK","⚠ 1단계불합격: 최종·사유·순위없음 확인"),IF(J${n}="불합격",IF(K${n}="","⚠ 불합격사유 필수",IF(L${n}="","⚠ 후보순위(숫자/없음) 필수",IF(K${n}="1단계 불합격","⚠ 1단계도 불합격 선택","OK"))),IF(J${n}="합격",IF(OR(K${n}<>"",L${n}<>""),"⚠ 최초합격: 사유·순위 비움","OK"),IF(J${n}="충원합격",IF(K${n}<>"","⚠ 충원합격: 사유 비움",IF(L${n}="","△ 후보순위 입력 권장","OK")),"OK")))))`;

export async function exportNeis(rows: NeisRow[]) {
  const mod = (await import('exceljs')) as unknown as { default?: typeof ExcelJSType } & typeof ExcelJSType;
  const ExcelJS = mod.default ?? mod;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('진학결과입력', { views: [{ state: 'frozen', ySplit: 1 }] });
  const widths = [8, 6, 6, 13, 24, 12, 30, 26, 14, 10, 18, 12, 13, 24, 32];
  ws.columns = NEIS_HEADERS.map((h, i) => ({ header: h, width: widths[i] }));
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FF1E293B' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };

  rows.forEach((r, i) => {
    const n = i + 2;
    ws.getRow(n).values = [
      r.grade, r.classNo, r.number, r.name, r.university, r.period, r.track, r.major, r.stage1, r.result, r.failReason, r.rank, r.enrolled, r.note,
    ];
    ws.getCell(`O${n}`).value = { formula: CHECK_FORMULA(n), result: r.check };
  });

  // 드롭다운·입력 규칙 (양식과 같은 범위: 300행 또는 데이터 수만큼)
  const last = Math.max(300, rows.length + 1);
  const list = (col: string, ref: string, title: string, error: string) => {
    for (let n = 2; n <= last; n++)
      ws.getCell(`${col}${n}`).dataValidation = {
        type: 'list',
        allowBlank: true,
        formulae: [ref],
        showErrorMessage: true,
        errorTitle: title,
        error,
      };
  };
  list('F', "'NEIS_표준코드'!$E$2:$E$4", 'NEIS 시기 입력 오류', '시기는 드롭다운 [수시, 수시1차, 수시2차] 중에서 선택해 주세요. 4년제는 [수시], 전문대는 [수시1차] 또는 [수시2차]를 선택하세요.');
  list('I', "'NEIS_표준코드'!$A$2:$A$3", 'NEIS 1단계 입력 오류', '1단계는 드롭다운 [합격, 불합격] 중에서 선택하거나 비워 두세요.');
  list('J', "'NEIS_표준코드'!$B$2:$B$4", 'NEIS 최종결과 입력 오류', '최종결과는 드롭다운 [합격, 불합격, 충원합격] 중에서 선택해 주세요.');
  list('K', "'NEIS_표준코드'!$C$2:$C$5", 'NEIS 불합격사유 입력 오류', '불합격사유는 드롭다운 [미응시, 최저미충족, 불합격, 1단계 불합격] 중에서 선택해 주세요.');
  list('M', "'NEIS_표준코드'!$D$2:$D$3", 'NEIS 등록여부 입력 오류', '등록여부는 드롭다운 [Y, N] 목록 항목 중에서만 선택해야 합니다.');
  for (let n = 2; n <= last; n++) {
    ws.getCell(`L${n}`).dataValidation = {
      type: 'custom',
      allowBlank: true,
      formulae: [`OR(L${n}="후보순위없음",AND(ISNUMBER(L${n}),L${n}>0,INT(L${n})=L${n}))`],
      showErrorMessage: true,
      errorTitle: 'NEIS 최초후보순위 입력 오류',
      error: '최초후보순위는 1 이상의 숫자 또는 "후보순위없음"만 입력할 수 있습니다.',
    };
    if (n > rows.length + 1) ws.getCell(`O${n}`).value = { formula: CHECK_FORMULA(n), result: '' };
  }

  // 조건부 서식 (양식과 같은 색)
  const red = { font: { color: { argb: 'FFB91C1C' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: 'FFFEE2E2' } } };
  const amber = { font: { color: { argb: 'FF92400E' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: 'FFFEF3C7' } } };
  const green = { font: { color: { argb: 'FF166534' } }, fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: 'FFDCFCE7' } } };
  const rule = (formula: string, style: typeof red, priority: number) => ({ type: 'expression' as const, formulae: [formula], style, priority });
  ws.addConditionalFormatting({ ref: `K2:K${last}`, rules: [rule('AND($J2="불합격",$K2="")', red, 1), rule('AND(OR($J2="합격",$J2="충원합격"),$K2<>"")', amber, 2)] });
  ws.addConditionalFormatting({ ref: `L2:L${last}`, rules: [rule('AND($J2="불합격",$L2="")', red, 3), rule('AND($J2="합격",$L2<>"")', amber, 4)] });
  ws.addConditionalFormatting({ ref: `O2:O${last}`, rules: [rule('LEFT($O2,1)="⚠"', red, 5), rule('LEFT($O2,1)="△"', amber, 6), rule('$O2="OK"', green, 7)] });

  // 표준코드 시트
  const codes = wb.addWorksheet('NEIS_표준코드');
  const data: (string | null)[][] = [
    ['1단계', '최종결과', '불합격사유', '등록여부', '시기'],
    ['합격', '합격', '미응시', 'Y', NEIS_PERIODS[0]],
    ['불합격', '불합격', '최저미충족', 'N', NEIS_PERIODS[1]],
    ['', '충원합격', '불합격', '', NEIS_PERIODS[2]],
    ['', '', '1단계 불합격', '', ''],
    [null],
    ['※ 대교협 [수시진학관리] 저장 가능 조합 안내 (반드시 아래 규칙을 지켜주세요)'],
    ['유형', '1단계', '최종결과', '불합격사유', '최초후보순위'],
    ['최초합격', '빈칸 또는 합격', '합격', '(비움)', '(비움)'],
    ['충원합격', '빈칸 또는 합격', '충원합격', '(비움)', '숫자(예: 12) 권장'],
    ['일반 불합격(예비있음)', '빈칸 또는 합격', '불합격', '불합격 / 미응시 / 최저미충족', '숫자(예: 18)'],
    ['일반 불합격(예비없음)', '빈칸 또는 합격', '불합격', '불합격 / 미응시 / 최저미충족', '후보순위없음'],
    ['1단계 불합격', '불합격', '불합격', '1단계 불합격', '후보순위없음'],
  ];
  data.forEach((r) => codes.addRow(r));
  codes.getRow(1).font = { bold: true };
  codes.getRow(8).font = { bold: true };
  codes.columns.forEach((c) => (c.width = 22));
  void NEIS_FAIL_REASONS;

  const buf = await wb.xlsx.writeBuffer();
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  downloadBlob(`진학결과입력_NEIS_${stamp}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}
