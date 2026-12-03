// The run score card: one picture with the map, distance, pace, time and best
// kilometre, sized for Instagram, WhatsApp status and Facebook (1080 × 1350).

import { kmText, paceText, timeText, runName } from './runs.js';
import { drawMap, trimEnds } from './runmap.js';

export const CARD_W = 1080;
export const CARD_H = 1350;
const GOLD = '#D4AF37';
const HEAD = '900 1px Archivo, "Arial Black", system-ui, sans-serif';
const BODY = '1px Inter, system-ui, sans-serif';
const font = (base, size) => base.replace('1px', `${size}px`);

/** The words that go with a shared card. */
export function shareText(run) {
  return `${kmText(run.distance_m)} km in ${timeText(run.duration_s)} (${paceText(run.duration_s, run.distance_m)} /km) with Pluger Run safe.`;
}

/**
 * Draws the score card.
 * @returns {Promise<{ canvas: HTMLCanvasElement, streets: boolean }>}
 */
export async function drawScoreCard(run, { showMap = true, hideEnds = true } = {}) {
  if (document.fonts?.ready) await document.fonts.ready.catch(() => {});
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#0E0E0E';
  c.fillRect(0, 0, CARD_W, CARD_H);

  // Brand: gold dot with the black track, and the name.
  c.fillStyle = GOLD; c.beginPath(); c.arc(92, 96, 30, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#0E0E0E'; c.beginPath(); if (c.roundRect) c.roundRect(72, 100, 40, 14, 7); else c.rect(72, 100, 40, 14); c.fill();
  c.fillStyle = '#ffffff'; c.font = font(HEAD, 46); c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillText('pluger', 136, 98);
  c.fillStyle = '#b3b3b3'; c.font = font(BODY, 28); c.textAlign = 'right';
  c.fillText('Run safe', CARD_W - 60, 98);

  // Name and date.
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#ffffff'; c.font = font(HEAD, 54);
  c.fillText((run.title || runName(run.started_at)).slice(0, 30), 60, 230);
  c.fillStyle = '#b3b3b3'; c.font = font(BODY, 30);
  c.fillText(new Date(run.started_at).toLocaleString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }), 60, 280);

  // Map.
  const path = hideEnds ? trimEnds(run.path ?? []) : (run.path ?? []);
  let streets = false;
  const mapTop = 320; const mapH = showMap && path.length >= 2 ? 520 : 0;
  if (mapH) streets = await drawMap(c, path, 60, mapTop, CARD_W - 120, mapH, { accent: GOLD });

  // Distance.
  const statsTop = mapTop + mapH + (mapH ? 190 : 330);
  c.fillStyle = GOLD; c.font = font(HEAD, mapH ? 200 : 300);
  c.fillText(kmText(run.distance_m), 52, statsTop);
  c.fillStyle = '#ffffff'; c.font = font(HEAD, 40);
  c.fillText('KILOMETRES', 60, statsTop + 56);

  // Pace, time, best km.
  const splits = run.splits ?? [];
  const best = splits.length ? Math.min(...splits.map((s) => s.seconds)) : null;
  const cells = [[paceText(run.duration_s, run.distance_m), 'AVG PACE /KM'], [timeText(run.duration_s), 'TIME'], [best ? timeText(best) : '–', 'BEST KM']];
  const rowTop = statsTop + 150;
  cells.forEach(([value, label], i) => {
    const x = 60 + i * 330;
    c.fillStyle = '#ffffff'; c.font = font(HEAD, 64); c.fillText(value, x, rowTop);
    c.fillStyle = '#b3b3b3'; c.font = font(BODY, 26); c.fillText(label, x, rowTop + 44);
  });

  // Footer.
  c.fillStyle = GOLD; c.fillRect(60, CARD_H - 92, CARD_W - 120, 4);
  c.fillStyle = '#d9d9d9'; c.font = font(BODY, 28); c.textAlign = 'left';
  c.fillText('Recorded with Pluger Run safe', 60, CARD_H - 40);
  c.textAlign = 'right'; c.fillStyle = GOLD;
  c.fillText('Local brands. Your streets.', CARD_W - 60, CARD_H - 40);
  return { canvas, streets };
}

/** The card as a PNG file, ready to share. */
export function cardFile(canvas, run) {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => (blob ? resolve(new File([blob], `pluger-run-${String(run.started_at).slice(0, 10)}.png`, { type: 'image/png' })) : reject(new Error('Could not make the picture'))), 'image/png');
    } catch (e) { reject(e); }
  });
}
