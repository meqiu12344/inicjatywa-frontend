import QRCode from 'qrcode';
import { getPublicApiBaseUrl } from '@/lib/env';

export const layouts = {
  post: { label: 'Post', width: 1080, height: 1350 },
  relacja: { label: 'Relacja', width: 1080, height: 1920 },
  qr: { label: 'Kod QR', width: 1024, height: 1024 },
} as const;
export type Layout = keyof typeof layouts;
export const palettes = [
  { label: 'Granat', dark: '#092643', light: '#135c80', accent: '#ffd183' },
  { label: 'Wino', dark: '#421931', light: '#8b3547', accent: '#ffcea2' },
  { label: 'Las', dark: '#073c37', light: '#207768', accent: '#ffd789' },
];
type Palette = typeof palettes[number];
type Context = CanvasRenderingContext2D;

function image(src: string) {
  return new Promise<HTMLImageElement | null>(resolve => {
    const img = new Image();
    const timer = window.setTimeout(() => { img.src = ''; resolve(null); }, 9000);
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth ? img : null); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.src = src;
  });
}

async function loadPoster(path?: string) {
  if (!path) return null;
  try {
    const src = new URL(path, getPublicApiBaseUrl());
    const ik = src.origin === new URL(getPublicApiBaseUrl()).origin && src.pathname.startsWith('/media/');
    const cloud = src.origin === 'https://res.cloudinary.com';
    if ((!ik && !cloud) || src.username || src.password) return null;
    // The historic /media/ host serves images without CORS. Keep the canvas exportable.
    const optimized = '/_next/image?url=' + encodeURIComponent(src.href) + '&w=1080&q=75';
    return (await image(optimized)) ?? image(src.href);
  } catch {
    return null;
  }
}

export async function loadArtwork(path?: string) {
  const fonts = getComputedStyle(document.documentElement);
  const family = fonts.getPropertyValue('--font-poppins').trim() || 'Arial';
  const [logo, poster] = await Promise.all([
    image('/images/inicjatywa-logo-email.png'), loadPoster(path),
    ...[500, 700].map(weight => document.fonts.load(weight + ' 42px ' + family, 'AaĄąŚśŹźŻżĆćńółę').catch(() => null)),
  ]);
  return { family, logo, poster };
}
type Artwork = Awaited<ReturnType<typeof loadArtwork>>;

function drawQr(ctx: Context, url: string, x: number, y: number, size: number) {
  const modules = QRCode.create(url, { errorCorrectionLevel: 'M' }).modules;
  const scale = Math.floor(size / (modules.size + 8)); // Four blank modules on each side.
  const pad = Math.floor((size - modules.size * scale) / 2);
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = '#071d33';
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) ctx.fillRect(x + pad + col * scale, y + pad + row * scale, scale, scale);
    }
  }
}

