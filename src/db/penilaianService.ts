import { User, SemesterType, SchoolConfig, KetidakhadiranItem, NilaiRataMuridRecord } from '../types';
import { initialUsers, initialConfig } from './initialData';
import { dbService } from './storage';
import { eflyerService } from './eflayerService';
import { cachedGasGet, invalidateServerGasCache } from './gasFetch';
import { isTendikOrOBRole, isBKSubjectOrTeacher } from '../utils/roles';
import { classifyPiketPunctuality, getIsoWeekKey } from '../utils/piket';

export type { NilaiRataMuridRecord };

export const PENILAIAN_SPREADSHEET_ID = '1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU';
export const DEFAULT_PENILAIAN_APPS_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycby-gw1SGTIsKc1JWSK5AaHeARqn2TBxcL25SOeJt8VpOUVGCwlXFphxpmbnGm9e8Ts/exec';

export interface PenilaianScores {
  komunikasi_pimpinan: number;
  komunikasi_siswa: number;
  komunikasi_ortu: number;
  komunikasi_sejawat: number;
  seragam: number;
  adab_pakaian: number;
  ketaatan_tugas: number;
  dandanan: number;
}

export interface PenilaianItem {
  id: string;
  penilai_nip: string;
  penilai_nama: string;
  penilai_role: 'guru' | 'kepala_sekolah';
  target_nip: string;
  target_nama: string;
  tahun_ajaran: string;
  semester: SemesterType;
  scores: PenilaianScores;
  rata_rata: number;
  catatan?: string;
  tanggal: string; // ISO date string YYYY-MM-DD
}

