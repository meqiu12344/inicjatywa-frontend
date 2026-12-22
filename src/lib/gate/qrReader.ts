import jsQR from 'jsqr';

// Kadr jest kwadratem wyciętym ze środka wideo (object-fit: cover).
// Ten sam ułamek określa rozmiar ramki na ekranie i wycinek klatki.
export const FRAME_RATIO = 0.86;
// Mniejsza ostatnia próbka pomaga m.in. dla obrazu 250 px po przeskalowaniu w WebKit.
export const sampleWidths = [360, 256, 480, 224] as const;

function cameraCrop(width: number, height: number) {
  const size = Math.floor(Math.min(width, height) * FRAME_RATIO);
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), size };
}

export function readTicketFrame(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, attempt: number) {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null;
  const { x, y, size } = cameraCrop(video.videoWidth, video.videoHeight);
  // Jedna próba na klatkę. Przy braku odczytu zmień skalę próbkowania,
  // żeby krawędzie drobnych pól nie trafiały stale między pikselami.
  const width = sampleWidths[attempt % sampleWidths.length];
  if (ctx.canvas.width !== width || ctx.canvas.height !== width) {
    ctx.canvas.width = width;
    ctx.canvas.height = width;
  }
  ctx.drawImage(video, x, y, size, size, 0, 0, width, width);
  const { data } = ctx.getImageData(0, 0, width, width);
  return jsQR(data, width, width, { inversionAttempts: 'dontInvert' })?.data || null;
}
