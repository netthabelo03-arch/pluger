// Run maps: OpenStreetMap street tiles with the route drawn on top, both on the
// run's page and on the shareable score card. No map library: the tiles are
// placed by hand (Web Mercator, 256-pixel tiles).

import { el } from '../dom.js';
import { metresBetween } from './runs.js';

export const TILE_URL = 'https://tile.openstreetmap.org';
export const ATTRIBUTION = '© OpenStreetMap contributors';
const TILE = 256;

/** World pixel position of a point at a zoom level. */
export function project(lat, lng, zoom) {
  const scale = TILE * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale };
}

/** The opposite of project(): the place at a world pixel position. */
export function unproject(x, y, zoom) {
  const scale = TILE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / scale))) * 180) / Math.PI;
  return { lat, lng };
}

/** The street tiles that cover a width × height box centred on a place, with their screen positions. */
export function tilesAround(lat, lng, zoom, width, height) {
  const c = project(lat, lng, zoom);
  const left = c.x - width / 2;
  const top = c.y - height / 2;
  const max = 2 ** zoom;
  const tiles = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty += 1) {
      if (ty < 0 || ty >= max) continue;
      tiles.push({ url: `${TILE_URL}/${zoom}/${((tx % max) + max) % max}/${ty}.png`, x: Math.round(tx * TILE - left), y: Math.round(ty * TILE - top) });
    }
  }
  return { tiles, left, top };
}

/** The highest zoom (up to 17) at which the whole route fits the box with some room around it. */
export function fitZoom(path, width, height, pad = 32) {
  for (let z = 17; z >= 2; z -= 1) {
    const pts = path.map(([lat, lng]) => project(lat, lng, z));
    const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
    const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    if (w <= width - 2 * pad && h <= height - 2 * pad) return z;
  }
  return 2;
}

/**
 * Everything needed to draw a route over tiles in a width × height box:
 * the zoom, the tiles with their screen positions, and the route in screen pixels.
 */
export function mapLayout(path, width, height, pad = 32) {
  const zoom = fitZoom(path, width, height, pad);
  const pts = path.map(([lat, lng]) => project(lat, lng, zoom));
  const minX = Math.min(...pts.map((p) => p.x)); const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y)); const maxY = Math.max(...pts.map((p) => p.y));
  const left = (minX + maxX) / 2 - width / 2;
  const top = (minY + maxY) / 2 - height / 2;
  const tiles = [];
  const max = 2 ** zoom;
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + width) / TILE); tx += 1) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + height) / TILE); ty += 1) {
      if (ty < 0 || ty >= max) continue;
      tiles.push({ url: `${TILE_URL}/${zoom}/${((tx % max) + max) % max}/${ty}.png`, x: Math.round(tx * TILE - left), y: Math.round(ty * TILE - top) });
    }
  }
  return { zoom, tiles, route: pts.map((p) => [Math.round((p.x - left) * 10) / 10, Math.round((p.y - top) * 10) / 10]) };
}

/**
 * Hides the first and last part of a route (200 m by default), so a shared map
 * does not show where someone lives. Keeps the route if it is too short to trim.
 */
export function trimEnds(path, metres = 200) {
  if (path.length < 3 || metres <= 0) return path;
  const along = [0];
  for (let i = 1; i < path.length; i += 1) along.push(along[i - 1] + metresBetween({ lat: path[i - 1][0], lng: path[i - 1][1] }, { lat: path[i][0], lng: path[i][1] }));
  const total = along.at(-1);
  if (total < metres * 3) return path;
  return path.filter((_, i) => along[i] >= metres && along[i] <= total - metres);
}

/** The route over street tiles, for a run's page. */
export function routeMap(path, { width = 640, height = 420 } = {}) {
  const box = el('div', { class: 'run-map', role: 'img', 'aria-label': 'Map of your route' });
  if (path.length < 2) return box;
  const { tiles, route } = mapLayout(path, width, height);
  const layer = el('div', { class: 'run-map__tiles' }, tiles.map((t) => {
    const img = el('img', { src: t.url, alt: '', loading: 'lazy', draggable: 'false', style: `left:${(t.x / width) * 100}%;top:${(t.y / height) * 100}%;width:${(TILE / width) * 100}%;height:${(TILE / height) * 100}%` });
    img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
    return img;
  }));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('run-map__route');
  const line = (stroke, w) => {
    const pl = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    pl.setAttribute('points', route.map((p) => p.join(',')).join(' '));
    pl.setAttribute('fill', 'none'); pl.setAttribute('stroke', stroke); pl.setAttribute('stroke-width', String(w));
    pl.setAttribute('stroke-linecap', 'round'); pl.setAttribute('stroke-linejoin', 'round');
    return pl;
  };
  const dot = ([x, y], cls) => {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('cx', String(x)); c.setAttribute('cy', String(y)); c.setAttribute('r', '8'); c.setAttribute('class', cls);
    return c;
  };
  svg.append(line('#0E0E0E', 9), line('currentColor', 5), dot(route[0], 'run-map__start'), dot(route.at(-1), 'run-map__end'));
  box.style.aspectRatio = `${width} / ${height}`;
  box.append(layer, svg, el('span', { class: 'run-map__credit', text: ATTRIBUTION }));
  return box;
}

const loadImage = (src) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => resolve(img);
  img.onerror = () => resolve(null);
  img.src = src;
  setTimeout(() => resolve(null), 6000);
});

/**
 * Draws the map (tiles, darkened) and the route into a canvas area.
 * @returns {Promise<boolean>} true if street tiles were drawn
 */
export async function drawMap(ctx, path, x, y, width, height, { accent = '#D4AF37', tiles: useTiles = true } = {}) {
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, width, height, 28); else ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.fillStyle = '#1a1a1a';
  ctx.fillRect(x, y, width, height);
  let drew = false;
  if (path.length >= 2) {
    const { tiles, route } = mapLayout(path, width, height, 70);
    if (useTiles) {
      const images = await Promise.all(tiles.map((t) => loadImage(t.url)));
      images.forEach((img, i) => { if (img) { ctx.drawImage(img, x + tiles[i].x, y + tiles[i].y, TILE, TILE); drew = true; } });
      if (drew) {
        // Darken and grey the streets so the gold route stands out.
        ctx.fillStyle = 'rgba(14,14,14,0.55)';
        ctx.fillRect(x, y, width, height);
      }
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const [stroke, w] of [['#0E0E0E', 18], [accent, 10]]) {
      ctx.strokeStyle = stroke; ctx.lineWidth = w;
      ctx.beginPath();
      route.forEach(([px, py], i) => (i ? ctx.lineTo(x + px, y + py) : ctx.moveTo(x + px, y + py)));
      ctx.stroke();
    }
    for (const [[px, py], fill] of [[route[0], '#3ddc84'], [route.at(-1), '#ffffff']]) {
      ctx.beginPath(); ctx.arc(x + px, y + py, 14, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
      ctx.lineWidth = 5; ctx.strokeStyle = '#0E0E0E'; ctx.stroke();
    }
    if (drew) {
      ctx.font = '22px Inter, system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.textAlign = 'right';
      ctx.fillText(ATTRIBUTION, x + width - 18, y + height - 16);
    }
  }
  ctx.restore();
  return drew;
}
