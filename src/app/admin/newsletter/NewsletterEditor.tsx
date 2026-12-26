'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { ArrowLeft, Send, Save, FileText, Eye } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { get, getErrorMessage, patch, post } from '@/lib/api/client';
import toast from 'react-hot-toast';
import { DeliveryPanel, useNewsletterSend } from './Delivery';

const CKEditorWrapper = dynamic(() => import('@/components/CKEditorWrapper'), { ssr: false });

interface NewsletterFormData {
  title: string;
  content: string;
}

interface Draft extends NewsletterFormData {
  id: number;
  version: string;
}

const draftsPath = '/newsletter/admin/drafts/';

function checkDraft(draft: Draft, expectedId?: number) {
  if (!Number.isSafeInteger(draft?.id) || draft.id < 1 || (expectedId !== undefined && draft.id !== expectedId)
    || !draft.version || typeof draft.title !== 'string' || typeof draft.content !== 'string') {
    throw new Error('Nie rozpoznano szkicu.');
  }
  return draft;
}

export default function NewsletterEditor({ draftId }: { draftId?: number }) {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();

  if (authLoading) return null;
  if (!isAuthenticated || !user?.is_staff) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-gray-900 mb-4">Brak dostępu</h1>
          <p className="text-gray-600 mb-4">Ta strona jest dostępna tylko dla administratorów.</p>
          <Link href="/" className="text-primary-600 hover:underline">
            Wróć do strony głównej
          </Link>
        </div>
      </div>
    );
  }
  return draftId === undefined
    ? <NewsletterForm key={user.id} />
    : <SavedDraft key={`${user.id}-${draftId}`} draftId={draftId} userId={user.id} />;
}

function SavedDraft({ draftId, userId }: { draftId: number; userId: number }) {
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['admin-newsletter-draft', userId, draftId],
    queryFn: async () => checkDraft(await get<Draft>(`${draftsPath}${draftId}/`), draftId),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (isPending) return <p role="status" className="p-6">Wczytuję szkic…</p>;
  if (isError) return (
    <div role="alert" className="mx-auto max-w-xl space-y-4 p-6">
      <p>Nie można otworzyć tego szkicu. Sprawdź listę szkiców i historię wysyłek.</p>
      <button type="button" className="mr-4 text-sky-800 underline" onClick={() => refetch()} disabled={isFetching}>
        Spróbuj ponownie
      </button>
      <Link href="/admin/newsletter" className="text-sky-800 underline">Powrót do listy</Link>
    </div>
  );
  return <NewsletterForm initialDraft={data} />;
}

