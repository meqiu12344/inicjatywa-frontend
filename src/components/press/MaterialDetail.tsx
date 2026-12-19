'use client';

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Archive, Bell, Copy, Download, FileAudio, FileText, Trash2, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import {
  downloadPressFile,
  downloadPressResource,
  pressError,
  pressExtendedFeaturesEnabled,
  pressKinds,
  pressMedia,
  pressPartnerToolsEnabled,
  PressAttachment,
  PressMaterial,
} from '@/lib/api/press';
import { AttachmentUpload } from './AttachmentUpload';
import MediaPreview from './MediaPreview';
import { Feedback } from './PressFeedback';
import { UsageReport } from './UsageReport';
import { AttachmentRights, BookmarkPanel, WorkflowPanel } from './WorkspacePanels';
import styles from './MaterialDetail.module.css';

function RadioText({ label, text }: { label: string; text: string }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage('Skopiowano tekst.');
    } catch {
      setMessage('Zaznacz tekst i skopiuj go ręcznie.');
    }
  }
  return (
    <div>
      <div className="press-row">
        <h4>{label}</h4>
        <button type="button" onClick={copy} aria-label={`Kopiuj tekst (${label})`}>
          <Copy size={16} aria-hidden />
          Kopiuj tekst
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <p className="press-body">{text}</p>
    </div>
  );
}

function isMp3(attachment: PressAttachment) {
  return /\.mp3$/i.test(attachment.original_name);
}

function effectiveExpiry(attachment: PressAttachment, material: PressMaterial) {
  const file = attachment.license_expires_at;
  const parent = material.license_expires_at;
  return file && (!parent || new Date(file) < new Date(parent)) ? file : parent;
}

interface AttachmentItemProps {
  attachment: PressAttachment;
  material: PressMaterial;
  admin: boolean;
  mine: boolean;
  editable: boolean;
  busy: boolean;
  blocked: boolean;
  download: () => void;
  remove: () => void;
  refresh: () => void;
}

function AttachmentItem({
  attachment,
  material,
  admin,
  mine,
  editable,
  busy,
  blocked,
  download,
  remove,
  refresh,
}: AttachmentItemProps) {
  const expiry = effectiveExpiry(attachment, material);
  const expired = !admin && !!expiry && new Date(expiry) <= new Date();
  const media = attachment.allowed_media?.length ? attachment.allowed_media : (material.allowed_media ?? []);
  const mp3 = isMp3(attachment);
  return (
    <section>
      <div className="press-file">
        {mp3 ? <FileAudio size={20} aria-hidden /> : <FileText size={20} aria-hidden />}
        <span>
          {attachment.original_name}
          <small>
            {mp3 && 'MP3 · '}
            {Math.max(1, Math.round(attachment.size / 1024))} KB
            {admin && (attachment.storage_backend === 'cloudinary' ? ' · Cloudinary' : ' · Plik lokalny')}
          </small>
        </span>
        {admin && (
          <button
            disabled={busy}
            title={`Usuń ${attachment.original_name}`}
            aria-label={`Usuń ${attachment.original_name}`}
            onClick={remove}
          >
            <Trash2 size={20} />
          </button>
        )}
      </div>
      <div className="press-attachment-license">
        <p className="press-body">{attachment.license || material.license}</p>
        <p>
          <strong>Podpis</strong> · {attachment.credit || material.credit}
        </p>
        <p>
          Autor · {attachment.author || material.author}
          <br />
          Właściciel praw · {attachment.rights_owner || material.rights_owner || 'Nie podano'}
          <br />
          Źródło · {attachment.source || material.source || 'Nie podano'}
        </p>
        <p>Dozwolone media · {media.map(value => pressMedia[value]).join(', ') || 'Zgodnie z licencją'}</p>
        {expiry && (
          <p>{expired ? 'Licencja wygasła' : 'Licencja ważna do'} {new Date(expiry).toLocaleString('pl-PL')}</p>
        )}
      </div>
      {!mine && (
        <div className="press-actions">
          <button
            disabled={busy || blocked || expired}
            aria-label={`Pobierz ${attachment.original_name}`}
            onClick={download}
          >
            <Download size={18} aria-hidden />
            {mp3 ? 'Pobierz MP3' : 'Pobierz plik'}
          </button>
          <MediaPreview attachment={attachment} blocked={blocked || expired} />
        </div>
      )}
      {editable && <AttachmentRights attachment={attachment} refresh={refresh} />}
    </section>
  );
}

