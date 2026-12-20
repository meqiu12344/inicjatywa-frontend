import { useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight, BookHeart, CalendarCheck, CalendarDays, Check, ChevronDown, Flag, Heart, IdCard,
  LockKeyhole, Sparkles, Star, Target, UsersRound,
} from 'lucide-react';
import { achievements, levels, type Badge } from './achievements';
import { badgeLesson, lessonHref } from '../akademia/guide';
import { count, type Report } from './report';

const symbols = {
  debut: Flag, five: CalendarCheck, ten: CalendarDays, profile: IdCard, quality: Sparkles,
  consistency: Star, firstSave: Heart, saves: BookHeart, followers: UsersRound,
};

function LevelMedal({ level }: { level: number }) {
  return (
    <svg viewBox="0 0 96 104" className="w-12 shrink-0 drop-shadow-sm sm:w-14" aria-hidden>
      <defs>
        <linearGradient id="ik-gold" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#f5a62c" /><stop offset=".35" stopColor="#ffedac" />
          <stop offset=".65" stopColor="#f1ad32" /><stop offset="1" stopColor="#ffdf89" />
        </linearGradient>
      </defs>
      <path d="M29 60 15 98l15-5 8 10 11-36 11 36 8-10 15 5-15-38Z" fill="#148bb5" />
      <path d="m31 66-9 24 11-4 3 6 8-22m22-4 9 24-11-4-3 6-8-22" fill="#42c1da" />
      <path d="m48 3 11 6 13 1 5 11 10 8-1 13 2 12-10 9-5 11-13 2-12 6-12-6-13-2-5-11-10-9 2-12-1-13 10-8 5-11 13-1Z"
        fill="url(#ik-gold)" stroke="#ffedac" strokeWidth="1.5" />
      <circle cx="48" cy="42" r="32" fill="#0c405c" stroke="#996024" />
      <circle cx="48" cy="42" r="28.5" fill="none" stroke="#ffdc90" strokeWidth="1.2" strokeDasharray="1 3" />
      <path fill="#ffe39a" d="m48 17 1.8 4.5 4.7.5-3.6 3.1 1 4.7-3.9-2.6-4 2.6 1-4.7-3.5-3.1 4.7-.5Z" />
      <text x="48" y="59" fontSize="31" fontWeight="800" textAnchor="middle" fill="#fff3c8">{level}</text>
      <path fill="#fff3c8" d="m9 6 2 6 6 2-6 2-2 6-2-6-6-2 6-2Zm80 55 1.5 4.5L95 67l-4.5 1.5L89 73l-1.5-4.5L83 67l4.5-1.5Z" />
    </svg>
  );
}