function NewsletterForm({ initialDraft }: { initialDraft?: Draft }) {
  const queryClient = useQueryClient();
  const send = useNewsletterSend();
  const [saved, setSaved] = useState(initialDraft);
  const [formData, setFormData] = useState<NewsletterFormData>({
    title: initialDraft?.title ?? '',
    content: initialDraft?.content ?? '',
  });
  const changed = saved && (formData.title !== saved.title || formData.content !== saved.content);
  const [showPreview, setShowPreview] = useState(false);

  const saveDraftMutation = useMutation({
    mutationFn: async (data: NewsletterFormData) => {
      const draft = saved
        ? await patch<Draft>(`${draftsPath}${saved.id}/`, { ...data, version: saved.version })
        : await post<Draft>(draftsPath, data);
      return checkDraft(draft, saved?.id);
    },
    retry: false,
    gcTime: 0,
    onSuccess: (draft, submitted) => {
      setSaved(draft);
      setFormData(current => current === submitted ? { title: draft.title, content: draft.content } : current);
      toast.success('Zapisano szkic');
      void queryClient.invalidateQueries({ queryKey: ['admin-newsletter-drafts'] });
    },
  });

  const handleSaveDraft = () => {
    if (!formData.title.trim() || !formData.content.trim()) {
      toast.error('Wypełnij tytuł i treść');
      return;
    }
    saveDraftMutation.mutate(formData);
  };

  const handleSend = () => {
    if (!formData.title.trim() || !formData.content.trim()) {
      toast.error('Wypełnij tytuł i treść');
      return;
    }
    if (changed || saveDraftMutation.isPending) return;
    if (confirm(send.uncertain
      ? 'Ponowić tę samą próbę z zachowaniem identyfikatora wysyłki?'
      : `Przekazać „${formData.title}”${saved ? ` (szkic nr ${saved.id})` : ''} aktywnym i potwierdzonym subskrybentom?`)) {
      send.submit(saved ? { draft_id: saved.id, version: saved.version } : formData);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <Link
            href="/admin/newsletter"
            className="flex items-center gap-2 text-gray-600 hover:text-gray-900 mb-4"
          >
            <ArrowLeft className="w-5 h-5" />
            Powrót do listy
          </Link>
          <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
            <FileText className="w-8 h-8 text-primary-600" />
            {send.pending || send.result || send.uncertain ? 'Wysyłka newslettera' : saved ? `Edycja szkicu nr ${saved.id}` : 'Nowy newsletter'}
          </h1>
        </div>

        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
          {send.pending || send.result || send.uncertain ? (
            <section className="space-y-4 p-6">
              <h2 className="break-words text-xl font-semibold">{formData.title}</h2>
              {send.pending && <p role="status">Przekazywanie newslettera do wysyłki…</p>}
              {send.result && <DeliveryPanel delivery={send.result} />}
              {send.uncertain && <p role="alert">{send.message}</p>}
              {send.uncertain && !send.invalidResponse && (
                <button type="button" className="btn-primary" onClick={handleSend}>
                  Ponów tę samą próbę
                </button>
              )}
              {!send.pending && (
                <details>
                  <summary className="cursor-pointer">Pokaż treść wydania w HTML</summary>
                  <textarea readOnly aria-label="Treść wydania w HTML" className="mt-2 w-full rounded border p-2" rows={6} value={formData.content} />
                </details>
              )}
              <Link href="/admin/newsletter#newsletter-history" className="block font-medium text-sky-800 underline">
                Historia wysyłek
              </Link>
            </section>
          ) : (
            <>
              {/* Tabs */}
              <div className="border-b border-gray-200">
                <nav className="flex">
                  <button
                    onClick={() => setShowPreview(false)}
                    className={`px-6 py-4 text-sm font-medium ${
                      !showPreview
                        ? 'border-b-2 border-primary-600 text-primary-600'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    Edycja
                  </button>
                  <button
                    onClick={() => setShowPreview(true)}
                    className={`px-6 py-4 text-sm font-medium flex items-center gap-2 ${
                      showPreview
                        ? 'border-b-2 border-primary-600 text-primary-600'
                        : 'text-gray-500 hover:text-gray-700'
                    }`}
                  >
                    <Eye className="w-4 h-4" />
                    Podgląd
                  </button>
                </nav>
              </div>

              <div className="p-6">
                {!showPreview ? (
                  <div className="space-y-6">
                    {/* Tytuł */}
                    <div>
                      <label htmlFor="title" className="block text-sm font-medium text-gray-700 mb-2">
                        Tytuł newslettera
                      </label>
                      <input
                        type="text"
                        id="title"
                        value={formData.title}
                        maxLength={200}
                        onChange={(e) => {
                          const title = e.target.value;
                          setFormData(current => ({ ...current, title }));
                        }}
                        placeholder="Wpisz tytuł..."
                        className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
                      />
                    </div>

                    {/* Treść */}
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">
                        Treść newslettera
                      </label>
                      <div className="ck-editor-large">
                        <CKEditorWrapper
                          value={formData.content}
                          onChange={content => setFormData(current => ({ ...current, content }))}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="prose max-w-none">
                    <h2 className="text-2xl font-bold text-gray-900 mb-4">
                      {formData.title || 'Brak tytułu'}
                    </h2>
                    <iframe
                      title="Podgląd treści newslettera"
                      sandbox=""
                      className="min-h-72 w-full rounded border"
                      srcDoc={`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
                        <style>body{font:16px/1.6 system-ui;color:#334155;overflow-wrap:anywhere}</style>
                        ${formData.content || '<p>Brak treści</p>'}`}
                    />
                  </div>
                )}
              </div>

              {changed && <p role="status" className="px-6 pb-4 text-slate-700">Przed wysyłką zapisz zmiany w szkicu.</p>}
              {saveDraftMutation.isError && (
                <p role="alert" className="px-6 pb-4 text-red-800">
                  {getErrorMessage(saveDraftMutation.error, 'Nie udało się potwierdzić zapisu. Sprawdź listę szkiców.')}
                </p>
              )}
              {send.message && <p role="alert" className="px-6 pb-4 text-red-800">{send.message}</p>}
              <div className="bg-gray-50 px-6 py-4 flex flex-wrap gap-3 items-center justify-between border-t border-gray-200">
                <button
                  onClick={handleSaveDraft}
                  disabled={saveDraftMutation.isPending}
                  className="inline-flex items-center gap-2 px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saveDraftMutation.isPending ? 'Zapisywanie...' : 'Zapisz szkic'}
                </button>
                {saved && !saveDraftMutation.isPending && (
                  <Link href="/admin/newsletter" className="p-2 font-medium text-slate-700 underline">
                    Anuluj edycję
                  </Link>
                )}
                <button
                  onClick={handleSend}
                  disabled={saveDraftMutation.isPending || changed}
                  className="inline-flex items-center gap-2 px-6 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  Wyślij newsletter
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