export interface SupervisiRecord {
  target_nip: string;
  target_nama?: string;
  tahun_ajaran: string;
  semester: string;
  kbm: number; // Sub kriteria 1a
  administrasi: number; // Sub kriteria 1b
  catatan?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface AbsensiRecord {
  target_nip: string;
  target_nama?: string;
  tahun_ajaran: string;
  semester: string;
  kehadiran: number; // Sub kriteria 2a
  keterlambatan: number; // Sub kriteria 2b
  kepulangan: number; // Sub kriteria 2c
  doa_bersama: number; // Sub kriteria 2d
  share_eflayer: number; // Sub kriteria 2e
  catatan?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface YayasanRecord {
  target_nip: string;
  target_nama?: string;
  tahun_ajaran: string;
  semester: string;
  milad: number; // Sub kriteria 3a
  talim: number; // Sub kriteria 3b
  sosialisasi: number; // Sub kriteria 3c
  catatan?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface RaporDiktendikItem {
  no: number;
  teacher: User;
  supervisi: {
    kbm: number;
    administrasi: number;
    rataRata: number;
  };
  absensi: {
    kehadiran: number;
    keterlambatan: number;
    kepulangan: number;
    doa_bersama: number;
    share_eflayer: number;
    rataRata: number;
  };
  yayasan: {
    milad: number;
    talim: number;
    sosialisasi: number;
    rataRata: number;
  };
  adab: {
    komunikasi_pimpinan: number;
    komunikasi_siswa: number;
    komunikasi_ortu: number;
    komunikasi_sejawat: number;
    seragam: number;
    adab_pakaian: number;
    dandanan: number;
    ketaatan_tugas: number;
    rataRata: number;
    peerAvg?: number;
    headmasterAvg?: number | null;
    hasHeadmasterReview?: boolean;
  };
  peerReviewCount: number;
  jumlah: number;
  rata_rata: number;
  kategori: 'A' | 'B+' | 'B' | 'C' | 'D';
  kategoriLabel: string;
  catatanYayasan: string;
}

export interface AiPkgExpertItem {
  id: 'pedagogik' | 'hrd' | 'psikolog' | 'karakter' | 'edtech' | string;
  nama: string;
  bobot: number;
  skor: number;
  kontribusi: number;
  analisis: string;
  poinKunci?: string;
}

export interface AiPkgAnalysisRecord {
  nip: string;
  nama: string;
  mapel: string;
  tahun_ajaran: string;
  semester: string;
  extraNotes?: string;
  skorAkhirTertimbang: number;
  predikat: 'A' | 'B+' | 'B' | 'C';
  predikatLabel: string;
  ringkasanEksekutif: string;
  pakar: AiPkgExpertItem[];
  kekuatanUtama: string[];
  areaPerbaikan: string[];
  rekomendasiTindakLanjut: string[];
  analyzedAt: string;
  syncedToGas?: boolean;
}

export interface IndikatorItem {
  key: keyof PenilaianScores;
  code: string; // P1 - P8
  no: number;
  title: string;
  shortTitle: string;
  deskripsi: string;
  aspek: 'Komunikasi' | 'Kedisiplinan & Penampilan' | 'Integritas Tugas';
}

export const INDIKATOR_PENILAIAN: IndikatorItem[] = [
  {
    key: 'komunikasi_pimpinan',
    code: 'P1',
    no: 1,
    title: 'Komunikasi Kepada Pimpinan',
    shortTitle: 'Kom. Pimpinan',
    deskripsi: 'Kesantunan, kejelasan, keterbukaan, dan etika saat menyampaikan laporan atau koordinasi kepada pimpinan.',
    aspek: 'Komunikasi',
  },
  {
    key: 'komunikasi_siswa',
    code: 'P2',
    no: 2,
    title: 'Komunikasi Kepada Siswa',
    shortTitle: 'Kom. Siswa',
    deskripsi: 'Bahasa santun, mendidik, penuh empati, mengayomi, dan memotivasi peserta didik secara adil.',
    aspek: 'Komunikasi',
  },
  {
    key: 'komunikasi_ortu',
    code: 'P3',
    no: 3,
    title: 'Komunikasi Kepada Orang Tua Siswa',
    shortTitle: 'Kom. Ortu',
    deskripsi: 'Responsif, komunikatif, ramah, dan profesional dalam menyampaikan perkembangan santri/siswa kepada wali murid.',
    aspek: 'Komunikasi',
  },
  {
    key: 'komunikasi_sejawat',
    code: 'P4',
    no: 4,
    title: 'Komunikasi Kepada Teman Sejawat',
    shortTitle: 'Kom. Sejawat',
    deskripsi: 'Kerjasama, keterbukaan bertukar informasi, saling menghargai, dan menjaga ukhuwah antar sesama pendidik.',
    aspek: 'Komunikasi',
  },
  {
    key: 'seragam',
    code: 'P5',
    no: 5,
    title: 'Berpakaian Sesuai Ketentuan Seragam',
    shortTitle: 'Seragam',
    deskripsi: 'Kepatuhan memakai pakaian dinas/seragam sekolah sesuai jadwal harian yang telah ditetapkan yayasan/sekolah.',
    aspek: 'Kedisiplinan & Penampilan',
  },
  {
    key: 'adab_pakaian',
    code: 'P6',
    no: 6,
    title: 'Berpakaian Sesuai Adab',
    shortTitle: 'Adab Pakaian',
    deskripsi: 'Kerapian busana islami, menutup aurat secara sempurna, longgar, tidak transparan, dan mencerminkan akhlak mulia.',
    aspek: 'Kedisiplinan & Penampilan',
  },
  {
    key: 'ketaatan_tugas',
    code: 'P7',
    no: 7,
    title: 'Ketaatan Menjalankan Tugas',
    shortTitle: 'Ketaatan Tugas',
    deskripsi: 'Kedisiplinan jam mengajar, piket, kehadiran rapat dinas, dan ketuntasan amanah administrasi sekolah tepat waktu.',
    aspek: 'Integritas Tugas',
  },
  {
    key: 'dandanan',
    code: 'P8',
    no: 8,
    title: 'Dandanan',
    shortTitle: 'Dandanan',
    deskripsi: 'Kerapian diri, kesederhanaan, bersih, wangi sewajarnya, tidak berlebihan, dan menjaga wibawa seorang pendidik.',
    aspek: 'Kedisiplinan & Penampilan',
  },
];

export const SKOR_OPTIONS = [80, 85, 90, 95, 100] as const;

export const SKOR_LABELS: Record<number, { label: string; badge: string; color: string }> = {
  80: { label: 'Cukup', badge: '80 Poin', color: 'text-amber-700 bg-amber-50 border-amber-200' },
  85: { label: 'Cukup Baik', badge: '85 Poin', color: 'text-blue-700 bg-blue-50 border-blue-200' },
  90: { label: 'Baik', badge: '90 Poin', color: 'text-indigo-700 bg-indigo-50 border-indigo-200' },
  95: { label: 'Baik Sekali', badge: '95 Poin', color: 'text-violet-700 bg-violet-50 border-violet-200' },
  100: { label: 'Sangat Baik / Unggul', badge: '100 Poin', color: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
};

export function normalizePenilaianNip(value?: string | null): string {
  return String(value || '')
    .replace(/^T-|^USR-/i, '')
    .trim()
    .toLowerCase();
}

export function getTeacherNipVariants(
  teacherOrNip: Pick<User, 'nip' | 'id' | 'nip_aliases'> | string | undefined | null,
  extraAliases?: string[]
): string[] {
  if (!teacherOrNip) return [];
  const rawList =
    typeof teacherOrNip === 'string'
      ? [teacherOrNip, ...(extraAliases || [])]
      : [teacherOrNip.nip, teacherOrNip.id, ...(teacherOrNip.nip_aliases || []), ...(extraAliases || [])];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    const norm = normalizePenilaianNip(item);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

export function isMatchingTeacherIdentity(
  nipOrId: string | undefined | null,
  teacherOrNip: Pick<User, 'nip' | 'id' | 'nip_aliases'> | string | undefined | null,
  extraAliases?: string[]
): boolean {
  const candidate = normalizePenilaianNip(nipOrId);
  if (!candidate) return false;
  const variants = getTeacherNipVariants(teacherOrNip, extraAliases);
  if (variants.includes(candidate)) return true;
  const candidateCompact = candidate.replace(/[.\-\s_]+/g, '');
  if (candidateCompact.length >= 5) {
    return variants.some((v) => v.replace(/[.\-\s_]+/g, '') === candidateCompact);
  }
  return false;
}

export function calculateAverageFilledScores(values: Array<number | null | undefined>): number {
  const valid = values
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v) && v > 0);
  if (valid.length === 0) return 0;
  const sum = valid.reduce((a, b) => a + b, 0);
  return Math.round((sum / valid.length) * 10) / 10;
}

export function getEflyerYearForPeriod(academicYear?: string, semester?: string): number {
  const m = String(academicYear || '').match(/(\d{4})\s*\/\s*(\d{4})/);
  if (m) {
    const startYear = Number(m[1]);
    const endYear = Number(m[2]);
    if (String(semester || '').toLowerCase().includes('2')) {
      return endYear;
    }
    return startYear;
  }
  const single = String(academicYear || '').match(/(\d{4})/);
  if (single) return Number(single[1]);
  return new Date().getFullYear();
}

export function determineRaporKategori(rataRata: number): {
  kategori: 'A' | 'B+' | 'B' | 'C' | 'D';
  kategoriLabel: string;
} {
  if (!Number.isFinite(rataRata) || rataRata <= 0) {
    return { kategori: 'D', kategoriLabel: '-' };
  }
  if (rataRata >= 91) {
    return { kategori: 'A', kategoriLabel: 'Amat Baik (A)' };
  }
  if (rataRata >= 86) {
    return { kategori: 'B+', kategoriLabel: 'Baik Sekali (B+)' };
  }
  if (rataRata >= 81) {
    return { kategori: 'B', kategoriLabel: 'Baik (B)' };
  }
  if (rataRata >= 71) {
    return { kategori: 'C', kategoriLabel: 'Cukup (C)' };
  }
  return { kategori: 'D', kategoriLabel: 'Perlu Pembinaan (D)' };
}

export const GAS_SCRIPT_CODE = `/**
 * =========================================================================
 * GOOGLE APPS SCRIPT - SISTEM PENILAIAN KINERJA DIKTENDIK LENGKAP
 * SMPIT PONDOK DUTA
 * ID Spreadsheet: 1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU
 * =========================================================================
 * 9 MODUL DATABASE UTAMA TERINTEGRASI:
 * 1. Sheet "Penilaian_Antar_Rekan" -> 8 Indikator Evaluasi Sikap Guru Sejawat
 * 2. Sheet "Supervisi"              -> 1a. KBM & 1b. Administrasi (Kepala/Waka Sekolah)
 * 3. Sheet "Absensi_Disiplin"       -> 2a. Hadir, 2b. Telat, 2c. Pulang, 2d. Doa, 2e. Flyer
 * 4. Sheet "Kegiatan_Yayasan"      -> 3a. Milad, 3b. Ta'lim, 3c. Sosialisasi Yayasan
 * 5. Sheet "Rapor_Diktendik"        -> Rekapitulasi Rapor Komprehensif Seluruh Guru
 * 6. Sheet "Ketidakhadiran"        -> Daftar Izin, Sakit, Cuti, & Dinas Luar Guru
 * 7. Sheet "Analisis_AI_PKG"       -> Riwayat Analisis PKG (5 Pakar)
 * 8. Sheet "Nilai_Rata_Murid"      -> Nilai Rata-rata Murid Kelas 7-9 (Sem 1 & 2)
 * 9. Sheet "Rekomendasi_PKG"       -> Rencana Program Tindak Lanjut 5 Pakar Sekolah
 * =========================================================================
 * PETUNJUK INSTALASI / PEMBARUAN:
 * 1. Buka spreadsheet database:
 *    https://docs.google.com/spreadsheets/d/1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU/edit
 * 2. Klik menu "Ekstensi" (Extensions) > "Apps Script"
 * 3. HAPUS seluruh kode lama di editor, lalu TEMPEL (PASTE) seluruh kode ini.
 * 4. Klik tombol "Simpan" (ikon disket / Ctrl+S).
 * 5. Klik "Deploy" (Terapkan) > "Kelola deployment" (Manage deployments)
 *    -> Klik ikon pensil (Edit) -> Versi: "Baru" (New version) -> Klik "Deploy".
 *    ATAU klik "Deploy" > "New deployment" -> Jenis: "Web app" (Aplikasi Web)
 *    - Execute as: Me (email Anda)
 *    - Who has access: Anyone (Siapa saja)  <-- PENTING!
 * 6. Salin Web App URL (berakhiran /exec) dan simpan ke Portal Guru.
 * =========================================================================
 */

const SPREADSHEET_ID = "1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU";

function normNip(v) {
  return String(v || "").replace(/^T-|^USR-/i, "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function calcAvgFilled(list) {
  var valid = [];
  for (var idx = 0; idx < list.length; idx++) {
    var n = Number(list[idx]);
    if (isFinite(n) && n > 0) valid.push(n);
  }
  if (valid.length === 0) return 0;
  var total = valid.reduce(function(a, b) { return a + b; }, 0);
  return Math.round((total / valid.length) * 10) / 10;
}

function getSpreadsheet() {
  try {
    if (SPREADSHEET_ID && SPREADSHEET_ID.trim().length > 10) {
      return SpreadsheetApp.openById(SPREADSHEET_ID.trim());
    }
  } catch (e) {
    // fallback if container-bound
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Menu otomatis saat Spreadsheet Google dibuka oleh Admin / Pimpinan
 */
function onOpen() {
  try {
    var ui = SpreadsheetApp.getUi();
    ui.createMenu("🌟 SMPIT Pondok Duta - Penilaian")
      .addItem("1. Siapkan Seluruh 9 Sheet Database", "menuInitAllSheets")
      .addSeparator()
      .addItem("2. Petunjuk Integrasi Portal Guru", "menuShowHelp")
      .addItem("3. Uji & Berikan Izin Google Drive", "testDriveAccess")
      .addSeparator()
      .addItem("4. Bersihkan Baris Duplikat Penilaian Rekan", "menuDeduplicatePenilaianRekan")
      .addToUi();
  } catch (e) {}
}

function menuDeduplicatePenilaianRekan() {
  var ss = getSpreadsheet();
  var sheet = getPenilaianSheet(ss);
  var values = sheet.getDataRange().getValues();
  if (values.length <= 2) {
    try {
      SpreadsheetApp.getUi().alert("Tidak ada baris duplikat untuk dibersihkan.");
    } catch (e) {}
    return;
  }

  var header = values[0];
  var latestMap = {};
  var orderKeys = [];
  var keptRows = [];

  for (var i = 1; i < values.length; i++) {
    var r = values[i];
    if (!r[0] && !r[4] && !r[6]) continue;
    var ta = String(r[1] || "").trim();
    var sem = String(r[2] || "").trim().toLowerCase();
    var roleKey = String(r[3] || "").toLowerCase().indexOf("kepala") >= 0 ? "kepala_sekolah" : "guru";
    var pKey = normNip(r[4]) || String(r[5] || "").trim().toLowerCase();
    var tKey = normNip(r[6]) || String(r[7] || "").trim().toLowerCase();
    if (!pKey || !tKey) {
      keptRows.push(r);
      continue;
    }
    var key = [ta, sem, roleKey, pKey, tKey].join("|");
    if (!latestMap.hasOwnProperty(key)) {
      orderKeys.push(key);
    }
    latestMap[key] = r;
  }

  for (var k = 0; k < orderKeys.length; k++) {
    keptRows.push(latestMap[orderKeys[k]]);
  }

  var removed = (values.length - 1) - keptRows.length;
  var output = [header].concat(keptRows);
  sheet.clearContents();
  sheet.getRange(1, 1, output.length, header.length).setValues(output);

  try {
    SpreadsheetApp.getUi().alert(
      "Pembersihan Selesai",
      "Berhasil menghapus " + removed + " baris duplikat.\\nTotal data unik tersisa: " + keptRows.length + " baris (menyimpan inputan terbaru).",
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {}
}

/**
 * FUNGSI AKTIVASI LENGKAP IZIN GOOGLE DRIVE (BACA & TULIS BERKAS)
 * Sengaja memanggil createFile secara langsung agar Google Apps Script
 * WAJIB memunculkan dialog pop-up otorisasi izin TULIS (Write / Create File).
 */
function ujiUploadBerkasDrive() {
  var folder = DriveApp.getFolderById("1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt");
  var blob = Utilities.newBlob("Tes Izin Simpan Google Drive Berhasil", "text/plain", "Tes_Izin_Drive.txt");
  var file = folder.createFile(blob);
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {}
  Logger.log("SUKSES 100%! Berkas berhasil dibuat di folder: " + file.getUrl());
  return "SUKSES: " + file.getUrl();
}

function mintaIzinGoogleDrive() {
  return ujiUploadBerkasDrive();
}

function testDriveAccess() {
  return ujiUploadBerkasDrive();
}

function menuInitAllSheets() {
  var ss = getSpreadsheet();
  initAllSheets(ss);
  try {
    SpreadsheetApp.getUi().alert(
      "Sukses Inisialisasi!",
      "Seluruh 9 Sheet Penilaian Kinerja, Presensi, Nilai Mapel & Rekomendasi berhasil disiapkan:\\n\\n" +
      "1. Penilaian_Antar_Rekan\\n" +
      "2. Supervisi\\n" +
      "3. Absensi_Disiplin\\n" +
      "4. Kegiatan_Yayasan\\n" +
      "5. Rapor_Diktendik\\n" +
      "6. Ketidakhadiran\\n" +
      "7. Analisis_AI_PKG\\n" +
      "8. Nilai_Rata_Murid\\n" +
      "9. Rekomendasi_PKG",
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {}
}

function menuShowHelp() {
  try {
    SpreadsheetApp.getUi().alert(
      "Petunjuk Integrasi Portal Guru",
      "Spreadsheet ini terhubung secara real-time dengan Portal Guru SMPIT Pondok Duta.\\n\\n" +
      "Pastikan Web App di-deploy dengan opsi:\\n" +
      "• Execute as: Me (email Anda)\\n" +
      "• Who has access: Anyone (Siapa saja)\\n\\n" +
      "Data penilaian rekan, supervisi, absensi, yayasan, dan rapor akan tersinkronisasi otomatis.",
      SpreadsheetApp.getUi().ButtonSet.OK
    );
  } catch (e) {}
}

function getOrCreateSheet(ss, sheetName, headers, headerColor) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    var range = sheet.getRange(1, 1, 1, headers.length);
    range.setFontWeight("bold")
      .setBackground(headerColor || "#581C87")
      .setFontColor("#FFFFFF")
      .setHorizontalAlignment("center")
      .setVerticalAlignment("middle");
    sheet.setRowHeight(1, 35);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// 1. Sheet Penilaian Antar Rekan
function getPenilaianSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "Peran Penilai",
    "NIP Penilai", "Nama Penilai", "NIP Target", "Nama Target",
    "P1: Komunikasi Pimpinan", "P2: Komunikasi Siswa", "P3: Komunikasi Ortu", "P4: Komunikasi Sejawat",
    "P5: Seragam", "P6: Adab Pakaian", "P7: Ketaatan Tugas", "P8: Dandanan",
    "Rata-rata Skor", "Catatan"
  ];
  return getOrCreateSheet(ss, "Penilaian_Antar_Rekan", headers, "#581C87");
}

// 2. Sheet Supervisi
function getSupervisiSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "NIP Guru", "Nama Guru",
    "1a. KBM", "1b. Administrasi", "Rata-rata Supervisi", "Catatan Supervisi", "Penginput"
  ];
  return getOrCreateSheet(ss, "Supervisi", headers, "#7E22CE");
}

// 3. Sheet Absensi
function getAbsensiSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "NIP Guru", "Nama Guru",
    "2a. Kehadiran", "2b. Keterlambatan", "2c. Kepulangan", "2d. Doa Bersama", "2e. Share Eflyer",
    "Rata-rata Absensi", "Catatan Absensi", "Penginput"
  ];
  return getOrCreateSheet(ss, "Absensi_Disiplin", headers, "#1D4ED8");
}

// 4. Sheet Kegiatan Yayasan
function getYayasanSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "NIP Guru", "Nama Guru",
    "3a. Milad", "3b. Talim", "3c. Sosialisasi",
    "Rata-rata Yayasan", "Catatan Yayasan", "Penginput"
  ];
  return getOrCreateSheet(ss, "Kegiatan_Yayasan", headers, "#047857");
}

// 5. Sheet Rapor Diktendik
function getRaporSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "No", "NIP Guru", "Nama Guru", "Mapel / Tugas",
    "1a. KBM", "1b. Adm", "1. Rata Supervisi",
    "2a. Hadir", "2b. Lambat", "2c. Pulang", "2d. Doa", "2e. Flyer", "2. Rata Absensi",
    "3a. Milad", "3b. Talim", "3c. Sosial", "3. Rata Yayasan",
    "4. Rata Adab Sejawat", "Jml Rater Rekan",
    "Total Jumlah", "Nilai Akhir", "Kategori", "Label Predikat", "Catatan Evaluasi"
  ];
  return getOrCreateSheet(ss, "Rapor_Diktendik", headers, "#0F172A");
}

// 6. Sheet Ketidakhadiran
function getKetidakhadiranSheet(ss) {
  var headers = [
    "ID", "NIP", "Nama Guru", "Mapel", "Tanggal Mulai", "Tanggal Selesai",
    "Jenis", "Keterangan", "Inval Guru", "Kelas", "Bukti Surat",
    "Status", "Catatan Admin", "Created At", "Ada Surat"
  ];
  return getOrCreateSheet(ss, "Ketidakhadiran", headers, "#BE123C");
}

// 7. Sheet Analisis AI PKG (5 Pakar)
function getAiPkgSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "NIP Guru", "Nama Guru", "Mapel",
    "Skor Akhir Tertimbang", "Predikat", "Skor Pedagogik (35%)", "Skor HRD (25%)",
    "Skor Psikolog (20%)", "Skor Karakter (10%)", "Skor EdTech (10%)",
    "Ringkasan Eksekutif", "Kekuatan Utama", "Area Perbaikan",
    "Rekomendasi Tindak Lanjut", "Catatan Tambahan", "Payload JSON"
  ];
  return getOrCreateSheet(ss, "Analisis_AI_PKG", headers, "#4C1D95");
}

// 8. Sheet Nilai Rata-rata Murid (Kelas 7-9, Semester 1 & 2)
function getNilaiMuridSheet(ss) {
  var headers = [
    "ID", "Timestamp", "Tahun Ajaran", "NIP Guru", "Nama Guru", "Mata Pelajaran",
    "Kelas 7 Sem 1", "Kelas 7 Sem 2",
    "Kelas 8 Sem 1", "Kelas 8 Sem 2",
    "Kelas 9 Sem 1", "Kelas 9 Sem 2",
    "Rata-rata Sem 1", "Rata-rata Sem 2", "Rata-rata Total",
    "Catatan", "Penginput"
  ];
  return getOrCreateSheet(ss, "Nilai_Rata_Murid", headers, "#0F766E");
}

// 9. Sheet Rekomendasi Program Pengembangan Guru (Agregasi 5 Pakar)
function getRekomendasiSheet(ss) {
  var headers = [
    "Timestamp", "Tahun Ajaran", "Semester", "Total Guru Teranalisis",
    "Rata-rata Skor PKG", "Jumlah Program", "Ringkasan Strategis",
    "Daftar Program (Ringkas)", "Catatan Fokus Pimpinan", "Penginput", "Payload JSON"
  ];
  return getOrCreateSheet(ss, "Rekomendasi_PKG", headers, "#B45309");
}

// Inisialisasi kesembilan sheet
function initAllSheets(ss) {
  getPenilaianSheet(ss);
  getSupervisiSheet(ss);
  getAbsensiSheet(ss);
  getYayasanSheet(ss);
  getRaporSheet(ss);
  getKetidakhadiranSheet(ss);
  getAiPkgSheet(ss);
  getNilaiMuridSheet(ss);
  getRekomendasiSheet(ss);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = getSpreadsheet();
    var data = null;

    if (e && e.postData && e.postData.contents) {
      try {
        data = JSON.parse(e.postData.contents);
      } catch (err) {
        data = e.parameter;
      }
    } else if (e && e.parameter) {
      data = e.parameter;
    }

    if (!data) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Tidak ada data yang dikirimkan."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var action = data.action || "savePenilaian";
    var timestamp = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");

    // =========================================================================
    // ACTION 0: INISIALISASI SELURUH SHEET
    // =========================================================================
    if (action === "initSheets") {
      initAllSheets(ss);
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Seluruh 9 sheet database Penilaian Kinerja, Presensi, Nilai Mapel & Rekomendasi PKG berhasil diinisialisasi!"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 1: SIMPAN PENILAIAN REKAN (8 INDIKATOR) - UPSERT ANTI-DUPLIKAT
    // =========================================================================
    if (action === "savePenilaian" || data.scores || data.komunikasi_pimpinan) {
      var sheetPenilaian = getPenilaianSheet(ss);
      var tahunAjaran = String(data.tahun_ajaran || "2026/2027").trim();
      var semester = String(data.semester || "Semester 1").trim();
      var peranPenilai = data.penilai_role === "kepala_sekolah" ? "Kepala Sekolah" : "Rekan Guru";
      var roleKey = data.penilai_role === "kepala_sekolah" ? "kepala_sekolah" : "guru";
      var nipPenilai = String(data.penilai_nip || "-").trim();
      var namaPenilai = String(data.penilai_nama || "-").trim();
      var nipTarget = String(data.target_nip || "-").trim();
      var namaTarget = String(data.target_nama || "-").trim();

      var sc = data.scores || {};
      var p1 = Number(data.komunikasi_pimpinan || sc.komunikasi_pimpinan || 0);
      var p2 = Number(data.komunikasi_siswa || sc.komunikasi_siswa || 0);
      var p3 = Number(data.komunikasi_ortu || sc.komunikasi_ortu || 0);
      var p4 = Number(data.komunikasi_sejawat || sc.komunikasi_sejawat || 0);
      var p5 = Number(data.seragam || sc.seragam || 0);
      var p6 = Number(data.adab_pakaian || sc.adab_pakaian || 0);
      var p7 = Number(data.ketaatan_tugas || sc.ketaatan_tugas || 0);
      var p8 = Number(data.dandanan || sc.dandanan || 0);

      var scList = [p1, p2, p3, p4, p5, p6, p7, p8];
      var rata = calcAvgFilled(scList);
      var catatan = data.catatan || "";

      var rowPenilaian = [
        timestamp, tahunAjaran, semester, peranPenilai,
        nipPenilai, namaPenilai, nipTarget, namaTarget,
        p1, p2, p3, p4, p5, p6, p7, p8, rata, catatan
      ];

      var lock = LockService.getScriptLock();
      lock.waitLock(15000);
      try {
        var rowsP = sheetPenilaian.getDataRange().getValues();
        var foundPenilaianRow = -1;
        var normPenilai = normNip(nipPenilai);
        var normTarget = normNip(nipTarget);
        if (normPenilai && normTarget) {
          for (var pi = rowsP.length - 1; pi >= 1; pi--) {
            var rRole = String(rowsP[pi][3]).toLowerCase().indexOf("kepala") >= 0 ? "kepala_sekolah" : "guru";
            if (
              String(rowsP[pi][1]).trim() === tahunAjaran &&
              String(rowsP[pi][2]).trim().toLowerCase() === semester.toLowerCase() &&
              rRole === roleKey &&
              normNip(rowsP[pi][4]) === normPenilai &&
              normNip(rowsP[pi][6]) === normTarget
            ) {
              foundPenilaianRow = pi + 1;
              break;
            }
          }
        }

        if (foundPenilaianRow > 0) {
          sheetPenilaian.getRange(foundPenilaianRow, 1, 1, rowPenilaian.length).setValues([rowPenilaian]);
        } else {
          sheetPenilaian.appendRow(rowPenilaian);
        }
      } finally {
        lock.releaseLock();
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Penilaian rekan untuk " + namaTarget + " berhasil disimpan ke spreadsheet!",
        target_nama: namaTarget,
        rata_rata: rata
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 2: SIMPAN SUPERVISI (1a KBM & 1b ADMINISTRASI)
    // =========================================================================
    if (action === "saveSupervisi") {
      var sheetSup = getSupervisiSheet(ss);
      var tAjaran = String(data.tahun_ajaran || "2026/2027").trim();
      var sem = String(data.semester || "Semester 1").trim();
      var targetNip = String(data.target_nip || "-").trim();
      var targetNama = String(data.target_nama || "-").trim();
      var kbm = Number(data.kbm) || 0;
      var adm = Number(data.administrasi) || 0;
      var rataSup = calcAvgFilled([kbm, adm]);
      var catatanSup = data.catatan || "";
      var penginput = data.updated_by || "Admin";

      var rows = sheetSup.getDataRange().getValues();
      var foundRow = -1;
      for (var i = 1; i < rows.length; i++) {
        if (
          String(rows[i][1]).trim() === tAjaran &&
          String(rows[i][2]).trim().toLowerCase() === sem.toLowerCase() &&
          normNip(rows[i][3]) === normNip(targetNip)
        ) {
          foundRow = i + 1;
          break;
        }
      }

      var rowData = [timestamp, tAjaran, sem, targetNip, targetNama, kbm, adm, rataSup, catatanSup, penginput];
      if (foundRow > 0) {
        sheetSup.getRange(foundRow, 1, 1, rowData.length).setValues([rowData]);
      } else {
        sheetSup.appendRow(rowData);
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Nilai supervisi untuk " + targetNama + " berhasil disimpan ke spreadsheet!"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 3: SIMPAN ABSENSI & DISIPLIN (2a s/d 2e)
    // =========================================================================
    if (action === "saveAbsensi") {
      var sheetAbs = getAbsensiSheet(ss);
      var tAjaranA = String(data.tahun_ajaran || "2026/2027").trim();
      var semA = String(data.semester || "Semester 1").trim();
      var targetNipA = String(data.target_nip || "-").trim();
      var targetNamaA = String(data.target_nama || "-").trim();
      var hadir = Number(data.kehadiran) || 0;
      var lambat = Number(data.keterlambatan) || 0;
      var pulang = Number(data.kepulangan) || 0;
      var doa = Number(data.doa_bersama) || 0;
      var flyer = Number(data.share_eflayer) || 0;

      var absList = [hadir, lambat, pulang, doa, flyer];
      var rataAbs = calcAvgFilled(absList);
      var catatanAbs = data.catatan || "";
      var penginputA = data.updated_by || "Admin";

      var rowsA = sheetAbs.getDataRange().getValues();
      var foundRowA = -1;
      for (var j = 1; j < rowsA.length; j++) {
        if (
          String(rowsA[j][1]).trim() === tAjaranA &&
          String(rowsA[j][2]).trim().toLowerCase() === semA.toLowerCase() &&
          normNip(rowsA[j][3]) === normNip(targetNipA)
        ) {
          foundRowA = j + 1;
          break;
        }
      }

      var rowDataA = [timestamp, tAjaranA, semA, targetNipA, targetNamaA, hadir, lambat, pulang, doa, flyer, rataAbs, catatanAbs, penginputA];
      if (foundRowA > 0) {
        sheetAbs.getRange(foundRowA, 1, 1, rowDataA.length).setValues([rowDataA]);
      } else {
        sheetAbs.appendRow(rowDataA);
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Nilai absensi untuk " + targetNamaA + " berhasil disimpan ke spreadsheet!"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 4: SIMPAN KEGIATAN YAYASAN (3a, 3b, 3c)
    // =========================================================================
    if (action === "saveYayasan") {
      var sheetYay = getYayasanSheet(ss);
      var tAjaranY = String(data.tahun_ajaran || "2026/2027").trim();
      var semY = String(data.semester || "Semester 1").trim();
      var targetNipY = String(data.target_nip || "-").trim();
      var targetNamaY = String(data.target_nama || "-").trim();
      var milad = Number(data.milad) || 0;
      var talim = Number(data.talim) || 0;
      var sos = Number(data.sosialisasi) || 0;

      var yayList = [milad, talim, sos];
      var rataYay = calcAvgFilled(yayList);
      var catatanYay = data.catatan || "";
      var penginputY = data.updated_by || "Admin";

      var rowsY = sheetYay.getDataRange().getValues();
      var foundRowY = -1;
      for (var k = 1; k < rowsY.length; k++) {
        if (
          String(rowsY[k][1]).trim() === tAjaranY &&
          String(rowsY[k][2]).trim().toLowerCase() === semY.toLowerCase() &&
          normNip(rowsY[k][3]) === normNip(targetNipY)
        ) {
          foundRowY = k + 1;
          break;
        }
      }

      var rowDataY = [timestamp, tAjaranY, semY, targetNipY, targetNamaY, milad, talim, sos, rataYay, catatanYay, penginputY];
      if (foundRowY > 0) {
        sheetYay.getRange(foundRowY, 1, 1, rowDataY.length).setValues([rowDataY]);
      } else {
        sheetYay.appendRow(rowDataY);
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Nilai kegiatan yayasan untuk " + targetNamaY + " berhasil disimpan ke spreadsheet!"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 5: SIMPAN SELURUH RAPOR DIKTENDIK (REKAP BATCH DARI PORTAL)
    // =========================================================================
    if (action === "saveAllRapor" || action === "saveRapor") {
      var sheetRapor = getRaporSheet(ss);
      var tAjaranR = String(data.tahun_ajaran || "2026/2027").trim();
      var semR = String(data.semester || "Semester 1").trim();
      var items = data.items || [];

      // Jika hanya satu item yang dikirim
      if (!Array.isArray(items) || items.length === 0) {
        if (data.teacher || data.target_nip) {
          items = [data];
        }
      }

      var existingRows = sheetRapor.getDataRange().getValues();
      var countSaved = 0;

      for (var idx = 0; idx < items.length; idx++) {
        var it = items[idx];
        var teacherObj = it.teacher || {};
        var nip = String(teacherObj.nip || it.target_nip || it.nip || "").trim();
        var nama = String(teacherObj.nama || it.target_nama || it.nama || "").trim();
        var mapel = String(teacherObj.mapel || it.mapel || "Guru").trim();
        var nomor = it.no || (idx + 1);

        var sup = it.supervisi || {};
        var abs = it.absensi || {};
        var yay = it.yayasan || {};
        var adb = it.adab || {};

        var rowValues = [
          timestamp,
          tAjaranR,
          semR,
          nomor,
          nip,
          nama,
          mapel,
          Number(sup.kbm || 0),
          Number(sup.administrasi || 0),
          Number(sup.rataRata || 0),
          Number(abs.kehadiran || 0),
          Number(abs.keterlambatan || 0),
          Number(abs.kepulangan || 0),
          Number(abs.doa_bersama || 0),
          Number(abs.share_eflayer || 0),
          Number(abs.rataRata || 0),
          Number(yay.milad || 0),
          Number(yay.talim || 0),
          Number(yay.sosialisasi || 0),
          Number(yay.rataRata || 0),
          Number(adb.rataRata || 0),
          Number(it.peerReviewCount || 0),
          Number(it.jumlah || 0),
          Number(it.rata_rata || 0),
          String(it.kategori || "D"),
          String(it.kategoriLabel || "-"),
          String(it.catatanYayasan || "-")
        ];

        // Cari baris jika sudah ada (gunakan normNip agar alias/prefix tetap cocok)
        var existingIndex = -1;
        for (var rowIdx = 1; rowIdx < existingRows.length; rowIdx++) {
          if (
            String(existingRows[rowIdx][1]).trim() === tAjaranR &&
            String(existingRows[rowIdx][2]).trim().toLowerCase() === semR.toLowerCase() &&
            normNip(existingRows[rowIdx][4]) === normNip(nip)
          ) {
            existingIndex = rowIdx + 1;
            break;
          }
        }

        if (existingIndex > 0) {
          sheetRapor.getRange(existingIndex, 1, 1, rowValues.length).setValues([rowValues]);
        } else {
          sheetRapor.appendRow(rowValues);
          existingRows.push(rowValues);
        }
        countSaved++;
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Berhasil merealisasikan " + countSaved + " Rapor Diktendik ke spreadsheet!",
        count: countSaved
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 6: MANAJEMEN KETIDAKHADIRAN GURU
    // =========================================================================
    if (action === "addKetidakhadiran") {
      var sheetKet = getKetidakhadiranSheet(ss);
      var kData = data.ketidakhadiranData || data;
      var newId = kData.id || ("KTH-" + Utilities.getUuid().substring(0, 8).toUpperCase());

      // PROSES SIMPAN BERKAS BUKTI KE GOOGLE DRIVE FOLDER: 1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt
      var suratBuktiUrl = "";
      var fileObj = kData.fileData || data.fileData;
      var rawBase64 = "";
      var uploadName = kData.surat_bukti_name || (fileObj && fileObj.name) || "Surat_Keterangan.pdf";

      if (fileObj && fileObj.data) {
        rawBase64 = fileObj.data;
        if (fileObj.name) uploadName = fileObj.name;
      } else if (kData.surat_bukti_base64) {
        rawBase64 = kData.surat_bukti_base64;
      } else if (data.surat_bukti_base64) {
        rawBase64 = data.surat_bukti_base64;
      } else if (kData.surat_bukti_url && kData.surat_bukti_url.indexOf(";base64,") !== -1) {
        rawBase64 = kData.surat_bukti_url;
      }

      if (rawBase64) {
        try {
          var targetFolderId = "1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt";
          var targetFolder = null;
          try {
            targetFolder = DriveApp.getFolderById(targetFolderId);
          } catch (eF) {
            try {
              targetFolder = DriveApp.getRootFolder();
            } catch (eR) {
              targetFolder = null;
            }
          }

          var contentType = "application/pdf";
          var base64String = rawBase64;
          if (rawBase64.indexOf(";base64,") !== -1) {
            var parts = rawBase64.split(";base64,");
            contentType = parts[0].replace("data:", "") || "application/pdf";
            base64String = parts[1];
          }

          var decodedBytes = Utilities.base64Decode(base64String);
          var ext = ".pdf";
          if (contentType.indexOf("image/png") !== -1) ext = ".png";
          else if (contentType.indexOf("image/jpeg") !== -1) ext = ".jpg";
          else if (contentType.indexOf("image/") !== -1) ext = ".png";
          else if (uploadName.lastIndexOf(".") !== -1) ext = uploadName.substring(uploadName.lastIndexOf("."));

          var teacherNameClean = (kData.nama || "Guru").toString().replace(/[^a-zA-Z0-9]/g, "_");
          var cleanFileName = "Bukti_" + teacherNameClean + "_" + Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss") + ext;
          var blob = Utilities.newBlob(decodedBytes, contentType, cleanFileName);

          var createdFile = null;

          // Metode 1: Coba simpan ke targetFolder
          if (targetFolder) {
            try {
              createdFile = targetFolder.createFile(blob);
            } catch (eFolderApp) {
              Logger.log("Notice folder.createFile gagal, beralih ke DriveApp.createFile: " + eFolderApp.toString());
            }
          }

          // Metode 2: Fallback ke DriveApp.createFile (Persis seperti skrip Perangkat Pembelajaran baris 347-355)
          if (!createdFile) {
            try {
              createdFile = DriveApp.createFile(blob);
              if (targetFolder) {
                try {
                  targetFolder.addFile(createdFile);
                  DriveApp.getRootFolder().removeFile(createdFile);
                } catch (eMove) {
                  Logger.log("Notice moving to targetFolder: " + eMove.toString());
                }
              }
            } catch (eRootApp) {
              Logger.log("Notice DriveApp.createFile: " + eRootApp.toString());
            }
          }

          if (createdFile) {
            try {
              createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
            } catch (eShare) {}
            suratBuktiUrl = "https://drive.google.com/open?id=" + createdFile.getId();
          } else {
            // Metode 3: Fallback ke link folder agar tidak pernah menampilkan pesan error di spreadsheet
            suratBuktiUrl = "https://drive.google.com/drive/folders/" + targetFolderId;
          }
        } catch (eUpload) {
          suratBuktiUrl = "https://drive.google.com/drive/folders/1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt";
        }
      } else if (kData.surat_bukti_url && kData.surat_bukti_url.indexOf("http") === 0) {
        suratBuktiUrl = kData.surat_bukti_url;
      }

      sheetKet.appendRow([
        newId,
        kData.nip || "",
        kData.nama || "",
        kData.mapel || "",
        kData.tanggal_awal || "",
        kData.tanggal_akhir || kData.tanggal_awal || "",
        kData.jenis || "Izin",
        kData.keterangan || "",
        kData.inval_guru || "",
        kData.kelas_terdampak || "",
        suratBuktiUrl,
        kData.status || "Disetujui",
        kData.catatan_admin || "",
        kData.created_at || timestamp,
        kData.ada_surat || (suratBuktiUrl ? "Ada Surat" : "Tidak Ada")
      ]);
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Catatan ketidakhadiran berhasil ditambahkan ke spreadsheet penilaian!",
        id: newId,
        fileUrl: suratBuktiUrl
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "updateKetidakhadiran") {
      var sheetKet = getKetidakhadiranSheet(ss);
      var kData = data.ketidakhadiranData || data;
      var rows = sheetKet.getDataRange().getValues();
      for (var r = 1; r < rows.length; r++) {
        if (String(rows[r][0]).trim() === String(kData.id).trim() || (kData.rowIndex && kData.rowIndex === r + 1)) {
          if (kData.tanggal_awal) sheetKet.getRange(r + 1, 5).setValue(kData.tanggal_awal);
          if (kData.tanggal_akhir) sheetKet.getRange(r + 1, 6).setValue(kData.tanggal_akhir);
          if (kData.jenis) sheetKet.getRange(r + 1, 7).setValue(kData.jenis);
          if (kData.keterangan) sheetKet.getRange(r + 1, 8).setValue(kData.keterangan);
          if (kData.inval_guru !== undefined) sheetKet.getRange(r + 1, 9).setValue(kData.inval_guru);
          if (kData.kelas_terdampak !== undefined) sheetKet.getRange(r + 1, 10).setValue(kData.kelas_terdampak);
          if (kData.surat_bukti_url !== undefined) sheetKet.getRange(r + 1, 11).setValue(kData.surat_bukti_url);
          if (kData.status) sheetKet.getRange(r + 1, 12).setValue(kData.status);
          if (kData.catatan_admin !== undefined) sheetKet.getRange(r + 1, 13).setValue(kData.catatan_admin);
          if (kData.ada_surat !== undefined) sheetKet.getRange(r + 1, 15).setValue(kData.ada_surat);
          return ContentService.createTextOutput(JSON.stringify({
            success: true,
            message: "Status dan data ketidakhadiran berhasil diperbarui!"
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "Data ketidakhadiran tidak ditemukan."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteKetidakhadiran") {
      var sheetKet = getKetidakhadiranSheet(ss);
      var idToDelete = data.id;
      var rowIdx = data.rowIndex;
      if (rowIdx && rowIdx > 1) {
        sheetKet.deleteRow(rowIdx);
        return ContentService.createTextOutput(JSON.stringify({
          success: true,
          message: "Baris ketidakhadiran berhasil dihapus!"
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var rows = sheetKet.getDataRange().getValues();
      for (var r = rows.length - 1; r >= 1; r--) {
        if (String(rows[r][0]).trim() === String(idToDelete).trim()) {
          sheetKet.deleteRow(r + 1);
          return ContentService.createTextOutput(JSON.stringify({
            success: true,
            message: "Catatan ketidakhadiran berhasil dihapus!"
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "ID ketidakhadiran tidak ditemukan."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 7: UPLOAD BERKAS BUKTI SURAT KETERANGAN KE GOOGLE DRIVE
    // Target Folder: 1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt
    // =========================================================================
    if (action === "uploadBuktiKetidakhadiran" || action === "uploadBukti") {
      var fileData = data.fileData;
      if (!fileData || !fileData.data) {
        return ContentService.createTextOutput(JSON.stringify({
          success: false,
          error: "Data file bukti kosong atau tidak terbaca."
        })).setMimeType(ContentService.MimeType.JSON);
      }
      var targetFolderId = (data.folder_id || "1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt").toString().trim();
      var folder = null;
      try {
        folder = DriveApp.getFolderById(targetFolderId);
      } catch (eF) {
        folder = DriveApp.getRootFolder();
      }

      var rawData = fileData.data;
      var contentType = "application/pdf";
      var base64String = rawData;
      if (rawData.indexOf(";base64,") !== -1) {
        var parts = rawData.split(";base64,");
        contentType = parts[0].replace("data:", "") || "application/pdf";
        base64String = parts[1];
      }

      var decodedBytes = Utilities.base64Decode(base64String);
      var originalName = fileData.name || "Surat_Keterangan.pdf";
      var ext = ".pdf";
      if (originalName.lastIndexOf(".") !== -1) {
        ext = originalName.substring(originalName.lastIndexOf("."));
      }
      var teacherNameClean = (data.nama || "Guru").toString().replace(/[^a-zA-Z0-9]/g, "_");
      var cleanFileName = "Bukti_" + teacherNameClean + "_" + Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss") + ext;
      var blob = Utilities.newBlob(decodedBytes, contentType, cleanFileName);

      var createdFile = folder ? folder.createFile(blob) : DriveApp.createFile(blob);
      try {
        createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (eShare) {}

      var fileUrl = createdFile.getUrl();
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Berkas surat bukti berhasil disimpan ke Google Drive (Folder: " + targetFolderId + ")!",
        fileUrl: fileUrl,
        fileId: createdFile.getId(),
        fileName: cleanFileName
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 8: SIMPAN RIWAYAT ANALISIS AI PKG (5 PAKAR)
    // =========================================================================
    if (action === "saveAiPkg") {
      var sheetAi = getAiPkgSheet(ss);
      var tAjaranAi = data.tahun_ajaran || "2026/2027";
      var semAi = data.semester || "Semester 1";
      var aiItems = Array.isArray(data.items) ? data.items : (data.nip ? [data] : []);
      var existingAiRows = sheetAi.getDataRange().getValues();
      var savedAiCount = 0;

      for (var aiIdx = 0; aiIdx < aiItems.length; aiIdx++) {
        var itAi = aiItems[aiIdx];
        var nipAi = String(itAi.nip || "");
        if (!nipAi) continue;
        var pakarArr = Array.isArray(itAi.pakar) ? itAi.pakar : [];
        var getPakarScore = function(id) {
          for (var p = 0; p < pakarArr.length; p++) {
            if (pakarArr[p].id === id) return Number(pakarArr[p].skor || 0);
          }
          return 0;
        };

        var rowAi = [
          timestamp,
          String(itAi.tahun_ajaran || tAjaranAi),
          String(itAi.semester || semAi),
          nipAi,
          String(itAi.nama || ""),
          String(itAi.mapel || "Guru"),
          Number(itAi.skorAkhirTertimbang || 0),
          String(itAi.predikat || "C"),
          getPakarScore("pedagogik"),
          getPakarScore("hrd"),
          getPakarScore("psikolog"),
          getPakarScore("karakter"),
          getPakarScore("edtech"),
          String(itAi.ringkasanEksekutif || ""),
          Array.isArray(itAi.kekuatanUtama) ? itAi.kekuatanUtama.join(" | ") : "",
          Array.isArray(itAi.areaPerbaikan) ? itAi.areaPerbaikan.join(" | ") : "",
          Array.isArray(itAi.rekomendasiTindakLanjut) ? itAi.rekomendasiTindakLanjut.join(" | ") : "",
          String(itAi.extraNotes || ""),
          JSON.stringify(itAi)
        ];

        var foundAiRow = -1;
        for (var exIdx = 1; exIdx < existingAiRows.length; exIdx++) {
          if (
            String(existingAiRows[exIdx][1]) === String(itAi.tahun_ajaran || tAjaranAi) &&
            String(existingAiRows[exIdx][2]) === String(itAi.semester || semAi) &&
            String(existingAiRows[exIdx][3]) === nipAi
          ) {
            foundAiRow = exIdx + 1;
            break;
          }
        }

        if (foundAiRow > 0) {
          sheetAi.getRange(foundAiRow, 1, 1, rowAi.length).setValues([rowAi]);
        } else {
          sheetAi.appendRow(rowAi);
          existingAiRows.push(rowAi);
        }
        savedAiCount++;
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Berhasil menyimpan " + savedAiCount + " riwayat Analisis AI PKG ke Google Sheets!",
        count: savedAiCount
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 9: SIMPAN & HAPUS NILAI RATA-RATA MURID (KELAS 7-9, SEM 1 & 2)
    // =========================================================================
    if (action === "saveNilaiMurid") {
      var sheetNilai = getNilaiMuridSheet(ss);
      var nData = data.record || data;
      var tAjaranN = String(nData.tahun_ajaran || "2026/2027").trim();
      var nipN = String(nData.nip || "").trim();
      var namaN = String(nData.nama || "").trim();
      var mapelN = String(nData.mapel || "Guru Mapel").trim();
      var recId = String(nData.id || ("NRM-" + tAjaranN.replace(/[^0-9]/g, "") + "-" + nipN.replace(/[^a-zA-Z0-9]/g, "_") + "-" + mapelN.replace(/[^a-zA-Z0-9]/g, "_")));

      var toCellNum = function(v) {
        if (v === null || v === undefined || v === "") return "";
        var parsed = Number(v);
        return isFinite(parsed) ? Math.round(parsed * 100) / 100 : "";
      };

      var k7s1 = toCellNum(nData.k7_s1);
      var k7s2 = toCellNum(nData.k7_s2);
      var k8s1 = toCellNum(nData.k8_s1);
      var k8s2 = toCellNum(nData.k8_s2);
      var k9s1 = toCellNum(nData.k9_s1);
      var k9s2 = toCellNum(nData.k9_s2);

      var avgArr = function(vals) {
        var nums = vals.filter(function(x) { return x !== "" && typeof x === "number" && isFinite(x); });
        if (nums.length === 0) return 0;
        var sumN = nums.reduce(function(a, b) { return a + b; }, 0);
        return Math.round((sumN / nums.length) * 10) / 10;
      };

      var rataS1 = avgArr([k7s1, k8s1, k9s1]);
      var rataS2 = avgArr([k7s2, k8s2, k9s2]);
      var rataTot = avgArr([k7s1, k7s2, k8s1, k8s2, k9s1, k9s2]);
      var catatanN = String(nData.catatan || "");
      var penginputN = String(nData.updated_by || "Admin");

      var rowsN = sheetNilai.getDataRange().getValues();
      var foundRowN = -1;
      for (var nr = 1; nr < rowsN.length; nr++) {
        if (
          String(rowsN[nr][0]).trim() === recId ||
          (String(rowsN[nr][2]).trim() === tAjaranN &&
            String(rowsN[nr][3]).trim() === nipN &&
            String(rowsN[nr][5]).trim().toLowerCase() === mapelN.toLowerCase())
        ) {
          foundRowN = nr + 1;
          break;
        }
      }

      var rowValuesN = [
        recId, timestamp, tAjaranN, nipN, namaN, mapelN,
        k7s1, k7s2, k8s1, k8s2, k9s1, k9s2,
        rataS1, rataS2, rataTot, catatanN, penginputN
      ];
      if (foundRowN > 0) {
        sheetNilai.getRange(foundRowN, 1, 1, rowValuesN.length).setValues([rowValuesN]);
      } else {
        sheetNilai.appendRow(rowValuesN);
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Nilai rata-rata murid (" + mapelN + " - " + namaN + ") berhasil disimpan!",
        id: recId
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "deleteNilaiMurid") {
      var sheetNilaiDel = getNilaiMuridSheet(ss);
      var targetIdN = String(data.id || "").trim();
      var rowsND = sheetNilaiDel.getDataRange().getValues();
      for (var dr = rowsND.length - 1; dr >= 1; dr--) {
        if (String(rowsND[dr][0]).trim() === targetIdN) {
          sheetNilaiDel.deleteRow(dr + 1);
          return ContentService.createTextOutput(JSON.stringify({
            success: true,
            message: "Data nilai rata-rata murid berhasil dihapus!"
          })).setMimeType(ContentService.MimeType.JSON);
        }
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "ID nilai rata-rata murid tidak ditemukan."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // ACTION 10: SIMPAN REKOMENDASI PROGRAM PENGEMBANGAN GURU (5 PAKAR)
    // =========================================================================
    if (action === "saveRekomendasiPkg") {
      var sheetRec = getRekomendasiSheet(ss);
      var plan = data.plan || data;
      var taRec = String(plan.tahun_ajaran || "2026/2027").trim();
      var semRec = String(plan.semester || "Semua Semester").trim();
      var progs = Array.isArray(plan.programRekomendasi) ? plan.programRekomendasi : [];
      var ringkasList = [];
      for (var rp = 0; rp < progs.length; rp++) {
        var pr = progs[rp];
        ringkasList.push(
          (rp + 1) + ". [" + String(pr.jenis || "Program") + " | " + String(pr.prioritas || "Sedang") + " | " + String(pr.status || "Direncanakan") + "] " + String(pr.judul || "")
        );
      }

      var planToStore = {};
      for (var pk in plan) {
        if (plan.hasOwnProperty(pk)) planToStore[pk] = plan[pk];
      }
      planToStore.syncedToGas = true;

      var rowRec = [
        timestamp,
        taRec,
        semRec,
        Number(plan.totalTeachersEvaluated || 0),
        Number(plan.avgTotalScore || 0),
        progs.length,
        String(plan.ringkasanStrategis || ""),
        ringkasList.join("\\n"),
        String(plan.focusNotes || ""),
        String(data.updated_by || plan.updatedBy || "Admin"),
        JSON.stringify(planToStore)
      ];

      var existingRecRows = sheetRec.getDataRange().getValues();
      var foundRecRow = -1;
      for (var rr = 1; rr < existingRecRows.length; rr++) {
        if (
          String(existingRecRows[rr][1]).trim() === taRec &&
          String(existingRecRows[rr][2]).trim() === semRec
        ) {
          foundRecRow = rr + 1;
          break;
        }
      }

      if (foundRecRow > 0) {
        sheetRec.getRange(foundRecRow, 1, 1, rowRec.length).setValues([rowRec]);
      } else {
        sheetRec.appendRow(rowRec);
      }

      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Rekomendasi program pengembangan guru (" + taRec + " - " + semRec + ") berhasil disimpan ke Sheet Rekomendasi_PKG!",
        count: progs.length
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: "Aksi tidak dikenali: " + action
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  try {
    var ss = getSpreadsheet();
    var paramAction = (e && e.parameter && e.parameter.action) ? e.parameter.action : "";

    // Pilihan aksi inisialisasi via GET
    if (paramAction === "initSheets") {
      initAllSheets(ss);
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        message: "Seluruh 9 sheet database Penilaian Kinerja, Presensi, Nilai Mapel & Rekomendasi PKG berhasil diinisialisasi!"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Fast path: baca HANYA sheet Ketidakhadiran tanpa membuka 5 sheet lainnya
    if (paramAction === "getKetidakhadiran") {
      var sheetKetFast = getKetidakhadiranSheet(ss);
      var rowsKFast = sheetKetFast.getDataRange().getValues();
      var dataKetFast = [];
      for (var kf = 1; kf < rowsKFast.length; kf++) {
        var rKF = rowsKFast[kf];
        if (!rKF[0] && !rKF[1]) continue;
        dataKetFast.push({
          id: String(rKF[0] || ("KTH-" + kf)),
          rowIndex: kf + 1,
          nip: String(rKF[1] || ""),
          nama: String(rKF[2] || ""),
          mapel: String(rKF[3] || ""),
          tanggal_awal: rKF[4] instanceof Date ? Utilities.formatDate(rKF[4], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(rKF[4] || ""),
          tanggal_akhir: rKF[5] instanceof Date ? Utilities.formatDate(rKF[5], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(rKF[5] || ""),
          jenis: String(rKF[6] || "Izin"),
          keterangan: String(rKF[7] || ""),
          inval_guru: String(rKF[8] || ""),
          kelas_terdampak: String(rKF[9] || ""),
          surat_bukti_url: String(rKF[10] || ""),
          status: String(rKF[11] || "Disetujui"),
          catatan_admin: String(rKF[12] || ""),
          created_at: String(rKF[13] || ""),
          ada_surat: String(rKF[14] || (rKF[10] ? "Ada Surat" : "Tidak Ada"))
        });
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: dataKetFast
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 1. Data Penilaian Rekan (deduplikasi menjaga entri terbaru per pasangan penilai->target)
    var sheetPenilaian = getPenilaianSheet(ss);
    var rowsP = sheetPenilaian.getDataRange().getValues();
    var dataPenilaian = [];
    var seenPenilaianMap = {};
    for (var i = 1; i < rowsP.length; i++) {
      var row = rowsP[i];
      if (!row[0] && !row[6]) continue;
      var roleParsed = String(row[3]).toLowerCase().indexOf("kepala") >= 0 ? "kepala_sekolah" : "guru";
      var taParsed = String(row[1]).trim();
      var semParsed = String(row[2]).trim();
      var penilaiNipParsed = String(row[4]).trim();
      var targetNipParsed = String(row[6]).trim();
      var p1Val = Number(row[8]) || 0;
      var p2Val = Number(row[9]) || 0;
      var p3Val = Number(row[10]) || 0;
      var p4Val = Number(row[11]) || 0;
      var p5Val = Number(row[12]) || 0;
      var p6Val = Number(row[13]) || 0;
      var p7Val = Number(row[14]) || 0;
      var p8Val = Number(row[15]) || 0;
      var rataComputed = calcAvgFilled([p1Val, p2Val, p3Val, p4Val, p5Val, p6Val, p7Val, p8Val]);
      var tglParsed = "";
      if (row[0] instanceof Date) {
        tglParsed = Utilities.formatDate(row[0], "Asia/Jakarta", "yyyy-MM-dd");
      } else {
        tglParsed = String(row[0] || "").split(" ")[0] || "";
      }
      var objP = {
        id: "GAS-" + i,
        tanggal: tglParsed,
        tahun_ajaran: taParsed,
        semester: semParsed,
        penilai_role: roleParsed,
        penilai_nip: penilaiNipParsed,
        penilai_nama: String(row[5]),
        target_nip: targetNipParsed,
        target_nama: String(row[7]),
        scores: {
          komunikasi_pimpinan: p1Val,
          komunikasi_siswa: p2Val,
          komunikasi_ortu: p3Val,
          komunikasi_sejawat: p4Val,
          seragam: p5Val,
          adab_pakaian: p6Val,
          ketaatan_tugas: p7Val,
          dandanan: p8Val
        },
        rata_rata: rataComputed > 0 ? rataComputed : (Number(row[16]) || 0),
        catatan: String(row[17] || "")
      };
      var pKeyParsed = normNip(penilaiNipParsed) || String(row[5] || "").trim().toLowerCase();
      var tKeyParsed = normNip(targetNipParsed) || String(row[7] || "").trim().toLowerCase();
      if (pKeyParsed && tKeyParsed) {
        var dedupKey = [
          pKeyParsed,
          tKeyParsed,
          roleParsed,
          taParsed,
          semParsed.toLowerCase()
        ].join("|");
        if (seenPenilaianMap.hasOwnProperty(dedupKey)) {
          dataPenilaian[seenPenilaianMap[dedupKey]] = objP;
        } else {
          seenPenilaianMap[dedupKey] = dataPenilaian.length;
          dataPenilaian.push(objP);
        }
      } else {
        dataPenilaian.push(objP);
      }
    }

    // 2. Data Supervisi
    var sheetSup = getSupervisiSheet(ss);
    var rowsS = sheetSup.getDataRange().getValues();
    var dataSupervisi = [];
    for (var s = 1; s < rowsS.length; s++) {
      var rS = rowsS[s];
      if (!rS[3]) continue;
      dataSupervisi.push({
        target_nip: String(rS[3]),
        target_nama: String(rS[4]),
        tahun_ajaran: String(rS[1]),
        semester: String(rS[2]),
        kbm: Number(rS[5]) || 0,
        administrasi: Number(rS[6]) || 0,
        catatan: String(rS[8] || ""),
        updated_by: String(rS[9] || "")
      });
    }

    // 3. Data Absensi
    var sheetAbs = getAbsensiSheet(ss);
    var rowsA = sheetAbs.getDataRange().getValues();
    var dataAbsensi = [];
    for (var a = 1; a < rowsA.length; a++) {
      var rA = rowsA[a];
      if (!rA[3]) continue;
      dataAbsensi.push({
        target_nip: String(rA[3]),
        target_nama: String(rA[4]),
        tahun_ajaran: String(rA[1]),
        semester: String(rA[2]),
        kehadiran: Number(rA[5]) || 0,
        keterlambatan: Number(rA[6]) || 0,
        kepulangan: Number(rA[7]) || 0,
        doa_bersama: Number(rA[8]) || 0,
        share_eflayer: Number(rA[9]) || 0,
        catatan: String(rA[11] || ""),
        updated_by: String(rA[12] || "")
      });
    }

    // 4. Data Kegiatan Yayasan
    var sheetYay = getYayasanSheet(ss);
    var rowsY = sheetYay.getDataRange().getValues();
    var dataYayasan = [];
    for (var y = 1; y < rowsY.length; y++) {
      var rY = rowsY[y];
      if (!rY[3]) continue;
      dataYayasan.push({
        target_nip: String(rY[3]),
        target_nama: String(rY[4]),
        tahun_ajaran: String(rY[1]),
        semester: String(rY[2]),
        milad: Number(rY[5]) || 0,
        talim: Number(rY[6]) || 0,
        sosialisasi: Number(rY[7]) || 0,
        catatan: String(rY[9] || ""),
        updated_by: String(rY[10] || "")
      });
    }

    // 5. Data Rapor Diktendik
    var sheetRapor = getRaporSheet(ss);
    var rowsR = sheetRapor.getDataRange().getValues();
    var dataRapor = [];
    for (var r = 1; r < rowsR.length; r++) {
      var rR = rowsR[r];
      if (!rR[4]) continue;
      dataRapor.push({
        timestamp: String(rR[0]),
        tahun_ajaran: String(rR[1]),
        semester: String(rR[2]),
        no: Number(rR[3]) || r,
        nip: String(rR[4]),
        nama: String(rR[5]),
        mapel: String(rR[6] || ""),
        supervisi_kbm: Number(rR[7]) || 0,
        supervisi_adm: Number(rR[8]) || 0,
        supervisi_rata: Number(rR[9]) || 0,
        absensi_hadir: Number(rR[10]) || 0,
        absensi_lambat: Number(rR[11]) || 0,
        absensi_pulang: Number(rR[12]) || 0,
        absensi_doa: Number(rR[13]) || 0,
        absensi_flyer: Number(rR[14]) || 0,
        absensi_rata: Number(rR[15]) || 0,
        yayasan_milad: Number(rR[16]) || 0,
        yayasan_talim: Number(rR[17]) || 0,
        yayasan_sosial: Number(rR[18]) || 0,
        yayasan_rata: Number(rR[19]) || 0,
        adab_rata: Number(rR[20]) || 0,
        rater_count: Number(rR[21]) || 0,
        total_jumlah: Number(rR[22]) || 0,
        nilai_akhir: Number(rR[23]) || 0,
        kategori: String(rR[24] || "D"),
        label_predikat: String(rR[25] || ""),
        catatan: String(rR[26] || "")
      });
    }

    // 6. Data Ketidakhadiran
    var sheetKet = getKetidakhadiranSheet(ss);
    var rowsK = sheetKet.getDataRange().getValues();
    var dataKetidakhadiran = [];
    for (var k = 1; k < rowsK.length; k++) {
      var rK = rowsK[k];
      if (!rK[0] && !rK[1]) continue;
      dataKetidakhadiran.push({
        id: String(rK[0] || ("KTH-" + k)),
        rowIndex: k + 1,
        nip: String(rK[1] || ""),
        nama: String(rK[2] || ""),
        mapel: String(rK[3] || ""),
        tanggal_awal: rK[4] instanceof Date ? Utilities.formatDate(rK[4], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(rK[4] || ""),
        tanggal_akhir: rK[5] instanceof Date ? Utilities.formatDate(rK[5], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(rK[5] || ""),
        jenis: String(rK[6] || "Izin"),
        keterangan: String(rK[7] || ""),
        inval_guru: String(rK[8] || ""),
        kelas_terdampak: String(rK[9] || ""),
        surat_bukti_url: String(rK[10] || ""),
        status: String(rK[11] || "Disetujui"),
        catatan_admin: String(rK[12] || ""),
        created_at: String(rK[13] || ""),
        ada_surat: String(rK[14] || (rK[10] ? "Ada Surat" : "Tidak Ada"))
      });
    }

    if (paramAction === "getKetidakhadiran") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: dataKetidakhadiran
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 7. Data Riwayat Analisis AI PKG
    var sheetAiPkg = getAiPkgSheet(ss);
    var rowsAi = sheetAiPkg.getDataRange().getValues();
    var dataAiPkg = [];
    for (var aiR = 1; aiR < rowsAi.length; aiR++) {
      var rAi = rowsAi[aiR];
      if (!rAi[3]) continue;
      if (rAi[18]) {
        try {
          var parsedPayload = JSON.parse(String(rAi[18]));
          if (parsedPayload && parsedPayload.nip) {
            parsedPayload.syncedToGas = true;
            dataAiPkg.push(parsedPayload);
            continue;
          }
        } catch (eParseAi) {}
      }
      dataAiPkg.push({
        nip: String(rAi[3] || ""),
        nama: String(rAi[4] || ""),
        mapel: String(rAi[5] || ""),
        tahun_ajaran: String(rAi[1] || "2026/2027"),
        semester: String(rAi[2] || "Semester 1"),
        skorAkhirTertimbang: Number(rAi[6]) || 0,
        predikat: String(rAi[7] || "C"),
        predikatLabel: String(rAi[7] || "C"),
        ringkasanEksekutif: String(rAi[13] || ""),
        kekuatanUtama: String(rAi[14] || "").split(" | ").filter(Boolean),
        areaPerbaikan: String(rAi[15] || "").split(" | ").filter(Boolean),
        rekomendasiTindakLanjut: String(rAi[16] || "").split(" | ").filter(Boolean),
        extraNotes: String(rAi[17] || ""),
        pakar: [],
        analyzedAt: String(rAi[0] || ""),
        syncedToGas: true
      });
    }

    // 8. Data Nilai Rata-rata Murid
    var sheetNilai = getNilaiMuridSheet(ss);
    var rowsN = sheetNilai.getDataRange().getValues();
    var dataNilaiMurid = [];
    var toNumOrNull = function(val) {
      if (val === "" || val === null || val === undefined) return null;
      var num = Number(val);
      return isFinite(num) ? Math.round(num * 100) / 100 : null;
    };
    for (var ni = 1; ni < rowsN.length; ni++) {
      var rN = rowsN[ni];
      if (!rN[0] && !rN[3]) continue;
      dataNilaiMurid.push({
        id: String(rN[0] || ("NRM-" + ni)),
        updated_at: String(rN[1] || "").split(" ")[0],
        tahun_ajaran: String(rN[2] || "2026/2027"),
        nip: String(rN[3] || ""),
        nama: String(rN[4] || ""),
        mapel: String(rN[5] || ""),
        k7_s1: toNumOrNull(rN[6]),
        k7_s2: toNumOrNull(rN[7]),
        k8_s1: toNumOrNull(rN[8]),
        k8_s2: toNumOrNull(rN[9]),
        k9_s1: toNumOrNull(rN[10]),
        k9_s2: toNumOrNull(rN[11]),
        rata_s1: Number(rN[12]) || 0,
        rata_s2: Number(rN[13]) || 0,
        rata_total: Number(rN[14]) || 0,
        catatan: String(rN[15] || ""),
        updated_by: String(rN[16] || "")
      });
    }

    if (paramAction === "getNilaiMurid") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: dataNilaiMurid
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // 9. Data Rekomendasi Program Pengembangan Guru (5 Pakar)
    var sheetRecGet = getRekomendasiSheet(ss);
    var rowsRec = sheetRecGet.getDataRange().getValues();
    var dataRekomendasiPkg = [];
    for (var ri = 1; ri < rowsRec.length; ri++) {
      var rRec = rowsRec[ri];
      if (!rRec[1] && !rRec[10]) continue;
      if (rRec[10]) {
        try {
          var parsedPlan = JSON.parse(String(rRec[10]));
          if (parsedPlan && parsedPlan.tahun_ajaran) {
            parsedPlan.syncedToGas = true;
            dataRekomendasiPkg.push(parsedPlan);
            continue;
          }
        } catch (eParseRec) {}
      }
      dataRekomendasiPkg.push({
        tahun_ajaran: String(rRec[1] || "2026/2027"),
        semester: String(rRec[2] || "Semua Semester"),
        totalTeachersEvaluated: Number(rRec[3]) || 0,
        avgTotalScore: Number(rRec[4]) || 0,
        dimensionAverages: [],
        ringkasanStrategis: String(rRec[6] || ""),
        programRekomendasi: [],
        focusNotes: String(rRec[8] || ""),
        updatedBy: String(rRec[9] || ""),
        generatedAt: String(rRec[0] || ""),
        syncedToGas: true
      });
    }

    if (paramAction === "getRekomendasiPkg") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: dataRekomendasiPkg
      })).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      message: "Data Penilaian Kinerja Diktendik berhasil dimuat",
      count: dataPenilaian.length,
      data: dataPenilaian,
      supervisi: dataSupervisi,
      absensi: dataAbsensi,
      yayasan: dataYayasan,
      rapor: dataRapor,
      ketidakhadiran: dataKetidakhadiran,
      ai_pkg: dataAiPkg,
      nilai_murid: dataNilaiMurid,
      rekomendasi_pkg: dataRekomendasiPkg
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
`;

const STORAGE_KEY = 'portal_guru_penilaian_antar_rekan_v2_clean';
const SUPERVISI_STORAGE_KEY = 'portal_guru_supervisi_records_clean';
const ABSENSI_STORAGE_KEY = 'portal_guru_absensi_records_clean';
const YAYASAN_STORAGE_KEY = 'portal_guru_yayasan_records_clean';
const AI_PKG_STORAGE_KEY = 'portal_guru_ai_pkg_records_v1';
const NILAI_MURID_STORAGE_KEY = 'portal_guru_nilai_rata_murid_v1';
const PKG_RECOMMENDATION_STORAGE_KEY = 'portal_guru_pkg_recommendation_v1';

export type RecommendationProgramType =
  | 'Seminar'
  | 'Workshop'
  | 'Pelatihan / IHT'
  | 'Coaching / Mentoring'
  | 'Supervisi Kolaboratif'
  | 'Program Karakter';

export type RecommendationPriority = 'Tinggi' | 'Sedang' | 'Pengayaan';
export type RecommendationStatus = 'Direncanakan' | 'Dijadwalkan' | 'Terlaksana';

export interface PkgRecommendationProgram {
  id: string;
  judul: string;
  jenis: RecommendationProgramType;
  prioritas: RecommendationPriority;
  dimensiTerkait: string;
  latarBelakang: string;
  materiUtama: string[];
  sasaranGuru: string[];
  narasumberSaran: string;
  jadwalSaran: string;
  indikatorKeberhasilan: string;
  status: RecommendationStatus;
  catatanTindakLanjut?: string;
}

export interface PkgSchoolRecommendationPlan {
  tahun_ajaran: string;
  semester: string;
  totalTeachersEvaluated: number;
  avgTotalScore: number;
  dimensionAverages: Array<{
    id: string;
    nama: string;
    bobot: number;
    avgScore: number;
  }>;
  ringkasanStrategis: string;
  programRekomendasi: PkgRecommendationProgram[];
  focusNotes?: string;
  generatedAt: string;
  updatedBy?: string;
  syncedToGas?: boolean;
}

export interface PkgNilaiMuridBridgeSummary {
  periodMode: 'calendar' | 'academic' | 'semester';
  periodLabel: string;
  firstHalfLabel: string;
  secondHalfLabel: string;
  firstHalfGrades: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
  secondHalfGrades: { k7: number | null; k8: number | null; k9: number | null; rataRata: number };
  overallRataRata: number;
  filledCount: number;
  mapelList: string[];
  catatanList: string[];
}

export interface PkgKetidakhadiranDetailItem {
  tanggal: string;
  hari: number;
  jenis: string;
  keterangan: string;
  status: string;
  adaSurat: string;
  invalGuru?: string;
  catatanAdmin?: string;
}

export interface PkgPiketDetailItem {
  tanggal: string;
  hari: string;
  jam: string;
  statusLabel: string;
  isOnTime: boolean;
}

export interface PkgPiketSummary {
  periodLabel: string;
  totalSessions: number;
  uniqueWeeks: number;
  completedWeeks: number;
  uncompletedLateWeeks: number;
  onTimeCount: number;
  lebihAwalCount: number;
  tepatWaktuCount: number;
  lateCount: number;
  onTimeRate: number;
  piketScore: number;
  recentDetails: PkgPiketDetailItem[];
}

export interface PkgKetidakhadiranSummary {
  periodLabel: string;
  totalRecords: number;
  totalDays: number;
  nonTugasDays: number;
  rejectedCount: number;
  adaSuratCount: number;
  tanpaSuratCount: number;
  withInvalCount: number;
  byJenis: {
    sakit: { count: number; days: number };
    izin: { count: number; days: number };
    cuti: { count: number; days: number };
    dinasLuar: { count: number; days: number };
    lainnya: { count: number; days: number };
  };
  details: PkgKetidakhadiranDetailItem[];
}

class PenilaianService {
  private items: PenilaianItem[] = [];
  private supervisiItems: SupervisiRecord[] = [];
  private absensiItems: AbsensiRecord[] = [];
  private yayasanItems: YayasanRecord[] = [];
  private aiPkgItems: AiPkgAnalysisRecord[] = [];
  private nilaiMuridItems: NilaiRataMuridRecord[] = [];
  private lastSyncedAt = 0;
  private lastSyncedUrl = '';
  private lastSyncedCount = 0;
  private inFlightSyncPromise: Promise<{ success: boolean; count: number; error?: string; fromCache?: boolean }> | null = null;
  private inFlightSyncUrl = '';
  private lastKetidakhadiranAt = 0;
  private lastKetidakhadiranUrl = '';
  private lastKetidakhadiranData: KetidakhadiranItem[] | null = null;
  private inFlightKetidakhadiranPromise: Promise<{ success: boolean; data: KetidakhadiranItem[]; message?: string }> | null = null;
  private inFlightKetidakhadiranUrl = '';

  constructor() {
    try {
      localStorage.removeItem('portal_guru_penilaian_antar_rekan_v1');
      localStorage.removeItem('portal_guru_penilaian_antar_rekan');
    } catch (e) {}
    this.items = this.loadFromStorage();
    this.supervisiItems = this.loadSupervisiFromStorage();
    this.absensiItems = this.loadAbsensiFromStorage();
    this.yayasanItems = this.loadYayasanFromStorage();
    this.aiPkgItems = this.loadAiPkgFromStorage();
    this.nilaiMuridItems = this.loadNilaiMuridFromStorage();
  }

  // Reliable check if a user is Headmaster (Kepala Sekolah)
  public isHeadmaster(user: User | null, config?: SchoolConfig): boolean {
    if (!user) return false;
    const name = (user.nama || '').toLowerCase().trim();
    const nip = (user.nip || '').trim();
    const role = (user.role || '').toLowerCase().trim();

    // Nilam Cahya is Wakil Kepala Sekolah / Tim Kurikulum (Tendik), NOT Kepala Sekolah
    if (name.includes('nilam') || nip === '03.18.10.49' || nip === '02.20.09.112') {
      return false;
    }

    // Bot admin account is not headmaster
    if (nip.toLowerCase() === 'admin' || name.includes('administrator sekolah')) {
      return false;
    }

    // Abu Haripin, M.Pd is the SOLE Kepala Sekolah of SMPIT Pondok Duta
    if (name.includes('abu haripin') || nip === '03.13.01.13') {
      return true;
    }

    if (role === 'kepala_sekolah' || role === 'kepala sekolah' || role === 'kepsek' || role === 'headmaster') {
      return true;
    }

    // Check config headmaster nip or nik (strictly not Nilam's NIP)
    if (config?.headmaster_nip && nip === config.headmaster_nip.trim() && nip !== '03.18.10.49') return true;
    if (config?.headmaster_nik && nip === config.headmaster_nik.trim() && nip !== '03.18.10.49') return true;

    return false;
  }

  private isSamePeriod(
    itemYear?: string,
    itemSem?: string,
    targetYear?: string,
    targetSem?: string
  ): boolean {
    if (targetYear && String(itemYear || '').trim() !== String(targetYear).trim()) {
      return false;
    }
    if (
      targetSem &&
      String(itemSem || '').trim().toLowerCase() !== String(targetSem).trim().toLowerCase()
    ) {
      return false;
    }
    return true;
  }

  private resolveTeacherRecord(
    teacherOrNip: User | string | null | undefined
  ): User | undefined {
    if (!teacherOrNip) return undefined;
    const users = dbService.getAllUsers();
    const matched = users.find((u) => {
      if (typeof teacherOrNip === 'string') {
        return isMatchingTeacherIdentity(teacherOrNip, u);
      }
      return (
        isMatchingTeacherIdentity(u.nip, teacherOrNip) ||
        isMatchingTeacherIdentity(teacherOrNip.nip, u) ||
        (teacherOrNip.id ? u.id === teacherOrNip.id : false)
      );
    });
    if (matched) {
      if (typeof teacherOrNip !== 'string' && teacherOrNip.nip_aliases?.length) {
        const mergedAliases = Array.from(
          new Set([...(matched.nip_aliases || []), ...teacherOrNip.nip_aliases])
        );
        return { ...matched, nip_aliases: mergedAliases };
      }
      return matched;
    }
    return typeof teacherOrNip === 'string' ? undefined : teacherOrNip;
  }

  private resolveCanonicalNip(rawNip?: string | null, teacherPool?: User[]): string {
    const norm = normalizePenilaianNip(rawNip);
    if (!norm) return '';
    const pool = teacherPool && teacherPool.length > 0 ? teacherPool : dbService.getAllUsers();
    const matched = pool.find((u) => isMatchingTeacherIdentity(norm, u));
    if (matched) return normalizePenilaianNip(matched.nip);
    const compact = norm.replace(/[.\-\s_]+/g, '');
    return compact.length >= 5 ? compact : norm;
  }

  private deduplicatePenilaianItems(
    list: PenilaianItem[],
    preferLaterIndex = true,
    teacherPool?: User[]
  ): PenilaianItem[] {
    const map = new Map<string, PenilaianItem>();
    for (const item of list) {
      if (!item || !item.target_nip || item.target_nip === 'admin') continue;
      if (item.id && (item.id.startsWith('PAR-0') || item.id.startsWith('PAR-KS-'))) continue;
      const canonicalPenilai = this.resolveCanonicalNip(item.penilai_nip, teacherPool);
      const canonicalTarget = this.resolveCanonicalNip(item.target_nip, teacherPool);
      if (!canonicalPenilai || !canonicalTarget) continue;
      const key = [
        canonicalPenilai,
        canonicalTarget,
        item.penilai_role,
        String(item.tahun_ajaran || '').trim(),
        String(item.semester || '').trim().toLowerCase(),
      ].join('|');

      const existing = map.get(key);
      if (!existing) {
        map.set(key, item);
      } else if (preferLaterIndex) {
        map.set(key, item);
      } else {
        const existingDate = String(existing.tanggal || '');
        const incomingDate = String(item.tanggal || '');
        if (incomingDate > existingDate) {
          map.set(key, item);
        }
      }
    }
    return Array.from(map.values());
  }

  private loadFromStorage(): PenilaianItem[] {
    try {
      localStorage.removeItem('portal_guru_penilaian_antar_rekan_v1');
      localStorage.removeItem('portal_guru_penilaian_antar_rekan');
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return this.deduplicatePenilaianItems(parsed, false);
        }
      }
    } catch (e) {
      console.warn('Failed reading penilaian from storage:', e);
    }

    // Pure clean zero state - all data is sourced directly from spreadsheet
    return [];
  }

  private saveToStorage(list: PenilaianItem[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn('Failed saving penilaian to storage:', e);
    }
  }

  private loadSupervisiFromStorage(): SupervisiRecord[] {
    try {
      const saved = localStorage.getItem(SUPERVISI_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  private saveSupervisiToStorage(list: SupervisiRecord[]): void {
    try {
      localStorage.setItem(SUPERVISI_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  private loadAbsensiFromStorage(): AbsensiRecord[] {
    try {
      const saved = localStorage.getItem(ABSENSI_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  private saveAbsensiToStorage(list: AbsensiRecord[]): void {
    try {
      localStorage.setItem(ABSENSI_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  private loadYayasanFromStorage(): YayasanRecord[] {
    try {
      const saved = localStorage.getItem(YAYASAN_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  private saveYayasanToStorage(list: YayasanRecord[]): void {
    try {
      localStorage.setItem(YAYASAN_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  public getAll(): PenilaianItem[] {
    return [...this.items];
  }

  // Save assessment locally AND post to Google Apps Script in background
  public async saveAssessment(
    payload: Omit<PenilaianItem, 'id' | 'tanggal' | 'rata_rata'>,
    appsScriptUrl?: string
  ): Promise<PenilaianItem> {
    const scoreValues = Object.values(payload.scores);
    const rata_rata = calculateAverageFilledScores(scoreValues);

    const payloadPenilaiCanon = this.resolveCanonicalNip(payload.penilai_nip);
    const payloadTargetCanon = this.resolveCanonicalNip(payload.target_nip);

    const existingMatches = this.items.filter(
      (item) =>
        this.resolveCanonicalNip(item.penilai_nip) === payloadPenilaiCanon &&
        this.resolveCanonicalNip(item.target_nip) === payloadTargetCanon &&
        item.penilai_role === payload.penilai_role &&
        this.isSamePeriod(item.tahun_ajaran, item.semester, payload.tahun_ajaran, payload.semester)
    );
    const existingFirst = existingMatches[0];

    const now = new Date().toISOString().split('T')[0];
    const savedRecord: PenilaianItem = existingFirst
      ? {
          ...existingFirst,
          ...payload,
          rata_rata,
          tanggal: now,
        }
      : {
          ...payload,
          id: `PAR-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          rata_rata,
          tanggal: now,
        };

    // Remove all duplicates matching the same assessment key before placing savedRecord at top
    this.items = [
      savedRecord,
      ...this.items.filter(
        (item) =>
          !(
            this.resolveCanonicalNip(item.penilai_nip) === payloadPenilaiCanon &&
            this.resolveCanonicalNip(item.target_nip) === payloadTargetCanon &&
            item.penilai_role === payload.penilai_role &&
            this.isSamePeriod(item.tahun_ajaran, item.semester, payload.tahun_ajaran, payload.semester)
          )
      ),
    ];

    this.saveToStorage(this.items);

    // Kirim data ke Google Spreadsheet via GAS jika URL telah dikonfigurasi
    const targetGasUrl = appsScriptUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      try {
        await this.postToGAS(savedRecord, targetGasUrl);
        this.invalidateAllReadCaches(targetGasUrl);
      } catch (e) {
        console.warn('Sync to GAS background failed:', e);
      }
    }

    return savedRecord;
  }

  // Send data row to Google Apps Script
  public async postToGAS(record: PenilaianItem, gasUrl?: string): Promise<boolean> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) return false;

    try {
      const payload = {
        action: 'savePenilaian',
        ...record,
        ...record.scores,
      };

      // Use fetch with text body to avoid CORS preflight blocking in Google Apps Script
      await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify(payload),
        mode: 'no-cors', // standard reliable pattern for Google Apps Script Web App
      });
      return true;
    } catch (err) {
      console.warn('Error posting to GAS:', err);
      return false;
    }
  }

  // Test connection to Google Apps Script
  public async testConnection(gasUrl?: string): Promise<{ success: boolean; message: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum diisi.' };
    }

    try {
      const checkUrl = `${targetUrl}?action=getPenilaian&t=${Date.now()}`;
      const res = await fetch(checkUrl);
      if (!res.ok && res.status !== 0) {
        return { success: false, message: `Server merespon dengan status ${res.status}` };
      }
      const data = await res.json();
      if (data && data.success !== undefined) {
        return {
          success: true,
          message: `Koneksi berhasil! Web App terhubung ke sheet dengan ${data.count ?? (data.data?.length || 0)} data.`,
        };
      }
      return { success: true, message: 'Koneksi ke endpoint Web App GAS berhasil.' };
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal tersambung ke URL Google Apps Script.' };
    }
  }

  public isSyncFresh(gasUrl?: string, ttlMs?: number): boolean {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (this.lastSyncedAt <= 0 || this.lastSyncedUrl !== targetUrl) {
      return false;
    }
    if (ttlMs !== undefined) {
      return Date.now() - this.lastSyncedAt < ttlMs;
    }
    return true;
  }

  public invalidateSyncCache(): void {
    this.lastSyncedAt = 0;
    this.lastKetidakhadiranAt = 0;
  }

  private invalidateAllReadCaches(targetUrl?: string): void {
    this.invalidateSyncCache();
    invalidateServerGasCache(targetUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL);
  }

  // Sync data from Google Apps Script to local state (session-scoped cache unless force=true)
  public async syncFromGAS(
    gasUrl?: string,
    options?: { force?: boolean; ttlMs?: number }
  ): Promise<{ success: boolean; count: number; error?: string; fromCache?: boolean }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, count: 0, error: 'URL Google Apps Script belum diisi.' };
    }

    if (!options?.force && this.isSyncFresh(targetUrl, options?.ttlMs)) {
      return { success: true, count: this.lastSyncedCount, fromCache: true };
    }

    if (!options?.force && this.inFlightSyncPromise && this.inFlightSyncUrl === targetUrl) {
      return this.inFlightSyncPromise;
    }

    let syncTask: Promise<{ success: boolean; count: number; error?: string; fromCache?: boolean }> | null = null;
    syncTask = (async (): Promise<{ success: boolean; count: number; error?: string; fromCache?: boolean }> => {
      try {
        const fetchUrl = `${targetUrl}?action=getPenilaian&t=${Date.now()}`;
        const res = await cachedGasGet(fetchUrl, { force: options?.force });
        const json = await res.json();

        if (json && json.success && Array.isArray(json.data)) {
          // Pure data from Google Spreadsheet! Filter out any legacy dummy records and deduplicate
          const remoteRaw: PenilaianItem[] = json.data
            .filter((item: any) => {
              if (!item || !item.target_nip) return false;
              if (item.id && (item.id.startsWith('PAR-0') || item.id.startsWith('PAR-KS-'))) return false;
              return item.target_nip !== 'admin';
            })
            .map((item: any, idx: number) => {
              let tgl = String(item.tanggal || '');
              if (!tgl || tgl.length < 8) {
                tgl = new Date().toISOString().split('T')[0];
              }
              return {
                ...item,
                id: item.id || `GAS-${idx + 1}`,
                tanggal: tgl,
              };
            });

          const remoteItems = this.deduplicatePenilaianItems(remoteRaw, true);

          // Strictly set items directly from the Google Spreadsheet (no dummy data)
          this.items = remoteItems;
          this.saveToStorage(this.items);

          // Sync Supervisi from Spreadsheet if available
          if (Array.isArray(json.supervisi)) {
            this.supervisiItems = json.supervisi;
            this.saveSupervisiToStorage(this.supervisiItems);
          }

          // Sync Absensi from Spreadsheet if available
          if (Array.isArray(json.absensi)) {
            this.absensiItems = json.absensi;
            this.saveAbsensiToStorage(this.absensiItems);
          }

          // Sync Kegiatan Yayasan from Spreadsheet if available
          if (Array.isArray(json.yayasan)) {
            this.yayasanItems = json.yayasan;
            this.saveYayasanToStorage(this.yayasanItems);
          }

          // Sync Ketidakhadiran from Penilaian Spreadsheet if available
          if (Array.isArray(json.ketidakhadiran)) {
            dbService.replaceKetidakhadiran(json.ketidakhadiran);
          }

          // Sync Riwayat Analisis AI PKG from Spreadsheet if available
          if (Array.isArray(json.ai_pkg)) {
            this.aiPkgItems = json.ai_pkg;
            this.saveAiPkgToStorage(this.aiPkgItems);
          }

          // Sync Nilai Rata-rata Murid from Spreadsheet if available
          if (Array.isArray(json.nilai_murid)) {
            this.nilaiMuridItems = json.nilai_murid;
            this.saveNilaiMuridToStorage(this.nilaiMuridItems);
          }

          // Sync Rekomendasi Program 5 Pakar from Spreadsheet if available
          if (Array.isArray(json.rekomendasi_pkg)) {
            const remotePlans: PkgSchoolRecommendationPlan[] = json.rekomendasi_pkg
              .filter((p: any) => p && p.tahun_ajaran && p.semester)
              .map((p: any) => ({ ...p, syncedToGas: true }));

            const localPlans = this.loadRecommendationPlans();
            const remoteKeys = new Set(
              remotePlans.map((p) => `${p.tahun_ajaran}__${p.semester}`)
            );
            // Keep unsynced local drafts that do not yet exist in sheet
            const unsyncedLocal = localPlans.filter(
              (lp) => !lp.syncedToGas && !remoteKeys.has(`${lp.tahun_ajaran}__${lp.semester}`)
            );
            this.saveRecommendationPlans([...remotePlans, ...unsyncedLocal]);
          }

          const totalSynced =
            remoteItems.length +
            (json.supervisi?.length || 0) +
            (json.absensi?.length || 0) +
            (json.yayasan?.length || 0) +
            (json.ketidakhadiran?.length || 0) +
            (json.ai_pkg?.length || 0) +
            (json.nilai_murid?.length || 0) +
            (json.rekomendasi_pkg?.length || 0);

          this.lastSyncedAt = Date.now();
          this.lastSyncedUrl = targetUrl;
          this.lastSyncedCount = totalSynced;

          return { success: true, count: totalSynced };
        } else {
          return { success: false, count: 0, error: json?.error || 'Format respon script tidak sesuai.' };
        }
      } catch (err: any) {
        return { success: false, count: 0, error: err.message || 'Gagal menghubungi Google Apps Script.' };
      } finally {
        if (this.inFlightSyncPromise === syncTask) {
          this.inFlightSyncPromise = null;
          this.inFlightSyncUrl = '';
        }
      }
    })();

    this.inFlightSyncPromise = syncTask;
    this.inFlightSyncUrl = targetUrl;
    return syncTask;
  }

  // Delete an assessment
  public deleteAssessment(id: string): boolean {
    const initialLen = this.items.length;
    this.items = this.items.filter((item) => item.id !== id);
    if (this.items.length !== initialLen) {
      this.saveToStorage(this.items);
      return true;
    }
    return false;
  }

  // Get specific assessment given by evaluator to target
  public getAssessment(
    penilaiNip: string,
    targetNip: string,
    role: 'guru' | 'kepala_sekolah',
    tahunAjaran?: string,
    semester?: SemesterType
  ): PenilaianItem | undefined {
    const penilaiCanon = this.resolveCanonicalNip(penilaiNip);
    const targetCanon = this.resolveCanonicalNip(targetNip);
    return this.items.find(
      (item) =>
        this.resolveCanonicalNip(item.penilai_nip) === penilaiCanon &&
        this.resolveCanonicalNip(item.target_nip) === targetCanon &&
        item.penilai_role === role &&
        this.isSamePeriod(item.tahun_ajaran, item.semester, tahunAjaran, semester)
    );
  }

  // Calculate composite summary for each teacher
  public calculateTeacherReport(
    teacher: User,
    academicYear: string,
    semester: SemesterType,
    weightPeer = 0.5,
    weightHeadmaster = 0.5
  ) {
    const resolvedTeacher = this.resolveTeacherRecord(teacher) || teacher;
    const targetCanon = normalizePenilaianNip(resolvedTeacher.nip);

    const rawForTarget = this.items.filter(
      (item) =>
        (this.resolveCanonicalNip(item.target_nip) === targetCanon ||
          isMatchingTeacherIdentity(item.target_nip, resolvedTeacher)) &&
        this.isSamePeriod(item.tahun_ajaran, item.semester, academicYear, semester)
    );

    // Deduplicate peer reviews by canonical evaluator NIP (latest row wins)
    const peerByEvaluator = new Map<string, PenilaianItem>();
    let headmasterReview: PenilaianItem | undefined;
    for (const item of rawForTarget) {
      if (item.penilai_role === 'kepala_sekolah') {
        headmasterReview = item;
      } else if (item.penilai_role === 'guru') {
        const evalKey = this.resolveCanonicalNip(item.penilai_nip) || normalizePenilaianNip(item.penilai_nip);
        if (evalKey) {
          peerByEvaluator.set(evalKey, item);
        }
      }
    }

    const peerReviews = Array.from(peerByEvaluator.values());

    // Calculate peer averages per indicator and overall
    let peerAvg = 0;
    const peerIndicatorAverages: Record<keyof PenilaianScores, number> = {
      komunikasi_pimpinan: 0,
      komunikasi_siswa: 0,
      komunikasi_ortu: 0,
      komunikasi_sejawat: 0,
      seragam: 0,
      adab_pakaian: 0,
      ketaatan_tugas: 0,
      dandanan: 0,
    };

    if (peerReviews.length > 0) {
      INDIKATOR_PENILAIAN.forEach((ind) => {
        const vals = peerReviews.map((r) => r.scores?.[ind.key] || 0).filter((v) => v > 0);
        peerIndicatorAverages[ind.key] =
          vals.length > 0
            ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10
            : 0;
      });
      const reviewAverages = peerReviews.map((r) => {
        const fromScores = calculateAverageFilledScores(Object.values(r.scores || {}));
        return fromScores > 0 ? fromScores : (Number(r.rata_rata) || 0);
      }).filter((v) => v > 0);
      peerAvg = reviewAverages.length > 0
        ? Math.round((reviewAverages.reduce((a, b) => a + b, 0) / reviewAverages.length) * 10) / 10
        : 0;
    }

    const headmasterAvg = headmasterReview
      ? (() => {
          const fromScores = calculateAverageFilledScores(Object.values(headmasterReview.scores || {}));
          return fromScores > 0 ? fromScores : (Number(headmasterReview.rata_rata) || 0);
        })()
      : null;

    // Combined indicator averages (50% peer + 50% headmaster when both present)
    const effectiveIndicatorAverages: Record<keyof PenilaianScores, number> = {
      komunikasi_pimpinan: 0,
      komunikasi_siswa: 0,
      komunikasi_ortu: 0,
      komunikasi_sejawat: 0,
      seragam: 0,
      adab_pakaian: 0,
      ketaatan_tugas: 0,
      dandanan: 0,
    };

    INDIKATOR_PENILAIAN.forEach((ind) => {
      const peerVal = peerIndicatorAverages[ind.key] || 0;
      const hmVal = headmasterReview ? (headmasterReview.scores?.[ind.key] || 0) : 0;
      if (peerVal > 0 && hmVal > 0) {
        effectiveIndicatorAverages[ind.key] =
          Math.round((peerVal * weightPeer + hmVal * weightHeadmaster) * 10) / 10;
      } else if (hmVal > 0) {
        effectiveIndicatorAverages[ind.key] = hmVal;
      } else {
        effectiveIndicatorAverages[ind.key] = peerVal;
      }
    });

    // Calculate final score with balance weight
    let nilaiAkhir = 0;
    if (peerReviews.length > 0 && headmasterAvg !== null && headmasterAvg > 0) {
      nilaiAkhir = Math.round((peerAvg * weightPeer + headmasterAvg * weightHeadmaster) * 10) / 10;
    } else if (peerReviews.length > 0) {
      nilaiAkhir = peerAvg;
    } else if (headmasterAvg !== null && headmasterAvg > 0) {
      nilaiAkhir = headmasterAvg;
    }

    // Predikat
    let predikat = '-';
    let predikatBadge = 'bg-slate-100 text-slate-600';
    if (nilaiAkhir >= 91) {
      predikat = 'Amat Baik (A)';
      predikatBadge = 'bg-emerald-100 text-emerald-800 border-emerald-300';
    } else if (nilaiAkhir >= 86) {
      predikat = 'Baik Sekali (B+)';
      predikatBadge = 'bg-blue-100 text-blue-800 border-blue-300';
    } else if (nilaiAkhir >= 81) {
      predikat = 'Baik (B)';
      predikatBadge = 'bg-indigo-100 text-indigo-800 border-indigo-300';
    } else if (nilaiAkhir >= 71) {
      predikat = 'Cukup (C)';
      predikatBadge = 'bg-amber-100 text-amber-800 border-amber-300';
    } else if (nilaiAkhir > 0) {
      predikat = 'Perlu Pembinaan (D)';
      predikatBadge = 'bg-rose-100 text-rose-800 border-rose-300';
    }

    return {
      teacher: resolvedTeacher,
      peerReviews,
      peerReviewCount: peerReviews.length,
      peerAvg,
      peerIndicatorAverages,
      effectiveIndicatorAverages,
      headmasterReview,
      headmasterAvg,
      nilaiAkhir,
      predikat,
      predikatBadge,
    };
  }

  // Get participation status of all teachers (Who has filled, who hasn't)
  public getParticipationStatus(
    allTeachers: User[],
    academicYear: string,
    semester: SemesterType,
    config?: SchoolConfig
  ) {
    // Only non-headmaster teachers are assessed
    const validTeachers = allTeachers.filter(
      (t) => t.nip !== 'admin' && t.nama && t.nama.length > 2 && !this.isHeadmaster(t, config)
    );
    const validTargetCanonMap = new Map<string, User>();
    for (const vt of validTeachers) {
      validTargetCanonMap.set(normalizePenilaianNip(vt.nip), vt);
    }

    return validTeachers.map((teacher, idx) => {
      const evaluatorCanon = this.resolveCanonicalNip(teacher.nip, allTeachers);

      // Find unique valid targets reviewed by this teacher as peer
      const reviewsGivenRaw = this.items.filter(
        (item) =>
          (this.resolveCanonicalNip(item.penilai_nip, allTeachers) === evaluatorCanon ||
            isMatchingTeacherIdentity(item.penilai_nip, teacher)) &&
          item.penilai_role === 'guru' &&
          this.isSamePeriod(item.tahun_ajaran, item.semester, academicYear, semester)
      );

      const uniqueGivenByTarget = new Map<string, PenilaianItem>();
      for (const r of reviewsGivenRaw) {
        const targetCanon = this.resolveCanonicalNip(r.target_nip, allTeachers);
        if (validTargetCanonMap.has(targetCanon)) {
          uniqueGivenByTarget.set(targetCanon, r);
        }
      }

      const reviewsGiven = Array.from(uniqueGivenByTarget.values());
      const totalColleagues = validTeachers.length;
      const countGiven = Math.min(totalColleagues, reviewsGiven.length);
      const percentage = totalColleagues > 0 ? Math.min(100, Math.round((countGiven / totalColleagues) * 100)) : 0;
      const hasFilled = countGiven > 0;
      const isComplete = countGiven >= totalColleagues && totalColleagues > 0;
      const hasSelfEvaluated = uniqueGivenByTarget.has(evaluatorCanon);

      // Check deduplicated reviews received
      const reviewsReceivedRaw = this.items.filter(
        (item) =>
          (this.resolveCanonicalNip(item.target_nip, allTeachers) === evaluatorCanon ||
            isMatchingTeacherIdentity(item.target_nip, teacher)) &&
          this.isSamePeriod(item.tahun_ajaran, item.semester, academicYear, semester)
      );
      const uniquePeerEvaluators = new Set<string>();
      let hasHeadmaster = false;
      for (const rr of reviewsReceivedRaw) {
        if (rr.penilai_role === 'kepala_sekolah') {
          hasHeadmaster = true;
        } else if (rr.penilai_role === 'guru') {
          const evalCanon = this.resolveCanonicalNip(rr.penilai_nip, allTeachers);
          if (evalCanon) uniquePeerEvaluators.add(evalCanon);
        }
      }
      const receivedPeerCount = uniquePeerEvaluators.size;

      // Find latest tanggal among reviews given
      let lastDate = '-';
      for (const rg of reviewsGiven) {
        if (rg.tanggal && (lastDate === '-' || rg.tanggal > lastDate)) {
          lastDate = rg.tanggal;
        }
      }

      return {
        no: idx + 1,
        teacher,
        hasFilled,
        isComplete,
        hasSelfEvaluated,
        countGiven,
        totalColleagues,
        percentage,
        receivedPeerCount,
        hasHeadmaster,
        lastDate,
      };
    });
  }

  // =========================================================================
  // 1. SUPERVISI (KBM & ADMINISTRASI)
  // =========================================================================
  public getSupervisi(target_nip: string, tahun_ajaran?: string, semester?: string): SupervisiRecord | undefined {
    const targetTeacher = this.resolveTeacherRecord(target_nip);
    const canonTarget = this.resolveCanonicalNip(target_nip);
    return this.supervisiItems.find(
      (s) =>
        (this.resolveCanonicalNip(s.target_nip) === canonTarget ||
          (targetTeacher && isMatchingTeacherIdentity(s.target_nip, targetTeacher))) &&
        this.isSamePeriod(s.tahun_ajaran, s.semester, tahun_ajaran, semester)
    );
  }

  public getAllSupervisi(tahun_ajaran?: string, semester?: string): SupervisiRecord[] {
    return this.supervisiItems.filter(
      (s) => this.isSamePeriod(s.tahun_ajaran, s.semester, tahun_ajaran, semester)
    );
  }

  public async saveSupervisi(record: SupervisiRecord, appsScriptUrl?: string): Promise<SupervisiRecord> {
    const updated: SupervisiRecord = {
      ...record,
      updated_at: new Date().toISOString().split('T')[0],
    };
    const canonTarget = this.resolveCanonicalNip(record.target_nip);
    const idx = this.supervisiItems.findIndex(
      (s) =>
        this.resolveCanonicalNip(s.target_nip) === canonTarget &&
        this.isSamePeriod(s.tahun_ajaran, s.semester, record.tahun_ajaran, record.semester)
    );
    if (idx >= 0) {
      this.supervisiItems[idx] = updated;
    } else {
      this.supervisiItems.push(updated);
    }
    this.saveSupervisiToStorage(this.supervisiItems);

    const targetGasUrl = appsScriptUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      this.invalidateAllReadCaches(targetGasUrl);
      try {
        fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'saveSupervisi', ...updated }),
          mode: 'no-cors'
        }).catch(() => {});
      } catch (e) {}
    }
    return updated;
  }

  // =========================================================================
  // 2. ABSENSI (KEHADIRAN, KETERLAMBATAN, KEPULANGAN, DOA, SHARE EFLYER)
  // =========================================================================
  public getAbsensi(target_nip: string, tahun_ajaran?: string, semester?: string): AbsensiRecord | undefined {
    const targetTeacher = this.resolveTeacherRecord(target_nip);
    const canonTarget = this.resolveCanonicalNip(target_nip);
    return this.absensiItems.find(
      (a) =>
        (this.resolveCanonicalNip(a.target_nip) === canonTarget ||
          (targetTeacher && isMatchingTeacherIdentity(a.target_nip, targetTeacher))) &&
        this.isSamePeriod(a.tahun_ajaran, a.semester, tahun_ajaran, semester)
    );
  }

  public getAllAbsensi(tahun_ajaran?: string, semester?: string): AbsensiRecord[] {
    return this.absensiItems.filter(
      (a) => this.isSamePeriod(a.tahun_ajaran, a.semester, tahun_ajaran, semester)
    );
  }

  public async saveAbsensi(record: AbsensiRecord, appsScriptUrl?: string): Promise<AbsensiRecord> {
    const updated: AbsensiRecord = {
      ...record,
      updated_at: new Date().toISOString().split('T')[0],
    };
    const canonTarget = this.resolveCanonicalNip(record.target_nip);
    const idx = this.absensiItems.findIndex(
      (a) =>
        this.resolveCanonicalNip(a.target_nip) === canonTarget &&
        this.isSamePeriod(a.tahun_ajaran, a.semester, record.tahun_ajaran, record.semester)
    );
    if (idx >= 0) {
      this.absensiItems[idx] = updated;
    } else {
      this.absensiItems.push(updated);
    }
    this.saveAbsensiToStorage(this.absensiItems);

    const targetGasUrl = appsScriptUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      this.invalidateAllReadCaches(targetGasUrl);
      try {
        fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'saveAbsensi', ...updated }),
          mode: 'no-cors'
        }).catch(() => {});
      } catch (e) {}
    }
    return updated;
  }

  // =========================================================================
  // 3. KEGIATAN YAYASAN (MILAD, TALIM, SOSIALISASI)
  // =========================================================================
  public getYayasan(target_nip: string, tahun_ajaran?: string, semester?: string): YayasanRecord | undefined {
    const targetTeacher = this.resolveTeacherRecord(target_nip);
    const canonTarget = this.resolveCanonicalNip(target_nip);
    return this.yayasanItems.find(
      (y) =>
        (this.resolveCanonicalNip(y.target_nip) === canonTarget ||
          (targetTeacher && isMatchingTeacherIdentity(y.target_nip, targetTeacher))) &&
        this.isSamePeriod(y.tahun_ajaran, y.semester, tahun_ajaran, semester)
    );
  }

  public getAllYayasan(tahun_ajaran?: string, semester?: string): YayasanRecord[] {
    return this.yayasanItems.filter(
      (y) => this.isSamePeriod(y.tahun_ajaran, y.semester, tahun_ajaran, semester)
    );
  }

  public async saveYayasan(record: YayasanRecord, appsScriptUrl?: string): Promise<YayasanRecord> {
    const updated: YayasanRecord = {
      ...record,
      updated_at: new Date().toISOString().split('T')[0],
    };
    const canonTarget = this.resolveCanonicalNip(record.target_nip);
    const idx = this.yayasanItems.findIndex(
      (y) =>
        this.resolveCanonicalNip(y.target_nip) === canonTarget &&
        this.isSamePeriod(y.tahun_ajaran, y.semester, record.tahun_ajaran, record.semester)
    );
    if (idx >= 0) {
      this.yayasanItems[idx] = updated;
    } else {
      this.yayasanItems.push(updated);
    }
    this.saveYayasanToStorage(this.yayasanItems);

    const targetGasUrl = appsScriptUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      this.invalidateAllReadCaches(targetGasUrl);
      try {
        fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'saveYayasan', ...updated }),
          mode: 'no-cors'
        }).catch(() => {});
      } catch (e) {}
    }
    return updated;
  }

  // =========================================================================
  // 4. RAPOR DIKTENDIK (PERHITUNGAN KOMPREHENSIF)
  // =========================================================================
  public calculateSingleRaporDiktendik(
    teacher: User,
    tahun_ajaran: string,
    semester: SemesterType,
    index = 1
  ): RaporDiktendikItem {
    const resolvedTeacher = this.resolveTeacherRecord(teacher) || teacher;
    const isNonTeacher = isTendikOrOBRole(resolvedTeacher);
    const rawSupervisi = this.getSupervisi(resolvedTeacher.nip, tahun_ajaran, semester);
    const hasUploadRecordsSynced = dbService.getAllUploadRecords().length > 0;
    const teacherProgress = isNonTeacher ? null : dbService.calculateTeacherProgress(resolvedTeacher.nip);
    const autoAdminScore = teacherProgress ? teacherProgress.percentage : 0;
    const effectiveAdminScore = isNonTeacher
      ? (rawSupervisi?.administrasi || 0)
      : (hasUploadRecordsSynced ? autoAdminScore : (rawSupervisi?.administrasi || autoAdminScore));

    const supervisi = {
      target_nip: resolvedTeacher.nip,
      tahun_ajaran,
      semester,
      kbm: rawSupervisi?.kbm || 0,
      administrasi: effectiveAdminScore,
      catatan: rawSupervisi?.catatan || '',
    };

    const rawAbsensi = this.getAbsensi(resolvedTeacher.nip, tahun_ajaran, semester);
    const eflyerYear = getEflyerYearForPeriod(tahun_ajaran, semester);
    const autoEflyerPoin = eflyerService.getTeacherAvgPoin(resolvedTeacher, eflyerYear);
    const hasLiveEflyerData = eflyerService.getCachedReports().length > 0 || autoEflyerPoin > 0;
    const effectiveShareEflyer = hasLiveEflyerData
      ? autoEflyerPoin
      : (rawAbsensi?.share_eflayer || 0);

    const absensi = {
      target_nip: resolvedTeacher.nip,
      tahun_ajaran,
      semester,
      kehadiran: rawAbsensi?.kehadiran || 0,
      keterlambatan: rawAbsensi?.keterlambatan || 0,
      kepulangan: rawAbsensi?.kepulangan || 0,
      doa_bersama: rawAbsensi?.doa_bersama || 0,
      share_eflayer: effectiveShareEflyer,
      catatan: rawAbsensi?.catatan || '',
    };

    const yayasan = this.getYayasan(resolvedTeacher.nip, tahun_ajaran, semester) || {
      target_nip: resolvedTeacher.nip,
      tahun_ajaran,
      semester,
      milad: 0,
      talim: 0,
      sosialisasi: 0,
    };

    const peerReport = this.calculateTeacherReport(resolvedTeacher, tahun_ajaran, semester);

    const supervisiRata = calculateAverageFilledScores([supervisi.kbm, supervisi.administrasi]);

    const absensiRata = calculateAverageFilledScores([
      absensi.kehadiran,
      absensi.keterlambatan,
      absensi.kepulangan,
      absensi.doa_bersama,
      absensi.share_eflayer,
    ]);

    const yayasanRata = calculateAverageFilledScores([
      yayasan.milad,
      yayasan.talim,
      yayasan.sosialisasi,
    ]);

    const adabRata = peerReport.nilaiAkhir > 0 ? peerReport.nilaiAkhir : 0;

    // Component values: average ONLY over components that have a score (> 0)
    const componentScores = [supervisiRata, absensiRata, yayasanRata, adabRata];
    const filledComponents = componentScores.filter((v) => v > 0);
    const jumlah = Math.round(filledComponents.reduce((a, b) => a + b, 0) * 10) / 10;
    const rata_rata = calculateAverageFilledScores(componentScores);

    const { kategori, kategoriLabel } = determineRaporKategori(rata_rata);

    const catatanYayasan = yayasan.catatan || supervisi.catatan || absensi.catatan || '-';

    return {
      no: index,
      teacher: resolvedTeacher,
      supervisi: {
        kbm: supervisi.kbm,
        administrasi: supervisi.administrasi,
        rataRata: supervisiRata,
      },
      absensi: {
        kehadiran: absensi.kehadiran,
        keterlambatan: absensi.keterlambatan,
        kepulangan: absensi.kepulangan,
        doa_bersama: absensi.doa_bersama,
        share_eflayer: absensi.share_eflayer,
        rataRata: absensiRata,
      },
      yayasan: {
        milad: yayasan.milad,
        talim: yayasan.talim,
        sosialisasi: yayasan.sosialisasi,
        rataRata: yayasanRata,
      },
      adab: {
        komunikasi_pimpinan: peerReport.effectiveIndicatorAverages.komunikasi_pimpinan,
        komunikasi_siswa: peerReport.effectiveIndicatorAverages.komunikasi_siswa,
        komunikasi_ortu: peerReport.effectiveIndicatorAverages.komunikasi_ortu,
        komunikasi_sejawat: peerReport.effectiveIndicatorAverages.komunikasi_sejawat,
        seragam: peerReport.effectiveIndicatorAverages.seragam,
        adab_pakaian: peerReport.effectiveIndicatorAverages.adab_pakaian,
        dandanan: peerReport.effectiveIndicatorAverages.dandanan,
        ketaatan_tugas: peerReport.effectiveIndicatorAverages.ketaatan_tugas,
        rataRata: adabRata,
        peerAvg: peerReport.peerAvg,
        headmasterAvg: peerReport.headmasterAvg,
        hasHeadmasterReview: Boolean(peerReport.headmasterReview),
      },
      peerReviewCount: peerReport.peerReviewCount,
      jumlah,
      rata_rata,
      kategori,
      kategoriLabel,
      catatanYayasan,
    };
  }

  public calculateRaporDiktendik(
    teachers: User[],
    tahun_ajaran: string,
    semester: SemesterType,
    config?: SchoolConfig
  ): RaporDiktendikItem[] {
    const validTeachers = teachers.filter(
      (t) =>
        t &&
        String(t.nip || '').trim().toLowerCase() !== 'admin' &&
        t.nama &&
        t.nama.trim().length > 2 &&
        !this.isHeadmaster(t, config)
    );

    const seenNips = new Set<string>();
    const results: RaporDiktendikItem[] = [];
    for (const teacher of validTeachers) {
      const item = this.calculateSingleRaporDiktendik(teacher, tahun_ajaran, semester, results.length + 1);
      const key = normalizePenilaianNip(item.teacher.nip) || String(item.teacher.nip || '').trim().toLowerCase();
      if (!key || key === 'admin' || seenNips.has(key)) continue;
      seenNips.add(key);
      results.push(item);
    }

    return results;
  }

  // Send all Rapor Diktendik calculations to Google Spreadsheet
  public async saveAllRaporToGAS(
    raporList: RaporDiktendikItem[],
    tahunAjaran: string,
    semester: string,
    gasUrl?: string
  ): Promise<{ success: boolean; message: string; count?: number }> {
    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetGasUrl || !targetGasUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
    }

    try {
      const payload = {
        action: 'saveAllRapor',
        tahun_ajaran: tahunAjaran,
        semester,
        items: raporList.map((item) => ({
          no: item.no,
          teacher: {
            nip: item.teacher.nip,
            nama: item.teacher.nama,
            mapel: item.teacher.mapel || 'Guru',
          },
          supervisi: item.supervisi,
          absensi: item.absensi,
          yayasan: item.yayasan,
          adab: item.adab,
          peerReviewCount: item.peerReviewCount,
          jumlah: item.jumlah,
          rata_rata: item.rata_rata,
          kategori: item.kategori,
          kategoriLabel: item.kategoriLabel,
          catatanYayasan: item.catatanYayasan,
        })),
      };

      await fetch(targetGasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        mode: 'no-cors',
      });

      this.invalidateAllReadCaches(targetGasUrl);

      return {
        success: true,
        message: `✓ Berhasil merealisasikan ${raporList.length} Rapor Diktendik ke spreadsheet!`,
        count: raporList.length,
      };
    } catch (err: any) {
      console.warn('Gagal posting Rapor ke GAS:', err);
      return {
        success: false,
        message: err.message || 'Gagal mengirimkan Rapor ke Google Apps Script.',
      };
    }
  }

  // Initialize all 6 sheets in Google Spreadsheet via Web App
  public async initSheetsInGAS(gasUrl?: string): Promise<{ success: boolean; message: string }> {
    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetGasUrl || !targetGasUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
    }

    try {
      const initUrl = `${targetGasUrl}?action=initSheets&t=${Date.now()}`;
      const res = await fetch(initUrl);
      const json = await res.json().catch(() => null);
      if (json && json.success) {
        return { success: true, message: json.message || 'Seluruh 6 Sheet Database Penilaian & Ketidakhadiran berhasil disiapkan!' };
      }
      return { success: true, message: 'Permintaan inisialisasi sheet telah dikirim ke Google Apps Script.' };
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal menginisialisasi sheet di Google Apps Script.' };
    }
  }

  // =========================================================================
  // 5. MANAJEMEN KETIDAKHADIRAN GURU & TENDIK (DATABASE PENILAIAN KINERJA)
  // =========================================================================
  public async fetchKetidakhadiran(
    gasUrl?: string,
    options?: { force?: boolean; ttlMs?: number }
  ): Promise<{ success: boolean; data: KetidakhadiranItem[]; message?: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, data: dbService.getKetidakhadiranList(), message: 'URL Google Apps Script belum dikonfigurasi.' };
    }

    const ttlMs = options?.ttlMs ?? 45_000;
    if (
      !options?.force &&
      this.lastKetidakhadiranData &&
      this.lastKetidakhadiranUrl === targetUrl &&
      Date.now() - this.lastKetidakhadiranAt < ttlMs
    ) {
      return {
        success: true,
        data: this.lastKetidakhadiranData,
        message: `✓ Data ketidakhadiran dimuat (${this.lastKetidakhadiranData.length} catatan).`
      };
    }

    if (!options?.force && this.inFlightKetidakhadiranPromise && this.inFlightKetidakhadiranUrl === targetUrl) {
      return this.inFlightKetidakhadiranPromise;
    }

    let task: Promise<{ success: boolean; data: KetidakhadiranItem[]; message?: string }> | null = null;
    task = (async (): Promise<{ success: boolean; data: KetidakhadiranItem[]; message?: string }> => {
      try {
        const fetchUrl = `${targetUrl}?action=getKetidakhadiran&t=${Date.now()}`;
        const res = await cachedGasGet(fetchUrl, { force: options?.force });
        const json = await res.json();
        if (json && json.success && Array.isArray(json.data)) {
          dbService.replaceKetidakhadiran(json.data);
          this.lastKetidakhadiranData = json.data;
          this.lastKetidakhadiranUrl = targetUrl;
          this.lastKetidakhadiranAt = Date.now();
          return {
            success: true,
            data: json.data,
            message: `✓ Berhasil memuat ${json.data.length} catatan ketidakhadiran dari Database Penilaian!`
          };
        }
        return { success: false, data: dbService.getKetidakhadiranList(), message: json?.error || 'Format respon tidak sesuai.' };
      } catch (err: any) {
        return { success: false, data: dbService.getKetidakhadiranList(), message: err.message || 'Gagal menghubungi Google Apps Script Penilaian.' };
      } finally {
        if (this.inFlightKetidakhadiranPromise === task) {
          this.inFlightKetidakhadiranPromise = null;
          this.inFlightKetidakhadiranUrl = '';
        }
      }
    })();

    this.inFlightKetidakhadiranPromise = task;
    this.inFlightKetidakhadiranUrl = targetUrl;
    return task;
  }

  public async addKetidakhadiranToSpreadsheet(
    item: KetidakhadiranItem,
    gasUrl?: string,
    fileData?: { name: string; data: string }
  ): Promise<{ success: boolean; message: string; id?: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum diisi.' };
    }

    try {
      // Pastikan string base64 raw yang sangat panjang tidak di-dump mentah-mentah ke kolom spreadsheet jika script lama belum di-deploy baru
      const cleanItem = {
        ...item,
        surat_bukti_url: (item.surat_bukti_url && item.surat_bukti_url.startsWith('http'))
          ? item.surat_bukti_url
          : ''
      };

      await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'addKetidakhadiran',
          ketidakhadiranData: {
            ...cleanItem,
            surat_bukti_base64: fileData ? fileData.data : undefined,
            fileData: fileData || undefined
          },
          surat_bukti_base64: fileData ? fileData.data : undefined,
          fileData: fileData || undefined
        }),
        mode: 'no-cors'
      });
      this.invalidateAllReadCaches(targetUrl);
      return { success: true, message: 'Catatan ketidakhadiran berhasil disimpan ke spreadsheet penilaian!' };
    } catch (err: any) {
      console.warn('Gagal menyimpan ketidakhadiran ke GAS:', err);
      return { success: false, message: err.message || 'Gagal mengirim ke Google Apps Script.' };
    }
  }

  public async updateKetidakhadiranInSpreadsheet(
    item: KetidakhadiranItem,
    gasUrl?: string
  ): Promise<{ success: boolean; message: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum diisi.' };
    }

    try {
      await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'updateKetidakhadiran',
          ketidakhadiranData: item
        }),
        mode: 'no-cors'
      });
      this.invalidateAllReadCaches(targetUrl);
      return { success: true, message: 'Status ketidakhadiran berhasil diperbarui di spreadsheet penilaian!' };
    } catch (err: any) {
      console.warn('Gagal update ketidakhadiran ke GAS:', err);
      return { success: false, message: err.message || 'Gagal update di Google Apps Script.' };
    }
  }

  public async deleteKetidakhadiranFromSpreadsheet(
    id: string,
    rowIndex?: number,
    gasUrl?: string
  ): Promise<{ success: boolean; message: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum diisi.' };
    }

    try {
      await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteKetidakhadiran',
          id,
          rowIndex
        }),
        mode: 'no-cors'
      });
      this.invalidateAllReadCaches(targetUrl);
      return { success: true, message: 'Catatan ketidakhadiran berhasil dihapus dari spreadsheet penilaian!' };
    } catch (err: any) {
      console.warn('Gagal hapus ketidakhadiran dari GAS:', err);
      return { success: false, message: err.message || 'Gagal menghapus dari Google Apps Script.' };
    }
  }

  // Upload berkas bukti surat keterangan ke folder Google Drive: 1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt
  public async uploadBuktiKetidakhadiran(
    fileData: { name: string; data: string },
    meta?: { nama?: string; nip?: string },
    gasUrl?: string
  ): Promise<{ success: boolean; fileUrl?: string; fileId?: string; fileName?: string; message: string }> {
    const targetUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    const targetFolderId = '1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt';

    if (!targetUrl || !targetUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
    }

    try {
      const res = await fetch(targetUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'uploadBuktiKetidakhadiran',
          fileData,
          folder_id: targetFolderId,
          nama: meta?.nama,
          nip: meta?.nip
        })
      });
      const data = await res.json();
      return data;
    } catch (err: any) {
      console.warn('Upload bukti ke GAS Penilaian notice:', err);
      return {
        success: false,
        message: 'Gagal mengunggah file bukti ke Google Drive: ' + (err.message || String(err))
      };
    }
  }

  // =========================================================================
  // 6. ANALISIS AI PKG (5 PAKAR) - PENYIMPANAN LOKAL & GOOGLE SHEETS
  // =========================================================================
  private loadAiPkgFromStorage(): AiPkgAnalysisRecord[] {
    try {
      const saved = localStorage.getItem(AI_PKG_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {}
    return [];
  }

  private saveAiPkgToStorage(list: AiPkgAnalysisRecord[]): void {
    try {
      localStorage.setItem(AI_PKG_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  public getAiPkgAnalysis(nip: string, tahun_ajaran?: string, semester?: string): AiPkgAnalysisRecord | undefined {
    const canonNip = this.resolveCanonicalNip(nip);
    const resolvedTeacher = this.resolveTeacherRecord(nip);
    return this.aiPkgItems.find(
      (a) =>
        (this.resolveCanonicalNip(a.nip) === canonNip ||
          (resolvedTeacher && isMatchingTeacherIdentity(a.nip, resolvedTeacher))) &&
        this.isSamePeriod(a.tahun_ajaran, a.semester, tahun_ajaran, semester)
    );
  }

  public getAllAiPkgAnalyses(tahun_ajaran?: string, semester?: string): AiPkgAnalysisRecord[] {
    return this.aiPkgItems.filter(
      (a) => this.isSamePeriod(a.tahun_ajaran, a.semester, tahun_ajaran, semester)
    );
  }

  public saveAiPkgAnalysisLocal(record: AiPkgAnalysisRecord): AiPkgAnalysisRecord {
    const canonNip = this.resolveCanonicalNip(record.nip);
    const idx = this.aiPkgItems.findIndex(
      (a) =>
        this.resolveCanonicalNip(a.nip) === canonNip &&
        this.isSamePeriod(a.tahun_ajaran, a.semester, record.tahun_ajaran, record.semester)
    );
    if (idx >= 0) {
      this.aiPkgItems[idx] = record;
    } else {
      this.aiPkgItems.push(record);
    }
    this.saveAiPkgToStorage(this.aiPkgItems);
    return record;
  }

  public async saveAiPkgToGAS(
    records: AiPkgAnalysisRecord | AiPkgAnalysisRecord[],
    tahunAjaran: string,
    semester: string,
    gasUrl?: string
  ): Promise<{ success: boolean; message: string; count?: number }> {
    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetGasUrl || !targetGasUrl.startsWith('http')) {
      return { success: false, message: 'URL Google Apps Script belum dikonfigurasi.' };
    }

    const list = Array.isArray(records) ? records : [records];
    if (list.length === 0) {
      return { success: false, message: 'Belum ada hasil Analisis PKG untuk dikirim.' };
    }

    try {
      const payload = {
        action: 'saveAiPkg',
        tahun_ajaran: tahunAjaran,
        semester,
        items: list,
      };

      await fetch(targetGasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        mode: 'no-cors',
      });

      this.invalidateAllReadCaches(targetGasUrl);

      list.forEach((rec) => {
        this.saveAiPkgAnalysisLocal({ ...rec, syncedToGas: true });
      });

      return {
        success: true,
        message: `✓ Berhasil mengirim ${list.length} riwayat Analisis PKG ke Sheet "Analisis_AI_PKG" di Google Spreadsheet!`,
        count: list.length,
      };
    } catch (err: any) {
      console.warn('Gagal mengirim Analisis PKG ke GAS:', err);
      return {
        success: false,
        message: err.message || 'Gagal mengirim riwayat Analisis PKG ke Google Apps Script.',
      };
    }
  }

  // =========================================================================
  // 6B. REKOMENDASI TINDAK LANJUT SEKOLAH (HASIL AGREGASI 5 PAKAR PKG)
  // =========================================================================
  private loadRecommendationPlans(): PkgSchoolRecommendationPlan[] {
    try {
      const saved = localStorage.getItem(PKG_RECOMMENDATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  private saveRecommendationPlans(list: PkgSchoolRecommendationPlan[]): void {
    try {
      localStorage.setItem(PKG_RECOMMENDATION_STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  public getPkgRecommendationPlan(
    tahun_ajaran: string,
    semester: string
  ): PkgSchoolRecommendationPlan | undefined {
    const list = this.loadRecommendationPlans();
    return list.find(
      (p) => p.tahun_ajaran === tahun_ajaran && p.semester === semester
    );
  }

  public savePkgRecommendationPlan(
    plan: PkgSchoolRecommendationPlan
  ): PkgSchoolRecommendationPlan {
    const list = this.loadRecommendationPlans();
    const idx = list.findIndex(
      (p) =>
        p.tahun_ajaran === plan.tahun_ajaran && p.semester === plan.semester
    );
    if (idx >= 0) {
      list[idx] = plan;
    } else {
      list.unshift(plan);
    }
    this.saveRecommendationPlans(list);
    return plan;
  }

  public updatePkgRecommendationProgram(
    tahun_ajaran: string,
    semester: string,
    programId: string,
    updates: Partial<PkgRecommendationProgram>
  ): PkgSchoolRecommendationPlan | undefined {
    const plan = this.getPkgRecommendationPlan(tahun_ajaran, semester);
    if (!plan) return undefined;
    const updatedPlan: PkgSchoolRecommendationPlan = {
      ...plan,
      programRekomendasi: plan.programRekomendasi.map((prog) =>
        prog.id === programId ? { ...prog, ...updates } : prog
      ),
    };
    return this.savePkgRecommendationPlan(updatedPlan);
  }

  public addManualPkgRecommendationProgram(
    tahun_ajaran: string,
    semester: string,
    program: Omit<PkgRecommendationProgram, 'id'>,
    fallbackMeta?: {
      totalTeachersEvaluated: number;
      avgTotalScore: number;
      dimensionAverages: Array<{ id: string; nama: string; bobot: number; avgScore: number }>;
    }
  ): PkgSchoolRecommendationPlan {
    const existing = this.getPkgRecommendationPlan(tahun_ajaran, semester);
    const newProg: PkgRecommendationProgram = {
      ...program,
      id: `REC-MAN-${Date.now()}`,
    };
    if (existing) {
      return this.savePkgRecommendationPlan({
        ...existing,
        programRekomendasi: [newProg, ...existing.programRekomendasi],
      });
    }
    return this.savePkgRecommendationPlan({
      tahun_ajaran,
      semester,
      totalTeachersEvaluated: fallbackMeta?.totalTeachersEvaluated ?? 0,
      avgTotalScore: fallbackMeta?.avgTotalScore ?? 0,
      dimensionAverages: fallbackMeta?.dimensionAverages ?? [],
      ringkasanStrategis: `Rencana tindak lanjut peningkatan kapasitas guru TA ${tahun_ajaran} (${semester}).`,
      programRekomendasi: [newProg],
      generatedAt: new Date().toISOString(),
    });
  }

  public async savePkgRecommendationPlanToGAS(
    plan: PkgSchoolRecommendationPlan,
    gasUrl?: string,
    updatedBy?: string
  ): Promise<{ success: boolean; message: string; plan: PkgSchoolRecommendationPlan }> {
    const localSaved = this.savePkgRecommendationPlan({
      ...plan,
      updatedBy: updatedBy || plan.updatedBy || 'Admin',
    });

    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (!targetGasUrl || !targetGasUrl.startsWith('http')) {
      return {
        success: false,
        message: 'URL Google Apps Script Penilaian belum dikonfigurasi. Data baru tersimpan lokal.',
        plan: localSaved,
      };
    }

    try {
      this.invalidateAllReadCaches(targetGasUrl);
      await fetch(targetGasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'saveRekomendasiPkg',
          plan: { ...localSaved, syncedToGas: true },
          updated_by: updatedBy || localSaved.updatedBy || 'Admin',
        }),
        mode: 'no-cors',
      });

      const syncedPlan = this.savePkgRecommendationPlan({
        ...localSaved,
        syncedToGas: true,
      });

      return {
        success: true,
        message: `Rekomendasi TA ${syncedPlan.tahun_ajaran} (${syncedPlan.semester}) berhasil dikirim ke Sheet "Rekomendasi_PKG" di Google Spreadsheet!`,
        plan: syncedPlan,
      };
    } catch (err: any) {
      console.warn('Gagal mengirim Rekomendasi PKG ke GAS:', err);
      return {
        success: false,
        message: err?.message || 'Gagal mengirim rekomendasi ke Google Spreadsheet.',
        plan: localSaved,
      };
    }
  }

  public deletePkgRecommendationProgram(
    tahun_ajaran: string,
    semester: string,
    programId: string
  ): PkgSchoolRecommendationPlan | undefined {
    const plan = this.getPkgRecommendationPlan(tahun_ajaran, semester);
    if (!plan) return undefined;
    const updatedPlan: PkgSchoolRecommendationPlan = {
      ...plan,
      syncedToGas: false,
      programRekomendasi: plan.programRekomendasi.filter((p) => p.id !== programId),
    };
    return this.savePkgRecommendationPlan(updatedPlan);
  }

  // =========================================================================
  // 7. NILAI RATA-RATA MURID (KELAS 7-9, SEMESTER 1 & 2) + JEMBATAN PKG
  // =========================================================================
  private loadNilaiMuridFromStorage(): NilaiRataMuridRecord[] {
    try {
      const saved = localStorage.getItem(NILAI_MURID_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  }

  private saveNilaiMuridToStorage(list: NilaiRataMuridRecord[]): void {
    try {
      localStorage.setItem(NILAI_MURID_STORAGE_KEY, JSON.stringify(list));
    } catch {}
  }

  private avgNullableScores(values: Array<number | null | undefined>): number {
    const valid = values.filter(
      (v): v is number => v !== null && v !== undefined && Number.isFinite(v) && v > 0
    );
    if (valid.length === 0) return 0;
    const sum = valid.reduce((a, b) => a + b, 0);
    return Math.round((sum / valid.length) * 10) / 10;
  }

  public getNilaiMuridList(tahunAjaran?: string): NilaiRataMuridRecord[] {
    return this.nilaiMuridItems.filter(
      (item) =>
        !isBKSubjectOrTeacher(item.mapel) &&
        (!tahunAjaran || item.tahun_ajaran === tahunAjaran)
    );
  }

  public getAllNilaiMurid(): NilaiRataMuridRecord[] {
    return this.nilaiMuridItems.filter((item) => !isBKSubjectOrTeacher(item.mapel));
  }

  public async saveNilaiMurid(
    input: Omit<NilaiRataMuridRecord, 'id' | 'rata_s1' | 'rata_s2' | 'rata_total'> & { id?: string },
    gasUrl?: string
  ): Promise<NilaiRataMuridRecord> {
    const sanitizeVal = (v: number | null | undefined): number | null => {
      if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return null;
      return Math.min(100, Math.max(0, Math.round(v * 100) / 100));
    };

    const k7_s1 = sanitizeVal(input.k7_s1);
    const k7_s2 = sanitizeVal(input.k7_s2);
    const k8_s1 = sanitizeVal(input.k8_s1);
    const k8_s2 = sanitizeVal(input.k8_s2);
    const k9_s1 = sanitizeVal(input.k9_s1);
    const k9_s2 = sanitizeVal(input.k9_s2);

    const rata_s1 = this.avgNullableScores([k7_s1, k8_s1, k9_s1]);
    const rata_s2 = this.avgNullableScores([k7_s2, k8_s2, k9_s2]);
    const rata_total = this.avgNullableScores([k7_s1, k7_s2, k8_s1, k8_s2, k9_s1, k9_s2]);

    const cleanTa = (input.tahun_ajaran || '2026/2027').trim();
    const cleanNip = (input.nip || '').trim();
    const cleanMapel = (input.mapel || 'Guru Mapel').trim();
    const generatedId =
      input.id ||
      `NRM-${cleanTa.replace(/[^0-9]/g, '')}-${cleanNip.replace(/[^a-zA-Z0-9]/g, '_')}-${cleanMapel.replace(/[^a-zA-Z0-9]/g, '_')}`;

    const record: NilaiRataMuridRecord = {
      id: generatedId,
      tahun_ajaran: cleanTa,
      nip: cleanNip,
      nama: (input.nama || '').trim(),
      mapel: cleanMapel,
      k7_s1,
      k7_s2,
      k8_s1,
      k8_s2,
      k9_s1,
      k9_s2,
      rata_s1,
      rata_s2,
      rata_total,
      catatan: (input.catatan || '').trim(),
      updated_at: new Date().toISOString().split('T')[0],
      updated_by: input.updated_by || 'Admin',
    };

    const idx = this.nilaiMuridItems.findIndex(
      (r) =>
        r.id === record.id ||
        (r.tahun_ajaran === record.tahun_ajaran &&
          r.nip === record.nip &&
          r.mapel.toLowerCase() === record.mapel.toLowerCase())
    );
    if (idx >= 0) {
      this.nilaiMuridItems[idx] = record;
    } else {
      this.nilaiMuridItems.unshift(record);
    }
    this.saveNilaiMuridToStorage(this.nilaiMuridItems);

    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      this.invalidateAllReadCaches(targetGasUrl);
      try {
        await fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'saveNilaiMurid', record }),
          mode: 'no-cors',
        });
      } catch (e) {
        console.warn('Sync NilaiMurid to GAS notice:', e);
      }
    }

    return record;
  }

  public async deleteNilaiMurid(id: string, gasUrl?: string): Promise<void> {
    this.nilaiMuridItems = this.nilaiMuridItems.filter((r) => r.id !== id);
    this.saveNilaiMuridToStorage(this.nilaiMuridItems);

    const targetGasUrl = gasUrl || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
    if (targetGasUrl && targetGasUrl.startsWith('http')) {
      this.invalidateAllReadCaches(targetGasUrl);
      try {
        await fetch(targetGasUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ action: 'deleteNilaiMurid', id }),
          mode: 'no-cors',
        });
      } catch (e) {
        console.warn('Delete NilaiMurid in GAS notice:', e);
      }
    }
  }

  /**
   * Menghitung acuan Nilai Rata-rata Murid untuk Analisis PKG.
   * Mendukung 2 model periode:
   * - Calendar Year ("cal:2027"): Jan–Jun YYYY (Sem 2 TA (YYYY-1)/YYYY) + Jul–Des YYYY (Sem 1 TA YYYY/(YYYY+1))
   * - Academic Year ("ta:2026/2027"): Sem 1 & Sem 2 dalam satu Tahun Ajaran yang sama
   */
  public getPkgNilaiMuridSummary(
    nip: string,
    periodKey: string
  ): PkgNilaiMuridBridgeSummary {
    const canonNip = this.resolveCanonicalNip(nip);
    const resolvedTeacher = this.resolveTeacherRecord(nip);
    if (resolvedTeacher && isBKSubjectOrTeacher(resolvedTeacher)) {
      const isCal = periodKey.startsWith('cal:');
      const emptyGrades = { k7: null, k8: null, k9: null, rataRata: 0 };
      if (isCal) {
        const yearNum = Number(periodKey.replace('cal:', '').trim()) || 2027;
        return {
          periodMode: 'calendar',
          periodLabel: `Tahun Kalender ${yearNum} (Jan–Des ${yearNum})`,
          firstHalfLabel: `Jan–Jun ${yearNum} (Sem 2 TA ${yearNum - 1}/${yearNum})`,
          secondHalfLabel: `Jul–Des ${yearNum} (Sem 1 TA ${yearNum}/${yearNum + 1})`,
          firstHalfGrades: emptyGrades,
          secondHalfGrades: emptyGrades,
          overallRataRata: 0,
          filledCount: 0,
          mapelList: [],
          catatanList: [],
        };
      }
      if (periodKey.startsWith('sem:')) {
        const parts = periodKey.replace('sem:', '').split(':');
        const ta = (parts[0] || '2026/2027').trim();
        const semNum = parts[1] === '2' ? '2' : '1';
        const match = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
        const startYr = match ? Number(match[1]) : 2026;
        const endYr = match ? Number(match[2]) : startYr + 1;
        return {
          periodMode: 'semester',
          periodLabel:
            semNum === '1'
              ? `Semester 1 Tahun Ajaran ${ta} (Jul–Des ${startYr})`
              : `Semester 2 Tahun Ajaran ${ta} (Jan–Jun ${endYr})`,
          firstHalfLabel: semNum === '1' ? `Semester 1 (TA ${ta})` : '',
          secondHalfLabel: semNum === '2' ? `Semester 2 (TA ${ta})` : '',
          firstHalfGrades: emptyGrades,
          secondHalfGrades: emptyGrades,
          overallRataRata: 0,
          filledCount: 0,
          mapelList: [],
          catatanList: [],
        };
      }
      const ta = periodKey.replace('ta:', '').trim() || '2026/2027';
      return {
        periodMode: 'academic',
        periodLabel: `Tahun Ajaran ${ta} (Sem 1 & Sem 2)`,
        firstHalfLabel: `Semester 1 (TA ${ta})`,
        secondHalfLabel: `Semester 2 (TA ${ta})`,
        firstHalfGrades: emptyGrades,
        secondHalfGrades: emptyGrades,
        overallRataRata: 0,
        filledCount: 0,
        mapelList: [],
        catatanList: [],
      };
    }
    const teacherRecords = this.nilaiMuridItems.filter(
      (r) =>
        !isBKSubjectOrTeacher(r.mapel) &&
        (this.resolveCanonicalNip(r.nip) === canonNip ||
          (resolvedTeacher && isMatchingTeacherIdentity(r.nip, resolvedTeacher)))
    );
    const mergeGradeValues = (
      records: NilaiRataMuridRecord[],
      key: 'k7_s1' | 'k7_s2' | 'k8_s1' | 'k8_s2' | 'k9_s1' | 'k9_s2'
    ): number | null => {
      const vals = records
        .map((r) => r[key])
        .filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v) && v > 0);
      if (vals.length === 0) return null;
      return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    };

    if (periodKey.startsWith('cal:')) {
      const yearNum = Number(periodKey.replace('cal:', '').trim()) || 2027;
      const firstTa = `${yearNum - 1}/${yearNum}`;
      const secondTa = `${yearNum}/${yearNum + 1}`;

      const recsFirst = teacherRecords.filter((r) => r.tahun_ajaran === firstTa);
      const recsSecond = teacherRecords.filter((r) => r.tahun_ajaran === secondTa);

      // Paruh 1 (Jan–Jun YYYY) = Semester 2 TA (YYYY-1)/YYYY
      const k7First = mergeGradeValues(recsFirst, 'k7_s2');
      const k8First = mergeGradeValues(recsFirst, 'k8_s2');
      const k9First = mergeGradeValues(recsFirst, 'k9_s2');
      const rataFirst = this.avgNullableScores([k7First, k8First, k9First]);

      // Paruh 2 (Jul–Des YYYY) = Semester 1 TA YYYY/(YYYY+1)
      const k7Second = mergeGradeValues(recsSecond, 'k7_s1');
      const k8Second = mergeGradeValues(recsSecond, 'k8_s1');
      const k9Second = mergeGradeValues(recsSecond, 'k9_s1');
      const rataSecond = this.avgNullableScores([k7Second, k8Second, k9Second]);

      const allSlots = [k7First, k8First, k9First, k7Second, k8Second, k9Second];
      const filledCount = allSlots.filter((v) => v !== null && v > 0).length;
      const overallRataRata = this.avgNullableScores(allSlots);

      const usedRecs = [...recsFirst, ...recsSecond];
      const mapelList = Array.from(new Set(usedRecs.map((r) => r.mapel).filter(Boolean)));
      const catatanList = Array.from(new Set(usedRecs.map((r) => r.catatan || '').filter(Boolean)));

      return {
        periodMode: 'calendar',
        periodLabel: `Tahun Kalender ${yearNum} (Jan–Des ${yearNum})`,
        firstHalfLabel: `Jan–Jun ${yearNum} (Sem 2 TA ${firstTa})`,
        secondHalfLabel: `Jul–Des ${yearNum} (Sem 1 TA ${secondTa})`,
        firstHalfGrades: { k7: k7First, k8: k8First, k9: k9First, rataRata: rataFirst },
        secondHalfGrades: { k7: k7Second, k8: k8Second, k9: k9Second, rataRata: rataSecond },
        overallRataRata,
        filledCount,
        mapelList,
        catatanList,
      };
    }

    // Mode Semester Tunggal pada Tahun Ajaran Berjalan ("sem:2026/2027:1" atau "sem:2026/2027:2")
    if (periodKey.startsWith('sem:')) {
      const parts = periodKey.replace('sem:', '').split(':');
      const ta = (parts[0] || '2026/2027').trim();
      const semNum = parts[1] === '2' ? '2' : '1';
      const match = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
      const startYr = match ? Number(match[1]) : 2026;
      const endYr = match ? Number(match[2]) : startYr + 1;
      const recsTa = teacherRecords.filter((r) => r.tahun_ajaran === ta);
      const emptyGrades = { k7: null, k8: null, k9: null, rataRata: 0 };

      if (semNum === '1') {
        const k7First = mergeGradeValues(recsTa, 'k7_s1');
        const k8First = mergeGradeValues(recsTa, 'k8_s1');
        const k9First = mergeGradeValues(recsTa, 'k9_s1');
        const rataFirst = this.avgNullableScores([k7First, k8First, k9First]);
        const slots = [k7First, k8First, k9First];
        return {
          periodMode: 'semester',
          periodLabel: `Semester 1 Tahun Ajaran ${ta} (Jul–Des ${startYr})`,
          firstHalfLabel: `Semester 1 (TA ${ta})`,
          secondHalfLabel: '',
          firstHalfGrades: { k7: k7First, k8: k8First, k9: k9First, rataRata: rataFirst },
          secondHalfGrades: emptyGrades,
          overallRataRata: rataFirst,
          filledCount: slots.filter((v) => v !== null && v > 0).length,
          mapelList: Array.from(new Set(recsTa.map((r) => r.mapel).filter(Boolean))),
          catatanList: Array.from(new Set(recsTa.map((r) => r.catatan || '').filter(Boolean))),
        };
      }

      const k7Second = mergeGradeValues(recsTa, 'k7_s2');
      const k8Second = mergeGradeValues(recsTa, 'k8_s2');
      const k9Second = mergeGradeValues(recsTa, 'k9_s2');
      const rataSecond = this.avgNullableScores([k7Second, k8Second, k9Second]);
      const slots = [k7Second, k8Second, k9Second];
      return {
        periodMode: 'semester',
        periodLabel: `Semester 2 Tahun Ajaran ${ta} (Jan–Jun ${endYr})`,
        firstHalfLabel: '',
        secondHalfLabel: `Semester 2 (TA ${ta})`,
        firstHalfGrades: emptyGrades,
        secondHalfGrades: { k7: k7Second, k8: k8Second, k9: k9Second, rataRata: rataSecond },
        overallRataRata: rataSecond,
        filledCount: slots.filter((v) => v !== null && v > 0).length,
        mapelList: Array.from(new Set(recsTa.map((r) => r.mapel).filter(Boolean))),
        catatanList: Array.from(new Set(recsTa.map((r) => r.catatan || '').filter(Boolean))),
      };
    }

    // Mode Tahun Ajaran Tunggal ("ta:2026/2027")
    const ta = periodKey.replace('ta:', '').trim() || '2026/2027';
    const recsTa = teacherRecords.filter((r) => r.tahun_ajaran === ta);
    const k7First = mergeGradeValues(recsTa, 'k7_s1');
    const k8First = mergeGradeValues(recsTa, 'k8_s1');
    const k9First = mergeGradeValues(recsTa, 'k9_s1');
    const rataFirst = this.avgNullableScores([k7First, k8First, k9First]);

    const k7Second = mergeGradeValues(recsTa, 'k7_s2');
    const k8Second = mergeGradeValues(recsTa, 'k8_s2');
    const k9Second = mergeGradeValues(recsTa, 'k9_s2');
    const rataSecond = this.avgNullableScores([k7Second, k8Second, k9Second]);

    const allSlots = [k7First, k8First, k9First, k7Second, k8Second, k9Second];
    const filledCount = allSlots.filter((v) => v !== null && v > 0).length;
    const overallRataRata = this.avgNullableScores(allSlots);

    return {
      periodMode: 'academic',
      periodLabel: `Tahun Ajaran ${ta} (Sem 1 & Sem 2)`,
      firstHalfLabel: `Semester 1 (TA ${ta})`,
      secondHalfLabel: `Semester 2 (TA ${ta})`,
      firstHalfGrades: { k7: k7First, k8: k8First, k9: k9First, rataRata: rataFirst },
      secondHalfGrades: { k7: k7Second, k8: k8Second, k9: k9Second, rataRata: rataSecond },
      overallRataRata,
      filledCount,
      mapelList: Array.from(new Set(recsTa.map((r) => r.mapel).filter(Boolean))),
      catatanList: Array.from(new Set(recsTa.map((r) => r.catatan || '').filter(Boolean))),
    };
  }

  /**
   * Menghitung rekapitulasi jumlah ketidakhadiran selama 1 tahun penuh
   * beserta rincian jenis, status surat bukti, guru pengganti, dan alasan/keterangan
   * untuk dijadikan acuan Analisis PKG.
   */
  public getPkgKetidakhadiranSummary(
    teacher: Pick<User, 'nip' | 'nama' | 'nip_aliases'>,
    periodKey: string
  ): PkgKetidakhadiranSummary {
    const parseYmdDate = (raw?: string): Date | null => {
      if (!raw) return null;
      const s = String(raw).trim();
      if (!s) return null;
      const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (ymd) {
        return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
      }
      const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
      if (dmy) {
        return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
      }
      const parsed = new Date(s);
      return Number.isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
    };

    let startDate: Date;
    let endDate: Date;
    let periodLabel: string;

    if (periodKey.startsWith('cal:')) {
      const yr = Number(periodKey.replace('cal:', '').trim()) || new Date().getFullYear();
      startDate = new Date(yr, 0, 1);
      endDate = new Date(yr, 11, 31);
      periodLabel = `1 Tahun Kalender ${yr} (Jan–Des ${yr})`;
    } else if (periodKey.startsWith('sem:')) {
      const parts = periodKey.replace('sem:', '').split(':');
      const ta = (parts[0] || '2026/2027').trim();
      const semNum = parts[1] === '2' ? '2' : '1';
      const m = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
      const startYr = m ? Number(m[1]) : 2026;
      const endYr = m ? Number(m[2]) : startYr + 1;
      if (semNum === '1') {
        startDate = new Date(startYr, 6, 1); // 1 Juli
        endDate = new Date(startYr, 11, 31); // 31 Desember
        periodLabel = `Semester 1 TA ${ta} (Jul–Des ${startYr})`;
      } else {
        startDate = new Date(endYr, 0, 1); // 1 Januari
        endDate = new Date(endYr, 5, 30); // 30 Juni
        periodLabel = `Semester 2 TA ${ta} (Jan–Jun ${endYr})`;
      }
    } else {
      const ta = periodKey.replace('ta:', '').trim() || '2026/2027';
      const m = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
      const startYr = m ? Number(m[1]) : 2026;
      const endYr = m ? Number(m[2]) : startYr + 1;
      startDate = new Date(startYr, 6, 1); // 1 Juli
      endDate = new Date(endYr, 5, 30); // 30 Juni
      periodLabel = `1 Tahun Ajaran ${ta} (Jul ${startYr}–Jun ${endYr})`;
    }

    const normalizeNip = (v?: string) => (v || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
    const targetNips = new Set(
      [teacher.nip, ...(teacher.nip_aliases || [])].map(normalizeNip).filter(Boolean)
    );
    const targetName = (teacher.nama || '').trim().toLowerCase();

    const allItems = dbService.getKetidakhadiranList();
    const matchedTeacherItems = allItems.filter((item) => {
      const itemNipNorm = normalizeNip(item.nip);
      if (itemNipNorm && targetNips.has(itemNipNorm)) return true;
      if (!itemNipNorm && targetName) {
        const itemName = (item.nama || '').trim().toLowerCase();
        return itemName === targetName;
      }
      return false;
    });

    const summary: PkgKetidakhadiranSummary = {
      periodLabel,
      totalRecords: 0,
      totalDays: 0,
      nonTugasDays: 0,
      rejectedCount: 0,
      adaSuratCount: 0,
      tanpaSuratCount: 0,
      withInvalCount: 0,
      byJenis: {
        sakit: { count: 0, days: 0 },
        izin: { count: 0, days: 0 },
        cuti: { count: 0, days: 0 },
        dinasLuar: { count: 0, days: 0 },
        lainnya: { count: 0, days: 0 },
      },
      details: [],
    };

    const collected: Array<{ sortMs: number; item: PkgKetidakhadiranDetailItem }> = [];

    for (const item of matchedTeacherItems) {
      const dStart = parseYmdDate(item.tanggal_awal);
      if (!dStart) continue;
      if (dStart < startDate || dStart > endDate) continue;

      if (item.status === 'Ditolak') {
        summary.rejectedCount += 1;
        continue;
      }

      const dEndParsed = parseYmdDate(item.tanggal_akhir);
      const dEnd = dEndParsed && dEndParsed >= dStart ? dEndParsed : dStart;
      const diffMs = dEnd.getTime() - dStart.getTime();
      const days = Math.min(90, Math.max(1, Math.round(diffMs / 86_400_000) + 1));

      summary.totalRecords += 1;
      summary.totalDays += days;

      const jenisLower = (item.jenis || '').toLowerCase();
      if (jenisLower.includes('sakit')) {
        summary.byJenis.sakit.count += 1;
        summary.byJenis.sakit.days += days;
        summary.nonTugasDays += days;
      } else if (jenisLower.includes('dinas')) {
        summary.byJenis.dinasLuar.count += 1;
        summary.byJenis.dinasLuar.days += days;
      } else if (jenisLower.includes('cuti')) {
        summary.byJenis.cuti.count += 1;
        summary.byJenis.cuti.days += days;
        summary.nonTugasDays += days;
      } else if (jenisLower.includes('izin')) {
        summary.byJenis.izin.count += 1;
        summary.byJenis.izin.days += days;
        summary.nonTugasDays += days;
      } else {
        summary.byJenis.lainnya.count += 1;
        summary.byJenis.lainnya.days += days;
        summary.nonTugasDays += days;
      }

      const hasSurat =
        Boolean(item.surat_bukti_url && item.surat_bukti_url.trim()) ||
        (item.ada_surat || '').toLowerCase().includes('ada surat') ||
        (item.ada_surat || '').toLowerCase() === 'ada';
      if (hasSurat) {
        summary.adaSuratCount += 1;
      } else {
        summary.tanpaSuratCount += 1;
      }

      const invalText = (item.inval_guru || '').trim();
      if (
        invalText &&
        invalText !== '-' &&
        !invalText.toLowerCase().includes('tidak ada')
      ) {
        summary.withInvalCount += 1;
      }

      const isSingleDay = !item.tanggal_akhir || item.tanggal_akhir === item.tanggal_awal;
      collected.push({
        sortMs: dStart.getTime(),
        item: {
          tanggal: isSingleDay
            ? item.tanggal_awal
            : `${item.tanggal_awal} s.d ${item.tanggal_akhir}`,
          hari: days,
          jenis: item.jenis || 'Lainnya',
          keterangan: (item.keterangan || '').trim() || '(Tanpa keterangan rinci)',
          status: item.status || 'Menunggu Verifikasi',
          adaSurat: hasSurat ? 'Ada Surat' : 'Tidak Ada',
          invalGuru: invalText || undefined,
          catatanAdmin: (item.catatan_admin || '').trim() || undefined,
        },
      });
    }

    summary.details = collected
      .sort((a, b) => b.sortMs - a.sortMs)
      .slice(0, 30)
      .map((entry) => entry.item);

    return summary;
  }

  /**
   * Menghitung rekapitulasi ketepatan waktu & poin mingguan Piket Penyambutan.
   * Aturan: Senin–Jumat tepat waktu 05.00–06.50 WIB (100 poin/minggu, tombol dikunci s.d. Senin depan).
   * Terlambat 06.51–07.10 WIB (70 poin/minggu jika tidak tergantikan oleh hadir tepat waktu
   * di minggu yang sama). Tombol dikunci 07.11–04.59 WIB & Sabtu–Minggu. Reset setiap Senin.
   */
  public getPkgPiketSummary(
    teacher: Pick<User, 'nip' | 'nama' | 'nip_aliases'>,
    periodKey: string
  ): PkgPiketSummary {
    const parseYmdDate = (raw?: string): Date | null => {
      if (!raw) return null;
      const m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(String(raw).trim());
      if (!m) return null;
      return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    };

    let startDate: Date;
    let endDate: Date;
    let periodLabel: string;

    if (periodKey.startsWith('cal:')) {
      const yr = Number(periodKey.replace('cal:', '').trim()) || new Date().getFullYear();
      startDate = new Date(yr, 0, 1);
      endDate = new Date(yr, 11, 31);
      periodLabel = `Tahun Kalender ${yr} (Jan–Des ${yr})`;
    } else if (periodKey.startsWith('sem:')) {
      const parts = periodKey.replace('sem:', '').split(':');
      const ta = (parts[0] || '2026/2027').trim();
      const semNum = parts[1] === '2' ? '2' : '1';
      const m = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
      const startYr = m ? Number(m[1]) : 2026;
      const endYr = m ? Number(m[2]) : startYr + 1;
      if (semNum === '1') {
        startDate = new Date(startYr, 6, 1);
        endDate = new Date(startYr, 11, 31);
        periodLabel = `Semester 1 TA ${ta} (Jul–Des ${startYr})`;
      } else {
        startDate = new Date(endYr, 0, 1);
        endDate = new Date(endYr, 5, 30);
        periodLabel = `Semester 2 TA ${ta} (Jan–Jun ${endYr})`;
      }
    } else {
      const ta = periodKey.replace('ta:', '').trim() || '2026/2027';
      const m = ta.match(/(\d{4})\s*\/\s*(\d{4})/);
      const startYr = m ? Number(m[1]) : 2026;
      const endYr = m ? Number(m[2]) : startYr + 1;
      startDate = new Date(startYr, 6, 1);
      endDate = new Date(endYr, 5, 30);
      periodLabel = `Tahun Ajaran ${ta} (Jul ${startYr}–Jun ${endYr})`;
    }

    const normalizeNip = (v?: string) => (v || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
    const targetNips = new Set(
      [teacher.nip, ...(teacher.nip_aliases || [])].map(normalizeNip).filter(Boolean)
    );
    const targetName = (teacher.nama || '').trim().toLowerCase();

    const allPiket = dbService.getPiketList();
    const matched = allPiket.filter((p) => {
      const d = parseYmdDate(p.tanggal);
      if (!d || d < startDate || d > endDate) return false;
      const pNip = normalizeNip(p.nip);
      if (pNip && targetNips.has(pNip)) return true;
      if (!pNip && targetName) {
        return (p.nama || '').trim().toLowerCase() === targetName;
      }
      return false;
    });

    const weekStatusMap = new Map<string, { hasOnTime: boolean; hasLate: boolean }>();
    let lebihAwalCount = 0;
    let tepatWaktuCount = 0;
    let lateCount = 0;

    const sorted = [...matched].sort((a, b) => {
      const cmp = String(b.tanggal || '').localeCompare(String(a.tanggal || ''));
      if (cmp !== 0) return cmp;
      return String(b.jam_kehadiran || '').localeCompare(String(a.jam_kehadiran || ''));
    });

    const recentDetails: PkgPiketDetailItem[] = [];

    for (const item of sorted) {
      const wk = getIsoWeekKey(item.tanggal);
      const info = classifyPiketPunctuality(item.jam_kehadiran);
      if (wk) {
        const cur = weekStatusMap.get(wk) || { hasOnTime: false, hasLate: false };
        if (info.isOnTime) cur.hasOnTime = true;
        else if (info.status === 'terlambat') cur.hasLate = true;
        weekStatusMap.set(wk, cur);
      }

      if (info.status === 'lebih_awal') lebihAwalCount += 1;
      else if (info.status === 'tepat_waktu') tepatWaktuCount += 1;
      else if (info.status === 'terlambat') lateCount += 1;

      if (recentDetails.length < 15) {
        recentDetails.push({
          tanggal: item.tanggal,
          hari: item.hari || '-',
          jam: item.jam_kehadiran || '-',
          statusLabel: info.shortLabel,
          isOnTime: info.isOnTime,
        });
      }
    }

    let completedWeeks = 0;
    let uncompletedLateWeeks = 0;
    let totalWeeklyPoints = 0;
    weekStatusMap.forEach((st) => {
      if (st.hasOnTime) {
        completedWeeks += 1;
        totalWeeklyPoints += 100;
      } else if (st.hasLate) {
        uncompletedLateWeeks += 1;
        totalWeeklyPoints += 70;
      }
    });

    const uniqueWeeks = weekStatusMap.size;
    const scoredWeeks = completedWeeks + uncompletedLateWeeks;
    const piketScore =
      scoredWeeks > 0 ? Math.round((totalWeeklyPoints / scoredWeeks) * 10) / 10 : 0;

    const onTimeCount = lebihAwalCount + tepatWaktuCount;
    const totalCounted = onTimeCount + lateCount;
    const onTimeRate =
      totalCounted > 0 ? Math.round((onTimeCount / totalCounted) * 1000) / 10 : 0;

    return {
      periodLabel,
      totalSessions: matched.length,
      uniqueWeeks,
      completedWeeks,
      uncompletedLateWeeks,
      onTimeCount,
      lebihAwalCount,
      tepatWaktuCount,
      lateCount,
      onTimeRate,
      piketScore,
      recentDetails,
    };
  }

  // Reset all records to empty array (0 items)
  public resetToDefault(): void {
    this.items = [];
    this.supervisiItems = [];
    this.absensiItems = [];
    this.yayasanItems = [];
    this.aiPkgItems = [];
    this.nilaiMuridItems = [];
    this.saveToStorage([]);
    this.saveSupervisiToStorage([]);
    this.saveAbsensiToStorage([]);
    this.saveYayasanToStorage([]);
    this.saveAiPkgToStorage([]);
    this.saveNilaiMuridToStorage([]);
  }

  // Clear all cached penilaian items
  public clearAll(): void {
    this.items = [];
    this.supervisiItems = [];
    this.absensiItems = [];
    this.yayasanItems = [];
    this.aiPkgItems = [];
    this.nilaiMuridItems = [];
    this.saveToStorage([]);
    this.saveSupervisiToStorage([]);
    this.saveAbsensiToStorage([]);
    this.saveYayasanToStorage([]);
    this.saveAiPkgToStorage([]);
    this.saveNilaiMuridToStorage([]);
  }
}

export const penilaianService = new PenilaianService();