interface MaterialDetailProps {
  material: PressMaterial;
  admin: boolean;
  mine: boolean;
  userId: number;
  refresh: () => void;
  close: () => void;
  edit: () => void;
}

export function MaterialDetail({ material, admin, mine, userId, refresh, close, edit }: MaterialDetailProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const files = useRef<HTMLHeadingElement>(null);
  const mp3s = material.attachments.filter(isMp3);
  const orderedFiles = mp3s.length
    ? [...mp3s, ...material.attachments.filter(file => !isMp3(file))]
    : material.attachments;
  const expiredCount = admin ? 0 : orderedFiles.filter(attachment => {
    const expiry = effectiveExpiry(attachment, material);
    return expiry && new Date(expiry) <= new Date();
  }).length;
  const allExpired = expiredCount > 0 && expiredCount === orderedFiles.length;
  const editable = admin || (mine && ['draft', 'rejected'].includes(material.workflow));
  const embargo = material.embargo_until && new Date(material.embargo_until) > new Date();
  const blocked = !admin && !!embargo && material.embargo_mode === 'block';
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(pressError(failure));
    } finally {
      setBusy(false);
    }
  }
  async function removeAttachment(attachment: PressAttachment) {
    if (
      !window.confirm(
        `Usunąć plik „${attachment.original_name}”? Plik zostanie trwale usunięty z magazynu. Tej operacji nie można cofnąć.`,
      )
    )
      return;
    await run(async () => {
      await apiClient.delete(`/press/attachments/${attachment.id}/`);
      refresh();
    });
  }
  async function removeMaterial() {
    if (
      !window.confirm(
        `Usunąć materiał „${material.title}” razem z plikami (${material.attachments.length})? Tej operacji nie można cofnąć.`,
      )
    )
      return;
    // Unmount the detail before refreshing so its queries don't refetch the deleted material.
    await run(async () => {
      await apiClient.delete(`/press/materials/${material.id}/`);
      flushSync(close);
      refresh();
    });
  }
  return (
    <article className="press-section press-detail">
      <div className="press-row">
        <span className="press-tag">{pressKinds[material.kind]}</span>
        <button onClick={close} title="Zamknij materiał" aria-label="Zamknij materiał">
          <X size={20} />
        </button>
      </div>
      <h2>{material.title}</h2>
      {embargo && (
        <p className="press-embargo">
          Embargo do {new Date(material.embargo_until!).toLocaleString('pl-PL')}.{' '}
          {material.embargo_mode === 'block'
            ? 'Pobieranie zablokowane dla partnerów.'
            : 'Materiał dostępny przed terminem. Zakaz wcześniejszej publikacji.'}
        </p>
      )}
      {material.attachments.length > 0 && !mine && (
        <div className="press-actions">
          <button
            disabled={busy || blocked || allExpired}
            className="press-primary"
            onClick={() =>
              void run(async () => {
                await downloadPressResource(`/press/materials/${material.id}/package/`, `ik-media-${material.id}.zip`);
                refresh();
              })
            }
          >
            <Archive size={18} aria-hidden />
            Pobierz pakiet ZIP
          </button>
          <button
            type="button"
            onClick={() => {
              files.current?.focus({ preventScroll: true });
              files.current?.scrollIntoView({ block: 'start' });
            }}
          >
            {mp3s.length ? (
              <>
                <FileAudio size={18} aria-hidden />
                Nagrania MP3 ({mp3s.length}) i prawa
              </>
            ) : 'Pliki i prawa'}
          </button>
        </div>
      )}
      {expiredCount > 0 && !mine && (
        <p className="press-muted">
          {allExpired
            ? 'Wygasły licencje wszystkich plików. Pakiet jest niedostępny.'
            : 'Pakiet ZIP pomija pliki, których licencje wygasły.'}
        </p>
      )}
      <Feedback error={error} />
      {pressExtendedFeaturesEnabled && material.urgent && (
        <p className="press-alert">
          <Bell size={16} />
          Pilny materiał
        </p>
      )}
      {(material.region || material.city || material.topic) && (
        <p className="press-muted">{[material.region, material.city, material.topic].filter(Boolean).join(' · ')}</p>
      )}
      {material.event_title && (
        <p>
          <strong>{material.event_title}</strong>
          {material.event_info && (
            <>
              <br />
              {material.event_info}
            </>
          )}
        </p>
      )}
      {(material.guest || material.contact_name || material.contact_phone || material.contact_email) && (
        <div className={styles.contact}>
          {material.guest && <p>Rozmówca · {material.guest}</p>}
          <p>
            <strong>Kontakt dla mediów</strong>
            {material.contact_name && <span>{material.contact_name}</span>}
            {material.contact_phone && (
              <a href={`tel:${material.contact_phone.replace(/[^\d+]/g, '')}`}>{material.contact_phone}</a>
            )}
            {material.contact_email && <a href={`mailto:${material.contact_email}`}>{material.contact_email}</a>}
          </p>
        </div>
      )}
      {(material.radio_short || material.radio_long) && (
        <section className={styles.radio}>
          <h3>Dla radia</h3>
          {material.radio_short && <RadioText label="Krótka informacja" text={material.radio_short} />}
          {material.radio_long && (
            <details open={!material.radio_short}>
              <summary>Dłuższa informacja</summary>
              <RadioText label="Wersja rozszerzona" text={material.radio_long} />
            </details>
          )}
        </section>
      )}
      <p className="press-body">{material.description}</p>
      <dl className="press-rights">
        <div>
          <dt>Autor</dt>
          <dd>{material.author}</dd>
        </div>
        <div>
          <dt>Podpis</dt>
          <dd>{material.credit}</dd>
        </div>
        <div>
          <dt>Warunki wykorzystania</dt>
          <dd>{material.license}</dd>
        </div>
        <div>
          <dt>Właściciel praw / źródło</dt>
          <dd>
            {material.rights_owner || 'Nie podano'} · {material.source || 'Nie podano'}
          </dd>
        </div>
        <div>
          <dt>Dozwolone media</dt>
          <dd>
            {material.allowed_media?.length
              ? material.allowed_media.map(value => pressMedia[value]).join(', ')
              : 'Zgodnie z warunkami licencji'}
          </dd>
        </div>
        {material.license_expires_at && (
          <div>
            <dt>Licencja ważna do</dt>
            <dd>{new Date(material.license_expires_at).toLocaleString('pl-PL')}</dd>
          </div>
        )}
      </dl>
      {pressExtendedFeaturesEnabled && (
        <>
          {material.youtube_url && (
            <a href={material.youtube_url} target="_blank" rel="noopener noreferrer">
              Otwórz materiał w YouTube
            </a>
          )}
          {material.transcript && (
            <details>
              <summary>Transkrypcja</summary>
              <p className="press-body">{material.transcript}</p>
            </details>
          )}
        </>
      )}
      {(admin || pressPartnerToolsEnabled) && !mine && <BookmarkPanel materialId={material.id} userId={userId} />}
      <h3 ref={files} tabIndex={-1} className={styles.files}>
        Pliki ({material.attachments.length})
      </h3>
      {!material.attachments.length && <p className="press-muted">Brak załączników.</p>}
      {orderedFiles.map(attachment => (
        <AttachmentItem
          key={attachment.id}
          attachment={attachment}
          material={material}
          admin={admin}
          mine={mine}
          editable={editable}
          busy={busy}
          blocked={blocked}
          download={() =>
            void run(async () => {
              await downloadPressFile(attachment);
              refresh();
            })
          }
          remove={() => void removeAttachment(attachment)}
          refresh={refresh}
        />
      ))}
      {!mine && !admin && <UsageReport material={material} />}
      {editable && (
        <>
          <button onClick={edit}>
            <FileText size={18} />
            Edytuj materiał
          </button>
          {admin && (
            <button disabled={busy} onClick={() => void removeMaterial()}>
              <Trash2 size={18} />
              Usuń materiał
            </button>
          )}
          <AttachmentUpload materialId={material.id} disabled={busy} refresh={refresh} />
        </>
      )}
      {(admin || mine) && <WorkflowPanel material={material} userId={userId} admin={admin} refresh={refresh} />}
    </article>
  );
}
