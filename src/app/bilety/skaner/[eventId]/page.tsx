'use client';

import { useState, useEffect, useCallback, useRef, use } from 'react';
// Czytnik musi być częścią strony zapisanej offline, także przed połączeniem bramki.
// Dostęp do aparatu następuje dopiero po zamontowaniu komponentu w przeglądarce.
import QRScanner from '@/components/QRScanner';
import Link from 'next/link';
import { entryWindowLabel } from '@/lib/gate/entryWindow';
import { ScanLine, CheckCircle, XCircle, Camera, Keyboard, Wifi, WifiOff, Settings, RefreshCw, IdCard, Ban, Sun, Volume2, Vibrate, Repeat2 } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/lib/auth/store';
import * as gate from '@/lib/gate/scanner';
import { useScannerWakeLock } from '@/lib/gate/useScannerWakeLock';
import { useScanFeedback } from '@/lib/gate/useScanFeedback';
import { takeGatePairing } from '@/lib/gate/pairing';
import toast from 'react-hot-toast';
import { TICKET_FORMS, pluralPl } from '@/lib/utils/polish';

type ScanPhase = 'scanning' | 'manual' | 'setup' | 'loading' | 'document' | 'refusal' | 'savingRefusal' | 'denied' | 'success' | 'error';

const refusalReasons = {
  missing_document: 'Brak dokumentu',
  invalid_document: 'Nieważny dokument',
  no_entitlement: 'Dokument nie potwierdza ulgi',
};
type RefusalReason = keyof typeof refusalReasons;

interface DocumentPrompt {
  eventId: number;
  token: string | null;
  code: string;
  tid: string;
  type: string;
  required_document: string;
  unitPrice?: string;
  offline: boolean;
}

function canChangeInput(phase: ScanPhase) {
  return phase === 'scanning' || phase === 'manual' || phase === 'setup';
}

const ORGANIZER_REQUEST_TIMEOUT = 15_000;

interface TicketDetails {
  organizerIssue?: 'verify' | 'mark';
  offline?: boolean;
  notice?: string;
  hold?: boolean;
  attendee_name?: string;
  ticket_code?: string;
  ticket_type?: string;
  event_title?: string;
  order_number?: string;
  used_at?: string;
}

interface Props {
  params: Promise<{ eventId: string }>;
}

const polishClock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

const pairingMessages = {
  invalid: 'Kod QR jest nieprawidłowy, wygasł lub został już użyty. Poproś organizatora o nowy kod.',
  network: 'Nie udało się potwierdzić połączenia. Sprawdź internet i spróbuj ponownie. Jeśli kod został już użyty, zgłoś to organizatorowi.',
  storage: 'Nie można zapisać połączenia w tej przeglądarce. Zezwól na zapisywanie danych lub zwolnij miejsce, a następnie ponownie zeskanuj kod QR.',
  connected: 'Ten telefon jest już połączony z bramką tego wydarzenia. Aby zmienić bramkę, najpierw wyślij skany i odłącz obecną bramkę w ustawieniach skanera.',
  pending: 'Na telefonie są niewysłane skany. Przed połączeniem kolejnej bramki przekaż je organizatorowi.',
};

function conflictNotice({ duplicates, rejected, review, refusalConflicts }: ReturnType<typeof gate.conflicts>) {
  const conflicts = duplicates || rejected
    ? `Duplikaty (${duplicates}), odrzucone skany (${rejected}). Nie wpuszczaj ponownie. Podaj organizatorowi nazwę bramki i wspólnie sprawdźcie historię wejść.`
    : '';
  return [
    review && `Do decyzji organizatora w panelu bramek przekazano skany (${review}).`,
    refusalConflicts && `Odmowy wymagające uwagi (${refusalConflicts}). Organizator znajdzie je w sekcji „Sprawdzenie skanów offline”.`,
    conflicts,
  ].filter(Boolean).join(' ');
}

export default function TicketScannerPage({ params }: Props) {
  const resolvedParams = use(params);
  const eventId = Number(resolvedParams.eventId);
  // Nie przenoś niedokończonej kontroli ani odpowiedzi API między wydarzeniami.
  return <GateScanner key={eventId} eventId={eventId} />;
}

