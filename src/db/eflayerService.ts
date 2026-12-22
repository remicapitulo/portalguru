import { User } from '../types';
import { dbService } from './storage';
import { cachedGasGet, invalidateServerGasCache } from './gasFetch';
import {
  ImageFingerprint,
  serializeFingerprint,
  deserializeFingerprint,
  areFingerprintsSameImage,
  computeImageFingerprint,
} from '../utils/imageFingerprint';

export interface EflyerReport {
  id: string;
  timestamp: string;
  tanggal_update: string; // ISO or M/D/YYYY
  nama: string;
  platform: string; // e.g., "Status WA", "Instagram", etc.
  bukti_1: string; // URL or Data URL
  bukti_2?: string;
  bukti_3?: string;
  bukti_4?: string;
  source: 'spreadsheet' | 'local';
  createdAtMs?: number;
  syncedToSheet?: boolean;
  sheetRow?: number;
  bukti1Fp?: string;
  bukti2Fp?: string;
  overrideKey?: string;
  isFutureDate?: boolean;
  isDuplicateImage?: boolean;
  isDuplicateRejected?: boolean;
  duplicateReason?: string;
}

export const DUPLICATE_REJECTION_EFFECTIVE_DATE = '2027-01-01';

export type EflyerExemptionCategory = 'guru_baru' | 'cuti';

export interface EflyerExemptionRule {
  id: string;
  teacherNip: string;
  teacherName: string;
  year: number;
  months: number[]; // 0-indexed (0 = Januari, 11 = Desember)
  category: EflyerExemptionCategory;
  notes?: string;
  updatedAt: number;
  updatedBy?: string;
}

export interface MonthSummary {
  monthIndex: number; // 0 = Jan, 11 = Des
  monthName: string; // "Januari", "Februari", etc.
  shareCount: number;
  poin: number;
  pendingFutureCount?: number;
  duplicateImageCount?: number;
  duplicateAcceptedCount?: number;
  duplicateRejectedCount?: number;
  isExempt?: boolean;
  exemptionCategory?: EflyerExemptionCategory;
  exemptionNotes?: string;
  countedInAvg?: boolean;
}

export const MONTH_NAMES = [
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
];

// Kriteria Poin Sesuai Permintaan Resmi:
// 0: 0 | 1: 56 | 2: 58 | ... | 19: 92 | 20+: 100
export function calculateEflyerPoin(shareCount: number): number {
  if (!shareCount || shareCount <= 0) return 0;
  if (shareCount >= 20) return 100;
  return 56 + (shareCount - 1) * 2;
}

// Ekstrak ID berkas dari berbagai format tautan Google Drive
export function extractDriveFileId(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  const matchFile = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (matchFile && matchFile[1]) return matchFile[1];
  const matchId = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (matchId && matchId[1]) return matchId[1];
  return null;
}

// Konversi tautan halaman web Google Drive (open?id=...) menjadi URL langsung gambar (CDN)
export function getDriveDirectImageUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('data:image')) return trimmed;

  const fileId = extractDriveFileId(trimmed);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}`;
  }
  return trimmed;
}

// Thumbnail resmi Google Drive
export function getDriveThumbnailUrl(rawUrl?: string, size = 800): string {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('data:image')) return trimmed;

  const fileId = extractDriveFileId(trimmed);
  if (fileId) {
    return `https://drive.google.com/thumbnail?id=${fileId}&sz=w${size}`;
  }
  return trimmed;
}

// Tautan embed preview (iframe) resmi Google Drive
export function getDrivePreviewEmbedUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  const fileId = extractDriveFileId(rawUrl);
  if (fileId) {
    return `https://drive.google.com/file/d/${fileId}/preview`;
  }
  return rawUrl;
}

export const EFLAYER_SPREADSHEET_ID = '1MhXpEaCXJJSkwoRTtMi1yofgBRvyOgqX7nSdREJn-bU';
export const DEFAULT_EFLAYER_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzwl296baWL4h3gCVlkWYzcEocV-wO3i-V0SZykFD5N29xBsyq2XZIjvGjv_NPzbQsW/exec';
const EFLAYER_SHEET_NAME = 'Form Responses 1';
const LOCAL_STORAGE_KEY = 'portal_guru_eflayer_local_submissions_v1';
const CACHE_STORAGE_KEY = 'portal_guru_eflayer_sheet_cache_v1';
const OVERRIDES_STORAGE_KEY = 'portal_guru_eflayer_overrides_v1';
const FP_CACHE_STORAGE_KEY = 'portal_guru_eflayer_fp_cache_v1';
const EXEMPTIONS_STORAGE_KEY = 'portal_guru_eflayer_exemptions_v1';

interface EflyerExemptionsStore {
  updatedAt: number;
  rules: EflyerExemptionRule[];
}

interface EflyerOverrideEntry {
  tanggal_update: string;
  platform: string;
  bukti_1: string;
  bukti_2?: string;
  bukti1Fp?: string;
  bukti2Fp?: string;
  updatedAt: number;
}

interface EflyerOverridesStore {
  edits: Record<string, EflyerOverrideEntry>;
  deletes: Record<string, number>;
}

export class EflyerService {
  private static instance: EflyerService;
  private lastSheetFetchAt = 0;
  private lastSheetReports: EflyerReport[] | null = null;
  private fetchedThisSession = false;
  private dataVersion = 0;
  private listeners = new Set<() => void>();
  private combinedCache: {
    sheetRef: EflyerReport[];
    version: number;
    result: EflyerReport[];
  } | null = null;
  private cachedLocalReports: EflyerReport[] | null = null;
  private cachedOverrides: EflyerOverridesStore | null = null;
  private cachedFpMap: Record<string, ImageFingerprint> | null = null;
  private inFlightSheetPromise: Promise<{ success: boolean; data: EflyerReport[]; message?: string }> | null = null;
  private parsedMetaCache = new WeakMap<EflyerReport, { year: number; month: number; nameLower: string; nameTokens: string[] }>();

  public hasFetchedThisSession(): boolean {
    return this.fetchedThisSession;
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((cb) => {
      try {
        cb();
      } catch {
        // Ignore listener errors
      }
    });
  }

  public invalidateCache(scriptUrl?: string, spreadsheetId?: string): void {
    this.lastSheetFetchAt = 0;
    this.fetchedThisSession = false;
    this.lastSheetReports = null;
    this.dataVersion += 1;
    this.combinedCache = null;
    const activeSheetId = spreadsheetId || dbService.getConfig().eflayer_spreadsheet_id || EFLAYER_SPREADSHEET_ID;
    invalidateServerGasCache(`https://docs.google.com/spreadsheets/d/${activeSheetId}/gviz/tq`);
    const activeScriptUrl = scriptUrl || dbService.getConfig().eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
    if (activeScriptUrl) {
      invalidateServerGasCache(activeScriptUrl);
    }
  }

