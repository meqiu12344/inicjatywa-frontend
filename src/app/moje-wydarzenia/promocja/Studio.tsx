import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileText, Image as ImageIcon, Link2, QrCode, RotateCcw, Smartphone } from 'lucide-react';
import type { Event } from '@/types';
import { OrganizerGuide } from '@/components/organizer/OrganizerGuide';
import { getSiteUrl } from '@/lib/env';
import { materialContent, syncSchedule, type CopyFormat } from './content';
import { layouts, loadArtwork, paint, palettes, type Layout } from './artwork';

const card = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5';
const field = 'mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-normal text-slate-900 outline-primary-700 sm:text-sm';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-700 px-4 py-2 text-sm font-bold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50';
const segmented = 'flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 hover:bg-white/70 aria-pressed:bg-white aria-pressed:text-primary-800 aria-pressed:shadow-sm';
const reset = 'inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-primary-700 hover:underline';
const modes = { post: ImageIcon, relacja: Smartphone, qr: QrCode };

function CopyButton({ value, label, target }: { value: string; label: string; target: string }) {
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(timer);
  }, [message]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Skopiowano');
    } catch {
      const area = document.getElementById(target);
      if (area instanceof HTMLTextAreaElement || area instanceof HTMLInputElement) {
        area.focus();
        area.select();
      }
      setMessage('Skopiuj zaznaczoną treść ręcznie.');
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" data-guide={target === 'promo-copy' ? 'studio-copy' : 'studio-link'} className={button}
      disabled={!value.trim()} onClick={copy}><Copy size={16} aria-hidden />{label}</button>
    <span role="status" className="text-sm text-slate-700">{message}</span>
  </div>;
}

type Material = ReturnType<typeof materialContent>;

function Invitation({ source, graphic }: { source: Material; graphic: Material }) {
  const [format, setFormat] = useState<CopyFormat>('invitation');
  const [text, setText] = useState({ invitation: source.invitation, announcement: source.announcement });
  const [applied, setApplied] = useState(source);
  const update = (value: string) => setText(current => ({ ...current, [format]: value }));
  const invitation = syncSchedule('invitation', text.invitation, applied, graphic);
  const announcement = syncSchedule('announcement', text.announcement, applied, graphic);
  const pending = (invitation !== null && invitation !== text.invitation)
    || (announcement !== null && announcement !== text.announcement);
  const manual = [invitation === null && 'zaproszeniu', announcement === null && 'ogłoszeniu'].filter(Boolean).join(' i ');
  function applySchedule() {
    setText({ invitation: invitation ?? text.invitation, announcement: announcement ?? text.announcement });
    setApplied(graphic);
  }
  return <section className={card}>
    <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><FileText size={19} aria-hidden className="text-primary-700" />Tekst do udostępnienia</h2>
    {(pending || manual) && <div className="mb-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950 [overflow-wrap:anywhere]">
      {pending && <p className="font-bold" role="status">Dane na grafice różnią się od tekstu.</p>}
      {(['date', 'place'] as const).map(key => applied[key] !== graphic[key] && <p key={key}>
        <strong>{key === 'date' ? 'Termin' : 'Miejsce'}</strong>{' '}
        <del>{applied[key] || 'brak'}</del> → {graphic[key] || 'brak'}
      </p>)}
      {manual && <p>Sprawdź ręcznie termin i miejsce w {manual}. Zachowaliśmy Twoją wersję.</p>}
      {pending && <button type="button" className={reset} onClick={applySchedule}>
        {manual ? 'Zastosuj w ' + (invitation === null ? 'ogłoszeniu' : 'zaproszeniu') : 'Zastosuj termin i miejsce w obu tekstach'}
      </button>}
    </div>}
    <div data-guide="studio-text" role="group" aria-label="Wersja tekstu" className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
      <button type="button" className={segmented} aria-pressed={format === 'invitation'} onClick={() => setFormat('invitation')}>Zaproszenie</button>
      <button type="button" className={segmented} aria-pressed={format === 'announcement'} onClick={() => setFormat('announcement')}>Ogłoszenie parafialne</button>
    </div>
    <textarea id="promo-copy" className={field + ' min-h-44 leading-relaxed'} rows={8} aria-label="Tekst zaproszenia"
      value={text[format]} onChange={event => update(event.target.value)} />
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <CopyButton key={format} value={text[format]} target="promo-copy" label="Kopiuj tekst" />
      {text[format] !== applied[format] && <button className={reset} type="button" onClick={() => update(applied[format])}>
        <RotateCcw size={15} aria-hidden /> Przywróć tekst
      </button>}
    </div>
  </section>;
}

