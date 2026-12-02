// App icon: a "snapshot" of a QR code — camera viewfinder corner brackets around
// a mini QR code, with a red scan line across it. Drawn in code (no image files),
// supersampled for smooth edges at any size.

const BLUE = [0x4f, 0x7c, 0xff];
const INK = [0x16, 0x18, 0x1d];
const WHITE = [0xff, 0xff, 0xff];
const RED = [0xff, 0x3b, 0x4f];

// 11x11 mini QR: three finder patterns + data dots.
const QR = [
  '11111.11111',
  '1...1.1...1',
  '1.1.1.1.1.1',
  '1...1.1...1',
  '11111.11111',
  '......1.1..',
  '11111.1.11.',
  '1...1..1..1',
  '1.1.1.11.1.',
  '1...1.1..11',
  '11111..1.1.',
];

const inRect = (x, y, x0, y0, x1, y1) => x >= x0 && x < x1 && y >= y0 && y < y1;

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  if (!inRect(x, y, x0, y0, x1, y1)) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

// Color at a point in unit coordinates (0..1), or null for transparent.
function sample(x, y) {
  // Red scan line (drawn on top of everything)
  if (Math.abs(y - 0.5) < 0.032 && x > 0.06 && x < 0.94) return RED;

  // Viewfinder corner brackets
  const t = 0.085, len = 0.3, m = 0.02, e = 1 - m;
  const brackets = [
    [m, m, m + len, m + t], [m, m, m + t, m + len],            // top-left
    [e - len, m, e, m + t], [e - t, m, e, m + len],            // top-right
    [m, e - t, m + len, e], [m, e - len, m + t, e],            // bottom-left
    [e - len, e - t, e, e], [e - t, e - len, e, e],            // bottom-right
  ];
  for (const [x0, y0, x1, y1] of brackets) if (inRect(x, y, x0, y0, x1, y1)) return BLUE;

  // White card with the mini QR code
  const c0 = 0.17, c1 = 0.83;
  if (inRoundRect(x, y, c0, c0, c1, c1, 0.05)) {
    const q0 = 0.215, q1 = 0.785, n = QR.length, cell = (q1 - q0) / n;
    const gx = Math.floor((x - q0) / cell), gy = Math.floor((y - q0) / cell);
    if (gx >= 0 && gy >= 0 && gx < n && gy < n && QR[gy][gx] === '1') return INK;
    return WHITE;
  }
  return null;
}

// Returns a BGRA buffer of size x size.
function drawIcon(size) {
  const ss = 4; // 4x4 supersampling
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const col = sample((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size);
          if (col) { r += col[0]; g += col[1]; b += col[2]; a++; }
        }
      }
      const i = (py * size + px) * 4;
      if (a) {
        buf[i] = Math.round(b / a);
        buf[i + 1] = Math.round(g / a);
        buf[i + 2] = Math.round(r / a);
        buf[i + 3] = Math.round((a / (ss * ss)) * 255);
      }
    }
  }
  return buf;
}

function makeIcon(size = 32) {
  const { nativeImage } = require('electron');
  return nativeImage.createFromBitmap(drawIcon(size), { width: size, height: size });
}

module.exports = { drawIcon, makeIcon };