function lines(ctx: Context, text: string, width: number, splitLongWords: boolean) {
  const result: string[] = [];
  // Keep short Polish prepositions together with the following word.
  const words = text.trim().replace(/\s+/g, ' ').replace(/(^| )([aiouwz]) (?=\S)/gi, '$1$2\u00a0').split(' ');
  let line = '';
  for (const word of words) {
    const next = line ? line + ' ' + word : word;
    if (ctx.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) result.push(line);
    if (ctx.measureText(word).width <= width) {
      line = word;
      continue;
    }
    if (!splitLongWords) return null;
    line = '';
    for (const ch of word) {
      if (ctx.measureText(line + ch).width > width) {
        result.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) result.push(line);
  return result;
}

function backdrop(ctx: Context, height: number, theme: Palette) {
  const gradient = ctx.createLinearGradient(0, 0, 1040, height);
  gradient.addColorStop(0, theme.dark);
  gradient.addColorStop(1, theme.light);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 1080, height);
  ctx.save();
  ctx.strokeStyle = theme.accent;
  ctx.lineWidth = 2;
  for (const [cx, cy, radius] of [[968, 45, 445], [52, height + 80, 310]]) {
    for (let i = 0; i < 17; i++) {
      ctx.globalAlpha = 0.22 - i * 0.01;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + i * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function frame(ctx: Context, poster: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const fit = Math.min(width / poster.naturalWidth, height / poster.naturalHeight);
  const w = Math.round(poster.naturalWidth * fit);
  const h = Math.round(poster.naturalHeight * fit);
  const left = Math.round(x + (width - w) / 2);
  const top = Math.round(y + (height - h) / 2);
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#0005';
  ctx.shadowBlur = 35;
  ctx.shadowOffsetY = 13;
  ctx.fillRect(left - 5, top - 5, w + 10, h + 10);
  ctx.restore();
  ctx.drawImage(poster, left, top, w, h);
}

type Graphic = {
  title: string; date: string; place: string; organizer: string; url: string;
  theme: Palette; layout: Layout; artwork: Artwork; showPoster: boolean; fullyBooked: boolean;
};

export function paint(canvas: HTMLCanvasElement, design: Graphic) {
  const { layout, title, date, place, organizer, url, theme, artwork, showPoster } = design;
  const { width, height } = layouts[layout];
  canvas.width = width;
  canvas.height = height;
  const surface = canvas.getContext('2d');
  if (!surface) throw new Error('Przeglądarka nie obsługuje podglądu.');
  const ctx = surface;
  if (layout === 'qr') return drawQr(ctx, url, 0, 0, width);
  if (!title.trim()) throw new Error('Wpisz tytuł na grafice.');
  const type = (weight: number, size: number) => weight + ' ' + size + 'px ' + artwork.family + ', sans-serif';
  function block(text: string, x: number, cy: number, w: number, h: number, size: number, bold = true, center = false) {
    if (!text) return;
    for (let px = size; px >= 20; px -= 2) {
      ctx.font = type(bold ? 700 : 500, px);
      const rows = lines(ctx, text, w, px <= 20);
      if (!rows) continue;
      const lineH = px * 1.24;
      if (lineH * rows.length > h) continue;
      ctx.textAlign = center ? 'center' : 'left';
      rows.forEach((row, i) => ctx.fillText(row.replace(/(^·\s*|\s*·$)/g, ''), x + (center ? w / 2 : 0), cy + (i - (rows.length - 1) / 2) * lineH + px * 0.33));
      return;
    }
    throw new Error('Tekst nie mieści się na grafice. Skróć go w ustawieniach.');
  }

  const story = layout === 'relacja';
  const hero = story ? 1130 : 758;
  const poster = showPoster && artwork.poster;
  ctx.fillStyle = '#fffaf1';
  ctx.fillRect(0, 0, width, height);
  backdrop(ctx, hero, theme);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  if (poster && !story && poster.naturalWidth < poster.naturalHeight * 1.1) {
    frame(ctx, poster, 574, 58, 445, hero - 116);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(60, 106, 104, 7);
    ctx.fillStyle = '#fff';
    block(title, 60, 398, 478, 514, 70);
  } else if (poster) {
    const bottom = story ? 786 : 480;
    const top = story ? 158 : 46;
    frame(ctx, poster, 66, top, 948, bottom - top);
    block(title, 58, (hero + bottom) / 2, 964, hero - bottom - 50, story ? 76 : 64, true, true);
  } else {
    ctx.fillStyle = theme.accent;
    ctx.fillRect(464, story ? 245 : 121, 152, 8);
    ctx.fillStyle = '#fff';
    block(title, 78, story ? 650 : 408, 924, story ? 710 : 508, story ? 106 : 94, true, true);
  }

  const dy = hero + 8;
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, hero, width, 8);
  ctx.fillStyle = theme.dark;
  block(date, 64, dy + (place || design.fullyBooked ? 112 : 174), 664, place ? 152 : 232, 46);
  ctx.fillStyle = theme.light;
  block(place, 64, dy + (design.fullyBooked ? 239 : 258), 664, design.fullyBooked ? 112 : 130, 34, false);
  if (design.fullyBooked) block('Brak wolnych miejsc', 64, dy + 321, 664, 46, 26);
  drawQr(ctx, url, 768, dy + 40, 246);
  ctx.fillStyle = theme.dark;
  block('Zeskanuj kod', 738, dy + 313, 306, 45, 24, false, true);
  ctx.fillStyle = '#d9d4c8';
  ctx.fillRect(64, dy + 364, 952, 2);
  if (artwork.logo) ctx.drawImage(artwork.logo, 64, dy + 408, 232, 113);
  else {
    ctx.fillStyle = theme.dark;
    block('Inicjatywa Katolicka', 64, dy + 465, 238, 120, 32);
  }
  ctx.fillStyle = theme.dark;
  block(organizer || new URL(url).hostname, 360, dy + 465, 648, 154, 30, false);
}
