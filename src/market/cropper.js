// Edit a photo after the seller picks it, the way the iPhone Photos app does:
// Crop (drag to move, pinch or slide to zoom, rotate), Filters, and Adjust
// (light, contrast, colour). Products are cropped to a square; a shop's
// feature picture to 16:9. Zooming all the way out shows the whole photo on white.

import { el } from '../dom.js';

export const OUTPUT_SIZE = 1200;

/**
 * Where the photo sits in the frame, kept so the frame is always covered
 * when zoomed in, and centred when zoomed out past "cover".
 * @returns {{ x: number, y: number }} top-left of the drawn photo, in frame pixels
 */
export function clampOffset({ x, y }, drawnWidth, drawnHeight, frame, frameHeight = frame) {
  const fit = (pos, size, room) => (size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, pos)));
  return { x: fit(x, drawnWidth, frame), y: fit(y, drawnHeight, frameHeight) };
}

/** Zoom limits: from showing the whole photo (contain) up to 4× the cover zoom. */
export function zoomLimits(width, height, frame, frameHeight = frame) {
  const contain = Math.min(frame / width, frameHeight / height);
  const cover = Math.max(frame / width, frameHeight / height);
  return { min: contain, cover, max: cover * 4 };
}

/** Filters like the iPhone's, as canvas filter strings. */
export const PHOTO_FILTERS = [
  { id: 'original', name: 'Original', css: '' },
  { id: 'vivid', name: 'Vivid', css: 'saturate(1.35) contrast(1.08)' },
  { id: 'warm', name: 'Warm', css: 'sepia(0.25) saturate(1.2) hue-rotate(-8deg)' },
  { id: 'cool', name: 'Cool', css: 'saturate(1.05) hue-rotate(12deg) brightness(1.03)' },
  { id: 'dramatic', name: 'Dramatic', css: 'contrast(1.3) brightness(0.92) saturate(0.9)' },
  { id: 'mono', name: 'Mono', css: 'grayscale(1) contrast(1.1)' },
];

/** The full canvas filter for a filter and the three Adjust sliders (100 = unchanged). */
export function filterString(filterId, { light = 100, contrast = 100, colour = 100 } = {}) {
  const preset = PHOTO_FILTERS.find((f) => f.id === filterId)?.css ?? '';
  const adjust = [light !== 100 ? `brightness(${light / 100})` : '', contrast !== 100 ? `contrast(${contrast / 100})` : '', colour !== 100 ? `saturate(${colour / 100})` : ''].filter(Boolean).join(' ');
  return [preset, adjust].filter(Boolean).join(' ') || 'none';
}

/** A copy of the photo turned a quarter to the right, `turns` times. */
function rotated(source, turns) {
  const t = ((turns % 4) + 4) % 4;
  if (t === 0) return source;
  const c = document.createElement('canvas');
  c.width = t % 2 ? source.height : source.width;
  c.height = t % 2 ? source.width : source.height;
  const x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2);
  x.rotate((t * Math.PI) / 2);
  x.drawImage(source, -source.width / 2, -source.height / 2);
  return c;
}

/**
 * Show the photo editor for one photo.
 * @param {Blob} file
 * @param {{ aspect?: number, title?: string, hint?: string, startWhole?: boolean }} [options] aspect is width / height (1 = square);
 *   startWhole: start by showing the whole photo (nothing cut off) instead of filling the frame
 * @returns {Promise<Blob | null>} the edited JPEG, or null if the seller cancelled
 */
