import { useState } from 'react';
import Link from 'next/link';
import { ArrowUp, ArrowUpRight, Check, CheckCircle2, ChevronDown, CircleDashed, LockKeyhole } from 'lucide-react';
import { count, type Quality, type QualityCheck, type Report } from './report';

const profileTips: Record<string, [string, string]> = {
  name: ['Nazwa organizatora', 'Podaj nazwę, po której uczestnicy rozpoznają organizację.'],
  description: ['Opis organizacji', 'Napisz, czym się zajmujecie, gdzie działacie i kogo zapraszacie.'],
  logo: ['Logo organizacji', 'Zastąp domyślną grafikę własnym logo.'],
  contact: ['Kontakt publiczny', 'Podaj ogólny e-mail organizacji lub numer telefonu do kontaktu z uczestnikami.'],
  website: ['Strona lub profil społecznościowy', 'Dodaj adres strony organizacji albo link do jednego z jej profili społecznościowych.'],
};
const eventTips: Record<string, [string, string]> = {
  title: ['Nazwa wydarzenia', 'Dodaj tytuł, który mówi, czego dotyczy wydarzenie.'],
  description: ['Opis wydarzenia', 'Napisz, dla kogo jest wydarzenie i jak będzie przebiegać. Jeśli znasz prowadzących, wymień ich.'],
  meta: ['Krótki opis', 'W polu Meta opis streść wydarzenie w jednym lub dwóch zdaniach.'],
  graphic: ['Plakat lub Karta IK', 'Wgraj plakat lub wybierz Kartę Informacyjną IK.'],
  dates: ['Termin', 'Podaj godzinę rozpoczęcia i sprawdź kolejność dat. Jeśli godzina nie jest jeszcze znana, uzupełnij ją później.'],
  location: ['Miejsce spotkania', 'Uzupełnij miejscowość i adres, pod który mają przyjść uczestnicy.'],
  online: ['Link do udziału online', 'Dodaj publiczny link do spotkania, transmisji lub strony z instrukcją udziału.'],
  price: ['Koszt udziału', 'Określ warunki udziału, np. wstęp bezpłatny lub dobrowolną opłatę.'],
  tickets: ['Link do zakupu biletów', 'Dodaj pełny adres strony sprzedaży biletów na to wydarzenie.'],
};

function tip(check: QualityCheck, profile: boolean): [string, string] {
  if (check.external) return ['Cena biletu', 'Podaj cenę biletu w złotych. Jeśli wstęp jest wolny, zmień typ wydarzenia.'];
  if (check.pending) return ['Plakat w przygotowaniu', ''];
  if (check.nationwide) return ['Zasięg ogólnopolski', ''];
  if (check.permanent) return ['Wydarzenie stałe', ''];
  return (profile ? profileTips : eventTips)[check.key] ?? ['Informacje dodatkowe', 'Sprawdź dane w formularzu.'];
}

function tone(score: number) {
  return score === 100 ? 'text-emerald-700' : score >= 70 ? 'text-primary-700' : 'text-amber-700';
}

function Ring({ score }: { score: number }) {
  return (
    <span className={'relative inline-grid size-16 shrink-0 place-items-center ' + tone(score)}>
      <svg viewBox="0 0 44 44" className="absolute inset-0 size-full -rotate-90" aria-hidden>
        <circle cx="22" cy="22" r="19" fill="none" stroke="#e2e8f0" strokeWidth="3" />
        <circle cx="22" cy="22" r="19" fill="none" stroke="currentColor" strokeWidth="3"
          pathLength="100" strokeDasharray={score + ' 100'} strokeLinecap="round" />
      </svg>
      <span className="flex flex-col items-center text-lg font-bold leading-none tabular-nums">{count(score)}<span className="mt-1 text-[10px] font-medium text-slate-500">/ 100</span></span>
    </span>
  );
}

export function Checklist({ quality, editor, profile = false }: { quality: Quality; editor?: string; profile?: boolean }) {
  const ordered = [...quality.checks].sort((a, b) => Number(a.met) - Number(b.met) || Number(!!b.essential) - Number(!!a.essential) || b.points - a.points);
  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-bold text-slate-900">{profile ? 'Jakość profilu' : 'Jakość wydarzenia'} · {quality.score}/100</h4>
        <span className="text-xs font-medium text-slate-600">Spełnione kryteria · {ordered.filter(c => c.met).length} z {ordered.length}</span>
      </div>
      {!editor && <p className="mb-2 text-sm text-slate-600">Ten profil nie ma publicznego adresu. <Link className="font-semibold text-primary-700 underline" href="/profil">Sprawdź ustawienia konta</Link></p>}
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white px-3 sm:px-4">
        {ordered.map(check => {
          const [title, hint] = tip(check, profile);
          return (
            <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3" key={check.key}>
              <div className="flex min-w-0 grow basis-60 items-start gap-2">
                {check.met ? <CheckCircle2 size={17} aria-hidden className="mt-0.5 shrink-0 text-emerald-600" />
                  : <CircleDashed size={17} aria-hidden className="mt-0.5 shrink-0 text-amber-600" />}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{title}</p>
                  {!check.met && <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {check.essential && <strong className="text-amber-800">Wymagane do odznaki. </strong>}
                    {hint} {check.minimum != null && <span className="font-medium">Znaków bez formatowania · {check.length}/{check.minimum}.</span>}
                  </p>}
                </div>
              </div>
              <div className="ml-auto flex items-center gap-3">
                <span className={'text-xs font-bold ' + (check.met ? 'text-emerald-700' : 'text-amber-800')}>
                  <span className="sr-only">{check.met ? 'Przyznano ' : 'Do zdobycia '}</span>{!check.met && '+'}{check.points} pkt
                </span>
                {!check.met && editor && <Link prefetch={false} href={editor + '?uzupelnij=' + encodeURIComponent(check.key)}
                  aria-label={'Uzupełnij · ' + title}
                  className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-primary-50 px-3 text-sm font-semibold text-primary-800 hover:bg-primary-100">
                  Uzupełnij <ArrowUpRight size={15} aria-hidden />
                </Link>}
              </div>
            </li>
          );
        })}
      </ul>
      {quality.score === 100 && <p className="mt-2 flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check size={16} aria-hidden /> Wszystkie kryteria spełnione.</p>}
    </div>
  );
}

