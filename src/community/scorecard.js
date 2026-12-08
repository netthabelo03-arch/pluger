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
 * The Pluger Run mark on a canvas: the map pin that is also a plug, with a heartbeat
 * running into a P. The same shape as the app's icon (see RUN_LOGO_SVG in dom.js),
 * drawn in a square `size` wide with its top left corner at (x, y).
 */
export function drawRunMark(c, x, y, size) {
  const k = size / 460; // the mark is drawn in a 460-unit square, like the icon file
  const at = (n) => n * k;
  const box = (bx, by, w, h, r) => {
    c.beginPath();
    if (c.roundRect) c.roundRect(at(bx), at(by), at(w), at(h), at(r));
    else c.rect(at(bx), at(by), at(w), at(h));
    c.fill();
  };
  c.save();
  c.translate(x - at(26), y - at(26));
  // The plug's two prongs.
  c.fillStyle = GOLD;
  box(192, 26, 38, 109, 13);
  box(282, 26, 38, 109, 13);
  // The pin: a circle that comes to a point at the bottom.
  const cx = 256; const cy = 238; const r = 147;
  const from = Math.atan2(320 - cy, 134 - cx);
  const to = Math.atan2(320 - cy, 378 - cx) + Math.PI * 2;
  c.beginPath();
  c.moveTo(at(256), at(486));
  c.lineTo(at(134), at(320));
  c.arc(at(cx), at(cy), at(r), from, to);
  c.closePath();
  c.fill();
  // The heartbeat running across it.
  c.strokeStyle = '#000000';
  c.lineWidth = at(18);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  const beat = [[128, 250], [160, 250], [179, 198], [205, 301], [224, 250], [270, 250]];
  beat.forEach(([bx, by], i) => (i ? c.lineTo(at(bx), at(by)) : c.moveTo(at(bx), at(by))));
  c.stroke();
  // The P: a black bowl with a gold hole, and the stem.
  c.fillStyle = '#000000';
  c.beginPath(); c.arc(at(320), at(214), at(48), 0, Math.PI * 2); c.fill();
  c.fillStyle = GOLD;
  c.beginPath(); c.arc(at(320), at(214), at(16), 0, Math.PI * 2); c.fill();
  c.fillStyle = '#000000';
  box(262, 166, 32, 147, 10);
  c.restore();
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

  // Brand: the Pluger Run mark, the same one as the app's icon, and the name.
  drawRunMark(c, 50, 54, 84);
  c.fillStyle = '#ffffff'; c.font = font(HEAD, 46); c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillText('pluger', 152, 98);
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
