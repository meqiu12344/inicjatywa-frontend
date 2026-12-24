'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar, CheckCircle2, Clock, Edit, Eye, Home, Loader2, Mail,
  Plus, Share2, Star, TrendingUp,
} from 'lucide-react';
import { LightPage, account, light } from '@/components/account/LightPage';

type Props = { variant: 'moderated' | 'standard' };

function ConfirmationContent({ variant }: Props) {
  const params = useSearchParams();
  const eventId = params.get('event');
  const eventSlug = params.get('slug');
  const moderated = variant === 'moderated';
  const pending = moderated || params.get('pending') === 'true';
  const hasEventAction = !!eventSlug || (moderated && !!eventId);

  return (
    <LightPage
      title={moderated ? 'Wydarzenie zostało dodane!' : pending ? 'Wydarzenie dodane!' : 'Gratulacje!'}
      description={pending ? 'Przekazaliśmy zgłoszenie do sprawdzenia.' : 'Twoje wydarzenie jest już widoczne na portalu.'}
      art="success"
      width="form"
    >
      <div className={light.stack}>
        <section className={`${light.panel} ${light.stack}`}>
          <div className="flex items-start gap-3">
            <span className={`rounded-xl p-3 ${pending ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-700'}`}>
              {pending ? <Clock size={23} aria-hidden="true" /> : <CheckCircle2 size={23} aria-hidden="true" />}
            </span>
            <div>
              <h2 className="text-lg font-semibold">{pending ? 'Oczekuje na weryfikację' : 'Opublikowane'}</h2>
              <p className={light.muted}>
                {moderated
                  ? 'Moderatorzy sprawdzą wydarzenie w ciągu 24 godzin.'
                  : pending ? 'Nasz zespół sprawdzi informacje o wydarzeniu.' : 'Możesz już udostępnić link uczestnikom.'}
              </p>
            </div>
          </div>
          {pending && (
            <p className={light.info}>
              <Mail size={18} className="mt-0.5" aria-hidden="true" />
              {moderated ? 'O zmianie statusu powiadomimy Cię e-mailem.' : 'Powiadomimy Cię o akceptacji wydarzenia.'}
            </p>
          )}
          <div className={light.actions}>
            {eventSlug ? (
              <Link href={`/wydarzenia/${eventSlug}`} className={account.primary}>
                <Eye size={18} aria-hidden="true" />
                {moderated ? 'Zobacz podgląd' : 'Zobacz wydarzenie'}
              </Link>
            ) : moderated && eventId ? (
              <Link href={`/moje-wydarzenia/${eventId}/edytuj`} className={account.primary}>
                <Edit size={18} aria-hidden="true" />
                Edytuj wydarzenie
              </Link>
            ) : null}
            <Link href="/moje-wydarzenia" className={hasEventAction ? account.secondary : account.primary}>
              <Calendar size={18} aria-hidden="true" />
              Moje wydarzenia
            </Link>
          </div>
          <div className="flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:justify-between">
            <Link href="/wydarzenia/dodaj" className={light.link}>
              <Plus size={17} aria-hidden="true" />Dodaj kolejne wydarzenie
            </Link>
            <Link href="/" className={light.link}>
              <Home size={17} aria-hidden="true" />Wróć na stronę główną
            </Link>
          </div>
        </section>

        <section className={light.panel}>
          <h2 className="text-lg font-semibold">{pending ? 'Co możesz zrobić po akceptacji?' : 'Co dalej?'}</h2>
          <ul className="mt-4 grid gap-3 text-sm text-slate-700">
            <li className="flex items-start gap-3">
              <Star size={18} className="text-sky-700" aria-hidden="true" />
              Jeśli chcesz wyróżnić wydarzenie w portalu, w „Moich wydarzeniach” wybierz „Płatna promocja”.
            </li>
            {!moderated && (
              <li className="flex items-start gap-3">
                <TrendingUp size={18} className="text-sky-700" aria-hidden="true" />
                Sprawdzaj statystyki i zainteresowanie uczestników.
              </li>
            )}
            <li className="flex items-start gap-3">
              <Share2 size={18} className="text-sky-700" aria-hidden="true" />
              Udostępnij link do wydarzenia w mediach społecznościowych.
            </li>
          </ul>
        </section>
      </div>
    </LightPage>
  );
}

export function EventConfirmation(props: Props) {
  return (
    <Suspense fallback={<div className={light.loading} role="status"><Loader2 className="animate-spin" />Ładowanie…</div>}>
      <ConfirmationContent {...props} />
    </Suspense>
  );
}
