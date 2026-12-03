// Draws the Relay Wrapped summary card onto a canvas and saves it as a PNG.
// Download only: nothing is uploaded or shared anywhere.

import type { WrappedData } from '../../lib/wrapped';
import { YOGURT_IMG, int, money } from './format';

const W = 1080;
const H = 1920;
const PAD = 96;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

/** Shrinks text with an ellipsis until it fits maxWidth. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

export async function drawSummaryCard(d: WrappedData): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not supported');

  await document.fonts?.ready;
  const family = getComputedStyle(document.body).fontFamily || 'sans-serif';
  const font = (weight: number, size: number) => `${weight} ${size}px ${family}`;

  // Background: Relay purple into maroon, with a soft highlight.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#3b1fa8');
  bg.addColorStop(0.55, '#5a1f7a');
  bg.addColorStop(1, '#500000');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 0, W * 0.85, H * 0.12, 700);
  glow.addColorStop(0, 'rgba(255, 214, 102, 0.35)');
  glow.addColorStop(1, 'rgba(255, 214, 102, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd666';
  ctx.font = font(800, 40);
  ctx.fillText(`RELAY WRAPPED ${d.year}`, PAD, 190);

  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, 120);
  ctx.fillText(fit(ctx, d.firstName, W - 2 * PAD), PAD, 330);

  // Stat rows
  const rows: [string, string][] = [
    ['Orders', int(d.intro.orders)],
    ['Requested', money(d.damage.total)],
  ];
  if (d.vendors.top[0]) rows.push(['Top vendor', d.vendors.top[0].name]);
  if (d.clock.busiestMonth) rows.push(['Peak month', d.clock.busiestMonth.month]);
  if (d.twin) rows.push(['Relay Twin', `${d.twin.name} · ${d.twin.matchPct}%`]);

  let y = 470;
  for (const [label, value] of rows) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = font(600, 36);
    ctx.fillText(label.toUpperCase(), PAD, y);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(800, 76);
    ctx.fillText(fit(ctx, value, W - 2 * PAD), PAD, y + 84);
    y += 180;
  }

  // Yogurt panel
  const panelY = Math.max(y + 10, 1380);
  const panelH = 380;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.roundRect(PAD - 24, panelY, W - 2 * PAD + 48, panelH, 36);
  ctx.fill();

  try {
    // Transparent PNG: fit it in a 320px box, keeping its shape, with a soft shadow.
    const img = await loadImage(YOGURT_IMG);
    const scale = Math.min(320 / img.width, 320 / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 14;
    ctx.drawImage(img, PAD + (320 - w) / 2, panelY + 30 + (320 - h) / 2, w, h);
    ctx.restore();
  } catch {
    // The card still works without the picture.
  }

  const tx = PAD + 360;
  ctx.fillStyle = '#ffd666';
  ctx.font = font(900, 110);
  ctx.fillText(fit(ctx, int(d.yogurt.tubs), W - tx - PAD), tx, panelY + 160);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 40);
  ctx.fillText('tubs of plain', tx, panelY + 230);
  ctx.fillText('Greek yogurt', tx, panelY + 280);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.font = font(500, 30);
  ctx.fillText(`= ${int(d.yogurt.pounds)} lb of yogurt`, tx, panelY + 330);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.font = font(600, 32);
  ctx.fillText('Relay · TAMU Formula Electric', PAD, H - 80);

  return canvas;
}

export async function downloadSummaryPng(d: WrappedData): Promise<void> {
  const canvas = await drawSummaryCard(d);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not encode the PNG');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `relay-wrapped-${d.year}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
