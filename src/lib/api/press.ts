import axios from 'axios';
import { apiClient } from './client';

export const pressMediums = {
  '': 'Nie określono', radio: 'Radio', portal: 'Portal', tv: 'Telewizja', press: 'Prasa', other: 'Inne',
};

export const pressAccessFields = {
  full_name: 'Imię i nazwisko',
  newsroom: 'Redakcja / medium',
  medium: 'Rodzaj medium',
  website: 'Strona redakcji',
  portfolio: 'Link do publikacji / profil autora',
  motivation: 'Cel korzystania z materiałów',
};
export type PressAccessField = keyof typeof pressAccessFields;
export interface PressCorrection {
  note: string; fields: PressAccessField[]; requested_at: string;
  response: string; changed_fields: PressAccessField[]; responded_at: string | null;
}

export interface PressAccess {
  revision?: number; corrections?: PressCorrection[]; resubmitted?: boolean;
  id: number; full_name: string; newsroom: string; website: string; portfolio: string;
  medium?: keyof typeof pressMediums;
  last_login?: string | null;
  motivation: string; status: 'pending' | 'needs_info' | 'approved' | 'rejected' | 'suspended';
  decision_note: string; email: string; created_at: string;
  user_id: number; api_enabled: boolean;
}
export interface PressRights {
  rights_owner: string; author: string; source: string; license: string; credit: string;
  allowed_media: string[]; license_expires_at: string | null;
}
export interface PressAttachment extends PressRights {
  id: number; original_name: string; size: number; storage_backend?: 'local' | 'cloudinary';
  audio_duration_ms?: number | null;
}
export interface PressMaterial extends PressRights {
  edit_version?: string;
  requires_archive?: boolean;
  radio_kit?: { ready: boolean; audio_ids: number[]; photo_ids: number[]; missing: string[]; size: number };
  id: number; title: string; description: string; kind: string; event: number | null;
  event_title: string | null; event_info?: string; author: string; license: string; credit: string;
  contact_email: string; published: boolean; available_from: string; attachments: PressAttachment[];
  workflow: string; audience: string; selected_partners?: number[]; embargo_until: string | null; embargo_mode: string;
  region: string; city: string; topic: string; tags: string[]; urgent: boolean;
  radio_short: string; radio_long: string; guest: string; youtube_url: string; transcript: string;
  contact_name: string; contact_phone: string;
}
export interface PressDownload {
  id: number; email: string; material: string; filename: string; action: 'download' | 'preview'; created_at: string;
  received_at?: string | null; was_staff: boolean | null; package_id: string | null; newsroom: string | null; file_format: string | null;
  rights_snapshot: (PressRights & { embargo_mode: string; embargo_until: string | null; package_type?: 'radio' }) | null;
}
export interface PressDecision { notification_sent: boolean }
export interface PressPage<T> { page?: number; count: number; next: string | null; previous: string | null; results: T[]; regions?: string[]; topics?: string[]; radio_filter?: boolean }
export const pressKinds: Record<string, string> = { release: 'Komunikat', photo: 'Zdjęcia', audio: 'Audio', video: 'Wideo', package: 'Paczka prasowa', program: 'Materiał prasowy', interview: 'Wywiad', broll: 'B-roll' };
// Funkcje spoza obecnego zakresu Hubu: Oto Nadchodzi, Media Alert, API i RSS.
export const pressExtendedFeaturesEnabled = false;
// Opcjonalny pulpit partnera. Biblioteka, zapisane materiały i powiadomienia działają niezależnie.
export const pressPartnerToolsEnabled = false;
export const pressWorkflow: Record<string, string> = { draft: 'Szkic', review: 'Do weryfikacji', approved: 'Zaakceptowany', published: 'Opublikowany', archived: 'Archiwalny', rejected: 'Odrzucony' };
export const pressMedia: Record<string, string> = { radio: 'Radio', tv: 'Telewizja', internet: 'Internet', social: 'Social media', print: 'Druk' };
export const splitPressValues = (value: FormDataEntryValue | null) => String(value ?? '').split(',').map(item => item.trim()).filter(Boolean);
export const pressLocalDate = (value?: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
export const pressStatuses = { pending: 'Oczekuje na weryfikację', needs_info: 'Do uzupełnienia', approved: 'Dostęp aktywny', rejected: 'Wniosek odrzucony', suspended: 'Dostęp zawieszony' };

export function pressError(error: unknown): string {
  if (error instanceof PressTransferError) return error.message;
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (data && !(data instanceof Blob)) {
      if (typeof data.detail === 'string') return data.detail;
      if (Array.isArray(data)) return data.join(' ');
      if (typeof data === 'object') return Object.entries(data).map(([key, value]) => `${key}: ${String(value)}`).join(' ');
    }
    if (error.response?.status === 403) return 'Brak dostępu. Sprawdź aktualny status wniosku.';
    if (error.response?.status === 404) return 'Materiał lub plik jest niedostępny.';
  }
  return 'Nie udało się wykonać operacji. Spróbuj ponownie.';
}

export type PressProgress = (loaded: number, total?: number) => void;

export async function downloadPressFile(attachment: PressAttachment, signal?: AbortSignal, progress?: PressProgress) {
  return downloadPressResource(`/press/attachments/${attachment.id}/download/`, attachment.original_name, signal, progress);
}

async function pressResponse(path: string, signal?: AbortSignal, progress?: PressProgress) {
  const request = new AbortController();
  const cancel = () => request.abort();
  if (signal?.aborted) cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  let timer: ReturnType<typeof setTimeout>;
  let loaded = 0;
  let stalled = false;
  const watch = () => setTimeout(() => {
    stalled = true;
    cancel();
  }, 90000);
  timer = watch();
  try {
    return await apiClient.get<Blob>(path, {
      responseType: 'blob', signal: request.signal, timeout: 0,
      onDownloadProgress: event => {
        if (event.loaded <= loaded || request.signal.aborted) return;
        loaded = event.loaded;
        clearTimeout(timer);
        timer = watch();
        progress?.(loaded, event.total);
      },
    });
  } catch (error) {
    if (stalled) throw new PressTransferError('Przez 90 sekund nie otrzymano nowych danych. Spróbuj pobrać plik ponownie.');
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
        try { error.response.data = JSON.parse(text); } catch { error.response.data = null; }
      }
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

class PressTransferError extends Error {}

export async function fetchPressBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  return (await pressResponse(path, signal)).data;
}

export async function downloadPressResource(path: string, filename: string, signal?: AbortSignal, progress?: PressProgress) {
  const { data: blob, headers } = await pressResponse(path, signal, progress);
  if (signal?.aborted) return;
  const transfer = headers['x-press-transfer'];
  const expected = headers['x-press-bytes'];
  if (expected !== undefined && Number(expected) !== blob.size) {
    throw new PressTransferError('Odebrano tylko część pliku. Spróbuj pobrać go ponownie.');
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  // A reporting outage must never prompt a second download of an already received file.
  if (typeof transfer === 'string' && /^[a-f0-9-]{36}$/i.test(transfer)) {
    await apiClient.post(`/press/transfers/${transfer}/receipt/`, { bytes: blob.size }, { timeout: 6000 })
      .catch(() => undefined);
  }
}
