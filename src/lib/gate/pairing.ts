// The scanner bootstrap strips #pair= before any client-side routing.
type ScannerWindow = Window & { __ikTakeGatePairing?: (id: number) => string | null };

export function takeGatePairing(eventId: number): string | null {
  if (typeof window === 'undefined' || !Number.isSafeInteger(eventId) || eventId < 1) return null;
  return (window as ScannerWindow).__ikTakeGatePairing?.(eventId) ?? null;
}
