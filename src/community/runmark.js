// The Pluger Run mark drawn on a canvas: the map pin that is also a plug, with a heartbeat
// running into a P. The same shape as the app's icon (RUN_LOGO_SVG in dom.js), so the score
// card and the phone's lock screen carry the real mark and not a stand-in.
//
// Nothing is imported here on purpose: the lock screen controls use it too, and they must
// stay loadable anywhere.

export const GOLD = '#D4AF37';

/**
 * Draw the mark in a square `size` wide, with its top left corner at (x, y).
 * @param {CanvasRenderingContext2D} c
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
