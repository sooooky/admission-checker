import { useEffect, useMemo, useState } from 'react';
import type { ScheduleEvent } from '../lib/types';
import { COMMON_SCHEDULE } from '../data/commonSchedule';
import { resolveUniv } from '../lib/univLookup';
import { allInsights } from '../lib/insights';
import { maskName } from '../lib/format';
import { covers, endOf, eventColor, parseYmd, shortDate, ymd } from './CalendarView';
import { EventTitle } from './UnivLink';
import { AppRows, needsCheck, StudentBadges, type Props as RowProps } from './ApplicationsView';

/** 7일 안의 마감은 이만큼만 먼저 보여 줌 */
const DEADLINE_MAX = 6;

type Tab = 'list' | 'wait' | 'calendar' | 'stats' | 'univ';

export function TodayView(
  p: RowProps & {
    onNavigate: (tab: Tab) => void;
  },
) {
  // 1분마다 다시 그려서 시각이 지난 일정을 아래로 내립니다.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  const [allDeadlines, setAllDeadlines] = useState(false);
  const today = ymd(now);
  const nowHM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const tomorrow = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const in7 = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7));
  const byId = useMemo(() => new Map(p.students.map((s) => [s.id, s])), [p.students]);
  const nameOf = (id: string) => {
    const n = byId.get(id)?.name ?? '';
    return p.hideInfo ? maskName(n) : n;
  };

  const events = useMemo(
    () => [...COMMON_SCHEDULE, ...p.schedule].sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99'))),
    [p.schedule],
  );
  const todayAll = events.filter((e) => covers(e, today));
  // 오늘 시작해서 오늘 끝나는 일정 중 시각이 지난 것 (시각이 없거나 여러 날 이어지는 일정은 오늘 내내 진행 중으로 봄)
  const isPast = (e: ScheduleEvent) => !!e.time && e.date === today && endOf(e) === today && e.time < nowHM;
  const todayEvents = todayAll.filter((e) => !isPast(e));
  const pastEvents = todayAll.filter(isPast);
  // 같은 대학 원서는 한 번만: 다가오는 첫 일정에, 다가오는 일정이 없으면 가장 최근에 지난 일정에 보여 줌
  const appsShownOn = new Map<string, string>();
  for (const e of [...todayEvents, ...[...pastEvents].reverse()]) if (e.univ && !appsShownOn.has(e.univ)) appsShownOn.set(e.univ, e.id);
  const pastPending = new Set(pastEvents.flatMap((e) => (e.univ ? p.applications.filter((a) => a.university === e.univ && needsCheck(a)).map((a) => a.id) : []))).size;
  const tomorrowEvents = events.filter((e) => covers(e, tomorrow) && !covers(e, today));
  const deadlines = events.filter((e) => /마감|등록/.test(e.title) && endOf(e) > today && endOf(e) <= in7);

  const insights = useMemo(() => allInsights({ version: 2, students: p.students, applications: p.applications }), [p.students, p.applications]);
  const appliedUnivs = [...new Set(p.applications.map((a) => a.university))];
  const todo = {
    undecided: insights.filter((i) => i.needsEnrollDecision),
    warned: insights.filter((i) => i.warnings.length),
    waiting: p.applications.filter((a) => a.status === '예비'),
    minCheck: p.applications.filter((a) => a.minReq === '확인필요'),
    roundCheck: p.applications.filter((a) => needsCheck(a)),
    noLink: appliedUnivs.filter((u) => !resolveUniv(u, p.universities[u]).url && !resolveUniv(u, p.universities[u]).home),
    noEvent: appliedUnivs.filter((u) => !p.schedule.some((e) => e.univ === u)),
  };

  // 컴포넌트가 아닌 함수로 그려야 다시 그릴 때 예비번호 입력칸이 초기화되지 않습니다.
  const eventBlock = (e: ScheduleEvent, withApps: boolean, past = false) => {
    const apps = e.univ ? p.applications.filter((a) => a.university === e.univ) : [];
    const pending = apps.filter((a) => needsCheck(a));
    const showApps = withApps && apps.length > 0 && (!appsShownOn.has(e.univ) || appsShownOn.get(e.univ) === e.id);
    return (
      <li key={e.id} className={`rounded-xl border p-3 ${past ? 'border-slate-200 bg-slate-50 text-slate-500' : eventColor(e)}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">
            <EventTitle univ={e.univ} title={e.title} time={e.time} />
          </span>
          {!e.univ && <span className="rounded bg-white/70 px-1.5 text-[11px]">전국 공통</span>}
          {e.builtin && <span className="rounded bg-white/70 px-1.5 text-[11px]">기본 일정</span>}
          {past && <span className="rounded bg-white px-1.5 text-[11px]">지난 시각</span>}
          {e.univ && <span className="text-xs">원서 {apps.length}건 · 오늘 미확인 {pending.length}건</span>}
          {withApps && apps.length > 0 && !showApps && <span className="text-[11px] opacity-70">(원서는 같은 대학의 다른 일정에 있음)</span>}
        </div>
        {e.memo && <p className="mt-1 text-xs">{e.memo}</p>}
        {showApps && (
          <div className="mt-2 overflow-hidden rounded-lg bg-white text-slate-800">
            <AppRows {...p} apps={apps} showUniv={false} />
          </div>
        )}
      </li>
    );
  };

  const Card = ({ n, label, tab, tone, children }: { n: number; label: string; tab: Tab; tone: string; children?: React.ReactNode }) =>
    n === 0 ? null : (
      <div className={`rounded-xl border p-3 ${tone}`}>
        <button className="flex w-full items-baseline justify-between gap-2 text-left" onClick={() => p.onNavigate(tab)}>
          <span className="text-sm font-semibold">{label}</span>
          <span className="text-xl font-bold">{n}</span>
        </button>
        {children && <div className="mt-1 text-xs">{children}</div>}
      </div>
    );

  const names = (ids: string[], max = 6) => {
    const uniq = [...new Set(ids)];
    return uniq.slice(0, max).map(nameOf).join(', ') + (uniq.length > max ? ` 외 ${uniq.length - max}명` : '');
  };
  const anyTodo = Object.values(todo).some((v) => v.length);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">{shortDate(today)} 오늘 할 일</h2>

        </div>
        <h3 className="mt-3 text-sm font-semibold text-slate-600">오늘 일정</h3>
        {todayEvents.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">
            {pastEvents.length ? `오늘 남은 일정이 없습니다 (${nowHM} 기준).` : '오늘 등록된 발표·마감 일정이 없습니다.'}
          </p>
        ) : (
          <ul className="mt-2 space-y-2" data-testid="today-upcoming">
            {todayEvents.map((e) => eventBlock(e, true))}
          </ul>
        )}
        {pastEvents.length > 0 && (
          <details className="mt-2 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-2" data-testid="today-past">
            <summary className="cursor-pointer text-sm text-slate-600">
              이미 지난 오늘 일정 {pastEvents.length}건 ({nowHM} 기준)
              {pastPending > 0 && <b className="ml-1 text-amber-700">· 아직 결과를 기록하지 않은 원서 {pastPending}건</b>}
            </summary>
            <ul className="mt-2 space-y-2">{pastEvents.map((e) => eventBlock(e, true, true))}</ul>
          </details>
        )}
        {tomorrowEvents.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold text-slate-600">내일 일정</h3>
            <ul className="mt-2 space-y-2">
              {tomorrowEvents.map((e) => eventBlock(e, false))}
            </ul>
          </>
        )}
        {deadlines.length > 0 && (
          <>
            <h3 className="mt-4 text-sm font-semibold text-slate-600">7일 안의 마감</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {(allDeadlines ? deadlines : deadlines.slice(0, DEADLINE_MAX)).map((e) => {
                const d = Math.round((parseYmd(endOf(e)).getTime() - parseYmd(today).getTime()) / 86400000);
                return (
                  <li key={e.id} className={`rounded-lg border px-3 py-1.5 text-sm ${eventColor(e)}`}>
                    <b className="mr-1">D-{d}</b>
                    {shortDate(endOf(e))} <EventTitle univ={e.univ} title={e.title} time={e.time} />
                  </li>
                );
              })}
              {deadlines.length > DEADLINE_MAX && (
                <li>
                  <button className="rounded-lg px-2 py-1.5 text-sm text-blue-700 underline" onClick={() => setAllDeadlines(!allDeadlines)}>
                    {allDeadlines ? '접기' : `+${deadlines.length - DEADLINE_MAX}개 더 보기`}
                  </button>
                </li>
              )}
            </ul>
          </>
        )}
        <button className="mt-3 text-xs text-blue-700 underline" onClick={() => p.onNavigate('calendar')}>
          발표 일정 달력 보기 →
        </button>
      </section>

      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <h2 className="font-bold">처리가 필요한 것</h2>
        {!anyTodo && <p className="mt-2 text-sm text-slate-500">지금은 처리할 일이 없습니다. 👍</p>}
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Card n={todo.warned.length} label="⚠️ 확인이 필요한 학생" tab="list" tone="border-rose-200 bg-rose-50 text-rose-900">
            <ul className="space-y-1">
              {todo.warned.slice(0, 4).map((i) => (
                <li key={i.student.id}>
                  <b>{nameOf(i.student.id)}</b>: {i.warnings[0]}
                </li>
              ))}
            </ul>
          </Card>
          <Card n={todo.undecided.length} label="합격했지만 등록 대학 미정" tab="list" tone="border-yellow-200 bg-yellow-50 text-yellow-900">
            {names(todo.undecided.map((i) => i.student.id))}
          </Card>
          <Card n={todo.roundCheck.length} label="오늘 미확인 원서 (결과 미확정)" tab="list" tone="border-blue-200 bg-blue-50 text-blue-900">
            [조회 목록] → "오늘 미확인" 필터
          </Card>
          <Card n={todo.waiting.length} label="예비 대기 중인 원서" tab="wait" tone="border-amber-200 bg-amber-50 text-amber-900">
            {names(todo.waiting.map((a) => a.studentId))}
          </Card>
          <Card n={todo.minCheck.length} label="수능 최저 확인필요" tab="list" tone="border-orange-200 bg-orange-50 text-orange-900">
            {names(todo.minCheck.map((a) => a.studentId))}
          </Card>
          <Card n={todo.noEvent.length} label="발표 일정 미등록 대학" tab="univ" tone="border-indigo-200 bg-indigo-50 text-indigo-900">
            {todo.noEvent.slice(0, 5).join(', ')}
            {todo.noEvent.length > 5 && ` 외 ${todo.noEvent.length - 5}곳`}
          </Card>
          <Card n={todo.noLink.length} label="조회 주소·입학처 링크 없는 대학" tab="univ" tone="border-slate-200 bg-slate-50 text-slate-700">
            {todo.noLink.slice(0, 5).join(', ')}
            {todo.noLink.length > 5 && ` 외 ${todo.noLink.length - 5}곳`}
          </Card>
        </div>
      </section>

      {todo.warned.length > 0 && (
        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <h2 className="font-bold">⚠️ 학생별 확인 사항</h2>
          <ul className="mt-2 space-y-2">
            {todo.warned.map((i) => (
              <li key={i.student.id} className="flex flex-wrap items-center gap-2 text-sm">
                <button className="font-semibold underline" onClick={() => i.apps[0] && p.onEdit(i.apps[0])}>
                  {nameOf(i.student.id)}
                </button>
                <StudentBadges insight={i} />
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            ※ 수시 합격자(최초·충원 합격)는 등록 여부와 관계없이 정시·추가모집에 지원할 수 없습니다. 모집 시기와 결과가 맞게 기록됐는지 확인해 주세요.
          </p>
        </section>
      )}
    </div>
  );
}
