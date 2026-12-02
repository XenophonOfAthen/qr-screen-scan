const jsQR = require('jsqr');

// Find every QR code in a BGRA bitmap. jsQR returns one code per pass, so after
// each hit we paint over that code and search again.
function decodeAll(bgra, width, height, maxCodes = 20) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = bgra[i + 2];
    rgba[i + 1] = bgra[i + 1];
    rgba[i + 2] = bgra[i];
    rgba[i + 3] = 255;
  }

  const found = [];
  for (let n = 0; n < maxCodes; n++) {
    const code = jsQR(rgba, width, height, { inversionAttempts: 'attemptBoth' });
    if (!code) break;
    if (code.data) found.push(code.data);
    blankRegion(rgba, width, height, code.location);
  }
  return found;
}

function blankRegion(rgba, width, height, loc) {
  const pts = [loc.topLeftCorner, loc.topRightCorner, loc.bottomLeftCorner, loc.bottomRightCorner];
  const pad = 12;
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.x))) - pad);
  const x1 = Math.min(width - 1, Math.ceil(Math.max(...pts.map((p) => p.x))) + pad);
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p.y))) - pad);
  const y1 = Math.min(height - 1, Math.ceil(Math.max(...pts.map((p) => p.y))) + pad);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 255;
    }
  }
}

module.exports = { decodeAll };