  public async testConnection(scriptUrl?: string): Promise<{ success: boolean; message: string }> {
    const targetUrl = (scriptUrl || dbService.getConfig().eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL).trim();
    if (!targetUrl || !targetUrl.startsWith('https://')) {
      return { success: false, message: 'URL Web App Google Apps Script Eflayer belum valid (harus diawali https://).' };
    }
    try {
      const sep = targetUrl.includes('?') ? '&' : '?';
      const res = await cachedGasGet(`${targetUrl}${sep}action=getEflyer&_t=${Date.now()}`, { force: true });
      const text = await res.text();
      if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
        return {
          success: false,
          message: 'Akses ditolak Google. Pastikan saat Deploy Web App opsi "Who has access" disetel ke "Anyone (Siapa saja)".'
        };
      }
      const json = JSON.parse(text);
      if (json && json.success) {
        const count = Array.isArray(json.data) ? json.data.length : 0;
        return {
          success: true,
          message: count > 0
            ? `Koneksi API GAS Update Eflayer berhasil! (${count} data laporan ditemukan di spreadsheet)`
            : (json.message || 'Koneksi API GAS Update Eflayer aktif dan siap digunakan!')
        };
      }
      return { success: false, message: json?.message || json?.error || 'Respon Web App GAS tidak sesuai.' };
    } catch (err: any) {
      return { success: false, message: 'Gagal menguji koneksi: ' + (err?.message || String(err)) };
    }
  }

  public static getInstance(): EflyerService {
    if (!EflyerService.instance) {
      EflyerService.instance = new EflyerService();
    }
    return EflyerService.instance;
  }

  constructor() {
    this.sanitizeStorage();
  }

  // Bersihkan kuota localStorage dari sisa data gambar raksasa lawas jika hampir penuh
  private sanitizeStorage(): void {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (raw && raw.length > 1.5 * 1024 * 1024) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const cleaned = parsed.slice(0, 35).map((item, idx) => {
            if (idx >= 3) {
              return {
                ...item,
                bukti_1: item.bukti_1?.startsWith('data:') ? '' : item.bukti_1,
                bukti_2: '',
                bukti_3: '',
                bukti_4: '',
              };
            }
            return item;
          });
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleaned));
        }
      }
    } catch (e) {
      // Abaikan jika error
    }
  }

  private formatLocalYMD(date: Date): { year: number; month: number; day: number; formatted: string } {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    return {
      year,
      month,
      day,
      formatted: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  }

  // Parse timestamp string (M/d/yyyy HH:mm:ss, dd/MM/yyyy HH.mm.ss, yyyy-MM-dd HH:mm:ss, ISO) to epoch ms
  public parseTimestampMs(rawTs?: string): number | null {
    if (!rawTs || typeof rawTs !== 'string') return null;
    const trimmed = rawTs.trim();
    if (!trimmed) return null;

    const gvizMatch = trimmed.match(/Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?\)/);
    if (gvizMatch) {
      const y = parseInt(gvizMatch[1], 10);
      const m = parseInt(gvizMatch[2], 10);
      const d = parseInt(gvizMatch[3], 10);
      const hh = parseInt(gvizMatch[4] || '0', 10);
      const mm = parseInt(gvizMatch[5] || '0', 10);
      const ss = parseInt(gvizMatch[6] || '0', 10);
      const dt = new Date(y, m, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt.getTime();
    }

    // Standard ISO or YYYY-MM-DD[ HH:mm:ss]
    const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1], 10);
      const m = parseInt(isoMatch[2], 10) - 1;
      const d = parseInt(isoMatch[3], 10);
      const hh = parseInt(isoMatch[4] || '0', 10);
      const mm = parseInt(isoMatch[5] || '0', 10);
      const ss = parseInt(isoMatch[6] || '0', 10);
      const dt = new Date(y, m, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt.getTime();
    }

    // M/d/yyyy HH:mm:ss or d/M/yyyy, HH.mm.ss
    const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})[,\s]*(?:(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?)?/);
    if (slashMatch) {
      const p1 = parseInt(slashMatch[1], 10);
      const p2 = parseInt(slashMatch[2], 10);
      let y = parseInt(slashMatch[3], 10);
      if (y < 100) y += 2000;
      const m = p1 <= 12 ? p1 : p2;
      const d = p1 <= 12 ? p2 : p1;
      const hh = parseInt(slashMatch[4] || '0', 10);
      const mm = parseInt(slashMatch[5] || '0', 10);
      const ss = parseInt(slashMatch[6] || '0', 10);
      const dt = new Date(y, m - 1, d, hh, mm, ss);
      return isNaN(dt.getTime()) ? null : dt.getTime();
    }

    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : parsed.getTime();
  }

  // Parse various date representations in Google Sheets / Form responses
  public parseDate(rawDate: string): { year: number; month: number; day: number; formatted: string } {
    if (!rawDate) {
      return this.formatLocalYMD(new Date());
    }

    // Google Visualization format: Date(2023,6,10) (month is 0-indexed)
    const gvizMatch = rawDate.match(/Date\((\d+),(\d+),(\d+)/);
    if (gvizMatch) {
      const y = parseInt(gvizMatch[1], 10);
      const m = parseInt(gvizMatch[2], 10) + 1; // Convert 0-indexed to 1-12
      const d = parseInt(gvizMatch[3], 10);
      if (!isNaN(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, formatted: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }

    // Standard ISO YYYY-MM-DD
    if (/^\d{4}-\d{1,2}-\d{1,2}/.test(rawDate)) {
      const parts = rawDate.split('T')[0].split(' ')[0].split('-');
      let y = parseInt(parts[0], 10);
      if (y === 2926) y = 2026;
      if (y === 2925) y = 2025;
      if (y === 26 || y === 2026) y = 2026;
      if (y === 25 || y === 2025) y = 2025;
      const m = parseInt(parts[1], 10);
      const d = parseInt(parts[2], 10);
      if (!isNaN(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, formatted: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }

    // DD-MM-YYYY or MM-DD-YYYY
    if (/^\d{1,2}-\d{1,2}-\d{4}/.test(rawDate)) {
      const parts = rawDate.split(' ')[0].split('-');
      const p1 = parseInt(parts[0], 10);
      const p2 = parseInt(parts[1], 10);
      let y = parseInt(parts[2], 10);
      if (y === 2926) y = 2026;
      if (y === 2925) y = 2025;
      const d = p2 <= 12 ? p1 : p2;
      const m = p2 <= 12 ? p2 : p1;
      if (!isNaN(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, formatted: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }

    // M/D/YYYY or D/M/YYYY or YYYY/M/D
    const slashParts = rawDate.split(/[,\s]/)[0].split('/');
    if (slashParts.length === 3) {
      const p1 = parseInt(slashParts[0], 10);
      const p2 = parseInt(slashParts[1], 10);
      const p3 = parseInt(slashParts[2], 10);
      if (p1 > 1000) {
        let y = p1;
        if (y === 2926) y = 2026;
        if (y === 2925) y = 2025;
        const m = p2;
        const d = p3;
        if (!isNaN(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
          return { year: y, month: m, day: d, formatted: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
        }
      }
      let y = p3 < 100 ? 2000 + p3 : p3;
      if (y === 2926) y = 2026;
      if (y === 2925) y = 2025;
      if (y === 26 || y === 2026) y = 2026;
      if (y === 25 || y === 2025) y = 2025;
      const m = p1 <= 12 ? p1 : p2;
      const d = p1 <= 12 ? p2 : p1;
      if (!isNaN(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return { year: y, month: m, day: d, formatted: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` };
      }
    }

    const d = new Date(rawDate);
    if (!isNaN(d.getTime())) {
      return this.formatLocalYMD(d);
    }

    return this.formatLocalYMD(new Date());
  }

  // Get local reports stored in browser (memoized in memory)
  public getLocalReports(): EflyerReport[] {
    if (this.cachedLocalReports) {
      return this.cachedLocalReports;
    }
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        this.cachedLocalReports = JSON.parse(saved);
        return this.cachedLocalReports || [];
      }
    } catch (e) {
      console.warn('Failed reading local eflyer reports:', e);
    }
    this.cachedLocalReports = [];
    return this.cachedLocalReports;
  }

  // Save new local report with robust quota-protection and fallback
  public saveLocalReport(report: Omit<EflyerReport, 'id' | 'source'>): EflyerReport {
    const list = [...this.getLocalReports()];
    const newReport: EflyerReport = {
      ...report,
      id: `EFL-LOC-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      source: 'local',
      createdAtMs: Date.now(),
      syncedToSheet: false,
    };
    list.unshift(newReport);
    this.cachedLocalReports = list;
    this.dataVersion += 1;
    this.combinedCache = null;

    // 1. Coba simpan normal
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
      return newReport;
    } catch (quotaErr) {
      console.warn('Penyimpanan browser penuh, melakukan pembersihan otomatis:', quotaErr);
    }

    // 2. Pemulihan tahap 1: Bersihkan cache spreadsheet sementara
    try {
      localStorage.removeItem(CACHE_STORAGE_KEY);
    } catch (_) {}

    // 3. Pemulihan tahap 2: Simpan dengan memangkas foto lama (hanya simpan foto base64 3 laporan terbaru)
    try {
      const pruned = list.slice(0, 50).map((item, idx) => {
        if (idx >= 3) {
          return {
            ...item,
            bukti_1: item.bukti_1?.startsWith('data:') ? '' : item.bukti_1,
            bukti_2: item.bukti_2?.startsWith('data:') ? '' : item.bukti_2,
            bukti_3: '',
            bukti_4: '',
          };
        }
        return item;
      });
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(pruned));
      return newReport;
    } catch (pruneErr) {
      console.warn('Pemangkasan foto gagal, beralih ke penyimpanan metadata tanpa gambar:', pruneErr);
    }

    // 4. Pemulihan tahap 3: Simpan metadata ringkas agar seluruh poin & log guru tetap 100% aman
    try {
      const minimal = list.slice(0, 40).map((item, idx) => {
        if (idx > 0) {
          return {
            ...item,
            bukti_1: item.bukti_1?.startsWith('data:') ? '' : item.bukti_1,
            bukti_2: item.bukti_2?.startsWith('data:') ? '' : item.bukti_2,
            bukti_3: '',
            bukti_4: '',
          };
        }
        return item;
      });
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(minimal));
    } catch (finalErr) {
      console.error('Penyimpanan lokal penuh, menyimpan di memori sesi aktif:', finalErr);
    }

    return newReport;
  }

  // Update Drive URLs & sync flag on a saved local report after cloud upload succeeds
  public updateLocalReportUrls(
    reportId: string,
    driveUrls?: {
      bukti_1?: string;
      bukti_2?: string;
      bukti_3?: string;
      bukti_4?: string;
    },
    syncedToSheet = true
  ): void {
    const list = this.getLocalReports().map((item) => {
      if (item.id !== reportId) return item;

      // Map existing image fingerprints to the newly returned Google Drive file IDs
      const fp1 = deserializeFingerprint(item.bukti1Fp);
      const driveId1 = extractDriveFileId(driveUrls?.bukti_1);
      if (fp1 && driveId1) {
        this.saveCachedFingerprint(`drive:${driveId1}`, fp1);
      }
      const fp2 = deserializeFingerprint(item.bukti2Fp);
      const driveId2 = extractDriveFileId(driveUrls?.bukti_2);
      if (fp2 && driveId2) {
        this.saveCachedFingerprint(`drive:${driveId2}`, fp2);
      }

      return {
        ...item,
        syncedToSheet,
        bukti_1: driveUrls?.bukti_1 || item.bukti_1,
        bukti_2: driveUrls?.bukti_2 || item.bukti_2,
        bukti_3: driveUrls?.bukti_3 || item.bukti_3,
        bukti_4: driveUrls?.bukti_4 || item.bukti_4,
      };
    });
    this.cachedLocalReports = list;
    this.dataVersion += 1;
    this.combinedCache = null;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore storage quota errors during background URL swap
    }
  }

  // Send report to Google Apps Script Web App with timeout and non-JSON protection
  public async submitToAppsScript(
    report: Omit<EflyerReport, 'id' | 'source'>,
    scriptUrl?: string
  ): Promise<{
    success: boolean;
    message: string;
    remoteRow?: number;
    driveUrls?: {
      bukti_1?: string;
      bukti_2?: string;
      bukti_3?: string;
      bukti_4?: string;
    };
  }> {
    if (!scriptUrl || !scriptUrl.trim()) {
      return {
        success: false,
        message: 'URL Google Apps Script belum dikonfigurasi.',
      };
    }

    try {
      const payload = {
        action: 'addEflyer',
        tanggal_update: report.tanggal_update,
        nama: report.nama,
        platform: report.platform,
        bukti_1: report.bukti_1 || '',
        bukti_2: report.bukti_2 || '',
        bukti_3: report.bukti_3 || '',
        bukti_4: report.bukti_4 || '',
      };

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000); // 25s timeout for Drive upload + sheet append

      let res: Response;
      try {
        res = await fetch(scriptUrl.trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const text = await res.text();
      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch (parseErr) {
        // Respons bukan JSON (misal HTML 404 Google Drive / izin)
        return {
          success: false,
          message: 'Layanan Google Script belum aktif atau tidak dapat diakses publik. Laporan tersimpan di sistem internal portal.',
        };
      }

      if (json && (json.success || json.status === 'success')) {
        this.invalidateCache(scriptUrl);
        return {
          success: true,
          message: json.message || 'Data berhasil dikirim dan tersimpan ke Google Drive & Spreadsheet!',
          remoteRow: json.rowAdded,
          driveUrls: {
            bukti_1: json.bukti1 || json.driveUrls?.bukti_1,
            bukti_2: json.bukti2 || json.driveUrls?.bukti_2,
            bukti_3: json.bukti3 || json.driveUrls?.bukti_3,
            bukti_4: json.bukti4 || json.driveUrls?.bukti_4,
          },
        };
      } else {
        return {
          success: false,
          message: json?.error || json?.message || 'Respon Google Script belum berhasil.',
        };
      }
    } catch (err: any) {
      console.warn('POST to Apps Script failed:', err);
      const isAbort = err?.name === 'AbortError';
      return {
        success: false,
        message: isAbort
          ? 'Waktu koneksi ke Google Script habis (timeout).'
          : 'Koneksi ke Google Apps Script belum dapat dijangkau.',
      };
    }
  }

  // Fetch live reports from Google Spreadsheet Form Responses 1 (session-scoped cache unless force=true)
  public async fetchSpreadsheetReports(options?: { force?: boolean; ttlMs?: number }): Promise<{ success: boolean; data: EflyerReport[]; message?: string }> {
    if (!options?.force && this.lastSheetReports && this.fetchedThisSession) {
      if (options?.ttlMs === undefined || Date.now() - this.lastSheetFetchAt < options.ttlMs) {
        return { success: true, data: this.lastSheetReports };
      }
    }

    if (!options?.force && this.inFlightSheetPromise) {
      return this.inFlightSheetPromise;
    }

    const task = this._executeFetchSpreadsheetReports(options).finally(() => {
      if (this.inFlightSheetPromise === task) {
        this.inFlightSheetPromise = null;
      }
    });
    this.inFlightSheetPromise = task;
    return task;
  }

  private async _executeFetchSpreadsheetReports(options?: { force?: boolean }): Promise<{ success: boolean; data: EflyerReport[]; message?: string }> {
    const activeSpreadsheetId = dbService.getConfig().eflayer_spreadsheet_id || EFLAYER_SPREADSHEET_ID;
    // 1. Jalur Utama Tercepat: Google Visualization API (melalui shared cache proxy jika tersedia)
    try {
      const csvUrl = `https://docs.google.com/spreadsheets/d/${activeSpreadsheetId}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(EFLAYER_SHEET_NAME)}&_t=${Date.now()}`;
      
      const res = await cachedGasGet(csvUrl, { force: options?.force });
      if (res.status === 200) {
        const text = await res.text();
        if (!text.includes('ServiceLogin') && !text.includes('accounts.google.com') && !text.startsWith('<!DOCTYPE html>')) {
          const jsonStart = text.indexOf('{');
          const jsonEnd = text.lastIndexOf('}');
          if (jsonStart !== -1 && jsonEnd !== -1) {
            const rawJson = JSON.parse(text.substring(jsonStart, jsonEnd + 1));
            const rows = rawJson?.table?.rows || [];

            const parsedReports: EflyerReport[] = [];

            rows.forEach((row: any, index: number) => {
              const c = row?.c || [];
              const nama = c[2]?.v ? String(c[2].v).trim() : '';
              if (!nama || nama.toLowerCase() === 'nama' || nama === '1' || nama === '0') {
                return;
              }

              const rawTimestamp = c[0]?.f || c[0]?.v || '';

              // Prioritas Utama Kolom B: "Tanggal Update" (Sesuai Permintaan Resmi Pengguna)
              let resolvedTanggal = '';
              const c1Val = c[1]?.v;
              const c1Fmt = c[1]?.f;

              if (c1Val && String(c1Val).startsWith('Date(')) {
                const m = String(c1Val).match(/Date\((\d+),(\d+),(\d+)/);
                if (m) {
                  const y = parseInt(m[1], 10);
                  const mo = parseInt(m[2], 10) + 1;
                  const d = parseInt(m[3], 10);
                  resolvedTanggal = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                }
              }

              if (!resolvedTanggal && c1Fmt) {
                resolvedTanggal = String(c1Fmt).trim();
              } else if (!resolvedTanggal && c1Val) {
                resolvedTanggal = String(c1Val).trim();
              }

              // Fallback jika Kolom B kosong ke Kolom A (Timestamp)
              if (!resolvedTanggal) {
                resolvedTanggal = String(rawTimestamp).trim();
              }

              const platform = c[3]?.v ? String(c[3].v).trim() : 'Status WA';
              const bukti1 = c[4]?.v ? String(c[4].v).trim() : '';
              const bukti2 = c[5]?.v ? String(c[5].v).trim() : '';
              const bukti3 = c[6]?.v ? String(c[6].v).trim() : '';
              const bukti4 = c[7]?.v ? String(c[7].v).trim() : '';

              parsedReports.push({
                id: `EFL-SS-${index + 1}`,
                sheetRow: index + 2,
                timestamp: String(rawTimestamp),
                tanggal_update: resolvedTanggal,
                nama,
                platform,
                bukti_1: bukti1,
                bukti_2: bukti2,
                bukti_3: bukti3,
                bukti_4: bukti4,
                source: 'spreadsheet'
              });
            });

            // Simpan data terbaru ke cache
            try {
              localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(parsedReports.slice(-2500)));
            } catch (err) {
              // ignore
            }

            this.lastSheetReports = parsedReports;
            this.lastSheetFetchAt = Date.now();
            this.fetchedThisSession = true;
            this.dataVersion += 1;
            this.combinedCache = null;
            this.notify();
            return { success: true, data: parsedReports };
          }
        }
      }
    } catch (gvizErr) {
      console.warn('GViz direct query skipped or failed, trying Google Apps Script fallback:', gvizErr);
    }

    // 2. Jalur Alternatif Mandiri: Google Apps Script Web App (Privat, Tanpa Share Public)
    const scriptUrl = dbService.getConfig().eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
    if (scriptUrl) {
      try {
        const gasUrl = `${scriptUrl}${scriptUrl.includes('?') ? '&' : '?'}action=getEflyer&_t=${Date.now()}`;
        const gasRes = await cachedGasGet(gasUrl, { force: options?.force });
        const gasJson = await gasRes.json();
        if (gasJson && gasJson.success && Array.isArray(gasJson.data) && gasJson.data.length > 0) {
          try {
            localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(gasJson.data.slice(-2500)));
          } catch (e) {
            // ignore
          }
          this.lastSheetReports = gasJson.data;
          this.lastSheetFetchAt = Date.now();
          this.fetchedThisSession = true;
          this.dataVersion += 1;
          this.combinedCache = null;
          this.notify();
          return { success: true, data: gasJson.data };
        }
      } catch (gasErr) {
        console.warn('Google Apps Script fetch failed:', gasErr);
      }
    }

    // 3. Fallback ke Cache Lokal jika tersedia
    try {
      const cached = localStorage.getItem(CACHE_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return { success: true, data: parsed, message: 'Menggunakan data cache tersimpan' };
        }
      }
    } catch (e) {
      // ignore
    }

    return {
      success: false,
      data: [],
      message: 'Akses Spreadsheet saat ini "Dibatasi" dan Google Script belum mengembalikan data. Anda dapat mengubah Akses Umum Spreadsheet menjadi "Siapa saja yang memiliki link: Pelihat" agar data otomatis ditarik langsung, ATAU perbarui kode Google Apps Script (fungsi doGet).'
    };
  }

  // Reconcile local & spreadsheet eflyer reports WITHOUT dropping multiple uploads on the same date/platform
  public deduplicateReports(list: EflyerReport[]): EflyerReport[] {
    if (!Array.isArray(list) || list.length === 0) return [];

    const sheetItems: EflyerReport[] = [];
    const localItems: EflyerReport[] = [];
    const seenSheetKeys = new Set<string>();

    const getProofKey = (rawUrl?: string): string => {
      const raw = (rawUrl || '').trim();
      if (!raw) return '';
      const fileId = extractDriveFileId(raw);
      if (fileId) return `drive:${fileId}`;
      if (raw.startsWith('http://') || raw.startsWith('https://')) return `url:${raw}`;
      return '';
    };

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item || !item.nama) continue;

      if (item.source === 'local') {
        localItems.push(item);
      } else {
        const parsed = this.parseDate(item.tanggal_update || item.timestamp);
        const nameNorm = item.nama.trim().toLowerCase().replace(/\s+/g, ' ');
        const platNorm = (item.platform || 'Status WA').trim().toLowerCase();
        const proofKey = getProofKey(item.bukti_1);
        // Only deduplicate spreadsheet rows if they reference the exact same Drive file/URL (never collapse distinct rows on the same date)
        const dedupKey = proofKey
          ? `${nameNorm}|${parsed.formatted}|${platNorm}|${proofKey}`
          : `id:${item.id || i}|${nameNorm}|${parsed.formatted}|${platNorm}`;

        if (!seenSheetKeys.has(dedupKey)) {
          seenSheetKeys.add(dedupKey);
          sheetItems.push(item);
        }
      }
    }

    const sheetProofKeys = new Set<string>();
    const sheetMeta = sheetItems.map((s) => {
      const parsed = this.parseDate(s.tanggal_update || s.timestamp);
      const proofKey = getProofKey(s.bukti_1);
      if (proofKey) sheetProofKeys.add(proofKey);
      return {
        nameNorm: s.nama.trim().toLowerCase().replace(/\s+/g, ' '),
        dateFormatted: parsed.formatted,
        platNorm: (s.platform || 'Status WA').trim().toLowerCase(),
        tsMs: this.parseTimestampMs(s.timestamp),
        claimed: false,
      };
    });

    const keptLocal: EflyerReport[] = [];
    const seenLocalIds = new Set<string>();

    for (let i = 0; i < localItems.length; i++) {
      const loc = localItems[i];
      const locId = loc.id || `local-idx-${i}`;
      if (seenLocalIds.has(locId)) continue;
      seenLocalIds.add(locId);

      const locProofKey = getProofKey(loc.bukti_1);

      // 1. If local already has the Drive file ID/URL and that exact file is in Spreadsheet, hide local copy
      if (locProofKey && sheetProofKeys.has(locProofKey)) {
        continue;
      }

      // 2. If local has its own distinct Drive file ID that hasn't appeared in Sheet cache yet, KEEP it
      if (locProofKey && locProofKey.startsWith('drive:')) {
        keptLocal.push(loc);
        continue;
      }

      // 3. Local has no Drive URL (legacy entry, client timeout, or pruned base64):
      // Reconcile 1-to-1 only with a matching sheet row within 5 minutes of submission time
      const parsed = this.parseDate(loc.tanggal_update || loc.timestamp);
      const nameNorm = loc.nama.trim().toLowerCase().replace(/\s+/g, ' ');
      const platNorm = (loc.platform || 'Status WA').trim().toLowerCase();
      const locTsMs = loc.createdAtMs || this.parseTimestampMs(loc.timestamp);

      let matched = false;
      for (let j = 0; j < sheetMeta.length; j++) {
        const sm = sheetMeta[j];
        if (sm.claimed) continue;
        if (sm.nameNorm !== nameNorm || sm.dateFormatted !== parsed.formatted || sm.platNorm !== platNorm) {
          continue;
        }
        if (locTsMs !== null && sm.tsMs !== null && Math.abs(sm.tsMs - locTsMs) <= 5 * 60 * 1000) {
          sm.claimed = true;
          matched = true;
          break;
        }
      }

      if (!matched) {
        keptLocal.push(loc);
      }
    }

    return [...keptLocal, ...sheetItems];
  }

  public getTodayYMD(): string {
    return this.formatLocalYMD(new Date()).formatted;
  }

  public isFutureReport(report: EflyerReport): boolean {
    const parsed = this.parseDate(report.tanggal_update || report.timestamp);
    return parsed.formatted > this.getTodayYMD();
  }

  private getOverrides(): EflyerOverridesStore {
    if (this.cachedOverrides) return this.cachedOverrides;
    try {
      const raw = localStorage.getItem(OVERRIDES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cachedOverrides = {
            edits: parsed.edits && typeof parsed.edits === 'object' ? parsed.edits : {},
            deletes: parsed.deletes && typeof parsed.deletes === 'object' ? parsed.deletes : {},
          };
          return this.cachedOverrides;
        }
      }
    } catch {
      // Ignore parse errors
    }
    this.cachedOverrides = { edits: {}, deletes: {} };
    return this.cachedOverrides;
  }

  private saveOverrides(store: EflyerOverridesStore): void {
    this.cachedOverrides = store;
    this.dataVersion += 1;
    this.combinedCache = null;
    try {
      localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Ignore quota errors
    }
  }

  public getReportStableKey(report: EflyerReport): string {
    if (report.overrideKey) return report.overrideKey;
    const driveId = extractDriveFileId(report.bukti_1);
    if (driveId) return `drive:${driveId}`;
    const nameNorm = (report.nama || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const tsNorm = (report.timestamp || '').trim();
    if (report.source === 'spreadsheet' && (tsNorm || report.sheetRow)) {
      return `ss:${nameNorm}|${tsNorm || report.sheetRow || report.id}`;
    }
    return `id:${report.id}`;
  }

  private getFpMap(): Record<string, ImageFingerprint> {
    if (this.cachedFpMap) return this.cachedFpMap;
    try {
      const raw = localStorage.getItem(FP_CACHE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cachedFpMap = parsed;
          return this.cachedFpMap!;
        }
      }
    } catch {
      // Ignore parse errors
    }
    this.cachedFpMap = {};
    return this.cachedFpMap;
  }

  public getCachedFingerprint(key: string): ImageFingerprint | null {
    if (!key) return null;
    const map = this.getFpMap();
    return map[key] || null;
  }

  public saveCachedFingerprint(key: string, fp: ImageFingerprint): void {
    if (!key || !fp) return;
    const map = this.getFpMap();
    map[key] = fp;
    // Cap size at 600 fingerprints to protect localStorage
    const keys = Object.keys(map);
    if (keys.length > 600) {
      for (let i = 0; i < keys.length - 500; i++) {
        delete map[keys[i]];
      }
    }
    try {
      localStorage.setItem(FP_CACHE_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore quota errors
    }
  }

  public getFingerprintForProof(proofUrl?: string, serializedFp?: string, fallbackKey?: string): ImageFingerprint | null {
    const inlineFp = deserializeFingerprint(serializedFp);
    if (inlineFp) return inlineFp;
    const driveId = extractDriveFileId(proofUrl);
    if (driveId) {
      const cached = this.getCachedFingerprint(`drive:${driveId}`);
      if (cached) return cached;
    }
    if (fallbackKey) {
      const cached = this.getCachedFingerprint(fallbackKey);
      if (cached) return cached;
    }
    return null;
  }

  public async ensureDriveFingerprintsForTeacher(reports: EflyerReport[], teacher: User): Promise<number> {
    if (!teacher || !Array.isArray(reports) || reports.length === 0) return 0;
    const teacherReports = reports.filter((r) => this.isReportForUser(r, teacher));
    // Prioritize newest reports first so recent uploads are verified immediately
    const sortedRecent = [...teacherReports].sort((a, b) => {
      const tsA = this.parseTimestampMs(a.timestamp) ?? a.createdAtMs ?? this.parseTimestampMs(a.tanggal_update) ?? 0;
      const tsB = this.parseTimestampMs(b.timestamp) ?? b.createdAtMs ?? this.parseTimestampMs(b.tanggal_update) ?? 0;
      return tsB - tsA;
    });
    const missingIds: string[] = [];
    const seen = new Set<string>();

    for (const r of sortedRecent) {
      for (const proof of [r.bukti_1, r.bukti_2]) {
        const fileId = extractDriveFileId(proof);
        if (fileId && !seen.has(fileId) && !this.getCachedFingerprint(`drive:${fileId}`)) {
          seen.add(fileId);
          missingIds.push(fileId);
        }
      }
    }

    if (missingIds.length === 0) return 0;

    let hashedCount = 0;
    const concurrency = 4;
    for (let i = 0; i < missingIds.length; i += concurrency) {
      const batch = missingIds.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (fileId) => {
          try {
            const fp = await computeImageFingerprint(`/api/drive-thumb?fileId=${encodeURIComponent(fileId)}`);
            if (fp && fp.dhash && fp.grid) {
              this.saveCachedFingerprint(`drive:${fileId}`, fp);
              hashedCount++;
            }
          } catch {
            // Ignore failed thumbnail fetch
          }
        })
      );
    }
    return hashedCount;
  }

  public checkDuplicateImageForUser(
    candidateFp: ImageFingerprint | null,
    candidateRawUrl: string,
    teacher: User | null,
    reports: EflyerReport[],
    excludeReportId?: string
  ): { isDuplicate: boolean; matchedReport?: EflyerReport } {
    if (!teacher) return { isDuplicate: false };
    const candidateDriveId = extractDriveFileId(candidateRawUrl);

    for (const r of reports) {
      if (excludeReportId && r.id === excludeReportId) continue;
      if (!this.isReportForUser(r, teacher)) continue;

      const proofPairs: Array<{ url?: string; fpStr?: string; fbKey: string }> = [
        { url: r.bukti_1, fpStr: r.bukti1Fp, fbKey: `report:${r.id}:1` },
        { url: r.bukti_2, fpStr: r.bukti2Fp, fbKey: `report:${r.id}:2` },
      ];

      for (const p of proofPairs) {
        if (!p.url) continue;
        if (candidateRawUrl && p.url === candidateRawUrl) {
          return { isDuplicate: true, matchedReport: r };
        }
        const existingDriveId = extractDriveFileId(p.url);
        if (candidateDriveId && existingDriveId && candidateDriveId === existingDriveId) {
          return { isDuplicate: true, matchedReport: r };
        }
        if (candidateFp) {
          const existingFp = this.getFingerprintForProof(p.url, p.fpStr, p.fbKey);
          if (existingFp && areFingerprintsSameImage(candidateFp, existingFp)) {
            return { isDuplicate: true, matchedReport: r };
          }
        }
      }
    }

    return { isDuplicate: false };
  }

  private applyOverrides(list: EflyerReport[]): EflyerReport[] {
    const store = this.getOverrides();
    const out: EflyerReport[] = [];

    for (const item of list) {
      const stableKey = this.getReportStableKey(item);
      if (store.deletes[stableKey] || store.deletes[`id:${item.id}`]) {
        continue;
      }
      const edit = store.edits[stableKey] || store.edits[`id:${item.id}`];
      if (edit) {
        out.push({
          ...item,
          overrideKey: stableKey,
          tanggal_update: edit.tanggal_update,
          platform: edit.platform,
          bukti_1: edit.bukti_1,
          bukti_2: edit.bukti_2,
          bukti1Fp: edit.bukti1Fp || item.bukti1Fp,
          bukti2Fp: edit.bukti2Fp || item.bukti2Fp,
        });
      } else {
        out.push({
          ...item,
          overrideKey: stableKey,
        });
      }
    }

    return out;
  }

  public async editReport(
    original: EflyerReport,
    updates: {
      tanggal_update: string;
      platform: string;
      bukti_1: string;
      bukti_2?: string;
      bukti1Fp?: string;
      bukti2Fp?: string;
    },
    scriptUrl?: string
  ): Promise<{ success: boolean; syncedRemote: boolean; message: string; driveUrls?: { bukti_1?: string; bukti_2?: string } }> {
    const stableKey = this.getReportStableKey(original);

    // 1. Update local reports list if present
    const localList = this.getLocalReports();
    const localIdx = localList.findIndex((r) => r.id === original.id || this.getReportStableKey(r) === stableKey);
    if (localIdx >= 0) {
      localList[localIdx] = {
        ...localList[localIdx],
        tanggal_update: updates.tanggal_update,
        platform: updates.platform,
        bukti_1: updates.bukti_1,
        bukti_2: updates.bukti_2,
        bukti1Fp: updates.bukti1Fp || localList[localIdx].bukti1Fp,
        bukti2Fp: updates.bukti2Fp ?? localList[localIdx].bukti2Fp,
      };
      this.cachedLocalReports = localList;
      this.dataVersion += 1;
      this.combinedCache = null;
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localList));
      } catch {
        // Ignore storage quota error
      }
    }

    // 2. Save in overrides store so spreadsheet rows also reflect edits immediately across reloads
    const store = this.getOverrides();
    store.edits[stableKey] = {
      tanggal_update: updates.tanggal_update,
      platform: updates.platform,
      bukti_1: updates.bukti_1,
      bukti_2: updates.bukti_2,
      bukti1Fp: updates.bukti1Fp || original.bukti1Fp,
      bukti2Fp: updates.bukti2Fp,
      updatedAt: Date.now(),
    };
    this.saveOverrides(store);

    // 3. Send update action to Google Apps Script in background/await
    const targetUrl = (scriptUrl || dbService.getConfig().eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL || '').trim();
    if (!targetUrl) {
      return { success: true, syncedRemote: false, message: 'Perubahan tersimpan di portal.' };
    }

    try {
      const payload = {
        action: 'updateEflyer',
        sheetRow: original.sheetRow,
        nama: original.nama,
        timestamp: original.timestamp,
        old_tanggal_update: original.tanggal_update,
        old_bukti_1: original.bukti_1,
        tanggal_update: updates.tanggal_update,
        platform: updates.platform,
        bukti_1: updates.bukti_1,
        bukti_2: updates.bukti_2 || '',
      };

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 25000);
      let res: Response;
      try {
        res = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const text = await res.text();
      const json = JSON.parse(text);
      if (json && (json.success || json.status === 'success')) {
        const driveUrls = {
          bukti_1: json.bukti1 || json.driveUrls?.bukti_1,
          bukti_2: json.bukti2 || json.driveUrls?.bukti_2,
        };
        if (driveUrls.bukti_1 || driveUrls.bukti_2) {
          if (updates.bukti1Fp && driveUrls.bukti_1) {
            const fp = deserializeFingerprint(updates.bukti1Fp);
            const id1 = extractDriveFileId(driveUrls.bukti_1);
            if (fp && id1) this.saveCachedFingerprint(`drive:${id1}`, fp);
          }
          if (updates.bukti2Fp && driveUrls.bukti_2) {
            const fp = deserializeFingerprint(updates.bukti2Fp);
            const id2 = extractDriveFileId(driveUrls.bukti_2);
            if (fp && id2) this.saveCachedFingerprint(`drive:${id2}`, fp);
          }
          store.edits[stableKey] = {
            ...store.edits[stableKey],
            bukti_1: driveUrls.bukti_1 || store.edits[stableKey].bukti_1,
            bukti_2: driveUrls.bukti_2 ?? store.edits[stableKey].bukti_2,
          };
          this.saveOverrides(store);
        }
        this.invalidateCache(targetUrl);
        return { success: true, syncedRemote: true, message: 'Perubahan tersimpan ke portal dan Spreadsheet.', driveUrls };
      }
      return { success: true, syncedRemote: false, message: json?.message || 'Tersimpan di portal (Spreadsheet perlu versi GAS terbaru).' };
    } catch {
      return { success: true, syncedRemote: false, message: 'Perubahan tersimpan di portal.' };
    }
  }

  public async deleteReport(
    target: EflyerReport,
    scriptUrl?: string
  ): Promise<{ success: boolean; syncedRemote: boolean; message: string }> {
    const stableKey = this.getReportStableKey(target);

    // 1. Remove from local reports if present
    const localList = this.getLocalReports().filter(
      (r) => r.id !== target.id && this.getReportStableKey(r) !== stableKey
    );
    this.cachedLocalReports = localList;
    this.dataVersion += 1;
    this.combinedCache = null;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(localList));
    } catch {
      // Ignore quota error
    }

    // 2. Record deletion in overrides store
    const store = this.getOverrides();
    store.deletes[stableKey] = Date.now();
    delete store.edits[stableKey];
    this.saveOverrides(store);

    // 3. Send delete action to Google Apps Script
    const targetUrl = (scriptUrl || dbService.getConfig().eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL || '').trim();
    if (!targetUrl) {
      return { success: true, syncedRemote: false, message: 'Laporan dihapus dari portal.' };
    }

    try {
      const payload = {
        action: 'deleteEflyer',
        sheetRow: target.sheetRow,
        nama: target.nama,
        timestamp: target.timestamp,
        tanggal_update: target.tanggal_update,
        bukti_1: target.bukti_1,
      };
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);
      let res: Response;
      try {
        res = await fetch(targetUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }
      const text = await res.text();
      const json = JSON.parse(text);
      if (json && (json.success || json.status === 'success')) {
        this.invalidateCache(targetUrl);
        return { success: true, syncedRemote: true, message: 'Laporan berhasil dihapus dari portal dan Spreadsheet.' };
      }
      return { success: true, syncedRemote: false, message: 'Laporan dihapus dari portal.' };
    } catch {
      return { success: true, syncedRemote: false, message: 'Laporan dihapus dari portal.' };
    }
  }

  public getCombinedReports(sheetData: EflyerReport[]): EflyerReport[] {
    if (
      this.combinedCache &&
      this.combinedCache.sheetRef === sheetData &&
      this.combinedCache.version === this.dataVersion
    ) {
      return this.combinedCache.result;
    }
    const local = this.getLocalReports();
    const combined = this.deduplicateReports([...sheetData, ...local]);
    const result = this.applyOverrides(combined);
    this.combinedCache = {
      sheetRef: sheetData,
      version: this.dataVersion,
      result,
    };
    return result;
  }

  // Get all reports combined (local + spreadsheet, deduplicated)
  public async getAllReports(): Promise<EflyerReport[]> {
    const sheetRes = await this.fetchSpreadsheetReports();
    const sheet = sheetRes.success ? sheetRes.data : [];
    return this.getCombinedReports(sheet);
  }

  // Helper ekstrak kata nama tanpa gelar akademik dan variasi konsonan ganda
  public getNameTokens(str?: string): string[] {
    if (!str) return [];
    const titles = new Set([
      'spd', 'mpd', 'ssos', 'shum', 'skom', 'sor', 'ssi', 'sag', 'si',
      'spdi', 'mpdi', 'sgeo', 'st', 'se', 'mm', 'dra', 'drs', 'dr',
      'hj', 'gr', 'ir', 'ma', 'med', 'mkom', 'mhum', 'spdgr', 'mpdgr'
    ]);
    return str
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .map((w) =>
        w
          .replace(/ll/g, 'l')
          .replace(/rr/g, 'r')
          .replace(/ff/g, 'f')
          .replace(/tt/g, 't')
          .replace(/ch/g, 'c')
      )
      .filter((w) => w.length > 1 && !titles.has(w));
  }

  // Clean teacher name comparison to handle academic titles
  public normalizeName(name: string): string {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(/,/g, '')
      .replace(/\./g, '')
      .replace(/s\.?pd\.?i?/g, '')
      .replace(/m\.?pd\.?i?/g, '')
      .replace(/s\.?hum\.?/g, '')
      .replace(/s\.?kom\.?/g, '')
      .replace(/s\.?or\.?/g, '')
      .replace(/s\.?sos\.?/g, '')
      .replace(/s\.?si\.?/g, '')
      .replace(/s\.?ag\.?/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private getReportMeta(report: EflyerReport) {
    let cached = this.parsedMetaCache.get(report);
    if (!cached) {
      const parsed = this.parseDate(report.tanggal_update || report.timestamp);
      const nameLower = (report.nama || '').toLowerCase().trim();
      cached = {
        year: parsed.year,
        month: parsed.month,
        nameLower,
        nameTokens: this.getNameTokens(report.nama || ''),
      };
      this.parsedMetaCache.set(report, cached);
    }
    return cached;
  }

  private tokensMatchExact(repTokens: string[], targetTokens: string[]): boolean {
    if (repTokens.length === 0 || targetTokens.length === 0) return false;
    if (repTokens.join('') === targetTokens.join('')) return true;

    const common = repTokens.filter((w) => targetTokens.includes(w));
    if (common.length >= 2) return true;
    if (common.length === 1 && (repTokens.length === 1 || targetTokens.length === 1)) {
      return true;
    }
    return false;
  }

  // Check if a report belongs to a given user (akurat tanpa substring collision seperti Rahman vs Rahmaniar)
  public isReportForUser(report: EflyerReport, user: User): boolean {
    if (!user) return false;
    const meta = this.getReportMeta(report);
    const userName = user.nama || '';

    // 1. Kecocokan langsung (case-insensitive atau setelah normalisasi gelar)
    if (meta.nameLower === userName.toLowerCase().trim()) return true;
    const repNorm = this.normalizeName(report.nama || '');
    const userNorm = this.normalizeName(userName);
    if (repNorm && userNorm && repNorm === userNorm) return true;

    const repTokens = meta.nameTokens;
    const userTokens = this.getNameTokens(userName);

    // 2. Kecocokan kata penuh (whole-token exact match, TIDAK memakai substring .includes)
    if (this.tokensMatchExact(repTokens, userTokens)) {
      return true;
    }

    // 3. Cek alias nama (lewati alias berbentuk NIP/angka agar tidak salah mencocokkan nama)
    if (user.nip_aliases && user.nip_aliases.length > 0) {
      for (const alias of user.nip_aliases) {
        if (!alias) continue;
        const cleanAlias = alias.trim();
        if (!cleanAlias || /\d/.test(cleanAlias)) continue;
        if (meta.nameLower === cleanAlias.toLowerCase()) return true;
        const aliasNorm = this.normalizeName(cleanAlias);
        if (repNorm && aliasNorm && repNorm === aliasNorm) return true;
        const aliasTokens = this.getNameTokens(cleanAlias);
        if (this.tokensMatchExact(repTokens, aliasTokens)) {
          return true;
        }
      }
    }

    return false;
  }

  // Annotate all reports of a specific teacher (per-user scope) with isFutureDate, isDuplicateImage & isDuplicateRejected (>= 2027-01-01)
  public annotateTeacherReports(reports: EflyerReport[], teacher: User): EflyerReport[] {
    const todayYMD = this.getTodayYMD();
    const teacherItems = reports.filter((r) => this.isReportForUser(r, teacher));

    // Sort oldest-first so earliest upload counts and later duplicate images on the SAME user account are flagged
    const indexed = teacherItems.map((r, originalIdx) => {
      const tsMs = this.parseTimestampMs(r.timestamp) ?? r.createdAtMs ?? this.parseTimestampMs(r.tanggal_update) ?? originalIdx;
      return { r, tsMs, originalIdx };
    });
    indexed.sort((a, b) => (a.tsMs !== b.tsMs ? a.tsMs - b.tsMs : b.originalIdx - a.originalIdx));

    const seenDriveIds = new Set<string>();
    const seenUrls = new Set<string>();
    const seenFps: ImageFingerprint[] = [];

    const annotatedMap = new Map<EflyerReport, EflyerReport>();

    for (const { r } of indexed) {
      const parsed = this.parseDate(r.tanggal_update || r.timestamp);
      const isFuture = parsed.formatted > todayYMD;
      let isDuplicate = false;
      let duplicateReason: string | undefined;

      const proof1 = (r.bukti_1 || '').trim();
      const driveId1 = extractDriveFileId(proof1);
      const fp1 = this.getFingerprintForProof(proof1, r.bukti1Fp, `report:${r.id}:1`);

      if (driveId1 && seenDriveIds.has(driveId1)) {
        isDuplicate = true;
      } else if (proof1 && (proof1.startsWith('http') || proof1.startsWith('data:')) && seenUrls.has(proof1)) {
        isDuplicate = true;
      } else if (fp1 && seenFps.some((prev) => areFingerprintsSameImage(fp1, prev))) {
        isDuplicate = true;
      }

      // Penolakan poin untuk gambar duplikat pada akun yang sama berlaku mulai 1 Januari 2027.
      // Gambar duplikat sebelum 1 Januari 2027 tetap dihitung poin namun tetap ditandai sebagai info duplikat.
      const isDuplicateRejected = isDuplicate && parsed.formatted >= DUPLICATE_REJECTION_EFFECTIVE_DATE;
      if (isDuplicate) {
        duplicateReason = isDuplicateRejected
          ? 'Gambar duplikat pada akun yang sama (mulai 1 Jan 2027 poin ditolak, wajib edit gambar)'
          : 'Gambar duplikat pada akun yang sama (sebelum 1 Jan 2027 tetap dihitung poin)';
      }

      if (!isDuplicate) {
        if (driveId1) seenDriveIds.add(driveId1);
        if (proof1 && (proof1.startsWith('http') || proof1.startsWith('data:'))) seenUrls.add(proof1);
        if (fp1) seenFps.push(fp1);

        // Register Kotak 2 proof if present so Kotak 2 cannot be reused as Kotak 1 on the same account
        const proof2 = (r.bukti_2 || '').trim();
        const driveId2 = extractDriveFileId(proof2);
        const fp2 = this.getFingerprintForProof(proof2, r.bukti2Fp, `report:${r.id}:2`);
        if (driveId2) seenDriveIds.add(driveId2);
        if (proof2 && (proof2.startsWith('http') || proof2.startsWith('data:'))) seenUrls.add(proof2);
        if (fp2) seenFps.push(fp2);
      }

      annotatedMap.set(r, {
        ...r,
        isFutureDate: isFuture,
        isDuplicateImage: isDuplicate,
        isDuplicateRejected,
        duplicateReason,
      });
    }

    return teacherItems.map((r) => annotatedMap.get(r) || r);
  }

  // ===================================================================
  // PENGECUALIAN GURU BARU & CUTI (EXCLUDED FROM AVERAGE WHEN EMPTY)
  // ===================================================================

  private parseExemptionsStore(raw?: string | null): EflyerExemptionsStore | null {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return { updatedAt: 0, rules: parsed };
      }
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.rules)) {
        return {
          updatedAt: Number(parsed.updatedAt) || 0,
          rules: parsed.rules,
        };
      }
    } catch {
      // Ignore malformed JSON
    }
    return null;
  }

  private getExemptionsStore(): EflyerExemptionsStore {
    let localStore: EflyerExemptionsStore | null = null;
    try {
      localStore = this.parseExemptionsStore(localStorage.getItem(EXEMPTIONS_STORAGE_KEY));
    } catch {
      localStore = null;
    }

    const configRaw = dbService.getConfig().eflayer_exemptions_json;
    const remoteStore = this.parseExemptionsStore(configRaw);

    if (remoteStore && localStore) {
      return remoteStore.updatedAt >= localStore.updatedAt ? remoteStore : localStore;
    }
    if (remoteStore) return remoteStore;
    if (localStore) return localStore;
    return { updatedAt: 0, rules: [] };
  }

  public getExemptions(year?: number): EflyerExemptionRule[] {
    const store = this.getExemptionsStore();
    const cleanRules = (store.rules || []).filter(
      (r) => r && (r.teacherNip || r.teacherName) && Array.isArray(r.months)
    );
    if (year !== undefined) {
      return cleanRules.filter((r) => Number(r.year) === Number(year));
    }
    return cleanRules;
  }

  private normalizeCleanNip(raw?: string): string {
    return String(raw || '')
      .replace(/^T-|^USR-/i, '')
      .trim()
      .toLowerCase();
  }

  public isExemptionForUser(rule: EflyerExemptionRule, user: User): boolean {
    if (!rule || !user) return false;
    const ruleNip = this.normalizeCleanNip(rule.teacherNip);
    const userNip = this.normalizeCleanNip(user.nip);
    if (ruleNip && userNip && ruleNip === userNip) return true;
    if (ruleNip && user.nip_aliases && user.nip_aliases.some((a) => this.normalizeCleanNip(a) === ruleNip)) {
      return true;
    }
    const rName = (rule.teacherName || '').trim();
    const uName = (user.nama || '').trim();
    if (!rName || !uName) return false;
    if (rName.toLowerCase() === uName.toLowerCase()) return true;
    const rNorm = this.normalizeName(rName);
    const uNorm = this.normalizeName(uName);
    if (rNorm && uNorm && rNorm === uNorm) return true;
    return this.tokensMatchExact(this.getNameTokens(rName), this.getNameTokens(uName));
  }

  public getTeacherExemptionMap(
    teacher: User | null | undefined,
    year: number
  ): Map<number, { category: EflyerExemptionCategory; notes?: string; ruleId: string }> {
    const map = new Map<number, { category: EflyerExemptionCategory; notes?: string; ruleId: string }>();
    if (!teacher) return map;
    const yearRules = this.getExemptions(year).filter((r) => this.isExemptionForUser(r, teacher));
    for (const rule of yearRules) {
      for (const m of rule.months) {
        if (Number.isInteger(m) && m >= 0 && m <= 11) {
          map.set(m, {
            category: rule.category,
            notes: rule.notes,
            ruleId: rule.id,
          });
        }
      }
    }
    return map;
  }

  public persistExemptionsLocal(rules: EflyerExemptionRule[]): string {
    const payload: EflyerExemptionsStore = {
      updatedAt: Date.now(),
      rules,
    };
    const serialized = JSON.stringify(payload);
    try {
      localStorage.setItem(EXEMPTIONS_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors
    }
    dbService.updateConfig({ eflayer_exemptions_json: serialized });
    return serialized;
  }

  public saveExemptionRule(input: {
    id?: string;
    teacher: User;
    year: number;
    months: number[];
    category: EflyerExemptionCategory;
    notes?: string;
    updatedBy?: string;
  }): { rules: EflyerExemptionRule[]; serialized: string; savedRule: EflyerExemptionRule } {
    const existing = this.getExemptions();
    const cleanMonths = Array.from(
      new Set(input.months.filter((m) => Number.isInteger(m) && m >= 0 && m <= 11))
    ).sort((a, b) => a - b);

    const ruleId =
      input.id ||
      `EFL-EX-${input.year}-${this.normalizeCleanNip(input.teacher.nip) || Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)}`;

    const savedRule: EflyerExemptionRule = {
      id: ruleId,
      teacherNip: input.teacher.nip,
      teacherName: input.teacher.nama,
      year: input.year,
      months: cleanMonths,
      category: input.category,
      notes: input.notes?.trim() || undefined,
      updatedAt: Date.now(),
      updatedBy: input.updatedBy,
    };

    const filtered = existing.filter((r) => {
      if (r.id === ruleId) return false;
      // Replace same teacher + year + same category (or if editing existing id, already excluded above)
      if (
        !input.id &&
        Number(r.year) === Number(input.year) &&
        r.category === input.category &&
        this.isExemptionForUser(r, input.teacher)
      ) {
        return false;
      }
      return true;
    });

    const updatedRules = [...filtered, savedRule];
    const serialized = this.persistExemptionsLocal(updatedRules);
    return { rules: updatedRules, serialized, savedRule };
  }

  public deleteExemptionRule(ruleId: string): { rules: EflyerExemptionRule[]; serialized: string } {
    const updatedRules = this.getExemptions().filter((r) => r.id !== ruleId);
    const serialized = this.persistExemptionsLocal(updatedRules);
    return { rules: updatedRules, serialized };
  }

  // Calculate monthly summary (Jan - Des): excludes future dates, excludes duplicate images starting 2027-01-01, and attaches exemption metadata
  public calculateTeacherMonthlySummary(
    reports: EflyerReport[],
    teacher: User,
    targetYear: number
  ): MonthSummary[] {
    const monthCounts = new Array<number>(12).fill(0);
    const pendingFutureCounts = new Array<number>(12).fill(0);
    const duplicateImageCounts = new Array<number>(12).fill(0);
    const duplicateAcceptedCounts = new Array<number>(12).fill(0);
    const duplicateRejectedCounts = new Array<number>(12).fill(0);

    const annotated = this.annotateTeacherReports(reports, teacher);
    const exemptionMap = this.getTeacherExemptionMap(teacher, targetYear);

    for (let i = 0; i < annotated.length; i++) {
      const r = annotated[i];
      const meta = this.getReportMeta(r);
      if (meta.year !== targetYear) continue;
      if (meta.month < 1 || meta.month > 12) continue;

      if (r.isFutureDate) {
        pendingFutureCounts[meta.month - 1]++;
        continue;
      }
      if (r.isDuplicateImage) {
        duplicateImageCounts[meta.month - 1]++;
        if (r.isDuplicateRejected) {
          duplicateRejectedCounts[meta.month - 1]++;
          continue;
        }
        duplicateAcceptedCounts[meta.month - 1]++;
      }
      monthCounts[meta.month - 1]++;
    }

    return MONTH_NAMES.map((name, index) => {
      const count = monthCounts[index];
      const exemption = exemptionMap.get(index);
      const isExempt = Boolean(exemption);
      // Bulan kosong yang masuk pengecualian tidak menjadi dasar perhitungan rata-rata
      const countedInAvg = !(isExempt && count === 0);
      return {
        monthIndex: index,
        monthName: name,
        shareCount: count,
        poin: calculateEflyerPoin(count),
        pendingFutureCount: pendingFutureCounts[index],
        duplicateImageCount: duplicateImageCounts[index],
        duplicateAcceptedCount: duplicateAcceptedCounts[index],
        duplicateRejectedCount: duplicateRejectedCounts[index],
        isExempt,
        exemptionCategory: exemption?.category,
        exemptionNotes: exemption?.notes,
        countedInAvg,
      };
    });
  }

  public calculateAnnualAverage(summaries: MonthSummary[]): {
    totalShare: number;
    totalPoin: number;
    avgPoin: number;
    activeMonthCount: number;
    exemptMonthCount: number;
  } {
    const totalShare = summaries.reduce((acc, m) => acc + m.shareCount, 0);
    const activeMonths = summaries.filter((m) => m.countedInAvg !== false);
    const exemptMonthCount = summaries.filter((m) => m.countedInAvg === false).length;
    const totalPoin = activeMonths.reduce((acc, m) => acc + m.poin, 0);
    const activeMonthCount = activeMonths.length;
    const avgPoin = activeMonthCount > 0 ? Math.round(totalPoin / activeMonthCount) : 0;
    return {
      totalShare,
      totalPoin,
      avgPoin,
      activeMonthCount,
      exemptMonthCount,
    };
  }

  // Get all cached reports synchronously without repeated JSON.parse
  public getCachedReports(): EflyerReport[] {
    if (!this.lastSheetReports) {
      try {
        const saved = localStorage.getItem(CACHE_STORAGE_KEY);
        const parsed = saved ? JSON.parse(saved) : [];
        this.lastSheetReports = Array.isArray(parsed) ? parsed : [];
      } catch {
        this.lastSheetReports = [];
      }
    }
    return this.getCombinedReports(this.lastSheetReports || []);
  }

  // Get teacher's average points for a given year (defaults to current year, respecting exemptions)
  public getTeacherAvgPoin(teacher: User | null | undefined, year?: number): number {
    if (!teacher) return 0;
    const targetYear = year || new Date().getFullYear();
    const reports = this.getCachedReports();
    const summaries = this.calculateTeacherMonthlySummary(reports, teacher, targetYear);
    return this.calculateAnnualAverage(summaries).avgPoin;
  }
}

