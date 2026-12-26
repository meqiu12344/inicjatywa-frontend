'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Archive, Bell, CalendarDays, Copy, Download, FileAudio, FileImage, FileText, FileVideo, Radio, Trash2, X } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import {
  downloadPressFile,
  downloadPressResource,
  pressError,
  pressExtendedFeaturesEnabled,
  pressKinds,
  pressMedia,
  PressAttachment,
  PressMaterial,
} from '@/lib/api/press';
import { radioSeconds } from '@/lib/pressRadio';
import { pressStamp } from '@/lib/pressTime';
import { AttachmentReplacement, AttachmentUpload } from './AttachmentUpload';
import MediaPreview from './MediaPreview';
import { Feedback } from './PressFeedback';
import { UsageReport, UsageShortcut } from './UsageReport';
import { PartnerActions } from './PartnerActions';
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
        <div>
          <h4>{label}</h4>
          <small className={styles.readTime}>Czas odczytu ok. {radioSeconds(text)} s</small>
        </div>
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

function isAudio(attachment: PressAttachment) {
  return /\.(mp3|wav)$/i.test(attachment.original_name);
}

function radioSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} MB`;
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
  inRadioKit: boolean;
  onPlayback?: (id: number) => void;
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
  inRadioKit,
  onPlayback,
  download,
  remove,
  refresh,
}: AttachmentItemProps) {
  const seconds = attachment.audio_duration_ms ? Math.max(1, Math.round(attachment.audio_duration_ms / 1000)) : 0;
  const supportsReplacement = attachment.audio_duration_ms !== undefined;
  const draft = supportsReplacement && mine && !material.published && ['draft', 'rejected'].includes(material.workflow);
  const expiry = effectiveExpiry(attachment, material);
  const expired = !admin && !!expiry && new Date(expiry) <= new Date();
  const media = attachment.allowed_media?.length ? attachment.allowed_media : (material.allowed_media ?? []);
  const audioFormat = isMp3(attachment) ? 'MP3' : isAudio(attachment) ? 'WAV' : '';
  const FileIcon = audioFormat ? FileAudio : /\.(png|jpe?g|webp)$/i.test(attachment.original_name) ? FileImage :
    /\.mp4$/i.test(attachment.original_name) ? FileVideo : FileText;
  return (
    <section className="press-file-card">
      <div className="press-file">
        <FileIcon size={20} aria-hidden />
        <span>
          {attachment.original_name}
          <small>
            {audioFormat && `${audioFormat} · `}
            {seconds > 0 && `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')} · `}
            {radioSize(attachment.size)}
            {inRadioKit && ' · W pakiecie radiowym'}
            {!inRadioKit && audioFormat && material.radio_kit?.ready && ' · Poza pakietem radiowym'}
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
          <p>{expired ? 'Licencja wygasła' : 'Licencja ważna do'} {pressStamp(expiry)}</p>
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
            {audioFormat ? `Pobierz ${audioFormat}` : 'Pobierz plik'}
          </button>
          {!(inRadioKit && audioFormat) && <MediaPreview attachment={attachment} blocked={blocked || expired} onPlayback={onPlayback} />}
        </div>
      )}
      {draft && (
        <div className="press-actions">
          <MediaPreview attachment={attachment} blocked={blocked || expired} draft />
          <button type="button" disabled={busy || blocked || expired} onClick={download}>
            <Download size={18} aria-hidden />Pobierz do sprawdzenia
          </button>
        </div>
      )}
      {editable && attachment.audio_duration_ms === 0 && (
        <p className="press-error">Nie można odczytać tego nagrania. Wymień plik na prawidłowe nagranie MP3 lub WAV PCM.</p>
      )}
      {editable && supportsReplacement && <AttachmentReplacement attachment={attachment} materialId={material.id} disabled={busy} refresh={refresh} />}
      {editable && <AttachmentRights attachment={attachment} refresh={refresh} />}
    </section>
  );
}

interface MaterialDetailProps {
  material: PressMaterial;
  admin: boolean;
  partner?: boolean;
  mine: boolean;
  userId: number;
  refresh: () => void;
  close: () => void;
  edit: () => void;
}

