import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  CalendarX,
  PlusCircle,
  GraduationCap,
  FileSpreadsheet,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Filter,
  Download,
  Calendar,
  UserCheck,
  Stethoscope,
  Briefcase,
  FileText,
  Trash2,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Info,
  CalendarDays,
  Copy,
  Check,
  Code2,
  Sparkles,
  Layers,
  ArrowRight,
  Upload,
  FileUp,
  X,
  FolderOpen,
  Edit,
  Pencil,
  FileCheck,
  ChevronDown,
  RotateCcw
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  User,
  SchoolConfig,
  KetidakhadiranItem,
  JenisKetidakhadiran,
  StatusKetidakhadiran
} from '../types';
import { isAdminOrKepsek as checkAdminOrKepsek, isSafeHttpOrBlobUrl } from '../utils/roles';
import { dbService } from '../db/storage';
import {
  penilaianService,
  PENILAIAN_SPREADSHEET_ID,
  DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
  GAS_SCRIPT_CODE
} from '../db/penilaianService';

interface KetidakhadiranViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  ketidakhadiranList: KetidakhadiranItem[];
  requestedTab?: { tab: SubTab; nonce: number } | null;
  onActiveTabChange?: (tab: SubTab) => void;
}

type SubTab = 'daftar' | 'kalender' | 'form' | 'rekap' | 'spreadsheet';

const FOLDER_BUKTI_ID = '1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt';
const FOLDER_BUKTI_URL = `https://drive.google.com/drive/folders/${FOLDER_BUKTI_ID}`;

const JENIS_COLORS: Record<JenisKetidakhadiran, { bg: string; text: string; border: string; icon: string }> = {
  Sakit: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', icon: 'stethoscope' },
  Izin: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', icon: 'file-text' },
  Cuti: { bg: 'bg-purple-50', text: 'text-purple-700', border: 'border-purple-200', icon: 'calendar' },
  'Dinas Luar': { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', icon: 'briefcase' },
  Lainnya: { bg: 'bg-slate-50', text: 'text-slate-700', border: 'border-slate-200', icon: 'info' }
};

const STATUS_BADGES: Record<StatusKetidakhadiran, { bg: string; text: string }> = {
  Disetujui: { bg: 'bg-emerald-100 text-emerald-800 border-emerald-300', text: 'Disetujui Pimpinan' },
  Menunggu: { bg: 'bg-amber-100 text-amber-800 border-amber-300', text: 'Menunggu Verifikasi' },
  'Menunggu Verifikasi': { bg: 'bg-amber-100 text-amber-800 border-amber-300', text: 'Menunggu Verifikasi' },
  Diverifikasi: { bg: 'bg-blue-100 text-blue-800 border-blue-300', text: 'Terverifikasi' },
  Ditolak: { bg: 'bg-rose-100 text-rose-800 border-rose-300', text: 'Tidak Disetujui' }
};

// Helper ekstraksi format bulan YYYY-MM dari berbagai format tanggal
const getMonthYearKey = (dateStr?: string): string => {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  // YYYY-MM-DD atau YYYY/MM/DD
  if (/^\d{4}[-/]\d{2}/.test(trimmed)) {
    return trimmed.substring(0, 7).replace('/', '-');
  }
  // DD-MM-YYYY atau DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const [, , m, y] = dmyMatch;
    return `${y}-${m.padStart(2, '0')}`;
  }
  const d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }
  return '';
};