export const eflyerService = EflyerService.getInstance();

export const EFLAYER_DRIVE_PARENT_FOLDER_ID = '1FA0fW-BwTF8EyRJ4F7FXYzjkUVLPr7Sj2kkKKTb_THRopT94npUSxtQIDpqMCjUXvl5MESYe';

export const RECOMMENDED_APPS_SCRIPT_CODE = `/**
 * GOOGLE APPS SCRIPT KHUSUS UPDATE EFLAYER & SOSMED
 * Spreadsheet ID: 1MhXpEaCXJJSkwoRTtMi1yofgBRvyOgqX7nSdREJn-bU
 * Sheet: "Form Responses 1"
 * Folder Utama Drive: 1FA0fW-BwTF8EyRJ4F7FXYzjkUVLPr7Sj2kkKKTb_THRopT94npUSxtQIDpqMCjUXvl5MESYe
 * (Raport Guru > Laporan Update Sosme...)
 * 
 * Subfolder Otomatis:
 * 1. Bukti Update (Screenshoot) 1 (File responses)
 * 2. Bukti Update (Screenshoot) 2 (File responses)
 * 3. Bukti Update (Screenshoot) 3 (File responses)
 * 4. Bukti Update (Screenshoot) 4 (File responses)
 */

var PARENT_FOLDER_ID = "1FA0fW-BwTF8EyRJ4F7FXYzjkUVLPr7Sj2kkKKTb_THRopT94npUSxtQIDpqMCjUXvl5MESYe";

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var rawData = e.postData.contents;
    var data = JSON.parse(rawData);

    if (data.action === 'addEflyer') {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName("Form Responses 1");
      
      if (!sheet) {
        sheet = ss.insertSheet("Form Responses 1");
        sheet.appendRow([
          "Timestamp", 
          "Tanggal Update", 
          "Nama", 
          "Update Iklan/Eflayer di?", 
          "Bukti Update (Screenshoot) 1", 
          "Bukti Update (Screenshoot) 2", 
          "Bukti Update (Screenshoot) 3", 
          "Bukti Update (Screenshoot) 4"
        ]);
      }

      // Pemetaan langsung 4 ID subfolder dari Google Drive Anda
      var FOLDER_MAP = {
        1: "1X8toPB6eS9zrWvyNGeQt-qrlc_Gm4HrsqD1i0TRn9YigjstMY7rvsdwdQo7qegfsL9-4qb1u",
        2: "1zsVrS_PECmdPlqSKOq87kbiH8o8RPR8VGdmPsKomgHFlO4DD4gfqtdpruJc3iMeHfebdjri2",
        3: "13ywN4mi08nVKkW1FUKV4uRQd7g6aYXZXQmlEy09nMeZd0zL4IZdrtsTpeEhKeTTFSOnZP5lY",
        4: "13B_LX0hLZXlZ1a6djk7D5k_5NXWEbNk7WRCxAPAhOYGWKqoElqZtNWRhXhpSCm7AdumuiX9W"
      };

      // Ambil folder tujuan langsung berdasarkan ID subfolder yang telah ditentukan
      function getTargetFolder(boxNumber) {
        var folderId = FOLDER_MAP[boxNumber];
        if (folderId) {
          try {
            return DriveApp.getFolderById(folderId);
          } catch (eMap) {
            Logger.log("Peringatan: Gagal membuka folder ID " + folderId + ": " + eMap.toString());
          }
        }

        // Fallback jika terjadi kendala akses pada subfolder
        try {
          var parentFolder = DriveApp.getFolderById(PARENT_FOLDER_ID);
          return parentFolder;
        } catch (err) {
          return DriveApp.getRootFolder();
        }
      }

      // Simpan file base64 ke Google Drive dan kembalikan URL Google Drive
      function saveFileToDrive(base64Data, fileName, boxNumber) {
        if (!base64Data || !base64Data.startsWith('data:image')) {
          return base64Data || '';
        }
        try {
          var targetFolder = getTargetFolder(boxNumber);
          var parts = base64Data.split(',');
          var contentType = parts[0].split(':')[1].split(';')[0];
          var decoded = Utilities.base64Decode(parts[1]);
          var blob = Utilities.newBlob(decoded, contentType, fileName);
          
          // 1. Buat berkas di Google Drive
          var file = targetFolder.createFile(blob);
          var fileUrl = "https://drive.google.com/open?id=" + file.getId();
          
          // 2. Berikan izin akses berbagi jika didukung domain akun belajar.id
          // (Dibungkus try-catch agar pembatasan domain tidak membatalkan URL)
          try {
            file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          } catch (eShare) {
            // Abaikan jika kebijakan admin belajar.id membatasi setSharing eksternal
          }
          
          // 3. Kembalikan URL Google Drive yang valid
          return fileUrl;
        } catch (err) {
          return "Upload Gagal: " + err.toString();
        }
      }

      var timestamp = Utilities.formatDate(new Date(), "Asia/Jakarta", "M/d/yyyy HH:mm:ss");
      var namaGuru = data.nama || "";
      var tglUpdate = data.tanggal_update || Utilities.formatDate(new Date(), "Asia/Jakarta", "M/d/yyyy");
      var platform = data.platform || "Status WA";
      var safeName = namaGuru.replace(/[^a-zA-Z0-9]/g, "_");

      // Simpan berkas bukti ke masing-masing subfolder di Google Drive
      var bukti1 = saveFileToDrive(data.bukti_1, "Bukti_1_" + safeName + "_" + Date.now() + ".png", 1);
      var bukti2 = saveFileToDrive(data.bukti_2, "Bukti_2_" + safeName + "_" + Date.now() + ".png", 2);
      var bukti3 = saveFileToDrive(data.bukti_3, "Bukti_3_" + safeName + "_" + Date.now() + ".png", 3);
      var bukti4 = saveFileToDrive(data.bukti_4, "Bukti_4_" + safeName + "_" + Date.now() + ".png", 4);

      // Sisipkan baris baru di sheet Form Responses 1
      sheet.appendRow([
        timestamp,
        tglUpdate,
        namaGuru,
        platform,
        bukti1,
        bukti2,
        bukti3,
        bukti4
      ]);

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Data laporan Eflayer dan berkas screenshoot berhasil disimpan ke Google Drive & Spreadsheet!",
        rowAdded: sheet.getLastRow(),
        bukti1: bukti1,
        bukti2: bukti2,
        bukti3: bukti3,
        bukti4: bukti4
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (data.action === 'updateEflyer' || data.action === 'deleteEflyer') {
      var ssEdit = SpreadsheetApp.getActiveSpreadsheet();
      var sheetEdit = ssEdit.getSheetByName("Form Responses 1");
      if (!sheetEdit) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: "Sheet tidak ditemukan." }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var valuesEdit = sheetEdit.getDataRange().getValues();
      var targetRowNum = -1;
      var hintRow = Number(data.sheetRow || 0);
      var matchNama = String(data.nama || "").trim().toLowerCase();
      var matchOldBukti = String(data.old_bukti_1 || data.bukti_1 || "").trim();

      if (hintRow >= 2 && hintRow <= valuesEdit.length) {
        var rowHintNama = String(valuesEdit[hintRow - 1][2] || "").trim().toLowerCase();
        if (rowHintNama === matchNama) {
          targetRowNum = hintRow;
        }
      }

      if (targetRowNum === -1) {
        for (var rIdx = 1; rIdx < valuesEdit.length; rIdx++) {
          var rowVals = valuesEdit[rIdx];
          var rNama = String(rowVals[2] || "").trim().toLowerCase();
          var rBukti1 = String(rowVals[4] || "").trim();
          if (rNama === matchNama && matchOldBukti && rBukti1 === matchOldBukti) {
            targetRowNum = rIdx + 1;
            break;
          }
        }
      }

      if (targetRowNum === -1) {
        return ContentService.createTextOutput(JSON.stringify({ success: false, message: "Baris laporan tidak ditemukan di Sheet." }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      if (data.action === 'deleteEflyer') {
        sheetEdit.deleteRow(targetRowNum);
        return ContentService.createTextOutput(JSON.stringify({ success: true, message: "Laporan berhasil dihapus dari Spreadsheet." }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      // updateEflyer
      var FOLDER_MAP_EDIT = {
        1: "1X8toPB6eS9zrWvyNGeQt-qrlc_Gm4HrsqD1i0TRn9YigjstMY7rvsdwdQo7qegfsL9-4qb1u",
        2: "1zsVrS_PECmdPlqSKOq87kbiH8o8RPR8VGdmPsKomgHFlO4DD4gfqtdpruJc3iMeHfebdjri2"
      };
      function saveUpdatedFile(base64Data, fileName, boxNum) {
        if (!base64Data || !base64Data.startsWith('data:image')) return base64Data || '';
        try {
          var fldr = DriveApp.getFolderById(FOLDER_MAP_EDIT[boxNum] || PARENT_FOLDER_ID);
          var parts = base64Data.split(',');
          var ct = parts[0].split(':')[1].split(';')[0];
          var decoded = Utilities.base64Decode(parts[1]);
          var blob = Utilities.newBlob(decoded, ct, fileName);
          var f = fldr.createFile(blob);
          try { f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eS) {}
          return "https://drive.google.com/open?id=" + f.getId();
        } catch (errUp) {
          return base64Data;
        }
      }

      var safeEditName = String(data.nama || "Guru").replace(/[^a-zA-Z0-9]/g, "_");
      var newBukti1 = saveUpdatedFile(data.bukti_1, "Bukti_1_" + safeEditName + "_" + Date.now() + ".png", 1);
      var newBukti2 = saveUpdatedFile(data.bukti_2, "Bukti_2_" + safeEditName + "_" + Date.now() + ".png", 2);

      sheetEdit.getRange(targetRowNum, 2).setValue(data.tanggal_update || "");
      sheetEdit.getRange(targetRowNum, 4).setValue(data.platform || "Status WA");
      sheetEdit.getRange(targetRowNum, 5).setValue(newBukti1);
      sheetEdit.getRange(targetRowNum, 6).setValue(newBukti2);

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Laporan berhasil diperbarui di Spreadsheet.",
        bukti1: newBukti1,
        bukti2: newBukti2
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: "Action tidak dikenali."
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) ? e.parameter.action : '';

    // Ambil data laporan Eflayer secara privat tanpa perlu share link Spreadsheet
    if (action === 'getEflyer') {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      var sheet = ss.getSheetByName("Form Responses 1");
      if (!sheet) {
        return ContentService.createTextOutput(JSON.stringify({ success: true, data: [] }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      var values = sheet.getDataRange().getValues();
      var reports = [];

      for (var i = 1; i < values.length; i++) {
        var row = values[i];
        var nama = row[2] ? String(row[2]).trim() : '';
        if (!nama || nama.toLowerCase() === 'nama') continue;

        var rawTs = row[0];
        var rawTgl = row[1] || rawTs;
        var tglStr = '';
        if (rawTgl instanceof Date) {
          tglStr = Utilities.formatDate(rawTgl, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd');
        } else {
          tglStr = String(rawTgl || '');
        }

        var tsStr = '';
        if (rawTs instanceof Date) {
          tsStr = Utilities.formatDate(rawTs, Session.getScriptTimeZone() || 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
        } else {
          tsStr = String(rawTs || '');
        }

        reports.push({
          id: 'EFL-GAS-' + i,
          sheetRow: i + 1,
          timestamp: tsStr,
          tanggal_update: tglStr,
          nama: nama,
          platform: String(row[3] || 'Status WA'),
          bukti_1: String(row[4] || ''),
          bukti_2: String(row[5] || ''),
          bukti_3: String(row[6] || ''),
          bukti_4: String(row[7] || ''),
          source: 'spreadsheet'
        });
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: reports
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      message: "Google Script Update Eflayer Aktif dan Siap Menerima Laporan."
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

