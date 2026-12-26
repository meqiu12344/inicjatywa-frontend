export interface StatusCounts {
  total: number;
  confirmed: number;
  pending: number;
  cancelled: number;
}

export interface MessageAttempt {
  subject: string;
  message: string;
  message_id: string;
  attempt: number;
}

export interface MessageResult {
  status: 'sent' | 'partial' | 'failed' | 'skipped';
  message_id: string;
  attempt: number;
  total: number;
  success_count: number;
  fail_count: number;
  skipped_count: number;
}

const count = (value: number) => Number.isSafeInteger(value) && value >= 0;

export function registrationSummary(data?: { active_count: number; status_counts: StatusCounts }) {
  // Liczniki dotyczą całego wydarzenia. Filtry i numer strony dotyczą wyłącznie listy.
  if (!data?.status_counts) return null;
  const { total, pending, confirmed, cancelled } = data.status_counts;
  if (![total, pending, confirmed, cancelled].every(count)
    || pending + confirmed + cancelled !== total || pending + confirmed !== data.active_count) return null;
  return { ...data.status_counts, recipients: data.active_count };
}

// Odpowiedź bez potwierdzenia tożsamości próby nie uprawnia do zwiększenia jej numeru.
export function messageResult(attempt: MessageAttempt, result: MessageResult) {
  if (result?.message_id !== attempt.message_id || result.attempt !== attempt.attempt) return null;
  const { success_count: accepted, fail_count: failed, skipped_count: skipped, total } = result;
  if (![accepted, failed, skipped, total].every(count) || total !== accepted + failed + skipped || !total) return null;
  const expected = failed ? (accepted ? 'partial' : 'failed') : skipped ? 'skipped' : 'sent';
  if (result.status !== expected) return null;

  const summary = `Przekazano do wysyłki ${accepted} z ${total} wiadomości.` +
    (skipped ? ` Pominięto nieaktywne zapisy lub konta (${skipped}).` : '');
  if (failed) {
    return {
      kind: accepted ? 'partial' : 'failed',
      text: `${summary} Do ponowienia pozostało ${failed}. Ponowimy tylko nieudane próby.`,
      retry: { ...attempt, attempt: attempt.attempt + 1 },
    } as const;
  }
  if (skipped) return { kind: 'skipped', text: summary, retry: null } as const;
  return { kind: 'sent', text: summary, retry: null } as const;
}

export function validCsv(blob: Blob) {
  return blob.size > 0 && /^text\/csv(?:;|$)/i.test(blob.type);
}
