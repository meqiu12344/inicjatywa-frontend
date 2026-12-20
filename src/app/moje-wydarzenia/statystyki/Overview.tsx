import Link from 'next/link';
import { ArrowUpRight, CalendarCheck, Heart, Medal, UsersRound } from 'lucide-react';
import { count, metrics, rate, type Report } from './report';
import { Change } from './Trend';

const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6';

export function ProfileOverview({ data }: { data: Report }) {
  const totals = [
    ['Obserwacje profilu', data.followers, UsersRound],
    ['Obserwacje wydarzeń', data.saved_events, Heart],
    ['Nadchodzące wydarzenia', data.upcoming_count, CalendarCheck],
  ] as const;
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-gradient-to-br from-[#08294b] to-[#005e88] px-5 py-5 text-white sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Twój profil</h2>
          <Link href="/organizatorzy" className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-sky-100 hover:underline">
            Ranking <ArrowUpRight size={14} aria-hidden />
          </Link>
        </div>
        <div className="mt-3 space-y-3">
          {data.profiles.map(profile => (
            <div className="flex items-center gap-3" key={profile.id}>
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white/10 text-amber-300"><Medal size={24} aria-hidden /></span>
              <div className="min-w-0">
                <p className="font-semibold leading-snug [overflow-wrap:anywhere]">
                  {profile.slug ? <Link className="hover:underline" href={'/organizatorzy/' + encodeURIComponent(profile.slug)}>{profile.name}</Link> : profile.name}
                </p>
                <p className="mt-1 text-sm text-sky-100">
                  {profile.rank ? profile.rank + '. miejsce w rankingu' : 'Poza rankingiem'}
                  {data.profiles.length > 1 && ' · Obserwacje ' + count(profile.followers)}
                </p>
              </div>
            </div>
          ))}
          {!data.profiles.length && <p className="text-sm text-sky-100">Konto administracji bez profilu organizatora</p>}
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-between px-5 py-4 sm:px-6">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Stan obecny</p>
        <dl className="divide-y divide-slate-100">
          {totals.map(([title, total, Icon]) => (
            <div key={title} className="flex items-center justify-between gap-2 py-3">
              <dt className="flex items-center gap-2 text-sm text-slate-600"><Icon size={17} className="shrink-0 text-primary-600" aria-hidden />{title}</dt>
              <dd className="text-lg font-bold text-slate-900">{count(total)}</dd>
            </div>
          ))}
        </dl>
        <Link href="/moje-wydarzenia" className="mt-2 flex min-h-11 items-center justify-between gap-2 rounded-xl bg-primary-50 px-3 text-sm font-semibold text-primary-800 hover:bg-primary-100">
          <span>Moje wydarzenia ({count(data.event_count)})</span><ArrowUpRight size={16} aria-hidden />
        </Link>
        <p className="mt-2 text-xs text-slate-500">Widoczne publicznie · {count(data.public_count)}</p>
      </div>
    </section>
  );
}

const devices = [
  ['mobile', 'Telefon', 'bg-primary-600'],
  ['desktop', 'Komputer', 'bg-teal-500'],
  ['tablet', 'Tablet', 'bg-amber-400'],
  ['other', 'Inne lub nieznane', 'bg-slate-300'],
] as const;

export function Engagement({ data }: { data: Report }) {
  const now = data.current;
  const before = data.previous;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
      <section className={panel}>
        <h2 className="text-lg font-bold text-slate-900">Jak użytkownicy reagują</h2>
        <dl className="mt-3 divide-y divide-slate-100">
          {(['visitors', 'card_impressions', 'card_clicks', 'shares', 'website_clicks', 'contact_clicks', 'follows'] as const).map(key => (
            <div key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <dt className="text-sm text-slate-600">{key === 'visitors' ? 'Unikalni odwiedzający' : metrics[key]}</dt>
              <dd className="ml-auto flex items-center gap-2 text-sm font-bold tabular-nums text-slate-900 sm:gap-6">
                {count(now[key])}
                <span className="flex min-w-20 justify-end"><Change value={now[key]} previous={before[key]} /></span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <div><p>Kliknięcia kart / wyświetlenia kart</p><p className="mt-1 text-xl font-bold text-slate-900">{rate(now.card_clicks, now.card_impressions)}</p></div>
          <div><p>Rejestracje / wyświetlenia wydarzeń</p><p className="mt-1 text-xl font-bold text-slate-900">{rate(now.registrations, now.views)}</p></div>
        </div>
      </section>
      <section className={panel}>
        <h2 className="text-lg font-bold text-slate-900">Urządzenia</h2>
        <p className="mt-1 text-sm text-slate-600">Udział w wyświetleniach wydarzeń</p>
        <div aria-hidden className="my-6 flex h-3 overflow-hidden rounded-full bg-slate-100">
          {devices.map(([key, , color]) => <span key={key} className={color} style={{ width: (now.views ? data.device_breakdown[key] * 100 / now.views : 0) + '%' }} />)}
        </div>
        <dl className="space-y-4">
          {devices.map(([key, label, color]) => (
            <div key={key} className="flex flex-wrap justify-between gap-2 text-sm">
              <dt className="flex items-center gap-2 text-slate-600"><span className={'size-2.5 rounded-full ' + color} />{label}</dt>
              <dd className="ml-auto font-semibold tabular-nums text-slate-900">
                {count(data.device_breakdown[key])} <span className="ml-1 text-slate-500">{rate(data.device_breakdown[key], now.views)}</span>
              </dd>
            </div>
          ))}
        </dl>
        <details className="mt-7 border-t border-slate-100 pt-4 text-sm text-slate-600">
          <summary className="cursor-pointer font-semibold text-primary-700">Jak liczymy wyniki?</summary>
          <div className="mt-3 space-y-2 leading-relaxed">
            <p>Wyświetlenie oznacza otwarcie szczegółów wydarzenia. Kolejne otwarcia tej samej osoby w ciągu 30 minut są pomijane. Odwiedzających szacujemy na podstawie kont i sesji.</p>
            <p>Karta to skrót wydarzenia na liście. Osobno mierzymy jej wyświetlenie i kliknięcie. Kliknięcie w bilety to przejście do sprzedaży zewnętrznej. Nie potwierdza zakupu.</p>
            <p>Rejestracje obejmują zapisy na portalu, potwierdzone i oczekujące. Pomijamy anulowane. Obserwacje wydarzeń i profili liczymy według dnia dodania, tylko gdy pozostają aktywne. Pomijamy obserwacje własnych wydarzeń.</p>
            <p>Ranking uwzględnia publiczne przypisania do profilu. Szczegółowe wyniki dotyczą wyłącznie wydarzeń tego konta.</p>
            <p>Gdy poprzedni wynik to zero, pokazujemy przyrost liczbowy. Kreska oznacza brak podstaw do obliczenia wskaźnika.</p>
          </div>
        </details>
      </section>
    </div>
  );
}
