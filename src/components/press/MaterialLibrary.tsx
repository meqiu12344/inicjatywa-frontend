'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { ArrowLeft, ChevronRight, FileText, Plus, Radio, RotateCcw, Search } from 'lucide-react';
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

function attachmentSummary(material: PressMaterial): string {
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
  const [personalized, setPersonalized] = useState(false);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [interested, setInterested] = useState(false);
  const [radioOnly, setRadioOnly] = useState(false);
  const [page, setPage] = useState(1);
  const value = searchParams.get('material');
  const selected = value && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : null;
  const returnTo = useRef<{ y: number; button?: HTMLButtonElement } | null>(null);
  const browser = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const [editor, setEditor] = useState<PressMaterial | 'new' | null>(null);
  const queryClient = useQueryClient();
  const params = {
    search,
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
    queryFn: async () => (await apiClient.get<PressPage<PressMaterial>>('/press/materials/', { params })).data,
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
      returnTo.current = { y: window.scrollY, button };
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
      browser.current?.querySelector('.press-form')?.scrollIntoView({ block: 'start' });
      return;
    }
    if (selected !== null) {
      if (window.matchMedia('(max-width: 700px)').matches) {
        back.current?.focus({ preventScroll: true });
        panel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
      } else if (panel.current) {
        const top = panel.current.getBoundingClientRect().top;
        if (top < 80 || top > window.innerHeight * 0.6) panel.current.scrollIntoView({ block: 'start' });
      }
    } else if (returnTo.current) {
      returnTo.current.button?.focus({ preventScroll: true });
      window.scrollTo({ top: returnTo.current.y, behavior: 'instant' });
    }
  }, [selected, editor]);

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
        {(admin || mine) && (
          <button className="press-primary" onClick={() => setEditor('new')}>
            <Plus size={18} />
            Nowy materiał
          </button>
        )}
      </div>
      {editor && (
        <MaterialEditor
          key={editor === 'new' ? 'new' : editor.id}
          admin={admin}
          material={editor === 'new' ? undefined : editor}
          onDone={id => {
            openMaterial(id);
            refresh();
          }}
          onClose={() => setEditor(null)}
        />
      )}
      <div className="press-filters">
        <label>
          <span>
            <Search size={16} />
            Szukaj materiałów
          </span>
          <input
            type="search"
            value={search}
            onChange={event => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </label>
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
      </div>
      <div className="press-filters">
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
        {admin ? (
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
        ) : (
          partner && !mine && (
            <div className="press-checks">
              <label className="press-checkbox">
                <input type="checkbox" checked={personalized} onChange={event => {
                  setPersonalized(event.target.checked);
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
            </div>
          )
        )}
      </div>
      <div className="press-date-filters">
        <label>
          Dostępny od — początek
          <input
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={event => {
              setDateFrom(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Dostępny od — koniec
          <input
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={event => {
              setDateTo(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label>
          Sortowanie
          <select
            value={ordering}
            onChange={event => {
              setOrdering(event.target.value);
              setPage(1);
            }}
          >
            <option value="-available_from">Najnowsze</option>
            <option value="available_from">Najstarsze</option>
            <option value="title">Tytuł A–Z</option>
            <option value="-title">Tytuł Z–A</option>
          </select>
        </label>
      </div>
      <div className="press-row press-results-toolbar">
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
        <span className="press-muted" role="status">
          {materials.data ? `Wyniki: ${materials.data.count}` : 'Ładowanie wyników...'}
        </span>
        {(search ||
          kind ||
          region ||
          workflow ||
          dateFrom ||
          dateTo ||
          personalized ||
          urgentOnly ||
          interested ||
          radioOnly ||
          ordering !== '-available_from') && (
          <button
            type="button"
            title="Wyczyść filtry"
            aria-label="Wyczyść filtry"
            onClick={() => {
              setSearch('');
              setKind(initialKind);
              setRegion('');
              setWorkflow('');
              setDateFrom('');
              setDateTo('');
              setPersonalized(false);
              setUrgentOnly(false);
              setInterested(false);
              setRadioOnly(false);
              setOrdering('-available_from');
              setPage(1);
            }}
          >
            <RotateCcw size={18} />
          </button>
        )}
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
              <button
                className={`press-item ${selected === material.id ? 'selected' : ''}`}
                key={material.id}
                aria-pressed={selected === material.id}
                onClick={event => openMaterial(material.id, event.currentTarget)}
              >
                <span className="press-tag">
                  {pressKinds[material.kind]}
                  {material.radio_kit?.ready && ' · Pakiet radiowy'}
                  {(admin || mine) && ` · ${pressWorkflow[material.workflow]}`}
                  {material.urgent && ' · PILNE'}
                </span>
                <span className="press-item-heading">
                  <strong>{material.title}</strong>
                  <ChevronRight size={18} aria-hidden="true" />
                </span>
                <span className="press-item-meta">
                  {material.author} · Dostępny od{' '}
                  <time dateTime={material.available_from}>
                    {new Date(material.available_from).toLocaleDateString('pl-PL')}
                  </time>
                </span>
                <span className="press-item-summary">{material.description}</span>
                <span className="press-item-files">
                  <FileText size={15} aria-hidden="true" />
                  {attachmentSummary(material)}
                </span>
              </button>
            ))}
            {materials.data?.count === 0 && <p className="press-empty">Brak materiałów spełniających kryteria.</p>}
            <Pages data={materials.data} page={page} setPage={setPage} />
          </section>
          <div className="press-detail-panel" ref={panel}>
            {selected !== null && (
              <button
                type="button"
                className={detail.isError ? 'press-back' : 'press-back press-mobile-back'}
                ref={back}
                onClick={closeMaterial}
              >
                <ArrowLeft size={18} aria-hidden="true" />
                Wróć do listy
              </button>
            )}
            {selected === null && !!materials.data?.count && (
              <div className="press-detail-empty">
                <FileText size={32} aria-hidden="true" />
                <h3>Wybierz materiał</h3>
              </div>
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
    </div>
  );
}
