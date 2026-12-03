// Plays a shop's feature video: muted, looping, only the part the seller kept.

import { el } from '../dom.js';
import { videoUrl } from './api.js';

/** A muted, looping video that plays only the part the seller kept. */
export function clipVideo(shop, attrs = {}) {
  const start = Number(shop.feature_start ?? 0) || 0;
  const end = Number(shop.feature_end ?? 0) || 0;
  const v = el('video', { src: `${videoUrl(shop.feature_path)}${end > start ? `#t=${start},${end}` : ''}`, muted: '', playsinline: '', autoplay: '', preload: 'metadata', ...(end > start ? {} : { loop: '' }), ...attrs });
  v.muted = true;
  if (end > start) {
    v.addEventListener('timeupdate', () => { if (v.currentTime >= end - 0.05 || v.currentTime < start - 0.5) { v.currentTime = start; if (v.paused && v.autoplay) v.play().catch(() => {}); } });
    v.addEventListener('ended', () => { v.currentTime = start; v.play().catch(() => {}); });
    v.addEventListener('pause', () => { if (v.currentTime >= end - 0.1) { v.currentTime = start; v.play().catch(() => {}); } });
  }
  return v;
}