export function MaterialDetail({ material, admin, partner, mine, userId, refresh, close, edit }: MaterialDetailProps) {
  const reportId = useId();
  const isPartnerView = partner && !admin && !mine;
  const activityPath = isPartnerView ? `/press/materials/${material.id}/activity/` : null;
  useEffect(() => {
    if (activityPath) void apiClient.post(activityPath, { kind: 'view' }).catch(() => undefined);
  }, [activityPath, userId]);
  function recordPlay(attachment: number) {
    if (activityPath) void apiClient.post(activityPath, { kind: 'play', attachment }).catch(() => undefined);
  }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const files = useRef<HTMLHeadingElement>(null);
  const transfer = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState<{ loaded: number; total?: number } | null>(null);
  useEffect(() => () => transfer.current?.abort(), [material.id]);
  function download(resource: PressAttachment | 'radio-package' | 'package') {
    if (transfer.current) return;
    const controller = new AbortController();
    transfer.current = controller;
    setProgress({ loaded: 0 });
    const report = (loaded: number, total?: number) => setProgress({ loaded, total });
    void run(async () => {
      try {
        if (typeof resource === 'string') {
          const prefix = resource === 'radio-package' ? 'ik-radio' : 'ik-media';
          await downloadPressResource(`/press/materials/${material.id}/${resource}/`,
            `${prefix}-${material.id}.zip`, controller.signal, report);
        } else if (mine) {
          await downloadPressResource(`/press/attachments/${resource.id}/draft/?download=1`,
            resource.original_name, controller.signal, report);
        } else {
          await downloadPressFile(resource, controller.signal, report);
        }
        if (!controller.signal.aborted) refresh();
      } catch (failure) {
        if (!controller.signal.aborted) throw failure;
      } finally {
        transfer.current = null;
        setProgress(null);
      }
    });
  }
  const audio = material.attachments.filter(isAudio);
  const orderedFiles = [...audio, ...material.attachments.filter(file => !isAudio(file))];
  const expiredCount = admin ? 0 : orderedFiles.filter(attachment => {
    const expiry = effectiveExpiry(attachment, material);
    return expiry && new Date(expiry) <= new Date();
  }).length;
  const allExpired = expiredCount > 0 && expiredCount === orderedFiles.length;
  const editable = admin || (mine && ['draft', 'rejected'].includes(material.workflow));
  const archiveFirst = material.requires_archive || material.published || material.workflow === 'published';
  const embargo = material.embargo_until && new Date(material.embargo_until) > new Date();
  const blocked = !admin && !!embargo && material.embargo_mode === 'block';
  const kit = material.radio_kit;
  const readyKit = kit?.ready && !(embargo && material.embargo_mode === 'block') ? kit : null;
  const hasShort = radioSeconds(material.radio_short ?? '') > 0;
  const hasLong = radioSeconds(material.radio_long ?? '') > 0;
  const showChecklist = kit && (admin || mine) &&
    (hasShort || hasLong || audio.length > 0 || material.allowed_media?.includes('radio'));
  const radioFiles = new Set(readyKit ? [...readyKit.audio_ids, ...readyKit.photo_ids] : []);
  const recordings = audio.filter(file => radioFiles.has(file.id));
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
        `Trwale usunąć materiał „${material.title}” i jego pliki (${material.attachments.length})? Znikną też zapisane notatki, zainteresowania i historia decyzji. Pliki zostaną usunięte z magazynu w tle. Tej operacji nie można cofnąć.`,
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
      {progress && (
        <div className={styles.transfer}>
          <div role="status">
            {progress.loaded === 0 ? 'Przygotowywanie pliku…' :
              `Pobieranie · ${(progress.loaded / 1048576).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} MB` +
              (progress.total ? ` · ${Math.floor(100 * progress.loaded / progress.total)}%` : '')}
          </div>
          <progress aria-label="Postęp pobierania" max={progress.total || 1} value={progress.total ? progress.loaded : undefined} />
          <button type="button" onClick={() => transfer.current?.abort()}>Anuluj pobieranie</button>
        </div>
      )}
      {mine && <WorkflowPanel material={material} userId={userId} admin={admin} refresh={refresh} />}
      {embargo && (
        <p className="press-embargo">
          Embargo do {pressStamp(material.embargo_until!)}.{' '}
          {material.embargo_mode === 'block'
            ? 'Pobieranie zablokowane dla partnerów.'
            : 'Materiał dostępny przed terminem. Zakaz wcześniejszej publikacji.'}
        </p>
      )}
      {material.attachments.length > 0 && !mine && (
        <div className={readyKit ? `press-actions ${styles.radioDownloads}` : 'press-actions'}>
          {readyKit && (
            <button
              type="button"
              disabled={busy || allExpired}
              className="press-primary"
              onClick={() => download('radio-package')}
            >
              <Radio size={18} aria-hidden />
              Pobierz pakiet radiowy
            </button>
          )}
          <button
            disabled={busy || blocked || allExpired}
            className={readyKit ? undefined : 'press-primary'}
            onClick={() => download('package')}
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
            {audio.length ? (
              <>
                <FileAudio size={18} aria-hidden />
                Nagrania {audio.every(isMp3) ? 'MP3 ' : ''}({audio.length}) i prawa
              </>
            ) : 'Pliki i prawa'}
          </button>
          {isPartnerView && <UsageShortcut material={material} targetId={reportId} />}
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
      {material.urgent && (
        <p className="press-alert">
          <Bell size={16} />
          Pilny materiał
        </p>
      )}
      {(material.region || material.city || material.topic) && (
        <p className="press-muted">{[material.region, material.city, material.topic].filter(Boolean).join(' · ')}</p>
      )}
      {material.event_title && (
        <p className="press-related-event">
          <CalendarDays size={18} aria-hidden />
          <span>
            <strong>{material.event_title}</strong>
            {material.event_info && <span>{material.event_info}</span>}
          </span>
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
      {(hasShort || hasLong || readyKit || showChecklist) && (
        <section className={styles.radio} aria-label="Dla radia">
          <div className="press-row">
            <h3><Radio size={19} aria-hidden />Dla radia</h3>
            {readyKit && <span className={styles.ready}>Pakiet gotowy</span>}
          </div>
          {readyKit && (
            <div className={styles.contents}>
              <ul aria-label="Zawartość pakietu radiowego">
                <li>Teksty <strong>{Number(hasShort) + Number(hasLong)}</strong></li>
                <li>Nagrania <strong>{recordings.length}</strong></li>
                {readyKit.photo_ids.length > 0 && <li>Zdjęcia <strong>{readyKit.photo_ids.length}</strong></li>}
                <li>Pliki <strong>{radioSize(readyKit.size)}</strong></li>
              </ul>
              <p>W pliku „karta-antenowa.txt” znajdziesz tekst, kontakt i warunki emisji. Sprawdź prawa do każdego pliku.</p>
              {recordings.length < audio.length && <p>Część nagrań pominięto. Sprawdź licencje w sekcji „Pliki”.</p>}
            </div>
          )}
          {showChecklist && !readyKit && kit.missing.length > 0 && (
            <div className={styles.checklist}>
              <h4>Co wstrzymuje pakiet radiowy?</h4>
              <ul>{kit.missing.map(reason => <li key={reason}>{reason}</li>)}</ul>
            </div>
          )}
          {!mine && recordings.map(attachment => {
            const expiry = effectiveExpiry(attachment, material);
            return (
              <MediaPreview
                key={attachment.id}
                onPlayback={recordPlay}
                attachment={attachment}
                blocked={blocked || (!!expiry && new Date(expiry) <= new Date())}
                radio
              />
            );
          })}
          {hasShort && <RadioText label="Krótka informacja" text={material.radio_short} />}
          {hasLong && (
            <details open={!hasShort}>
              <summary>Dłuższa informacja</summary>
              <RadioText label="Wersja rozszerzona" text={material.radio_long} />
            </details>
          )}
        </section>
      )}
      <p className="press-body press-copy">{material.description}</p>
      <h3>Warunki i prawa</h3>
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
        {material.available_from && (
          <div>
            <dt>Dostępny od</dt>
            <dd>{pressStamp(material.available_from)}</dd>
          </div>
        )}
        {material.license_expires_at && (
          <div>
            <dt>Licencja ważna do</dt>
            <dd>{pressStamp(material.license_expires_at)}</dd>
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
      {admin && !mine && <BookmarkPanel materialId={material.id} userId={userId} />}
      {partner && !admin && !mine && <PartnerActions materialId={material.id} userId={userId} />}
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
          inRadioKit={radioFiles.has(attachment.id)}
          onPlayback={recordPlay}
          download={() => download(attachment)}
          remove={() => void removeAttachment(attachment)}
          refresh={refresh}
        />
      ))}
      {isPartnerView && <UsageReport material={material} targetId={reportId} />}
      {editable && (
        <>
          <div className="press-actions press-maintain">
            <button onClick={edit}>
              <FileText size={18} />
              Edytuj materiał
            </button>
            {admin && !archiveFirst && (
              <button className="press-remove" disabled={busy} onClick={() => void removeMaterial()}>
                <Trash2 size={18} />
                Usuń materiał
              </button>
            )}
          </div>
          {admin && archiveFirst && (
            <p className="press-muted">Aby wycofać materiał, wybierz „Przenieś do archiwum” w obiegu redakcyjnym poniżej.
              Archiwizacja zachowa pliki i historię. Dopiero w archiwum można trwale usunąć materiał.</p>
          )}
          <AttachmentUpload materialId={material.id} disabled={busy} refresh={refresh} />
        </>
      )}
      {admin && !mine && <WorkflowPanel material={material} userId={userId} admin={admin} refresh={refresh} />}
    </article>
  );
}
