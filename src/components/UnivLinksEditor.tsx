import { useEffect, useState } from 'react';
import type { UniversityInfo } from '../lib/types';
import { resolveUniv } from '../lib/univLookup';
import { isSafeUrl, openExternal } from './ApplicationsView';
import { inputCls, toast } from './ui';

type Key = 'url' | 'home' | 'plan';

const LABEL: Record<Key, { title: string; hint: string }> = {
  url: { title: '🔗 합격자 조회 페이지', hint: '등록하면 [조회 ↗]가 이 페이지로 바로 열립니다. 비우면 입학처 홈페이지가 열립니다.' },
  home: { title: '🏫 입학처 홈페이지', hint: '' },
  plan: { title: '📄 시행계획·모집요강', hint: '' },
};

/** 대학의 조회·입학처·시행계획 링크를 고치는 칸. 내장 링크는 직접 고친 주소가 있으면 그 주소를 쓰고, [기본으로]로 되돌립니다. */
export function UnivLinksEditor({
  univ,
  info,
  onUpdate,
  fields = ['url', 'home', 'plan'],
}: {
  univ: string;
  info: UniversityInfo | undefined;
  onUpdate: (patch: Partial<UniversityInfo>) => void;
  fields?: Key[];
}) {
  const r = resolveUniv(univ, info);
  const defaults: Record<Key, string> = { url: '', home: r.dir?.home ?? '', plan: r.dir?.plan ?? '' };
  return (
    <div className="space-y-3">
      {fields.map((k) => (
        <LinkRow
          key={`${univ}-${k}`}
          k={k}
          own={info?.[k] ?? ''}
          def={defaults[k]}
          onSave={(v) => {
            onUpdate({ [k]: v || undefined } as Partial<UniversityInfo>);
            toast(v ? '링크를 저장했습니다' : defaults[k] ? '기본 링크로 되돌렸습니다' : '링크를 지웠습니다');
          }}
        />
      ))}
      <p className="text-[11px] text-slate-400">
        💡 바뀐 페이지를 브라우저에서 연 뒤 주소창의 주소를 복사(Ctrl+C)해서 붙여넣으세요. 고친 링크는 이 컴퓨터에 저장되며, [대학 정보] 탭의 [⬇️ 내보내기]로 다른 선생님과 나눌 수 있습니다.
      </p>
    </div>
  );
}

function LinkRow({ k, own, def, onSave }: { k: Key; own: string; def: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(own);
  useEffect(() => setV(own), [own]);
  const cur = own || def;
  const dirty = v.trim() !== own;
  const bad = !!v.trim() && !isSafeUrl(v.trim());
  const save = () => {
    const t = v.trim();
    if (t && !isSafeUrl(t)) return toast('http:// 또는 https:// 로 시작해야 합니다', 'err');
    if (t === def) return onSave(''); // 기본 링크와 같으면 직접 고친 주소로 남기지 않음
    onSave(t);
  };
  return (
    <div className="rounded-xl border border-slate-200 p-3" data-link={k}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold">{LABEL[k].title}</p>
        {own ? (
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-700">직접 고친 주소 사용 중</span>
        ) : def ? (
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">내장 기본 링크</span>
        ) : (
          <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">없음</span>
        )}
        {cur && isSafeUrl(cur) && (
          <button className="ml-auto text-xs text-blue-700 underline" onClick={() => openExternal(cur)}>
            지금 링크 열어 보기 ↗
          </button>
        )}
      </div>
      {LABEL[k].hint && <p className="mt-0.5 text-[11px] text-slate-500">{LABEL[k].hint}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          className={`${inputCls} min-w-0 flex-1 ${bad ? 'border-red-400' : ''}`}
          placeholder={def ? `기본: ${def}` : 'https://…'}
          value={v}
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && dirty && save()}
          spellCheck={false}
        />
        <button
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
          disabled={!dirty || bad}
          onClick={save}
        >
          저장
        </button>
        {own && (
          <button
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50"
            onClick={() => {
              setV('');
              onSave('');
            }}
          >
            {def ? '기본으로 되돌리기' : '지우기'}
          </button>
        )}
      </div>
      {own && def && <p className="mt-1 truncate text-[11px] text-slate-400">원래 기본 링크: {def}</p>}
    </div>
  );
}
