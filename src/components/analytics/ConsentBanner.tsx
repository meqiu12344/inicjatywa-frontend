'use client';

import { useEffect, useRef, useState } from 'react';
import { Cookie, SlidersHorizontal, X } from 'lucide-react';
import {
  type Consent, onConsentSettings, openConsentSettings, readConsent, saveConsent, subscribeConsent,
} from '@/lib/consent';

const necessary = { analytics: false, marketing: false };
const all = { analytics: true, marketing: true };
const action = 'btn min-h-11 px-2.5 text-center leading-5 focus-visible:ring-primary-700';
const focus = 'rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700';

function ConsentOption({
  category, title, description, checked, onChange,
}: {
  category: keyof Consent;
  title: string;
  description: string;
  checked: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const id = 'cookie-' + category;
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3 sm:py-4">
      <span>
        <span id={id} className="block font-semibold text-slate-950">{title}</span>
        <span id={id + '-help'} className="mt-1 block text-sm leading-5 text-slate-600">{description}</span>
      </span>
      <input
        type="checkbox" checked={checked} aria-labelledby={id} aria-describedby={id + '-help'}
        onChange={event => onChange(event.target.checked)}
        className="mt-1 h-6 w-6 shrink-0 cursor-pointer accent-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-700"
      />
    </label>
  );
}

export function ConsentBanner() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<Consent | null>();
  const [draft, setDraft] = useState<Consent>(necessary);
  const [dismissed, setDismissed] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const refresh = () => {
      const current = readConsent();
      setSaved(current);
      if (current) setDismissed(false);
    };
    refresh();
    const unsubscribe = subscribeConsent(refresh);
    const stopOpening = onConsentSettings(() => {
      setDraft(readConsent() ?? necessary);
      dialog.current?.showModal();
      setEditing(true);
    });
    return () => { unsubscribe(); stopOpening(); };
  }, []);

  // Nie kasuj niezapisanych zmian przy samym przełączeniu karty.
  useEffect(() => {
    if (dialog.current?.open) setDraft(readConsent() ?? necessary);
  }, [saved?.analytics, saved?.marketing]);

  function save(choice: Consent) {
    dialog.current?.close();
    saveConsent(choice);
  }

  const withdrawing = (saved?.analytics && !draft.analytics) || (saved?.marketing && !draft.marketing);
  const actions = (style: string) => (
    <>
      <button type="button" className={action + style} onClick={() => save(necessary)}>Odrzuć opcjonalne</button>
      <button type="button" className={action + style} onClick={() => save(all)}>Akceptuj wszystkie</button>
    </>
  );

  return (
    <>
      <dialog
        ref={dialog} aria-labelledby="cookie-settings-title" aria-describedby="cookie-settings-help"
        onClose={() => setEditing(false)}
        className="fixed inset-0 m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 text-slate-900 shadow-xl backdrop:bg-slate-950/50 sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="cookie-settings-title" className="text-xl">Ustawienia cookies</h2>
          <button
            type="button" aria-label="Zamknij bez zmian" onClick={() => dialog.current?.close()}
            className={focus + ' -mr-2 flex h-11 w-11 shrink-0 items-center justify-center hover:bg-slate-100'}
          >
            <X size={21} aria-hidden />
          </button>
        </div>
        <p id="cookie-settings-help" className="mb-4 text-sm leading-5 text-slate-600">
          Niezbędne dane umożliwiają logowanie. Pozostałe opcje zmienisz w stopce strony.
        </p>
        <div className="divide-y divide-slate-200 border-y border-slate-200">
          <ConsentOption
            category="analytics" title="Analityka" checked={draft.analytics}
            description="Statystyki portalu i Google Analytics pokazują, które treści i funkcje są przydatne."
            onChange={analytics => setDraft(current => ({ ...current, analytics }))}
          />
          <ConsentOption
            category="marketing" title="Marketing" checked={draft.marketing}
            description="Google Ads i Meta pomagają nam mierzyć skuteczność reklam."
            onChange={marketing => setDraft(current => ({ ...current, marketing }))}
          />
        </div>
        <p role="status" className="my-4 text-sm leading-5 text-slate-600">
          {saved?.analytics || saved?.marketing
            ? withdrawing
              ? 'Po wycofaniu zgody strona może się odświeżyć. Najpierw zapisz zmiany w otwartych formularzach.'
              : 'Przy wycofaniu zgody strona może się odświeżyć, aby zatrzymać wcześniej uruchomione narzędzia.'
            : 'Przeglądarka zapamięta wybór na 180 dni.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={action + ' col-span-2 bg-primary-700 text-white hover:bg-primary-800'} onClick={() => save(draft)}>
            Zapisz wybór
          </button>
          {actions(' bg-slate-100 text-slate-800 hover:bg-slate-200')}
        </div>
      </dialog>

      {saved === null && !dismissed && (
        <section
          aria-labelledby="cookie-banner-title" aria-hidden={editing}
          className="sticky bottom-2 z-[1000] mx-2 my-2 max-h-[74dvh] max-w-xl overflow-y-auto rounded-2xl border border-sky-200 bg-white px-4 py-3 text-slate-900 shadow-[0_6px_40px_rgba(15,23,42,0.2)] aria-hidden:opacity-0 sm:bottom-5 sm:m-5 sm:px-5 sm:py-4 print:hidden"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="cookie-banner-title" className="flex items-center gap-2 text-lg">
              <Cookie size={22} className="text-primary-700" aria-hidden /> Pliki cookies
            </h2>
            <button
              type="button" aria-label="Zamknij bez wyboru" onClick={() => setDismissed(true)}
              className={focus + ' -mr-2 -my-1 flex h-11 w-11 shrink-0 items-center justify-center hover:bg-slate-100'}
            >
              <X size={20} aria-hidden />
            </button>
          </div>
          <p className="mt-1 text-sm leading-5 text-slate-700">
            Za Twoją zgodą analizujemy ruch na stronie i mierzymy skuteczność reklam.
            Bez zgody nadal możesz przeglądać wydarzenia i kupować bilety.{' '}
            <a href="/polityka-prywatnosci#cookies" className="inline-block font-medium text-primary-800 underline underline-offset-2">
              Polityka prywatności
            </a>
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]">
            {actions(' bg-primary-700 text-white hover:bg-primary-800')}
            <button
              type="button" aria-haspopup="dialog" onClick={openConsentSettings}
              className={action + ' col-span-2 bg-sky-50 text-primary-900 hover:bg-sky-100 sm:col-span-1'}
            >
              <SlidersHorizontal size={16} aria-hidden /> Dostosuj
            </button>
          </div>
        </section>
      )}
    </>
  );
}
