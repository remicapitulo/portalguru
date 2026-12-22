import 'dotenv/config';
import http from 'http';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

interface ExpertMetricPayload {
  teacher: {
    nip: string;
    nama: string;
    mapel?: string;
    role?: string;
  };
  academicYear: string;
  semester: string;
  metrics: {
    supervisi: { kbm: number; administrasi: number; rataRata: number; catatan?: string };
    absensi: {
      kehadiran: number;
      keterlambatan: number;
      kepulangan: number;
      doa_bersama: number;
      share_eflayer: number;
      rataRata: number;
      catatan?: string;
    };
    yayasan: { milad: number; talim: number; sosialisasi: number; rataRata: number; catatan?: string };
    adab: {
      komunikasi_pimpinan: number;
      komunikasi_siswa: number;
      komunikasi_ortu: number;
      komunikasi_sejawat: number;
      seragam: number;
      adab_pakaian: number;
      ketaatan_tugas: number;
      dandanan: number;
      rataRata: number;
    };
    peerReviewCount: number;
    peerNotes?: string[];
    rapor: { jumlah: number; rata_rata: number; kategori: string; catatanYayasan?: string };
    perangkat?: {
      percentage: number;
      filledSlots: number;
      totalSlots: number;
      breakdown?: Record<string, number>;
    };
    ketidakhadiranCount?: number;
    ketidakhadiranSummary?: {
      periodLabel?: string;
      totalRecords?: number;
      totalDays?: number;
      nonTugasDays?: number;
      rejectedCount?: number;
      adaSuratCount?: number;
      tanpaSuratCount?: number;
      withInvalCount?: number;
      byJenis?: {
        sakit?: { count: number; days: number };
        izin?: { count: number; days: number };
        cuti?: { count: number; days: number };
        dinasLuar?: { count: number; days: number };
        lainnya?: { count: number; days: number };
      };
      details?: Array<{
        tanggal: string;
        hari: number;
        jenis: string;
        keterangan: string;
        status: string;
        adaSurat: string;
        invalGuru?: string;
        catatanAdmin?: string;
      }>;
    };
    piketSummary?: {
      periodLabel?: string;
      totalSessions?: number;
      uniqueWeeks?: number;
      completedWeeks?: number;
      uncompletedLateWeeks?: number;
      onTimeCount?: number;
      lebihAwalCount?: number;
      tepatWaktuCount?: number;
      lateCount?: number;
      onTimeRate?: number;
      piketScore?: number;
      recentDetails?: Array<{
        tanggal: string;
        hari: string;
        jam: string;
        statusLabel: string;
        isOnTime: boolean;
      }>;
    };
    nilaiMurid?: {
      periodMode?: string;
      periodLabel?: string;
      firstHalfLabel?: string;
      secondHalfLabel?: string;
      firstHalfGrades?: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
      secondHalfGrades?: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
      overallRataRata?: number;
      filledCount?: number;
      mapelList?: string[];
      catatanList?: string[];
    };
  };
  extraNotes?: string;
}

const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const clampScore = (val: unknown, fallback = 0): number => {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num * 10) / 10));
};

const determinePredikat = (score: number): { predikat: 'A' | 'B+' | 'B' | 'C'; predikatLabel: string } => {
  if (score >= 91) return { predikat: 'A', predikatLabel: 'Amat Baik (A)' };
  if (score >= 86) return { predikat: 'B+', predikatLabel: 'Baik Sekali (B+)' };
  if (score >= 81) return { predikat: 'B', predikatLabel: 'Baik (B)' };
  return { predikat: 'C', predikatLabel: 'Cukup / Perlu Pembinaan (C)' };
};

const PKG_MODEL_CANDIDATES = [
  'gemini-4-hydrogen',
  'gemini-helium',
  'gemini-3.5-flash-lite',
] as const;

const isTransientAiError = (err: any): boolean => {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.code || err?.error?.code || 0);
  return (
    status === 429 ||
    status === 503 ||
    status === 500 ||
    status === 502 ||
    status === 504 ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('etimedout') ||
    msg.includes('econnreset') ||
    msg.includes('fetch failed')
  );
};

const formatGeminiError = (err: any, fallbackMessage: string): { status: number; message: string } => {
  const rawMsg = String(err?.message || err || fallbackMessage);
  const lower = rawMsg.toLowerCase();
  const numericStatus = Number(err?.status || err?.code || err?.error?.code || 0);

  if (lower.includes('permission_denied') || lower.includes('api_key_invalid') || numericStatus === 403) {
    return {
      status: 403,
      message: 'Kunci API Gemini tidak valid atau belum memiliki izin. Periksa Settings > Secrets.',
    };
  }
  if (numericStatus === 429 || lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message: 'Batas kuota permintaan AI sedang penuh. Silakan tunggu beberapa saat lalu coba kembali.',
    };
  }
  if (
    numericStatus === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message: 'Layanan AI sedang mengalami lonjakan permintaan sementara (503). Sistem telah mencoba model cadangan, silakan klik ulang beberapa detik lagi.',
    };
  }
  return { status: 500, message: rawMsg || fallbackMessage };
};

