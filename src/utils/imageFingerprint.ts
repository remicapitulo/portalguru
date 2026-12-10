export interface ImageFingerprint {
  sha256?: string;
  dhash: string; // 16 hex chars (64-bit gradient hash)
  grid: string;  // 144 hex nibbles (12x12 quantized luminance)
  aspect: number; // width / height rounded to 2 decimals
}

const FINGERPRINT_VERSION = 'v1';

export function serializeFingerprint(fp: ImageFingerprint): string {
  return JSON.stringify({
    v: FINGERPRINT_VERSION,
    sha256: fp.sha256 || '',
    dhash: fp.dhash,
    grid: fp.grid,
    aspect: fp.aspect,
  });
}

export function deserializeFingerprint(raw?: string | null): ImageFingerprint | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.dhash === 'string' && typeof parsed.grid === 'string') {
      return {
        sha256: parsed.sha256 || undefined,
        dhash: parsed.dhash,
        grid: parsed.grid,
        aspect: typeof parsed.aspect === 'number' ? parsed.aspect : 1,
      };
    }
  } catch {
    // Ignore malformed fingerprint string
  }
  return null;
}

async function computeFastHash(text: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const data = new TextEncoder().encode(text);
      const buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fallback below if subtle crypto is unavailable in context
  }
  // Dual FNV-1a 32-bit fallback
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export async function computeImageFingerprint(src: string): Promise<ImageFingerprint | null> {
  if (!src) return null;
  try {
    const img = await loadImageElement(src);
    const w = img.naturalWidth || img.width || 1;
    const h = img.naturalHeight || img.height || 1;
    const aspect = Math.round((w / Math.max(h, 1)) * 100) / 100;

    // 1. 9x8 dHash
    const dCanvas = document.createElement('canvas');
    dCanvas.width = 9;
    dCanvas.height = 8;
    const dCtx = dCanvas.getContext('2d');
    if (!dCtx) return null;
    dCtx.drawImage(img, 0, 0, 9, 8);
    const dPixels = dCtx.getImageData(0, 0, 9, 8).data;

    let dBits = '';
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const idxL = (y * 9 + x) * 4;
        const idxR = (y * 9 + x + 1) * 4;
        const lumL = 0.299 * dPixels[idxL] + 0.587 * dPixels[idxL + 1] + 0.114 * dPixels[idxL + 2];
        const lumR = 0.299 * dPixels[idxR] + 0.587 * dPixels[idxR + 1] + 0.114 * dPixels[idxR + 2];
        dBits += lumL > lumR ? '1' : '0';
      }
    }
    let dhash = '';
    for (let i = 0; i < 64; i += 4) {
      dhash += parseInt(dBits.slice(i, i + 4), 2).toString(16);
    }

    // 2. 12x12 quantized luminance grid (144 nibbles)
    const gCanvas = document.createElement('canvas');
    gCanvas.width = 12;
    gCanvas.height = 12;
    const gCtx = gCanvas.getContext('2d');
    if (!gCtx) return null;
    gCtx.drawImage(img, 0, 0, 12, 12);
    const gPixels = gCtx.getImageData(0, 0, 12, 12).data;

    let grid = '';
    for (let i = 0; i < 144; i++) {
      const p = i * 4;
      const lum = 0.299 * gPixels[p] + 0.587 * gPixels[p + 1] + 0.114 * gPixels[p + 2];
      const nibble = Math.min(15, Math.max(0, Math.round((lum / 255) * 15)));
      grid += nibble.toString(16);
    }

    const sha256 = src.startsWith('data:') ? await computeFastHash(src) : undefined;

    return {
      sha256,
      dhash,
      grid,
      aspect,
    };
  } catch {
    // Fallback to string hash only for data URLs if canvas fails
    if (src.startsWith('data:')) {
      const sha256 = await computeFastHash(src);
      return {
        sha256,
        dhash: '',
        grid: '',
        aspect: 1,
      };
    }
    return null;
  }
}

function hexHammingDistance(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 999;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    const x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    dist += ((x >> 0) & 1) + ((x >> 1) & 1) + ((x >> 2) & 1) + ((x >> 3) & 1);
  }
  return dist;
}

function gridMeanDiff(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 999;
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += Math.abs(parseInt(a[i], 16) - parseInt(b[i], 16));
  }
  return sum / a.length;
}

export function areFingerprintsSameImage(
  a?: ImageFingerprint | null,
  b?: ImageFingerprint | null
): boolean {
  if (!a || !b) return false;
  if (a.sha256 && b.sha256 && a.sha256 === b.sha256) return true;
  if (!a.dhash || !b.dhash || !a.grid || !b.grid) return false;

  const maxAspect = Math.max(a.aspect || 1, b.aspect || 1, 0.01);
  if (Math.abs((a.aspect || 1) - (b.aspect || 1)) / maxAspect > 0.06) {
    return false;
  }

  const hamming = hexHammingDistance(a.dhash, b.dhash);
  const diff = gridMeanDiff(a.grid, b.grid);
  return hamming <= 4 && diff <= 0.65;
}