function Milestone({ badge, selected }: { badge: Badge; selected: boolean }) {
  const Icon = symbols[badge.id];
  const { earned, value, goal } = badge;
  const color = earned ? 'bg-amber-500' : selected ? 'bg-sky-700' : 'bg-slate-400';
  return (
    <li data-badge={badge.id} data-earned={earned}
      className="flex min-w-0 items-start gap-3 py-3 last:pb-0">
      <span className={'relative grid size-9 shrink-0 place-items-center rounded-full ' +
        (earned ? 'bg-amber-100 text-amber-800' : selected ? 'bg-sky-100 text-sky-800' : 'bg-slate-100 text-slate-500')}>
        <Icon size={18} aria-hidden />
        {earned && <Check size={15} strokeWidth={3} className="absolute -bottom-0.5 -right-0.5 rounded-full bg-amber-800 p-0.5 text-white ring-2 ring-white" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-sm font-bold text-slate-950">{badge.title}</h4>
        <p className="mt-0.5 text-sm leading-5 text-slate-600">{badge.rule}</p>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-1 text-xs font-medium">
          <span className={earned ? 'text-amber-800' : selected ? 'font-semibold text-sky-800' : 'text-slate-600'}>
            {earned ? 'Zdobyta' : selected ? 'Następny cel' : 'Do zdobycia'}
          </span>
          <span className="tabular-nums text-slate-600">{count(Math.min(value, goal))} z {goal}</span>
        </div>
        <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
          <div className={'h-full rounded-full ' + color} style={{ width: Math.min(100, 100 * value / goal) + '%' }} />
        </div>
      </div>
    </li>
  );
}

export function Achievements({ data, open, setOpen }: {
  data: Report; open: boolean; setOpen: (open: boolean) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const { groups, level, next, nextLevel, earned, total } = useMemo(() => achievements(data), [data]);
  useEffect(() => {
    // The dashboard obtains the report after the browser has tried to find the fragment.
    function showFromLink() {
      if (window.location.hash === '#odznaki') {
        setOpen(true);
        panel.current?.scrollIntoView({ block: 'start' });
      }
    }
    showFromLink();
    window.addEventListener('hashchange', showFromLink);
    return () => window.removeEventListener('hashchange', showFromLink);
  }, [setOpen]);

  function toggle() {
    setOpen(!open);
    if (open && window.location.hash === '#odznaki') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  return (
    <section ref={panel} id="odznaki" aria-label="Odznaki i rozwój"
      className="scroll-mt-28 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm [overflow-wrap:anywhere] sm:p-6">
      <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)_auto] lg:gap-8">
        <div className="flex items-center gap-3 sm:gap-4">
          <LevelMedal level={level} />
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Odznaki i rozwój</h2>
            <p className="mt-1 text-sm text-slate-600">
              <strong className="font-semibold text-amber-800">Poziom {level} z {levels.length}</strong>
              <span className="mx-1.5 text-slate-400" aria-hidden>·</span>
              {levels[level - 1].name}
            </p>
          </div>
        </div>
        <div className="sm:col-span-2 sm:row-start-2 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <span className="text-sm font-semibold tabular-nums text-slate-950">Odznaki · {earned} z {total}</span>
            <span className="text-xs text-slate-600">{nextLevel ? 'Kolejny poziom od ' + nextLevel.minimum + ' odznak' : 'Najwyższy poziom'}</span>
          </div>
          <div className="my-2 flex gap-1" aria-hidden>
            {Array.from({ length: total }, (_, i) => <span key={i}
              className={'h-1.5 flex-1 rounded-full ' + (i < earned ? 'bg-amber-500' : 'bg-slate-200')} />)}
          </div>
          <p className="text-sm text-slate-600">{next ? <>Następny cel · <strong className="font-semibold text-slate-950">{next.title}</strong></>
            : earned === total ? 'Gratulacje! Masz wszystkie odznaki.' : 'Pozostałe odznaki wymagają profilu organizatora.'}</p>
        </div>
        <button type="button" aria-expanded={open} data-guide="badges" aria-controls="kolekcja-odznak" onClick={toggle}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-sky-800 hover:border-sky-200 hover:bg-sky-50 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-sky-700">
          {open ? 'Zwiń odznaki' : 'Zobacz odznaki'}
          <ChevronDown size={17} aria-hidden className={open ? 'rotate-180' : ''} />
        </button>
      </div>
      <div id="kolekcja-odznak" hidden={!open} className="mt-5 space-y-5 border-t border-slate-200 pt-5">
        {next?.action && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-sky-50 p-4">
          <div className="min-w-0 flex-1 basis-64">
            <h3 className="flex items-center gap-2 font-bold text-slate-950">
              <Target size={19} aria-hidden className="shrink-0 text-sky-700" />
              {next.title} · {count(next.value)} z {next.goal}
            </h3>
            <p className="mt-1 text-sm leading-6 text-slate-700">{next.action.hint}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link href={next.action.href} prefetch={false}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sky-800 px-4 text-sm font-semibold text-white hover:bg-sky-900">
              {next.action.label}<ArrowUpRight size={16} aria-hidden />
            </Link>
            <Link href={lessonHref(badgeLesson[next.id])} prefetch={false}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-sky-800 hover:underline">
              Zobacz lekcję w Akademii
            </Link>
          </div>
        </div>}
        <div className="grid gap-5 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-slate-200">
          {groups.map(group => <div key={group.title} className="min-w-0 lg:px-5 lg:first:pl-0 lg:last:pr-0">
            <h3 className="flex flex-wrap items-baseline justify-between gap-2 font-bold text-slate-950">
              {group.title}
              <span className="text-xs font-medium text-slate-600">{group.badges.filter(b => b.earned).length} z {group.badges.length}</span>
            </h3>
            <ul className="divide-y divide-slate-100">
              {group.badges.map(badge => <Milestone key={badge.id} badge={badge} selected={badge.id === next?.id} />)}
            </ul>
          </div>)}
        </div>
        <div className="border-t border-slate-200 pt-4 text-sm leading-relaxed text-slate-600">
          <p className="flex items-start gap-2"><LockKeyhole size={16} aria-hidden className="mt-1 shrink-0" />
            Odznaki są prywatne. Nie wpływają na ranking ani na widoczność wydarzeń.</p>
          <details className="mt-1">
            <summary className="cursor-pointer py-2 font-semibold text-sky-800">Jak liczymy postęp?</summary>
            <ul className="list-disc space-y-1 pl-5">
              <li>Każda odznaka liczy się raz. Poziomy 2, 3 i 4 osiągasz po zdobyciu odpowiednio {levels.slice(1).map(l => l.minimum).join(', ')} odznak.</li>
              <li>Liczy się aktualny stan konta, niezależnie od okresu statystyk. Ukrycie wydarzenia, zmiana oceny lub wycofanie obserwacji może obniżyć wynik i poziom.</li>
              <li>W publikacjach i ocenie wydarzeń liczymy tylko Twoje publicznie widoczne wydarzenia, także minione. Serię cykliczną liczymy raz. Dla profilu bierzemy najwyższą ocenę.</li>
              <li>Przy odznakach za jakość wydarzeń sprawdzamy tytuł, termin, miejsce lub link do spotkania oraz koszt udziału. Gdy obowiązują zewnętrzne bilety i są wolne miejsca, wymagamy też linku do zakupu.</li>
              <li>Liczymy aktywne obserwacje Twoich wydarzeń przez inne osoby oraz osobno obserwacje zatwierdzonych profili. Jedna osoba może obserwować kilka wydarzeń lub profili.</li>
            </ul>
          </details>
        </div>
      </div>
    </section>
  );
}
