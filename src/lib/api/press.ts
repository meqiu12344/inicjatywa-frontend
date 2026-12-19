import axios from 'axios';
import { apiClient } from './client';

export const pressMediums = {
  '': 'Nie określono', radio: 'Radio', portal: 'Portal', tv: 'Telewizja', press: 'Prasa', other: 'Inne',
};

export interface PressAccess {
  id: number; full_name: string; newsroom: string; website: string; portfolio: string;
  medium?: keyof typeof pressMediums;
  last_login?: string | null;
  motivation: string; status: 'pending' | 'approved' | 'rejected' | 'suspended';
  decision_note: string; email: string; created_at: string;
  user_id: number; api_enabled: boolean;
}
export interface PressRights {
  rights_owner: string; author: string; source: string; license: string; credit: string;
  allowed_media: string[]; license_expires_at: string | null;
}
export interface PressAttachment extends PressRights { id: number; original_name: string; size: number; storage_backend?: 'local' | 'cloudinary' }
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
  was_staff: boolean | null; package_id: string | null; newsroom: string | null; file_format: string | null;
  rights_snapshot: (PressRights & { embargo_mode: string; embargo_until: string | null; package_type?: 'radio' }) | null;
}
export interface PressDecision { notification_sent: boolean }
export interface PressPage<T> { count: number; next: string | null; previous: string | null; results: T[]; regions?: string[]; radio_filter?: boolean }
export const pressKinds: Record<string, string> = { release: 'Komunikat', photo: 'Zdjęcia', audio: 'Audio', video: 'Wideo', package: 'Paczka prasowa', program: 'Materiał prasowy', interview: 'Wywiad', broll: 'B-roll' };
// Funkcje spoza obecnego zakresu Hubu: Oto Nadchodzi, Media Alert, API i RSS.
export const pressExtendedFeaturesEnabled = false;
// Opcjonalny pulpit partnera. Biblioteka, zapisane materiały i powiadomienia działają niezależnie.
export const pressPartnerToolsEnabled = false;
export const pressWorkflow: Record<string, string> = { draft: 'Szkic', review: 'Do weryfikacji', approved: 'Zaakceptowany', published: 'Opublikowany', archived: 'Archiwalny', rejected: 'Odrzucony' };
export const pressMedia: Record<string, string> = { radio: 'Radio', tv: 'Telewizja', internet: 'Internet', social: 'Social media', print: 'Druk' };
export const splitPressValues = (value: FormDataEntryValue | null) => String(value ?? '').split(',').map(item => item.trim()).filter(Boolean);
export const pressLocalDate = (value?: string | null) => value ? new Date(new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
export const pressStatuses = { pending: 'Oczekuje na weryfikację', approved: 'Dostęp aktywny', rejected: 'Wniosek odrzucony', suspended: 'Dostęp zawieszony' };

export function pressError(error: unknown): string {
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

export async function downloadPressFile(attachment: PressAttachment) {
  return downloadPressResource(`/press/attachments/${attachment.id}/download/`, attachment.original_name);
}

export async function fetchPressBlob(path: string, signal?: AbortSignal): Promise<Blob> {
  try { return (await apiClient.get<Blob>(path, { responseType: 'blob', signal, timeout: 90000 })).data; }
  catch (error) {
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
        try { error.response.data = JSON.parse(text); } catch { error.response.data = null; }
      }
    }
    throw error;
  }
}

export async function downloadPressResource(path: string, filename: string, signal?: AbortSignal) {
  const blob = await fetchPressBlob(path, signal);
  if (signal?.aborted) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
