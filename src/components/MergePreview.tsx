import type { Application, Student } from '../lib/types';
import type { AppDecision, ApplyResult, Plan, PlanItem, StudentChoice } from '../lib/mergeImport';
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

const appLabel = (a: Application) => [a.university, a.track, a.major, a.examNo && `수험번호 ${a.examNo}`].filter(Boolean).join(' · ');
const incLabel = (it: PlanItem) => [it.inc.university, it.inc.track, it.inc.major].filter(Boolean).join(' · ');

export function MergePreview({
  plan,
  merged,
  refine,
  setRefine,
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
  const ambiguous = plan.students.filter((s) => s.kind === 'ambiguous');
  const studentFixes = plan.students.filter((s) => s.kind === 'same' && s.changes.length);
  // 학생 선택 칸에 쓸 후보 (선택한 뒤에도 바꿀 수 있도록)
  const chooser = plan.students.filter((s) => s.kind === 'ambiguous' || studentChoice[s.inc.key]);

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
        {plan.skippedRows > 0 && <span className="text-blue-700">이름이 빈 {plan.skippedRows}행 제외</span>}
      </div>
      <p className="text-xs text-blue-700">
        결과 기록·메모·★등록은 그대로 두고, 웹앱에서 비어 있는 칸(세부유형·모집단위·수험번호·시기·수능최저·학년/반/번호 등)만 채웁니다. 수험번호가 없어도 같은 학생·같은 대학·같은 모집단위면 같은 원서로 봅니다.
      </p>
      <label className="flex items-start gap-2 text-xs">
        <input type="checkbox" className="mt-0.5" checked={refine} onChange={(e) => setRefine(e.target.checked)} />
        <span>
          <b>더 자세한 값으로 바꾸기</b> — 새 값이 기존 값을 포함하면서 더 자세할 때만 (예: 세부유형 학생부종합 → 학생부종합(KU자기추천), 대학 건국대학교 → 건국대학교(서울))
        </span>
      </label>

      {chooser.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">
          <p className="font-semibold">👥 학생 확인 필요 {ambiguous.length > 0 && `${ambiguous.length}명`}</p>
          <p className="mb-1 text-xs">이름이 같은 학생이 여러 명이라 누구인지 정할 수 없습니다. 골라 주세요.</p>
          <ul className="space-y-1">
            {chooser.map((s) => {
              const cands = s.candidates;
              return (
                <li key={s.inc.key} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-24">
                    {s.inc.name}
                    {s.inc.birth && ` (${formatBirth(s.inc.birth)})`}
                  </span>
                  <select
                    className={`${inputCls} w-auto py-1 text-xs`}
                    value={studentChoice[s.inc.key] ?? ''}
                    onChange={(e) => setStudentChoice((c) => ({ ...c, [s.inc.key]: e.target.value }))}
                  >
                    <option value="">— 선택 —</option>
                    {(cands.length ? cands : s.student ? [s.student] : []).map((c) => (
                      <option key={c.id} value={c.id}>
                        {studentLabel(c)}
                      </option>
                    ))}
                    <option value="new">새 학생으로 추가</option>
                  </select>
                </li>
              );
            })}
          </ul>
          {ambiguous.length > 0 && <p className="mt-1 text-xs">고르지 않으면 새 학생으로 추가됩니다.</p>}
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
        <details>
          <summary className="cursor-pointer font-semibold">➕ 새로 추가할 원서 보기 ({fresh.length}건)</summary>
          <ul className="mt-1 max-h-60 space-y-0.5 overflow-auto text-xs">
            {fresh.map((it) => (
              <li key={it.inc.key}>
                <b>{it.inc.student.name}</b>
                {!it.student && ' (새 학생)'} · {incLabel(it)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
