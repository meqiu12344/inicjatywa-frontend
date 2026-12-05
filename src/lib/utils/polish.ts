/**
 * Polska odmiana rzeczownika po liczebniku: 1 wydarzenie, 2–4 wydarzenia (oprócz 12–14), 0 i 5+ wydarzeń.
 * `forms` = [jeden, kilka, wiele], np. ['wydarzenie', 'wydarzenia', 'wydarzeń'].
 */
export function pluralPl(count: number, forms: readonly [one: string, few: string, many: string]): string {
  const n = Math.abs(Math.trunc(count));
  if (n === 1) return forms[0];
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && !(lastTwo >= 12 && lastTwo <= 14)) return forms[1];
  return forms[2];
}

export const EVENT_FORMS = ['wydarzenie', 'wydarzenia', 'wydarzeń'] as const;
// „Znaleziono 1 organizatora / 2 organizatorów” — rodzaj męskoosobowy ma dopełniacz od 2 wzwyż.
export const ORGANIZER_FORMS = ['organizatora', 'organizatorów', 'organizatorów'] as const;
export const TICKET_FORMS = ['bilet', 'bilety', 'biletów'] as const;
export const RESULT_FORMS = ['wynik', 'wyniki', 'wyników'] as const;

/** Kwota w złotych po polsku: „40,00 zł”. Przyjmuje liczbę albo tekst z API („40.00”). */
export function formatPln(amount: number | string | null | undefined): string {
  const value = typeof amount === 'string' ? Number(amount) : amount ?? 0;
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' }).format(Number.isFinite(value) ? value : 0);
}
