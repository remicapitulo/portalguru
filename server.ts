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
    jurnalCount?: number;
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

async function runWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || err || '');
      const status = err?.status || err?.code;
      const isTransient = status === 429 || status === 503 || msg.includes('429') || msg.includes('503') || msg.includes('RESOURCE_EXHAUSTED');
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 900 * Math.pow(2, attempt)));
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
      const teacherMapel = (body.teacher.mapel || 'Guru Mata Pelajaran').trim().slice(0, 120);
      const academicYear = (body.academicYear || '2026/2027').trim().slice(0, 30);
      const semester = (body.semester || 'Semester 1').trim().slice(0, 30);
      const extraNotes = (body.extraNotes || '').trim().slice(0, 2000);
      const m = body.metrics;

      const bd = m.perangkat?.breakdown || {};
      const perangkatDetail = `MODUL/RPP: ${bd.MODUL ?? 0}/6, CP: ${bd.CP ?? 0}/6, ATP: ${bd.ATP ?? 0}/6, KKTP: ${bd.KKTP ?? 0}/6, PROTA: ${bd.PROTA ?? 0}/6, PROSEM: ${bd.PROSEM ?? 0}/6`;

      const systemInstruction = `Anda adalah mesin evaluasi kinerja guru terpadu untuk SMPIT Pondok Duta (jenjang SMP Islam Terpadu). Tugas Anda adalah menganalisis data kinerja satu orang guru secara objektif, konstruktif, dan berbasis bukti menggunakan panel 5 pakar dengan bobot tetap berikut:

1. PAKAR PEDAGOGIK & DESAIN PEMBELAJARAN (Bobot 35%):
   - Nilai kualitas modul ajar/RPP, kesesuaian ATP/kurikulum, pembelajaran berdiferensiasi, asesmen formatif/sumatif, dan keaktifan/interaksi KBM berdasarkan data Supervisi dan catatan kelas.
2. HRD PENDIDIKAN & MANAJEMEN KINERJA (Bobot 25%):
   - Nilai kedisiplinan/presensi, ketepatan waktu, kelengkapan administrasi, kolaborasi rekan sejawat, keterbukaan terhadap umpan balik, dan komitmen terhadap kegiatan yayasan.
3. PSIKOLOG PENDIDIKAN & PERKEMBANGAN REMAJA (Bobot 20%):
   - Nilai pengelolaan emosi dan dinamika remaja SMP, empati, manajemen kelas, keamanan psikologis siswa, serta pola relasi/komunikasi berdasarkan observasi dan umpan balik.
4. PAKAR PENDIDIKAN KARAKTER & NILAI ISLAMI / TARBIYAH (Bobot 10%):
   - Nilai penanaman adab dan akhlak dalam KBM maupun keseharian, integrasi nilai keislaman yang kontekstual, serta keteladanan sikap guru di lingkungan sekolah.
5. PRAKTISI INOVASI & TEKNOLOGI PENDIDIKAN / EDTECH (Bobot 10%):
   - Nilai pemanfaatan media ajar digital, platform/LMS/portal pembelajaran, dan kreativitas penyajian materi yang efektif bagi siswa (bukan sekadar formalitas).

Aturan Penilaian & Anti-Halusinasi:
- Gunakan HANYA fakta yang ada pada data input guru. Jika suatu aspek tidak memiliki data pendukung yang cukup (misalnya nilai 0, belum diisi, atau tidak ada observasi), beri catatan "Data terbatas" dan jangan mengarang peristiwa atau nilai fiktif.
- Hitung skor tiap pakar (skala 0–100), lalu hitung Skor Akhir Tertimbang dengan rumus:
  Skor Akhir = (Skor_Pedagogik * 0.35) + (Skor_HRD * 0.25) + (Skor_Psikolog * 0.20) + (Skor_Tarbiyah * 0.10) + (Skor_EdTech * 0.10).
- Gunakan predikat: "A" (>=91), "B+" (86-90.9), "B" (81-85.9), atau "C" (<81).
- Gunakan bahasa Indonesia yang profesional, empatik, tegas pada fakta, dan siap dipakai untuk pembinaan kepala sekolah.`;

      const prompt = `Analisis data kinerja satu orang guru SMPIT Pondok Duta berikut berdasarkan fakta input portal secara objektif:

IDENTITAS GURU:
- nama_guru: ${teacherName}
- NIP: ${teacherNip}
- Tugas/Mapel: ${teacherMapel}
- periode: TA ${academicYear} (${semester})

DATA INPUT FAKTUAL GURU DARI PORTAL:
1. Supervisi Pembelajaran & Perangkat:
   - Nilai Supervisi KBM Kelas (1a): ${m.supervisi?.kbm ?? 0}
   - Nilai Kelengkapan Administrasi Supervisi (1b): ${m.supervisi?.administrasi ?? 0}
   - Rata-rata Supervisi: ${m.supervisi?.rataRata ?? 0}
   - Catatan Supervisi: ${m.supervisi?.catatan || 'Tidak ada catatan'}
   - Progres Unggah Perangkat di Portal: ${m.perangkat?.percentage ?? 0}% (${m.perangkat?.filledSlots ?? 0}/${m.perangkat?.totalSlots ?? 36} slot; Rincian: ${perangkatDetail})
   - Jumlah Entri Jurnal Mengajar Digital: ${m.jurnalCount ?? 0} entri

2. Kedisiplinan, Presensi & Media Digital:
   - Kehadiran Jam Dinas (2a): ${m.absensi?.kehadiran ?? 0}
   - Ketepatan Waktu / Keterlambatan (2b): ${m.absensi?.keterlambatan ?? 0}
   - Kedisiplinan Kepulangan (2c): ${m.absensi?.kepulangan ?? 0}
   - Keikutsertaan Doa Bersama Pagi (2d): ${m.absensi?.doa_bersama ?? 0}
   - Broadcast / Share E-Flyer Media Sosial Sekolah (2e): ${m.absensi?.share_eflayer ?? 0}
   - Rata-rata Absensi: ${m.absensi?.rataRata ?? 0}
   - Catatan Ketidakhadiran Tercatat: ${m.ketidakhadiranCount ?? 0} kali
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
   - Catatan Penilai Rekan/Pimpinan: ${(m.peerNotes || []).filter(Boolean).slice(0, 5).join(' | ') || 'Tidak ada catatan'}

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

      const response = await runWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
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
      const errMsg = String(err?.message || err || 'Gagal memproses analisis AI PKG.');
      if (errMsg.includes('PERMISSION_DENIED') || errMsg.includes('API_KEY_INVALID')) {
        res.status(403).json({
          success: false,
          error: 'Kunci API Gemini tidak valid atau belum memiliki izin. Periksa Settings > Secrets.',
        });
        return;
      }
      if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429')) {
        res.status(429).json({
          success: false,
          error: 'Batas kuota permintaan AI sedang penuh. Silakan coba lagi beberapa saat.',
        });
        return;
      }
      res.status(500).json({ success: false, error: errMsg });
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