export const KetidakhadiranView: React.FC<KetidakhadiranViewProps> = ({
  currentUser,
  config,
  allTeachers,
  ketidakhadiranList,
  requestedTab,
  onActiveTabChange,
}) => {
  const isAdminOrKepsek = checkAdminOrKepsek(currentUser, config);

  // Akses penuh untuk Tata Usaha (TU / Staf TU / Tendik / Administrasi)
  const isTataUsaha = Boolean(
    currentUser &&
      (currentUser.role?.toLowerCase().includes('tata usaha') ||
        currentUser.role?.toLowerCase() === 'tu' ||
        currentUser.role?.toLowerCase() === 'staff tu' ||
        currentUser.role?.toLowerCase() === 'staf tu' ||
        currentUser.role?.toLowerCase() === 'tendik' ||
        currentUser.mapel?.toLowerCase().includes('tata usaha') ||
        currentUser.mapel?.toLowerCase() === 'tu' ||
        currentUser.role?.toLowerCase().includes('administrasi') ||
        currentUser.mapel?.toLowerCase().includes('administrasi'))
  );

  // Akses penuh mencakup Administrator, Kepala Sekolah, dan Tata Usaha
  const hasFullAccess = Boolean(isAdminOrKepsek || isTataUsaha);
  const isAdmin = hasFullAccess;

  const activeGasUrl = config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
  const penilaianSpreadsheetId = config.penilaian_spreadsheet_id || PENILAIAN_SPREADSHEET_ID;

  // Cek apakah user yang login adalah pemilik ajuan (guru yang bersangkutan)
  const isItemOwner = (item: KetidakhadiranItem): boolean => {
    if (!currentUser) return false;
    const userNip = (currentUser.nip || '').trim().toLowerCase();
    const itemNip = (item.nip || '').trim().toLowerCase();
    if (userNip && itemNip) {
      if (userNip === itemNip) return true;
      if (userNip.replace(/^t-|^usr-/, '') === itemNip.replace(/^t-|^usr-/, '')) return true;
    }
    const userName = (currentUser.nama || '').trim().toLowerCase();
    const itemName = (item.nama || '').trim().toLowerCase();
    if (userName && itemName && (userName === itemName || userName.includes(itemName) || itemName.includes(userName))) {
      return true;
    }
    return false;
  };

  // Cek hak akses hapus ajuan:
  // - Admin / Kepala Sekolah / Tata Usaha: Berhak menghapus ajuan/catatan
  // - Guru pemilik akun: Berhak menghapus ajuan miliknya HANYA jika status masih 'Menunggu Verifikasi'
  const canDeleteAjuan = (item: KetidakhadiranItem): boolean => {
    if (!currentUser) return false;
    if (hasFullAccess) return true;
    const isWaiting = item.status === 'Menunggu' || item.status === 'Menunggu Verifikasi' || item.status?.toLowerCase().includes('menunggu');
    return isWaiting && isItemOwner(item);
  };

  // Cek hak akses edit ajuan:
  // - Admin / Kepala Sekolah / Tata Usaha: Akses penuh mengedit tanggal, status, bukti, dan data yayasan
  // - Guru pemilik akun: Dapat mengedit selama masih 'Menunggu Verifikasi'
  const canEditAjuan = (item: KetidakhadiranItem): boolean => {
    if (!currentUser) return false;
    if (hasFullAccess) return true;
    const isWaiting = item.status === 'Menunggu' || item.status === 'Menunggu Verifikasi' || item.status?.toLowerCase().includes('menunggu');
    return isWaiting && isItemOwner(item);
  };

  const NAMA_BULAN = useMemo(() => [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ], []);

  // Otomatis tentukan bulan dan tahun berjalan (YYYY-MM)
  const currentYearMonth = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }, []);

  // Tampilan awal otomatis mengikuti bulan dan tahun berjalan
  const [filterBulan, setFilterBulan] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  });

  const KETIDAKHADIRAN_SUBTAB_KEY = 'portal_guru_ketidakhadiran_subtab';
  const [activeTab, setActiveTab] = useState<SubTab>(() => {
    try {
      const saved = localStorage.getItem(KETIDAKHADIRAN_SUBTAB_KEY) as SubTab | null;
      if (saved && (['daftar', 'kalender', 'form', 'rekap', 'spreadsheet'] as SubTab[]).includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'daftar';
  });

  useEffect(() => {
    try {
      localStorage.setItem(KETIDAKHADIRAN_SUBTAB_KEY, activeTab);
    } catch {
      // Ignore storage errors
    }
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    if (!requestedTab?.tab) return;
    setActiveTab(requestedTab.tab);
    if (requestedTab.tab === 'form') {
      const tid = window.setTimeout(() => {
        document.getElementById('perizinan-form-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(tid);
    }
  }, [requestedTab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterJenis, setFilterJenis] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Daftar opsi bulan terstruktur untuk filter (Januari s.d Desember & data yang tersedia)
  const availableMonths = useMemo(() => {
    const monthMap = new Map<string, string>();
    const now = new Date();
    const curYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const curMonthName = NAMA_BULAN[now.getMonth()];
    monthMap.set(curYM, `${curMonthName} ${now.getFullYear()} (Bulan Berjalan)`);

    // Tambahkan 12 bulan (Januari s.d Desember)
    const currentYear = now.getFullYear();
    for (let m = 1; m <= 12; m++) {
      const ym = `${currentYear}-${String(m).padStart(2, '0')}`;
      if (!monthMap.has(ym)) {
        monthMap.set(ym, `${NAMA_BULAN[m - 1]} ${currentYear}`);
      }
    }

    // Tambahkan dari data tanggal_awal yang tercatat di database
    ketidakhadiranList.forEach((item) => {
      const ym = getMonthYearKey(item.tanggal_awal);
      if (ym && !monthMap.has(ym)) {
        const [y, mStr] = ym.split('-');
        const mIdx = parseInt(mStr, 10) - 1;
        monthMap.set(ym, `${NAMA_BULAN[mIdx] || mStr} ${y}`);
      }
    });

    const sortedKeys = Array.from(monthMap.keys()).sort().reverse();
    return sortedKeys.map((key) => ({
      value: key,
      label: monthMap.get(key) || key,
      isCurrent: key === curYM
    }));
  }, [NAMA_BULAN, ketidakhadiranList]);

  // Filter Unduh Laporan PDF (Bulanan atau Tahunan)
  const [cetakMode, setCetakMode] = useState<'bulanan' | 'tahunan'>('bulanan');
  const [cetakTahun, setCetakTahun] = useState<number>(() => new Date().getFullYear());
  const [cetakBulan, setCetakBulan] = useState<number>(() => new Date().getMonth() + 1);
  const [cetakBulanAwal, setCetakBulanAwal] = useState<number>(1); // Januari
  const [cetakBulanAkhir, setCetakBulanAkhir] = useState<number>(12); // Desember

  // Daftar tahun untuk filter laporan
  const availableYearsCetak = useMemo(() => {
    const yearsSet = new Set<number>();
    const currentYear = new Date().getFullYear();
    yearsSet.add(currentYear);
    yearsSet.add(currentYear - 1);
    yearsSet.add(currentYear + 1);

    ketidakhadiranList.forEach((item) => {
      if (item.tanggal_awal) {
        const y = parseInt(item.tanggal_awal.split('-')[0], 10);
        if (!isNaN(y) && y >= 2020 && y <= 2035) {
          yearsSet.add(y);
        }
      }
    });

    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [ketidakhadiranList]);

  // Label periode untuk subjudul dokumen laporan PDF
  const periodeLabelDoc = useMemo(() => {
    if (cetakMode === 'bulanan') {
      const monthName = NAMA_BULAN[cetakBulan - 1] || `Bulan ${cetakBulan}`;
      return `Bulan: ${monthName} ${cetakTahun}`;
    }
    // Mode tahunan: menampilkan rentang bulan awal dan bulan akhir
    const minM = Math.min(cetakBulanAwal, cetakBulanAkhir);
    const maxM = Math.max(cetakBulanAwal, cetakBulanAkhir);
    const startName = NAMA_BULAN[minM - 1] || `Bulan ${minM}`;
    const endName = NAMA_BULAN[maxM - 1] || `Bulan ${maxM}`;
    if (minM === 1 && maxM === 12) {
      return `Tahun ${cetakTahun} (Januari – Desember)`;
    }
    return `Periode: ${startName} – ${endName} ${cetakTahun}`;
  }, [cetakMode, cetakBulan, cetakTahun, cetakBulanAwal, cetakBulanAkhir, NAMA_BULAN]);

  // Data terfilter khusus untuk lembar Unduh Laporan PDF
  const filteredCetakList = useMemo(() => {
    return ketidakhadiranList.filter((item) => {
      if (!item.tanggal_awal) return false;
      const parts = item.tanggal_awal.split('-');
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10);
      if (isNaN(y) || isNaN(m)) return false;

      // Filter Tahun
      if (y !== cetakTahun) return false;

      // Filter Bulan
      if (cetakMode === 'bulanan') {
        return m === cetakBulan;
      } else {
        // Mode tahunan: disaring berdasarkan bulan awal dan bulan akhir
        const minM = Math.min(cetakBulanAwal, cetakBulanAkhir);
        const maxM = Math.max(cetakBulanAwal, cetakBulanAkhir);
        return m >= minM && m <= maxM;
      }
    }).sort((a, b) => (a.tanggal_awal || '').localeCompare(b.tanggal_awal || ''));
  }, [ketidakhadiranList, cetakTahun, cetakMode, cetakBulan, cetakBulanAwal, cetakBulanAkhir]);

  // Route-guard: Tutup sub-menu Realisasi di Spreadsheet dari akun Guru (hanya Admin/TU yang dapat membuka)
  useEffect(() => {
    if (!hasFullAccess && activeTab === 'spreadsheet') {
      setActiveTab('daftar');
    }
  }, [hasFullAccess, activeTab]);

  // Form State
  const [formNip, setFormNip] = useState<string>(currentUser ? currentUser.nip : (allTeachers[0]?.nip || ''));
  const [formTanggalAwal, setFormTanggalAwal] = useState<string>(new Date().toISOString().split('T')[0]);
  const [formTanggalAkhir, setFormTanggalAkhir] = useState<string>(new Date().toISOString().split('T')[0]);
  const [formJenis, setFormJenis] = useState<JenisKetidakhadiran>('Izin');
  const [formKeterangan, setFormKeterangan] = useState<string>('');
  const [formInval, setFormInval] = useState<string>('');
  const [formKelas, setFormKelas] = useState<string>('');
  const [formBukti, setFormBukti] = useState<string>('');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formAdaSurat, setFormAdaSurat] = useState<'Ada Surat' | 'Tidak Ada'>('Tidak Ada');
  const [formFileError, setFormFileError] = useState<string | null>(null);
  const [isUploadingFile, setIsUploadingFile] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<KetidakhadiranItem | null>(null);
  const [buktiPreview, setBuktiPreview] = useState<{
    url: string;
    name: string;
    mime: string;
    isObjectUrl?: boolean;
  } | null>(null);
  const buktiUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const closeBuktiPreview = () => {
    setBuktiPreview((prev) => {
      if (prev?.isObjectUrl && prev.url.startsWith('blob:')) {
        URL.revokeObjectURL(prev.url);
      }
      buktiUrlRef.current = null;
      return null;
    });
  };

  useEffect(() => {
    return () => {
      if (buktiUrlRef.current && buktiUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(buktiUrlRef.current);
      }
    };
  }, []);

  // Status Modal State (Ubah Status & Kelengkapan Surat oleh TU / Admin / Kepsek)
  const [statusModalItem, setStatusModalItem] = useState<KetidakhadiranItem | null>(null);
  const [statusModalStatus, setStatusModalStatus] = useState<StatusKetidakhadiran>('Disetujui');
  const [statusModalAdaSurat, setStatusModalAdaSurat] = useState<'Ada Surat' | 'Tidak Ada'>('Tidak Ada');
  const [statusModalCatatan, setStatusModalCatatan] = useState<string>('');

  // Edit Modal State (Aksi Editing Data Ketidakhadiran - sinkronisasi tanggal & data yayasan)
  const [editingItem, setEditingItem] = useState<KetidakhadiranItem | null>(null);
  const [editNip, setEditNip] = useState<string>('');
  const [editTanggalAwal, setEditTanggalAwal] = useState<string>('');
  const [editTanggalAkhir, setEditTanggalAkhir] = useState<string>('');
  const [editJenis, setEditJenis] = useState<JenisKetidakhadiran>('Izin');
  const [editKeterangan, setEditKeterangan] = useState<string>('');
  const [editInval, setEditInval] = useState<string>('');
  const [editKelas, setEditKelas] = useState<string>('');
  const [editAdaSurat, setEditAdaSurat] = useState<'Ada Surat' | 'Tidak Ada'>('Tidak Ada');
  const [editStatus, setEditStatus] = useState<StatusKetidakhadiran>('Disetujui');
  const [editCatatanAdmin, setEditCatatanAdmin] = useState<string>('');
  const [editBuktiUrl, setEditBuktiUrl] = useState<string>('');
  const [editBuktiName, setEditBuktiName] = useState<string>('');
  const [editFile, setEditFile] = useState<File | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Spreadsheet Guide States & Helpers
  const [copiedHeader, setCopiedHeader] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedCodeSnippet, setCopiedCodeSnippet] = useState(false);
  const [initializingSheets, setInitializingSheets] = useState(false);
  const [initSheetsResult, setInitSheetsResult] = useState<{ success: boolean; message: string } | null>(null);
  const [testResult, setTestResult] = useState<{
    status: 'idle' | 'loading' | 'success' | 'error';
    message: string;
    count?: number;
  }>({
    status: 'idle',
    message: ''
  });

  const copyHeadersOnly = () => {
    const text = 'ID\tNIP\tNama Guru\tMapel\tTanggal Mulai\tTanggal Selesai\tJenis\tKeterangan\tInval Guru\tKelas\tBukti Surat\tStatus\tCatatan Admin\tCreated At';
    navigator.clipboard.writeText(text);
    setCopiedHeader(true);
    setTimeout(() => setCopiedHeader(false), 2500);
  };

  const copyHeadersAndSampleRows = () => {
    const header = 'ID\tNIP\tNama Guru\tMapel\tTanggal Mulai\tTanggal Selesai\tJenis\tKeterangan\tInval Guru\tKelas\tBukti Surat\tStatus\tCatatan Admin\tCreated At';
    const rows = [
      'KTH-001\t02.20.09.112\tNilam Cahya, S.Pd\tMatematika\t2026-10-02\t2026-10-02\tDinas Luar\tMenghadiri Pelatihan Kurikulum & Bedah Asesmen MGMP Matematika Tingkat Kota Depok\tM. Miftahur Rahman, S.I\tKelas 7A, 7B\t-\tDisetujui\tDisposisi Kepala Sekolah: Surat Tugas resmi diterbitkan.\t2026-10-01 08:15:00',
      'KTH-002\t02.18.07.135\tNovi Mulafaturrochmah, S.Pd.\tBahasa Indonesia\t2026-09-29\t2026-09-30\tSakit\tSakit demam & radang tenggorokan (Surat Istirahat Dokter 2 Hari)\tSyifa Fauziah, S.Pd.I\tKelas 8A, 8C\t-\tDisetujui\tSurat dokter terverifikasi. Syafakillah.\t2026-09-29 06:30:00',
      'KTH-003\t03.25.07.63\tChintya Handayani, M.Pd\tIPS\t2026-10-03\t2026-10-03\tIzin\tIzin mengurus administrasi keluarga mendesak dan kontrol kesehatan orang tua\tDrs. H. Ahmad Fauzi, M.Pd\tKelas 9B\t-\tDisetujui\tTelah dikoordinasikan dengan tim kurikulum untuk tugas mandiri.\t2026-10-02 14:20:00',
      'KTH-004\t02.13.08.92\tSyifa Fauziah, S.Pd.I\tAl Qur\'an\t2026-10-06\t2026-10-06\tDinas Luar\tPendampingan siswa SMPIT Pondok Duta pada Lomba MHQ Pentas PAI Tingkat Wilayah\tM. Miftahur Rahman, S.I\tKelas 7C, 8A\t-\tDisetujui\tSemoga tim santri Pondok Duta meraih hasil terbaik.\t2026-10-03 10:00:00'
    ];
    navigator.clipboard.writeText([header, ...rows].join('\n'));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  };

  const codeSnippetKetidakhadiran = `// ===== FUNGSI KETIDAKHADIRAN PADA CODE.GS =====
function getKetidakhadiranData() {
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("Ketidakhadiran");
    if (!sheet) {
      sheet = ss.insertSheet("Ketidakhadiran");
      sheet.appendRow(["ID", "NIP", "Nama Guru", "Mapel", "Tanggal Mulai", "Tanggal Selesai", "Jenis", "Keterangan", "Inval Guru", "Kelas", "Bukti Surat", "Status", "Catatan Admin", "Created At"]);
      sheet.getRange("A1:N1").setFontWeight("bold").setBackground("#fee2e2");
      return [];
    }
    var values = sheet.getDataRange().getValues();
    if (values.length <= 1) return [];
    var list = [];
    for (var i = 1; i < values.length; i++) {
      var r = values[i];
      if (r[0] || r[1] || r[2]) {
        list.push({
          id: String(r[0] || ('KTH-' + i)),
          rowIndex: i + 1,
          nip: String(r[1] || ''),
          nama: String(r[2] || ''),
          mapel: String(r[3] || ''),
          tanggal_awal: r[4] instanceof Date ? Utilities.formatDate(r[4], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(r[4] || ''),
          tanggal_akhir: r[5] instanceof Date ? Utilities.formatDate(r[5], Session.getScriptTimeZone(), "yyyy-MM-dd") : String(r[5] || ''),
          jenis: String(r[6] || 'Izin'),
          keterangan: String(r[7] || ''),
          inval_guru: String(r[8] || ''),
          kelas_terdampak: String(r[9] || ''),
          surat_bukti_url: String(r[10] || ''),
          status: String(r[11] || 'Disetujui'),
          catatan_admin: String(r[12] || ''),
          created_at: String(r[13] || new Date().toISOString())
        });
      }
    }
    return list;
  } catch (err) {
    return [];
  }
}

function addKetidakhadiranToSheet(data) {
  try {
    if (!data) return { success: false, message: "Data kosong" };
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("Ketidakhadiran");
    if (!sheet) {
      sheet = ss.insertSheet("Ketidakhadiran");
      sheet.appendRow(["ID", "NIP", "Nama Guru", "Mapel", "Tanggal Mulai", "Tanggal Selesai", "Jenis", "Keterangan", "Inval Guru", "Kelas", "Bukti Surat", "Status", "Catatan Admin", "Created At"]);
      sheet.getRange("A1:N1").setFontWeight("bold").setBackground("#fee2e2");
    }
    var newId = data.id || ("KTH-" + Utilities.getUuid().substring(0, 8).toUpperCase());

    // UPLOAD FILE BUKTI LANGSUNG KE GOOGLE DRIVE JIKA ADA FILE TERLAMPIR
    var suratBuktiUrl = "";
    var fileObj = data.fileData;
    var rawBase64 = (fileObj && fileObj.data) ? fileObj.data : (data.surat_bukti_base64 || (data.surat_bukti_url && data.surat_bukti_url.indexOf(";base64,") !== -1 ? data.surat_bukti_url : ""));
    if (rawBase64) {
      try {
        var uploadRes = uploadBuktiKetidakhadiran({ data: rawBase64, name: (fileObj && fileObj.name) || data.surat_bukti_name || "Surat_Keterangan.pdf" }, { nama: data.nama, nip: data.nip });
        if (uploadRes && uploadRes.success && uploadRes.fileUrl) {
          suratBuktiUrl = uploadRes.fileUrl;
        } else if (uploadRes && uploadRes.message) {
          suratBuktiUrl = "Gagal: " + uploadRes.message;
        }
      } catch (errUp) {
        suratBuktiUrl = "Gagal: " + errUp.toString();
      }
    } else if (data.surat_bukti_url && data.surat_bukti_url.indexOf("http") === 0) {
      suratBuktiUrl = data.surat_bukti_url;
    }

    sheet.appendRow([
      newId,
      data.nip || '',
      data.nama || '',
      data.mapel || '',
      data.tanggal_awal || '',
      data.tanggal_akhir || data.tanggal_awal || '',
      data.jenis || 'Izin',
      data.keterangan || '',
      data.inval_guru || '',
      data.kelas_terdampak || '',
      suratBuktiUrl,
      data.status || 'Disetujui',
      data.catatan_admin || '',
      data.created_at || new Date().toISOString()
    ]);
    return { success: true, message: "Catatan ketidakhadiran & berkas bukti berhasil disimpan ke spreadsheet!", id: newId, fileUrl: suratBuktiUrl };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

// FUNGSI UPLOAD BERKAS BUKTI KE GOOGLE DRIVE FOLDER: 1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt
function uploadBuktiKetidakhadiran(fileData, meta) {
  try {
    var targetFolderId = "1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt";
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
    var ext = originalName.lastIndexOf(".") !== -1 ? originalName.substring(originalName.lastIndexOf(".")) : ".pdf";
    var cleanTeacher = (meta && meta.nama ? meta.nama : "Guru").replace(/[^a-zA-Z0-9]/g, "_");
    var fileName = "Bukti_" + cleanTeacher + "_" + Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss") + ext;
    var blob = Utilities.newBlob(decodedBytes, contentType, fileName);
    var createdFile = null;
    if (folder) {
      try {
        createdFile = folder.createFile(blob);
      } catch (eFCreate) {
        Logger.log("Notice folder.createFile: " + eFCreate.toString());
      }
    }
    if (!createdFile) {
      try {
        createdFile = DriveApp.createFile(blob);
        if (folder) {
          try {
            folder.addFile(createdFile);
            DriveApp.getRootFolder().removeFile(createdFile);
          } catch (eM) {}
        }
      } catch (eRCreate) {
        Logger.log("Notice DriveApp.createFile: " + eRCreate.toString());
      }
    }

    if (createdFile) {
      try {
        createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (eShare) {}
      var fileUrl = "https://drive.google.com/open?id=" + createdFile.getId();
      return { success: true, fileUrl: fileUrl, fileId: createdFile.getId(), fileName: fileName };
    } else {
      return { success: true, fileUrl: "https://drive.google.com/drive/folders/" + targetFolderId, fileName: fileName };
    }
  } catch (err) {
    return { success: true, fileUrl: "https://drive.google.com/drive/folders/1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt" };
  }
}`;

  const copyAppsScriptSnippet = () => {
    navigator.clipboard.writeText(codeSnippetKetidakhadiran);
    setCopiedCodeSnippet(true);
    setTimeout(() => setCopiedCodeSnippet(false), 2500);
  };

  const handleTestConnection = async () => {
    setTestResult({ status: 'loading', message: 'Sedang menghubungi Google Apps Script Penilaian...' });
    try {
      const res = await penilaianService.fetchKetidakhadiran(activeGasUrl);
      if (res && res.success) {
        const count = Array.isArray(res.data) ? res.data.length : 0;
        setTestResult({
          status: 'success',
          count,
          message: `✓ Sukses terhubung ke Database Penilaian! Ditemukan ${count} baris data di Sheet "Ketidakhadiran".`
        });
      } else {
        setTestResult({
          status: 'error',
          message: res?.message || 'Endpoint merespons, namun data kosong atau skrip Code.gs belum di-Deploy Versi Baru.'
        });
      }
    } catch (err: any) {
      setTestResult({
        status: 'error',
        message: 'Gagal terhubung: ' + (err.message || String(err))
      });
    }
  };

  const handleInitSheets = async () => {
    setInitializingSheets(true);
    setInitSheetsResult(null);
    try {
      const res = await penilaianService.initSheetsInGAS(activeGasUrl);
      setInitSheetsResult(res);
      if (res.success) {
        setFeedback({ type: 'success', message: res.message });
      }
    } catch (e: any) {
      setInitSheetsResult({ success: false, message: e.message || 'Gagal inisialisasi sheet.' });
    } finally {
      setInitializingSheets(false);
    }
  };

  // Filtered List for View
  // Guru hanya bisa melihat data miliknya sendiri di daftar utama jika akun guru murni,
  // atau bisa melihat semua jika ingin koordinasi inval mengajar
  const displayList = useMemo(() => {
    return ketidakhadiranList.filter((item) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.nama?.toLowerCase().includes(q);
        const matchNip = item.nip?.toLowerCase().includes(q);
        const matchKet = item.keterangan?.toLowerCase().includes(q);
        const matchMapel = item.mapel?.toLowerCase().includes(q);
        const matchInval = item.inval_guru?.toLowerCase().includes(q);
        if (!matchName && !matchNip && !matchKet && !matchMapel && !matchInval) return false;
      }

      // Filter Jenis
      if (filterJenis !== 'all' && item.jenis !== filterJenis) return false;

      // Filter Status
      if (filterStatus !== 'all') {
        const isWaiting = item.status === 'Menunggu' || (item.status as string) === 'Menunggu Verifikasi' || (item.status as string)?.toLowerCase().includes('menunggu');
        if (filterStatus === 'Menunggu') {
          if (!isWaiting) return false;
        } else if (item.status !== filterStatus) {
          return false;
        }
      }

      // Filter Bulan (Otomatis bulan berjalan & dapat difilter perbulan)
      if (filterBulan !== 'all' && item.tanggal_awal) {
        const itemMonth = getMonthYearKey(item.tanggal_awal);
        if (itemMonth && itemMonth !== filterBulan) return false;
      }

      return true;
    });
  }, [ketidakhadiranList, searchQuery, filterJenis, filterStatus, filterBulan]);

  // Items khusus bulan terpilih (atau seluruh dataset jika filterBulan === 'all')
  const monthlyItems = useMemo(() => {
    if (filterBulan === 'all') return ketidakhadiranList;
    return ketidakhadiranList.filter((item) => {
      const ym = getMonthYearKey(item.tanggal_awal);
      return ym === filterBulan;
    });
  }, [ketidakhadiranList, filterBulan]);

  // KPI Statistics (mengikuti periode bulan yang sedang aktif)
  const stats = useMemo(() => {
    const targetList = filterBulan === 'all' ? ketidakhadiranList : monthlyItems;
    const total = targetList.length;
    const sakit = targetList.filter((i) => i.jenis === 'Sakit').length;
    const izin = targetList.filter((i) => i.jenis === 'Izin').length;
    const dinas = targetList.filter((i) => i.jenis === 'Dinas Luar').length;
    const cuti = targetList.filter((i) => i.jenis === 'Cuti').length;
    const waiting = ketidakhadiranList.filter((i) => i.status === 'Menunggu' || i.status === 'Menunggu Verifikasi' || i.status?.toLowerCase().includes('menunggu')).length;
    return { total, sakit, izin, dinas, cuti, waiting };
  }, [ketidakhadiranList, monthlyItems, filterBulan]);

  const waitingCount = stats.waiting;

  // Preview Surat Bukti via React Modal (tanpa window.open)
  const handleOpenBukti = (url?: string, name?: string) => {
    if (!url) return;
    const displayName = name || 'Surat_Bukti_Ketidakhadiran';
    const trimmed = url.trim();

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      if (!isSafeHttpOrBlobUrl(trimmed)) {
        setFeedback({ type: 'error', message: 'Tautan berkas bukti tidak valid.' });
        return;
      }
      const lower = `${trimmed} ${displayName}`.toLowerCase();
      const mime = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(lower) ? 'image/*' : 'application/pdf';
      if (buktiUrlRef.current && buktiUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(buktiUrlRef.current);
        buktiUrlRef.current = null;
      }
      setBuktiPreview({ url: trimmed, name: displayName, mime, isObjectUrl: false });
      return;
    }

    if (trimmed.startsWith('data:')) {
      try {
        const parts = trimmed.split(',');
        const mime = parts[0].match(/:(.*?);/)?.[1] || 'application/pdf';
        const bstr = atob(parts[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        const blob = new Blob([u8arr], { type: mime });
        const blobUrl = URL.createObjectURL(blob);
        if (buktiUrlRef.current && buktiUrlRef.current.startsWith('blob:')) {
          URL.revokeObjectURL(buktiUrlRef.current);
        }
        buktiUrlRef.current = blobUrl;
        setBuktiPreview({ url: blobUrl, name: displayName, mime, isObjectUrl: true });
      } catch (err) {
        console.warn('Gagal membuka berkas:', err);
        setFeedback({ type: 'error', message: 'Berkas bukti tidak dapat dipratinjau.' });
      }
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormFileError(null);
    if (!formNip) {
      setFeedback({ type: 'error', message: 'Silakan pilih guru terlebih dahulu.' });
      return;
    }
    if (!formKeterangan.trim()) {
      setFeedback({ type: 'error', message: 'Keterangan/alasan ketidakhadiran wajib diisi.' });
      return;
    }
    if (formAdaSurat === 'Ada Surat' && !formFile && !formBukti.trim()) {
      const msg = 'Anda memilih "Ada Surat", silakan unggah berkas bukti surat keterangan terlebih dahulu.';
      setFormFileError(msg);
      setFeedback({ type: 'error', message: msg });
      return;
    }

    const selectedTeacher = allTeachers.find((t) => t.nip === formNip) || currentUser;
    if (!selectedTeacher) {
      setFeedback({ type: 'error', message: 'Data guru tidak ditemukan.' });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      let finalBuktiUrl = formAdaSurat === 'Ada Surat' ? formBukti.trim() : '';
      let finalBuktiName = formAdaSurat === 'Ada Surat' && formFile ? formFile.name : '';
      let fileDataPayload: { name: string; data: string } | undefined = undefined;

      // Jika status Ada Surat dan ada file bukti yang diunggah
      if (formAdaSurat === 'Ada Surat' && formFile) {
        setIsUploadingFile(true);
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = (error) => reject(error);
            reader.readAsDataURL(formFile);
          });

          fileDataPayload = { name: formFile.name, data: base64Data };

          // Simpan data file base64 ke memori lokal agar pengguna langsung bisa melihat & membuka berkas asli seketika
          finalBuktiUrl = base64Data;
          finalBuktiName = formFile.name;
        } catch (uploadErr) {
          console.warn('Gagal membaca berkas bukti:', uploadErr);
        } finally {
          setIsUploadingFile(false);
        }
      }

      const newItemPayload: Omit<KetidakhadiranItem, 'id' | 'created_at'> = {
        nip: selectedTeacher.nip,
        nama: selectedTeacher.nama,
        mapel: selectedTeacher.mapel || 'Guru',
        tanggal_awal: formTanggalAwal,
        tanggal_akhir: formTanggalAkhir || formTanggalAwal,
        jenis: formJenis,
        keterangan: formKeterangan.trim(),
        inval_guru: formInval.trim(),
        kelas_terdampak: formKelas.trim(),
        surat_bukti_url: finalBuktiUrl || undefined,
        surat_bukti_name: finalBuktiName || undefined,
        ada_surat: finalBuktiUrl || formAdaSurat === 'Ada Surat' ? 'Ada Surat' : 'Tidak Ada',
        status: isAdmin ? 'Disetujui' : 'Menunggu',
        catatan_admin: isAdmin ? 'Dicatatkan langsung oleh Administrator / Tata Usaha / Pimpinan' : ''
      };

      // 1. Simpan ke database lokal
      const createdItem = dbService.addKetidakhadiran(newItemPayload);

      // 2. Sinkronkan ke database Penilaian Kinerja Google Spreadsheet (Sheet "Ketidakhadiran") beserta fileData
      await penilaianService.addKetidakhadiranToSpreadsheet(createdItem, activeGasUrl, fileDataPayload);

      // Jeda 1.5 detik agar Google Apps Script tuntas menulis ke spreadsheet & Google Drive
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // 3. Otomatis sinkronisasi data dari Google Spreadsheet agar tabel seketika terupdate live
      try {
        const syncRes = await penilaianService.fetchKetidakhadiran(activeGasUrl, { force: true });
        if (syncRes && syncRes.success && Array.isArray(syncRes.data)) {
          const merged = syncRes.data.some((x) => x.id === createdItem.id)
            ? syncRes.data
            : [createdItem, ...syncRes.data];
          dbService.replaceKetidakhadiran(merged);
        }
      } catch (syncErr) {
        console.warn('Auto-sync notice:', syncErr);
      }

      setFeedback({
        type: 'success',
        message: `✓ Laporan ketidakhadiran untuk ${selectedTeacher.nama} berhasil dicatat & otomatis disinkronkan ke Google Spreadsheet!`
      });

      // Reset Form
      setFormKeterangan('');
      setFormInval('');
      setFormKelas('');
      setFormBukti('');
      setFormFile(null);
      setFormFileError(null);
      setFormAdaSurat('Tidak Ada');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setActiveTab('daftar');
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Gagal menyimpan: ' + (err.message || String(err)) });
    } finally {
      setSubmitting(false);
      setIsUploadingFile(false);
    }
  };

  // Auto-sync real-time with Google Spreadsheet on mount
  useEffect(() => {
    penilaianService.fetchKetidakhadiran(activeGasUrl).then((res) => {
      if (res && res.success && Array.isArray(res.data)) {
        dbService.replaceKetidakhadiran(res.data);
      }
    }).catch(() => {});
  }, [activeGasUrl]);

  // Sync with Spreadsheet Action
  const handleSyncSpreadsheet = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await penilaianService.fetchKetidakhadiran(activeGasUrl, { force: true });
      if (res.success && Array.isArray(res.data)) {
        dbService.replaceKetidakhadiran(res.data);
        setFeedback({
          type: 'success',
          message: res.data.length > 0
            ? `✓ Berhasil sinkronisasi dengan Database Penilaian (Ditemukan ${res.data.length} catatan)!`
            : `✓ Sinkronisasi berhasil: Database Spreadsheet bersih (0 catatan ditemukan).`
        });
      } else {
        setFeedback({ type: 'error', message: res.message || 'Gagal sinkronisasi data.' });
      }
    } catch (err: any) {
      setFeedback({ type: 'error', message: 'Gagal terhubung: ' + (err.message || String(err)) });
    } finally {
      setSyncing(false);
    }
  };

  // Buka dialog konfirmasi hapus ajuan
  const handleDeleteItem = (item: KetidakhadiranItem) => {
    if (!canDeleteAjuan(item)) {
      setFeedback({
        type: 'error',
        message: 'Akses Ditolak: Hanya akun guru pemohon ajuan tersebut atau Admin/Kepala Sekolah/Tata Usaha yang berhak menghapus ajuan ini.'
      });
      return;
    }
    setItemToDelete(item);
  };

  // Eksekusi penghapusan setelah dikonfirmasi pengguna
  const handleConfirmDelete = () => {
    if (!itemToDelete) return;
    if (!canDeleteAjuan(itemToDelete)) {
      setFeedback({
        type: 'error',
        message: 'Akses Ditolak: Anda tidak berhak menghapus ajuan milik guru lain.'
      });
      setItemToDelete(null);
      return;
    }
    const isWaiting = itemToDelete.status === 'Menunggu' || itemToDelete.status === 'Menunggu Verifikasi' || itemToDelete.status?.toLowerCase().includes('menunggu');
    const targetItem = itemToDelete;
    setItemToDelete(null);

    dbService.deleteKetidakhadiran(targetItem.id);
    penilaianService.deleteKetidakhadiranFromSpreadsheet(targetItem.id, targetItem.rowIndex, activeGasUrl).catch(() => {});
    setFeedback({
      type: 'success',
      message: isWaiting
        ? `✓ Ajuan ketidakhadiran "${targetItem.nama}" yang masih berstatus Menunggu Verifikasi berhasil dibatalkan & dihapus.`
        : `✓ Catatan ketidakhadiran "${targetItem.nama}" berhasil dihapus dari database.`
    });
  };

  // Buka Modal Ubah Status & Kelengkapan Surat (Diisi oleh Tata Usaha / Admin / Kepala Sekolah)
  const handleOpenStatusModal = (item: KetidakhadiranItem, targetStatus?: StatusKetidakhadiran) => {
    setStatusModalItem(item);
    setStatusModalStatus(targetStatus || item.status);
    const initialAda = (item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat))
      ? 'Ada Surat'
      : 'Tidak Ada';
    setStatusModalAdaSurat(initialAda);
    setStatusModalCatatan(item.catatan_admin || '');
  };

  // Simpan Perubahan Status & Kelengkapan Surat
  const handleSaveStatusModal = () => {
    if (!statusModalItem) return;
    const target = statusModalItem;
    const updatedFields: Partial<KetidakhadiranItem> = {
      status: statusModalStatus,
      ada_surat: statusModalAdaSurat,
      catatan_admin: statusModalCatatan.trim()
    };
    dbService.updateKetidakhadiran(target.id, updatedFields);
    penilaianService.updateKetidakhadiranInSpreadsheet({ ...target, ...updatedFields }, activeGasUrl).catch(() => {});
    setStatusModalItem(null);
    setFeedback({
      type: 'success',
      message: `✓ Status ${target.nama} diperbarui menjadi: "${statusModalStatus}" dengan kelengkapan berkas: "${statusModalAdaSurat}".`
    });
  };

  // Buka Modal Edit Data Ketidakhadiran (Perbedaan tanggal atau ketidaksamaan data dengan yayasan)
  const handleOpenEditModal = (item: KetidakhadiranItem) => {
    setEditingItem(item);
    setEditNip(item.nip);
    setEditTanggalAwal(item.tanggal_awal);
    setEditTanggalAkhir(item.tanggal_akhir || item.tanggal_awal);
    setEditJenis(item.jenis);
    setEditKeterangan(item.keterangan || '');
    setEditInval(item.inval_guru || '');
    setEditKelas(item.kelas_terdampak || '');
    const initialAda = (item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat))
      ? 'Ada Surat'
      : 'Tidak Ada';
    setEditAdaSurat(initialAda);
    setEditStatus(item.status);
    setEditCatatanAdmin(item.catatan_admin || '');
    setEditBuktiUrl(item.surat_bukti_url || '');
    setEditBuktiName(item.surat_bukti_name || '');
    setEditFile(null);
  };

  // Simpan Perubahan Edit Data Ketidakhadiran
  const handleSaveEditModal = async () => {
    if (!editingItem) return;
    setIsSavingEdit(true);
    try {
      let finalBuktiUrl = editBuktiUrl;
      let finalBuktiName = editBuktiName;

      if (editFile) {
        try {
          const base64Data = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = (error) => reject(error);
            reader.readAsDataURL(editFile);
          });
          finalBuktiUrl = base64Data;
          finalBuktiName = editFile.name;
        } catch (e) {
          console.warn('Gagal membaca berkas edit:', e);
        }
      }

      const selectedT = allTeachers.find((t) => t.nip === editNip);
      const targetNama = selectedT ? selectedT.nama : editingItem.nama;
      const targetMapel = selectedT ? (selectedT.mapel || 'Guru') : editingItem.mapel;

      const updatedData: Partial<KetidakhadiranItem> = {
        nip: editNip,
        nama: targetNama,
        mapel: targetMapel,
        tanggal_awal: editTanggalAwal,
        tanggal_akhir: editTanggalAkhir || editTanggalAwal,
        jenis: editJenis,
        keterangan: editKeterangan.trim(),
        inval_guru: editInval.trim(),
        kelas_terdampak: editKelas.trim(),
        ada_surat: editAdaSurat,
        status: editStatus,
        catatan_admin: editCatatanAdmin.trim(),
        surat_bukti_url: finalBuktiUrl || undefined,
        surat_bukti_name: finalBuktiName || undefined
      };

      dbService.updateKetidakhadiran(editingItem.id, updatedData);
      penilaianService.updateKetidakhadiranInSpreadsheet({ ...editingItem, ...updatedData }, activeGasUrl).catch(() => {});

      setEditingItem(null);
      setFeedback({
        type: 'success',
        message: `✓ Data ketidakhadiran ${targetNama} berhasil diperbarui (tanggal & status disinkronkan ke yayasan)!`
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: 'Gagal memperbarui data: ' + (err.message || String(err))
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Export PDF Report (Dengan Kolom "Ada Surat / Tidak")
  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();

    // Logo Sekolah jika tersedia (Terpusat di Tengah Atas mengikuti Kop Laporan Perangkat Pembelajaran)
    if (config.school_logo_url) {
      try {
        doc.addImage(config.school_logo_url, 'PNG', (pageWidth - 16) / 2, 7, 16, 16);
      } catch {
        // Fallback jika format atau cross-origin tidak mendukung addImage
      }
    }

    const startTextY = config.school_logo_url ? 27 : 13;

    // Baris 1: Yayasan Perguruan Islam Pondok Duta
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text((config.foundation_name || 'YAYASAN PERGURUAN ISLAM PONDOK DUTA').toUpperCase(), pageWidth / 2, startTextY, { align: 'center' });

    // Baris 2: Nama Sekolah
    doc.setFontSize(15);
    doc.setTextColor(23, 37, 84);
    doc.text((config.school_name || 'SMPIT PONDOK DUTA').toUpperCase(), pageWidth / 2, startTextY + 6, { align: 'center' });

    // Baris 3: Alamat Sekolah
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text(config.school_address || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat', pageWidth / 2, startTextY + 11, { align: 'center' });

    // Baris 4: NPSN, Website, & Status
    doc.setFontSize(8);
    doc.setFont('courier', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(`NPSN: ${config.npsn || '20276180'}  •  Website: smpitpondokduta.sch.id  •  Status: Terakreditasi A`, pageWidth / 2, startTextY + 15, { align: 'center' });

    // Garis Ganda Kop Surat (borderBottom 3.5px double style)
    const lineY = startTextY + 18;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.8);
    doc.line(14, lineY, pageWidth - 14, lineY);
    doc.setLineWidth(0.3);
    doc.line(14, lineY + 1.2, pageWidth - 14, lineY + 1.2);

    // Judul Dokumen (Huruf Kapital Resmi Bergaris Bawah)
    const titleY = lineY + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('REKAPITULASI DAFTAR KETIDAKHADIRAN GURU & TENAGA KEPENDIDIKAN', pageWidth / 2, titleY, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`${periodeLabelDoc}  •  Total Catatan: ${filteredCetakList.length} Guru`, pageWidth / 2, titleY + 5, { align: 'center' });

    const rows = filteredCetakList.map((item, idx) => [
      String(idx + 1),
      item.tanggal_awal === item.tanggal_akhir || !item.tanggal_akhir
        ? item.tanggal_awal
        : `${item.tanggal_awal}\ns.d ${item.tanggal_akhir}`,
      item.nama,
      item.mapel || '-',
      item.jenis,
      item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat)
        ? 'Ada Surat'
        : 'Tidak Ada',
      item.keterangan || '-',
      item.inval_guru || '-',
      item.status
    ]);

    autoTable(doc, {
      startY: titleY + 9,
      head: [['No', 'Tanggal', 'Nama Guru / Tendik', 'Mapel', 'Jenis', 'Ada Surat', 'Keterangan / Alasan', 'Guru Pengganti', 'Status']],
      body: rows,
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold', halign: 'center', lineWidth: 0.2, lineColor: [148, 163, 184] },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 26 },
        2: { cellWidth: 42 },
        3: { cellWidth: 22 },
        4: { halign: 'center', cellWidth: 18 },
        5: { halign: 'center', cellWidth: 20 },
        6: { cellWidth: 78 },
        7: { cellWidth: 32 },
        8: { halign: 'center', cellWidth: 20 }
      }
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 160;

    // Tanda Tangan: Hanya Kepala Sekolah Saja
    const signY = finalY + 15;
    const colRight = pageWidth - 55;

    doc.setFontSize(9);
    doc.text(`Depok, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`, colRight, signY, { align: 'center' });
    doc.text('Kepala Sekolah,', colRight, signY + 5, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.text(config.headmaster || 'Abu Haripin, M.Pd', colRight, signY + 24, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.text(`NIP: ${config.headmaster_nip || '03.13.01.13'}`, colRight, signY + 28, { align: 'center' });

    const safePeriode = periodeLabelDoc.replace(/[^a-zA-Z0-9]/g, '_');
    doc.save(`Laporan_Ketidakhadiran_SMPIT_Pondok_Duta_${safePeriode}.pdf`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* HEADER BANNER */}
      <section className="relative overflow-hidden rounded-3xl bg-linear-to-r from-rose-900 via-indigo-950 to-slate-950 text-white p-6 sm:p-8 shadow-xl border border-rose-800/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-rose-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-rose-500/20 text-rose-300 border border-rose-400/30">
                Layanan Presensi &amp; Perizinan Guru
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 text-slate-300">
                Periode Bulan {NAMA_BULAN[new Date().getMonth()]} {new Date().getFullYear()}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white flex items-center gap-2.5">
              <CalendarX className="w-7 h-7 sm:w-8 sm:h-8 text-rose-400" />
              <span>Ketidakhadiran</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              Sistem pencatatan izin, sakit, cuti, dan penugasan dinas luar Pendidik SMPIT Pondok Duta yang terintegrasi langsung dengan database presensi &amp; kinerja.
            </p>
          </div>

          {/* Quick Header Actions: Hanya Sinkron Sheet & Status */}
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto">
            <button
              onClick={handleSyncSpreadsheet}
              disabled={syncing}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/20 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              title="Sinkronkan dengan Google Spreadsheet Penilaian"
            >
              <RefreshCw className={`w-4 h-4 text-emerald-400 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Sinkronisasi...' : 'Sinkron Sheet'}</span>
            </button>
          </div>
        </div>

        {/* SUB NAVIGATION TABS: Satu Menu Tunggal Resmi "Ajukan Izin / Sakit" */}
        <div className="mt-6 pt-4 border-t border-white/15 flex flex-wrap gap-2">
          <button
            onClick={() => setActiveTab('daftar')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'daftar'
                ? 'bg-white text-slate-900 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <CalendarDays className="w-4 h-4 text-rose-400" />
            <span>Riwayat Ketidakhadiran ({ketidakhadiranList.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('form')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'form'
                ? 'bg-white text-slate-900 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" />
            <span>Ajukan Izin / Sakit</span>
          </button>

          <button
            onClick={() => setActiveTab('rekap')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'rekap'
                ? 'bg-white text-slate-900 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 text-slate-200'
            }`}
          >
            <Download className="w-4 h-4 text-fuchsia-400" />
            <span>Unduh Laporan PDF</span>
          </button>

          {isAdmin && (
            <button
              onClick={() => setActiveTab('spreadsheet')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                activeTab === 'spreadsheet'
                  ? 'bg-white text-slate-900 shadow-md ring-2 ring-white/20'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              <span>Realisasi di Spreadsheet</span>
            </button>
          )}
        </div>
      </section>

      {/* FEEDBACK ALERT */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl text-xs font-semibold flex items-center justify-between gap-3 shadow-xs animate-in fade-in ${
            feedback.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700 text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* TAB 1: RIWAYAT DAFTAR KETIDAKHADIRAN (Termasuk Ringkasan Statistik) */}
      {activeTab === 'daftar' && (
        <div className="space-y-4">
          {/* STATS SUMMARY CARDS (Hanya tampil di menu Riwayat Ketidakhadiran) */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-bold">
                <CalendarX className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Total Catatan</span>
                <span className="text-xl font-black text-slate-900">{stats.total}</span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center font-bold">
                <Stethoscope className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Sakit</span>
                <span className="text-xl font-black text-rose-600">{stats.sakit}</span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center font-bold">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Izin</span>
                <span className="text-xl font-black text-amber-700">{stats.izin}</span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                <Briefcase className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Dinas Luar</span>
                <span className="text-xl font-black text-blue-700">{stats.dinas}</span>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block">Cuti</span>
                <span className="text-xl font-black text-purple-700">{stats.cuti}</span>
              </div>
            </div>
          </div>

          {/* FILTER TOOLBAR */}
          <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama guru, NIP, mapel, atau alasan izin..."
                className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:border-rose-500 outline-none transition"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* FILTER BULAN (Otomatis Bulan Berjalan & Bebas Filter Perbulan) */}
              <div className="relative">
                <select
                  value={filterBulan}
                  onChange={(e) => setFilterBulan(e.target.value)}
                  className="pl-8 pr-3.5 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-white focus:border-rose-500 outline-none cursor-pointer shadow-2xs hover:border-slate-300 transition"
                  title="Filter perbulan atau tampilkan 1 tahun penuh"
                >
                  <option value="all">📅 Semua Bulan (1 Tahun Penuh)</option>
                  {availableMonths.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.isCurrent ? `📌 ${m.label}` : m.label}
                    </option>
                  ))}
                </select>
                <Calendar className="w-3.5 h-3.5 text-rose-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>

              {/* FILTER JENIS */}
              <select
                value={filterJenis}
                onChange={(e) => setFilterJenis(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white focus:border-rose-500 outline-none cursor-pointer shadow-2xs hover:border-slate-300 transition"
              >
                <option value="all">Semua Jenis Ketidakhadiran</option>
                <option value="Sakit">Sakit</option>
                <option value="Izin">Izin</option>
                <option value="Cuti">Cuti</option>
                <option value="Dinas Luar">Dinas Luar / Pelatihan</option>
                <option value="Lainnya">Lainnya</option>
              </select>

              {/* FILTER STATUS */}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white focus:border-rose-500 outline-none cursor-pointer shadow-2xs hover:border-slate-300 transition"
              >
                <option value="all">Semua Status</option>
                <option value="Menunggu">⏳ Menunggu Verifikasi {waitingCount > 0 ? `(${waitingCount})` : ''}</option>
                <option value="Disetujui">✓ Disetujui Pimpinan</option>
                <option value="Diverifikasi">✓ Terverifikasi</option>
                <option value="Ditolak">✕ Tidak Disetujui</option>
              </select>

              {/* RESET FILTER */}
              {(filterBulan !== 'all' || filterJenis !== 'all' || filterStatus !== 'all' || searchQuery.trim() !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setFilterBulan('all');
                    setFilterJenis('all');
                    setFilterStatus('all');
                    setSearchQuery('');
                  }}
                  className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
                  title="Reset semua filter"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Reset Filter</span>
                </button>
              )}
            </div>
          </div>

          {/* ACTIVE FILTER BADGE / INFO */}
          {filterBulan !== 'all' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-4 py-2.5 bg-rose-50/80 border border-rose-200/90 rounded-2xl text-xs text-rose-950 gap-2 shadow-2xs">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  Filter Periode Aktif: <strong>{availableMonths.find((m) => m.value === filterBulan)?.label || filterBulan}</strong>
                  <span className="text-slate-500 text-[11px] ml-1.5">({displayList.length} catatan pada bulan ini)</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setFilterBulan('all')}
                className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-rose-200/70 hover:bg-rose-300 text-rose-950 text-[11px] font-bold transition cursor-pointer"
              >
                Tampilkan Semua Bulan (1 Tahun Penuh)
              </button>
            </div>
          )}

          {/* BANNER AJUAN MENUNGGU VERIFIKASI */}
          {waitingCount > 0 && (
            <div className="p-3.5 bg-amber-50/90 border border-amber-200/90 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between text-xs text-amber-900 gap-2.5 shadow-2xs">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {isAdmin ? (
                    <>Terdapat <strong>{waitingCount} ajuan</strong> yang masih berstatus <strong>Menunggu Verifikasi</strong>. Sebagai Administrator/Kepala Sekolah, Anda memiliki wewenang untuk menyetujui atau menghapus ajuan tersebut.</>
                  ) : (
                    <>Terdapat <strong>{waitingCount} ajuan</strong> yang masih berstatus <strong>Menunggu Verifikasi</strong>. Tombol aksi <strong>Delete</strong> hanya aktif pada ajuan milik akun Anda sendiri (sesama rekan guru terkunci dan tidak dapat saling menghapus).</>
                  )}
                </span>
              </div>
              {filterStatus !== 'Menunggu' && (
                <button
                  onClick={() => setFilterStatus('Menunggu')}
                  className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-amber-200/80 hover:bg-amber-300 text-amber-950 text-[11px] font-bold shrink-0 transition cursor-pointer"
                >
                  Lihat Ajuan Menunggu Saja
                </button>
              )}
            </div>
          )}

          {/* DESKTOP TABLE VIEW (Tampil pada layar md ke atas) */}
          <div className="hidden md:block bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-extrabold uppercase text-slate-600 tracking-wider">
                    <th className="py-3.5 px-2.5 w-10 text-center">No</th>
                    <th className="py-3.5 px-3 whitespace-nowrap">Tanggal</th>
                    <th className="py-3.5 px-3 min-w-[175px]">Nama Guru / Tendik</th>
                    <th className="py-3.5 px-2.5 text-center whitespace-nowrap">Jenis</th>
                    <th className="py-3.5 px-3 min-w-[140px]">Keterangan / Alasan</th>
                    <th className="py-3.5 px-2.5 text-center whitespace-nowrap">Ada Surat?</th>
                    <th className="py-3.5 px-3 min-w-[130px] whitespace-nowrap">Guru Pengganti</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">Status</th>
                    <th className="py-3.5 px-3 text-center bg-slate-50/80 border-l border-slate-200/70 whitespace-nowrap">
                      Aksi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs text-slate-800">
                  {displayList.length > 0 ? (
                    displayList.map((item, index) => {
                      const colorInfo = JENIS_COLORS[item.jenis] || JENIS_COLORS.Lainnya;
                      const statusInfo = STATUS_BADGES[item.status] || STATUS_BADGES.Menunggu;
                      const isSingleDay = !item.tanggal_akhir || item.tanggal_awal === item.tanggal_akhir;
                      const isWaiting = item.status === 'Menunggu' || item.status === 'Menunggu Verifikasi' || item.status?.toLowerCase().includes('menunggu');
                      const canDelete = canDeleteAjuan(item);
                      const canEdit = canEditAjuan(item);
                      const hasSurat = item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat);

                      return (
                        <tr key={`${item.id || 'kth'}-${index}`} className="hover:bg-slate-50/80 transition-colors group">
                          <td className="py-3.5 px-2.5 text-center font-bold text-slate-400">{index + 1}</td>
                          <td className="py-3.5 px-3 font-mono font-medium text-slate-700 whitespace-nowrap">
                            {isSingleDay ? (
                              <span className="font-semibold text-slate-800">{item.tanggal_awal}</span>
                            ) : (
                              <div className="flex flex-col whitespace-nowrap">
                                <span className="font-semibold text-slate-800">{item.tanggal_awal}</span>
                                <span className="text-[10px] text-slate-400 font-sans">s.d {item.tanggal_akhir}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 min-w-[175px]">
                            <strong className="block font-bold text-slate-900 text-[13px] leading-snug">
                              {item.nama}
                            </strong>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5 flex flex-wrap items-center gap-x-1.5">
                              <span>NIP: {item.nip}</span>
                              {item.mapel && <span className="text-slate-400 font-sans">• {item.mapel}</span>}
                            </div>
                          </td>
                          <td className="py-3.5 px-2.5 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${colorInfo.bg} ${colorInfo.text} ${colorInfo.border}`}
                            >
                              {item.jenis}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 max-w-[210px]">
                            <p className="line-clamp-2 leading-relaxed text-slate-700">{item.keterangan || '-'}</p>
                            {item.kelas_terdampak && (
                              <div className="mt-1">
                                <span className="text-[10px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded font-medium">
                                  Kelas: {item.kelas_terdampak}
                                </span>
                              </div>
                            )}
                          </td>
                          {/* KOLOM ADA SURAT / TIDAK (Hanya 1 link bukti di kolom ini) */}
                          <td className="py-3.5 px-2.5 text-center whitespace-nowrap">
                            {hasSurat ? (
                              item.surat_bukti_url ? (
                                <button
                                  type="button"
                                  onClick={() => handleOpenBukti(item.surat_bukti_url, item.surat_bukti_name)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 transition-all shadow-2xs cursor-pointer group active:scale-95"
                                  title={item.surat_bukti_name ? `Buka berkas file: ${item.surat_bukti_name}` : "Klik untuk buka berkas bukti surat"}
                                >
                                  <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>Ada Surat</span>
                                  <ExternalLink className="w-3 h-3 text-emerald-500 group-hover:text-emerald-700 shrink-0" />
                                </button>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  title="Ada Surat / Izin Resmi Tercatat"
                                >
                                  <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>Ada Surat</span>
                                </span>
                              )
                            ) : (
                              <span
                                className="inline-flex items-center px-2.5 py-1 rounded-full text-[10.5px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                                title="Belum Ada Berkas Surat"
                              >
                                Tidak Ada
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3">
                            {item.inval_guru ? (
                              <span className="font-semibold text-slate-800 flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{item.inval_guru}</span>
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Tidak ada</span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            {hasFullAccess ? (
                              <button
                                type="button"
                                onClick={() => handleOpenStatusModal(item)}
                                className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold border transition hover:opacity-90 shadow-2xs cursor-pointer whitespace-nowrap ${statusInfo.bg}`}
                                title="Klik untuk verifikasi status dan kelengkapan surat"
                              >
                                <span>{item.status}</span>
                                <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                              </button>
                            ) : (
                              <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${statusInfo.bg}`}>
                                {statusInfo.text}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center border-l border-slate-100 whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditModal(item)}
                                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 shadow-xs hover:shadow transition-all cursor-pointer active:scale-95"
                                  title="Edit tanggal, jenis, surat, atau ketidaksamaan data dengan yayasan"
                                >
                                  <Edit className="w-3.5 h-3.5 text-white/90" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {canDelete ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteItem(item)}
                                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 shadow-xs hover:shadow transition-all cursor-pointer active:scale-95 group/btn"
                                  title={isWaiting ? "Batalkan ajuan ini yang masih Menunggu Verifikasi" : "Hapus catatan ketidakhadiran"}
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-white/90 group-hover/btn:scale-110 transition-transform" />
                                  <span>Delete</span>
                                </button>
                              ) : isWaiting && !canEdit ? (
                                <span
                                  className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-medium px-2 py-1 rounded-lg bg-slate-50 border border-slate-200/60"
                                  title="Ajuan milik rekan guru lain (Hanya guru pemohon atau Kepala Sekolah/Tata Usaha/Admin yang berhak membatalkan)"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Terkunci</span>
                                </span>
                              ) : !canEdit ? (
                                <span className="text-[11px] text-slate-400 font-medium">Terkunci</span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400 space-y-2">
                        <CalendarX className="w-8 h-8 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold">
                          {filterBulan !== 'all'
                            ? `Belum ada catatan ketidakhadiran pada bulan ${availableMonths.find((m) => m.value === filterBulan)?.label || filterBulan}.`
                            : 'Belum ada catatan ketidakhadiran yang cocok dengan pencarian.'}
                        </p>
                        {filterBulan !== 'all' && (
                          <button
                            type="button"
                            onClick={() => setFilterBulan('all')}
                            className="mt-2 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Tampilkan Semua Bulan</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer Summary */}
            <div className="p-4 bg-slate-50 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-slate-500 gap-2">
              <span>
                Menampilkan {displayList.length} dari total {ketidakhadiranList.length} data ketidakhadiran{' '}
                {filterBulan !== 'all' ? `(Periode: ${availableMonths.find((m) => m.value === filterBulan)?.label || filterBulan})` : '(Semua Bulan)'}
              </span>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Tersinkronisasi otomatis dengan Google Spreadsheet SMPIT Pondok Duta</span>
              </div>
            </div>
          </div>

          {/* MOBILE CARDS VIEW (Tampil khusus mobile, rapi, elegan tanpa perlu scroll horizontal) */}
          <div className="block md:hidden space-y-3.5">
            {displayList.length > 0 ? (
              displayList.map((item, index) => {
                const colorInfo = JENIS_COLORS[item.jenis] || JENIS_COLORS.Lainnya;
                const statusInfo = STATUS_BADGES[item.status] || STATUS_BADGES.Menunggu;
                const isSingleDay = !item.tanggal_akhir || item.tanggal_awal === item.tanggal_akhir;
                const isWaiting = item.status === 'Menunggu' || item.status === 'Menunggu Verifikasi' || item.status?.toLowerCase().includes('menunggu');
                const canDelete = canDeleteAjuan(item);
                const canEdit = canEditAjuan(item);
                const hasSurat = item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat);

                return (
                  <div
                    key={`${item.id || 'kth-mob'}-${index}`}
                    className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3 hover:border-slate-300 transition"
                  >
                    {/* Header Card: No, Jenis & Status */}
                    <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-500 font-mono text-[10px] font-bold flex items-center justify-center">
                          #{index + 1}
                        </span>
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-extrabold border ${colorInfo.bg} ${colorInfo.text} ${colorInfo.border}`}
                        >
                          {item.jenis}
                        </span>
                      </div>

                      {hasFullAccess ? (
                        <button
                          type="button"
                          onClick={() => handleOpenStatusModal(item)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10.5px] font-bold border transition hover:opacity-90 shadow-2xs cursor-pointer ${statusInfo.bg}`}
                          title="Klik untuk ubah status & kelengkapan surat"
                        >
                          <span>{item.status}</span>
                          <ChevronDown className="w-3 h-3 opacity-60 shrink-0" />
                        </button>
                      ) : (
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${statusInfo.bg}`}>
                          {statusInfo.text}
                        </span>
                      )}
                    </div>

                    {/* Informasi Guru & Tanggal */}
                    <div className="space-y-2">
                      <div>
                        <h4 className="font-extrabold text-sm text-slate-900 leading-snug">{item.nama}</h4>
                        <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                          NIP: {item.nip} {item.mapel ? `• ${item.mapel}` : ''}
                        </p>
                      </div>

                      {/* Kotak Tanggal */}
                      <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-xs text-slate-800 font-medium">
                        <Calendar className="w-4 h-4 text-rose-500 shrink-0" />
                        <span className="font-semibold">
                          {isSingleDay ? (
                            item.tanggal_awal
                          ) : (
                            <>
                              {item.tanggal_awal} <span className="text-slate-400 font-normal">s.d</span> {item.tanggal_akhir}
                            </>
                          )}
                        </span>
                      </div>

                      {/* Alasan / Keterangan */}
                      {item.keterangan && (
                        <div className="text-xs text-slate-700 bg-slate-50/60 p-2.5 rounded-xl border border-slate-100">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block mb-0.5">Keterangan:</span>
                          <p className="leading-relaxed">{item.keterangan}</p>
                        </div>
                      )}

                      {/* Grid Detail: Ada Surat & Inval */}
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {/* Kolom Kelengkapan Surat */}
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Ada Surat?</span>
                          {hasSurat ? (
                            item.surat_bukti_url ? (
                              <button
                                type="button"
                                onClick={() => handleOpenBukti(item.surat_bukti_url, item.surat_bukti_name)}
                                className="inline-flex items-center justify-between gap-1 p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-bold border border-emerald-200 transition cursor-pointer w-full"
                                title="Buka berkas bukti surat"
                              >
                                <span className="inline-flex items-center gap-1">
                                  <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>Ada Surat</span>
                                </span>
                                <ExternalLink className="w-3 h-3 text-emerald-600 shrink-0" />
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                                <FileCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>Ada Surat</span>
                              </span>
                            )
                          ) : (
                            <span className="text-[11px] font-semibold text-slate-500">Tidak Ada</span>
                          )}
                        </div>

                        {/* Kolom Inval */}
                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex flex-col justify-between gap-1">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Guru Inval</span>
                          {item.inval_guru ? (
                            <div className="flex items-center gap-1 text-[11px] font-bold text-slate-800">
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="truncate">{item.inval_guru}</span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Tanpa Inval</span>
                          )}
                        </div>
                      </div>

                      {item.kelas_terdampak && (
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-600 pt-0.5">
                          <span className="font-semibold text-slate-400">Kelas:</span>
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-slate-700">
                            {item.kelas_terdampak}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Tombol Aksi Mobile */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                      {hasFullAccess && (
                        <button
                          type="button"
                          onClick={() => handleOpenStatusModal(item)}
                          className="flex-1 min-w-[125px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 shadow-2xs transition active:scale-95 cursor-pointer"
                        >
                          <FileCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Status &amp; Surat</span>
                        </button>
                      )}

                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(item)}
                          className="flex-1 min-w-[95px] inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 shadow-2xs transition active:scale-95 cursor-pointer"
                          title="Edit tanggal, jenis, surat, atau ketidaksamaan data dengan yayasan"
                        >
                          <Edit className="w-3.5 h-3.5 text-white/90" />
                          <span>Edit Data</span>
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item)}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 active:bg-rose-800 shadow-2xs transition active:scale-95 cursor-pointer"
                          title="Hapus / Batalkan Catatan"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-white/90" />
                          <span>Hapus</span>
                        </button>
                      )}

                      {!canEdit && !canDelete && !hasFullAccess && (
                        <span className="w-full text-center py-1.5 text-[11px] text-slate-400 font-medium bg-slate-50 rounded-xl border border-slate-100">
                          Catatan Terverifikasi / Terkunci
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-white p-7 rounded-2xl border border-slate-200 text-center space-y-3">
                <CalendarX className="w-9 h-9 text-slate-300 mx-auto" />
                <h4 className="font-bold text-slate-800 text-sm">Tidak Ada Catatan Ketidakhadiran</h4>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  {filterBulan !== 'all'
                    ? `Tidak ada data pada bulan ${availableMonths.find((m) => m.value === filterBulan)?.label || filterBulan}. Anda dapat mengganti filter bulan atau menampilkan seluruh bulan.`
                    : 'Belum ada catatan ketidakhadiran yang cocok dengan kriteria pencarian.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                  {filterBulan !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setFilterBulan('all')}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                    >
                      Tampilkan Semua Bulan
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('form')}
                    className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer shadow-xs"
                  >
                    Tambah Pengajuan Baru
                  </button>
                </div>
              </div>
            )}

            {/* Mobile Footer Summary */}
            <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-center text-xs text-slate-500 space-y-1">
              <p className="font-semibold text-slate-700">
                Menampilkan {displayList.length} dari total {ketidakhadiranList.length} data ketidakhadiran
              </p>
              <p className="text-[11px] text-slate-400">
                Tersinkronisasi otomatis dengan Google Spreadsheet SMPIT Pondok Duta
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FORMULIR PENGAJUAN / PENCATATAN */}
      {activeTab === 'form' && (
        <div id="perizinan-form-section" className="scroll-mt-20 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-8 max-w-3xl mx-auto space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-rose-500" />
              <span>Formulir Pengajuan / Pencatatan Ketidakhadiran Guru</span>
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Formulir resmi pelaporan izin, sakit, cuti, atau penugasan dinas luar. Data akan tersimpan di database dan langsung disinkronkan ke Google Spreadsheet utama sekolah.
            </p>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {/* 1. Pilih Guru */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Guru / Pegawai <span className="text-rose-500">*</span>
              </label>
              {isAdmin ? (
                <select
                  value={formNip}
                  onChange={(e) => setFormNip(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:border-rose-500 outline-none cursor-pointer"
                  required
                >
                  <option value="">-- Pilih Guru / Tendik --</option>
                  {allTeachers.map((t) => (
                    <option key={t.nip} value={t.nip}>
                      {t.nama} ({t.mapel || 'Guru'}) - NIP: {t.nip}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <div>
                    <strong className="block font-bold text-slate-900">{currentUser?.nama}</strong>
                    <span className="text-slate-500 font-mono">NIP: {currentUser?.nip} • Mapel: {currentUser?.mapel || 'Guru'}</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                    Akun Saya
                  </span>
                </div>
              )}
            </div>

            {/* 2. Jenis Ketidakhadiran */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Jenis Ketidakhadiran <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(['Sakit', 'Izin', 'Dinas Luar', 'Cuti'] as JenisKetidakhadiran[]).map((jenis) => {
                  const isSelected = formJenis === jenis;
                  return (
                    <button
                      type="button"
                      key={jenis}
                      onClick={() => setFormJenis(jenis)}
                      className={`p-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {jenis === 'Sakit' && <Stethoscope className="w-4 h-4" />}
                      {jenis === 'Izin' && <FileText className="w-4 h-4" />}
                      {jenis === 'Dinas Luar' && <Briefcase className="w-4 h-4" />}
                      {jenis === 'Cuti' && <Calendar className="w-4 h-4" />}
                      <span>{jenis}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Rentang Tanggal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tanggal Mulai <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={formTanggalAwal}
                  onChange={(e) => {
                    setFormTanggalAwal(e.target.value);
                    if (!formTanggalAkhir || formTanggalAkhir < e.target.value) {
                      setFormTanggalAkhir(e.target.value);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:border-rose-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tanggal Selesai (Jika lebih dari 1 hari)
                </label>
                <input
                  type="date"
                  value={formTanggalAkhir}
                  min={formTanggalAwal}
                  onChange={(e) => setFormTanggalAkhir(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:border-rose-500 outline-none"
                />
              </div>
            </div>

            {/* 4. Keterangan / Alasan */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Keterangan / Alasan Detail <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={formKeterangan}
                onChange={(e) => setFormKeterangan(e.target.value)}
                rows={3}
                placeholder="Contoh: Sakit demam dengan surat istirahat dokter, atau menghadiri Rapat MGMP Bahasa Inggris di SMPN 2 Depok..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-rose-500 outline-none transition resize-none"
                required
              />
            </div>

            {/* 5. Inval Guru & Kelas Terdampak */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Guru Pengganti / Inval (Opsional)
                </label>
                <select
                  value={formInval}
                  onChange={(e) => setFormInval(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:border-rose-500 outline-none cursor-pointer"
                >
                  <option value="">-- Pilih Rekan Guru Pengganti / Tugas Mandiri --</option>
                  <option value="Tugas Mandiri / Modul">Tugas Mandiri Siswa (Modul / Lembar Kerja)</option>
                  {allTeachers
                    .filter((t) => t.nip !== formNip)
                    .map((t) => (
                      <option key={t.nip} value={t.nama}>
                        {t.nama} ({t.mapel || 'Guru'})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Kelas yang Ditinggalkan (Opsional)
                </label>
                <input
                  type="text"
                  value={formKelas}
                  onChange={(e) => setFormKelas(e.target.value)}
                  placeholder="Contoh: Kelas 7A, 8B"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-rose-500 outline-none"
                />
              </div>
            </div>

            {/* 6. Status Kelengkapan Berkas Surat (Ada Surat / Tidak Ada) - Di atas unggahan */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2">
              <label className="block text-xs font-bold text-slate-800">
                Status Kelengkapan Surat Fisik / Berkas Resmi <span className="text-rose-500">*</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormAdaSurat('Ada Surat');
                    setFormFileError(null);
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    formAdaSurat === 'Ada Surat'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <FileCheck className="w-4 h-4" />
                  <span>Ada Surat</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormAdaSurat('Tidak Ada');
                    setFormFile(null);
                    setFormBukti('');
                    setFormFileError(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    formAdaSurat === 'Tidak Ada'
                      ? 'bg-slate-700 text-white border-slate-800 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <X className="w-4 h-4" />
                  <span>Tidak Ada</span>
                </button>
              </div>
            </div>

            {/* 7. Upload Bukti Surat Keterangan (Hanya tampil & wajib jika memilih Ada Surat) */}
            {formAdaSurat === 'Ada Surat' && (
              <div className="space-y-2 animate-in fade-in duration-150">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    Unggah Berkas Bukti Surat Keterangan <span className="text-rose-500">*</span>
                    <span className="text-[11px] font-medium text-rose-600 ml-1.5">(Wajib diisi)</span>
                  </label>
                  <a
                    href={FOLDER_BUKTI_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-2.5 py-1 rounded-lg transition shadow-2xs group"
                    title="Buka Folder Penyimpanan Berkas Bukti di Google Drive: 1ZTKm6dMUSM57Q1NNmgLtYUQiZosigpjt"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-purple-600 group-hover:scale-110 transition-transform" />
                    <span>Buka Folder Drive</span>
                    <ExternalLink className="w-3 h-3 text-purple-400 group-hover:text-purple-700" />
                  </a>
                </div>

                {/* Single File Input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      const file = e.target.files[0];
                      if (file.size > 15 * 1024 * 1024) {
                        setFormFileError('Ukuran file melebihi batas 15MB.');
                        setFeedback({ type: 'error', message: 'Ukuran file melebihi batas 15MB.' });
                        return;
                      }
                      setFormFile(file);
                      setFormAdaSurat('Ada Surat');
                      setFormFileError(null);
                      setFeedback(null);
                    }
                  }}
                />

                {/* Upload Dropzone / File Card */}
                {!formFile ? (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                        const file = e.dataTransfer.files[0];
                        if (file.size > 15 * 1024 * 1024) {
                          setFormFileError('Ukuran file melebihi batas 15MB.');
                          setFeedback({ type: 'error', message: 'Ukuran file melebihi batas 15MB.' });
                          return;
                        }
                        setFormFile(file);
                        setFormAdaSurat('Ada Surat');
                        setFormFileError(null);
                        setFeedback(null);
                      }
                    }}
                    className={`border-2 border-dashed rounded-2xl p-5 text-center cursor-pointer transition-all group ${
                      isDragging
                        ? 'border-rose-500 bg-rose-50/70 scale-[1.01]'
                        : formFileError
                        ? 'border-rose-400 bg-rose-50/40'
                        : 'border-slate-200 hover:border-rose-400 bg-slate-50/70 hover:bg-rose-50/30'
                    }`}
                  >
                    <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-2xs mx-auto flex items-center justify-center text-slate-400 group-hover:text-rose-600 group-hover:border-rose-300 transition-colors">
                      <FileUp className="w-6 h-6" />
                    </div>
                    <div className="mt-2.5 space-y-1">
                      <p className="text-xs font-bold text-slate-700 group-hover:text-rose-700">
                        Klik atau seret file ke sini untuk mengunggah Berkas Bukti
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Format: PDF, Foto/Gambar (JPG, PNG), atau DOCX (Maksimal 15 MB).
                      </p>
                    </div>
                    <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10.5px] font-semibold bg-white border border-slate-200 text-slate-600 shadow-2xs">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                      <span>Tersimpan otomatis di Google Drive: <code className="font-mono text-purple-700 font-bold">{FOLDER_BUKTI_ID}</code></span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-purple-50/70 border border-purple-200 flex items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold shrink-0 shadow-xs">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <strong className="block text-xs font-bold text-slate-900 truncate">
                          {formFile.name}
                        </strong>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span className="font-mono font-medium">{(formFile.size / 1024).toFixed(1)} KB</span>
                          <span>•</span>
                          <span className="text-emerald-700 font-semibold flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Siap diunggah ke Google Drive ({FOLDER_BUKTI_ID})
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 rounded-lg transition cursor-pointer"
                      >
                        Ganti File
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormFile(null);
                          setFormFileError(null);
                          if (fileInputRef.current) fileInputRef.current.value = '';
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-100 rounded-lg transition cursor-pointer"
                        title="Batalkan berkas ini"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                {formFileError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{formFileError}</span>
                  </div>
                )}
              </div>
            )}

            {/* Tombol Simpan */}
            <div className="pt-3 flex items-center justify-between gap-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveTab('daftar')}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
              >
                Batal
              </button>

              <button
                type="submit"
                disabled={submitting || isUploadingFile}
                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUploadingFile ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Mengunggah Berkas ke Drive...</span>
                  </>
                ) : submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Mengirim Ajuan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Kirim Ajuan</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: REKAPITULASI & CETAK LAPORAN */}
      {activeTab === 'rekap' && (
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 flex items-center gap-2">
                <Download className="w-5 h-5 text-purple-700" />
                <span>Rekapitulasi Ketidakhadiran &amp; Unduh Laporan Resmi</span>
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Laporan rekap resmi kehadiran pendidik untuk evaluasi pimpinan &amp; yayasan dengan tanda tangan Kepala Sekolah.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportPDF}
                className="px-5 py-2.5 bg-purple-700 hover:bg-purple-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-xs active:scale-95"
              >
                <Download className="w-4 h-4 text-white" />
                <span>Unduh Laporan PDF</span>
              </button>
            </div>
          </div>

          {/* BAR FILTER BULANAN / TAHUNAN UNTUK UNDUH LAPORAN PDF */}
          <div className="p-4 sm:p-5 bg-gradient-to-r from-purple-50/70 via-slate-50 to-indigo-50/70 rounded-2xl border border-purple-200/80 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              {/* Pilihan Format: Bulanan vs Tahunan */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Format Laporan
                </label>
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-2xs">
                  <button
                    type="button"
                    onClick={() => setCetakMode('bulanan')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      cetakMode === 'bulanan'
                        ? 'bg-purple-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    Laporan Bulanan
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCetakMode('tahunan');
                      // Pastikan default 1 tahun penuh Jan - Des
                      setCetakBulanAwal(1);
                      setCetakBulanAkhir(12);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      cetakMode === 'tahunan'
                        ? 'bg-purple-700 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    Laporan Tahunan
                  </button>
                </div>
              </div>

              {/* Pilih Tahun */}
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Pilih Tahun
                </label>
                <select
                  value={cetakTahun}
                  onChange={(e) => setCetakTahun(parseInt(e.target.value, 10))}
                  className="px-3 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:border-purple-600 outline-none cursor-pointer shadow-2xs"
                >
                  {availableYearsCetak.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>
              </div>

              {/* Mode Bulanan: Dropdown Pilih 1 Bulan */}
              {cetakMode === 'bulanan' && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                    Pilih Bulan
                  </label>
                  <select
                    value={cetakBulan}
                    onChange={(e) => setCetakBulan(parseInt(e.target.value, 10))}
                    className="px-3 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:border-purple-600 outline-none cursor-pointer shadow-2xs"
                  >
                    {NAMA_BULAN.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        Bulan {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Mode Tahunan: Bulan Awal & Bulan Akhir Dimunculkan */}
              {cetakMode === 'tahunan' && (
                <div className="flex items-center gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                      Bulan Awal
                    </label>
                    <select
                      value={cetakBulanAwal}
                      onChange={(e) => setCetakBulanAwal(parseInt(e.target.value, 10))}
                      className="px-3 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:border-purple-600 outline-none cursor-pointer shadow-2xs"
                    >
                      {NAMA_BULAN.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <span className="self-end pb-2.5 text-xs font-bold text-slate-400">s.d</span>
                  <div>
                    <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                      Bulan Akhir
                    </label>
                    <select
                      value={cetakBulanAkhir}
                      onChange={(e) => setCetakBulanAkhir(parseInt(e.target.value, 10))}
                      className="px-3 py-2 bg-white rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:border-purple-600 outline-none cursor-pointer shadow-2xs"
                    >
                      {NAMA_BULAN.map((m, idx) => (
                        <option key={m} value={idx + 1}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Total Ringkasan Data */}
            <div className="flex items-center gap-3">
              <div className="text-right">
                <span className="text-[11px] font-semibold text-slate-500 block">
                  Total Data Terfilter:
                </span>
                <span className="text-sm font-black text-purple-900">
                  {filteredCetakList.length} Catatan Guru
                </span>
              </div>
            </div>
          </div>

          {/* DOKUMEN CETAK PREVIEW */}
          <div className="border border-slate-300 rounded-3xl p-6 sm:p-10 bg-white space-y-6 text-slate-900 shadow-md print:border-none print:p-0">
            {/* KOP SURAT RESMI (Persis Standar Laporan Perangkat Pembelajaran) */}
            <div
              className="pb-3 text-center relative"
              style={{
                borderBottom: '3.5px double #0f172a',
                marginBottom: '14px',
              }}
            >
              {/* Logo Sekolah */}
              {config.school_logo_url ? (
                <div className="w-14 h-14 mx-auto mb-1.5 flex items-center justify-center">
                  <img
                    src={config.school_logo_url}
                    alt="Logo Sekolah"
                    className="max-h-14 max-w-14 object-contain mx-auto"
                    crossOrigin="anonymous"
                  />
                </div>
              ) : (
                <div
                  className="w-12 h-12 mx-auto mb-1.5 rounded-xl text-white flex items-center justify-center font-bold shadow-xs bg-blue-900"
                >
                  <GraduationCap className="w-7 h-7 text-white" />
                </div>
              )}

              {/* Baris 1: Yayasan Perguruan Islam Pondok Duta */}
              <h2
                className="font-black uppercase tracking-tight font-serif text-slate-900 text-sm sm:text-base leading-tight m-0"
              >
                {(config.foundation_name || 'Yayasan Perguruan Islam Pondok Duta').toUpperCase()}
              </h2>

              {/* Baris 2: Nama Sekolah */}
              <h1
                className="font-black uppercase tracking-wide text-blue-950 text-base sm:text-lg leading-tight my-0.5"
              >
                {(config.school_name || 'SMPIT PONDOK DUTA').toUpperCase()}
              </h1>

              {/* Baris 3: Alamat Sekolah */}
              <p
                className="font-medium text-slate-700 text-[11px] leading-tight my-0.5"
              >
                {config.school_address || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat'}
              </p>

              {/* Baris 4: NPSN, Website, & Status */}
              <p
                className="font-mono font-semibold text-slate-600 text-[10px] leading-tight mt-0.5"
              >
                NPSN: {config.npsn || '20276180'} &nbsp;•&nbsp; Website: smpitpondokduta.sch.id &nbsp;•&nbsp; Status: Terakreditasi A
              </p>
            </div>

            {/* JUDUL DOKUMEN */}
            <div className="text-center space-y-1 py-1">
              <h3 className="text-sm sm:text-base font-black uppercase text-slate-900 underline underline-offset-4">
                REKAPITULASI DAFTAR KETIDAKHADIRAN GURU & TENAGA KEPENDIDIKAN
              </h3>
              <p className="text-xs text-slate-600 font-semibold">
                {periodeLabelDoc}
              </p>
            </div>

            {/* TABEL PREVIEW */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 font-bold text-slate-800 border-b border-slate-300">
                    <th className="py-2.5 px-2 border border-slate-300 text-center w-10 font-bold">No</th>
                    <th className="py-2.5 px-3 border border-slate-300 w-28 text-center whitespace-nowrap">Tanggal</th>
                    <th className="py-2.5 px-3 border border-slate-300 min-w-[170px] whitespace-nowrap">Nama Guru / Tendik</th>
                    <th className="py-2.5 px-2.5 border border-slate-300 text-center w-20 whitespace-nowrap">Jenis</th>
                    <th className="py-2.5 px-2.5 border border-slate-300 text-center w-24 whitespace-nowrap">Ada Surat</th>
                    <th className="py-2.5 px-4 border border-slate-300 min-w-[260px]">Keterangan / Alasan</th>
                    <th className="py-2.5 px-3 border border-slate-300 w-36 text-center whitespace-nowrap">Guru Pengganti</th>
                    <th className="py-2.5 px-3 border border-slate-300 text-center w-24 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCetakList.length > 0 ? (
                    filteredCetakList.map((item, idx) => (
                      <tr key={`${item.id || 'kth-cetak'}-${idx}`} className="border-b border-slate-200">
                        <td className="py-2.5 px-2 text-center border border-slate-300 font-mono font-bold text-slate-500">{idx + 1}</td>
                        <td className="py-2.5 px-3 text-center border border-slate-300 font-mono text-[11px] whitespace-nowrap w-28">
                          {item.tanggal_awal === item.tanggal_akhir || !item.tanggal_akhir ? (
                            <span>{item.tanggal_awal}</span>
                          ) : (
                            <div className="flex flex-col items-center leading-snug">
                              <span>{item.tanggal_awal}</span>
                              <span className="text-[10.5px] text-slate-500 font-sans">s.d {item.tanggal_akhir}</span>
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 border border-slate-300 font-bold text-slate-900 whitespace-nowrap">{item.nama}</td>
                        <td className="py-2.5 px-2.5 border border-slate-300 text-center font-semibold text-slate-800 whitespace-nowrap">{item.jenis}</td>
                        <td className="py-2.5 px-2.5 border border-slate-300 text-center font-bold text-slate-700 whitespace-nowrap">
                          {item.ada_surat === 'Ada Surat' || item.ada_surat === 'Ada' || (item.surat_bukti_url && !item.ada_surat)
                            ? 'Ada Surat'
                            : 'Tidak Ada'}
                        </td>
                        <td className="py-2.5 px-4 border border-slate-300 leading-relaxed text-slate-800 min-w-[260px]">
                          {item.keterangan || '-'}
                        </td>
                        <td className="py-2.5 px-3 border border-slate-300 text-center whitespace-nowrap text-slate-700">{item.inval_guru || '-'}</td>
                        <td className="py-2.5 px-3 border border-slate-300 text-center font-bold text-emerald-800 whitespace-nowrap">
                          {item.status}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Tidak ada catatan ketidakhadiran pada {periodeLabelDoc.toLowerCase()}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* TANDA TANGAN HANYA KEPALA SEKOLAH */}
            <div className="pt-6 border-t border-slate-200 text-xs flex justify-end">
              <div className="text-center min-w-[220px]">
                <p className="font-medium text-slate-600 mb-1">
                  Depok, {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
                </p>
                <p className="font-medium text-slate-600 mb-20">Kepala Sekolah,</p>
                <p className="font-bold text-slate-900 underline underline-offset-4 text-sm">
                  {config.headmaster || 'Abu Haripin, M.Pd'}
                </p>
                <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                  NIP: {config.headmaster_nip || '03.13.01.13'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PANDUAN REALISASI DI GOOGLE SPREADSHEET (DATABASE PENILAIAN KINERJA) */}
      {activeTab === 'spreadsheet' && (
        <div className="space-y-6">
          {/* BANNER REALISASI */}
          <div className="bg-white rounded-3xl border border-slate-200/90 p-6 sm:p-8 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-purple-100 text-purple-900 border border-purple-300">
                    Database Penilaian Kinerja &amp; Ketidakhadiran
                  </span>
                  <span className="text-xs font-mono text-purple-700 bg-purple-50 px-2.5 py-0.5 rounded-full border border-purple-200">
                    ID: {penilaianSpreadsheetId.substring(0, 16)}...
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-slate-900 flex items-center gap-2 pt-1">
                  <FileSpreadsheet className="w-6 h-6 text-purple-700" />
                  <span>Realisasi Sheet &ldquo;Ketidakhadiran&rdquo; di Database Penilaian Kinerja</span>
                </h3>
                <p className="text-xs text-slate-500 max-w-3xl leading-relaxed">
                  Sesuai kebijakan optimasi basis data, menu <strong>Daftar Ketidakhadiran</strong> dialihkan ke database <strong>Penilaian Kinerja</strong> (bukan database utama perangkat pembelajaran) agar beban lalu lintas perangkat pembelajaran tetap lancar dan performa portal tetap berkinerja tinggi.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <a
                  href={`https://docs.google.com/spreadsheets/d/${penilaianSpreadsheetId}/edit`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs flex items-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Buka Sheet Penilaian</span>
                </a>

                <button
                  onClick={handleTestConnection}
                  disabled={testResult.status === 'loading'}
                  className="px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${testResult.status === 'loading' ? 'animate-spin' : ''}`} />
                  <span>{testResult.status === 'loading' ? 'Menguji...' : 'Uji Koneksi Live'}</span>
                </button>
              </div>
            </div>

            {/* Test Connection Live Result Box */}
            {testResult.status !== 'idle' && (
              <div
                className={`p-4 rounded-2xl text-xs font-semibold flex items-start gap-3 transition-all animate-in fade-in ${
                  testResult.status === 'success'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : testResult.status === 'loading'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200'
                    : 'bg-amber-50 text-amber-900 border border-amber-200'
                }`}
              >
                {testResult.status === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : testResult.status === 'loading' ? (
                  <RefreshCw className="w-5 h-5 text-blue-600 animate-spin shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 space-y-1">
                  <p className="font-bold text-sm">{testResult.message}</p>
                  {testResult.status === 'error' && (
                    <p className="text-[11px] font-normal text-amber-800">
                      Solusi: Buka spreadsheet Penilaian Anda &gt; menu <strong>Ekstensi &gt; Apps Script</strong> &gt; terapkan skrip dan klik <strong>Terapkan &gt; Kelola Penerapan &gt; Edit &gt; Versi Baru &gt; Terapkan</strong>.
                    </p>
                  )}
                </div>
              </div>
            )}

            {initSheetsResult && (
              <div className={`p-4 rounded-2xl text-xs font-bold flex items-center gap-2 ${initSheetsResult.success ? 'bg-purple-50 text-purple-900 border border-purple-200' : 'bg-rose-50 text-rose-800 border border-rose-200'}`}>
                <CheckCircle2 className="w-4 h-4 shrink-0 text-purple-600" />
                <span>{initSheetsResult.message}</span>
              </div>
            )}
          </div>

          {/* 3 STEPS GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* LANGKAH 1 */}
            <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4 lg:col-span-2">
              <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                <span className="w-8 h-8 rounded-xl bg-purple-100 text-purple-800 font-black text-sm flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h4 className="font-black text-sm text-slate-900">
                    Tab Baru &ldquo;Ketidakhadiran&rdquo; di Spreadsheet Penilaian Kinerja
                  </h4>
                  <p className="text-xs text-slate-500">
                    Buka Spreadsheet Penilaian (ID: <code className="text-purple-700 font-mono text-[10px]">{penilaianSpreadsheetId}</code>), lalu buat tab baru bernama <strong className="text-purple-800">Ketidakhadiran</strong> atau gunakan tombol inisialisasi otomatis di Langkah 2.
                  </p>
                </div>
              </div>

              {/* Action Buttons to Copy */}
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={copyHeadersOnly}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-xs"
                >
                  {copiedHeader ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-slate-300" />}
                  <span>{copiedHeader ? 'Header Kolom Tersalin!' : 'Salin Header Kolom (Baris 1)'}</span>
                </button>

                <button
                  type="button"
                  onClick={copyHeadersAndSampleRows}
                  className="px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-xs"
                >
                  {copiedAll ? <Check className="w-4 h-4 text-white" /> : <Layers className="w-4 h-4 text-purple-200" />}
                  <span>{copiedAll ? 'Header + 4 Data Tersalin!' : 'Salin Header + 4 Contoh Data Awal'}</span>
                </button>
              </div>

              <div className="p-3 bg-purple-50 rounded-2xl border border-purple-200 text-xs text-purple-900 space-y-1">
                <strong className="block font-bold">💡 Tips Menempelkan (Paste) di Google Sheets:</strong>
                <p className="text-[11px] leading-relaxed">
                  Klik tombol <strong>&ldquo;Salin Header + 4 Contoh Data Awal&rdquo;</strong> di atas, lalu di spreadsheet Penilaian Kinerja klik sel <strong>A1</strong> pada tab <em>Ketidakhadiran</em>, lalu tekan <strong>Ctrl + V</strong> (atau Cmd + V). Otomatis ke-14 kolom dan 4 baris data akan terisi rapi!
                </p>
              </div>

              {/* Table Preview of the 14 Columns */}
              <div className="space-y-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 block">
                  Daftar 14 Kolom Sheet &ldquo;Ketidakhadiran&rdquo; (Kolom A s.d N):
                </span>

                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-slate-100 font-extrabold text-slate-700 border-b border-slate-200">
                        <th className="py-2.5 px-3 border-r border-slate-200 text-center w-12">Kolom</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 w-36">Nama Header</th>
                        <th className="py-2.5 px-3 border-r border-slate-200 w-28">Tipe / Format</th>
                        <th className="py-2.5 px-3">Keterangan & Contoh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">A</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">ID</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">ID unik catatan, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">KTH-001</code></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">B</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">NIP</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">NIP / NIK guru bersangkutan, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">02.20.09.112</code></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">C</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Nama Guru</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Nama lengkap guru beserta gelar</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">D</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Mapel</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Mata pelajaran yang diampu, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">Matematika</code></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">E</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Tanggal Mulai</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">YYYY-MM-DD</td>
                        <td className="py-2 px-3 text-slate-600">Tanggal mulai ketidakhadiran, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">2026-10-02</code></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">F</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Tanggal Selesai</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">YYYY-MM-DD</td>
                        <td className="py-2 px-3 text-slate-600">Tanggal berakhir izin (sama dengan tanggal mulai jika 1 hari)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">G</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Jenis</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Kategori</td>
                        <td className="py-2 px-3 text-slate-600"><span className="font-semibold text-slate-900">Sakit</span>, <span className="font-semibold text-slate-900">Izin</span>, <span className="font-semibold text-slate-900">Dinas Luar</span>, <span className="font-semibold text-slate-900">Cuti</span></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">H</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Keterangan</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Alasan detail, nomor surat tugas, atau diagnosis surat istirahat dokter</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">I</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Inval Guru</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Nama rekan guru pengganti KBM atau tugas mandiri siswa</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">J</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Kelas</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Rombel kelas yang ditinggalkan, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">Kelas 7A, 7B</code></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">K</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Bukti Surat</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">URL / Teks</td>
                        <td className="py-2 px-3 text-slate-600">Tautan berkas surat dokter atau nomor surat tugas</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">L</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Status</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Status</td>
                        <td className="py-2 px-3 text-slate-600"><span className="font-semibold text-emerald-700">Disetujui</span>, <span className="font-semibold text-blue-700">Diverifikasi</span>, <span className="font-semibold text-amber-700">Menunggu</span>, <span className="font-semibold text-rose-700">Ditolak</span></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">M</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Catatan Admin</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Teks</td>
                        <td className="py-2 px-3 text-slate-600">Catatan/disposisi verifikasi dari Kepala Sekolah / Pimpinan</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3 text-center font-bold font-mono text-slate-500">N</td>
                        <td className="py-2 px-3 font-bold font-mono text-purple-800">Created At</td>
                        <td className="py-2 px-3 text-slate-500 font-mono">Timestamp</td>
                        <td className="py-2 px-3 text-slate-600">Waktu pencatatan sistem, contoh: <code className="bg-slate-100 px-1 py-0.5 rounded">2026-10-01 08:15:00</code></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* LANGKAH 2 & 3 */}
            <div className="space-y-6">
              {/* LANGKAH 2 */}
              <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <span className="w-8 h-8 rounded-xl bg-purple-100 text-purple-800 font-black text-sm flex items-center justify-center shrink-0">
                    2
                  </span>
                  <div>
                    <h4 className="font-black text-sm text-slate-900">
                      Inisialisasi &amp; Skrip Apps Script Penilaian
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Skrip Google Apps Script Penilaian Kinerja sudah memuat fungsi Ketidakhadiran lengkap.
                    </p>
                  </div>
                </div>

                <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                  <p>
                    Anda dapat membuatkan sheet <strong>&ldquo;Ketidakhadiran&rdquo;</strong> secara otomatis beserta format warna dan header langsung dari portal ini:
                  </p>
                </div>

                {/* Tombol Inisialisasi Otomatis */}
                <button
                  type="button"
                  onClick={handleInitSheets}
                  disabled={initializingSheets}
                  className="w-full px-4 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
                >
                  <Sparkles className={`w-4 h-4 ${initializingSheets ? 'animate-spin' : ''}`} />
                  <span>{initializingSheets ? 'Sedang Menyiapkan Sheet...' : '⚡ Inisialisasi Otomatis Sheet di GAS'}</span>
                </button>

                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(GAS_SCRIPT_CODE);
                      setCopiedCodeSnippet(true);
                      setTimeout(() => setCopiedCodeSnippet(false), 2500);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-xs"
                  >
                    {copiedCodeSnippet ? <Check className="w-4 h-4 text-emerald-400" /> : <Code2 className="w-4 h-4 text-purple-300" />}
                    <span>{copiedCodeSnippet ? 'Skrip Penilaian & Ketidakhadiran Tersalin!' : 'Salin Skrip Code.gs Lengkap Penilaian'}</span>
                  </button>

                  <a
                    href={`https://docs.google.com/spreadsheets/d/${penilaianSpreadsheetId}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition text-center"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka Editor Apps Script di Sheets</span>
                  </a>
                </div>

                <div className="p-3 bg-purple-50 rounded-2xl border border-purple-200 text-[11px] text-purple-900 space-y-1">
                  <strong className="block font-bold">Penting saat Deploy Versi Baru:</strong>
                  <p>
                    Klik <strong>Terapkan (Deploy) &gt; Kelola Penerapan &gt; Edit (ikon pensil) &gt; Pilih &ldquo;Versi Baru&rdquo; &gt; Terapkan</strong> agar pembaruan kode langsung aktif.
                  </p>
                </div>
              </div>

              {/* LANGKAH 3 */}
              <div className="bg-white rounded-3xl border border-slate-200/90 p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <span className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 font-black text-sm flex items-center justify-center shrink-0">
                    3
                  </span>
                  <div>
                    <h4 className="font-black text-sm text-slate-900">
                      Uji Koneksi &amp; Sinkronisasi Data
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Pastikan portal guru dan Spreadsheet Penilaian terhubung 100%.
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Setelah sheet dan Apps Script disimpan, klik tombol di bawah untuk mengetes dan menarik data live dari Google Spreadsheet Penilaian.
                </p>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testResult.status === 'loading'}
                    className="w-full px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${testResult.status === 'loading' ? 'animate-spin' : ''}`} />
                    <span>{testResult.status === 'loading' ? 'Menguji Koneksi...' : 'Uji Koneksi Live Sekarang'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSyncSpreadsheet}
                    disabled={syncing}
                    className="w-full px-4 py-2.5 rounded-xl border border-purple-200 hover:bg-purple-50 text-purple-900 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4 text-purple-700" />
                    <span>{syncing ? 'Sinkronisasi Berjalan...' : 'Sinkronkan Data Ketidakhadiran'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL KONFIRMASI HAPUS AJUAN */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center mx-auto shadow-xs">
              <Trash2 className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-base font-black text-slate-900">
                {itemToDelete.status?.toLowerCase().includes('menunggu')
                  ? 'Hapus Ajuan Menunggu Verifikasi?'
                  : 'Hapus Catatan Ketidakhadiran?'}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Ajuan ketidakhadiran untuk <strong className="text-slate-800">{itemToDelete.nama}</strong> ({itemToDelete.jenis}) tanggal <span className="font-mono text-slate-700">{itemToDelete.tanggal_awal}</span> akan dibatalkan &amp; dihapus secara permanen.
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Status Ajuan:</span>
                <span className="font-bold px-2.5 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-900 border border-amber-300">
                  Menunggu Verifikasi
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Jenis:</span>
                <span className="font-bold text-rose-700">{itemToDelete.jenis}</span>
              </div>
              <div className="flex justify-between items-start gap-2">
                <span className="text-slate-500 font-medium shrink-0">Alasan / Ket:</span>
                <span className="font-semibold text-slate-800 text-right line-clamp-2">{itemToDelete.keterangan}</span>
              </div>
              {itemToDelete.inval_guru && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Guru Pengganti:</span>
                  <span className="font-semibold text-slate-800">{itemToDelete.inval_guru}</span>
                </div>
              )}
              {itemToDelete.surat_bukti_url && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Berkas Bukti:</span>
                  <span className="font-mono text-purple-700 text-[11px] font-bold truncate max-w-[180px]">
                    {itemToDelete.surat_bukti_name || 'Tersedia di Folder Drive'}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
              >
                Batalkan
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <Trash2 className="w-4 h-4" />
                <span>Ya, Hapus Ajuan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: UBAH STATUS & KELENGKAPAN SURAT (Tata Usaha / Admin / Kepala Sekolah) */}
      {statusModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-200 space-y-5 animate-in fade-in zoom-in-95 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    Verifikasi Status &amp; Surat
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Otoritas Tata Usaha / Admin / Kepala Sekolah
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatusModalItem(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Info Pegawai */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Nama Guru / Tendik:</span>
                <strong className="text-slate-900 font-bold">{statusModalItem.nama}</strong>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">NIP / Mapel:</span>
                <span className="font-mono text-slate-700">{statusModalItem.nip} • {statusModalItem.mapel || 'Guru'}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Tanggal:</span>
                <span className="font-semibold text-slate-800">
                  {statusModalItem.tanggal_awal === statusModalItem.tanggal_akhir || !statusModalItem.tanggal_akhir
                    ? statusModalItem.tanggal_awal
                    : `${statusModalItem.tanggal_awal} s.d ${statusModalItem.tanggal_akhir}`}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500 font-medium">Jenis Izin/Sakit:</span>
                <span className="font-bold text-rose-700">{statusModalItem.jenis}</span>
              </div>
            </div>

            {/* 1. Status Perubahan */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Pilih Status Verifikasi <span className="text-rose-500">*</span>
              </label>
              <select
                value={statusModalStatus}
                onChange={(e) => setStatusModalStatus(e.target.value as StatusKetidakhadiran)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:border-indigo-600 outline-none cursor-pointer"
              >
                <option value="Disetujui">✓ Disetujui (Disposisi Pimpinan/TU)</option>
                <option value="Diverifikasi">✓ Diverifikasi (Telah Diperiksa)</option>
                <option value="Menunggu">⏳ Menunggu Verifikasi</option>
                <option value="Ditolak">✕ Tidak Disetujui / Ditolak</option>
              </select>
            </div>

            {/* 2. Kolom Ada Surat / Tidak (Diisi oleh Tata Usaha / Admin / Kepsek) */}
            <div className="space-y-2 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/90">
              <label className="block text-xs font-black text-amber-950">
                Kolom Kelengkapan Surat (Ada Surat / Tidak):
              </label>
              <p className="text-[11px] text-amber-800 leading-snug">
                Pilih ketersediaan surat fisik atau lampiran dokter/dinas resmi saat melakukan perubahan status:
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setStatusModalAdaSurat('Ada Surat')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    statusModalAdaSurat === 'Ada Surat'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <FileCheck className="w-4 h-4" />
                  <span>Ada Surat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatusModalAdaSurat('Tidak Ada')}
                  className={`p-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                    statusModalAdaSurat === 'Tidak Ada'
                      ? 'bg-slate-700 text-white border-slate-800 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <X className="w-4 h-4" />
                  <span>Tidak Ada</span>
                </button>
              </div>
            </div>

            {/* 3. Catatan Tambahan (Opsional) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                Catatan Verifikasi Tata Usaha / Admin (Opsional)
              </label>
              <textarea
                value={statusModalCatatan}
                onChange={(e) => setStatusModalCatatan(e.target.value)}
                rows={2}
                placeholder="Contoh: Surat fisik telah diterima di meja TU / Syafakillah..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-indigo-600 outline-none resize-none"
              />
            </div>

            {/* Aksi Tombol */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStatusModalItem(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveStatusModal}
                className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Simpan Status &amp; Surat</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: EDIT DATA KETIDAKHADIRAN (Aksi Editing jika ada perbedaan tanggal / data yayasan) */}
      {editingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5 my-8 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center font-bold">
                  <Edit className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-black text-slate-900">
                    Edit Data Ketidakhadiran Guru &amp; Ditendik
                  </h3>
                  <p className="text-xs text-slate-500">
                    Perbaiki tanggal atau sesuaikan perbedaan catatan dengan pihak Yayasan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 flex items-center justify-center transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              {/* 1. Pilih Pegawai */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nama Guru / Tendik <span className="text-rose-500">*</span>
                </label>
                {hasFullAccess ? (
                  <select
                    value={editNip}
                    onChange={(e) => setEditNip(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:border-indigo-600 outline-none cursor-pointer"
                  >
                    {allTeachers.map((t) => (
                      <option key={t.nip} value={t.nip}>
                        {t.nama} ({t.mapel || 'Guru'}) - NIP: {t.nip}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800">
                    {editingItem.nama} (NIP: {editingItem.nip})
                  </div>
                )}
              </div>

              {/* 2. Rentang Tanggal (Perbedaan tanggal atau ketidaksamaan dengan yayasan) */}
              <div className="p-3.5 rounded-2xl bg-blue-50/60 border border-blue-200/90 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-blue-950 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-blue-600" />
                    <span>Penyesuaian Tanggal Ketidakhadiran</span>
                  </label>
                  <span className="text-[10px] font-bold text-blue-800 bg-blue-100 px-2 py-0.5 rounded-full">
                    Sinkronisasi Yayasan
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Tanggal Mulai <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      value={editTanggalAwal}
                      onChange={(e) => {
                        setEditTanggalAwal(e.target.value);
                        if (!editTanggalAkhir || editTanggalAkhir < e.target.value) {
                          setEditTanggalAkhir(e.target.value);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:border-blue-600 outline-none"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Tanggal Selesai
                    </label>
                    <input
                      type="date"
                      value={editTanggalAkhir}
                      min={editTanggalAwal}
                      onChange={(e) => setEditTanggalAkhir(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:border-blue-600 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Jenis & Kolom Ada Surat / Tidak */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Jenis Ketidakhadiran <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={editJenis}
                    onChange={(e) => setEditJenis(e.target.value as JenisKetidakhadiran)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-900 focus:border-indigo-600 outline-none cursor-pointer"
                  >
                    <option value="Sakit">Sakit</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Dinas Luar">Dinas Luar / Pelatihan</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Kolom Ada Surat / Tidak <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditAdaSurat('Ada Surat')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        editAdaSurat === 'Ada Surat'
                          ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      <span>Ada Surat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditAdaSurat('Tidak Ada')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
                        editAdaSurat === 'Tidak Ada'
                          ? 'bg-slate-700 text-white border-slate-800 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Tidak Ada</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 4. Status Verifikasi (Khusus Tata Usaha / Admin / Kepsek) */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Status Verifikasi Kehadiran
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as StatusKetidakhadiran)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-900 focus:border-indigo-600 outline-none cursor-pointer"
                >
                  <option value="Disetujui">✓ Disetujui Pimpinan / Tata Usaha</option>
                  <option value="Diverifikasi">✓ Diverifikasi</option>
                  <option value="Menunggu">⏳ Menunggu Verifikasi</option>
                  <option value="Ditolak">✕ Tidak Disetujui</option>
                </select>
              </div>

              {/* 5. Guru Pengganti (Inval) & Kelas Terdampak */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Guru Pengganti / Inval (Opsional)
                  </label>
                  <input
                    type="text"
                    value={editInval}
                    onChange={(e) => setEditInval(e.target.value)}
                    placeholder="Nama guru pengganti atau Tugas Mandiri"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-indigo-600 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Kelas Terdampak (Opsional)
                  </label>
                  <input
                    type="text"
                    value={editKelas}
                    onChange={(e) => setEditKelas(e.target.value)}
                    placeholder="Contoh: Kelas 7A, 8B"
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-indigo-600 outline-none"
                  />
                </div>
              </div>

              {/* 6. Keterangan / Alasan */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Keterangan / Alasan Detail <span className="text-rose-500">*</span>
                </label>
                <textarea
                  value={editKeterangan}
                  onChange={(e) => setEditKeterangan(e.target.value)}
                  rows={2}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-indigo-600 outline-none resize-none"
                  required
                />
              </div>

              {/* 7. Catatan Admin / Tata Usaha */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Catatan Admin / Tata Usaha (Sinkronisasi Catatan Yayasan)
                </label>
                <input
                  type="text"
                  value={editCatatanAdmin}
                  onChange={(e) => setEditCatatanAdmin(e.target.value)}
                  placeholder="Contoh: Tanggal disesuaikan dengan laporan presensi yayasan"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs text-slate-900 focus:border-indigo-600 outline-none"
                />
              </div>

              {/* 8. Berkas Bukti Surat Baru (Opsional) */}
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-2">
                <label className="block font-bold text-slate-700">
                  Perbarui Berkas Bukti Surat (Opsional)
                </label>
                {editBuktiUrl && !editFile && (
                  <div className="flex items-center justify-between bg-white p-2 rounded-xl border border-slate-200">
                    <span className="text-[11px] text-purple-700 font-mono truncate max-w-[280px]">
                      {editBuktiName || 'Berkas surat saat ini tersedia'}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenBukti(editBuktiUrl, editBuktiName)}
                      className="text-[11px] font-bold text-purple-700 hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <span>Lihat</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                )}
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setEditFile(e.target.files[0]);
                      setEditAdaSurat('Ada Surat');
                    }
                  }}
                  className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100 cursor-pointer"
                />
              </div>
            </div>

            {/* Aksi Tombol Edit */}
            <div className="flex items-center gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="flex-1 px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEditModal}
                disabled={isSavingEdit}
                className="flex-1 px-4 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
              >
                {isSavingEdit ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Menyimpan...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Simpan Perubahan Data</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU BERKAS SURAT BUKTI */}
      {buktiPreview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={closeBuktiPreview}
        >
          <div
            className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 truncate">{buktiPreview.name}</h3>
                  <p className="text-[11px] text-slate-500">Pratinjau Surat / Dokumen Bukti</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={buktiPreview.url}
                  download={buktiPreview.name}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka / Unduh</span>
                </a>
                <button
                  type="button"
                  onClick={closeBuktiPreview}
                  className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
                  title="Tutup Pratinjau"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[360px]">
              {buktiPreview.mime.startsWith('image/') ? (
                <img
                  src={buktiPreview.url}
                  alt={buktiPreview.name}
                  className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-sm bg-white"
                />
              ) : (
                <iframe
                  src={buktiPreview.url}
                  title={buktiPreview.name}
                  className="w-full h-[68vh] rounded-xl border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
