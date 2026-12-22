import { useId } from 'react';

const maxLength = 120;

// null or undefined means unchecked. A checked field cannot be submitted empty.
export function documentError(value?: string | null) {
  if (value == null) return null;
  if (!value.trim()) return 'Podaj rodzaj dokumentu, który obsługa sprawdzi przy wejściu.';
  if (value.trim().length > maxLength || /[<>\r\n]/.test(value)) {
    return 'Podaj nazwę dokumentu w jednym wierszu, bez znaków < i >, do 120 znaków.';
  }
  return null;
}

export function documentLocked(type: {
  document_locked?: boolean; quantity_sold: number; quantity_reserved: number;
}) {
  return !!type.document_locked || type.quantity_sold > 0 || type.quantity_reserved > 0;
}

export function TicketDocumentField({ value, onChange, locked = false }: {
  value?: string | null;
  onChange: (value: string | null) => void;
  locked?: boolean;
}) {
  const id = useId();
  const required = value != null;
  const error = value ? documentError(value) : null;
  return (
    <fieldset disabled={locked} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-900">
        <input type="checkbox" className="h-4 w-4 shrink-0 accent-indigo-700" checked={required}
          onChange={event => onChange(event.target.checked ? '' : null)} />
        Wymaga okazania dokumentu
      </label>
      {required && (
        <div className="mt-3">
          <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-800">Rodzaj dokumentu</label>
          <input id={id} className="input w-full disabled:bg-slate-100" required maxLength={maxLength}
            autoComplete="off" placeholder="np. legitymacja studencka" value={value}
            aria-describedby={id + '-hint'} aria-invalid={!!error}
            onChange={event => onChange(event.target.value)} />
          <p id={id + '-hint'} className="mt-1 text-sm text-slate-600">
            Kupujący i obsługa wejścia zobaczą tę nazwę. Wpisz tylko rodzaj dokumentu, bez numeru i danych osobowych.
          </p>
          {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
        </div>
      )}
      {locked && <p className="mt-2 text-sm text-slate-700">
        Po pierwszym zamówieniu wymóg jest zablokowany. Aby go zmienić, utwórz nowy typ biletu.
      </p>}
    </fieldset>
  );
}

export function TicketDocumentNotice({ name, dark = false }: { name?: string; dark?: boolean }) {
  if (!name?.trim()) return null;
  return (
    <p className={`mt-2 rounded-lg px-3 py-2 text-sm [overflow-wrap:anywhere] ${dark
      ? 'bg-amber-400/10 text-amber-200' : 'bg-amber-50 text-amber-950'}`}>
      Wymagany dokument przy wejściu · <strong>{name}</strong>
    </p>
  );
}
