'use client';

import { FormEvent, useState } from 'react';
import { ChevronDown, Paperclip, Upload } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { pressError, PressAttachment } from '@/lib/api/press';
import { preparePressTimes } from '@/lib/pressTime';
import { Feedback } from './PressFeedback';
import { RightsFields } from './WorkspacePanels';

const accept = '.pdf,.jpg,.jpeg,.png,.webp,.mp3,.wav,.mp4,.zip,.docx,.txt';

export function AttachmentReplacement({ attachment, materialId, disabled, refresh }: {
  attachment: PressAttachment; materialId: number; disabled: boolean; refresh: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function replace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get('file');
    if (!(file instanceof File) || !file.size || file.size > 25 * 1024 * 1024) {
      setError('Wybierz niepusty plik o rozmiarze do 25 MB.');
      return;
    }
    if (!window.confirm(`Zastąpić „${attachment.original_name}” plikiem „${file.name}”? Dotychczasowy plik zostanie usunięty.`)) return;
    setBusy(true);
    setError('');
    try {
      await apiClient.post(`/press/materials/${materialId}/attachments/${attachment.id}/replace/`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      refresh();
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="press-editor-details">
      <summary>Wymień plik<ChevronDown size={16} aria-hidden /></summary>
      <form className="press-form" onSubmit={replace}>
        <label className="press-file-choice">
          Nowy plik do 25 MB
          <input name="file" type="file" required accept={accept} disabled={disabled || busy} onChange={() => setError('')} />
        </label>
        <small>Zachowamy prawa poprzedniego pliku i odnotujemy wymianę w historii materiału.</small>
        <button type="submit" disabled={disabled || busy}>
          <Upload size={18} aria-hidden />{busy ? 'Wymienianie…' : 'Zastąp plik'}
        </button>
        <Feedback error={error} message="" />
      </form>
    </details>
  );
}

function fileRights(form: FormData) {
  if (form.get('rights_mode') === 'inherit') return {};
  const fields = ['author', 'credit', 'license', 'source', 'rights_owner'];
  const values = fields.map(field => [field, String(form.get(field) ?? '').trim()]);
  const allowedMedia = form.getAll('allowed_media');
  const expires = form.get('license_expires_at');
  if (!values.some(([, value]) => value) && !allowedMedia.length && !expires) return null;
  return {
    ...Object.fromEntries(values),
    allowed_media: allowedMedia,
    license_expires_at: expires || null,
  };
}

export function AttachmentUpload({
  materialId,
  disabled,
  refresh,
}: {
  materialId: number;
  disabled: boolean;
  refresh: () => void;
}) {
  const [custom, setCustom] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get('file');
    if (!(file instanceof File)) return;
    if (!file.size || file.size > 25 * 1024 * 1024) {
      setError('Wybierz niepusty plik o rozmiarze do 25 MB.');
      return;
    }
    const timeError = preparePressTimes(values);
    if (timeError) {
      setError(timeError);
      return;
    }
    const rights = fileRights(values);
    if (!rights) {
      setError('Wpisz co najmniej jeden warunek pliku lub wybierz prawa materiału.');
      return;
    }

    const data = new FormData();
    data.set('file', file);
    data.set('rights', JSON.stringify(rights));
    setError('');
    setMessage('');
    setUploading(true);
    try {
      await apiClient.post(`/press/materials/${materialId}/attachments/`, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      form.reset();
      setCustom(false);
      setMessage(`Dodano plik „${file.name}” wraz z prawami.`);
      refresh();
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setUploading(false);
    }
  }

  return (
    <form
      className="press-upload"
      onSubmit={upload}
      onChange={() => {
        setError('');
        setMessage('');
      }}
    >
      <fieldset className="press-form" disabled={disabled || uploading}>
        <legend><Paperclip size={17} aria-hidden />Dodaj załącznik</legend>
        <label className="press-file-choice">
          Plik do 25 MB
          <input name="file" type="file" required accept={accept} />
          <small>PDF, DOCX, TXT, ZIP, JPG, PNG, WebP, MP3, WAV lub MP4</small>
        </label>
        <label>
          Prawa do pliku
          <select name="rights_mode" required defaultValue="" onChange={event => setCustom(event.target.value === 'custom')}>
            <option value="" disabled>Wybierz warunki przed dodaniem pliku</option>
            <option value="inherit">Zastosuj prawa materiału</option>
            <option value="custom">Określ odrębne prawa pliku</option>
          </select>
        </label>
        {custom && (
          <>
            <p className="press-muted">
              Wypełnij pola, które różnią się od warunków materiału. Puste pola przejmą jego wartości.
              Pobieranie zakończy się wraz z wygaśnięciem pierwszej z obu licencji.
            </p>
            <RightsFields />
            <div className="press-fields">
              <label>
                Autor pliku
                <input name="author" maxLength={200} />
              </label>
              <label>
                Wymagany podpis pliku
                <input name="credit" maxLength={300} />
              </label>
            </div>
            <label>
              Licencja pliku i warunki wykorzystania
              <textarea name="license" rows={3} maxLength={3000} />
            </label>
          </>
        )}
        <button type="submit" className="press-primary">
          <Upload size={18} />
          {uploading ? 'Dodawanie…' : 'Dodaj plik'}
        </button>
      </fieldset>
      <Feedback error={error} message={message} />
    </form>
  );
}