async function runWithModelFallback<T>(
  fn: (model: string) => Promise<T>,
  models: readonly string[] = PKG_MODEL_CANDIDATES
): Promise<T> {
  let lastError: unknown;
  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        return await fn(model);
      } catch (err: any) {
        lastError = err;
        if (!isTransientAiError(err)) {
          throw err;
        }
        const isLastForModel = attempt === maxAttempts - 1;
        const waitMs = isLastForModel
          ? 300
          : 750 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
        console.warn(
          `[Gemini Fallback] ${model} attempt ${attempt + 1}/${maxAttempts} failed:`,
          String(err?.message || err).slice(0, 180)
        );
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  const httpServer = http.createServer(app);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // Trusted Internet/Provider Time endpoint (Asia/Jakarta / WIB) for Piket attendance
  const INDONESIAN_DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  app.get('/api/server-time', async (_req: Request, res: Response) => {
    let epochMs = Date.now();
    let source = 'Server Portal (WIB)';

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      try {
        const upstream = await fetch('https://www.google.com/generate_204', {
          method: 'HEAD',
          signal: controller.signal,
        });
        const dateHeader = upstream.headers.get('date');
        if (dateHeader) {
          const parsedMs = Date.parse(dateHeader);
          if (Number.isFinite(parsedMs) && parsedMs > 1_700_000_000_000) {
            epochMs = parsedMs;
            source = 'Internet Time (Google UTC/WIB)';
          }
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch {
      // Fallback safely to NTP-synced server clock
    }

    const nowDate = new Date(epochMs);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(nowDate);
    const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
    const hh = getPart('hour') === '24' ? '00' : getPart('hour');
    const dateYmd = `${getPart('year')}-${getPart('month')}-${getPart('day')}`;
    const timeHms = `${hh}:${getPart('minute')}:${getPart('second')}`;

    const dayShort = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      weekday: 'short',
    }).format(nowDate);
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayName = INDONESIAN_DAYS[dayMap[dayShort] ?? nowDate.getDay()];

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      success: true,
      epochMs,
      iso: nowDate.toISOString(),
      dateYmd,
      timeHms,
      dayName,
      timeZone: 'Asia/Jakarta',
      source,
    });
  });

  // ===== SHARED SERVER CACHE & IN-FLIGHT COALESCING FOR GOOGLE APPS SCRIPT / SHEETS =====
  const SHEETS_CACHE_TTL_MS = 45_000;
  const SHEETS_CACHE_MAX_ENTRIES = 40;
  const SHEETS_MAX_PAYLOAD_BYTES = 6 * 1024 * 1024;
  const SHEETS_UPSTREAM_TIMEOUT_MS = 20_000;

  interface CachedSheetEntry {
    body: string;
    contentType: string;
    status: number;
    timestamp: number;
  }

  const sheetsCache = new Map<string, CachedSheetEntry>();
  const sheetsInFlight = new Map<string, Promise<CachedSheetEntry>>();

  const parseAllowedSheetsUrl = (rawUrl: unknown): URL | null => {
    if (typeof rawUrl !== 'string') return null;
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 2048) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') return null;
      if (parsed.username || parsed.password || parsed.port !== '') return null;
      const host = parsed.hostname.toLowerCase();
      if (host === 'script.google.com' && parsed.pathname.startsWith('/macros/s/')) {
        return parsed;
      }
      if (host === 'docs.google.com' && parsed.pathname.startsWith('/spreadsheets/d/')) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  };

  const normalizeSheetsCacheKey = (parsed: URL): string => {
    const clean = new URL(parsed.toString());
    clean.searchParams.delete('_t');
    clean.searchParams.delete('t');
    clean.searchParams.sort();
    return clean.toString();
  };

  const setBoundedSheetsCache = (key: string, entry: CachedSheetEntry) => {
    if (sheetsCache.has(key)) {
      sheetsCache.delete(key);
    } else if (sheetsCache.size >= SHEETS_CACHE_MAX_ENTRIES) {
      const oldestKey = sheetsCache.keys().next().value;
      if (oldestKey !== undefined) sheetsCache.delete(oldestKey);
    }
    sheetsCache.set(key, entry);
  };

  app.get('/api/sheets-cache', async (req: Request, res: Response) => {
    const parsedUrl = parseAllowedSheetsUrl(req.query.url);
    if (!parsedUrl) {
      res.setHeader('X-Sheets-Cache', 'REJECTED');
      res.status(400).json({ success: false, error: 'URL tujuan tidak valid atau tidak diizinkan.' });
      return;
    }

    const force = req.query.force === '1' || req.query.force === 'true';
    const cacheKey = normalizeSheetsCacheKey(parsedUrl);

    if (!force) {
      const cached = sheetsCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < SHEETS_CACHE_TTL_MS) {
        res.setHeader('X-Sheets-Cache', 'HIT');
        res.setHeader('Content-Type', cached.contentType);
        res.status(cached.status).send(cached.body);
        return;
      }
    }

    let pending = !force ? sheetsInFlight.get(cacheKey) : undefined;
    if (!pending) {
      const upstreamUrl = cacheKey;
      pending = (async () => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), SHEETS_UPSTREAM_TIMEOUT_MS);
        try {
          const upstreamRes = await fetch(upstreamUrl, {
            method: 'GET',
            redirect: 'follow',
            signal: controller.signal,
            headers: {
              Accept: 'application/json, text/plain, text/csv, */*',
            },
          });

          // Verify any redirect stayed on HTTPS Google domains
          if (upstreamRes.url) {
            const finalParsed = new URL(upstreamRes.url);
            const finalHost = finalParsed.hostname.toLowerCase();
            const isGoogleHost =
              finalParsed.protocol === 'https:' &&
              (finalHost === 'script.google.com' ||
                finalHost === 'script.googleusercontent.com' ||
                finalHost === 'docs.google.com' ||
                finalHost.endsWith('.googleusercontent.com'));
            if (!isGoogleHost) {
              throw new Error('Redirect target host not allowed.');
            }
          }

          const body = await upstreamRes.text();
          if (Buffer.byteLength(body, 'utf8') > SHEETS_MAX_PAYLOAD_BYTES) {
            throw new Error('Upstream payload exceeds cache limit.');
          }

          const contentType = upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8';
          const entry: CachedSheetEntry = {
            body,
            contentType,
            status: upstreamRes.status,
            timestamp: Date.now(),
          };

          if (upstreamRes.ok) {
            setBoundedSheetsCache(cacheKey, entry);
          }
          return entry;
        } finally {
          clearTimeout(timeoutId);
          if (sheetsInFlight.get(cacheKey) === pending) {
            sheetsInFlight.delete(cacheKey);
          }
        }
      })();
      sheetsInFlight.set(cacheKey, pending);
    }

    try {
      const result = await pending;
      res.setHeader('X-Sheets-Cache', force ? 'REFRESH' : 'MISS');
      res.setHeader('Content-Type', result.contentType);
      res.status(result.status).send(result.body);
    } catch (err: any) {
      res.setHeader('X-Sheets-Cache', 'ERROR');
      const isTimeout = err?.name === 'AbortError';
      res.status(isTimeout ? 504 : 502).json({
        success: false,
        error: isTimeout ? 'Waktu tunggu koneksi ke Google Sheets habis.' : (err?.message || 'Gagal mengambil data upstream.'),
      });
    }
  });

  app.post('/api/sheets-cache/invalidate', (req: Request, res: Response) => {
    const rawUrl = req.body?.url;
    if (typeof rawUrl === 'string' && rawUrl.trim() !== '') {
      const parsed = parseAllowedSheetsUrl(rawUrl);
      if (parsed) {
        const basePrefix = `${parsed.origin}${parsed.pathname}`;
        for (const key of Array.from(sheetsCache.keys())) {
          if (key.startsWith(basePrefix)) {
            sheetsCache.delete(key);
          }
        }
      }
    } else {
      sheetsCache.clear();
    }
    res.json({ success: true });
  });

  // ===== BOUNDED GOOGLE DRIVE THUMBNAIL PROXY FOR CLIENT-SIDE DUPLICATE CHECK =====
  const DRIVE_THUMB_TTL_MS = 10 * 60_000;
  const DRIVE_THUMB_MAX_ENTRIES = 250;
  const driveThumbCache = new Map<string, { buf: Buffer; contentType: string; ts: number }>();

  app.get('/api/drive-thumb', async (req: Request, res: Response) => {
    const fileId = typeof req.query.fileId === 'string' ? req.query.fileId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
      res.status(400).json({ success: false, error: 'ID berkas tidak valid.' });
      return;
    }

    const cached = driveThumbCache.get(fileId);
    if (cached && Date.now() - cached.ts < DRIVE_THUMB_TTL_MS) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.send(cached.buf);
      return;
    }

    const candidateUrls = [
      `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w256`,
      `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w256`,
    ];

    for (const url of candidateUrls) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10_000);
      try {
        const upstream = await fetch(url, {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
        });
        const ct = upstream.headers.get('content-type') || '';
        if (upstream.ok && ct.startsWith('image/')) {
          const arrBuf = await upstream.arrayBuffer();
          const buf = Buffer.from(arrBuf);
          if (buf.byteLength > 0 && buf.byteLength <= 512 * 1024) {
            if (driveThumbCache.size >= DRIVE_THUMB_MAX_ENTRIES) {
              const oldest = driveThumbCache.keys().next().value;
              if (oldest !== undefined) driveThumbCache.delete(oldest);
            }
            driveThumbCache.set(fileId, { buf, contentType: ct, ts: Date.now() });
            res.setHeader('Content-Type', ct);
            res.setHeader('Cache-Control', 'public, max-age=600');
            res.send(buf);
            return;
          }
        }
      } catch {
        // Try next candidate URL
      } finally {
        clearTimeout(timeoutId);
      }
    }

    res.status(404).json({ success: false, error: 'Thumbnail tidak tersedia.' });
  });

  app.post('/api/pkg/analyze', async (req: Request, res: Response) => {
    try {
      const body = req.body as ExpertMetricPayload;

      if (!body || !body.teacher || typeof body.teacher.nama !== 'string' || typeof body.teacher.nip !== 'string') {
        res.status(400).json({ success: false, error: 'Data profil guru tidak lengkap.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          success: false,
          error: 'GEMINI_API_KEY belum tersedia. Silakan atur kunci API di panel Settings > Secrets.',
        });
        return;
      }

      const teacherName = body.teacher.nama.trim().slice(0, 120);
      const teacherNip = body.teacher.nip.trim().slice(0, 60);
      const teacherRole = (body.teacher.role || '').trim().slice(0, 60);
      const teacherMapel = (body.teacher.mapel || 'Guru Mata Pelajaran').trim().slice(0, 120);
      const roleLower = teacherRole.toLowerCase();
      const mapelLower = teacherMapel.toLowerCase();
      const isNonTeacher =
        roleLower === 'tendik' ||
        roleLower === 'ob' ||
        roleLower.includes('tendik') ||
        roleLower.includes('tenaga kependidikan') ||
        roleLower.includes('tata usaha') ||
        roleLower.includes('bendahara') ||
        roleLower.includes('office boy') ||
        roleLower.includes('kebersihan') ||
        roleLower.includes('security') ||
        roleLower.includes('satpam') ||
        roleLower.includes('staf') ||
        roleLower.includes('staff') ||
        roleLower.includes('operator') ||
        roleLower.includes('pustakawan') ||
        (!(roleLower === 'admin' || roleLower === 'administrator' || roleLower === 'kepsek' || roleLower === 'kepala sekolah' || roleLower === 'headmaster') &&
          (mapelLower.includes('tendik') ||
            mapelLower.includes('tata usaha') ||
            mapelLower.includes('bendahara') ||
            /\bob\b/i.test(mapelLower) ||
            mapelLower.includes('kebersihan') ||
            mapelLower.includes('office boy') ||
            mapelLower.includes('security') ||
            mapelLower.includes('satpam')));
      const academicYear = (body.academicYear || '2026/2027').trim().slice(0, 30);
      const semester = (body.semester || 'Semester 1').trim().slice(0, 30);
      const extraNotes = (body.extraNotes || '').trim().slice(0, 2000);
      const m = body.metrics;

      const bd = m.perangkat?.breakdown || {};
      const perangkatDetail = `MODUL/RPP: ${bd.MODUL ?? 0}/6, CP: ${bd.CP ?? 0}/6, ATP: ${bd.ATP ?? 0}/6, KKTP: ${bd.KKTP ?? 0}/6, PROTA: ${bd.PROTA ?? 0}/6, PROSEM: ${bd.PROSEM ?? 0}/6`;

      const isBKTeacher =
        mapelLower.includes('bimbingan') ||
        mapelLower.includes('konseling') ||
        mapelLower.includes('konselor') ||
        /\bbk\b/i.test(mapelLower) ||
        roleLower.includes('bimbingan') ||
        roleLower.includes('konseling') ||
        /\bbk\b/i.test(roleLower);

      const nm = m.nilaiMurid;
      const formatGrade = (v: number | null | undefined) =>
        v !== null && v !== undefined && Number.isFinite(v) && v > 0 ? String(v) : '-';
      const isSingleSemesterMode = nm?.periodMode === 'semester';
      const nilaiMuridText = isBKTeacher
        ? '   - Nilai Murni Mata Pelajaran (BK / Bimbingan Konseling): Ditiadakan / Tidak termasuk acuan penilaian PKG (Guru BK tidak menggunakan nilai rata-rata mapel siswa).'
        : nm && (nm.filledCount ?? 0) > 0
          ? [
              `   - Periode Acuan Nilai Murni Ujian Mapel: ${nm.periodLabel || 'Periode Aktif'}`,
              `   - Mata Pelajaran yang Diampu/Dinilai: ${(nm.mapelList || []).join(', ') || teacherMapel}`,
              `   - Rata-rata Gabungan Nilai Murni Ujian Mapel (${nm.filledCount} slot terisi): ${nm.overallRataRata ?? 0}`,
              ...(isSingleSemesterMode
                ? nm.firstHalfLabel
                  ? [
                      `   - ${nm.firstHalfLabel}: K7=${formatGrade(nm.firstHalfGrades?.k7)}, K8=${formatGrade(nm.firstHalfGrades?.k8)}, K9=${formatGrade(nm.firstHalfGrades?.k9)} (Rata-rata: ${nm.firstHalfGrades?.rataRata || '-'})`,
                    ]
                  : [
                      `   - ${nm.secondHalfLabel || 'Semester 2'}: K7=${formatGrade(nm.secondHalfGrades?.k7)}, K8=${formatGrade(nm.secondHalfGrades?.k8)}, K9=${formatGrade(nm.secondHalfGrades?.k9)} (Rata-rata: ${nm.secondHalfGrades?.rataRata || '-'})`,
                    ]
                : [
                    `   - ${nm.firstHalfLabel || 'Semester 1'}: K7=${formatGrade(nm.firstHalfGrades?.k7)}, K8=${formatGrade(nm.firstHalfGrades?.k8)}, K9=${formatGrade(nm.firstHalfGrades?.k9)} (Rata-rata: ${nm.firstHalfGrades?.rataRata || '-'})`,
                    `   - ${nm.secondHalfLabel || 'Semester 2'}: K7=${formatGrade(nm.secondHalfGrades?.k7)}, K8=${formatGrade(nm.secondHalfGrades?.k8)}, K9=${formatGrade(nm.secondHalfGrades?.k9)} (Rata-rata: ${nm.secondHalfGrades?.rataRata || '-'})`,
                  ]),
              ...(nm.catatanList && nm.catatanList.length > 0
                ? [`   - Catatan Nilai Mapel: ${nm.catatanList.join(' | ')}`]
                : []),
            ].join('\n')
          : `   - Data Nilai Murni Rata-rata Ujian Mapel (${nm?.periodLabel || 'Kelas 7-9 Semester 1 & 2'}): Belum diinput (Data terbatas)`;

      const ks = m.ketidakhadiranSummary;
      const ksPeriodTag = ks?.periodLabel || '1 Tahun Aktif';
      const ketidakhadiranText = ks
        ? [
            `   - Periode Rekap Ketidakhadiran: ${ksPeriodTag}`,
            `   - Total Ketidakhadiran (${ksPeriodTag}): ${ks.totalRecords ?? 0} kali (${ks.totalDays ?? 0} hari kerja; ${ks.nonTugasDays ?? 0} hari non-Dinas Luar)`,
            `   - Rincian Per Jenis: Sakit=${ks.byJenis?.sakit?.count ?? 0}x (${ks.byJenis?.sakit?.days ?? 0} hr), Izin=${ks.byJenis?.izin?.count ?? 0}x (${ks.byJenis?.izin?.days ?? 0} hr), Cuti=${ks.byJenis?.cuti?.count ?? 0}x (${ks.byJenis?.cuti?.days ?? 0} hr), Dinas Luar=${ks.byJenis?.dinasLuar?.count ?? 0}x (${ks.byJenis?.dinasLuar?.days ?? 0} hr), Lainnya=${ks.byJenis?.lainnya?.count ?? 0}x (${ks.byJenis?.lainnya?.days ?? 0} hr)`,
            `   - Kelengkapan Bukti & Pengganti: Ada Surat=${ks.adaSuratCount ?? 0}, Tanpa Surat=${ks.tanpaSuratCount ?? 0}, Menyiapkan Guru Pengganti (Inval)=${ks.withInvalCount ?? 0}`,
            ...(ks.details && ks.details.length > 0
              ? [
                  `   - Daftar Rincian Keterangan & Alasan Tidak Hadir:`,
                  ...ks.details.slice(0, 30).map(
                    (d) =>
                      `     * ${d.tanggal} (${d.hari} hr) [${d.jenis}] Alasan: "${d.keterangan}" | Bukti: ${d.adaSurat}${d.invalGuru ? ` | Inval: ${d.invalGuru}` : ''} | Status: ${d.status}${d.catatanAdmin ? ` | Catatan Pimpinan: ${d.catatanAdmin}` : ''}`
                  ),
                ]
              : [`   - Daftar Keterangan Tidak Hadir: Nihil ketidakhadiran tercatat pada periode ${ksPeriodTag}.`]),
          ].join('\n')
        : `   - Catatan Ketidakhadiran Tercatat: ${m.ketidakhadiranCount ?? 0} kali`;

      const pk = m.piketSummary;
      const piketText =
        pk && (pk.totalSessions ?? 0) > 0
          ? [
              `   - Rekap & Poin Piket Penyambutan (${pk.periodLabel || 'Periode Aktif'}):`,
              `     * Poin Kepatuhan Mingguan Piket (Masuk Hitungan Dimensi HRD 25%): ${pk.piketScore ?? 0}/100 (Minggu Tuntas/Tepat Waktu=${pk.completedWeeks ?? 0} [100 poin/mgg] | Minggu Terlambat Belum Terganti=${pk.uncompletedLateWeeks ?? 0} [70 poin/mgg] | Total Minggu Tercatat=${pk.uniqueWeeks ?? 0})`,
              `     * Rincian Kehadiran (Senin–Jumat; Tepat Waktu 05.00–06.50 WIB, Terlambat 06.51–07.10 WIB, Dikunci 07.11–04.59 & Sabtu–Minggu): Total=${pk.totalSessions ?? 0}× | Tepat Waktu=${pk.onTimeCount ?? 0} (05.00–06.50: ${pk.tepatWaktuCount ?? 0}, Lebih Awal <05.00: ${pk.lebihAwalCount ?? 0}) | Terlambat=${pk.lateCount ?? 0} | Rasio Tepat Waktu=${pk.onTimeRate ?? 0}%`,
              `     * Catatan Aturan: Sudah hadir tepat waktu 1×/minggu = tuntas & tombol dikunci hingga Senin depan. Jika terlambat, tombol tetap dibuka Senin–Jumat minggu yang sama sampai terganti tepat waktu. Reset setiap Senin (tidak ada utang lintas minggu).`,
              ...(pk.recentDetails && pk.recentDetails.length > 0
                ? [
                    `     * Sampel Kehadiran Piket Terbaru: ${pk.recentDetails
                      .slice(0, 10)
                      .map((d) => `${d.tanggal} (${d.hari} ${d.jam} WIB — ${d.statusLabel})`)
                      .join('; ')}`,
                  ]
                : []),
            ].join('\n')
          : `   - Rekap & Poin Piket Penyambutan (${pk?.periodLabel || 'Periode Aktif'}): Belum ada catatan kehadiran piket penyambutan pada periode ini (Data piket terbatas).`;

      const systemInstruction = isNonTeacher
        ? `Anda adalah mesin evaluasi kinerja pegawai non-guru / Tenaga Kependidikan (Tendik, Tata Usaha, Bendahara, OB/Kebersihan) untuk SMPIT Pondok Duta. Tugas Anda adalah menganalisis data kinerja satu orang staf/pegawai non-guru secara objektif, konstruktif, dan berbasis bukti menggunakan panel 5 pakar dengan bobot tetap berikut (tanpa menuntut perangkat pembelajaran guru ataupun mengajar di kelas):

1. PAKAR OPERASIONAL & PELAKSANAAN TUGAS (Bobot 35% - Slot Pakar Pedagogik & Desain Tugas):
   - Nilai kualitas aspek Supervisi Non-Guru yaitu "Melaksanakan Tugas dengan Baik" (1a) dan "Menyelesaikan Tugas Sesuai Target" (1b) sesuai tupoksi jabatan (${teacherMapel}) serta Catatan Supervisi. Jangan menghukum tidak adanya perangkat ajar atau nilai siswa karena staf non-guru tidak mengajar di kelas.
2. HRD PENDIDIKAN & MANAJEMEN KINERJA (Bobot 25%):
   - Nilai kedisiplinan/presensi, ketepatan waktu, penyelesaian target administrasi/operasional, kolaborasi tim, keterbukaan terhadap umpan balik, komitmen terhadap kegiatan yayasan, Catatan Absensi & Yayasan, **Poin Piket Penyambutan** (bila tersedia), SERTA rekap **Jumlah Ketidakhadiran 1 Tahun beserta keterangan dan alasan tidak hadir**.
   - Dalam menimbang ketidakhadiran 1 tahun, bedakan secara adil berdasarkan keterangan/alasannya:
     * **Dinas Luar** (penugasan/pelatihan resmi sekolah) TIDAK dinilai sebagai ketidakhadiran negatif.
     * **Sakit dengan surat keterangan resmi** atau keadaan darurat yang jelas dinilai proporsional dan empatik.
     * **Izin berulang untuk keperluan pribadi/lupa presensi** atau ketidakhadiran **tanpa surat bukti** memengaruhi skor kedisiplinan dan perlu diberi rekomendasi pembinaan yang konstruktif.
   - Aturan & Poin **Piket Penyambutan** (bila ada data): Senin–Jumat tepat waktu **05.00–06.50 WIB** (100 poin/minggu, tombol dikunci hingga Senin depan), terlambat **06.51–07.10 WIB** (70 poin/minggu bila tidak terganti hadir tepat waktu di minggu yang sama), tombol dikunci pukul **07.11–04.59 WIB** & Sabtu–Minggu. Reset setiap Senin tanpa utang lintas minggu. Bila data tersedia, masukkan **Poin Piket (` + '`piketScore`' + `)** sebagai sekitar 15–20% komponen skor dimensi HRD.
3. PSIKOLOG ORGANISASI & RELASI KERJA (Bobot 20%):
   - Nilai pengelolaan emosi, sikap pelayanan kepada siswa/orang tua/rekan kerja, empati, serta pola komunikasi berdasarkan observasi dan seluruh catatan penilaian sejawat & pimpinan.
4. PAKAR KARAKTER & NILAI ISLAMI / TARBIYAH (Bobot 10%):
   - Nilai penanaman adab dan akhlak islami dalam keseharian kerja, keteladanan sikap, amanah, serta integrasi nilai keislaman di lingkungan sekolah.
5. PRAKTISI EFISIENSI & LITERASI DIGITAL KERJA (Bobot 10%):
   - Nilai pemanfaatan portal/sistem digital sekolah (termasuk konsistensi share e-flyer sekolah bila relevan), kerapian pencatatan kerja, dan inisiatif perbaikan layanan operasional.

Aturan Penilaian & Anti-Halusinasi:
- Gunakan HANYA fakta yang ada pada data input pegawai. Komponen lama "jurnal mengajar digital" sudah tidak ada di sistem; jangan pernah menyebut atau menagihnya. Jika suatu aspek tidak memiliki data pendukung yang cukup, beri catatan "Data terbatas" dan jangan mengarang peristiwa atau nilai fiktif.
- WAJIB telaah seluruh catatan/komentar kualitatif (Catatan Supervisi, Catatan Penilaian Rekan & Pimpinan, Catatan Absensi & Yayasan, Alasan/Catatan Ketidakhadiran, dan Catatan Observasi Kepala Sekolah) dan jadikan temuan konkretnya sebagai dasar analisis serta rekomendasi tindak lanjut.
- Hitung skor tiap pakar (skala 0–100), lalu hitung Skor Akhir Tertimbang dengan rumus:
  Skor Akhir = (Skor_Pakar1 * 0.35) + (Skor_HRD * 0.25) + (Skor_Psikolog * 0.20) + (Skor_Tarbiyah * 0.10) + (Skor_Pakar5 * 0.10).
- Gunakan predikat: "A" (>=91), "B+" (86-90.9), "B" (81-85.9), atau "C" (<81).
- Gunakan bahasa Indonesia yang profesional, empatik, tegas pada fakta, dan siap dipakai untuk pembinaan kepala sekolah.`
        : `Anda adalah mesin evaluasi kinerja guru terpadu untuk SMPIT Pondok Duta (jenjang SMP Islam Terpadu). Tugas Anda adalah menganalisis data kinerja satu orang guru secara objektif, konstruktif, dan berbasis bukti menggunakan panel 5 pakar dengan bobot tetap berikut:

1. PAKAR PEDAGOGIK & DESAIN PEMBELAJARAN (Bobot 35%):
   - Nilai kualitas modul ajar/RPP/program layanan (36 slot perangkat ajar di portal), kesesuaian ATP/kurikulum, pembelajaran/layanan berdiferensiasi, asesmen formatif/sumatif, nilai & Catatan Supervisi KBM/Administrasi, SERTA dampaknya terhadap capaian **Nilai Murni Rata-rata Ujian Mapel (Kelas 7–9 Semester 1 & 2)** dan **Catatan Nilai Mapel**. Jika tidak mengajar di jenjang tertentu (tanda "-"), jangan menghukum nilai guru karena pembagian jam mengajar berbeda. Khusus Guru BK / Bimbingan Konseling, Nilai Mata Pelajaran ditiadakan dan BUKAN menjadi acuan penilaian sehingga ketiadaan nilai mapel siswa tidak boleh dianggap data kurang maupun menurunkan skor.
2. HRD PENDIDIKAN & MANAJEMEN KINERJA (Bobot 25%):
   - Nilai kedisiplinan/presensi (2a–2e), ketepatan waktu, **Poin Piket Penyambutan**, kelengkapan administrasi, kolaborasi rekan sejawat, keterbukaan terhadap umpan balik, komitmen terhadap kegiatan yayasan (3a–3c) beserta Catatan Absensi & Yayasan, SERTA rekap **Jumlah Ketidakhadiran 1 Tahun beserta keterangan, alasan, surat bukti, inval, dan catatan pimpinan**.
   - Aturan & Hitungan Poin **Piket Penyambutan** (WAJIB MASUK PERHITUNGAN SKOR HRD BILA DATA TERSEDIA):
     * Jadwal resmi Senin–Jumat: **Tepat waktu 05.00–06.50 WIB**, **Terlambat 06.51–07.10 WIB**, **Tombol dikunci 07.11–04.59 WIB** serta hari **Sabtu–Minggu**.
     * **1× hadir tepat waktu dalam seminggu (Senin–Jumat)** sudah tuntas = **100 poin/minggu** dan tombol Hadir langsung dikunci hingga Senin depan.
     * Jika hadir **terlambat (06.51–07.10 WIB)**, tombol Hadir masih dibuka di hari kerja berikutnya pada minggu yang sama sampai tergantikan oleh hadir tepat waktu (bila terganti di minggu yang sama = **100 poin**; bila sampai Jumat tidak terganti = **70 poin/minggu**).
     * Perhitungan **direset setiap Senin** — tidak ada utang hari pengganti dari minggu-minggu sebelumnya.
     * **Poin Piket** (rata-rata poin mingguan 0–100) WAJIB dimasukkan ke dalam perhitungan skor dimensi HRD & Kedisiplinan Kerja dengan porsi sekitar 15–20% (bersama Absensi 2a–2e, Kegiatan Yayasan 3a–3c, dan Ketidakhadiran 1 Tahun). Bila belum ada data piket pada periode ini, beri catatan "Data piket terbatas" tanpa menurunkan nilai secara tidak adil.
   - Dalam menimbang ketidakhadiran 1 tahun, bedakan secara adil berdasarkan keterangan/alasannya:
     * **Dinas Luar** (penugasan/pelatihan resmi sekolah) TIDAK dinilai sebagai ketidakhadiran negatif.
     * **Sakit dengan surat keterangan resmi** atau keadaan darurat yang jelas dinilai proporsional dan empatik (tetap perhatikan dampaknya terhadap efektivitas kelas bila frekuensinya sangat tinggi).
     * **Izin berulang untuk keperluan pribadi/lupa presensi**, ketidakhadiran **tanpa surat bukti**, atau ketidakhadiran panjang tanpa catatan pengaturan **guru pengganti (inval)** memengaruhi skor kedisiplinan dan perlu diberi rekomendasi pembinaan yang konstruktif.
3. PSIKOLOG PENDIDIKAN & PERKEMBANGAN REMAJA (Bobot 20%):
   - Nilai pengelolaan emosi dan dinamika remaja SMP, empati, manajemen kelas, keamanan psikologis siswa, serta pola relasi/komunikasi berdasarkan Catatan Supervisi dan seluruh Catatan Penilaian Rekan & Pimpinan.
4. PAKAR PENDIDIKAN KARAKTER & NILAI ISLAMI / TARBIYAH (Bobot 10%):
   - Nilai penanaman adab dan akhlak dalam KBM maupun keseharian, integrasi nilai keislaman yang kontekstual, serta keteladanan sikap guru di lingkungan sekolah berdasarkan skor Adab & Catatan Rekan/Supervisi/Yayasan.
5. PRAKTISI INOVASI & TEKNOLOGI PENDIDIKAN / EDTECH (Bobot 10%):
   - Nilai pemanfaatan media ajar digital, kelengkapan portal perangkat ajar, broadcast e-flyer sekolah, dan kreativitas penyajian materi yang efektif bagi siswa berdasarkan data portal & catatan observasi.

Aturan Penilaian & Anti-Halusinasi:
- Gunakan HANYA fakta yang ada pada data input guru. Komponen lama "jurnal mengajar digital" sudah DIHAPUS dari portal (digantikan oleh Nilai Murni Rata-rata Ujian Mapel Semester 1 & 2); DILARANG menyebut atau menagih "jurnal mengajar digital". Jika suatu aspek tidak memiliki data pendukung yang cukup (misalnya nilai 0, belum diisi, atau tidak ada observasi), beri catatan "Data terbatas" dan jangan mengarang peristiwa atau nilai fiktif.
- WAJIB telaah seluruh komentar/saran/catatan dari semua komponen (Catatan Nilai Mapel, Catatan Penilaian Rekan & Pimpinan, Catatan Supervisi, Catatan Absensi & Yayasan, Alasan/Catatan Ketidakhadiran, serta Catatan Observasi Kepala Sekolah) agar kekuatan, area perbaikan, dan rekomendasi tindak lanjut akurat dan tepat sasaran.
- Hitung skor tiap pakar (skala 0–100), lalu hitung Skor Akhir Tertimbang dengan rumus:
  Skor Akhir = (Skor_Pedagogik * 0.35) + (Skor_HRD * 0.25) + (Skor_Psikolog * 0.20) + (Skor_Tarbiyah * 0.10) + (Skor_EdTech * 0.10).
- Gunakan predikat: "A" (>=91), "B+" (86-90.9), "B" (81-85.9), atau "C" (<81).
- Gunakan bahasa Indonesia yang profesional, empatik, tegas pada fakta, dan siap dipakai untuk pembinaan kepala sekolah.`;

      const supervisiSectionText = isNonTeacher
        ? `1. Supervisi Kinerja & Penyelesaian Tugas (Akun Non-Guru / Tendik / Staf):
   - Melaksanakan Tugas dengan Baik (1a): ${m.supervisi?.kbm ?? 0}
   - Menyelesaikan Tugas Sesuai Target (1b): ${m.supervisi?.administrasi ?? 0}
   - Rata-rata Supervisi Tugas: ${m.supervisi?.rataRata ?? 0}
   - Catatan Supervisi: ${m.supervisi?.catatan || 'Tidak ada catatan'}
   - Catatan Sistem: Akun non-guru tidak menggunakan Perangkat Pembelajaran maupun Nilai Mapel.`
        : `1. Supervisi Pembelajaran, Perangkat & Capaian Akademik Murid:
   - Nilai Supervisi KBM Kelas (1a): ${m.supervisi?.kbm ?? 0}
   - Nilai Kelengkapan Administrasi Supervisi (1b): ${m.supervisi?.administrasi ?? 0}
   - Rata-rata Supervisi: ${m.supervisi?.rataRata ?? 0}
   - Catatan Supervisi: ${m.supervisi?.catatan || 'Tidak ada catatan'}
   - Progres Unggah Perangkat di Portal: ${m.perangkat?.percentage ?? 0}% (${m.perangkat?.filledSlots ?? 0}/${m.perangkat?.totalSlots ?? 36} slot; Rincian: ${perangkatDetail})
${nilaiMuridText}`;

      const prompt = `Analisis data kinerja satu orang ${isNonTeacher ? 'pegawai non-guru (Tendik/Staf)' : 'guru'} SMPIT Pondok Duta berikut berdasarkan fakta input portal secara objektif:

IDENTITAS ${isNonTeacher ? 'PEGAWAI' : 'GURU'}:
- nama_guru: ${teacherName}
- NIP: ${teacherNip}
- Tugas/Mapel: ${teacherMapel}${teacherRole ? ` (${teacherRole})` : ''}
- periode: TA ${academicYear} (${semester})

DATA INPUT FAKTUAL DARI PORTAL:
${supervisiSectionText}

2. Kedisiplinan, Presensi, Ketidakhadiran 1 Tahun, Piket Penyambutan & Media Digital:
   - Kehadiran Jam Dinas (2a): ${m.absensi?.kehadiran ?? 0}
   - Ketepatan Waktu / Keterlambatan (2b): ${m.absensi?.keterlambatan ?? 0}
   - Kedisiplinan Kepulangan (2c): ${m.absensi?.kepulangan ?? 0}
   - Keikutsertaan Doa Bersama Pagi (2d): ${m.absensi?.doa_bersama ?? 0}
   - Broadcast / Share E-Flyer Media Sosial Sekolah (2e): ${m.absensi?.share_eflayer ?? 0}
   - Rata-rata Absensi: ${m.absensi?.rataRata ?? 0}
${ketidakhadiranText}
${piketText}
   - Catatan Absensi: ${m.absensi?.catatan || 'Tidak ada catatan'}

3. Komitmen & Partisipasi Kegiatan Yayasan Pondok Duta:
   - Kehadiran Milad Yayasan (3a): ${m.yayasan?.milad ?? 0}
   - Keaktifan Ta'lim / Kajian Rutin (3b): ${m.yayasan?.talim ?? 0}
   - Sosialisasi & Agenda Yayasan (3c): ${m.yayasan?.sosialisasi ?? 0}
   - Rata-rata Kegiatan Yayasan: ${m.yayasan?.rataRata ?? 0}
   - Catatan Yayasan: ${m.yayasan?.catatan || 'Tidak ada catatan'}

4. Adab, Etika, Relasi & Keteladanan (dari ${m.peerReviewCount ?? 0} penilai sejawat/pimpinan):
   - Komunikasi Pimpinan: ${m.adab?.komunikasi_pimpinan ?? 0}
   - Komunikasi Siswa: ${m.adab?.komunikasi_siswa ?? 0}
   - Komunikasi Orang Tua: ${m.adab?.komunikasi_ortu ?? 0}
   - Komunikasi Teman Sejawat: ${m.adab?.komunikasi_sejawat ?? 0}
   - Kepatuhan Seragam: ${m.adab?.seragam ?? 0}
   - Adab Berpakaian Islami: ${m.adab?.adab_pakaian ?? 0}
   - Ketaatan Menjalankan Tugas: ${m.adab?.ketaatan_tugas ?? 0}
   - Dandanan & Kerapian: ${m.adab?.dandanan ?? 0}
   - Rata-rata Adab: ${m.adab?.rataRata ?? 0}
   - Catatan Penilai Rekan/Pimpinan: ${Array.from(new Set((m.peerNotes || []).map((n) => String(n || '').trim()).filter(Boolean))).slice(0, 30).join(' | ') || 'Tidak ada catatan'}

5. Rekapitulasi Rapor Diktendik Portal:
   - Nilai Akhir Rapor Tercatat: ${m.rapor?.rata_rata ?? 0} (Kategori ${m.rapor?.kategori || '-'})
   - Catatan Rapor Diktendik: ${m.rapor?.catatanYayasan || 'Tidak ada catatan'}

6. Catatan Tambahan / Temuan Observasi Kepala Sekolah:
   ${extraNotes || 'Tidak ada catatan observasi tambahan.'}

Keluarkan output JSON valid sesuai skema dengan urutan tepat 5 pakar pada "rincian_pakar":
1. Pakar Pedagogik & Desain Pembelajaran (bobot: 35)
2. HRD Pendidikan & Manajemen Kinerja (bobot: 25)
3. Psikolog Pendidikan & Perkembangan Remaja (bobot: 20)
4. Pakar Pendidikan Karakter & Nilai Islami (bobot: 10)
5. Praktisi Inovasi & Teknologi Pendidikan (bobot: 10)`;

      const response = await runWithModelFallback((model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                nama_guru: { type: Type.STRING },
                periode: { type: Type.STRING },
                skor_akhir: { type: Type.NUMBER },
                predikat: { type: Type.STRING },
                rincian_pakar: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      pakar: { type: Type.STRING },
                      bobot: { type: Type.NUMBER },
                      skor: { type: Type.NUMBER },
                      analisis: { type: Type.STRING },
                    },
                    required: ['pakar', 'bobot', 'skor', 'analisis'],
                  },
                },
                kekuatan_utama: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                area_perbaikan: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                rekomendasi_tindak_lanjut: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'nama_guru',
                'periode',
                'skor_akhir',
                'predikat',
                'rincian_pakar',
                'kekuatan_utama',
                'area_perbaikan',
                'rekomendasi_tindak_lanjut',
              ],
            },
          },
        })
      );

      const rawText = (response.text || '{}').trim();
      const parsed = JSON.parse(rawText);
      const rawExperts: Array<{ pakar?: string; bobot?: number; skor?: number; analisis?: string }> =
        Array.isArray(parsed.rincian_pakar) ? parsed.rincian_pakar : [];

      const canonicalSpecs = [
        {
          id: 'pedagogik',
          nama: 'Pakar Pedagogik & Desain Pembelajaran',
          bobot: 35,
          match: (name: string) => name.includes('pedagogik') || name.includes('desain'),
        },
        {
          id: 'hrd',
          nama: 'HRD Pendidikan & Manajemen Kinerja',
          bobot: 25,
          match: (name: string) => name.includes('hrd') || name.includes('manajemen'),
        },
        {
          id: 'psikolog',
          nama: 'Psikolog Pendidikan & Perkembangan Remaja',
          bobot: 20,
          match: (name: string) => name.includes('psikolog') || name.includes('remaja'),
        },
        {
          id: 'karakter',
          nama: 'Pakar Pendidikan Karakter & Nilai Islami',
          bobot: 10,
          match: (name: string) =>
            name.includes('karakter') || name.includes('islami') || name.includes('tarbiyah'),
        },
        {
          id: 'edtech',
          nama: 'Praktisi Inovasi & Teknologi Pendidikan',
          bobot: 10,
          match: (name: string) =>
            name.includes('inovasi') || name.includes('teknologi') || name.includes('edtech'),
        },
      ] as const;

      const mappedExperts = canonicalSpecs.map((spec, idx) => {
        const found =
          rawExperts.find((e) => spec.match(String(e?.pakar || '').toLowerCase())) ||
          rawExperts[idx];
        const skor = clampScore(found?.skor, 0);
        return {
          id: spec.id,
          nama: spec.nama,
          bobot: spec.bobot,
          skor,
          kontribusi: Math.round(skor * (spec.bobot / 100) * 10) / 10,
          analisis: String(found?.analisis || 'Data terbatas.'),
          poinKunci: '',
        };
      });

      const skorAkhirTertimbang =
        Math.round(
          mappedExperts.reduce((sum, item) => sum + item.skor * (item.bobot / 100), 0) * 10
        ) / 10;

      const { predikat, predikatLabel } = determinePredikat(skorAkhirTertimbang);

      const topExpert = [...mappedExperts].sort((a, b) => b.skor - a.skor)[0];
      const limitedCount = mappedExperts.filter((e) =>
        e.analisis.toLowerCase().includes('data terbatas')
      ).length;
      const ringkasanEksekutif = `Berdasarkan data faktual ${academicYear} (${semester}), ${teacherName} memperoleh skor akhir tertimbang ${skorAkhirTertimbang} dengan predikat ${predikatLabel}. Capaian tertinggi berada pada aspek ${topExpert.nama} (${topExpert.skor}/100)${
        limitedCount > 0
          ? `, dengan catatan "Data terbatas" pada ${limitedCount} dimensi yang memerlukan kelengkapan bukti pendukung.`
          : '.'
      }`;

      const kekuatanUtama = Array.isArray(parsed.kekuatan_utama)
        ? parsed.kekuatan_utama.map(String)
        : [];
      const areaPerbaikan = Array.isArray(parsed.area_perbaikan)
        ? parsed.area_perbaikan.map(String)
        : [];
      const rekomendasiTindakLanjut = Array.isArray(parsed.rekomendasi_tindak_lanjut)
        ? parsed.rekomendasi_tindak_lanjut.map(String)
        : [];

      const result = {
        nip: teacherNip,
        nama: teacherName,
        mapel: teacherMapel,
        tahun_ajaran: academicYear,
        semester,
        extraNotes,
        skorAkhirTertimbang,
        predikat,
        predikatLabel,
        ringkasanEksekutif,
        pakar: mappedExperts,
        kekuatanUtama,
        areaPerbaikan,
        rekomendasiTindakLanjut,
        // Canonical JSON fields per specification
        nama_guru: teacherName,
        periode: `TA ${academicYear}`,
        skor_akhir: skorAkhirTertimbang,
        rincian_pakar: mappedExperts.map((e) => ({
          pakar: e.nama,
          bobot: e.bobot,
          skor: e.skor,
          analisis: e.analisis,
        })),
        kekuatan_utama: kekuatanUtama,
        area_perbaikan: areaPerbaikan,
        rekomendasi_tindak_lanjut: rekomendasiTindakLanjut,
        analyzedAt: new Date().toISOString(),
      };

      res.json({ success: true, analysis: result });
    } catch (err: any) {
      console.error('Error in /api/pkg/analyze:', err);
      const formatted = formatGeminiError(err, 'Gagal memproses analisis AI PKG.');
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  const isLeadershipRequester = (requester?: { role?: string; nip?: string; nama?: string } | null): boolean => {
    if (!requester || typeof requester !== 'object') return false;
    const roleLower = String(requester.role || '').trim().toLowerCase();
    const nipLower = String(requester.nip || '').replace(/^['"`\s]+/, '').trim().toLowerCase();
    const namaLower = String(requester.nama || '').trim().toLowerCase();

    if (
      roleLower === 'admin' ||
      roleLower === 'administrator' ||
      roleLower.includes('admin')
    ) {
      return true;
    }

    if (
      roleLower === 'kepsek' ||
      roleLower === 'kepala sekolah' ||
      roleLower === 'kepala_sekolah' ||
      roleLower === 'headmaster' ||
      roleLower.includes('kepala') ||
      roleLower.includes('kepsek')
    ) {
      return true;
    }

    if (
      roleLower === 'wakasek' ||
      roleLower.includes('wakasek') ||
      roleLower.includes('wakil') ||
      roleLower.includes('kurikulum')
    ) {
      return true;
    }

    if (roleLower !== 'guru' && roleLower !== '') {
      if (nipLower === '03.13.01.13' || namaLower.includes('abu haripin')) return true;
      if (nipLower === '03.18.10.49' || nipLower === '02.20.09.112' || namaLower.includes('nilam')) return true;
    }

    return false;
  };

  app.post('/api/pkg/recommend', async (req: Request, res: Response) => {
    try {
      interface LiveEducatorRecommendPayload {
        nip?: string;
        nama: string;
        mapel?: string;
        role?: string;
        isBK?: boolean;
        perangkat?: {
          percentage: number;
          filledSlots: number;
          totalSlots: number;
          breakdown?: Record<string, number>;
        };
        supervisi?: { kbm: number; administrasi: number; rataRata: number; catatan?: string };
        absensi?: {
          kehadiran: number;
          keterlambatan: number;
          kepulangan: number;
          doa_bersama: number;
          share_eflayer: number;
          rataRata: number;
          catatan?: string;
        };
        yayasan?: { milad: number; talim: number; sosialisasi: number; rataRata: number; catatan?: string };
        adab?: { rataRata: number; peerReviewCount: number; peerNotes?: string[] };
        nilaiMurid?: {
          isBK?: boolean;
          overallRataRata?: number;
          filledCount?: number;
          firstHalfGrades?: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
          secondHalfGrades?: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
          mapelList?: string[];
          catatanList?: string[];
        };
        ketidakhadiran?: {
          periodLabel?: string;
          totalRecords?: number;
          totalDays?: number;
          nonTugasDays?: number;
          adaSuratCount?: number;
          tanpaSuratCount?: number;
          withInvalCount?: number;
          byJenis?: {
            sakit?: { count: number; days: number };
            izin?: { count: number; days: number };
            cuti?: { count: number; days: number };
            dinasLuar?: { count: number; days: number };
            lainnya?: { count: number; days: number };
          };
          details?: Array<{
            tanggal: string;
            hari: number;
            jenis: string;
            keterangan: string;
            status: string;
            adaSurat: string;
            invalGuru?: string;
            catatanAdmin?: string;
          }>;
        };
        piket?: {
          periodLabel?: string;
          totalSessions?: number;
          uniqueWeeks?: number;
          completedWeeks?: number;
          uncompletedLateWeeks?: number;
          onTimeCount?: number;
          lebihAwalCount?: number;
          tepatWaktuCount?: number;
          lateCount?: number;
          onTimeRate?: number;
          piketScore?: number;
          recentDetails?: Array<{
            tanggal: string;
            hari: string;
            jam: string;
            statusLabel: string;
            isOnTime: boolean;
          }>;
        };
        rapor?: { rata_rata: number; kategori: string; catatan?: string };
        extraNotes?: string;
      }

      const body = req.body as {
        requester?: { nip?: string; nama?: string; role?: string } | null;
        schoolName?: string;
        academicYear?: string;
        semester?: string;
        totalActiveTeachers?: number;
        focusNotes?: string;
        dimensionAverages?: Array<{
          id: string;
          nama: string;
          bobot: number;
          avgScore: number;
          belowTargetCount: number;
          belowTargetTeachers: string[];
        }>;
        teacherSummaries?: Array<{
          nip?: string;
          nama: string;
          mapel?: string;
          skorAkhirTertimbang: number;
          predikat: string;
          pakarScores?: Record<string, number>;
          areaPerbaikan?: string[];
          rekomendasiTindakLanjut?: string[];
        }>;
        liveEducators?: LiveEducatorRecommendPayload[];
      };

      if (!isLeadershipRequester(body?.requester)) {
        res.status(403).json({
          success: false,
          error: 'Akses ditolak. Menu Rekomendasi hanya dapat dilihat dan dikelola oleh Administrator, Kepala Sekolah, atau Wakasek.',
        });
        return;
      }

      const teacherSummaries = Array.isArray(body?.teacherSummaries) ? body.teacherSummaries : [];
      const liveEducators = Array.isArray(body?.liveEducators) ? body.liveEducators : [];
      if (teacherSummaries.length === 0 && liveEducators.length === 0) {
        res.status(400).json({
          success: false,
          error: 'Belum ada data pendidik aktif maupun hasil Analisis 5 Pakar pada periode ini.',
        });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(500).json({
          success: false,
          error: 'GEMINI_API_KEY belum tersedia. Silakan atur kunci API di panel Settings > Secrets.',
        });
        return;
      }

      const schoolName = (body.schoolName || 'SMPIT Pondok Duta').trim().slice(0, 120);
      const academicYear = (body.academicYear || '2026/2027').trim().slice(0, 30);
      const semester = (body.semester || 'Semua Semester').trim().slice(0, 40);
      const focusNotes = (body.focusNotes || '').trim().slice(0, 1500);
      const dimensionAverages = Array.isArray(body.dimensionAverages) ? body.dimensionAverages : [];

      const dimBlock =
        teacherSummaries.length > 0
          ? dimensionAverages
              .map(
                (d) =>
                  `- ${d.nama} (Bobot ${d.bobot}%): Rata-rata (dari ${teacherSummaries.length} guru teranalisis AI) = ${d.avgScore}/100 | Guru <83: ${d.belowTargetCount} guru (${
                    d.belowTargetTeachers.length > 0 ? d.belowTargetTeachers.join(', ') : 'Tidak ada'
                  })`
              )
              .join('\n')
          : 'Belum ada skor ringkas Analisis AI PKG tersimpan; evaluasi langsung merujuk pada Data Portal Terkini (Live) seluruh pendidik.';

      const fmtGrade = (v: number | null | undefined) =>
        v !== null && v !== undefined && Number.isFinite(v) && v > 0 ? String(v) : '-';

      const liveEducatorsBlock =
        liveEducators.length > 0
          ? liveEducators
              .slice(0, 60)
              .map((ed, idx) => {
                const pr = ed.perangkat;
                const sup = ed.supervisi;
                const abs = ed.absensi;
                const yay = ed.yayasan;
                const adab = ed.adab;
                const nm = ed.nilaiMurid;
                const kh = ed.ketidakhadiran;
                const rp = ed.rapor;

                const nilaiLine =
                  ed.isBK || nm?.isBK
                    ? 'Nilai Murni Mapel: Ditiadakan untuk Guru BK (bukan acuan)'
                    : nm && (nm.filledCount ?? 0) > 0
                      ? `Nilai Murni Mapel (${nm.filledCount} slot): Rata=${nm.overallRataRata ?? 0} | Sem1[K7:${fmtGrade(nm.firstHalfGrades?.k7)}, K8:${fmtGrade(nm.firstHalfGrades?.k8)}, K9:${fmtGrade(nm.firstHalfGrades?.k9)}] | Sem2[K7:${fmtGrade(nm.secondHalfGrades?.k7)}, K8:${fmtGrade(nm.secondHalfGrades?.k8)}, K9:${fmtGrade(nm.secondHalfGrades?.k9)}]${
                          nm.catatanList && nm.catatanList.length > 0
                            ? ` | Catatan Nilai Mapel: ${nm.catatanList.join(' ; ')}`
                            : ''
                        }`
                      : 'Nilai Murni Mapel: Belum diinput';

                const peerNotesLine =
                  adab?.peerNotes && adab.peerNotes.length > 0
                    ? adab.peerNotes.slice(0, 25).join(' ; ')
                    : '-';

                const khDetailsLine =
                  kh?.details && kh.details.length > 0
                    ? kh.details
                        .slice(0, 10)
                        .map(
                          (d) =>
                            `${d.tanggal} (${d.hari}hr, ${d.jenis}, Bukti:${d.adaSurat}${d.invalGuru ? `, Inval:${d.invalGuru}` : ''}) "${d.keterangan}"${d.catatanAdmin ? ` [Cat.Pimpinan: ${d.catatanAdmin}]` : ''}`
                        )
                        .join(' ; ')
                    : 'Nihil ketidakhadiran tercatat';

                const pk = ed.piket;
                const piketLine =
                  pk && (pk.totalSessions ?? 0) > 0
                    ? `Piket Penyambutan (Masuk Poin HRD): Poin=${pk.piketScore ?? 0}/100 | Minggu Tuntas=${pk.completedWeeks ?? 0}/${pk.uniqueWeeks ?? 0} (terlambat blm terganti=${pk.uncompletedLateWeeks ?? 0}) | Tepat 05.00–06.50=${pk.onTimeCount ?? 0}, Terlambat 06.51–07.10=${pk.lateCount ?? 0}`
                    : 'Piket Penyambutan: Belum ada catatan pada periode ini';

                return [
                  `${idx + 1}. ${ed.nama} (${ed.mapel || 'Guru'}${ed.nip ? ` | NIP: ${ed.nip}` : ''})`,
                  `   - Perangkat Ajar: ${pr?.filledSlots ?? 0}/${pr?.totalSlots ?? 36} slot (${pr?.percentage ?? 0}%)`,
                  `   - Supervisi: KBM=${sup?.kbm ?? 0}, Adm=${sup?.administrasi ?? 0}, Rata=${sup?.rataRata ?? 0}${sup?.catatan ? ` | Catatan Supervisi: ${sup.catatan}` : ''}`,
                  `   - ${nilaiLine}`,
                  `   - Absensi & E-Flyer (2a-2e): Hadir=${abs?.kehadiran ?? 0}, Terlambat=${abs?.keterlambatan ?? 0}, Pulang=${abs?.kepulangan ?? 0}, Doa=${abs?.doa_bersama ?? 0}, E-Flyer=${abs?.share_eflayer ?? 0}, Rata=${abs?.rataRata ?? 0}${abs?.catatan ? ` | Catatan Absensi: ${abs.catatan}` : ''}`,
                  `   - Kegiatan Yayasan (3a-3c): Milad=${yay?.milad ?? 0}, Ta'lim=${yay?.talim ?? 0}, Sosial=${yay?.sosialisasi ?? 0}, Rata=${yay?.rataRata ?? 0}${yay?.catatan ? ` | Catatan Yayasan: ${yay.catatan}` : ''}`,
                  `   - Adab & Rekan (${adab?.peerReviewCount ?? 0} penilai): Rata=${adab?.rataRata ?? 0} | Catatan Penilaian Rekan & Pimpinan: ${peerNotesLine}`,
                  `   - Ketidakhadiran 1 Tahun: ${kh?.totalRecords ?? 0}x (${kh?.totalDays ?? 0} hr; non-tugas:${kh?.nonTugasDays ?? 0} hr | Sakit:${kh?.byJenis?.sakit?.count ?? 0}x, Izin:${kh?.byJenis?.izin?.count ?? 0}x, Cuti:${kh?.byJenis?.cuti?.count ?? 0}x, DinasLuar:${kh?.byJenis?.dinasLuar?.count ?? 0}x | Surat:${kh?.adaSuratCount ?? 0}, TanpaSurat:${kh?.tanpaSuratCount ?? 0}, Inval:${kh?.withInvalCount ?? 0}) | Rincian Ketidakhadiran: ${khDetailsLine}`,
                  `   - ${piketLine}`,
                  `   - Rapor Diktendik Portal: Skor=${rp?.rata_rata ?? 0} (${rp?.kategori || '-'})${rp?.catatan ? ` | Catatan Rapor: ${rp.catatan}` : ''}${ed.extraNotes ? ` | Catatan Observasi Pimpinan: ${ed.extraNotes}` : ''}`,
                ].join('\n');
              })
              .join('\n\n')
          : 'Data portal live tidak tersedia.';

      const qualitativeNotesList: string[] = [];
      liveEducators.forEach((ed) => {
        if (ed.nilaiMurid?.catatanList?.length) {
          qualitativeNotesList.push(`- [Catatan Nilai Mapel — ${ed.nama}]: ${ed.nilaiMurid.catatanList.join(' ; ')}`);
        }
        if (ed.supervisi?.catatan) {
          qualitativeNotesList.push(`- [Catatan Supervisi — ${ed.nama}]: ${ed.supervisi.catatan}`);
        }
        if (ed.adab?.peerNotes?.length) {
          qualitativeNotesList.push(`- [Catatan Penilaian Rekan/Pimpinan — ${ed.nama}]: ${ed.adab.peerNotes.join(' ; ')}`);
        }
        if (ed.absensi?.catatan) {
          qualitativeNotesList.push(`- [Catatan Absensi — ${ed.nama}]: ${ed.absensi.catatan}`);
        }
        if (ed.yayasan?.catatan) {
          qualitativeNotesList.push(`- [Catatan Yayasan — ${ed.nama}]: ${ed.yayasan.catatan}`);
        }
        if (ed.ketidakhadiran?.details?.length) {
          const khNotes = ed.ketidakhadiran.details
            .slice(0, 10)
            .map((d) => `${d.tanggal} [${d.jenis}]: "${d.keterangan}"${d.catatanAdmin ? ` (Cat.Pimpinan: ${d.catatanAdmin})` : ''}`);
          if (khNotes.length > 0) {
            qualitativeNotesList.push(`- [Keterangan Ketidakhadiran — ${ed.nama}]: ${khNotes.join(' ; ')}`);
          }
        }
        if (ed.extraNotes) {
          qualitativeNotesList.push(`- [Observasi Tambahan — ${ed.nama}]: ${ed.extraNotes}`);
        }
      });

      const teacherBlock =
        teacherSummaries.length > 0
          ? teacherSummaries
              .slice(0, 60)
              .map((t, idx) => {
                const ps = t.pakarScores || {};
                const areas = (t.areaPerbaikan || []).slice(0, 3).join('; ') || '-';
                const recs = (t.rekomendasiTindakLanjut || []).slice(0, 2).join('; ') || '-';
                return `${idx + 1}. ${t.nama} (${t.mapel || 'Guru'}) — Skor PKG Tersimpan: ${t.skorAkhirTertimbang} (${t.predikat}) | Pedagogik:${ps.pedagogik ?? 0}, HRD:${ps.hrd ?? 0}, Psikolog:${ps.psikolog ?? 0}, Karakter:${ps.karakter ?? 0}, EdTech:${ps.edtech ?? 0}\n   Area Perbaikan (cache lama): ${areas}\n   Rekomendasi Individu (cache lama): ${recs}`;
              })
              .join('\n')
          : 'Belum ada riwayat Analisis AI PKG tersimpan di sheet.';

      const systemInstruction = `Anda adalah Konsultan Strategis Pengembangan SDM & Penjaminan Mutu Sekolah untuk ${schoolName} (jenjang SMP Islam Terpadu).
Tugas Anda adalah merumuskan Rencana Program Tindak Lanjut Peningkatan Kapasitas Pendidik secara menyeluruh berdasarkan evaluasi Dewan 5 Pakar PKG (Pedagogik 35%, HRD 25%, Psikolog Remaja 20%, Karakter Islami 10%, Inovasi & EdTech 10%).

ATURAN FAKTUAL, PEMUTAKHIRAN DATA & ANTI-HALUSINASI (WAJIB DIPATUHI):
1. **DATA PORTAL TERKINI (LIVE) ADALAH SUMBER KEBENARAN UTAMA**:
   - Gunakan angka & status terbaru dari bagian "DATA PORTAL TERKINI (LIVE) SELURUH PENDIDIK" sebagai acuan faktual utama (Perangkat Ajar 36 slot, Supervisi KBM & Adm, Nilai Murni Rata-rata Ujian Mapel Sem 1 & 2, Absensi & E-Flyer 2a–2e, Kegiatan Yayasan 3a–3c, Adab & Penilaian Rekan/Pimpinan, Ketidakhadiran 1 tahun).
   - Jika terdapat catatan lama pada bagian "REFERENSI SEKUNDER (CACHE ANALISIS_AI_PKG)" yang bertentangan dengan DATA PORTAL TERKINI (contoh: cache lama menyebut "0/36 perangkat", "supervisi KBM bernilai 0", atau "belum supervisi", padahal pada DATA PORTAL TERKINI nilai perangkat atau supervisi sudah terisi/lengkap), **WAJIB ABAIKAN KLAIM LAMA TERSEBUT** dan gunakan 100% fakta dari DATA PORTAL TERKINI!
   - Jika belum semua dari ${body.totalActiveTeachers || liveEducators.length || teacherSummaries.length} guru tersimpan di sheet Analisis_AI_PKG, tetap cantumkan evaluasi berdasarkan seluruh pendidik aktif pada DATA PORTAL TERKINI (bukan hanya 3 guru dari cache).
2. **KOMPONEN TERBARU PORTAL (LARANGAN ISTILAH USANG)**:
   - Komponen "jurnal mengajar digital" SUDAH DIHAPUS dari website dan digantikan oleh **Nilai Murni Rata-rata Ujian Mapel (Semester 1 & 2)** untuk guru mata pelajaran. DILARANG KERAS menyebut "jurnal mengajar digital" atau "0 jurnal" dalam kesimpulan maupun rekomendasi!
   - Khusus Guru BK / Bimbingan Konseling, komponen Nilai Mata Pelajaran DITIADAKAN (bukan acuan), sehingga ketiadaan nilai mapel pada guru BK tidak boleh dianggap kekosongan/masalah.
3. **ATURAN & POIN PIKET PENYAMBUTAN (MASUK HITUNGAN DIMENSI HRD 25%)**:
   - Jadwal Senin–Jumat: **Tepat waktu 05.00–06.50 WIB** (100 poin/minggu, tombol dikunci hingga Senin depan), **Terlambat 06.51–07.10 WIB** (70 poin/minggu bila tidak terganti hadir tepat waktu di minggu yang sama), dan **Dikunci 07.11–04.59 WIB** serta Sabtu–Minggu.
   - Reset setiap **Senin** (tidak ada utang hari pengganti lintas minggu).
   - **Poin Piket** (skor rata-rata mingguan skala 0–100) merupakan bagian dari perhitungan dimensi **HRD & Kedisiplinan Kerja** dan wajib dijadikan bahan rekomendasi pembinaan apabila ada minggu terlambat yang belum terganti.
4. **WAJIB MENELAAH CATATAN & KETERANGAN LINTAS KOMPONEN**:
   - Analisislah seluruh temuan kualitatif pada bagian "KOMPILASI CATATAN, SARAN & KETERANGAN LINTAS KOMPONEN" — meliputi **Catatan Nilai Mapel**, **Catatan Penilaian Rekan & Pimpinan**, **Catatan Supervisi**, **Catatan Absensi & Yayasan**, serta **Keterangan/Alasan & Catatan Pimpinan Ketidakhadiran** — agar program lanjutan yang dirancang benar-benar menyentuh akar masalah yang mendesak, mendasar, dan tepat sasaran.
5. **RANCANGAN PROGRAM OPERASIONAL**:
   - Susun 5 sampai 7 program konkret yang langsung menjawab kesenjangan nyata, ketepatan waktu Piket Penyambutan, dan catatan kualitatif dari data guru (jenis kegiatan: Seminar, Workshop, Pelatihan / IHT, Coaching / Mentoring, Supervisi Kolaboratif, Program Karakter).
   - Gunakan HANYA nama guru dan fakta temuan yang tertera pada data input terkini. Jika program untuk seluruh guru, tulis "Seluruh Dewan Guru"; jika untuk guru tertentu, sebutkan nama guru yang benar-benar relevan berdasarkan DATA PORTAL TERKINI dan catatan lintas komponen.
   - Setiap program harus siap dieksekusi sekolah: judul jelas, jenis kegiatan, prioritas (Tinggi / Sedang / Pengayaan), dimensi pakar terkait, latar belakang berbasis data & catatan komponen, 3–4 materi konkret, saran narasumber realistis, jadwal/frekuensi pelaksanaan, dan indikator keberhasilan terukur.
   - Gunakan bahasa Indonesia yang profesional, visioner, dan siap dijadikan dokumen program kerja Kepala Sekolah / Wakasek Kurikulum.`;

      const prompt = `Susun Rekomendasi Program Peningkatan Kapasitas Pendidik untuk ${schoolName} (TA ${academicYear} — ${semester}) berdasarkan seluruh data faktual terkini berikut:

1. DATA PORTAL TERKINI (LIVE) SELURUH PENDIDIK (${liveEducators.length} dari ${body.totalActiveTeachers || liveEducators.length || teacherSummaries.length} pendidik aktif):
${liveEducatorsBlock}

2. KOMPILASI CATATAN, SARAN & KETERANGAN LINTAS KOMPONEN (Nilai Mapel, Penilaian Rekan & Pimpinan, Supervisi, Absensi/Yayasan, Ketidakhadiran):
${qualitativeNotesList.length > 0 ? qualitativeNotesList.join('\n') : 'Belum ada catatan teks tambahan yang diinput pada komponen.'}

3. PETA RATA-RATA 5 DIMENSI PAKAR (dari ${teacherSummaries.length} guru yang sudah memiliki cache Analisis AI PKG):
${dimBlock}

4. REFERENSI SEKUNDER — CACHE ANALISIS_AI_PKG TERSIMPAN (HANYA gunakan jika sejalan dengan DATA PORTAL TERKINI di bagian 1; abaikan bila bertentangan atau menyebut komponen usang):
${teacherBlock}

5. ARAHAN / FOKUS TAMBAHAN PIMPINAN:
${focusNotes || 'Tidak ada arahan khusus tambahan; prioritaskan area kesenjangan terbesar, catatan kendala dari setiap komponen, dan penguatan berkelanjutan.'}

Keluarkan output JSON valid sesuai skema.`;

      const response = await runWithModelFallback((model) =>
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                ringkasan_strategis: { type: Type.STRING },
                program_rekomendasi: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      judul: { type: Type.STRING },
                      jenis: { type: Type.STRING },
                      prioritas: { type: Type.STRING },
                      dimensi_terkait: { type: Type.STRING },
                      latar_belakang: { type: Type.STRING },
                      materi_utama: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      sasaran_guru: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                      narasumber_saran: { type: Type.STRING },
                      jadwal_saran: { type: Type.STRING },
                      indikator_keberhasilan: { type: Type.STRING },
                    },
                    required: [
                      'judul',
                      'jenis',
                      'prioritas',
                      'dimensi_terkait',
                      'latar_belakang',
                      'materi_utama',
                      'sasaran_guru',
                      'narasumber_saran',
                      'jadwal_saran',
                      'indikator_keberhasilan',
                    ],
                  },
                },
              },
              required: ['ringkasan_strategis', 'program_rekomendasi'],
            },
          },
        })
      );

      const rawText = (response.text || '{}').trim();
      const parsed = JSON.parse(rawText);

      const normalizeJenis = (val: unknown): 'Seminar' | 'Workshop' | 'Pelatihan / IHT' | 'Coaching / Mentoring' | 'Supervisi Kolaboratif' | 'Program Karakter' => {
        const s = String(val || '').toLowerCase();
        if (s.includes('seminar')) return 'Seminar';
        if (s.includes('workshop')) return 'Workshop';
        if (s.includes('pelatihan') || s.includes('iht') || s.includes('training')) return 'Pelatihan / IHT';
        if (s.includes('coach') || s.includes('mentor') || s.includes('pendampingan')) return 'Coaching / Mentoring';
        if (s.includes('supervisi')) return 'Supervisi Kolaboratif';
        if (s.includes('karakter') || s.includes('tarbiyah') || s.includes('kajian')) return 'Program Karakter';
        return 'Workshop';
      };

      const normalizePrioritas = (val: unknown): 'Tinggi' | 'Sedang' | 'Pengayaan' => {
        const s = String(val || '').toLowerCase();
        if (s.includes('tinggi') || s.includes('utama') || s.includes('urgent')) return 'Tinggi';
        if (s.includes('pengayaan') || s.includes('rendah') || s.includes('lanjut')) return 'Pengayaan';
        return 'Sedang';
      };

      const rawPrograms: any[] = Array.isArray(parsed.program_rekomendasi)
        ? parsed.program_rekomendasi
        : [];

      const programRekomendasi = rawPrograms.map((p, idx) => ({
        id: `REC-${Date.now()}-${idx + 1}`,
        judul: String(p.judul || `Program Pengembangan Guru ${idx + 1}`),
        jenis: normalizeJenis(p.jenis),
        prioritas: normalizePrioritas(p.prioritas),
        dimensiTerkait: String(p.dimensi_terkait || 'Lintas Dimensi'),
        latarBelakang: String(p.latar_belakang || '-'),
        materiUtama: Array.isArray(p.materi_utama) ? p.materi_utama.map(String).filter(Boolean) : [],
        sasaranGuru: Array.isArray(p.sasaran_guru) && p.sasaran_guru.length > 0
          ? p.sasaran_guru.map(String).filter(Boolean)
          : ['Seluruh Dewan Guru'],
        narasumberSaran: String(p.narasumber_saran || 'Tim Kurikulum / Narasumber Ahli'),
        jadwalSaran: String(p.jadwal_saran || 'Semester Berjalan'),
        indikatorKeberhasilan: String(p.indikator_keberhasilan || 'Peningkatan skor evaluasi PKG guru'),
        status: 'Direncanakan' as const,
        catatanTindakLanjut: '',
      }));

      const avgTotalScore =
        teacherSummaries.length > 0
          ? Math.round(
              (teacherSummaries.reduce((sum, t) => sum + Number(t.skorAkhirTertimbang || 0), 0) /
                teacherSummaries.length) *
                10
            ) / 10
          : 0;

      const evaluatedCount = liveEducators.length > 0 ? liveEducators.length : teacherSummaries.length;
      const plan = {
        tahun_ajaran: academicYear,
        semester,
        totalTeachersEvaluated: evaluatedCount,
        avgTotalScore,
        dimensionAverages: dimensionAverages.map((d) => ({
          id: d.id,
          nama: d.nama,
          bobot: d.bobot,
          avgScore: d.avgScore,
        })),
        ringkasanStrategis: String(
          parsed.ringkasan_strategis ||
            `Rekomendasi tindak lanjut disusun berdasarkan evaluasi data terkini terhadap ${evaluatedCount} pendidik pada TA ${academicYear}.`
        ),
        programRekomendasi,
        focusNotes,
        generatedAt: new Date().toISOString(),
      };

      res.json({ success: true, plan });
    } catch (err: any) {
      console.error('Error in /api/pkg/recommend:', err);
      const formatted = formatGeminiError(err, 'Gagal menyusun rekomendasi program PKG.');
      res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server Portal Administrasi Guru berjalan di http://0.0.0.0:${PORT}`);
  });
}

startServer();
