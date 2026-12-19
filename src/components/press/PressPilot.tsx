'use client';

import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock3, Download, RefreshCw, SlidersHorizontal, UsersRound } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { downloadPressResource, pressError } from '@/lib/api/press';
import { Feedback } from './PressFeedback';
import s from './PressPilot.module.css';

const emptyFilters = { date_from: '', date_to: '', source: '', medium: '' };
const media = { radio: 'Radio', portal: 'Portal', tv: 'Telewizja', press: 'Prasa', other: 'Inne', unknown: 'Nie określono' };
const stages = [
  ['applied', 'Złożony wniosek', null, 'Wszystkie wnioski'],
  ['approved', 'Przyznany dostęp', 'approval', 'wnioskujących'],
  ['received', 'Odbiór pliku', 'receipt', 'kont z dostępem'],
  ['declared', 'Deklaracja', 'declaration', 'odbierających'],
] as const;
const intervals = {
  application: 'Rejestracja → wniosek',
  decision: 'Wniosek → decyzja',
  receipt: 'Dostęp → odbiór',
  declaration: 'Odbiór → deklaracja',
  waiting: 'W kolejce do oceny',
  correction: 'W trakcie uzupełniania',
};
type Progress = Record<typeof stages[number][0], number>;
type PilotReport = {
  generated_at: string;
  counts: Progress & Record<'entered' | 'registered' | 'registration_applicants' | 'declaring' |
    'received_materials' | 'declared_materials' | 'pending' | 'needs_info' | 'rejected' | 'suspended' | 'legacy', number>;
  rates: Record<'application' | 'approval' | 'receipt' | 'declaration' | 'materials', number | null>;
  times: Record<keyof typeof intervals, { n: number; median_seconds: number | null; max_seconds: number | null }>;
  media: (Progress & { medium: keyof typeof media })[];
};

const stamp = new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', dateStyle: 'short', timeStyle: 'short' });
const number = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 1 });
function percent(value: number | null) {
  return value == null ? '—' : number.format(value) + '%';
}
function duration(seconds: number | null) {
  if (seconds == null) return '—';
  if (seconds < 1) return '< 1 s';
  if (seconds < 60) return Math.floor(seconds) + ' s';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + ' min';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' godz.' + (minutes % 60 ? ' ' + minutes % 60 + ' min' : '');
  return Math.floor(hours / 24) + (hours < 48 ? ' dzień' : ' dni') + (hours % 24 ? ' ' + hours % 24 + ' godz.' : '');
}

function PilotResults({ report, medium }: { report: PilotReport; medium: string }) {
  const { counts: c, rates, times } = report;
  return (
    <>
      <div className={s.stamp}>
        <span>Wybrane konta <b>{c.entered}</b></span>
        <span>Stan na {stamp.format(new Date(report.generated_at))} · Warszawa</span>
      </div>
      {!c.entered && <p role="status" className={s.empty}>Brak kont w tej grupie. Zmień zakres dat lub wyczyść filtry.</p>}
      <div className={s.grid}>
        <section className={s.box}>
          <h3><UsersRound size={19} /> Od rejestracji do wniosku</h3>
          <div className={s.registration}>
            <div data-stage="registered"><strong>{c.registered}</strong>Rejestracje w strefie</div>
            <ArrowRight size={20} aria-hidden />
            <div><strong>{c.registration_applicants}</strong>Złożone wnioski</div>
            <b>{rates.application != null && percent(rates.application)}</b>
          </div>
          <p>{medium ? 'Rodzaj medium poznajemy dopiero z wniosku. Przy tym filtrze pomijamy odsetek złożonych wniosków.'
            : 'Pomiar obejmuje konta założone przez formularz dla mediów od uruchomienia pilotażu.'}</p>
          <div className={s.rule} />
          <h3>Od wniosku do deklaracji</h3>
          <p>Uwzględniamy także wnioski z wcześniej założonych kont.</p>
          <ol className={s.flow}>
            {stages.map(([key, title, rate, base]) => (
              <li key={key} data-stage={key}>
                <span>{title}</span><strong>{c[key]}</strong>
                <span className={s.bar} aria-hidden><i style={{ width: (c.applied ? c[key] / c.applied * 100 : 0) + '%' }} /></span>
                <small>{rate ? (rates[rate] == null ? '—' : percent(rates[rate]) + ' ' + base) : base}</small>
              </li>
            ))}
          </ol>
          <p>Liczymy pierwsze potwierdzone pobranie oraz deklarację publikacji lub emisji po pobraniu tego samego materiału przez to samo konto.</p>
        </section>
        <section className={s.box}>
          <h3><Clock3 size={19} /> Kolejka wniosków</h3>
          <div className={s.queue}>
            <div>Do oceny<strong>{c.pending}</strong><small>Najdłużej {duration(times.waiting.max_seconds)}</small></div>
            <div>Do uzupełnienia<strong>{c.needs_info}</strong><small>Najdłużej {duration(times.correction.max_seconds)}</small></div>
          </div>
          <p>Odrzucone <b>{c.rejected}</b> · Zawieszone <b>{c.suspended}</b></p>
          <div className={s.rule} />
          <h3>Czas między etapami</h3>
          <table>
            <thead><tr><th>Etap</th><th>Mediana</th><th>Pomiarów</th></tr></thead>
            <tbody>
              {(Object.keys(intervals) as (keyof typeof intervals)[]).map(key => (
                <tr key={key}><th scope="row">{intervals[key]}</th>
                  <td>{duration(times[key].median_seconds)}</td><td>{times[key].n}</td></tr>
              ))}
            </tbody>
          </table>
          <p>Decyzja to pierwsze zatwierdzenie lub odrzucenie. Czas w kolejce liczymy od złożenia wniosku, a uzupełniania od ostatniej prośby.</p>
          {c.legacy > 0 && <p>Wnioski sprzed pomiaru czasu decyzji <b>{c.legacy}</b>. Nieznane czasy pomijamy w medianie.</p>}
        </section>
      </div>
      <section className={s.box}>
        <h3>Wykorzystanie materiałów</h3>
        <div className={s.usage}>
          <strong>{percent(rates.materials)}</strong>
          <p><b>{c.declared_materials} z {c.received_materials}</b> odebranych materiałów ma deklarację po pobraniu. Każdy materiał liczymy raz.</p>
          <p>Konta z deklaracją, także bez potwierdzenia pobrania <b>{c.declaring}</b></p>
        </div>
        {report.media.length > 0 && <>
          <div className={s.rule} />
          <h3>Konta według rodzaju medium</h3>
          <div className={s.byMedium}>
            {report.media.map(row => (
              <div key={row.medium}>
                <h4>{media[row.medium]}</h4>
                <dl>{stages.map(([key, title]) => <div key={key}><dt>{title}</dt><dd>{row[key]}</dd></div>)}</dl>
              </div>
            ))}
          </div>
        </>}
        <details className={s.help}>
          <summary>Jak czytać wyniki?</summary>
          <p>Jedno konto liczy się raz na etap. Pomijamy pracowników IK. Stan wniosku i rodzaj medium są bieżące. Dostęp obejmuje także konta później zawieszone.</p>
          <p>Paski pokazują udział wśród wszystkich wnioskujących. Procent obok każdego paska odnosi się do poprzedniego kroku. Kreska oznacza brak podstawy do obliczeń.</p>
          <p>Podgląd i przerwane pobranie nie są odbiorem. Liczymy aktualne deklaracje. Czas do deklaracji mierzymy od pierwszego odbioru materiału, którego dotyczyła pierwsza pasująca deklaracja.</p>
        </details>
      </section>
    </>
  );
}

