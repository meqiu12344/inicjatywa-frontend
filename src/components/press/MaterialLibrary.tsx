'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import {
  Archive, ArrowLeft, AudioLines, ChevronDown, ChevronRight, Clapperboard, FileText, Film,
  FolderOpen, Image as ImageIcon, Mic2, Paperclip, Plus, Radio, RotateCcw, Search, SearchX, SlidersHorizontal,
} from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import {
  pressError,
  pressExtendedFeaturesEnabled,
  pressKinds,
  pressWorkflow,
  PressMaterial,
  PressPage,
} from '@/lib/api/press';
import { MaterialDetail } from './MaterialDetail';
import { MaterialEditor } from './MaterialEditor';
import { Feedback, Pages } from './PressFeedback';

export function clearMaterialSelection(keepTab = false) {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('material') && !url.searchParams.has('pressTab')) return;
  url.searchParams.delete('material');
  if (!keepTab) url.searchParams.delete('pressTab');
  window.history.replaceState(null, '', url);
}

type Card = Pick<PressMaterial, 'id' | 'kind' | 'title' | 'workflow' | 'description' | 'urgent' | 'author' | 'available_from'> & {
  attachments: { original_name: string }[];
  radio_kit?: { ready: boolean };
};

function attachmentSummary(material: Card): string {
  const counts = new Map<string, number>();
  for (const attachment of material.attachments) {
    const extension = attachment.original_name.split('.').pop()?.toLowerCase() || '';
    const type = ['jpg', 'jpeg', 'png', 'webp'].includes(extension)
      ? 'zdjęcia'
      : ['mp3', 'wav'].includes(extension)
        ? 'audio'
        : extension === 'mp4'
          ? 'wideo'
          : ['pdf', 'docx', 'txt', 'zip'].includes(extension)
            ? extension.toUpperCase()
            : 'pliki';
    counts.set(type, (counts.get(type) || 0) + 1);
  }
  return counts.size ? [...counts].map(([type, count]) => `${count} × ${type}`).join(' · ') : 'Bez załączników';
}

const formatIcons: Record<string, typeof FileText> = {
  release: FileText, photo: ImageIcon, audio: AudioLines, video: Film,
  interview: Mic2, program: Radio, package: Archive, broll: Clapperboard,
};

function MaterialCard({ material, showStatus, selected, open }: {
  material: Card; showStatus: boolean; selected: boolean; open: (button: HTMLButtonElement) => void;
}) {
  const Icon = formatIcons[material.kind] ?? FileText;
  return (
    <button
      type="button" className={selected ? 'press-item selected' : 'press-item'} data-kind={material.kind} data-material-id={material.id}
      aria-pressed={selected} onClick={event => open(event.currentTarget)}
    >
      <span className="press-item-format">
        <span className="press-format-symbol"><Icon size={19} aria-hidden /></span>
        {pressKinds[material.kind]}
        <ChevronRight className="press-item-arrow" size={18} aria-hidden />
      </span>
      {(material.urgent || showStatus || material.radio_kit?.ready) && (
        <span className="press-item-flags">
          {material.urgent && <span className="press-item-urgent">Pilne</span>}
          {showStatus && <span data-state={material.workflow}>{pressWorkflow[material.workflow]}</span>}
          {material.radio_kit?.ready && <span className="press-item-radio"><Radio size={14} aria-hidden />Pakiet radiowy</span>}
        </span>
      )}
      <strong>{material.title}</strong>
      <span className="press-item-summary">{material.description}</span>
      <span className="press-item-meta">
        {material.author} · <time dateTime={material.available_from} title="Dostępny od">
          {new Date(material.available_from).toLocaleDateString('pl-PL', { timeZone: 'Europe/Warsaw', day: 'numeric', month: 'short', year: 'numeric' })}
        </time>
      </span>
      <span className="press-item-files">
        <Paperclip size={15} aria-hidden />
        {attachmentSummary(material)}
      </span>
    </button>
  );
}