function ScanOption({ label, detail, checked, onChange, disabled = false, icon: Icon }: {
  label: string; detail: string; checked: boolean; onChange: () => void; disabled?: boolean; icon: typeof ScanLine;
}) {
  return (
    <button type="button" role="switch" aria-label={label} aria-checked={checked && !disabled}
      onClick={onChange} disabled={disabled}
      className="flex min-h-14 w-full items-center gap-3 py-3 text-left text-white disabled:text-gray-300">
      <Icon aria-hidden className="size-5 shrink-0 text-indigo-300" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="mt-0.5 block text-xs leading-5 text-gray-300">{detail}</span>
      </span>
      <span aria-hidden className={`w-11 shrink-0 rounded-full p-1 ${checked && !disabled ? 'bg-indigo-500' : 'bg-gray-600'}`}>
        <span className={`block size-4 rounded-full bg-white motion-safe:transition-transform ${checked && !disabled ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

const AUTO_NEXT = 'ik.scanner.autoNext';
const SUCCESS_MS = 2000;

function GateScanner({ eventId }: { eventId: number }) {
  const hydrated = useHydration();
  const isOrganizer = useAuthStore((state) => state.can('isOrganizer'));
  const signedIn = useAuthStore((state) => state.isAuthenticated);

  // Kolejna klatka lub Enter może przyjść przed odświeżeniem widoku przez React.
  // Zajmij skaner od razu i zwolnij dopiero po potwierdzeniu wyniku.
  const [phase, renderPhase] = useState<ScanPhase>('scanning');
  const currentPhase = useRef<ScanPhase>('scanning');
  const setPhase = useCallback((next: ScanPhase) => {
    currentPhase.current = next;
    renderPhase(next);
  }, []);
  const [errorMessage, setErrorMessage] = useState('');
  const [ticketDetails, setTicketDetails] = useState<TicketDetails | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [autoNext, setAutoNext] = useState(true);
  const [held, setHeld] = useState(false);
  const cameraSource = useRef(false);
  useEffect(() => {
    try { setAutoNext(window.localStorage.getItem(AUTO_NEXT) !== 'off'); } catch { /* Without storage: use session defaults. */ }
  }, []);
  const toggleAuto = () => {
    setAutoNext(!autoNext);
    try { window.localStorage.setItem(AUTO_NEXT, autoNext ? 'off' : 'on'); } catch { /* Session only. */ }
  };
  const [scanCount, setScanCount] = useState(0);
  const [prompt, setPrompt] = useState<DocumentPrompt | null>(null);
  const promptHeading = useRef<HTMLHeadingElement>(null);
  const [reason, setReason] = useState<RefusalReason | null>(null);
  const refusalNonce = useRef<string | null>(null);
  const choosingReason = phase === 'refusal' || phase === 'savingRefusal';
  const checkingDocument = phase === 'document' || choosingReason;

  useEffect(() => {
    if (phase === 'document' || phase === 'refusal') promptHeading.current?.focus();
  }, [phase]);

  // Manual code input
  const [manualCode, setManualCode] = useState('');

  // ── Gate mode (device token + offline) ──
  const [gateToken, setGateToken] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [retryPairing, setRetryPairing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [loadedEvent, setLoadedEvent] = useState<number | null>(null);
  const [handedOff, setHandedOff] = useState(false);
  const [gateTokenInput, setGateTokenInput] = useState('');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [pairingError, setPairingError] = useState<keyof typeof pairingMessages | null>(null);
  const pairingBusy = useRef(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const [manifestInfo, setManifestInfo] = useState<gate.GateManifest | null>(null);
  const [gateInfo, setGateInfo] = useState<gate.GateManifest | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncWarning, setSyncWarning] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [offlinePage, setOfflinePage] = useState<'waiting' | 'ready' | 'failed'>('waiting');

  const checkExpiry = useCallback(() => {
    const state = gate.checkGateAccess(eventId);
    if (state.expired) {
      setExpired(true);
      setGateToken(gate.getDeviceToken(eventId));
      setPendingCount(gate.getQueueLength(eventId));
      setGateInfo(null);
      setManifestInfo(null);
      setTicketDetails(null);
      setPrompt(null);
      setManualCode('');
      setPhase('scanning');
    }
    return state;
  }, [eventId, setPhase]);

  const invalidateDocument = useCallback(() => {
    setPrompt(null);
    setGateToken(gate.getDeviceToken(eventId));
    setGateInfo(null);
    setManifestInfo(null);
    setPendingCount(gate.getQueueLength(eventId));
    setErrorMessage('Zmieniło się połączenie z bramką. Zeskanuj bilet ponownie.');
    setPhase('error');
  }, [eventId, setPhase]);

  useEffect(() => {
    if (!checkingDocument || !prompt) return;
    const invalidate = () => {
      if (!['document', 'refusal', 'savingRefusal'].includes(currentPhase.current)) return;
      if (prompt.token === gate.getDeviceToken(eventId) && (prompt.token || isOrganizer)) return;
      invalidateDocument();
    };
    invalidate();
    window.addEventListener('storage', invalidate);
    return () => window.removeEventListener('storage', invalidate);
  }, [eventId, gateToken, isOrganizer, checkingDocument, prompt, invalidateDocument]);

  const toggleInput = (mode: 'manual' | 'setup') => {
    if (syncing || !canChangeInput(currentPhase.current)) return;
    setManualCode('');
    setPhase(currentPhase.current === mode ? 'scanning' : mode);
  };

  // Load device token + cached manifest on mount
  useEffect(() => {
    window.dispatchEvent(new window.Event('ik:scanner-ready'));
    const acceptInvitation = () => {
      const code = takeGatePairing(eventId);
      if (code === null || pairingBusy.current || !canChangeInput(currentPhase.current)) return;
      setPairingError(code === 'invalid' ? 'invalid' : null);
      setPairingCode(code);
    };
    acceptInvitation();
    window.addEventListener('ik:gate-pairing', acceptInvitation);
    try {
      checkExpiry();
      const token = gate.getDeviceToken(eventId);
      setGateToken(token);
      const cached = gate.getCachedManifest(eventId);
      setManifestInfo(cached);
      setGateInfo(cached);
      setPendingCount(gate.getQueueLength(eventId));
      setSyncWarning(conflictNotice(gate.conflicts(eventId)));
    } catch {
      setStorageBlocked(true);
    }
    setLoadedEvent(eventId);
    setHandedOff(false);
    setRefreshFailed(false);
    return () => window.removeEventListener('ik:gate-pairing', acceptInvitation);
  }, [eventId, checkExpiry]);

  // Termin bramki jest niezależny od 30-minutowej listy biletów offline.
  useEffect(() => {
    if (storageBlocked || loadedEvent !== eventId) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      const { nextCheck } = checkExpiry();
      if (nextCheck !== null) timer = window.setTimeout(schedule, Math.min(nextCheck, 2_147_483_647));
    };
    schedule();
    window.addEventListener('storage', schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('storage', schedule);
    };
  }, [checkExpiry, loadedEvent, eventId, storageBlocked, gateToken, gateInfo, expired]);

  // Nie czekaj na następny skan lub minutowy cykl po wygaśnięciu listy.
  useEffect(() => {
    if (!manifestInfo) return;
    const timer = window.setTimeout(
      () => setManifestInfo(gate.getCachedManifest(eventId)),
      gate.remainingTime(manifestInfo)
    );
    return () => window.clearTimeout(timer);
  }, [eventId, manifestInfo]);

  // Lista biletów może być gotowa wcześniej niż pliki strony i czytnika QR.
  useEffect(() => {
    if (!isOnline) return;
    if (!('serviceWorker' in navigator) || typeof MessageChannel === 'undefined') {
      setOfflinePage('failed');
      return;
    }
    let active = true;
    let reply: MessagePort | null = null;
    const prepare = async () => {
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      if (!active || !registration.active) return;
      const resources = performance.getEntriesByType('resource').map(item => item.name)
        .filter(name => name.startsWith(location.origin + '/_next/static/'));
      reply?.close();
      const channel = new MessageChannel();
      reply = channel.port1;
      reply.onmessage = event => {
        if (active) setOfflinePage(event.data?.ready === true ? 'ready' : 'failed');
        channel.port1.close();
      };
      registration.active.postMessage({ type: 'gate-ready', resources }, [channel.port2]);
    };
    const start = () => {
      setOfflinePage('waiting');
      void prepare().catch(() => { if (active) setOfflinePage('failed'); });
    };
    start();
    navigator.serviceWorker.addEventListener('controllerchange', start);
    const timer = window.setTimeout(() => setOfflinePage(s => s === 'waiting' ? 'failed' : s), 30_000);
    return () => {
      active = false;
      reply?.close();
      window.clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', start);
    };
  }, [eventId, isOnline]);

  const syncQueue = useCallback(async () => {
    if (!gate.getDeviceToken(eventId) || !gate.getQueueLength(eventId)) return;
    const res = await gate.reconcile(eventId);
    const remaining = gate.getQueueLength(eventId);
    setPendingCount(remaining);
    if (!checkExpiry().expired && !gate.getDeviceToken(eventId)) {
      setGateToken(null);
      setGateInfo(null);
      setManifestInfo(null);
      setSyncWarning('Dostęp do bramki wyłączony. Skontaktuj się z organizatorem.');
      return;
    }
    if (res?.refusalConflicts) setManifestInfo(gate.getCachedManifest(eventId));
    if (res && (res.duplicates || res.rejected || res.review || res.refusalConflicts)) {
      setSyncWarning(conflictNotice(gate.conflicts(eventId)) || conflictNotice(res));
    } else if (res?.synced) {
      toast.success(`Zapisano skany offline (${res.synced}).`);
    }
    if (remaining > 0) toast.error('Część skanów czeka na ponowną synchronizację.');
  }, [eventId, checkExpiry]);

  // Ponów także po otwarciu strony z niewysłaną kolejką.
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!gateToken) return;
      const closed = checkExpiry().expired;
      setManifestInfo(gate.getCachedManifest(eventId));
      try {
        if (!navigator.onLine || gate.getDeviceToken(eventId) !== gateToken) return;
        // Po krótkim powrocie sieci zdąż pobrać zwroty i nowe zakupy również
        // wtedy, gdy wcześniejsze skany są jeszcze przesyłane partiami.
        void syncQueue().catch(() => {
          if (active) setSyncWarning('Sprawdź oczekujące skany i ponów synchronizację.');
        });
        if (closed) return;
        const fresh = await gate.fetchManifest(eventId, gateToken);
        if (active && gate.getDeviceToken(eventId) === gateToken) {
          setRefreshFailed(false);
          setGateInfo(fresh);
          setManifestInfo(fresh.signing_enabled ? fresh : null);
        }
      } catch (error) {
        if (active && !(error instanceof gate.SupersededRefresh)) {
          setManifestInfo(gate.getCachedManifest(eventId));
          setRefreshFailed(true);
        }
      } finally {
        if (active && !checkExpiry().expired && !gate.getDeviceToken(eventId)) {
          setGateToken(null);
          setGateInfo(null);
          setManifestInfo(null);
          setSyncWarning('Dostęp do bramki wyłączony. Skontaktuj się z organizatorem.');
        }
      }
    };
    const stop = gate.watchGateConnection((online) => {
      setIsOnline(online);
      void refresh();
    });
    return () => {
      active = false;
      stop();
    };
  }, [eventId, gateToken, syncQueue, checkExpiry]);

  const showManifest = (manifest: gate.GateManifest) => {
    setGateInfo(manifest);
    setRefreshFailed(false);
    if (manifest.signing_enabled) {
      setManifestInfo(manifest);
      toast.success(`Pobrano listę biletów (${manifest.valid_count}).`);
    } else {
      setManifestInfo(null);
      toast('Bramka połączona. Weryfikacja jest dostępna tylko online.');
    }
  };

  const transferQueue = async () => {
    if (syncing || !signedIn || gate.getDeviceToken(eventId)) return;
    setSyncing(true);
    try {
      const result = await gate.handoff(eventId);
      const remaining = gate.getQueueLength(eventId);
      const notice = conflictNotice(gate.conflicts(eventId)) || (result && conflictNotice(result));
      setPendingCount(remaining);
      if (remaining > 0) {
        setSyncWarning([notice, 'Nie wszystkie skany zostały potwierdzone. Sprawdź połączenie oraz uprawnienia do wydarzenia i ponów przekazanie. Pozostałe skany są nadal na urządzeniu.'].filter(Boolean).join(' '));
      } else {
        setSyncWarning(notice || 'Serwer potwierdził odbiór skanów.');
        setHandedOff(true);
        toast.success(`Potwierdzono odbiór skanów (${result?.synced ?? 0}). Sprawdź decyzje w panelu bramek.`);
      }
    } catch {
      setSyncWarning('Nie udało się potwierdzić odbioru. Zachowaj dane urządzenia i ponów przekazanie.');
    } finally {
      setSyncing(false);
    }
  };

  const connectByQr = async () => {
    if (!pairingCode || gateToken || pendingCount || syncing || pairingBusy.current) return;
    pairingBusy.current = true;
    setSyncing(true);
    setPairingError(null);
    try {
      const result = await gate.pairDevice(eventId, pairingCode);
      if (result.error) {
        setPairingError(result.error);
        return;
      }
      setPairingCode(null);
      setExpired(false);
      setRetryPairing(false);
      setGateTokenInput('');
      setManualCode('');
      setSyncWarning('');
      setManifestInfo(null);
      setGateInfo(null);
      setPhase('scanning');
      // Zmiana tokenu uruchamia watchGateConnection i pobranie listy biletów.
      setGateToken(result.token);
      toast.success('Telefon połączony z bramką.');
    } finally {
      pairingBusy.current = false;
      setSyncing(false);
    }
  };

  // Save device token + immediately sync manifest for offline use
  const handleSaveGateToken = useCallback(async () => {
    const trimmed = gateTokenInput.trim();
    if (!trimmed || syncing) return;
    if (gate.getQueueLength(eventId) && gate.getDeviceToken(eventId) !== trimmed) {
      toast.error('Na tym urządzeniu są niewysłane skany poprzedniej bramki. Zgłoś je organizatorowi.');
      return;
    }
    setSyncing(true);
    try {
      const manifest = await gate.fetchManifest(eventId, trimmed);
      gate.setDeviceToken(eventId, trimmed);
      setExpired(false);
      setRetryPairing(false);
      setGateToken(trimmed);
      setSyncWarning('');
      setPhase('scanning');
      setTicketDetails(null);
      showManifest(manifest);
      setGateTokenInput('');
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response?.status;
      if (status === 410) {
        setGateTokenInput('');
        checkExpiry();
        toast.error('Dostęp do bramki wygasł.');
      } else toast.error('Nie udało się połączyć. Sprawdź token bramki i dostęp do internetu.');
    } finally {
      setSyncing(false);
    }
  }, [eventId, gateTokenInput, syncing, setPhase, checkExpiry]);

  const handleSyncManifest = useCallback(async () => {
    const token = gate.getDeviceToken(eventId);
    if (!token) return;
    setSyncing(true);
    try {
      const [manifest] = await Promise.all([gate.fetchManifest(eventId, token), syncQueue()]);
      if (gate.getDeviceToken(eventId) !== token) return;
      if (manifest.signing_enabled && !gate.getCachedManifest(eventId)) {
        setManifestInfo(null);
        return;
      }
      showManifest(manifest);
    } catch (error) {
      if (checkExpiry().expired || error instanceof gate.SupersededRefresh) return;
      if (!gate.getCachedManifest(eventId)) setManifestInfo(null);
      if (!gate.getDeviceToken(eventId)) {
        setGateToken(null);
        setGateInfo(null);
        setPendingCount(gate.getQueueLength(eventId));
        setSyncWarning('Dostęp do bramki wyłączony. Skontaktuj się z organizatorem.');
      }
      setRefreshFailed(true);
      toast.error('Synchronizacja nie powiodła się');
    } finally {
      setSyncing(false);
    }
  }, [eventId, syncQueue, checkExpiry]);

  const handleDisconnectGate = useCallback(() => {
    if (gate.getQueueLength(eventId)) {
      toast.error('Przed odłączeniem wyślij oczekujące skany.');
      return;
    }
    gate.clearDeviceToken(eventId);
    setSyncWarning('');
    setGateToken(null);
    setGateInfo(null);
    setTicketDetails(null);
    setPhase('scanning');
    setManifestInfo(null);
  }, [eventId, setPhase]);

  const processTicket = useCallback(
    async (code: string, source: 'scanning' | 'manual' | 'document') => {
      if (currentPhase.current !== source || checkExpiry().expired) return;
      code = code.trim();
      const token = gate.getDeviceToken(eventId);
      const decision = source === 'document' ? prompt : null;
      if (source === 'document' && (!decision || decision.eventId !== eventId ||
          decision.code !== code || decision.token !== token || (!token && !isOrganizer))) {
        invalidateDocument();
        return;
      }
      if (!isOrganizer && !token) return;
      if (source !== 'document') cameraSource.current = source === 'scanning';
      setHeld(false);
      setPhase('loading');
      setPrompt(null);
      setManualCode('');
      setErrorMessage('');
      setTicketDetails(null);

      const warning = gate.gateTokenWarning(code, token);
      if (warning) {
        setErrorMessage(warning);
        setPhase('error');
        return;
      }

      const askForDocument = (type?: string, documentName?: string, tid?: string, offline = false, price?: string) => {
        if (typeof type !== 'string' || !type.trim() || typeof documentName !== 'string' ||
            !documentName.trim() || typeof tid !== 'string' || !tid || decision || gate.getDeviceToken(eventId) !== token) {
          setErrorMessage('Nie udało się potwierdzić wymagań biletu. Zeskanuj go ponownie.');
          setPhase('error');
          return;
        }
        const unitPrice = typeof price === 'string' && /^\d+\.\d{2}$/.test(price) ? price.replace('.', ',') : undefined;
        setPrompt({ eventId, code, token, tid, type, required_document: documentName, offline, unitPrice });
        setPhase('document');
      };

      // ── GATE MODE: pojedynczy atomowy skan + obsługa offline ──
      if (token) {
        try {
          const outcome = await gate.scan(eventId, code, {
            online: navigator.onLine, confirmation: decision || undefined,
          });
          if (checkExpiry().expired) return;
          if (!gate.getDeviceToken(eventId)) {
            setGateToken(null);
            setGateInfo(null);
            setManifestInfo(null);
            setPendingCount(gate.getQueueLength(eventId));
            setSyncWarning('Token bramki jest nieważny. Skontaktuj się z organizatorem.');
            setPhase('scanning');
            return;
          }
          setPendingCount(gate.getQueueLength(eventId));
          if (!gate.getCachedManifest(eventId)) setManifestInfo(null);

          if (outcome.result === 'document_required') {
            askForDocument(outcome.ticket?.type, outcome.ticket?.required_document, outcome.ticket?.tid,
              outcome.offline, outcome.ticket?.unit_price);
            return;
          }

          const details: TicketDetails = {
            attendee_name: outcome.ticket?.attendee,
            notice: outcome.message,
            hold: !cameraSource.current || outcome.time_uncertain,
            ticket_code: outcome.ticket?.code,
            offline: outcome.offline,
            ticket_type: outcome.ticket?.type,
            used_at: outcome.ticket?.used_at || undefined,
          };

          if (outcome.admit === true && !outcome.is_duplicate && outcome.result === 'admit') {
            setTicketDetails(details);
            setPhase('success');
            setScanCount((c) => c + 1);
          } else {
            setErrorMessage(
              (outcome.offline ? '[OFFLINE] ' : '') +
                (outcome.message || 'Bilet odrzucony')
            );
            setTicketDetails(details);
            setPhase('error');
          }
        } catch {
          setErrorMessage('Błąd skanowania');
          setPhase('error');
        }
        return;
      }

      // ── LEGACY MODE: organizator online (verify + mark) ──
      // Utrata odpowiedzi po wysłaniu zapisu nie przesądza, czy wejście zostało zapisane.
      let marking = false;
      const showUnconfirmed = () => {
        setTicketDetails({ organizerIssue: marking ? 'mark' : 'verify' });
        setErrorMessage(marking
          ? 'Wejście mogło zostać zapisane. Nie wpuszczaj ponownie i nie skanuj tego biletu drugi raz, dopóki nie sprawdzisz ostatnich wejść.'
          : 'Nie udało się sprawdzić biletu. Sprawdź połączenie z internetem i zeskanuj bilet ponownie.');
        setPhase('error');
      };
      try {
        // Step 1: Verify
        const verifyRes = await apiClient.post('/tickets/verify/', {
          code,
          event_id: eventId,
        }, { timeout: ORGANIZER_REQUEST_TIMEOUT });

        const data = verifyRes.data;
        if (data?.valid === false || data?.success === false) {
          setErrorMessage(data.message || 'Nie udało się potwierdzić biletu.');
          setPhase('error');
          return;
        }
        if (!data || (!data.ticket_code && data.valid !== true && data.success !== true)) {
          showUnconfirmed();
          return;
        }
        // Po decyzji ponownie sprawdź ten sam bilet i obowiązujący dokument.
        if (decision && (decision.tid !== data.ticket_code || decision.type !== data.ticket_type ||
            decision.required_document !== data.required_document || gate.getDeviceToken(eventId))) {
          setErrorMessage('Dane biletu lub bramki uległy zmianie. Zeskanuj bilet ponownie.');
          setPhase('error');
          return;
        }
        if (data.required_document && !decision) {
          askForDocument(data.ticket_type, data.required_document, data.ticket_code, false, data.unit_price);
          return;
        }
        const details: TicketDetails = {
          hold: !cameraSource.current,
          attendee_name: data.attendee_name,
          ticket_code: data.ticket_code,
          ticket_type: data.ticket_type,
          event_title: data.event?.title,
          order_number: data.ticket?.order_number,
        };

        // Step 2: Mark as used
        marking = true;
        const markRes = await apiClient.post('/tickets/mark-used/', {
          code: data.ticket_code || code, event_id: eventId, ...(decision && { document_verified: true }),
        }, { timeout: ORGANIZER_REQUEST_TIMEOUT });

        if (markRes.data?.success === true) {
          setTicketDetails(details);
          setPhase('success');
          setScanCount((c) => c + 1);
        } else if (markRes.data?.success === false) {
          setErrorMessage(markRes.data.message || 'Nie udało się oznaczyć biletu');
          setTicketDetails(details);
          setPhase('error');
        } else {
          showUnconfirmed();
        }
      } catch (err: any) {
        const status = err?.response?.status;
        if (!status || status === 408 || status === 429 || status >= 500) {
          showUnconfirmed();
          return;
        }
        const msg = err?.response?.data?.message || err?.response?.data?.error;

        if (status === 409) {
          // Zmiana między weryfikacją i zapisem może oznaczać również zwrot.
          const usedAt = err?.response?.data?.used_at;
          setErrorMessage(msg || (usedAt ? 'Bilet został już wykorzystany' : 'Nie udało się potwierdzić wejścia.'));
          if (usedAt) setTicketDetails({ used_at: usedAt });
        } else if (status === 403) {
          setErrorMessage(msg || 'Brak uprawnień do tego biletu');
        } else if (status === 404) {
          setErrorMessage('Nie znaleziono biletu o podanym kodzie');
        } else {
          setErrorMessage(msg || 'Nie udało się potwierdzić biletu.');
        }

        setPhase('error');
      }
    },
    [eventId, isOrganizer, prompt, setPhase, checkExpiry, invalidateDocument]
  );

  const handleScan = useCallback(
    (decodedText: string) => {
      if (currentPhase.current !== 'scanning' || !decodedText.trim() || document.hidden) return false;
      void processTicket(decodedText, 'scanning');
      return currentPhase.current !== 'scanning';
    },
    [processTicket]
  );

  const handleManualSubmit = () => {
    const trimmed = manualCode.trim();
    if (trimmed) void processTicket(trimmed, 'manual');
  };

  const handleScanNext = useCallback(() => {
    if (!['success', 'error', 'denied'].includes(currentPhase.current) || checkExpiry().expired) return;
    setPhase('scanning');
    setErrorMessage('');
    setTicketDetails(null);
  }, [setPhase, checkExpiry]);

  const scannerActive = hydrated && loadedEvent === eventId && Number.isSafeInteger(eventId) && eventId > 0
    && !storageBlocked && !expired && !pairingCode && !handedOff && (!!gateToken || (isOrganizer && !pendingCount));
  const signals = useScanFeedback(scannerActive, phase);
  const wake = useScannerWakeLock(scannerActive && (cameraActive || phase === 'manual' || checkingDocument));
  const automatic = scannerActive && phase === 'success' && autoNext && !held && !ticketDetails?.hold;
  useEffect(() => {
    // Don't erase an unread result while the phone is asleep or in another app.
    if (!automatic) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        if (!document.hidden && currentPhase.current === 'success') handleScanNext();
      }, SUCCESS_MS);
    };
    document.addEventListener('visibilitychange', schedule);
    schedule();
    return () => {
      document.removeEventListener('visibilitychange', schedule);
      window.clearTimeout(timer);
    };
  }, [automatic, handleScanNext]);

  const chooseReason = () => {
    if (currentPhase.current !== 'document' || checkExpiry().expired) return;
    refusalNonce.current = null;
    setReason(null);
    setPhase('refusal');
  };

  const backFromRefusal = () => {
    if (currentPhase.current !== 'refusal' || checkExpiry().expired) return;
    if (!errorMessage) {
      setPhase('document');
      return;
    }
    // Po utracie odpowiedzi nie zmieniaj decyzji na wpuszczenie w tym samym skanie.
    setPrompt(null);
    setErrorMessage('');
    setPhase('scanning');
  };

  const saveRefusal = async () => {
    const saving = () => currentPhase.current === 'savingRefusal';
    if (currentPhase.current !== 'refusal' || !prompt || !reason || checkExpiry().expired) return;
    const sameGate = () => prompt.eventId === eventId && prompt.token === gate.getDeviceToken(eventId)
      && (prompt.token || isOrganizer);
    if (!sameGate()) return invalidateDocument();
    setPhase('savingRefusal');
    setErrorMessage('');
    try {
      // Powtórzenie po utracie odpowiedzi dotyczy dokładnie tej samej decyzji.
      refusalNonce.current ??= crypto.randomUUID();
      const { queued } = await gate.refuseEntry(eventId, prompt, reason, refusalNonce.current);
      if (checkExpiry().expired || !saving()) return;
      if (!sameGate()) return invalidateDocument();
      setPendingCount(gate.getQueueLength(eventId));
      setTicketDetails({ notice: refusalReasons[reason], offline: queued });
      setPrompt(null);
      setPhase('denied');
    } catch (error) {
      if (checkExpiry().expired || !saving()) return;
      if (!sameGate()) return invalidateDocument();
      setErrorMessage((error instanceof Error && error.name === 'Error' && error.message)
        || 'Nie udało się potwierdzić zapisu odmowy. Spróbuj ponownie.');
      setPhase('refusal');
    }
  };

  // Auth loading
  if (!hydrated || !Object.is(loadedEvent, eventId)) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4" />
          <p className="text-gray-300">Ładowanie...</p>
        </div>
      </div>
    );
  }

  if (!Number.isSafeInteger(eventId) || eventId < 1) return <h1>Nieprawidłowy numer wydarzenia.</h1>;

  if (storageBlocked) return (
    <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
      <h1 className="mx-auto mb-4 max-w-md text-2xl font-semibold">Skaner biletów</h1>
      <p className="mx-auto max-w-md" role="alert">{pairingMessages.storage}</p>
    </div>
  );

  if (pairingCode) {
    const problem = pendingCount ? 'pending' : gateToken ? 'connected' : pairingError;
    return (
      <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <section className="mx-auto max-w-md space-y-5 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
          <ScanLine className="h-10 w-10 text-indigo-300" aria-hidden />
          <h1 className="text-2xl font-semibold">Połącz telefon z bramką</h1>
          <p>Wydarzenie #{eventId}</p>
          {problem && <p role="alert" className="text-amber-300">{pairingMessages[problem]}</p>}
          {(!problem || problem === 'network') && <>
            <p className="text-gray-300">Potwierdź, jeśli kod QR pochodzi od organizatora. Ten telefon będzie mógł sprawdzać bilety i rejestrować wejścia.</p>
            <p className="text-sm text-gray-300">Połączenie zostanie zapisane na tym urządzeniu. Po pracy wyślij skany i odłącz bramkę w ustawieniach skanera.</p>
            {!isOnline && <p className="text-amber-300" role="status">Do połączenia potrzebujesz internetu.</p>}
            <button type="button" disabled={syncing || !isOnline} onClick={connectByQr}
              className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">
              {syncing ? 'Łączenie…' : 'Połącz bramkę'}
            </button>
          </>}
          <button type="button" disabled={syncing}
            onClick={() => { setPairingCode(null); setPairingError(null); }}
            className="w-full rounded-lg border border-gray-600 p-3 disabled:opacity-50">
            {problem ? 'Wróć do skanera' : 'Anuluj'}
          </button>
        </section>
      </div>
    );
  }

  if (handedOff && signedIn) {
    return (
      <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <section className="mx-auto max-w-md space-y-4 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
          <CheckCircle className="h-10 w-10 text-emerald-300" />
          <h1 className="text-2xl font-semibold">Skany przekazane</h1>
          <p role="status">{syncWarning}</p>
          <p className="text-sm text-gray-300">Przed przekazaniem telefonu obsłudze wyloguj się z konta organizatora.</p>
          <Link className="block rounded-lg bg-indigo-600 p-3 text-center font-semibold"
            href={`/bilety/organizator/zarzadzaj/${eventId}/bramki#sprawdzenie`}>Sprawdź wejścia</Link>
          <Link className="block rounded-lg border border-amber-500 p-3 text-center font-semibold text-amber-200"
            href={`/bilety/organizator/zarzadzaj/${eventId}/bramki/odmowy`}>Sprawdź historię odmów</Link>
          <button type="button" className="w-full rounded-lg border border-gray-600 p-3"
            onClick={() => { setPhase('setup'); setHandedOff(false); }}>Ustaw nową bramkę</button>
        </section>
      </div>
    );
  }

  if (!gateToken && pendingCount > 0) {
    const returnTo = encodeURIComponent(`/bilety/skaner/${eventId}`);
    return (
      <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <section className="mx-auto max-w-md space-y-4 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
          <ScanLine className="h-10 w-10 text-amber-300" />
          <h1 className="text-2xl font-semibold">Niewysłane skany ({pendingCount})</h1>
          {expired && <p className="text-amber-300">Dostęp do bramki wygasł. Automatyczna synchronizacja jest już niedostępna.</p>}
          <p>Wydarzenie #{eventId}. Przekaż urządzenie organizatorowi. Zachowaj dane przeglądarki do czasu potwierdzenia odbioru.</p>
          <p className="text-sm text-gray-300">Właściciel wydarzenia lub administrator może przekazać skany do sprawdzenia. Dopiero wtedy podłącz nową bramkę. Samo przekazanie nie potwierdza wejść.</p>
          {syncWarning && <p role="alert" className="text-amber-300">{syncWarning}</p>}
          {signedIn ? (
            <button type="button" onClick={transferQueue} disabled={!isOnline || syncing}
              className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">
              {syncing ? 'Przekazywanie…' : 'Przekaż do sprawdzenia'}
            </button>
          ) : (
            <Link href={`/logowanie?redirect=${returnTo}`} className="block rounded-lg bg-indigo-600 p-3 text-center font-semibold">
              Logowanie organizatora
            </Link>
          )}
          {!isOnline && <p className="text-amber-300">Połącz urządzenie z internetem.</p>}
          <p className="text-sm text-gray-300">Loguj się tylko na zaufanym urządzeniu. Wyloguj się przed oddaniem go obsłudze.</p>
        </section>
      </div>
    );
  }

  if (expired && !retryPairing) {
    return (
      <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <section className="mx-auto max-w-md space-y-4 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700">
          <Ban className="h-10 w-10 text-amber-300" aria-hidden />
          <h1 className="text-2xl font-semibold" aria-live="polite">Dostęp do bramki wygasł</h1>
          <p>Wydarzenie #{eventId} zakończyło się. Skaner nie przyjmuje już nowych wejść.</p>
          {pendingCount > 0 ? <>
            <p className="text-amber-300">Niewysłane skany ({pendingCount})</p>
            <p>Połącz telefon z internetem i zostaw tę stronę otwartą. Na wysłanie każdego skanu masz do 12 godzin od jego wykonania. Zachowaj dane przeglądarki do potwierdzenia odbioru.</p>
            <button type="button" disabled={!isOnline || syncing}
              onClick={async () => {
                setSyncing(true);
                try { await syncQueue(); } catch { setSyncWarning('Ponów synchronizację. Zachowaj dane przeglądarki.'); }
                finally { setSyncing(false); }
              }}
              className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">
              {syncing ? 'Wysyłanie…' : 'Wyślij wcześniejsze skany'}
            </button>
          </> : <>
            <p className="text-gray-300">Nie ma oczekujących skanów. Telefon został odłączony od bramki.</p>
            <button type="button" className="w-full rounded-lg border border-gray-600 p-3"
              onClick={() => setRetryPairing(true)}>Wprowadź nowy token</button>
          </>}
          {syncWarning && <p role="alert" className="text-amber-300">{syncWarning}</p>}
        </section>
      </div>
    );
  }

  if ((!isOrganizer || expired) && !gateToken) {
    return (
      <div className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <form className="mx-auto max-w-md space-y-5 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700"
          onSubmit={(e) => { e.preventDefault(); void handleSaveGateToken(); }}>
          <ScanLine className="h-10 w-10 text-indigo-300" />
          <h1 className="text-2xl font-semibold">Połącz skaner z bramką</h1>
          <p className="text-gray-300">Wydarzenie #{eventId}. Zeskanuj kod QR bramki aparatem telefonu lub wklej token od organizatora.</p>
          <p className="text-sm text-gray-400">Jeśli po zeskanowaniu kodu pojawiło się logowanie, po zalogowaniu zeskanuj kod ponownie.</p>
          {syncWarning && <p role="alert" className="text-amber-300">{syncWarning}</p>}
          <label className="block">Token bramki
            <input type="password" autoComplete="off" value={gateTokenInput}
              onChange={(e) => setGateTokenInput(e.target.value)}
              className="mt-2 w-full rounded-lg border border-gray-600 bg-gray-800 p-3" />
          </label>
          <button type="submit" disabled={!gateTokenInput.trim() || syncing}
            className="w-full rounded-lg bg-indigo-600 p-3 font-semibold disabled:opacity-50">
            {syncing ? 'Łączenie…' : 'Połącz bramkę'}
          </button>
          <p className="text-sm text-gray-400">Token zostanie zapisany na tym urządzeniu. Po pracy wyślij skany i odłącz bramkę w ustawieniach skanera.</p>
        </form>
      </div>
    );
  }

  const inputDisabled = syncing || !canChangeInput(phase);
  const organizerIssue = ticketDetails?.organizerIssue;
  const unlockSound = signals.soundSupported && signals.sound && !signals.soundReady;
  const wakeDescription = {
    unsupported: 'Przeglądarka nie obsługuje tej opcji. Zmień czas wygaszania w telefonie.',
    inactive: wake.enabled ? 'Działa, gdy skaner jest aktywny.' : 'Obowiązują ustawienia telefonu.',
    active: 'Ekran pozostanie włączony podczas skanowania.',
    pending: 'Włączamy ochronę przed wygaszeniem.',
    failed: 'Telefon może wygasić ekran. Dotknij ekranu, aby ponowić próbę.',
  }[wake.status];

  return (
    <>
    {phase === 'document' && prompt && (
      <section role="alertdialog" aria-modal="true" aria-labelledby="check-heading" aria-describedby="check-details"
        onKeyDown={event => { if (event.key === 'Escape') chooseReason(); }}
        className="fixed inset-0 z-[1100] overflow-y-auto bg-amber-100 px-5 py-6 text-amber-950">
        <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-5">
          <div className="text-center">
            <IdCard className="mx-auto mb-2 h-14 w-14" aria-hidden="true" />
            <h2 id="check-heading" ref={promptHeading} tabIndex={-1}
              className="text-3xl font-bold outline-none">Sprawdź dokument</h2>
            <p className="mt-2 text-sm">{prompt.offline ? 'Offline · ' : ''}Wejście czeka na Twoją decyzję.</p>
          </div>
          <div id="check-details" className="space-y-3 rounded-2xl bg-white/80 p-5 [overflow-wrap:anywhere]">
            <p className="text-lg font-semibold">{prompt.type}
              {prompt.unitPrice && <span className="whitespace-nowrap"> · {prompt.unitPrice} zł</span>}
            </p>
            <div className="border-t border-amber-200 pt-3">
              <p className="text-sm">Poproś o okazanie dokumentu</p>
              <p className="mt-1 text-xl font-bold">{prompt.required_document}</p>
            </div>
            <p className="text-sm">Sprawdź ważność dokumentu i uprawnienie do tego biletu. Nie zapisuj danych z dokumentu.</p>
          </div>
          <div className="space-y-3">
            <button type="button" onClick={() => void processTicket(prompt.code, 'document')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-3 py-4 text-lg font-bold text-white active:bg-emerald-950">
              <CheckCircle aria-hidden="true" /> Potwierdź i wpuść
            </button>
            <button type="button" onClick={chooseReason}
              className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-red-800 bg-white px-3 py-3 text-lg font-bold text-red-800 active:bg-red-50">
              <Ban aria-hidden="true" /> Odmów wejścia
            </button>
          </div>
        </div>
      </section>
    )}
    {choosingReason && prompt && (
      <section role="dialog" aria-modal="true" aria-labelledby="refusal-heading" aria-describedby="refusal-detail"
        onKeyDown={event => { if (event.key === 'Escape' && !errorMessage) backFromRefusal(); }}
        className="fixed inset-0 z-[1100] overflow-y-auto bg-gray-950 px-5 py-5 text-white">
        <div className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-4">
          <div className="text-center">
            <Ban className="mx-auto mb-2 size-10 text-red-300" aria-hidden />
            <h2 id="refusal-heading" ref={promptHeading} tabIndex={-1}
              className="text-3xl font-bold outline-none">Powód odmowy</h2>
            <p id="refusal-detail" className="mt-2 text-sm text-gray-200">
              Wybierz jeden powód. Zapis odmowy nie zużyje biletu.
            </p>
          </div>
          <fieldset className="space-y-2" disabled={phase === 'savingRefusal' || !!errorMessage}>
            <legend className="sr-only">Powód odmowy wejścia</legend>
            {(Object.keys(refusalReasons) as RefusalReason[]).map(value => (
              <label key={value} className={`flex min-h-14 items-center gap-3 rounded-xl border-2 px-4 py-3 font-semibold ${
                reason === value ? 'border-red-300 bg-red-950' : 'border-gray-600 bg-gray-900'
              }`}>
                <input type="radio" name="refusal" value={value} checked={value === reason}
                  className="size-5 shrink-0 accent-red-600" onChange={() => setReason(value)} />
                {refusalReasons[value]}
              </label>
            ))}
          </fieldset>
          {errorMessage && <p role="alert" className="rounded-xl bg-red-950 p-3 text-red-100">{errorMessage}</p>}
          <button type="button" disabled={!reason || phase === 'savingRefusal'} onClick={saveRefusal}
            className="min-h-14 w-full rounded-xl bg-red-700 px-3 py-3 text-lg font-bold disabled:bg-gray-700 disabled:text-gray-300">
            {phase === 'savingRefusal' ? 'Zapisywanie…' : errorMessage ? 'Ponów zapis odmowy' : 'Zapisz odmowę'}
          </button>
          <button type="button" disabled={phase === 'savingRefusal'} onClick={backFromRefusal}
            className="min-h-12 w-full rounded-xl border border-gray-500 px-3 py-3 font-semibold disabled:opacity-50">
            {errorMessage ? 'Pomiń zapis i wróć do skanowania' : 'Wróć do kontroli dokumentu'}
          </button>
        </div>
      </section>
    )}
    <div inert={checkingDocument} className="relative flex min-h-[calc(100dvh-5rem)] flex-col bg-gray-900">
      {/* Header */}
      <div className="bg-gray-900/90 backdrop-blur-sm px-4 py-3 flex flex-wrap gap-y-2 items-center justify-between z-10 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <ScanLine className="w-6 h-6 text-indigo-400" />
          <h1 className="text-lg font-semibold text-white">{!gateToken && isOrganizer ? 'Skaner organizatora' : 'Skaner biletów'}</h1>
        </div>
        <div className="flex items-center gap-3">
          {gateToken && (
            <span
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full ${
                isOnline ? 'bg-green-900/60 text-green-300' : 'bg-amber-900/60 text-amber-300'
              }`}
              title={isOnline ? 'Online' : 'Offline — skany w kolejce'}
            >
              {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {isOnline ? 'Online' : manifestInfo ? 'Offline' : 'Brak połączenia'}
              {pendingCount > 0 && (
                <span className="ml-1 bg-white/20 rounded px-1">{pendingCount}</span>
              )}
            </span>
          )}
          <button
            onClick={() => toggleInput('setup')}
            disabled={inputDisabled}
            aria-expanded={phase === 'setup'}
            className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${
              gateToken ? 'bg-indigo-700 text-white' : 'bg-gray-800 text-gray-300 hover:text-white'
            }`}
            title="Ustawienia bramki"
          >
            <Settings className="w-5 h-5" />
          </button>
          <button
            onClick={() => toggleInput('manual')}
            disabled={inputDisabled}
            aria-expanded={phase === 'manual'}
            className="p-2 rounded-lg bg-gray-800 text-gray-300 hover:text-white transition-colors disabled:opacity-40"
            title="Wpisz kod ręcznie"
          >
            <Keyboard className="w-5 h-5" />
          </button>
        </div>
      </div>

      {phase === 'scanning' && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 bg-gray-900 px-4 py-1.5 text-xs text-gray-300">
          <span className="inline-flex items-center gap-1.5">
            <Repeat2 aria-hidden className="size-4 text-indigo-300" />{autoNext ? 'Tryb automatyczny' : 'Powrót ręczny'}
          </span>
          {scanCount > 0 && <span>Wejścia <strong className="tabular-nums text-white">{scanCount}</strong></span>}
          {wake.status === 'active' && <span className="inline-flex items-center gap-1.5">
            <Sun className="size-4 text-amber-300" aria-hidden />Bez wygaszania
          </span>}
          {unlockSound && <button type="button" onClick={signals.activateSound}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white">
            <Volume2 className="size-4" aria-hidden />Włącz dźwięk
          </button>}
          {wake.enabled && (wake.status === 'failed' || wake.status === 'unsupported') &&
            <span className="text-amber-200">Ekran może się wygasić.</span>}
        </div>
      )}

      {isOrganizer && !gateToken && !isOnline && (
        <p role="status" className="bg-amber-950 px-4 py-2 text-sm text-amber-200">
          Brak internetu. Skaner organizatora wymaga połączenia. Tryb offline działa na sparowanej bramce z aktualną listą biletów.
        </p>
      )}

      {gateToken && gateInfo && (
        <div className="bg-gray-800 px-4 py-2 text-sm text-gray-200">
          <strong>{gateInfo.event_title} · {gateInfo.gate_name}</strong>
          <p>{entryWindowLabel(gateInfo)}</p>
          {manifestInfo && <p className="text-xs text-emerald-300">
            Lista z {polishClock.format(Date.parse(manifestInfo.generated_at))} · offline do {polishClock.format(gate.usableUntil(manifestInfo))} (czas polski)
          </p>}
          {manifestInfo && isOnline && <p role="status" className={offlinePage === 'ready' ? 'text-sm text-emerald-300' : 'text-sm text-amber-300'}>
            {offlinePage === 'ready' ? 'Skaner gotowy do pracy offline.'
              : offlinePage === 'waiting' ? 'Trwa zapisywanie skanera. Nie odłączaj internetu.'
              : 'Nie potwierdzono zapisu skanera. Pozostań online i odśwież stronę.'}
          </p>}
        </div>
      )}
      {gateToken && (refreshFailed || (!isOnline && !manifestInfo)) && (
        <p role="status" className="bg-amber-950 px-4 py-2 text-sm text-amber-200">
          {manifestInfo ? 'Nie udało się odświeżyć listy. Ostatnie zakupy i zwroty mogą być niewidoczne.'
            : 'Brak aktualnej listy. Połącz się z internetem i odśwież listę w ustawieniach bramki.'}
        </p>
      )}
      {gateToken && pendingCount > 0 && (
        <p className="bg-gray-800 px-4 pb-2 text-xs text-amber-300">
          Niewysłane skany ({pendingCount}). Połącz się z internetem przed odłączeniem bramki, najpóźniej w ciągu 12 godzin.
        </p>
      )}
      {syncWarning && (
        <div role="alert" className="flex items-center justify-between gap-2 bg-amber-100 px-4 py-3 text-sm text-amber-950">
          {syncWarning}
          <button onClick={() => { gate.dismissConflicts(eventId); setSyncWarning(''); }} className="underline">Zamknij</button>
        </div>
      )}

      {/* Gate setup panel */}
      {phase === 'setup' && (
        <div className="z-10 space-y-4 border-b border-gray-700 bg-gray-800 px-4 py-4">
          <section aria-label="Ustawienia skanowania" className="mx-auto max-w-xl">
            <h2 className="text-lg font-semibold text-white">Ustawienia skanowania</h2>
            <div className="divide-y divide-gray-700">
              <ScanOption icon={Repeat2} label="Automatyczny powrót" checked={autoNext} onChange={toggleAuto}
                detail="Po udanym skanie QR aparat wróci po 2 sekundach. Przy uldze poczeka na decyzję." />
              <ScanOption icon={Volume2} label="Dźwięki" checked={signals.sound} disabled={!signals.soundSupported}
                onChange={signals.toggleSound}
                detail={signals.soundSupported ? 'Krótki sygnał przy wejściu, dwa przy kontroli dokumentu, niski przy odmowie.' : 'Dźwięki są niedostępne w tej przeglądarce.'} />
              <ScanOption icon={Vibrate} label="Wibracje" checked={signals.vibration} disabled={!signals.vibrationSupported}
                onChange={signals.toggleVibration}
                detail={signals.vibrationSupported ? 'Krótkie przy wejściu, podwójne przy kontroli, długie przy odmowie.' : 'Wibracje są niedostępne w tej przeglądarce.'} />
              <ScanOption icon={Sun} label="Nie wygaszaj ekranu" checked={wake.enabled} disabled={wake.status === 'unsupported'}
                onChange={wake.toggle} detail={wakeDescription} />
            </div>
            <button type="button" disabled={syncing} onClick={() => toggleInput('setup')}
              className="mt-2 min-h-11 w-full rounded-xl bg-indigo-600 px-4 font-semibold text-white disabled:opacity-50">
              Wróć do skanowania
            </button>
          </section>
          <div className="mx-auto max-w-xl space-y-3 border-t border-gray-600 pt-4">
          {gateToken ? (
            <>
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-300">
                  <p className="text-white font-medium">Bramka połączona</p>
                  {manifestInfo ? (
                    <p className="text-xs text-gray-400">
                      Lista offline · {manifestInfo.valid_count} {pluralPl(manifestInfo.valid_count, TICKET_FORMS)} ·{' '}
                      {new Date(manifestInfo.generated_at).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' })}
                      <br />Lista jest ważna maksymalnie 30 minut. Bez internetu bramki wykrywają wzajemne duplikaty dopiero po synchronizacji.
                    </p>
                  ) : (
                    <p className="text-xs text-amber-400">Dostępna tylko weryfikacja online. Aby przygotować listę offline, wybierz „Synchronizuj”.</p>
                  )}
                </div>
                <button
                  onClick={handleSyncManifest}
                  disabled={syncing || !isOnline}
                  className="flex items-center gap-1 px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
                >
                  <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                  Synchronizuj
                </button>
              </div>
              <button
                onClick={handleDisconnectGate}
                disabled={syncing}
                className="text-xs text-red-400 hover:text-red-300 transition-colors"
              >
                Odłącz bramkę
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-300">
                Wklej token bramki, aby skanować również przy utracie połączenia.
              </p>
              <div className="flex gap-2">
                <input
                  type="password" autoComplete="off"
                  value={gateTokenInput}
                  onChange={(e) => setGateTokenInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveGateToken()}
                  placeholder="Token bramki (X-Gate-Token)..."
                  className="min-w-0 flex-1 bg-gray-700 text-white border border-gray-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={handleSaveGateToken}
                  disabled={!gateTokenInput.trim() || syncing}
                  className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
                >
                  {syncing ? 'Łączenie...' : 'Połącz'}
                </button>
              </div>
            </>
          )}
          </div>
        </div>
      )}

      {/* Manual input bar */}
      {phase === 'manual' && (
        <div className="z-10 grid gap-2 border-b border-gray-700 bg-gray-800 px-4 py-3 sm:grid-cols-[1fr_auto]">
          <p id="manual-ticket-hint" className="text-sm text-gray-200 sm:col-span-2">
            Zatwierdzenie ważnego biletu zapisze wejście. Jeśli wymagany jest dokument, najpierw poprosimy o jego sprawdzenie.
          </p>
          <input
            aria-label="Kod biletu"
            aria-describedby="manual-ticket-hint"
            value={manualCode}
            autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            onChange={(e) => setManualCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.repeat && handleManualSubmit()}
            placeholder="Wpisz kod biletu..."
            className="min-h-11 min-w-0 bg-gray-700 text-white border border-gray-600 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            autoFocus
          />
          <button
            type="button"
            onClick={handleManualSubmit}
            disabled={!manualCode.trim()}
            className="min-h-11 px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
          >
            Zarejestruj wejście
          </button>
        </div>
      )}

      {/* Camera viewfinder */}
      <div className={phase === 'setup' ? 'hidden' : 'relative flex flex-1 items-center justify-center overflow-hidden'}>
        <QRScanner
          onCameraActive={setCameraActive}
          onScan={handleScan}
          paused={phase !== 'scanning'}
          className="w-full py-3"
        />

        {phase === 'manual' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gray-900/90 px-4 text-center text-gray-200">
            <p>Odczyt kodów z aparatu wstrzymany</p>
            <button type="button" disabled={syncing} onClick={() => toggleInput(phase)}
              className="rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white disabled:opacity-50">
              Wróć do skanowania
            </button>
          </div>
        )}

        {/* Loading overlay */}
        {phase === 'loading' && (
          <div className="absolute inset-0 bg-gray-900/80 backdrop-blur-sm flex items-center justify-center z-20">
            <div className="text-center">
              <div className="animate-spin rounded-full h-16 w-16 border-4 border-indigo-400 border-t-transparent mx-auto mb-4" />
              <p className="text-white text-xl font-medium">Weryfikacja biletu...</p>
            </div>
          </div>
        )}

        {phase === 'denied' && (
          <div className="fixed inset-0 z-[1100] flex items-center justify-center overflow-y-auto bg-gray-900 p-5 text-center text-white">
            <div className="my-auto max-w-sm">
              <Ban className="mx-auto mb-3 h-16 w-16 text-red-300" aria-hidden="true" />
              <div role="status">
                <h2 className="text-3xl font-bold">Odmowa wejścia</h2>
                <p className="mt-3 text-xl font-bold text-red-200">{ticketDetails?.notice}</p>
                <p className="mt-2">{ticketDetails?.offline
                  ? 'Odmowa zapisana na telefonie. Połącz się z internetem, aby wysłać ją do organizatora.'
                  : 'Zapisano odmowę w historii bramki.'}</p>
                <p className="mt-2">Bilet nie został wykorzystany. Można go zeskanować ponownie po okazaniu dokumentu.</p>
              </div>
              <button type="button" onClick={handleScanNext}
                className="mt-6 w-full rounded-xl bg-white px-3 py-4 text-lg font-bold text-gray-900">
                Skanuj kolejny
              </button>
            </div>
          </div>
        )}

        {/* Success overlay */}
        {phase === 'success' && (
          <div className="fixed inset-0 z-[1100] flex items-center justify-center overflow-y-auto bg-emerald-800 px-5 py-6 text-white">
            <div className="my-auto w-full max-w-sm text-center [overflow-wrap:anywhere]">
              <CheckCircle aria-hidden className="mx-auto mb-3 size-20" />
              <div role="status">
                <h2 className="mb-2 text-4xl font-bold">SUKCES</h2>
                <p className="mb-4 text-lg text-emerald-50">
                  {ticketDetails?.offline ? ticketDetails.notice : 'Bilet oznaczony jako wykorzystany'}
                </p>
              </div>

              {ticketDetails && (
                <div className="bg-white/20 rounded-xl p-4 mb-8 text-left space-y-1">
                  {ticketDetails.attendee_name && (
                    <p className="text-white">
                      <span className="text-green-200 text-sm">Uczestnik:</span>{' '}
                      <span className="font-medium">{ticketDetails.attendee_name}</span>
                    </p>
                  )}
                  {ticketDetails.ticket_type && (
                    <p className="text-white">
                      <span className="text-green-200 text-sm">Typ:</span>{' '}
                      <span className="font-medium">{ticketDetails.ticket_type}</span>
                    </p>
                  )}
                  {ticketDetails.ticket_code && (
                    <p className="text-white">
                      <span className="text-green-200 text-sm">Kod:</span>{' '}
                      <span className="font-mono text-sm">{ticketDetails.ticket_code}</span>
                    </p>
                  )}
                  {ticketDetails.order_number && (
                    <p className="text-white">
                      <span className="text-green-200 text-sm">Zamówienie:</span>{' '}
                      <span className="font-mono text-sm">{ticketDetails.order_number}</span>
                    </p>
                  )}
                </div>
              )}

              {automatic && (
                <div className="mb-3">
                  <p className="text-sm">Powrót do skanowania za 2 sekundy</p>
                  <button type="button" onClick={() => setHeld(true)}
                    className="mt-2 min-h-11 w-full rounded-xl border border-emerald-200 font-semibold">
                    Zatrzymaj wynik
                  </button>
                </div>
              )}
              <button type="button" onClick={handleScanNext}
                className="w-full rounded-xl bg-white py-4 text-xl font-bold text-emerald-900 hover:bg-emerald-50"
              >
                <Camera className="w-6 h-6 inline mr-2" />
                Skanuj kolejny
              </button>
            </div>
          </div>
        )}

        {/* Error overlay */}
        {phase === 'error' && (
          <div className={`fixed inset-0 z-[1100] flex items-center justify-center overflow-y-auto px-5 py-6 text-white ${organizerIssue ? 'bg-amber-950' : 'bg-red-800'}`}>
            <div className="my-auto w-full max-w-sm text-center [overflow-wrap:anywhere]">
              {organizerIssue
                ? <WifiOff aria-hidden className="mx-auto mb-3 size-16 text-amber-200" />
                : <XCircle aria-hidden className="mx-auto mb-3 size-20" />}
              <div role="alert">
                <h2 className={organizerIssue ? 'mb-2 text-3xl font-bold' : 'mb-2 text-4xl font-bold'}>
                  {organizerIssue === 'mark' ? 'Niepewny zapis wejścia' : organizerIssue ? 'Brak potwierdzenia' : 'BŁĄD'}
                </h2>
                <p className={organizerIssue ? 'mb-6 text-lg' : 'mb-6 text-lg text-red-50'}>{errorMessage}</p>
              </div>

              {organizerIssue === 'mark' && (
                <Link href={`/bilety/organizator/zarzadzaj/${eventId}/bramki/wejscia`}
                  className="mb-3 block rounded-xl bg-amber-200 px-3 py-4 text-lg font-bold text-amber-950">
                  Sprawdź ostatnie wejścia
                </Link>
              )}

              {ticketDetails?.used_at && (
                <div className="bg-white/20 rounded-xl p-4 mb-4 text-left">
                  <p className="text-white">
                    <span className="text-red-200 text-sm">Wykorzystany:</span>{' '}
                    <span className="font-medium">{ticketDetails.used_at}</span>
                  </p>
                </div>
              )}

              {ticketDetails?.ticket_code && (
                <div className="bg-white/20 rounded-xl p-4 mb-8 text-left">
                  <p className="text-white">
                    <span className="text-red-200 text-sm">Kod:</span>{' '}
                    <span className="font-mono text-sm">{ticketDetails.ticket_code}</span>
                  </p>
                </div>
              )}

              <button
                onClick={handleScanNext}
                className={`w-full py-4 bg-white rounded-xl text-xl font-bold transition-colors active:scale-95 ${organizerIssue ? 'text-amber-950 hover:bg-amber-50' : 'text-red-700 hover:bg-red-50'}`}
              >
                <Camera className="w-6 h-6 inline mr-2" />
                {organizerIssue === 'verify' ? 'Wróć do skanowania' : 'Skanuj kolejny'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="bg-gray-900/90 backdrop-blur-sm px-4 py-3 border-t border-gray-700 z-10">
        <a
          href={isOrganizer ? '/moje-wydarzenia' : '/bilety/skaner'}
          className="text-indigo-400 hover:text-indigo-300 text-sm transition-colors"
        >
          {isOrganizer ? '← Wróć do moich wydarzeń' : '← Wybierz wydarzenie'}
        </a>
      </div>
    </div>
    </>
  );
}
