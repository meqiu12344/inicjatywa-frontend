'use client';

import { useState, useEffect, useCallback, useRef, use } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { entryWindowLabel } from '@/lib/gate/entryWindow';
import { ScanLine, CheckCircle, XCircle, Camera, CameraOff, Keyboard, Wifi, WifiOff, Settings, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api/client';
import { useAuthStore, useHydration } from '@/lib/auth/store';
import * as gate from '@/lib/gate/scanner';
import toast from 'react-hot-toast';
import { TICKET_FORMS, pluralPl } from '@/lib/utils/polish';

// Dynamically import QRScanner to avoid SSR issues with html5-qrcode
const QRScanner = dynamic(() => import('@/components/QRScanner'), { ssr: false });

type ScanPhase = 'scanning' | 'loading' | 'success' | 'error';

interface TicketDetails {
  offline?: boolean;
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

function conflictNotice({ duplicates, rejected }: { duplicates: number; rejected: number }) {
  return duplicates || rejected
    ? `Duplikaty (${duplicates}), odrzucone skany (${rejected}). Nie wpuszczaj ponownie. Podaj organizatorowi nazwę bramki i wspólnie sprawdźcie historię wejść.`
    : '';
}

export default function TicketScannerPage({ params }: Props) {
  const resolvedParams = use(params);
  const eventId = Number(resolvedParams.eventId);
  const hydrated = useHydration();
  const isOrganizer = useAuthStore((state) => state.can('isOrganizer'));

  const [phase, setPhase] = useState<ScanPhase>('scanning');
  const [errorMessage, setErrorMessage] = useState('');
  const [ticketDetails, setTicketDetails] = useState<TicketDetails | null>(null);
  const [scanCount, setScanCount] = useState(0);

  // Manual code input
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualCode, setManualCode] = useState('');

  // ── Gate mode (device token + offline) ──
  const [gateToken, setGateToken] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const [showGateSetup, setShowGateSetup] = useState(false);
  const [gateTokenInput, setGateTokenInput] = useState('');
  const [manifestInfo, setManifestInfo] = useState<gate.GateManifest | null>(null);
  const [gateInfo, setGateInfo] = useState<gate.GateManifest | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncWarning, setSyncWarning] = useState('');
  const [refreshFailed, setRefreshFailed] = useState(false);

  // Debounce: prevent re-processing the same code
  const lastScannedRef = useRef<string>('');
  const lastScanTimeRef = useRef<number>(0);

  // Load device token + cached manifest on mount
  useEffect(() => {
    const token = gate.getDeviceToken(eventId);
    setGateToken(token);
    const cached = gate.getCachedManifest(eventId);
    setManifestInfo(cached);
    setGateInfo(cached);
    setPendingCount(gate.getQueueLength(eventId));
    setSyncWarning(conflictNotice(gate.conflicts(eventId)));
    setRefreshFailed(false);
  }, [eventId]);

  // Nie czekaj na następny skan lub minutowy cykl po wygaśnięciu listy.
  useEffect(() => {
    if (!manifestInfo) return;
    const timer = window.setTimeout(
      () => setManifestInfo(gate.getCachedManifest(eventId)),
      Math.max(0, gate.usableUntil(manifestInfo) - Date.now())
    );
    return () => window.clearTimeout(timer);
  }, [eventId, manifestInfo]);

  // Register the service worker (installable PWA + offline app shell)
  useEffect(() => {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').then(async () => {
        const registration = await navigator.serviceWorker.ready;
        const resources = performance.getEntriesByType('resource').map(item => item.name)
          .filter(name => name.startsWith(location.origin + '/_next/static/'));
        registration.active?.postMessage({ type: 'gate-ready', resources });
      }).catch(() => {
        /* SW opcjonalny — brak rejestracji nie blokuje skanera */
      });
    }
  }, [eventId]);

  const syncQueue = useCallback(async () => {
    if (!gate.getDeviceToken(eventId) || !gate.getQueueLength(eventId)) return;
    const res = await gate.reconcile(eventId);
    const remaining = gate.getQueueLength(eventId);
    setPendingCount(remaining);
    if (!gate.getDeviceToken(eventId)) {
      setGateToken(null);
      setGateInfo(null);
      setManifestInfo(null);
      setSyncWarning('Dostęp do bramki wyłączony. Skontaktuj się z organizatorem.');
      return;
    }
    if (res && (res.duplicates || res.rejected)) {
      setSyncWarning(conflictNotice(gate.conflicts(eventId)) || conflictNotice(res));
    } else if (res?.synced) {
      toast.success(`Zapisano skany offline (${res.synced}).`);
    }
    if (remaining > 0) toast.error('Część skanów czeka na ponowną synchronizację.');
  }, [eventId]);

  // Ponów także po otwarciu strony z niewysłaną kolejką.
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      if (!gateToken) return;
      setManifestInfo(gate.getCachedManifest(eventId));
      try {
        if (!navigator.onLine || gate.getDeviceToken(eventId) !== gateToken) return;
        // Po krótkim powrocie sieci zdąż pobrać zwroty i nowe zakupy również
        // wtedy, gdy wcześniejsze skany są jeszcze przesyłane partiami.
        void syncQueue().catch(() => {
          if (active) setSyncWarning('Sprawdź oczekujące skany i ponów synchronizację.');
        });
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
        if (active && !gate.getDeviceToken(eventId)) {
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
  }, [eventId, gateToken, syncQueue]);

  const showManifest = (manifest: gate.GateManifest) => {
    setGateInfo(manifest);
    setRefreshFailed(false);
    if (manifest.signing_enabled) {
      setManifestInfo(manifest);
      toast.success(`Lista biletów offline jest gotowa (${manifest.valid_count}).`);
    } else {
      setManifestInfo(null);
      toast('Bramka połączona. Weryfikacja jest dostępna tylko online.');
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
      setGateToken(trimmed);
      setSyncWarning('');
      setPhase('scanning');
      setTicketDetails(null);
      showManifest(manifest);
      setShowGateSetup(false);
      setGateTokenInput('');
    } catch {
      toast.error('Nie udało się połączyć. Sprawdź token bramki i dostęp do internetu.');
    } finally {
      setSyncing(false);
    }
  }, [eventId, gateTokenInput, syncing]);

  const handleSyncManifest = useCallback(async () => {
    const token = gate.getDeviceToken(eventId);
    if (!token) return;
    setSyncing(true);
    try {
      const [manifest] = await Promise.all([gate.fetchManifest(eventId, token), syncQueue()]);
      if (gate.getDeviceToken(eventId) !== token) return;
      showManifest(manifest);
    } catch (error) {
      if (error instanceof gate.SupersededRefresh) return;
      if (!gate.getCachedManifest(eventId)) setManifestInfo(null);
      setRefreshFailed(true);
      toast.error('Synchronizacja nie powiodła się');
    } finally {
      setSyncing(false);
    }
  }, [eventId, syncQueue]);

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
    setShowGateSetup(false);
  }, [eventId]);

  const processTicket = useCallback(
    async (code: string) => {
      if (!isOrganizer && !gate.getDeviceToken(eventId)) return;
      setPhase('loading');
      setErrorMessage('');
      setTicketDetails(null);

      // ── GATE MODE: pojedynczy atomowy skan + obsługa offline ──
      if (gate.getDeviceToken(eventId)) {
        try {
          const outcome = await gate.scan(eventId, code, { online: navigator.onLine });
          if (!gate.getDeviceToken(eventId)) {
            setGateToken(null);
            setGateInfo(null);
            setManifestInfo(null);
            setSyncWarning('Token bramki jest nieważny. Skontaktuj się z organizatorem.');
            setPhase('scanning');
            return;
          }
          setPendingCount(gate.getQueueLength(eventId));
          if (!gate.getCachedManifest(eventId)) setManifestInfo(null);

          const details: TicketDetails = {
            attendee_name: outcome.ticket?.attendee,
            ticket_code: outcome.ticket?.code,
            offline: outcome.offline,
            ticket_type: outcome.ticket?.type,
            used_at: outcome.ticket?.used_at || undefined,
          };

          if (outcome.admit) {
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
      try {
        // Step 1: Verify
        const verifyRes = await apiClient.post('/tickets/verify/', {
          code,
          event_id: eventId,
        });

        const data = verifyRes.data;
        const details: TicketDetails = {
          attendee_name: data.attendee_name,
          ticket_code: data.ticket_code,
          ticket_type: data.ticket_type,
          event_title: data.event?.title,
          order_number: data.ticket?.order_number,
        };

        // Step 2: Mark as used
        const markRes = await apiClient.post('/tickets/mark-used/', { code: data.ticket_code || code, event_id: eventId });

        if (markRes.data?.success) {
          setTicketDetails(details);
          setPhase('success');
          setScanCount((c) => c + 1);
        } else {
          setErrorMessage(markRes.data?.message || 'Nie udało się oznaczyć biletu');
          setTicketDetails(details);
          setPhase('error');
        }
      } catch (err: any) {
        const status = err?.response?.status;
        const msg = err?.response?.data?.message || err?.response?.data?.error;

        if (status === 409) {
          // Already used
          const usedAt = err?.response?.data?.used_at;
          setErrorMessage(msg || 'Bilet został już wykorzystany');
          setTicketDetails({
            ticket_code: code,
            used_at: usedAt,
          });
        } else if (status === 403) {
          setErrorMessage(msg || 'Brak uprawnień do tego biletu');
        } else if (status === 404) {
          setErrorMessage('Nie znaleziono biletu o podanym kodzie');
        } else {
          setErrorMessage(msg || 'Niepoprawny bilet');
        }

        setPhase('error');
      }
    },
    [eventId, isOrganizer]
  );

  const handleScan = useCallback(
    (decodedText: string) => {
      const now = Date.now();
      // Debounce: ignore same code within 3 seconds
      if (
        decodedText === lastScannedRef.current &&
        now - lastScanTimeRef.current < 3000
      ) {
        return;
      }

      lastScannedRef.current = decodedText;
      lastScanTimeRef.current = now;
      processTicket(decodedText);
    },
    [processTicket]
  );

  const handleManualSubmit = () => {
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    setShowManualInput(false);
    processTicket(trimmed);
    setManualCode('');
  };

  const handleScanNext = () => {
    setPhase('scanning');
    setErrorMessage('');
    setTicketDetails(null);
    lastScannedRef.current = '';
  };

  // Auth loading
  if (!hydrated) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4" />
          <p className="text-gray-300">Ładowanie...</p>
        </div>
      </div>
    );
  }

  if (!Number.isSafeInteger(eventId) || eventId < 1) return <p>Nieprawidłowy numer wydarzenia.</p>;

  if (!isOrganizer && !gateToken) {
    return (
      <main className="min-h-screen bg-gray-950 px-5 py-12 text-white">
        <form className="mx-auto max-w-md space-y-5 rounded-2xl bg-gray-900 p-6 ring-1 ring-gray-700"
          onSubmit={(e) => { e.preventDefault(); void handleSaveGateToken(); }}>
          <ScanLine className="h-10 w-10 text-indigo-300" />
          <h1 className="text-2xl font-semibold">Połącz skaner z bramką</h1>
          <p className="text-gray-300">Wydarzenie #{eventId}. Wklej token przekazany przez organizatora. Nie musisz się logować.</p>
          {syncWarning && <p role="alert" className="text-amber-300">{syncWarning}</p>}
          {pendingCount > 0 && <p className="text-amber-300">Niewysłane skany ({pendingCount}) wymagają sprawdzenia z organizatorem.</p>}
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
      </main>
    );
  }

  const isPaused = phase !== 'scanning';

  return (
    <div className="min-h-screen bg-gray-900 flex flex-col relative">
      {/* Header */}
      <div className="bg-gray-900/90 backdrop-blur-sm px-4 py-3 flex flex-wrap gap-y-2 items-center justify-between z-10 border-b border-gray-700">
        <div className="flex items-center gap-2">
          <ScanLine className="w-6 h-6 text-indigo-400" />
          <h1 className="text-lg font-semibold text-white">Skaner biletów</h1>
        </div>
        <div className="flex items-center gap-3">
          {scanCount > 0 && (
            <span className="text-sm text-gray-400">
              Zeskanowano: <span className="text-white font-medium">{scanCount}</span>
            </span>
          )}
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
            onClick={() => setShowGateSetup((s) => !s)}
            className={`p-2 rounded-lg transition-colors ${
              gateToken ? 'bg-indigo-700 text-white' : 'bg-gray-800 text-gray-300 hover:text-white'
            }`}
            title="Ustawienia bramki"
          >
            <Settings className="w-5 h-5" />
          </button>
          <button
            onClick={() => setShowManualInput(!showManualInput)}
            className="p-2 rounded-lg bg-gray-800 text-gray-300 hover:text-white transition-colors"
            title="Wpisz kod ręcznie"
          >
            <Keyboard className="w-5 h-5" />
          </button>
        </div>
      </div>

      {gateToken && gateInfo && (
        <div className="bg-gray-800 px-4 py-2 text-sm text-gray-200">
          <strong>{gateInfo.event_title} · {gateInfo.gate_name}</strong>
          <p>{entryWindowLabel(gateInfo)}</p>
          {manifestInfo && <p className="text-xs text-emerald-300">
            Lista z {polishClock.format(Date.parse(manifestInfo.generated_at))} · offline do {polishClock.format(gate.usableUntil(manifestInfo))} (czas polski)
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
      {showGateSetup && (
        <div className="bg-gray-800 px-4 py-4 z-10 border-b border-gray-700 space-y-3">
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
                  className="flex-1 bg-gray-700 text-white border border-gray-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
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
      )}

      {/* Manual input bar */}
      {showManualInput && (
        <div className="bg-gray-800 px-4 py-3 flex gap-2 z-10 border-b border-gray-700">
          <input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleManualSubmit()}
            placeholder="Wpisz kod biletu..."
            className="flex-1 bg-gray-700 text-white border border-gray-600 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            autoFocus
          />
          <button
            onClick={handleManualSubmit}
            disabled={!manualCode.trim()}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium disabled:opacity-50 hover:bg-indigo-700 transition-colors"
          >
            Sprawdź
          </button>
        </div>
      )}

      {/* Camera viewfinder */}
      <div className="flex-1 relative flex items-center justify-center overflow-hidden">
        <QRScanner
          onScan={handleScan}
          paused={isPaused}
          className="w-full h-full"
        />

        {/* Scanning overlay - crosshair guide */}
        {phase === 'scanning' && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-64 h-64 border-2 border-white/40 rounded-2xl relative">
              {/* Corner accents */}
              <div className="absolute -top-0.5 -left-0.5 w-8 h-8 border-t-4 border-l-4 border-indigo-400 rounded-tl-xl" />
              <div className="absolute -top-0.5 -right-0.5 w-8 h-8 border-t-4 border-r-4 border-indigo-400 rounded-tr-xl" />
              <div className="absolute -bottom-0.5 -left-0.5 w-8 h-8 border-b-4 border-l-4 border-indigo-400 rounded-bl-xl" />
              <div className="absolute -bottom-0.5 -right-0.5 w-8 h-8 border-b-4 border-r-4 border-indigo-400 rounded-br-xl" />
            </div>
            <p className="absolute bottom-8 text-white/70 text-sm">
              Skieruj kamerę na kod QR biletu
            </p>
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

        {/* Success overlay */}
        {phase === 'success' && (
          <div className="absolute inset-0 bg-green-600/95 backdrop-blur-sm flex items-center justify-center z-20">
            <div className="text-center px-6 max-w-sm">
              <CheckCircle className="w-24 h-24 text-white mx-auto mb-4" />
              <h2 className="text-4xl font-bold text-white mb-2">SUKCES</h2>
              <p className="text-green-100 text-lg mb-6">
                {ticketDetails?.offline ? 'Skan zapisany offline. Czeka na potwierdzenie serwera.' : 'Bilet oznaczony jako wykorzystany'}
              </p>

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

              <button
                onClick={handleScanNext}
                className="w-full py-4 bg-white text-green-700 rounded-xl text-xl font-bold hover:bg-green-50 transition-colors active:scale-95"
              >
                <Camera className="w-6 h-6 inline mr-2" />
                Skanuj kolejny
              </button>
            </div>
          </div>
        )}

        {/* Error overlay */}
        {phase === 'error' && (
          <div className="absolute inset-0 bg-red-600/95 backdrop-blur-sm flex items-center justify-center z-20">
            <div className="text-center px-6 max-w-sm">
              <XCircle className="w-24 h-24 text-white mx-auto mb-4" />
              <h2 className="text-4xl font-bold text-white mb-2">BŁĄD</h2>
              <p className="text-red-100 text-lg mb-6">{errorMessage}</p>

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
                className="w-full py-4 bg-white text-red-700 rounded-xl text-xl font-bold hover:bg-red-50 transition-colors active:scale-95"
              >
                <Camera className="w-6 h-6 inline mr-2" />
                Skanuj kolejny
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="bg-gray-900/90 backdrop-blur-sm px-4 py-3 border-t border-gray-700 z-10">
        <Link
          href={isOrganizer ? '/moje-wydarzenia' : '/bilety/skaner'}
          className="text-indigo-400 hover:text-indigo-300 text-sm transition-colors"
        >
          {isOrganizer ? '← Wróć do moich wydarzeń' : '← Wybierz wydarzenie'}
        </Link>
      </div>
    </div>
  );
}