export async function cropPhoto(file, { aspect = 1, title = 'Edit your photo', hint = 'Drag to move. Pinch or slide to zoom. Keep the product in the middle.', startWhole = false } = {}) {
  const original = await createImageBitmap(file);
  return new Promise((resolve) => {
    const frameW = Math.min(window.innerWidth - 40, aspect > 1 ? 520 : 420);
    const frameH = Math.round(frameW / aspect);
    let source = original;
    let turns = 0;
    let filter = 'original';
    const adjust = { light: 100, contrast: 100, colour: 100 };
    let limits;
    let scale;
    let offset;
    function fitSource() {
      limits = zoomLimits(source.width, source.height, frameW, frameH);
      scale = startWhole ? limits.min : limits.cover;
      offset = clampOffset({ x: (frameW - source.width * scale) / 2, y: (frameH - source.height * scale) / 2 }, source.width * scale, source.height * scale, frameW, frameH);
    }
    fitSource();

    const ratio = window.devicePixelRatio || 1;
    const canvas = el('canvas', { class: 'cropper__canvas', width: String(Math.round(frameW * ratio)), height: String(Math.round(frameH * ratio)), tabindex: '0', 'aria-label': 'Photo. Drag or use the arrow keys to move it; plus and minus to zoom.' });
    canvas.style.width = `${frameW}px`;
    canvas.style.height = `${frameH}px`;
    const context = canvas.getContext('2d');
    const canFilter = 'filter' in context;

    const slider = el('input', { type: 'range', class: 'cropper__zoom', min: '0', max: '1000', 'aria-label': 'Zoom' });
    const toSlider = (v) => String(Math.round(((Math.log(v) - Math.log(limits.min)) / (Math.log(limits.max) - Math.log(limits.min))) * 1000));
    const fromSlider = (v) => Math.exp(Math.log(limits.min) + (Number(v) / 1000) * (Math.log(limits.max) - Math.log(limits.min)));
    slider.value = toSlider(scale);

    function paint(ctx, k) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, frameW * k, frameH * k);
      if (canFilter) ctx.filter = filterString(filter, adjust);
      ctx.drawImage(source, offset.x * k, offset.y * k, source.width * scale * k, source.height * scale * k);
      if (canFilter) ctx.filter = 'none';
    }
    function draw() {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      paint(context, 1);
    }
    function zoomTo(next, centreX = frameW / 2, centreY = frameH / 2) {
      const clamped = Math.min(limits.max, Math.max(limits.min, next));
      const px = (centreX - offset.x) / scale;
      const py = (centreY - offset.y) / scale;
      scale = clamped;
      offset = clampOffset({ x: centreX - px * scale, y: centreY - py * scale }, source.width * scale, source.height * scale, frameW, frameH);
      slider.value = toSlider(scale);
      draw();
    }
    function moveBy(dx, dy) {
      offset = clampOffset({ x: offset.x + dx, y: offset.y + dy }, source.width * scale, source.height * scale, frameW, frameH);
      draw();
    }

    const pointers = new Map();
    let pinchStart = null;
    canvas.addEventListener('pointerdown', (event) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale };
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const rect = canvas.getBoundingClientRect();
        zoomTo(pinchStart.scale * (Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.distance), (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
      } else if (pointers.size === 1) {
        moveBy(event.clientX - last.x, event.clientY - last.y);
      }
    });
    const release = (event) => { pointers.delete(event.pointerId); if (pointers.size < 2) pinchStart = null; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomTo(scale * (event.deltaY < 0 ? 1.08 : 1 / 1.08), event.clientX - rect.left, event.clientY - rect.top);
    }, { passive: false });
    canvas.addEventListener('keydown', (event) => {
      const step = event.shiftKey ? 40 : 10;
      const moves = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
      if (moves[event.key]) { event.preventDefault(); moveBy(...moves[event.key]); }
      if (event.key === '+' || event.key === '=') zoomTo(scale * 1.1);
      if (event.key === '-') zoomTo(scale / 1.1);
    });
    slider.addEventListener('input', () => zoomTo(fromSlider(slider.value)));

    // Crop tools
    const rotate = el('button', { type: 'button', class: 'button button--quiet button--small', text: '↻ Rotate' });
    rotate.addEventListener('click', () => { turns += 1; source = rotated(original, turns); fitSource(); slider.value = toSlider(scale); draw(); });
    const whole = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Show whole photo' });
    whole.addEventListener('click', () => zoomTo(limits.min));
    const fill = el('button', { type: 'button', class: 'button button--quiet button--small', text: aspect === 1 ? 'Fill the square' : 'Fill the frame' });
    fill.addEventListener('click', () => zoomTo(limits.cover));
    const cropTools = el('div', { class: 'editor__tools' }, [
      el('div', { class: 'cropper__row' }, [el('span', { class: 'cropper__icon', 'aria-hidden': 'true', text: '−' }), slider, el('span', { class: 'cropper__icon', 'aria-hidden': 'true', text: '+' })]),
      el('div', { class: 'cropper__row' }, [rotate, whole, fill]),
    ]);

    // Filters: small previews, like the iPhone's strip
    const thumb = 64;
    const filterButtons = PHOTO_FILTERS.map((f) => {
      const c = el('canvas', { width: String(thumb), height: String(thumb), 'aria-hidden': 'true' });
      const b = el('button', { type: 'button', class: 'editor__filter', 'aria-pressed': String(f.id === filter) }, [c, el('span', { text: f.name })]);
      b.addEventListener('click', () => { filter = f.id; filterButtons.forEach((x) => x.btn.setAttribute('aria-pressed', String(x.id === filter))); draw(); });
      return { id: f.id, btn: b, canvas: c, css: f.css };
    });
    function drawThumbs() {
      const s2 = Math.max(thumb / original.width, thumb / original.height);
      for (const f of filterButtons) {
        const x = f.canvas.getContext('2d');
        if (canFilter) x.filter = f.css || 'none';
        x.drawImage(original, (thumb - original.width * s2) / 2, (thumb - original.height * s2) / 2, original.width * s2, original.height * s2);
      }
    }
    const filterTools = el('div', { class: 'editor__tools editor__filters' }, filterButtons.map((f) => f.btn));

    // Adjust: light, contrast, colour
    const adjustRow = (key, label) => {
      const range = el('input', { type: 'range', min: '50', max: '150', value: '100', class: 'cropper__zoom', 'aria-label': label });
      const out = el('span', { class: 'editor__value', text: '0' });
      range.addEventListener('input', () => { adjust[key] = Number(range.value); out.textContent = String(adjust[key] - 100); draw(); });
      return { row: el('label', { class: 'editor__adjust' }, [el('span', { text: label }), range, out]), range, out, key };
    };
    const adjustRows = [adjustRow('light', 'Light'), adjustRow('contrast', 'Contrast'), adjustRow('colour', 'Colour')];
    const resetAdjust = el('button', { type: 'button', class: 'text-button', text: 'Reset' });
    resetAdjust.addEventListener('click', () => { for (const r of adjustRows) { adjust[r.key] = 100; r.range.value = '100'; r.out.textContent = '0'; } draw(); });
    const adjustTools = el('div', { class: 'editor__tools' }, [...adjustRows.map((r) => r.row), resetAdjust]);

    // Tabs: Crop, Filters, Adjust (Filters and Adjust need a browser that can filter canvases)
    const tabs = [['crop', 'Crop', cropTools], ...(canFilter ? [['filters', 'Filters', filterTools], ['adjust', 'Adjust', adjustTools]] : [])];
    const toolBox = el('div');
    const tabButtons = tabs.map(([id, label, tools]) => {
      const b = el('button', { type: 'button', class: 'editor__tab', role: 'tab', 'aria-selected': 'false', text: label });
      b.addEventListener('click', () => { tabButtons.forEach((x) => x.setAttribute('aria-selected', String(x === b))); toolBox.replaceChildren(tools); if (id === 'filters') drawThumbs(); });
      return b;
    });
    tabButtons[0].setAttribute('aria-selected', 'true');
    toolBox.replaceChildren(cropTools);

    const cancel = el('button', { type: 'button', class: 'button button--quiet', text: 'Cancel' });
    const use = el('button', { type: 'button', class: 'button button--primary', text: 'Done' });

    const dialog = el('div', { class: 'cropper', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cropper-title' }, [
      el('div', { class: `cropper__panel${aspect > 1 ? ' cropper__panel--wide' : ''}` }, [
        el('h2', { class: 'section-title', id: 'cropper-title', text: title }),
        el('p', { class: 'field__hint', text: hint }),
        el('div', { class: 'cropper__frame' }, [canvas]),
        ...(tabs.length > 1 ? [el('div', { class: 'editor__tabs', role: 'tablist', 'aria-label': 'Edit' }, tabButtons)] : []),
        toolBox,
        el('div', { class: 'cropper__actions' }, [cancel, use]),
      ]),
    ]);

    const before = document.activeElement;
    function close(result) {
      document.removeEventListener('keydown', onEscape);
      dialog.remove();
      original.close?.();
      before?.focus?.();
      resolve(result);
    }
    function onEscape(event) {
      if (event.key === 'Escape') close(null);
    }
    cancel.addEventListener('click', () => close(null));
    use.addEventListener('click', () => {
      const outW = aspect >= 1 ? OUTPUT_SIZE * (aspect > 1 ? 1.6 : 1) : Math.round(OUTPUT_SIZE * aspect);
      const out = document.createElement('canvas');
      out.width = Math.round(outW);
      out.height = Math.round(outW / aspect);
      paint(out.getContext('2d'), out.width / frameW);
      out.toBlob((blob) => close(blob), 'image/jpeg', 0.86);
    });
    document.addEventListener('keydown', onEscape);
    document.body.append(dialog);
    draw();
    canvas.focus();
  });
}
