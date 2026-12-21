import type { Application, Student } from '../lib/types';
import type { AppDecision, ApplyResult, Plan, PlanItem, StudentChoice, StudentPlan } from '../lib/mergeImport';
import { formatBirth, maskPhone } from '../lib/format';
import { inputCls } from './ui';

const studentLabel = (s: Student) =>
  [
    s.name,
    s.birth && formatBirth(s.birth),
    s.phone && maskPhone(s.phone),
    (s.grade || s.classNo || s.number) && `${s.grade ?? ''}-${s.classNo ?? ''}-${s.number ?? ''}`,
  ]
    .filter(Boolean)
    .join(' · ');

const incStudentLabel = (s: StudentPlan['inc']) =>
  [s.name, s.birth && formatBirth(s.birth), s.phone && maskPhone(s.phone)].filter(Boolean).join(' · ');

const appLabel = (a: Application) => [a.university, a.track, a.major, a.examNo && `수험번호 ${a.examNo}`].filter(Boolean).join(' · ');
const incLabel = (it: PlanItem) => [it.inc.university, it.inc.track, it.inc.major].filter(Boolean).join(' · ');

const REASON: Record<NonNullable<StudentPlan['reason']>, string> = {
  noName: '목록에 같은 이름이 없음',
  birthDiff: '이름은 같지만 생년월일이 다름',
  dupName: '같은 이름의 학생이 여러 명',
};

