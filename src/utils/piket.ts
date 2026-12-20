export const INDONESIAN_DAYS = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export interface InternetTimeResult {
  epochMs: number;
  dateYmd: string;
  timeHms: string;
  dayName: string;
  source: string;
  syncedAtPerf: number;
  isVerifiedInternet: boolean;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function calculateBearingDegrees(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const dLon = toRad(toLng - fromLng);
  const lat1 = toRad(fromLat);
  const lat2 = toRad(toLat);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function getWibPartsFromEpoch(epochMs: number): {
  year: number;
  month: number; // 0-indexed
  day: number;
  dateYmd: string;
  timeHms: string;
  dayName: string;
} {
  const dateObj = new Date(epochMs);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(dateObj);

  const pick = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const yStr = pick('year');
  const mStr = pick('month');
  const dStr = pick('day');
  const hRaw = pick('hour');
  const hh = hRaw === '24' ? '00' : hRaw;
  const mm = pick('minute');
  const ss = pick('second');

  const dayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    weekday: 'short',
  }).format(dateObj);
  const dayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  return {
    year: Number(yStr),
    month: Number(mStr) - 1,
    day: Number(dStr),
    dateYmd: `${yStr}-${mStr}-${dStr}`,
    timeHms: `${hh}:${mm}:${ss}`,
    dayName: INDONESIAN_DAYS[dayMap[dayShort] ?? dateObj.getDay()],
  };
}

export function formatTanggalIndo(dateYmd?: string): string {
  if (!dateYmd) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateYmd).trim());
  if (!match) return String(dateYmd);
  const [, y, m, d] = match;
  const monthIdx = Number(m) - 1;
  return `${Number(d)} ${INDONESIAN_MONTHS[monthIdx] || m} ${y}`;
}

/**
 * Normalizes a latitude or longitude value coming from user input or Google Sheets.
 * Handles:
 * - Standard dot decimals: "-6.369335", "106.849889"
 * - Indonesian comma decimals: "-6,369335", "106,849889"
 * - Leading apostrophe text markers from Sheets: "'-6.369335"
 * - Google Sheets Indonesian-locale thousands-separator corruption where "."
 *   is treated as a thousands separator (e.g. "-636.933.492.728.361" -> "-6.369335",
 *   "10.684.988.906.886.900" -> "106.849889")
 */
