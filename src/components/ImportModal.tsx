import { useMemo, useState } from 'react';
import type { VaultData } from '../lib/types';
import {
  buildImport,
  downloadTemplate,
  emptyGroup,
  guessMapping,
  readWorkbook,
  ReadError,
  type AppGroup,
  type ColumnMapping,
  type SheetData,
} from '../lib/excel';
import { gridToSheet, parseDelimited } from '../lib/sheetSources';
import { formatBirth, maskPhone, normalizeBirth, normalizePhone } from '../lib/format';
import { applyPlan, buildPlan, type AppDecision, type StudentChoice } from '../lib/mergeImport';
import { Modal, btn, inputCls, toast } from './ui';
import { MergePreview } from './MergePreview';

function ColSelect({ headers, value, onChange }: { headers: string[]; value: number; onChange: (v: number) => void }) {
  return (
    <select className={`${inputCls} py-1.5`} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      <option value={-1}>— 없음 —</option>
      {headers.map((h, i) => (
        <option key={i} value={i}>
          {h}
        </option>
      ))}
    </select>
  );
}

export function ImportModal({
  data,
  onClose,
  onImport,
}: {
  data: VaultData;
  onClose: () => void;
  onImport: (next: VaultData, renamedUnivs?: [string, string][]) => void;
}) {
  const [sheets, setSheets] = useState<SheetData[] | null>(null);
  const [sheetIdx, setSheetIdx] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [mode, setMode] = useState<'append' | 'replace'>(data.applications.length ? 'append' : 'replace');
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [errDetail, setErrDetail] = useState('');
  const [pasted, setPasted] = useState('');
  const [refine, setRefine] = useState(true);
  const [onlyExisting, setOnlyExisting] = useState(data.students.length > 0);
  const [studentChoice, setStudentChoice] = useState<StudentChoice>({});
  const [decisions, setDecisions] = useState<AppDecision>({});

  const sheet = sheets?.[sheetIdx];

  const useSheets = (s: SheetData[]) => {
    // 이름 열이 인식되는 시트를 우선 선택
    const best = Math.max(0, s.findIndex((x) => guessMapping(x.headers).name >= 0));
    setSheets(s);
    setSheetIdx(best);
    setMapping(guessMapping(s[best].headers));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setErr('');
    setErrDetail('');
    setLoading(true);
    try {
      useSheets(await readWorkbook(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : '엑셀을 읽지 못했습니다.');
      setErrDetail(e instanceof ReadError ? e.detail : '');
    } finally {
      setLoading(false);
    }
  };

  const onPaste = () => {
    setErr('');
    setErrDetail('');
    const sheet = gridToSheet('붙여넣은 표', parseDelimited(pasted));
    if (!sheet || !sheet.rows.length) {
      setErr('붙여넣은 내용에서 표를 찾지 못했습니다. 엑셀에서 열 이름(머리글) 행까지 함께 선택해서 복사해 주세요.');
      return;
    }
    setPasted('');
    useSheets([sheet]);
  };

  const preview = useMemo(() => {
    if (!sheet || !mapping || mode !== 'replace') return null;
    return buildImport(sheet, mapping, data, mode);
  }, [sheet, mapping, data, mode]);

  const plan = useMemo(() => {
    if (!sheet || !mapping || mode !== 'append') return null;
    return buildPlan(sheet, mapping, data, { refine, studentChoice, onlyExisting });
  }, [sheet, mapping, data, mode, refine, studentChoice, onlyExisting]);
  const merged = useMemo(() => (plan ? applyPlan(data, plan, decisions, { refine }) : null), [plan, data, decisions, refine]);
  const studentFixes = plan ? plan.students.reduce((n, s) => n + (s.kind === 'same' ? s.changes.length : 0), 0) : 0;
  const canImport = mode === 'append' ? !!merged && merged.added + merged.updated + merged.newStudents + studentFixes > 0 : !!preview && preview.addedApplications + preview.addedStudents > 0;

  const setGroup = (gi: number, patch: Partial<AppGroup>) =>
    setMapping((m) => m && { ...m, groups: m.groups.map((g, i) => (i === gi ? { ...g, ...patch } : g)) });

  const firstRow = sheet?.rows[0];
  const sample = (i: number) => (i >= 0 && firstRow ? firstRow[i] : '');

  return (
    <Modal title="엑셀에서 학생·원서 불러오기" onClose={onClose} wide>
      {!sheets ? (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-blue-400 hover:bg-blue-50">
            <span className="text-3xl">📄</span>
            <span className="mt-2 font-semibold">{loading ? '읽는 중…' : '엑셀 파일 선택 (.xlsx · NEIS .xls · .csv)'}</span>
            <span className="mt-1 text-xs text-slate-500">파일은 이 브라우저 안에서만 읽히며 어디에도 업로드되지 않습니다.</span>
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.txt,.htm,.html"
              className="hidden"
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {err && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {err}
              {errDetail && <p className="mt-1 break-all text-[11px] text-red-400">기술 정보(학생 정보 없음): {errDetail}</p>}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 p-4">
            <p className="font-semibold">📋 복사해서 붙여넣기</p>
            <p className="mt-1 text-xs text-slate-500">
              파일이 열리지 않으면(문서보안·암호 등) 엑셀에서 <b>열 이름 행부터 표 전체를 선택 → Ctrl+C</b> 한 뒤, 아래 칸을 누르고{' '}
              <b>Ctrl+V</b> 하세요. 붙여넣은 내용도 이 브라우저 안에서만 처리됩니다.
            </p>
            <textarea
              className="mt-2 h-28 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs outline-none focus:border-blue-500"
              placeholder={'이름\t생년월일\t대학명\t모집단위\t수험번호\n홍길동\t070315\t○○대학교\t경영학과\t10000001'}
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              spellCheck={false}
            />
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-400">{pasted ? `${pasted.split(/\r?\n/).filter(Boolean).length}줄 붙여넣음` : ''}</span>
              <button className={btn.primary} disabled={!pasted.trim()} onClick={onPaste}>
                붙여넣은 표 불러오기
              </button>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            <p className="font-semibold text-slate-700">지원하는 엑셀 형태</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>
                <b>원서별 한 줄</b>: 이름 | 생년월일 | 핸드폰 | 대학명 | 모집단위 | 수험번호
              </li>
              <li>
                <b>학생별 한 줄</b>: 이름 | 생년월일 | 핸드폰 | 대학1 | 모집단위1 | 수험번호1 | 대학2 | …
              </li>
              <li>열 이름이 달라도 다음 화면에서 직접 지정할 수 있습니다. 핸드폰 열은 없어도 됩니다.</li>
            </ul>
            <button className={`${btn.secondary} mt-3`} onClick={() => downloadTemplate()}>
              ⬇️ 샘플 엑셀(양식) 받기
            </button>
          </div>
        </div>
      ) : (
        sheet &&
        mapping && (
          <div className="space-y-5">
            {sheets.length > 1 && (
              <div>
                <p className="mb-1 text-sm font-semibold">시트 선택</p>
                <select
                  className={inputCls}
                  value={sheetIdx}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setSheetIdx(i);
                    setMapping(guessMapping(sheets[i].headers));
                  }}
                >
                  {sheets.map((s, i) => (
                    <option key={i} value={i}>
                      {s.name} ({s.rows.length}행)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <section>
              <p className="mb-2 text-sm font-semibold">① 학생 정보 열</p>
              <div className="grid gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {(
                  [
                    ['name', '이름 *', (v: string) => v],
                    ['birth', '생년월일', (v: string) => formatBirth(normalizeBirth(v))],
                    ['phone', '핸드폰 (선택)', (v: string) => maskPhone(normalizePhone(v))],
                    ['memo', '학생 메모 (선택)', (v: string) => v],
                    ['grade', '학년 (선택)', (v: string) => v],
                    ['classNo', '반 (선택)', (v: string) => v],
                    ['number', '번호 (선택)', (v: string) => v],
                  ] as const
                ).map(([key, label, fmt]) => (
                  <div key={key}>
                    <p className="mb-1 text-xs text-slate-500">{label}</p>
                    <ColSelect headers={sheet.headers} value={mapping[key]} onChange={(v) => setMapping({ ...mapping, [key]: v })} />
                    <p className="mt-1 truncate text-xs text-slate-400">예: {fmt(sample(mapping[key])) || '-'}</p>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold">② 원서 정보 열 {mapping.groups.length > 1 && `(${mapping.groups.length}개 묶음)`}</p>
                <button
                  className={btn.ghost}
                  onClick={() => setMapping({ ...mapping, groups: [...mapping.groups, emptyGroup()] })}
                >
                  + 묶음 추가
                </button>
              </div>
              <div className="space-y-2">
                {mapping.groups.map((g, gi) => (
                  <div key={gi} className="grid items-end gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-4 lg:grid-cols-[repeat(7,1fr)_auto]">
                    {(
                      [
                        ['univ', '대학 *'],
                        ['major', '모집단위'],
                        ['examNo', '수험번호'],
                        ['minReq', '수능최저 (선택)'],
                        ['admType', '모집시기 (선택)'],
                        ['gun', '정시 군 (선택)'],
                        ['track', '세부유형·전형 (선택)'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <p className="mb-1 text-xs text-slate-500">
                          {mapping.groups.length > 1 ? `${gi + 1}. ` : ''}
                          {label}
                        </p>
                        <ColSelect headers={sheet.headers} value={g[key]} onChange={(v) => setGroup(gi, { [key]: v })} />
                      </div>
                    ))}
                    {mapping.groups.length > 1 && (
                      <button
                        className="mb-1 rounded px-2 py-1 text-xs text-slate-400 hover:text-red-600"
                        onClick={() => setMapping({ ...mapping, groups: mapping.groups.filter((_, i) => i !== gi) })}
                      >
                        삭제
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={mode === 'append'} onChange={() => setMode('append')} />
                기존 목록에 추가·보완 (같은 원서는 빈칸만 채움, 결과 기록 유지)
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                기존 목록을 지우고 새로 불러오기
              </label>
            </section>

            {plan && merged && (
              <MergePreview
                plan={plan}
                merged={merged}
                refine={refine}
                onlyExisting={onlyExisting}
                setOnlyExisting={setOnlyExisting}
                setRefine={setRefine}
                studentChoice={studentChoice}
                setStudentChoice={setStudentChoice}
                decisions={decisions}
                setDecisions={setDecisions}
                noName={mapping.name < 0}
                noUniv={mapping.groups.every((g) => g.univ < 0)}
              />
            )}

            {preview && (
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-sm text-blue-900">
                새 학생 <b>{preview.addedStudents}</b>명 · 새 원서 <b>{preview.addedApplications}</b>건을 불러옵니다.
                {preview.skippedRows > 0 && ` (이름이 비어 있는 ${preview.skippedRows}행은 제외)`}
                {mapping.name < 0 && <p className="mt-1 text-red-600">이름 열을 지정해 주세요.</p>}
                {mapping.groups.every((g) => g.univ < 0) && <p className="mt-1 text-red-600">대학 열을 지정해 주세요.</p>}
              </div>
            )}

            {/* 목록이 길어도 [불러오기] 버튼은 항상 보이게 창 아래에 고정 */}
            <div className="sticky -bottom-5 -mx-5 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-3">
              <button className={btn.secondary} onClick={() => setSheets(null)}>
                다른 파일
              </button>
              <button
                className={btn.primary}
                disabled={mapping.name < 0 || !canImport}
                onClick={() => {
                  if (mode === 'append') {
                    if (!merged) return;
                    onImport(merged.data, merged.renamedUnivs);
                    toast(`새 원서 ${merged.added}건 추가 · 기존 원서 ${merged.updated}건 보완`);
                    onClose();
                    return;
                  }
                  if (!preview) return;
                  if (mode === 'replace' && data.applications.length && !confirm('기존 목록과 기록한 결과가 모두 지워집니다. 계속할까요?')) return;
                  onImport(preview.data);
                  toast(`원서 ${preview.addedApplications}건을 불러왔습니다`);
                  onClose();
                }}
              >
                불러오기
              </button>
            </div>
            <p className="text-xs text-slate-500">
              💡 불러온 뒤에는 원본 엑셀 파일을 공용 PC의 다운로드 폴더 등에 남겨두지 않도록 주의해 주세요.
            </p>
          </div>
        )
      )}
    </Modal>
  );
}