export function MergePreview({
  plan,
  merged,
  refine,
  setRefine,
  onlyExisting,
  setOnlyExisting,
  studentChoice,
  setStudentChoice,
  decisions,
  setDecisions,
  noName,
  noUniv,
}: {
  plan: Plan;
  merged: ApplyResult;
  refine: boolean;
  setRefine: (v: boolean) => void;
  onlyExisting: boolean;
  setOnlyExisting: (v: boolean) => void;
  studentChoice: StudentChoice;
  setStudentChoice: (f: (c: StudentChoice) => StudentChoice) => void;
  decisions: AppDecision;
  setDecisions: (f: (d: AppDecision) => AppDecision) => void;
  noName: boolean;
  noUniv: boolean;
}) {
  const same = plan.items.filter((i) => i.kind === 'same');
  const fixes = same.filter((i) => i.changes.length);
  const similar = plan.items.filter((i) => i.kind === 'similar');
  const fresh = plan.items.filter((i) => i.kind === 'new');
  const skipped = plan.items.filter((i) => i.kind === 'skip');
  // 건너뜀 목록에는 확인 필요 학생은 넣지 않음 (위 확인 칸에서 고름)
  const skippedStudents = plan.students.filter((s) => s.kind === 'skip');
  const skippedCount = new Set(skipped.map((i) => i.inc.student.key)).size;
  const ambiguous = plan.students.filter((s) => s.kind === 'ambiguous');
  const studentFixes = plan.students.filter((s) => s.kind === 'same' && s.changes.length);
  // 확인 칸: 아직 정하지 않은 학생 + 직접 고른 학생(다시 바꿀 수 있게). 단순히 '목록에 없음'으로 건너뛴 학생은 아래 건너뜀 목록에서 처리
  const chooser = plan.students.filter((s) => s.kind === 'ambiguous' || (s.chosen && s.reason !== 'noName' && s.candidates.length));
  const oneCandidate = ambiguous.filter((s) => s.reason === 'birthDiff' && s.candidates.length === 1);
  const appsOf = (key: string) => plan.items.filter((i) => i.inc.student.key === key).length;
  const undecided = onlyExisting ? '건너뛰기' : '새 학생으로 추가';

  // 새 원서: 학생별로 묶어 체크칸으로 하나씩 뺄 수 있게
  const freshGroups = new Map<string, PlanItem[]>();
  for (const it of fresh) freshGroups.set(it.inc.student.key, [...(freshGroups.get(it.inc.student.key) ?? []), it]);
  const isOn = (it: PlanItem) => decisions[it.inc.key] !== 'skip';
  const setOn = (its: PlanItem[], on: boolean) =>
    setDecisions((d) => {
      const n = { ...d };
      for (const it of its) {
        if (on) delete n[it.inc.key];
        else n[it.inc.key] = 'skip';
      }
      return n;
    });

  return (
    <div className="space-y-3 rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
      {noName && <p className="text-red-600">이름 열을 지정해 주세요.</p>}
      {noUniv && <p className="text-red-600">대학 열을 지정해 주세요.</p>}
      <div className="flex flex-wrap gap-x-4 gap-y-1" data-testid="merge-summary">
        <span>
          이미 있는 원서 <b>{same.length}</b>건 (보완 <b>{fixes.length}</b>건)
        </span>
        <span>
          비슷한 원서 <b>{similar.length}</b>건
        </span>
        <span>
          새 원서 <b>{merged.added}</b>건
        </span>
        <span>
          새 학생 <b>{merged.newStudents}</b>명
        </span>
        {skipped.length > 0 && (
          <span>
            건너뜀 <b>{skippedCount}</b>명 (원서 {skipped.length}건)
          </span>
        )}
        {plan.skippedRows > 0 && <span className="text-blue-700">이름이 빈 {plan.skippedRows}행 제외</span>}
      </div>
      <p className="text-xs text-blue-700">
        결과 기록·메모·★등록은 그대로 두고, 웹앱에서 비어 있는 칸(세부유형·모집단위·수험번호·시기·수능최저·학년/반/번호 등)만 채웁니다. 수험번호가 없어도 같은 학생·같은 대학·같은 모집단위면 같은 원서로 봅니다.
      </p>
      <div className="space-y-1.5 text-xs">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={onlyExisting} onChange={(e) => setOnlyExisting(e.target.checked)} />
          <span>
            <b>기존 학생만 보완</b> — 지금 목록에 없는 학생은 건너뜁니다 (그 학생의 원서도 불러오지 않음)
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={refine} onChange={(e) => setRefine(e.target.checked)} />
          <span>
            <b>더 자세한 값으로 바꾸기</b> — 새 값이 기존 값을 포함하면서 더 자세할 때만 (예: 세부유형 학생부종합 → 학생부종합(KU자기추천), 대학 건국대학교 → 건국대학교(서울))
          </span>
        </label>
      </div>

      {chooser.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900" data-testid="student-check">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">👥 학생 확인 필요 {ambiguous.length > 0 && `${ambiguous.length}명`}</p>
            {oneCandidate.length > 1 && (
              <button
                className="rounded-md border border-amber-300 bg-white px-2 py-1 text-xs font-medium hover:bg-amber-100"
                onClick={() =>
                  setStudentChoice((c) => {
                    const n = { ...c };
                    for (const s of oneCandidate) n[s.inc.key] = s.candidates[0].id;
                    return n;
                  })
                }
              >
                이름이 같은 학생으로 모두 합치기 ({oneCandidate.length}명)
              </button>
            )}
          </div>
          <p className="mb-1 text-xs">
            이름은 같은데 생년월일이 다르거나 같은 이름이 여럿이라 누구인지 정할 수 없습니다. 생년월일 열이 맞게 지정됐는지도 확인해 주세요. 고르지 않으면{' '}
            <b>{undecided}</b>합니다.
          </p>
          <ul className="space-y-1.5">
            {chooser.map((s) => (
              <li key={s.inc.key} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-40">
                  새 파일: <b>{incStudentLabel(s.inc)}</b>
                  {s.reason && <span className="ml-1 text-[11px] text-amber-700">({REASON[s.reason]})</span>}
                </span>
                <select
                  className={`${inputCls} !w-auto py-1 text-xs`}
                  value={studentChoice[s.inc.key] ?? ''}
                  onChange={(e) => setStudentChoice((c) => ({ ...c, [s.inc.key]: e.target.value }))}
                >
                  <option value="">— 선택 안 함 ({undecided}) —</option>
                  {s.candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      같은 학생: {studentLabel(c)}
                    </option>
                  ))}
                  <option value="new">새 학생으로 추가</option>
                  <option value="skip">건너뛰기</option>
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      {similar.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
          <p className="font-semibold">🔍 비슷한 원서 {similar.length}건 — 확인해 주세요</p>
          <p className="mb-1 text-xs">같은 대학에 원서가 있지만 모집단위로 같은 원서인지 정할 수 없습니다.</p>
          <ul className="space-y-2">
            {similar.map((it) => (
              <li key={it.inc.key} className="rounded bg-white/70 p-2">
                <p className="text-xs">
                  <b>{it.student?.name}</b> · 새 파일: {incLabel(it)}
                </p>
                <select
                  className={`${inputCls} mt-1 py-1 text-xs`}
                  value={decisions[it.inc.key] ?? it.suggestion ?? 'new'}
                  onChange={(e) => setDecisions((d) => ({ ...d, [it.inc.key]: e.target.value }))}
                >
                  {it.candidates.map((a) => (
                    <option key={a.id} value={a.id}>
                      기존 원서에 합치기: {appLabel(a)}
                    </option>
                  ))}
                  <option value="new">다른 원서 → 새로 추가</option>
                  <option value="skip">건너뛰기</option>
                </select>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(fixes.length > 0 || studentFixes.length > 0) && (
        <details>
          <summary className="cursor-pointer font-semibold">✏️ 보완할 내용 보기 ({fixes.length + studentFixes.length}건)</summary>
          <ul className="mt-1 max-h-60 space-y-1 overflow-auto text-xs">
            {studentFixes.map((s) => (
              <li key={s.inc.key}>
                <b>{s.student!.name}</b> 학생: {s.changes.map((c) => `${c.label} ${c.to}`).join(', ')}
              </li>
            ))}
            {fixes.map((it) => (
              <li key={it.inc.key}>
                <b>{it.student?.name}</b> · {it.target!.university} {it.target!.major}:{' '}
                {it.changes.map((c, i) => (
                  <span key={i} className={c.kind === 'refine' ? 'text-purple-700' : ''}>
                    {i > 0 && ', '}
                    {c.label} {c.from ? `${c.from} → ${c.to}` : `+ ${c.to}`}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      )}

      {fresh.length > 0 && (
        <details data-testid="fresh-list">
          <summary className="cursor-pointer font-semibold">
            ➕ 새로 추가할 원서 보기 ({fresh.filter(isOn).length}/{fresh.length}건 선택) — 체크를 풀면 빼고 불러옵니다
          </summary>
          <div className="mt-1 flex gap-2 text-xs">
            <button className="underline" onClick={() => setOn(fresh, true)}>
              모두 선택
            </button>
            <button className="underline" onClick={() => setOn(fresh, false)}>
              모두 해제
            </button>
          </div>
          <ul className="mt-1 max-h-72 space-y-1.5 overflow-auto text-xs">
            {[...freshGroups.values()].map((its) => {
              const st = its[0];
              const on = its.filter(isOn).length;
              return (
                <li key={st.inc.student.key}>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={on === its.length}
                      ref={(el) => {
                        if (el) el.indeterminate = on > 0 && on < its.length;
                      }}
                      onChange={(e) => setOn(its, e.target.checked)}
                    />
                    {st.student ? st.student.name : incStudentLabel(st.inc.student)}
                    {!st.student && <span className="rounded bg-blue-100 px-1 text-[10px] font-normal text-blue-700">새 학생</span>}
                    <span className="font-normal text-blue-700">
                      ({on}/{its.length})
                    </span>
                  </label>
                  <ul className="mt-0.5 space-y-0.5 pl-5">
                    {its.map((it) => (
                      <li key={it.inc.key}>
                        <label className="flex items-center gap-1.5">
                          <input type="checkbox" checked={isOn(it)} onChange={(e) => setOn([it], e.target.checked)} />
                          <span className={isOn(it) ? '' : 'text-slate-400 line-through'}>{incLabel(it)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {skippedStudents.length > 0 && (
        <details data-testid="skipped-list">
          <summary className="cursor-pointer font-semibold">
            ⏭ 건너뛸 학생 보기 ({skippedStudents.length}명, 원서 {skipped.filter((i) => skippedStudents.some((s) => s.inc.key === i.inc.student.key)).length}건)
          </summary>
          <p className="mt-1 text-xs text-blue-700">이 학생들은 불러오지 않습니다. 실제로 새 학생이면 [추가]를 누르세요.</p>
          <ul className="mt-1 max-h-60 space-y-1 overflow-auto text-xs">
            {skippedStudents.map((s) => (
              <li key={s.inc.key} className="flex flex-wrap items-center gap-2">
                <span>
                  <b>{incStudentLabel(s.inc)}</b> · 원서 {appsOf(s.inc.key)}건
                  {s.reason && <span className="ml-1 text-blue-600">({s.chosen ? '직접 건너뜀' : REASON[s.reason]})</span>}
                </span>
                <button
                  className="rounded border border-blue-300 bg-white px-1.5 py-0.5 hover:bg-blue-100"
                  onClick={() => setStudentChoice((c) => ({ ...c, [s.inc.key]: 'new' }))}
                >
                  추가
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