export function PressPilot({ userId }: { userId: number }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const download = useRef<AbortController | null>(null);
  const params = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const path = '/press/admin/pilot/' + (params.size ? '?' + params : '');
  const invalid = !!(filters.date_from && filters.date_to && filters.date_from > filters.date_to);
  const report = useQuery({
    queryKey: ['press', userId, 'pilot', path],
    queryFn: async ({ signal }) => (await apiClient.get<PilotReport>(path, { signal })).data,
    retry: false, gcTime: 0, staleTime: 0, enabled: !invalid,
  });
  useEffect(() => () => download.current?.abort(), [userId]);
  function update(next: typeof emptyFilters) {
    download.current?.abort();
    setBusy(false);
    setError('');
    setFilters(next);
  }
  async function exportCsv() {
    const controller = new AbortController();
    download.current = controller;
    setBusy(true);
    setError('');
    try {
      await downloadPressResource(path + (params.size ? '&' : '?') + 'export=csv', 'pilot-ik-media-hub.csv', controller.signal);
    } catch (failure) {
      if (!controller.signal.aborted) setError(pressError(failure));
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <section className={s.pilot} data-press-pilot="" aria-label="Pilotaż redakcji">
      <header className={s.header}>
        <div>
          <h2>Pilotaż redakcji</h2>
          <p>Sprawdź, ile kont przechodzi do kolejnego etapu i jak długo to trwa.</p>
        </div>
        <div className={s.actions}>
          <button type="button" disabled={invalid || report.isFetching} onClick={() => void report.refetch()}>
            <RefreshCw size={16} /> Odśwież
          </button>
          <button type="button" className={s.export} disabled={invalid || !report.isSuccess || busy || report.isFetching} onClick={exportCsv}>
            <Download size={16} />{busy ? 'Pobieranie…' : 'Pobierz CSV'}
          </button>
        </div>
      </header>
      <section className={s.filters}>
        <div className={s.filterTitle}>
          <h3><SlidersHorizontal size={17} /> Wybór grupy</h3>
          <button type="button" disabled={!params.size} onClick={() => update(emptyFilters)}>Wyczyść filtry</button>
        </div>
        <div className={s.controls}>
          <label>Wejście od<input type="date" min="1000-01-01" max="9998-12-31" value={filters.date_from}
            onChange={e => update({ ...filters, date_from: e.target.value })} /></label>
          <label>Wejście do<input type="date" min="1000-01-01" max="9998-12-31" value={filters.date_to}
            onChange={e => update({ ...filters, date_to: e.target.value })} /></label>
          <label>Źródło<select value={filters.source} onChange={e => update({ ...filters, source: e.target.value })}>
            <option value="">Wszystkie źródła</option>
            <option value="registration">Rejestracja w strefie</option>
            <option value="application">Wniosek bez pomiaru rejestracji</option>
          </select></label>
          <label>Rodzaj medium<select value={filters.medium} onChange={e => update({ ...filters, medium: e.target.value })}>
            <option value="">Wszystkie media</option>
            {Object.entries(media).map(([key, title]) => <option value={key} key={key}>{title}</option>)}
          </select></label>
        </div>
        <p>Daty dotyczą rejestracji w strefie lub pierwszego wniosku, jeśli brakuje daty rejestracji. Kolejne kroki liczymy do dziś.</p>
      </section>
      <Feedback error={invalid ? 'Data początkowa nie może być późniejsza niż końcowa.' : report.isError ? pressError(report.error) : error} />
      {!invalid && report.isPending && <p role="status">Pobieranie statystyk…</p>}
      {!invalid && report.isSuccess && <PilotResults report={report.data} medium={filters.medium} />}
    </section>
  );
}