export function Library({
  admin,
  userId,
  partner = false,
  mine = false,
  saved = false,
  initialKind = '',
  urgent = false,
}: {
  admin: boolean;
  userId: number;
  partner?: boolean;
  mine?: boolean;
  saved?: boolean;
  initialKind?: string;
  urgent?: boolean;
}) {
  const searchParams = useSearchParams();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState(initialKind);
  const [region, setRegion] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [ordering, setOrdering] = useState('-available_from');
  const [workflow, setWorkflow] = useState('');
  const [personalized, setPersonalized] = useState(() => partner && !saved && searchParams.get('personalized') === '1');
  function personalize(enabled: boolean) {
    setPersonalized(enabled);
    const url = new URL(window.location.href);
    if (enabled) url.searchParams.set('personalized', '1');
    else url.searchParams.delete('personalized');
    window.history.replaceState(window.history.state, '', url);
  }
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [interested, setInterested] = useState(false);
  const [radioOnly, setRadioOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const extraFilters = [kind !== initialKind, region, workflow, dateFrom, dateTo].filter(Boolean).length;
  const filtered = Boolean(search || extraFilters || personalized || urgentOnly || interested || radioOnly);
  const [page, setPage] = useState(1);
  const [phrase, setPhrase] = useState('');
  useEffect(() => {
    if (search === phrase) return;
    const timer = window.setTimeout(() => {
      setPhrase(search);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search, phrase]);
  const fromCalendar = searchParams.get('pressTab') === 'calendar';
  const value = searchParams.get('material');
  const selected = value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  const returnTo = useRef<{ y: number; id: number; top?: number } | null>(null);
  const browser = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<PressMaterial | 'new' | null>(null);
  const queryClient = useQueryClient();
  const params = {
    search: phrase,
    view: 'cards',
    kind,
    page,
    region,
    workflow,
    date_from: dateFrom,
    date_to: dateTo,
    ordering,
    mine: mine ? '1' : '',
    saved: saved ? '1' : '',
    personalized: personalized ? '1' : '',
    urgent: urgent || urgentOnly ? '1' : '',
    interested: saved && interested ? '1' : undefined,
    radio: radioOnly ? '1' : undefined,
  };
  const materials = useQuery({
    queryKey: ['press', userId, 'materials', params],
    queryFn: async ({ signal }) => (await apiClient.get<PressPage<Card>>('/press/materials/', { params, signal })).data,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const detail = useQuery({
    queryKey: ['press', userId, 'material', selected],
    queryFn: async () => (await apiClient.get<PressMaterial>(`/press/materials/${selected}/`)).data,
    enabled: selected !== null,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const status = isAxiosError(detail.error) ? detail.error.response?.status : null;
  const unavailable = status === 403 || status === 404;

  function openMaterial(id: number, button?: HTMLButtonElement) {
    if (selected === id) return;
    const url = new URL(window.location.href);
    url.searchParams.set('material', String(id));
    if (mine) url.searchParams.set('pressTab', 'mine');
    // Keep a single list entry behind the detail, even when switching cards on desktop.
    if (selected === null) {
      returnTo.current = { y: window.scrollY, id, top: button?.getBoundingClientRect().top };
      window.history.pushState({ pressFromList: true }, '', url);
    } else {
      window.history.replaceState({ pressFromList: !!window.history.state?.pressFromList }, '', url);
    }
  }

  function closeMaterial() {
    if (window.history.state?.pressFromList) window.history.back();
    else {
      clearMaterialSelection(true);
      browser.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
    if (unavailable) void materials.refetch();
  }

  useLayoutEffect(() => {
    if (editor) {
      browser.current?.querySelector('.press-form')?.scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    if (selected !== null) {
      if (window.matchMedia('(max-width: 700px)').matches) {
        back.current?.focus({ preventScroll: true });
        const align = () => panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
        align();
        // On reload the browser can restore its scroll position after the layout effect.
        const frame = window.requestAnimationFrame(() => {
          if (panel.current && panel.current.getBoundingClientRect().top < 96) align();
        });
        return () => window.cancelAnimationFrame(frame);
      } else if (panel.current) {
        const top = panel.current.getBoundingClientRect().top;
        if (top < 80 || top > window.innerHeight * 0.6) panel.current.scrollIntoView({ block: 'start' });
      }
    }
  }, [selected, editor]);

  useLayoutEffect(() => {
    // A debounced search can replace every card while the detail is open.
    const target = returnTo.current;
    if (!target || selected !== null || editor || search !== phrase || materials.isPending) return;
    returnTo.current = null;
    const card = browser.current?.querySelector<HTMLButtonElement>(`[data-material-id="${target.id}"]`);
    card?.focus({ preventScroll: true });
    const restore = () => {
      const top = card && target.top !== undefined
        ? window.scrollY + card.getBoundingClientRect().top - target.top
        : target.y;
      window.scrollTo({ top, behavior: 'instant' });
    };
    restore();
    // Account for layout shifts after the loading state is replaced with the full list.
    const previousTop = target.top;
    if (!card || previousTop === undefined) return;
    const frame = window.requestAnimationFrame(() => {
      if (card.isConnected && Math.abs(card.getBoundingClientRect().top - previousTop) > 1) restore();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [selected, editor, search, phrase, materials.isPending]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['press', userId] });
  };
  return (
    <div ref={browser} className={selected === null ? 'press-browser' : 'press-browser press-viewing'}>
      <div className="press-row press-toolbar">
        <h2>
          {mine
            ? 'Moje zgłoszenia'
            : saved
              ? 'Zapisane materiały'
              : urgent
                ? 'Media Alert'
                : initialKind === 'program'
                  ? 'Oto Nadchodzi'
                  : 'Materiały prasowe'}
        </h2>
        {(admin || mine) && !editor && (
          <button className="press-primary" onClick={() => setEditor('new')}>
            <Plus size={18} />
            Nowy materiał
          </button>
        )}
      </div>
      {editor && (
        <MaterialEditor
          key={editor === 'new' ? 'new' : `${editor.id}-${editor.edit_version}`}
          admin={admin}
          material={editor === 'new' ? undefined : editor}
          regions={materials.data?.regions} topics={materials.data?.topics}
          onReload={current => {
            setEditor(current);
            refresh();
          }}
          onDone={id => {
            openMaterial(id);
            refresh();
          }}
          onClose={() => setEditor(null)}
        />
      )}
      {!editor && <>
      <div className="press-library-controls">
        <div className="press-library-search">
          <label>
            <Search size={19} aria-hidden />
            <input
              type="search"
              aria-label="Szukaj materiałów"
              placeholder="Szukaj materiałów"
              value={search}
              onChange={event => {
                setSearch(event.target.value);
              }}
            />
          </label>
          <button type="button" aria-controls={filtersId} aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}>
            <SlidersHorizontal size={17} aria-hidden />
            Filtry{extraFilters > 0 && ` (${extraFilters})`}
            <ChevronDown size={16} aria-hidden />
          </button>
        </div>
        <div className="press-library-more" hidden={!filtersOpen} id={filtersId}>
          <label>
            Format
            <select
              value={kind}
              onChange={event => {
                setKind(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Wszystkie formaty</option>
              {Object.entries(pressKinds)
                .filter(([key]) => pressExtendedFeaturesEnabled || key !== 'program')
                .map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Region
            <select
              value={region}
              onChange={event => {
                setRegion(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Wszystkie regiony</option>
              {region && !materials.data?.regions?.includes(region) && <option value={region}>{region}</option>}
              {materials.data?.regions?.map(value => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          {admin && (
            <label>
              Status
              <select
                value={workflow}
                onChange={event => {
                  setWorkflow(event.target.value);
                  setPage(1);
                }}
              >
                <option value="">Wszystkie statusy</option>
                {Object.entries(pressWorkflow).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Dostępny od — początek
            <input type="date" value={dateFrom} max={dateTo || undefined} onChange={event => {
              setDateFrom(event.target.value);
              setPage(1);
            }} />
          </label>
          <label>
            Dostępny od — koniec
            <input type="date" value={dateTo} min={dateFrom || undefined} onChange={event => {
              setDateTo(event.target.value);
              setPage(1);
            }} />
          </label>
        </div>
        <div className="press-library-quick">
          {partner && !mine && !admin && (
            <>
              <label className="press-checkbox">
                <input type="checkbox" checked={personalized} onChange={event => {
                  personalize(event.target.checked);
                  setPage(1);
                }} />
                Moje zainteresowania
              </label>
              {!urgent && (
                <label className="press-checkbox">
                  <input type="checkbox" checked={urgentOnly} onChange={event => {
                    setUrgentOnly(event.target.checked);
                    setPage(1);
                  }} />
                  Tylko pilne
                </label>
              )}
              {saved && (
                <label className="press-checkbox">
                  <input type="checkbox" checked={interested} onChange={event => {
                    setInterested(event.target.checked);
                    setPage(1);
                  }} />
                  Zgłoszone zainteresowanie
                </label>
              )}
            </>
          )}
          {(materials.data?.radio_filter || radioOnly) && (
            <button
              type="button"
              className={radioOnly ? 'press-primary' : undefined}
              aria-pressed={radioOnly}
              onClick={() => {
                setRadioOnly(!radioOnly);
                setPage(1);
              }}
            >
              <Radio size={17} aria-hidden />
              Tylko pakiety radiowe
            </button>
          )}
        </div>
      </div>
      <div className="press-row press-results-toolbar">
        <span className="press-muted" role="status">
          {materials.data ? <>Wyniki <strong>{materials.data.count}</strong></> : 'Ładowanie wyników…'}
        </span>
        {(filtered || ordering !== '-available_from') && (
          <button
            type="button"
            title="Wyczyść filtry"
            aria-label="Wyczyść filtry"
            onClick={() => {
              setSearch('');
              setPhrase('');
              setKind(initialKind);
              setRegion('');
              setWorkflow('');
              setDateFrom('');
              setDateTo('');
              if (personalized) personalize(false);
              setUrgentOnly(false);
              setInterested(false);
              setRadioOnly(false);
              setOrdering('-available_from');
              setPage(1);
            }}
          >
            <RotateCcw size={15} aria-hidden />
            <span>Wyczyść filtry</span>
          </button>
        )}
        <select aria-label="Sortowanie" value={ordering} onChange={event => {
          setOrdering(event.target.value);
          setPage(1);
        }}>
          <option value="-available_from">Najnowsze</option>
          <option value="available_from">Najstarsze</option>
          <option value="title">Tytuł A–Z</option>
          <option value="-title">Tytuł Z–A</option>
        </select>
      </div>
      {materials.isPending && selected === null && <p role="status">Ładowanie materiałów…</p>}
      {materials.isError && selected === null ? (
        <>
          <Feedback error={pressError(materials.error)} />
          <button onClick={() => void materials.refetch()}>Spróbuj ponownie</button>
        </>
      ) : (
        <div className="press-library">
          <section aria-label="Lista materiałów">
            {materials.data?.results.map(material => (
              <MaterialCard
                key={material.id}
                material={material}
                selected={selected === material.id}
                showStatus={admin || mine}
                open={button => openMaterial(material.id, button)}
              />
            ))}
            {materials.data?.count === 0 && (
              <div className="press-no-results">
                {filtered ? <SearchX size={25} aria-hidden /> : <FolderOpen size={25} aria-hidden />}
                <h3>{filtered ? 'Brak materiałów spełniających kryteria.' :
                  saved ? 'Nie masz jeszcze zapisanych materiałów' :
                    mine ? 'Nie masz jeszcze zgłoszeń' : 'Brak materiałów'}</h3>
                <p>{filtered ? 'Spróbuj zmienić frazę lub wyczyścić filtry.' :
                  saved ? 'Otwórz materiał w bibliotece i wybierz „Zapisz materiał”.' :
                    mine || admin ? 'Kliknij „Nowy materiał”, aby zacząć.' :
                      'Tutaj pojawią się materiały udostępnione Twojej redakcji.'}</p>
              </div>
            )}
            <Pages data={materials.data} page={page} setPage={setPage} />
          </section>
          <div className="press-detail-panel" ref={panel}>
            {selected !== null && (
              <button
                type="button"
                className={detail.isError || fromCalendar ? 'press-back' : 'press-back press-mobile-back'}
                ref={back}
                onClick={closeMaterial}
              >
                <ArrowLeft size={18} aria-hidden="true" />
                {fromCalendar ? 'Wróć do kalendarza' : 'Wróć do listy'}
              </button>
            )}
            {selected !== null && detail.isPending && <p role="status">Ładowanie materiału…</p>}
            {detail.isError && (
              <>
                <Feedback
                  error={
                    unavailable
                      ? 'Materiał jest niedostępny. Mógł zostać wycofany lub nie masz już do niego dostępu.'
                      : pressError(detail.error)
                  }
                />
                {!unavailable && <button onClick={() => void detail.refetch()}>Spróbuj ponownie</button>}
              </>
            )}
            {selected !== null && detail.data && !detail.isError && (
              <MaterialDetail
                key={detail.data.id}
                material={detail.data}
                admin={admin}
                partner={partner}
                mine={mine}
                userId={userId}
                refresh={refresh}
                close={closeMaterial}
                edit={() => setEditor(detail.data!)}
              />
            )}
          </div>
        </div>
      )}
      </>}
    </div>
  );
}
