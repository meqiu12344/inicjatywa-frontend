import { useState } from 'react';

interface PosterRecoveryProps {
  status: 'draft' | 'pending' | 'public';
  file: File;
  onRetry: (file: File) => void;
  onSkip: () => void;
}

export function PosterRecovery({ status, file, onRetry, onSkip }: PosterRecoveryProps) {
  const [selected, setSelected] = useState(file);
  const tooLarge = selected.size > 5 * 1024 * 1024;
  return (
    <div className="container mx-auto max-w-xl px-4 py-12">
      <section className="card space-y-5 p-6">
        <div role="alert">
          <h1 className="text-xl font-bold text-slate-900">Wydarzenie zapisane. Nie udało się przesłać plakatu.</h1>
          <p className="mt-2 text-slate-700">
            {status === 'draft' ? 'Wydarzenie jest szkicem. Płatność czeka na dokończenie.'
              : status === 'public' ? 'Wydarzenie jest już publiczne.'
              : 'Wydarzenie czeka na sprawdzenie przez zespół IK.'}
            {' '}Możesz ponownie przesłać sam plakat lub dodać go później w edycji wydarzenia.
          </p>
        </div>
        <div>
          <p aria-live="polite" className="break-all text-sm font-medium">Wybrany plik: {selected.name}</p>
          <input
            id="replacement-poster" type="file" accept="image/jpeg,image/png,image/webp"
            className="peer sr-only" aria-describedby="poster-formats"
            onChange={event => {
              const replacement = event.target.files?.[0];
              if (replacement) setSelected(replacement);
            }}
          />
          <label
            htmlFor="replacement-poster"
            className="mt-1 inline-flex min-h-11 cursor-pointer items-center rounded font-semibold text-sky-800 underline underline-offset-4 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-700"
          >
            Zmień plik
          </label>
          <span id="poster-formats" className="ml-2 text-sm text-slate-600">JPG, PNG lub WebP do 5 MB</span>
          {tooLarge && <p role="alert" className="text-sm text-red-700">Plik jest za duży. Wybierz mniejszy obraz.</p>}
        </div>
        <div className="flex flex-col gap-3">
          <button type="button" className="btn-primary bg-sky-700" disabled={tooLarge} onClick={() => onRetry(selected)}>
            Prześlij ponownie tylko plakat
          </button>
          <button type="button" className="btn-secondary" onClick={onSkip}>
            {status === 'draft' ? 'Przejdź do płatności bez plakatu' : 'Kontynuuj bez plakatu'}
          </button>
        </div>
      </section>
    </div>
  );
}
