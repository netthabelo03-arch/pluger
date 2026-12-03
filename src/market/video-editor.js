// Trim a shop video before it uploads, the way the iPhone Photos app does:
// a strip of frames with a start and an end handle, play to check, then Done.
// The video file is uploaded whole; the shop page plays only the chosen part.

import { el } from '../dom.js';

export const MAX_CLIP_SECONDS = 60;
export const MIN_CLIP_SECONDS = 1;

/** "1:05" from seconds. */
export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Keeps a trim inside the video and no longer than the limit. When the end moves
 * past the limit the start follows (and the other way round), like the iPhone.
 * @param {'start'|'end'} moved which handle the seller moved
 */
export function clampTrim({ start, end }, duration, moved = 'end', max = MAX_CLIP_SECONDS, min = MIN_CLIP_SECONDS) {
  const d = Math.max(0, duration);
  let s = Math.min(Math.max(0, start), d);
  let e = Math.min(Math.max(0, end), d);
  if (moved === 'start') {
    s = Math.min(s, Math.max(0, d - min));
    if (e - s < min) e = Math.min(d, s + min);
    if (e - s > max) e = s + max;
  } else {
    e = Math.max(e, Math.min(d, min));
    if (e - s < min) s = Math.max(0, e - min);
    if (e - s > max) s = e - max;
  }
  return { start: Math.round(s * 10) / 10, end: Math.round(e * 10) / 10 };
}

/**
 * Show the trimmer for one video.
 * @param {File} file
 * @returns {Promise<{ start: number, end: number, duration: number } | null>} null if cancelled
 */
export function trimVideo(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = el('video', { class: 'trim__video', src: url, muted: '', playsinline: '', preload: 'auto', 'aria-label': 'Your video' });
    video.muted = true;
    const strip = el('div', { class: 'trim__strip', 'aria-hidden': 'true' });
    const shade = { left: el('div', { class: 'trim__shade trim__shade--left' }), right: el('div', { class: 'trim__shade trim__shade--right' }) };
    const window_ = el('div', { class: 'trim__window' });
    const startRange = el('input', { type: 'range', class: 'trim__range', min: '0', step: '0.1', 'aria-label': 'Start' });
    const endRange = el('input', { type: 'range', class: 'trim__range', min: '0', step: '0.1', 'aria-label': 'End' });
    const track = el('div', { class: 'trim__track' }, [strip, shade.left, shade.right, window_, startRange, endRange]);
    const info = el('p', { class: 'trim__info', 'aria-live': 'polite' });
    const play = el('button', { type: 'button', class: 'button button--quiet button--small', text: '▶ Play' });
    const cancel = el('button', { type: 'button', class: 'button button--quiet', text: 'Cancel' });
    const done = el('button', { type: 'button', class: 'button button--primary', text: 'Done' });
    let duration = 0;
    let trim = { start: 0, end: 0 };

    function show() {
      startRange.value = String(trim.start);
      endRange.value = String(trim.end);
      const a = duration ? (trim.start / duration) * 100 : 0;
      const b = duration ? (trim.end / duration) * 100 : 100;
      shade.left.style.width = `${a}%`;
      shade.right.style.width = `${100 - b}%`;
      window_.style.left = `${a}%`;
      window_.style.width = `${b - a}%`;
      info.textContent = `${clock(trim.start)} – ${clock(trim.end)} · ${Math.round(trim.end - trim.start)} seconds${duration > MAX_CLIP_SECONDS ? ` (up to ${MAX_CLIP_SECONDS})` : ''}`;
    }
    startRange.addEventListener('input', () => { trim = clampTrim({ ...trim, start: Number(startRange.value) }, duration, 'start'); show(); video.currentTime = trim.start; });
    endRange.addEventListener('input', () => { trim = clampTrim({ ...trim, end: Number(endRange.value) }, duration, 'end'); show(); video.currentTime = Math.max(trim.start, trim.end - 0.1); });

    video.addEventListener('timeupdate', () => {
      if (!video.paused && video.currentTime >= trim.end) { video.pause(); video.currentTime = trim.start; play.textContent = '▶ Play'; }
    });
    play.addEventListener('click', () => {
      if (video.paused) {
        if (video.currentTime < trim.start || video.currentTime >= trim.end - 0.1) video.currentTime = trim.start;
        video.play().catch(() => {});
        play.textContent = '❚❚ Pause';
      } else { video.pause(); play.textContent = '▶ Play'; }
    });

    async function filmstrip() {
      // A second, hidden copy grabs evenly spaced frames for the strip.
      const grab = document.createElement('video');
      grab.muted = true; grab.preload = 'auto'; grab.src = url;
      await new Promise((r) => { grab.onloadeddata = r; grab.onerror = r; });
      const count = 8;
      const frames = [];
      for (let i = 0; i < count; i += 1) {
        const c = el('canvas', { width: '80', height: '56' });
        frames.push(c);
      }
      strip.replaceChildren(...frames);
      for (let i = 0; i < count; i += 1) {
        try {
          await new Promise((r) => { grab.onseeked = r; grab.currentTime = Math.min(duration - 0.05, (duration / count) * (i + 0.5)); setTimeout(r, 1500); });
          const c = frames[i].getContext('2d');
          const k = Math.max(80 / grab.videoWidth, 56 / grab.videoHeight);
          c.drawImage(grab, (80 - grab.videoWidth * k) / 2, (56 - grab.videoHeight * k) / 2, grab.videoWidth * k, grab.videoHeight * k);
        } catch { /* leave that frame blank */ }
      }
      grab.removeAttribute('src');
    }

    video.addEventListener('loadedmetadata', () => {
      duration = Number.isFinite(video.duration) ? video.duration : 0;
      startRange.max = endRange.max = String(duration);
      trim = clampTrim({ start: 0, end: Math.min(duration, MAX_CLIP_SECONDS) }, duration, 'end');
      show();
      filmstrip();
    }, { once: true });

    const dialog = el('div', { class: 'cropper', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'trim-title' }, [
      el('div', { class: 'cropper__panel cropper__panel--wide' }, [
        el('h2', { class: 'section-title', id: 'trim-title', text: 'Trim your video' }),
        el('p', { class: 'field__hint', text: `Drag the gold handles to choose the part to show, up to ${MAX_CLIP_SECONDS} seconds. It plays on mute and loops on your shop page.` }),
        el('div', { class: 'trim__frame' }, [video]),
        track,
        el('div', { class: 'cropper__row' }, [play, info]),
        el('div', { class: 'cropper__actions' }, [cancel, done]),
      ]),
    ]);
    const before = document.activeElement;
    function close(result) {
      document.removeEventListener('keydown', onEscape);
      video.pause();
      dialog.remove();
      URL.revokeObjectURL(url);
      before?.focus?.();
      resolve(result);
    }
    function onEscape(event) { if (event.key === 'Escape') close(null); }
    cancel.addEventListener('click', () => close(null));
    done.addEventListener('click', () => close(duration ? { ...trim, duration } : { start: 0, end: 0, duration: 0 }));
    video.addEventListener('error', () => { info.textContent = 'This browser cannot preview this video. It will upload whole; choose a shorter one if it is over 1 minute.'; }, { once: true });
    document.addEventListener('keydown', onEscape);
    document.body.append(dialog);
    play.focus();
  });
}
