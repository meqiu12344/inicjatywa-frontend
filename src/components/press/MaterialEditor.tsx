'use client';

import { FormEvent, useDeferredValue, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { CalendarDays, CalendarRange, Check, ChevronDown, ChevronLeft, ChevronRight, ContactRound,
  FileText, MapPin, Radio, Save, ScrollText, Search, X } from 'lucide-react';
import { useAuthStore } from '@/stores/authStore';
import { apiClient } from '@/lib/api/client';
import {
  pressError,
  pressExtendedFeaturesEnabled,
  pressKinds,
  splitPressValues,
  PressMaterial,
  PressPage,
} from '@/lib/api/press';
import { preparePressTimes, pressLocalDate } from '@/lib/pressTime';
import { AudienceFields, useRecipients } from './PressAudience';
import { useMaterialGuard } from './useMaterialGuard';
import { Feedback } from './PressFeedback';
import { PressLabels } from './PressLabels';
import { RightsFields } from './WorkspacePanels';
import { RADIO_WORDS_PER_MINUTE, radioReading } from '@/lib/pressRadio';
import { RESULT_FORMS, pluralPl } from '@/lib/utils/polish';

type EventChoice = {
  id: number; title: string; start_date: string; organizer: string; status: string;
  event_date?: string; event_city?: string;
};

type SelectedEvent = Pick<EventChoice, 'id' | 'title'>;

export function EventSelector({ material, filter }: {
  material?: PressMaterial;
  filter?: { value: SelectedEvent | null; onChange: (value: SelectedEvent | null) => void };
}) {
  const userId = useAuthStore(state => state.user?.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [page, setPage] = useState(1);
  const [linked, setLinked] = useState<SelectedEvent | null>(
    material?.event ? { id: material.event, title: material.event_title || 'Wybrane wydarzenie' } : null,
  );
  const selected = filter ? filter.value : linked;
  const setSelected = filter ? filter.onChange : setLinked;
  const clearLabel = filter ? 'Wszystkie wydarzenia' : 'Usuń powiązanie';
  const events = useQuery({
    queryKey: ['press', userId, 'event-choices', deferredSearch, page],
    queryFn: async () =>
      (await apiClient.get<PressPage<EventChoice>>('/press/events/', { params: { search: deferredSearch, page } }))
        .data,
    enabled: open,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  function close() {
    dialog.current?.close();
    setOpen(false);
  }
  return (
    <div className="press-event-selector">
      <span id="press-event-label">{filter ? 'Wydarzenie' : 'Powiązane wydarzenie'}</span>
      {!filter && <input type="hidden" name="event" value={selected?.id ?? ''} />}
      {selected && <strong className="press-event-title">{selected.title}</strong>}
      <div className="press-actions">
        <button
          type="button"
          onClick={() => {
            dialog.current?.showModal();
            setOpen(true);
          }}
        >
          <CalendarDays size={18} aria-hidden />
          {selected ? 'Zmień wydarzenie' : 'Wybierz wydarzenie'}
        </button>
        {selected && (
          <button type="button" title={clearLabel} aria-label={clearLabel} onClick={() => setSelected(null)}>
            <X size={18} />
          </button>
        )}
      </div>
      <dialog
        ref={dialog}
        className="press-event-dialog"
        aria-labelledby="press-event-dialog-title"
        onClose={() => setOpen(false)}
        onCancel={() => setOpen(false)}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
        }}
      >
        <div className="press-row">
          <h2 id="press-event-dialog-title"><CalendarDays size={21} aria-hidden />Wybierz wydarzenie</h2>
          <button type="button" onClick={close} title="Zamknij wybór wydarzenia" aria-label="Zamknij wybór wydarzenia">
            <X size={20} />
          </button>
        </div>
        <label className="press-event-search">
          Szukaj wydarzenia
          <Search size={18} aria-hidden />
          <input
            type="search"
            placeholder="Wpisz tytuł wydarzenia"
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <div className="press-event-results" aria-busy={events.isFetching}>
          {events.isPending && <p role="status">Ładowanie wydarzeń...</p>}
          {events.isError && (
            <>
              <Feedback error={pressError(events.error)} />
              <button type="button" onClick={() => void events.refetch()}>
                Spróbuj ponownie
              </button>
            </>
          )}
          {!events.isError && events.data?.count === 0 && <p>Brak wydarzeń spełniających kryteria.</p>}
          {!events.isError &&
            events.data?.results.map(event => (
              <button
                type="button"
                className="press-item press-event-option"
                key={event.id}
                aria-pressed={selected?.id === event.id}
                onClick={() => {
                  setSelected(event);
                  close();
                }}
              >
                <span className="press-event-info">
                  <strong>{event.title}</strong>
                  <span>
                    {new Date(event.event_date || event.start_date).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw' })}
                    {event.event_city && ' · ' + event.event_city} · #{event.id}
                  </span>
                  <span>{event.organizer} · {event.status}</span>
                </span>
                {selected?.id === event.id ? <Check size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
              </button>
            ))}
        </div>
        {events.data && (events.data.next || events.data.previous) && (
          <nav className="press-pagination" aria-label="Strony wydarzeń">
            <button
              type="button"
              title="Poprzednia strona"
              aria-label="Poprzednia strona"
              disabled={!events.data.previous || events.isFetching}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              Strona {page} · {events.data.count} {pluralPl(events.data.count, RESULT_FORMS)}
            </span>
            <button
              type="button"
              title="Następna strona"
              aria-label="Następna strona"
              disabled={!events.data.next || events.isFetching}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={18} />
            </button>
          </nav>
        )}
      </dialog>
    </div>
  );
}

function RadioScript({ name, initialText }: { name: 'radio_short' | 'radio_long'; initialText?: string }) {
  const id = useId();
  const [text, setText] = useState(initialText ?? '');
  const { words, seconds } = radioReading(text);
  const short = name === 'radio_short';
  const target = short ? 30 : 60;
  const excess = words - (target * RADIO_WORDS_PER_MINUTE) / 60;
  return (
    <div>
      <div className="press-row">
        <label htmlFor={id}>{short ? 'Krótka informacja' : 'Dłuższa informacja'} · {target} s</label>
        <output id={`${id}-time`} htmlFor={id} className="press-tag">
          {words} {pluralPl(words, ['słowo', 'słowa', 'słów'])} · {seconds ? `ok. ${seconds} s` : '0 s'}
          {excess > 0 && ` · o ${excess} ${pluralPl(excess, ['słowo', 'słowa', 'słów'])} za dużo na ${target} s`}
        </output>
      </div>
      <textarea
        id={id}
        aria-describedby={`${id}-time`}
        name={name}
        rows={short ? 4 : 6}
        maxLength={short ? 3000 : 8000}
        value={text}
        onChange={event => setText(event.target.value)}
      />
    </div>
  );
}

const editFields: Partial<Record<keyof PressMaterial, string>> = {
  title: 'Tytuł', description: 'Treść', kind: 'Format', event: 'Wydarzenie', region: 'Region', city: 'Miasto',
  topic: 'Temat', tags: 'Tagi', contact_email: 'E-mail', contact_name: 'Osoba kontaktowa', contact_phone: 'Telefon',
  author: 'Autor', credit: 'Podpis', license: 'Licencja', rights_owner: 'Właściciel praw', source: 'Źródło',
  license_expires_at: 'Ważność licencji', allowed_media: 'Dozwolone media', audience: 'Dostęp',
  selected_partners: 'Wybrani partnerzy', urgent: 'Pilność', available_from: 'Dostępny od',
  embargo_until: 'Embargo do', embargo_mode: 'Tryb embarga', radio_short: 'Krótka informacja',
  radio_long: 'Dłuższa informacja', guest: 'Gość', workflow: 'Status', youtube_url: 'Film', transcript: 'Transkrypcja',
};

function changedFields(original: PressMaterial, current: PressMaterial) {
  return (Object.keys(editFields) as (keyof PressMaterial)[])
    .filter(key => JSON.stringify(original[key]) !== JSON.stringify(current[key]))
    .map(key => editFields[key]);
}

export function MaterialEditor({
  material, regions, topics,
  admin,
  onDone,
  onClose,
  onReload,
}: {
  material?: PressMaterial;
  regions?: string[];
  topics?: string[];
  admin: boolean;
  onDone: (id: number) => void;
  onClose: () => void;
  onReload: (material: PressMaterial) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState<PressMaterial | null>(null);
  const editorForm = useMaterialGuard();
  const userId = useAuthStore(state => state.user?.id);
  const [audience, setAudience] = useState(material?.audience ?? 'partners');
  const [ids, setIds] = useState<number[]>(material?.selected_partners ?? []);
  const recipients = useRecipients(userId, audience, ids, admin);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || conflict || recipients.blocked) return;
    const form = new FormData(event.currentTarget);
    const timeError = preparePressTimes(form, material);
    if (timeError) {
      setError(timeError);
      return;
    }
    const values = Object.fromEntries(form.entries());
    const payload = {
      ...values,
      ...(material?.edit_version ? { edit_version: material.edit_version } : {}),
      event: values.event ? Number(values.event) : null,
      allowed_media: form.getAll('allowed_media'),
      tags: splitPressValues(form.get('tags')),
      ...(admin ? {
        selected_partners: audience === 'selected' ? ids : [],
        urgent: values.urgent === 'on',
      } : {}),
      license_expires_at: values.license_expires_at || null,
      embargo_until: values.embargo_until || null,
      available_from: values.available_from || new Date().toISOString(),
    };
    setBusy(true);
    setError('');
    try {
      const response = material
        ? await apiClient.patch<PressMaterial>(`/press/materials/${material.id}/`, payload)
        : await apiClient.post<PressMaterial>('/press/materials/', payload);
      onDone(response.data.id);
      onClose();
    } catch (failure) {
      if (material && isAxiosError(failure) && failure.response?.status === 409) {
        const { code, current } = failure.response.data ?? {};
        if (code === 'edit_conflict' && current?.id === material.id && current.edit_version) {
          setConflict(current);
        }
      }
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={editorForm} className="press-form press-section press-material-form" onSubmit={submit}>
      <div className="press-row">
        <div>
          <h2>{material ? 'Edycja materiału' : 'Nowy materiał'}</h2>
          <p className="press-form-hint">Pola z gwiazdką są wymagane. Pliki dodasz po zapisaniu materiału.</p>
        </div>
        <button type="button" data-close-material disabled={busy} onClick={onClose} title="Zamknij edycję" aria-label="Zamknij edycję">
          <X size={20} />
        </button>
      </div>
      <section className="press-form-group">
        <h3><FileText size={18} aria-hidden />Informacje o materiale</h3>
        <label>
          <span>Tytuł <em aria-hidden>*</em></span>
          <input name="title" required maxLength={250} defaultValue={material?.title} />
        </label>
        <label>
          <span>Treść / opis <em aria-hidden>*</em></span>
          <textarea name="description" rows={6} required maxLength={20000} defaultValue={material?.description} />
        </label>
        <div className="press-fields">
          <label>
            Format
            <select name="kind" defaultValue={material?.kind ?? 'release'}>
              {material?.kind === 'program' && !pressExtendedFeaturesEnabled && (
                <option value="program" hidden>
                  Materiał prasowy
                </option>
              )}
              {Object.entries(pressKinds)
                .filter(([key]) => pressExtendedFeaturesEnabled || key !== 'program')
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <EventSelector material={material} />
        </div>
      </section>
      <section className="press-form-group">
        <h3><MapPin size={18} aria-hidden />Miejsce i tematyka</h3>
        <p className="press-form-hint">Kilka regionów lub tematów oddziel przecinkami. Wystarczy zgodność z jednym wpisem w każdej wybranej kategorii.</p>
        <div className="press-fields">
          <PressLabels name="region" label="Region" initial={material?.region} choices={regions} maxLength={100} />
          <label>
            Miasto
            <input name="city" maxLength={100} defaultValue={material?.city} />
          </label>
          <PressLabels name="topic" label="Temat" initial={material?.topic} choices={topics} maxLength={100} />
          <label>
            Tagi
            <input name="tags" placeholder="Oddziel tagi przecinkami" defaultValue={material?.tags?.join(', ')} />
          </label>
        </div>
      </section>
      <section className="press-form-group">
        <h3><ContactRound size={18} aria-hidden />Kontakt dla redakcji</h3>
        <div className="press-fields press-inline-fields">
          <label>
            <span>E-mail kontaktowy dla mediów <em aria-hidden>*</em></span>
            <input name="contact_email" type="email" required defaultValue={material?.contact_email} />
          </label>
          <label>
            Osoba kontaktowa
            <input name="contact_name" maxLength={200} defaultValue={material?.contact_name} />
          </label>
          <label>
            Telefon dla mediów
            <input name="contact_phone" type="tel" maxLength={40} defaultValue={material?.contact_phone} />
          </label>
        </div>
      </section>
      <section className="press-form-group">
        <h3><ScrollText size={18} aria-hidden />Autor i prawa do materiału</h3>
        <div className="press-fields">
          <label>
            <span>Autor <em aria-hidden>*</em></span>
            <input name="author" required maxLength={200} defaultValue={material?.author} />
          </label>
          <label>
            <span>Podpis przy publikacji <em aria-hidden>*</em></span>
            <input
              name="credit"
              required
              maxLength={300}
              placeholder="Np. fot. Jan Kowalski / Fundacja"
              defaultValue={material?.credit}
            />
          </label>
        </div>
        <label>
          <span>Licencja i warunki wykorzystania <em aria-hidden>*</em></span>
          <textarea
            name="license"
            rows={3}
            required
            maxLength={3000}
            placeholder="Np. Do nieodpłatnej publikacji redakcyjnej w związku z wydarzeniem, z podaniem autora i źródła. Bez wykorzystania reklamowego."
            defaultValue={material?.license}
          />
        </label>
        <RightsFields rights={material} />
      </section>
      <section className="press-form-group">
        <h3><CalendarRange size={18} aria-hidden />Dostęp i terminy</h3>
        {admin && (
          <>
            <input type="hidden" name="selected_partners" value={audience === 'selected' ? [...ids].sort((a, b) => a - b).join(',') : ''} />
            <AudienceFields recipients={recipients} setAudience={setAudience} setIds={setIds} />
          </>
        )}
        <div className="press-fields press-inline-fields">
          <label>
            Dostępny od
            <input name="available_from" type="datetime-local" step="1" defaultValue={pressLocalDate(material?.available_from)} />
            <small>Czas w Warszawie. Puste pole oznacza dostęp od teraz.</small>
          </label>
          <label>
            Embargo do
            <input name="embargo_until" type="datetime-local" step="1" defaultValue={pressLocalDate(material?.embargo_until)} />
            <small>Czas w Warszawie.</small>
          </label>
          <label>
            Tryb embarga
            <select name="embargo_mode" defaultValue={material?.embargo_mode ?? 'block'}>
              <option value="block">Zablokuj pobieranie</option>
              <option value="notice">Udostępnij z informacją o zakazie publikacji</option>
            </select>
          </label>
        </div>
        {admin && (
          <div className="press-editor-priority">
            <label className="press-checkbox">
              <input name="urgent" type="checkbox" defaultChecked={material?.urgent} />
              Pilny materiał
            </label>
            <p className="press-form-hint">
              Redakcje mogą wybrać powiadomienia tylko o pilnych materiałach. Nadal obowiązują terminy i ustawienia odbiorców.
            </p>
          </div>
        )}
      </section>
      <details className="press-editor-details" open={!!(material?.radio_short || material?.radio_long || material?.guest)}>
        <summary><Radio size={19} aria-hidden />Dla radia (opcjonalne)<ChevronDown size={18} aria-hidden /></summary>
        <p className="press-muted">
          Aby przygotować pakiet radiowy, zaznacz „Radio” w polu „Dozwolone media” i wpisz co najmniej jeden tekst
          na antenę. Po zapisaniu materiału dodaj nagranie MP3 lub WAV. Możesz dołączyć też zdjęcie.
          {!admin && ' Dodaj pliki przed przekazaniem materiału do weryfikacji.'}
        </p>
        <p className="press-muted">
          Pakiet pomija pliki bez praw do emisji radiowej lub z wygasłą licencją.
          Czas odczytu szacujemy przy tempie {RADIO_WORDS_PER_MINUTE} słów na minutę.
        </p>
        <RadioScript name="radio_short" initialText={material?.radio_short} />
        <RadioScript name="radio_long" initialText={material?.radio_long} />
        <label>
          Gość lub rozmówca
          <input name="guest" maxLength={200} defaultValue={material?.guest} />
        </label>
      </details>
      {pressExtendedFeaturesEnabled && (
        <details className="press-editor-details">
          <summary>Program / wywiad / transkrypcja (opcjonalne)<ChevronDown size={18} aria-hidden /></summary>
          <label>
            Adres filmu YouTube (opcjonalne)
            <input name="youtube_url" type="url" defaultValue={material?.youtube_url} />
          </label>
          <label>
            Transkrypcja (opcjonalne)
            <textarea name="transcript" rows={8} maxLength={100000} defaultValue={material?.transcript} />
          </label>
        </details>
      )}
      <Feedback error={error} />
      {conflict && material && (
        <section className="press-form-group" aria-label="Konflikt edycji">
          <strong>Twoje poprawki pozostały w formularzu. Zapis został wstrzymany.</strong>
          <p>Zmiany w zapisanej wersji obejmują następujące pola — {changedFields(material, conflict).join(', ') || 'data zapisu'}.</p>
          <div className="press-actions">
            <a href={admin ? `/admin/prasa?material=${material.id}` : `/dla-mediow?pressTab=mine&material=${material.id}`}
              target="_blank" rel="noopener noreferrer">Porównaj w nowej karcie</a>
            <button type="button" onClick={() => {
              if (window.confirm('Odrzucić niezapisane poprawki i wczytać nowszą wersję materiału?')) onReload(conflict);
            }}>Wczytaj nowszą wersję</button>
          </div>
        </section>
      )}
      {recipients.blocked && <p className="press-muted">Aby zapisać materiał, sprawdź odbiorców w sekcji „Dostęp”.</p>}
      <button className="press-primary" disabled={busy || !!conflict || recipients.blocked}>
        <Save size={18} />
        {busy ? 'Zapisywanie…' : 'Zapisz materiał'}
      </button>
    </form>
  );
}