type Profile = Report['profiles'][number];
function ProfileCard({ profile, quality, open, onToggle }: {
  profile: Profile; quality: Quality; open: boolean; onToggle: () => void;
}) {
  return (
    <div className="min-w-0">
      <button type="button" className="flex w-full min-w-0 items-center gap-3 rounded-xl text-left hover:bg-slate-50"
        aria-expanded={open} aria-controls={'profile-quality-' + profile.id} data-guide="profile-score" data-profile-quality={profile.id}
        onClick={onToggle}>
        <Ring score={quality.score} />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-bold text-slate-900">Ocena profilu</span>
          <span className="block truncate text-xs text-slate-600">{profile.name}</span>
          <span className="mt-1 block text-sm font-semibold text-primary-700">{open ? 'Zwiń ocenę' : quality.score === 100 ? 'Zobacz kryteria' : 'Co uzupełnić?'}</span>
        </span>
        <ChevronDown size={18} aria-hidden className={'shrink-0 text-primary-700 ' + (open ? 'rotate-180' : '')} />
      </button>
    </div>
  );
}

export function QualitySummary({ data, showEvents }: { data: Report; showEvents: (value: boolean) => void }) {
  const scores = data.events.flatMap(event => event.quality ? [event.quality.score] : []);
  const [expanded, setExpanded] = useState<number>();
  const profiles = data.profiles.filter(p => p.quality);
  const selected = profiles.find(p => p.id === expanded);
  if (!profiles.length && !scores.length) return null;
  const missing = scores.filter(value => value < 100).length;
  // Do not display a perfect score when a fraction of a point is missing.
  const mean = scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
  const average = Math.min(missing ? 99.9 : 100, Math.round(mean * 10) / 10);
  return (
    <section aria-label="Jakość informacji" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Jakość informacji</h2>
      <div className={'grid items-start gap-4 ' + (scores.length && profiles.length ? 'lg:grid-cols-2' : '')}>
        {profiles.length > 0 && <div className="min-w-0 space-y-4">{profiles.map(p => p.quality && (
          <ProfileCard key={p.id} profile={p} quality={p.quality} open={p.id === expanded}
            onToggle={() => setExpanded(p.id === expanded ? undefined : p.id)} />
        ))}</div>}
        {scores.length > 0 && (
          <a data-guide="event-score" href="#wyniki-wydarzen" onClick={() => showEvents(missing > 0)}
            className={'flex min-w-0 items-center gap-3 rounded-xl text-sm hover:bg-slate-50 ' + (profiles.length ? 'border-t border-slate-100 pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5' : '')}>
            <Ring score={average} />
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold text-slate-900">Średnia ocena wydarzeń</span>
              <span className="block text-xs text-slate-600">Do uzupełnienia · {count(missing)} z {count(scores.length)}</span>
              <span className="mt-1 block font-semibold text-primary-700">{missing ? 'Pokaż wydarzenia do uzupełnienia' : 'Sprawdź wyniki wydarzeń'}</span>
            </span>
            <ArrowUp size={18} aria-hidden className="shrink-0 text-primary-700" />
          </a>
        )}
      </div>
      {profiles.map(p => (
        <div key={p.id} hidden={selected?.id !== p.id} className="mt-5" id={'profile-quality-' + p.id}>
          {selected?.id === p.id && p.quality && <Checklist profile quality={p.quality}
            editor={p.slug ? '/organizatorzy/' + encodeURIComponent(p.slug) + '/edytuj' : undefined} />}
        </div>
      ))}
      <p className="mt-4 flex items-start gap-1.5 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-500">
        <LockKeyhole size={13} aria-hidden className="mt-0.5 shrink-0" />
        Oceny są prywatne. Pokazują aktualną kompletność informacji, niezależnie od okresu statystyk. Nie wpływają na ranking ani publikację.
      </p>
    </section>
  );
}
