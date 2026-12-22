import QRCode from 'qrcode';

// Zachowaj białe pole szerokości czterech modułów na każdym boku.
const margin = 4;
const options = { margin, errorCorrectionLevel: 'M' } as const;

export async function ticketQrUrl(payload: string): Promise<string> {
  // SVG z crispEdges pozostaje ostry także po zmianie szerokości ekranu.
  const svg = await QRCode.toString(payload, { ...options, type: 'svg' });
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function drawTicketQr(ctx: CanvasRenderingContext2D, payload: string, x: number, y: number, size: number) {
  const { modules } = QRCode.create(payload, options);
  const step = Math.floor(size / (modules.size + 2 * margin));
  if (step < 1) throw new RangeError('Obraz jest za mały na kod QR.');
  const offset = Math.floor((size - modules.size * step) / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#000';
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) {
        ctx.fillRect(x + offset + col * step, y + offset + row * step, step, step);
      }
    }
  }
}
