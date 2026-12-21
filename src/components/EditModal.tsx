import { useState } from 'react';
import type { Application, Student } from '../lib/types';
import { ADM_TYPES, GUNS, NEIS_FAIL_REASONS, NEIS_PERIODS, STATUSES, newId, withHistory, type ResultEntry } from '../lib/types';
import { formatBirth, formatPhone, normalizeBirth, normalizePhone, normalizeUniv } from '../lib/format';
import { Modal, btn, inputCls } from './ui';

/** app 이 없으면 새 원서 추가 */
export function EditModal({
  app,
  students,
  onClose,
  onSave,
  onDelete,
}: {
  app: Application | null;
  students: Student[];
  onClose: () => void;
  onSave: (app: Application, student: Student) => void;
  onDelete: (app: Application) => void;
}) {
  const existing = app ? students.find((s) => s.id === app.studentId) : undefined;
  const [studentId, setStudentId] = useState<string>(existing?.id ?? '__new');
  const base = students.find((s) => s.id === studentId);
  const [name, setName] = useState(existing?.name ?? '');
  const [birth, setBirth] = useState(existing ? formatBirth(existing.birth) : '');
  const [phone, setPhone] = useState(existing ? formatPhone(existing.phone) : '');
  const [memo, setMemo] = useState(existing?.memo ?? '');
  const [cls, setCls] = useState({ grade: existing?.grade ?? '', classNo: existing?.classNo ?? '', number: existing?.number ?? '' });
  const [a, setA] = useState<Application>(
    app ?? {
      id: newId(),
      studentId: '',
      university: '',
      track: '',
      major: '',
      examNo: '',
      status: '미조회',
      waitNo: '',
      round: '',
      note: '',
      checkedAt: null,
      history: [],
    },
  );
  const [history, setHistory] = useState<ResultEntry[]>(app?.history ?? []);
  const setEntry = (i: number, patch: Partial<ResultEntry>) =>
    setHistory((h) => h.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  // 기록 시각 ↔ 날짜 입력칸 (시각의 시:분은 유지)
  const pad = (n: number) => String(n).padStart(2, '0');
  const toYmd = (iso: string) => {
    const d = new Date(iso);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const withYmd = (iso: string, ymd: string) => {
    const d = new Date(iso);
    const [y, m, day] = ymd.split('-').map(Number);
    if (!y || !m || !day) return iso;
    d.setFullYear(y, m - 1, day);
    return d.toISOString();
  };

  const pickStudent = (id: string) => {
    setStudentId(id);
    const s = students.find((x) => x.id === id);
    setName(s?.name ?? '');
    setBirth(s ? formatBirth(s.birth) : '');
    setPhone(s ? formatPhone(s.phone) : '');
    setMemo(s?.memo ?? '');
    setCls({ grade: s?.grade ?? '', classNo: s?.classNo ?? '', number: s?.number ?? '' });
  };

  const field = (label: string, el: React.ReactNode) => (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-500">{label}</span>
      {el}
    </label>
  );

  // 1단계 불합격이면 최종 결과도 불합격으로 (마지막 기록이 불합격이 아니면 추가)
  const withStage1Fail = (h: ResultEntry[]): ResultEntry[] =>
    a.stage1 === '불합격' && h[h.length - 1]?.status !== '불합격' ? [...h, { status: '불합격', waitNo: '', at: new Date().toISOString() }] : h;

  const save = () => {
    const student: Student = {
      ...base, // 등록 대학 등 이 창에 없는 학생 정보는 유지
      id: base?.id ?? newId(),
      name: name.trim(),
      birth: normalizeBirth(birth),
      phone: normalizePhone(phone),
      memo: memo.trim(),
      grade: cls.grade.trim(),
      classNo: cls.classNo.trim(),
      number: cls.number.trim(),
    };
    onSave(
      withHistory(
        { ...a, university: normalizeUniv(a.university), studentId: student.id, examNo: a.examNo.replace(/\s/g, '') },
        withStage1Fail(
          history
            .map((h, i) => ({ h: { ...h, waitNo: h.status === '예비' ? h.waitNo : '' }, i }))
            .sort((x, y) => toYmd(x.h.at).localeCompare(toYmd(y.h.at)) || x.i - y.i)
            .map((x) => x.h),
        ),
      ),
      student,
    );
    onClose();
  };

  return (
    <Modal title={app ? '원서 정보 수정' : '원서 직접 추가'} onClose={onClose}>
      <div className="space-y-4">
        <fieldset className="space-y-2 rounded-xl bg-slate-50 p-3">
          <legend className="px-1 text-xs font-semibold text-slate-600">학생</legend>
          {!app &&
            field(
              '학생 선택',
              <select className={inputCls} value={studentId} onChange={(e) => pickStudent(e.target.value)}>
                <option value="__new">+ 새 학생</option>
                {[...students]
                  .sort((x, y) => x.name.localeCompare(y.name, 'ko'))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatBirth(s.birth)})
                    </option>
                  ))}
              </select>,
            )}
          <div className="grid gap-2 sm:grid-cols-3">
            {field('이름', <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />)}
            {field('생년월일', <input className={inputCls} value={birth} placeholder="2007.03.15" onChange={(e) => setBirth(e.target.value)} />)}
            {field('핸드폰', <input className={inputCls} value={phone} placeholder="010-0000-0000" onChange={(e) => setPhone(e.target.value)} />)}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:w-1/2">
            {(
              [
                ['grade', '학년'],
                ['classNo', '반'],
                ['number', '번호'],
              ] as const
            ).map(([k, label]) =>
              field(
                label,
                <input
                  key={k}
                  className={inputCls}
                  inputMode="numeric"
                  value={cls[k]}
                  onChange={(e) => setCls({ ...cls, [k]: e.target.value.replace(/[^\d]/g, '') })}
                />,
              ),
            )}
          </div>
          {field(
            '학생 메모 (원서와 별개, 이 학생의 모든 원서에 표시)',
            <textarea className={inputCls} rows={2} value={memo} placeholder="예: 정시 병행, 등록 의사 확인 필요" onChange={(e) => setMemo(e.target.value)} />,
          )}
          {base && <p className="text-xs text-slate-500">학생 정보를 고치면 이 학생의 모든 원서에 반영됩니다.</p>}
        </fieldset>

        <div className="grid gap-2 sm:grid-cols-2">
          {field('대학 *', <input className={inputCls} value={a.university} onChange={(e) => setA({ ...a, university: e.target.value })} />)}
          {field('수험번호', <input className={inputCls} value={a.examNo} onChange={(e) => setA({ ...a, examNo: e.target.value })} />)}
          {field('모집단위', <input className={inputCls} value={a.major} onChange={(e) => setA({ ...a, major: e.target.value })} />)}
          {field(
            '세부유형 (전형, NEIS용)',
            <input className={inputCls} value={a.track} placeholder="예: 학생부교과(지역균형전형)" onChange={(e) => setA({ ...a, track: e.target.value })} />,
          )}
          {field(
            '모집 시기',
            <div className="flex gap-2">
              <select
                className={inputCls}
                value={a.admType ?? '수시'}
                onChange={(e) => {
                  const admType = e.target.value as Application['admType'];
                  setA({ ...a, admType, gun: admType === '정시' ? a.gun : '' });
                }}
              >
                {ADM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t === '추가' ? '추가모집' : t}
                  </option>
                ))}
              </select>
              {a.admType === '정시' && (
                <select className={inputCls} value={a.gun ?? ''} onChange={(e) => setA({ ...a, gun: e.target.value as Application['gun'] })}>
                  <option value="">군 선택</option>
                  {GUNS.map((g) => (
                    <option key={g} value={g}>
                      {g === '군외' ? '군외 (전문대·산업대 등)' : `${g}군`}
                    </option>
                  ))}
                </select>
              )}
            </div>,
          )}
          {field(
            '수능 최저 (있는 원서만)',
            <select
              className={inputCls}
              value={a.minReq === '해당없음' ? '' : (a.minReq ?? '')}
              onChange={(e) => setA({ ...a, minReq: e.target.value as Application['minReq'] })}
            >
              <option value="">없음 (기본)</option>
              <option value="확인필요">있음 · 확인필요</option>
              <option value="충족">있음 · 충족</option>
              <option value="미충족">있음 · 미충족</option>
            </select>,
          )}
          {field(
            'NEIS 시기',
            <select className={inputCls} value={a.period ?? ''} onChange={(e) => setA({ ...a, period: (e.target.value || undefined) as Application['period'] })}>
              <option value="">자동 (4년제 수시)</option>
              {NEIS_PERIODS.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>,
          )}
          <div className="grid grid-cols-2 gap-2">
            {field(
              '1단계 (불합격이면 최종 불합격)',
              <select className={inputCls} value={a.stage1 ?? ''} onChange={(e) => setA({ ...a, stage1: e.target.value as Application['stage1'] })}>
                <option value="">(없음)</option>
                <option>합격</option>
                <option>불합격</option>
              </select>,
            )}
            {field(
              '불합격사유',
              <select className={inputCls} value={a.failReason ?? ''} onChange={(e) => setA({ ...a, failReason: e.target.value as Application['failReason'] })}>
                <option value="">자동</option>
                {NEIS_FAIL_REASONS.filter((x) => x !== '1단계 불합격').map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>,
            )}
          </div>
        </div>

        <fieldset className="space-y-2 rounded-xl bg-slate-50 p-3">
          <legend className="px-1 text-xs font-semibold text-slate-600">결과 기록 (시간순 · 저장하면 날짜순으로 정렬)</legend>
          {history.length === 0 && <p className="text-xs text-slate-500">아직 기록이 없습니다.</p>}
          {history.map((h, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_5rem_auto] items-center gap-2">
              <input
                type="date"
                className={`${inputCls} py-1.5`}
                value={toYmd(h.at)}
                onChange={(e) => setEntry(i, { at: withYmd(h.at, e.target.value) })}
              />
              <select
                className={`${inputCls} py-1.5`}
                value={h.status}
                onChange={(e) => setEntry(i, { status: e.target.value as ResultEntry['status'] })}
              >
                {STATUSES.filter((x) => x !== '미조회').map((st) => (
                  <option key={st}>{st}</option>
                ))}
              </select>
              <input
                className={`${inputCls} py-1.5`}
                placeholder="예비번호"
                disabled={h.status !== '예비'}
                value={h.status === '예비' ? h.waitNo : ''}
                onChange={(e) => setEntry(i, { waitNo: e.target.value.replace(/[^\d]/g, '') })}
              />
              <button className="px-1 text-xs text-slate-400 hover:text-red-600" onClick={() => setHistory(history.filter((_, j) => j !== i))}>
                삭제
              </button>
            </div>
          ))}
          <button
            className={btn.ghost}
            onClick={() => setHistory([...history, { status: '예비', waitNo: '', at: new Date().toISOString() }])}
          >
            + 기록 추가
          </button>
        </fieldset>
        {field(
          '원서 메모',
          <textarea className={inputCls} rows={2} value={a.note} onChange={(e) => setA({ ...a, note: e.target.value })} />,
        )}

        <div className="flex items-center justify-between gap-2">
          {app ? (
            <button
              className="text-sm text-red-600 hover:underline"
              onClick={() => {
                if (confirm('이 원서를 삭제할까요?')) {
                  onDelete(app);
                  onClose();
                }
              }}
            >
              원서 삭제
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button className={btn.secondary} onClick={onClose}>
              취소
            </button>
            <button className={btn.primary} disabled={!name.trim() || !a.university.trim() } onClick={save}>
              저장
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