export function Studio({ event, owner }: { event: Event; owner: number }) {
  const url = getSiteUrl() + '/wydarzenia/' + event.id;
  const source = materialContent(event, url);
  const [layout, setLayout] = useState<Layout>('post');
  const [theme, setTheme] = useState(palettes[0]);
  const [showPoster, setShowPoster] = useState(true);
  const [text, setText] = useState(source);
  const [artwork, setArtwork] = useState<Awaited<ReturnType<typeof loadArtwork>>>();
  const [problem, setProblem] = useState('');
  const [file, setFile] = useState<Blob>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const format = layouts[layout];
  const qr = layout === 'qr';

  useEffect(() => {
    let current = true;
    void loadArtwork(event.image).then(value => { if (current) setArtwork(value); })
      .catch(() => { if (current) setProblem('Nie udało się uruchomić generatora. Odśwież stronę.'); });
    return () => { current = false; };
  }, [event.image]);

  useEffect(() => {
    const preview = canvas.current;
    if (!preview || !artwork) return;
    let current = true;
    setFile(undefined);
    setProblem('');
    try {
      paint(preview, { ...text, theme, layout, showPoster, url, artwork, fullyBooked: source.fullyBooked });
      preview.toBlob(blob => {
        if (!current) return;
        if (blob) setFile(blob);
        else setProblem('Nie udało się przygotować PNG. Wybierz inny format i spróbuj ponownie.');
      }, 'image/png');
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Nie udało się przygotować grafiki.');
    }
    return () => { current = false; };
  }, [artwork, layout, text, theme, url, showPoster, source.fullyBooked]);

  function download() {
    if (!file) return;
    const href = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.download = 'inicjatywa-' + event.id + '-' + layout + '.png';
    link.href = href;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 30000);
  }
  return <>
    <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
      <h2 className="min-w-0 text-xl font-bold leading-snug text-slate-950 [overflow-wrap:anywhere]">{event.title}</h2>
      <OrganizerGuide section="studio" owner={owner} />
    </div>
    <p className="mt-2 mb-5 text-sm leading-6 text-slate-600">Sprawdź dane przed udostępnieniem. Zmiany dotyczą tylko materiałów i znikną po opuszczeniu tej strony.</p>
    {!!source.omitted.length && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950">
      Pominęliśmy pola, które mogą zawierać linki lub dane kontaktowe ({source.omitted.join(', ')}). Sprawdź podgląd i treść przed udostępnieniem.
    </p>}
    {source.fullyBooked && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-amber-950">Na grafice i w zaproszeniu dodaliśmy informację o braku wolnych miejsc.</p>}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section className={card + ' lg:sticky lg:top-28'}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-1">
          <h2 className="text-lg font-bold">Podgląd</h2>
          <span className="text-xs font-medium tabular-nums text-slate-600">{format.width} × {format.height} px</span>
        </div>
        <div data-guide="studio-format" role="group" aria-label="Format grafiki" className="flex gap-1 rounded-xl bg-slate-100 p-1">
          {(Object.keys(modes) as Layout[]).map(key => {
            const Icon = modes[key];
            return <button type="button" key={key} aria-pressed={layout === key} className={segmented} onClick={() => setLayout(key)}>
              <Icon size={16} className="hidden min-[390px]:block" aria-hidden /> {layouts[key].label}
            </button>;
          })}
        </div>
        <div className="my-4 grid min-h-60 grid-cols-1 place-items-center rounded-xl bg-slate-100 p-3 sm:p-5">
          {!artwork && !problem && <p role="status" className="text-sm text-slate-600">Przygotowuję podgląd…</p>}
          {problem && <p role="alert" className="text-sm text-rose-800">{problem}</p>}
          <canvas ref={canvas} hidden={!artwork || !!problem} className="h-auto max-h-[54vh] max-w-full shadow-md" aria-label={format.label + ' – ' + text.title} />
        </div>
        <button data-guide="studio-download" type="button" className={button + ' w-full'} disabled={!file || !!problem} onClick={download}>
          <Download size={18} aria-hidden />Pobierz PNG
        </button>
        <p className="mt-3 text-xs leading-5 text-slate-600">Kod QR otwiera publiczną stronę wydarzenia. Przed drukiem zeskanuj go telefonem.</p>
      </section>
      <div className="min-w-0 space-y-5">
        {!qr && <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="text-lg font-bold">Wygląd grafiki</h2>
            <button type="button" className={reset} onClick={() => { setText(source); setShowPoster(true); setTheme(palettes[0]); }}>
              <RotateCcw size={15} aria-hidden /> Przywróć
            </button>
          </div>
          <div data-guide="studio-style" role="group" aria-label="Kolor grafiki" className="mt-3 flex flex-wrap gap-2">
            {palettes.map(item => <button key={item.label} aria-pressed={item === theme} type="button" onClick={() => setTheme(item)}
              className="flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 text-sm font-semibold hover:bg-slate-50 aria-pressed:border-primary-600 aria-pressed:bg-primary-50">
              <span className="grid size-5 place-items-center rounded-full text-white" style={{ backgroundColor: item.dark }}>
                {theme === item && <Check size={14} aria-hidden />}
              </span>{item.label}
            </button>)}
          </div>
          {artwork?.poster ? (
            <label className="mt-3 flex min-h-9 items-center gap-2 text-sm font-semibold">
              <input type="checkbox" className="size-4 accent-primary-700" checked={showPoster} onChange={e => setShowPoster(e.target.checked)} />
              Pokaż cały plakat
            </label>
          ) : artwork && <p className="mt-3 text-xs leading-5 text-slate-600">
            {event.image ? 'Nie udało się wczytać plakatu. Możesz pobrać wersję tekstową grafiki.' : 'Wydarzenie nie ma plakatu. Przygotowaliśmy grafikę z tytułem.'}
          </p>}
          <div className="mt-4 grid gap-3">
            {(['title', 'date', 'place', 'organizer'] as const).map(key => (
              <label className="block text-sm font-semibold" key={key}>
                {{ title: 'Tytuł na grafice', date: 'Termin', place: 'Miejsce', organizer: 'Organizator' }[key]}
                <input className={field} value={text[key]} maxLength={240} onChange={e => setText({ ...text, [key]: e.target.value })} />
              </label>
            ))}
          </div>
        </section>}
        <Invitation key={Number(source.fullyBooked)} source={source} graphic={materialContent(event, url, text)} />
        <section className={card}>
          <h2 className="mb-2 flex items-center gap-2 text-lg font-bold"><Link2 size={19} aria-hidden className="text-primary-700" /> Link do wydarzenia</h2>
          <input className={field + ' mb-3'} id="promo-link" aria-label="Publiczny adres wydarzenia" readOnly value={url} onFocus={e => e.currentTarget.select()} />
          <CopyButton value={url} label="Kopiuj link" target="promo-link" />
        </section>
      </div>
    </div>
  </>;
}