export function normalizeCoordinateString(raw: unknown, kind: 'lat' | 'lng'): string {
  if (raw === undefined || raw === null) return '';
  let s = String(raw).trim().replace(/^'+/, '').replace(/\s+/g, '');
  if (!s) return '';

  const minVal = kind === 'lat' ? -90 : -180;
  const maxVal = kind === 'lat' ? 90 : 180;

  const formatValid = (num: number): string => {
    if (!Number.isFinite(num) || num < minVal || num > maxVal || num === 0) return '';
    return num.toFixed(6);
  };

  // Single comma and no dot -> Indonesian decimal separator (e.g. "-6,369335")
  if (s.includes(',') && !s.includes('.')) {
    const candidate = Number(s.replace(',', '.'));
    const formatted = formatValid(candidate);
    if (formatted) return formatted;
  }

  // Standard single dot or integer already within valid GPS bounds
  if (/^-?\d+(?:\.\d+)?$/.test(s)) {
    const candidate = Number(s);
    if (Number.isFinite(candidate) && candidate >= minVal && candidate <= maxVal) {
      return candidate === 0 ? '' : candidate.toFixed(6);
    }
  }

  // Mixed dots and comma (e.g. "106.849,89" rare locale mix)
  if (s.includes('.') && s.includes(',')) {
    const candidate = Number(s.replace(/\./g, '').replace(',', '.'));
    const formatted = formatValid(candidate);
    if (formatted) return formatted;
  }

  // Recover Indonesian-locale corrupted coordinates (multiple dots or oversized integer >= 6 digits)
  const isNegative = s.startsWith('-');
  const digits = s.replace(/[^0-9]/g, '');
  if (digits.length >= 6) {
    let intDigits = 0;
    if (kind === 'lat') {
      // Indonesia latitudes span approx -11 to +6 degrees
      if (isNegative && (digits.startsWith('10') || digits.startsWith('11'))) {
        intDigits = 2;
      } else {
        intDigits = 1;
      }
    } else {
      // Indonesia longitudes span approx 95 to 141 degrees
      if (digits.startsWith('1')) {
        intDigits = 3;
      } else if (Number(digits.slice(0, 2)) >= 90) {
        intDigits = 2;
      } else {
        intDigits = 3;
      }
    }

    if (intDigits > 0 && digits.length > intDigits) {
      const reconstructed = `${isNegative ? '-' : ''}${digits.slice(0, intDigits)}.${digits.slice(intDigits)}`;
      const formatted = formatValid(Number(reconstructed));
      if (formatted) return formatted;
    }
  }

  return '';
}

export function normalizeRadiusMeter(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw).trim().replace(/^'+/, '').replace(/[^\d.,]/g, '').replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.max(10, Math.min(10000, Math.round(n)));
}

export function parseCoordinatePairInput(input: string): { lat: string; lng: string } | null {
  const cleaned = input.trim();
  const match = /^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/.exec(cleaned);
  if (!match) return null;
  const lat = normalizeCoordinateString(match[1], 'lat');
  const lng = normalizeCoordinateString(match[2], 'lng');
  if (!lat || !lng) return null;
  return { lat, lng };
}

export function isValidCoordinate(lat?: string | number | null, lng?: string | number | null): boolean {
  const normLat = normalizeCoordinateString(lat, 'lat');
  const normLng = normalizeCoordinateString(lng, 'lng');
  if (!normLat || !normLng) return false;
  const latNum = Number(normLat);
  const lngNum = Number(normLng);
  return (
    Number.isFinite(latNum) &&
    Number.isFinite(lngNum) &&
    latNum >= -90 &&
    latNum <= 90 &&
    lngNum >= -180 &&
    lngNum <= 180 &&
    !(latNum === 0 && lngNum === 0)
  );
}

export async function fetchTrustedInternetTime(
  gasTimeFallback?: () => Promise<{
    success: boolean;
    epochMs?: number;
    dateYmd?: string;
    timeHms?: string;
    dayName?: string;
    source?: string;
  }>
): Promise<InternetTimeResult> {
  // 1. Primary: Portal backend /api/server-time (fetches Google HTTP Date header)
  try {
    const controller = new AbortController();
    const tid = window.setTimeout(() => controller.abort(), 4500);
    try {
      const startPerf = performance.now();
      const res = await fetch('/api/server-time', {
        cache: 'no-store',
        signal: controller.signal,
      });
      if (res.ok) {
        const json = await res.json();
        if (json && json.success && Number.isFinite(Number(json.epochMs))) {
          const halfRtt = (performance.now() - startPerf) / 2;
          const adjustedEpoch = Number(json.epochMs) + halfRtt;
          const parts = getWibPartsFromEpoch(adjustedEpoch);
          return {
            epochMs: adjustedEpoch,
            dateYmd: parts.dateYmd,
            timeHms: parts.timeHms,
            dayName: parts.dayName,
            source: String(json.source || 'Internet Time (WIB)'),
            syncedAtPerf: performance.now(),
            isVerifiedInternet: true,
          };
        }
      }
    } finally {
      window.clearTimeout(tid);
    }
  } catch {
    // Fallback to GAS server time
  }

  // 2. Secondary: Google Apps Script server time
  if (gasTimeFallback) {
    try {
      const startPerf = performance.now();
      const gasRes = await gasTimeFallback();
      if (gasRes && gasRes.success && Number.isFinite(Number(gasRes.epochMs))) {
        const halfRtt = (performance.now() - startPerf) / 2;
        const adjustedEpoch = Number(gasRes.epochMs) + halfRtt;
        const parts = getWibPartsFromEpoch(adjustedEpoch);
        return {
          epochMs: adjustedEpoch,
          dateYmd: parts.dateYmd,
          timeHms: parts.timeHms,
          dayName: parts.dayName,
          source: gasRes.source || 'Server Google (WIB)',
          syncedAtPerf: performance.now(),
          isVerifiedInternet: true,
        };
      }
    } catch {
      // Fallback last resort
    }
  }

  // 3. Offline fallback (flagged clearly as unverified)
  const fallbackEpoch = Date.now();
  const parts = getWibPartsFromEpoch(fallbackEpoch);
  return {
    epochMs: fallbackEpoch,
    dateYmd: parts.dateYmd,
    timeHms: parts.timeHms,
    dayName: parts.dayName,
    source: 'Offline (Jam Perangkat)',
    syncedAtPerf: performance.now(),
    isVerifiedInternet: false,
  };
}
