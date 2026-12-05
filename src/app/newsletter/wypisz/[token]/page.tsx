'use client';

import { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle, XCircle, Loader2, MailX } from 'lucide-react';
import { post, getErrorMessage } from '@/lib/api/client';

/**
 * Wypisanie wymaga kliknięcia. Wcześniej następowało już przy otwarciu linku — a skanery linków
 * w poczcie (np. Outlook Safe Links, filtry antyspamowe) otwierają je za użytkownika.
 */
export default function UnsubscribeNewsletterPage() {
  const params = useParams();
  const token = params.token as string;

  const [status, setStatus] = useState<'confirm' | 'loading' | 'success' | 'error'>('confirm');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');

  const unsubscribe = async () => {
    setStatus('loading');
    try {
      const response = await post<{ message: string; email?: string }>(`/newsletter/unsubscribe/${token}/`, {});
      setStatus('success');
      setMessage(response.message);
      if (response.email) {
        setEmail(response.email);
      }
    } catch (error: any) {
      setStatus('error');
      setMessage(getErrorMessage(error, 'Nie udało się wypisać z newslettera. Spróbuj otworzyć link ponownie.'));
    }
  };

  if (status === 'confirm' || status === 'loading') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="max-w-md mx-auto px-4 text-center">
          <div className="bg-white rounded-2xl shadow-xl p-8">
            <div className="w-20 h-20 bg-indigo-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <MailX className="h-10 w-10 text-indigo-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Wypisać Cię z newslettera?</h1>
            <p className="text-gray-600 mb-6">
              Nie będziesz już dostawać cotygodniowego przeglądu wydarzeń. Zamiast tego możesz też
              zmienić, o jakich wydarzeniach chcesz dostawać wiadomości.
            </p>
            <div className="space-y-3">
              <button
                type="button"
                onClick={unsubscribe}
                disabled={status === 'loading'}
                className="w-full inline-flex items-center justify-center gap-2 bg-red-600 text-white px-6 py-3 rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {status === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />}
                Tak, wypisz mnie
              </button>
              <Link
                href={`/newsletter/zarzadzaj/${token}`}
                className="block text-indigo-700 hover:text-indigo-900 hover:underline"
              >
                Zmień preferencje zamiast wypisywać się
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="max-w-md mx-auto px-4 text-center">
          <div className="bg-white rounded-2xl shadow-xl p-8">
            <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
              <XCircle className="h-10 w-10 text-red-600" />
            </div>
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Wypisanie nie powiodło się</h1>
            <p className="text-gray-600 mb-6">{message}</p>
            <Link
              href="/newsletter"
              className="inline-block bg-indigo-600 text-white px-6 py-3 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Wróć do newslettera
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center">
      <div className="max-w-md mx-auto px-4 text-center">
        <div className="bg-white rounded-2xl shadow-xl p-8">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle className="h-10 w-10 text-green-600" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Wypisano Cię z newslettera</h1>
          <p className="text-gray-600 mb-6">
            {message}
            {email && (
              <>
                <br />
                <span className="font-medium">E-mail: {email}</span>
              </>
            )}
          </p>
          <div className="space-y-3">
            <Link
              href="/newsletter"
              className="block bg-indigo-600 text-white px-6 py-3 rounded-lg hover:bg-indigo-700 transition-colors"
            >
              Zapisz się ponownie
            </Link>
            <Link href="/" className="block text-gray-600 hover:text-gray-900">
              Wróć do strony głównej
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
