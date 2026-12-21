import { useMemo, useState } from 'react';
import type { Application, Student, VaultData } from '../lib/types';
import { NEIS_FAIL_REASONS, NEIS_PERIODS, admTypeOf } from '../lib/types';
import { exportNeis, neisGaps, neisRows, type NeisRow } from '../lib/neis';
import { maskName } from '../lib/format';
import { Modal, btn, toast } from './ui';

const cell = 'rounded border border-slate-200 bg-white px-1.5 py-1 text-xs outline-none focus:border-blue-500';
const empty = 'border-amber-300 bg-amber-50';

/** NEIS 진학결과 입력 양식과 같은 표: 빈칸을 바로 채우고 엑셀로 내보냅니다. */
export function NeisModal({
  data,
  hideInfo,
  onClose,
  onChangeApp,
  onChangeStudent,
}: {
  data: VaultData;
  hideInfo: boolean;
  onClose: () => void;
  onChangeApp: (id: string, fn: (a: Application) => Application) => void;
  onChangeStudent: (id: string, patch: Partial<Student>) => void;
}) {
  // 충원 마감(12/29) 뒤에는 남은 예비를 불합격(+최초후보순위)으로
  const [waitAsFail, setWaitAsFail] = useState(() => new Date() > new Date('2026-12-29T18:00:00+09:00'));
  const [onlyIssues, setOnlyIssues] = useState(false);
  const rows = useMemo(() => neisRows(data, { waitAsFail }), [data, waitAsFail]);
  const gaps = neisGaps(rows);
  const excluded = data.applications.filter((a) => admTypeOf(a) !== '수시').length;
  const needs = (r: NeisRow) =>
    !r.grade || !r.classNo || !r.number || !r.period || !r.track || !r.result || r.check.startsWith('⚠') || r.check.startsWith('△');
  const shown = onlyIssues ? rows.filter(needs) : rows;

  const studentInput = (r: NeisRow, key: 'grade' | 'classNo' | 'number', w: string) => (
    <input
      key={`${r.app.studentId}-${key}-${r.student?.[key] ?? ''}`}
      className={`${cell} ${w} shrink-0 text-center ${r.student?.[key] ? '' : empty}`}
      defaultValue={r.student?.[key] ?? ''}
      inputMode="numeric"
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (r.student && v !== (r.student[key] ?? '')) onChangeStudent(r.student.id, { [key]: v });
      }}
    />
  );

  return (
    <Modal title="NEIS 진학결과 입력 양식 정리·내보내기" onClose={onClose} wide="full">
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-600">
            수시 원서 <b>{rows.length}</b>건{excluded > 0 && <span className="text-slate-400"> (정시·추가 {excluded}건은 양식에 없어 제외)</span>}
          </span>
          {[
            [gaps.noClass, '학년·반·번호 없는 학생'],
            [gaps.noPeriod, '시기 없음(전문대 1·2차)'],
            [gaps.noTrack, '세부유형 없음'],
            [gaps.noResult, '최종결과 미정'],
            [gaps.warnings, '점검 경고'],
          ].map(([n, label]) =>
            Number(n) > 0 ? (
              <span key={String(label)} className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs text-amber-900">
                {label} {n}
              </span>
            ) : null,
          )}
          <div className="ml-auto flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs text-slate-600" title="충원 마감 뒤에는 남은 예비를 불합격으로, 최초후보순위는 처음 받은 예비번호로">
              <input type="checkbox" checked={waitAsFail} onChange={(e) => setWaitAsFail(e.target.checked)} /> 남은 예비 → 불합격 처리
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-600">
              <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> 채울 칸 있는 줄만
            </label>
            <button
              className={btn.primary}
              disabled={!rows.length}
              onClick={() => exportNeis(rows).then(() => toast('NEIS 양식 엑셀을 내려받았습니다'))}
            >
              ⬇️ 엑셀 받기
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500">
          노란 칸은 비어 있는 칸입니다. 여기서 입력하면 앱에 저장되고 다른 화면에도 반영됩니다. 최종결과·최초후보순위·등록여부는 조회 목록의 기록에서
          자동으로 채워집니다(최초후보순위 = 처음 받은 예비번호, 등록 = ★등록).
        </p>

        <div className="max-h-[65vh] overflow-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1200px] border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-slate-100 text-slate-600">
              <tr>
                {['학년', '반', '번호', '이름', '대학명', '시기', '세부유형', '모집단위', '1단계', '최종결과', '불합격사유', '최초후보순위', '등록', '비고', '저장점검'].map((h) => (
                  <th key={h} className="whitespace-nowrap border-b border-slate-200 px-1.5 py-2 text-left font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.app.id} className="border-b border-slate-100 align-middle">
                  <td className="px-1 py-1">{studentInput(r, 'grade', 'w-10')}</td>
                  <td className="px-1 py-1">{studentInput(r, 'classNo', 'w-10')}</td>
                  <td className="px-1 py-1">{studentInput(r, 'number', 'w-10')}</td>
                  <td className="whitespace-nowrap px-1.5 py-1 font-medium">{hideInfo ? maskName(r.name) : r.name}</td>
                  <td className="whitespace-nowrap px-1.5 py-1">{r.university}</td>
                  <td className="px-1 py-1">
                    <select
                      className={`${cell} w-28 ${r.period ? '' : empty}`}
                      value={r.app.period ?? ''}
                      onChange={(e) => onChangeApp(r.app.id, (a) => ({ ...a, period: (e.target.value || undefined) as Application['period'] }))}
                    >
                      <option value="">{r.periodAuto && r.period ? `자동(${r.period})` : '선택'}</option>
                      {NEIS_PERIODS.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-1">
                    <input
                      key={`t-${r.app.id}-${r.track}`}
                      className={`${cell} w-44 ${r.track ? '' : empty}`}
                      defaultValue={r.track}
                      placeholder="예: 학생부교과(지역균형전형)"
                      onBlur={(e) => e.target.value.trim() !== r.track && onChangeApp(r.app.id, (a) => ({ ...a, track: e.target.value.trim() }))}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <input
                      key={`m-${r.app.id}-${r.major}`}
                      className={`${cell} w-32`}
                      defaultValue={r.major}
                      onBlur={(e) => e.target.value.trim() !== r.major && onChangeApp(r.app.id, (a) => ({ ...a, major: e.target.value.trim() }))}
                    />
                  </td>
                  <td className="px-1 py-1">
                    <select
                      className={`${cell} w-[4.5rem]`}
                      value={r.stage1}
                      onChange={(e) => onChangeApp(r.app.id, (a) => ({ ...a, stage1: e.target.value as Application['stage1'] }))}
                    >
                      <option value="">-</option>
                      <option>합격</option>
                      <option>불합격</option>
                    </select>
                  </td>
                  <td className={`whitespace-nowrap px-1.5 py-1 font-semibold ${r.result ? '' : 'text-amber-600'}`} title="조회 목록의 기록에서 자동">
                    {r.result || (r.app.status === '예비' ? `(예비 ${r.app.waitNo || ''})` : '(미정)')}
                  </td>
                  <td className="px-1 py-1">
                    {r.result === '불합격' && r.stage1 !== '불합격' ? (
                      <select
                        className={`${cell} w-32`}
                        value={r.app.failReason ?? ''}
                        onChange={(e) => onChangeApp(r.app.id, (a) => ({ ...a, failReason: e.target.value as Application['failReason'] }))}
                      >
                        <option value="">{`자동(${r.failReason})`}</option>
                        {NEIS_FAIL_REASONS.filter((x) => x !== '1단계 불합격').map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="px-1 text-slate-500">{r.failReason}</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-1 text-center tabular-nums">{r.rank}</td>
                  <td className="px-1.5 py-1 text-center">{r.enrolled}</td>
                  <td className="px-1 py-1">
                    <input
                      key={`n-${r.app.id}-${r.note}`}
                      className={`${cell} w-36`}
                      defaultValue={r.note}
                      onBlur={(e) => e.target.value !== r.note && onChangeApp(r.app.id, (a) => ({ ...a, note: e.target.value }))}
                    />
                  </td>
                  <td
                    className={`whitespace-nowrap px-1.5 py-1 ${
                      r.check.startsWith('⚠') ? 'bg-rose-50 text-rose-700' : r.check.startsWith('△') ? 'bg-amber-50 text-amber-800' : r.check === 'OK' ? 'bg-green-50 text-green-700' : ''
                    }`}
                  >
                    {r.check}
                  </td>
                </tr>
              ))}
              {shown.length === 0 && (
                <tr>
                  <td colSpan={15} className="p-6 text-center text-slate-500">
                    {rows.length ? '채울 칸이 있는 줄이 없습니다. 👍' : '수시 원서가 없습니다.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
