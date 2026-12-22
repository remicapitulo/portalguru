import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Share2,
  Calendar,
  Upload,
  CheckCircle2,
  AlertCircle,
  FileText,
  Download,
  Image as ImageIcon,
  ExternalLink,
  RefreshCw,
  Search,
  Filter,
  UserCheck,
  X,
  Plus,
  Eye,
  Award,
  Layers,
  Sparkles,
  ChevronDown,
  Settings,
  Trash2,
  Pencil,
  Clock,
  ShieldAlert,
  CalendarOff,
  Save,
  UserPlus,
  Check,
  Copy
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { User, SchoolConfig, AppDatabase } from '../types';
import {
  eflyerService,
  EflyerReport,
  EflyerExemptionCategory,
  EflyerExemptionRule,
  MONTH_NAMES,
  calculateEflyerPoin,
  DEFAULT_EFLAYER_APPS_SCRIPT_URL,
  getDriveDirectImageUrl,
  getDriveThumbnailUrl,
  getDrivePreviewEmbedUrl,
  extractDriveFileId,
  DUPLICATE_REJECTION_EFFECTIVE_DATE,
} from '../db/eflayerService';
import { spreadsheetService } from '../db/spreadsheetService';
import { dbService } from '../db/storage';
import {
  ImageFingerprint,
  computeImageFingerprint,
  serializeFingerprint,
  areFingerprintsSameImage,
} from '../utils/imageFingerprint';
import { isAdminOrKepsek, isWakasekRole, isHeadmasterUser } from '../utils/roles';

interface UpdateEflyerViewProps {
  currentUser: User | null;
  db: AppDatabase;
  config: SchoolConfig;
  requestedTab?: { tab: 'form' | 'progress' | 'exemptions'; nonce: number } | null;
  onActiveTabChange?: (tab: 'form' | 'progress' | 'exemptions') => void;
  onOpenEflyerSettings?: () => void;
}

const PLATFORM_OPTIONS = [
  { id: 'Status WA', label: 'Status WhatsApp', color: 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' },
  { id: 'Instagram', label: 'Instagram', color: 'bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100' },
  { id: 'Facebook', label: 'Facebook', color: 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100' },
  { id: 'Tiktok', label: 'TikTok', color: 'bg-slate-900 text-white border-slate-700 hover:bg-slate-800' },
  { id: 'Lainnya', label: 'Lainnya', color: 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100' }
];

const MAX_EFLYER_ENTRIES = 5;

interface EflyerFormEntry {
  id: string;
  tanggalUpdate: string;
  bukti1: string;
  bukti2: string;
  bukti1Fp?: ImageFingerprint;
  bukti2Fp?: ImageFingerprint;
}

const getTodayDateString = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const createEflyerEntry = (tanggalUpdate = getTodayDateString()): EflyerFormEntry => ({
  id: `efl-entry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  tanggalUpdate,
  bukti1: '',
  bukti2: '',
});

// Helper kompresi gambar berbasis HTML5 Canvas untuk mencegah batas kuota localStorage
const compressImage = (file: File, maxWidth = 1200, maxHeight = 1200, quality = 0.75): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        const compressed = canvas.toDataURL('image/jpeg', quality);
        resolve(compressed);
      };
      img.onerror = () => resolve(e.target?.result as string);
      img.src = e.target?.result as string;
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(file);
  });
};

export const UpdateEflyerView: React.FC<UpdateEflyerViewProps> = ({
  currentUser,
  db,
  config,
  requestedTab,
  onActiveTabChange,
  onOpenEflyerSettings,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser, config);
  const isWakasek = isWakasekRole(currentUser, config);
  const canViewAllMatrix = isAdmin || isWakasek;

  const EFLAYER_SUBTAB_KEY = 'portal_guru_eflayer_subtab';
  const [activeTab, setActiveTab] = useState<'form' | 'progress' | 'exemptions'>(() => {
    if (requestedTab?.tab) {
      return requestedTab.tab === 'exemptions' && !canViewAllMatrix ? 'form' : requestedTab.tab;
    }
    try {
      const saved = localStorage.getItem(EFLAYER_SUBTAB_KEY);
      if (saved === 'form' || saved === 'progress' || (saved === 'exemptions' && canViewAllMatrix)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'form';
  });

  useEffect(() => {
    try {
      localStorage.setItem(EFLAYER_SUBTAB_KEY, activeTab);
    } catch {
      // Ignore storage errors
    }
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    if (!requestedTab?.tab) return;
    setActiveTab(requestedTab.tab === 'exemptions' && !canViewAllMatrix ? 'form' : requestedTab.tab);
    if (requestedTab.tab === 'form') {
      const tid = window.setTimeout(() => {
        document.getElementById('eflayer-form-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(tid);
    }
  }, [requestedTab, canViewAllMatrix]);
  const [reports, setReports] = useState<EflyerReport[]>(() => eflyerService.getCachedReports());
  const [loading, setLoading] = useState<boolean>(
    () => !eflyerService.hasFetchedThisSession() && eflyerService.getCachedReports().length === 0
  );
  const [refreshing, setRefreshing] = useState(false);

  // Form State
  const [selectedTeacherName, setSelectedTeacherName] = useState<string>(currentUser?.nama || '');
  const [selectedTeacherNip, setSelectedTeacherNip] = useState<string>(currentUser?.nip || '');
  const [selectedPlatforms, setSelectedPlatforms] = useState<string[]>(['Status WA']);
  const [customPlatform, setCustomPlatform] = useState<string>('');

  // Multi-date entries (1..5 tanggal update, masing-masing 2 kotak bukti: Kotak 1 wajib, Kotak 2 pilihan)
  const [entries, setEntries] = useState<EflyerFormEntry[]>(() => [createEflyerEntry()]);
  const [compressingTarget, setCompressingTarget] = useState<{ entryId: string; boxNum: 1 | 2 } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitProgress, setSubmitProgress] = useState<{ current: number; total: number } | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [remoteStatus, setRemoteStatus] = useState<string>('');

  // Tab 2 Progress Filters
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [adminViewMode, setAdminViewMode] = useState<'matrix' | 'log' | 'personal'>('matrix');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMonth, setFilterMonth] = useState<number | 'all'>('all');
  const [waMonthFilter, setWaMonthFilter] = useState<number | 'annual'>(() => new Date().getMonth());
  const [copiedWaNotification, setCopiedWaNotification] = useState(false);

  // Pilih Tahun laporan berdasarkan data yang masuk saja (jika tidak ada data, tahun dihilangkan)
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    reports.forEach((r) => {
      const parsed = eflyerService.parseDate(r.tanggal_update || r.timestamp);
      if (parsed.year && parsed.year >= 2020 && parsed.year <= 2035) {
        yearsSet.add(parsed.year);
      }
    });

    const sorted = Array.from(yearsSet).sort((a, b) => b - a);
    return sorted.length > 0 ? sorted : [new Date().getFullYear()];
  }, [reports]);

  // Otomatis sinkronkan selectedYear jika tahun yang dipilih tidak ada di daftar data yang masuk
  useEffect(() => {
    if (availableYears.length > 0 && !availableYears.includes(selectedYear)) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, selectedYear]);
  
  // Fingerprint revision trigger so background Drive hashing refreshes duplicate annotations
  const [fpRevision, setFpRevision] = useState(0);

  // Edit & Delete Modal State
  const [editingReport, setEditingReport] = useState<EflyerReport | null>(null);
  const [editTanggal, setEditTanggal] = useState('');
  const [editPlatforms, setEditPlatforms] = useState<string[]>(['Status WA']);
  const [editCustomPlatform, setEditCustomPlatform] = useState('');
  const [editBukti1, setEditBukti1] = useState('');
  const [editBukti2, setEditBukti2] = useState('');
  const [editBukti1Fp, setEditBukti1Fp] = useState<ImageFingerprint | undefined>(undefined);
  const [editBukti2Fp, setEditBukti2Fp] = useState<ImageFingerprint | undefined>(undefined);
  const [editCompressing, setEditCompressing] = useState<1 | 2 | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  // Screenshot modal preview
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [previewLoadError, setPreviewLoadError] = useState(false);
  const [proofListModal, setProofListModal] = useState<{
    title: string;
    teacher: User;
    year: number;
    monthIndex?: number;
  } | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Exemption (Pengecualian Guru Baru & Cuti) State
  const [exemptionRevision, setExemptionRevision] = useState(0);
  const [editingExemptionId, setEditingExemptionId] = useState<string | null>(null);
  const [exTeacherNip, setExTeacherNip] = useState<string>('');
  const [exYear, setExYear] = useState<number>(new Date().getFullYear());
  const [exCategory, setExCategory] = useState<EflyerExemptionCategory>('guru_baru');
  const [exMonths, setExMonths] = useState<number[]>([]);
  const [exNotes, setExNotes] = useState<string>('');
  const [exSaving, setExSaving] = useState(false);
  const [exError, setExError] = useState('');
  const [confirmDeleteExId, setConfirmDeleteExId] = useState<string | null>(null);

  const openPreview = (url: string) => {
    setPreviewLoadError(false);
    setPreviewImage(url);
  };

  // List of active teachers for dropdown
  const teachers = useMemo(() => {
    return (db.users || [])
      .filter((u) => !u.role || (u.role.toLowerCase() !== 'administrator' && u.nip !== 'admin'))
      .sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' }));
  }, [db.users]);

  const headmasterUsers = useMemo(() => {
    return teachers.filter((t) => isHeadmasterUser(t, config));
  }, [teachers, config]);

  // Pada "Matriks Laporan Eflayer Seluruh Guru" dan rekap laporan, guru yang menjadi Kepala Sekolah disembunyikan.
  const matrixTeachers = useMemo(() => {
    return teachers.filter((t) => !isHeadmasterUser(t, config));
  }, [teachers, config]);

  const allExemptions = useMemo(() => {
    return eflyerService.getExemptions();
  }, [exemptionRevision, config.eflayer_exemptions_json]);

  const yearExemptions = useMemo(() => {
    return allExemptions
      .filter((r) => Number(r.year) === Number(selectedYear))
      .sort((a, b) => (a.teacherName || '').localeCompare(b.teacherName || '', 'id', { sensitivity: 'base' }));
  }, [allExemptions, selectedYear]);

  const exemptionFormYearList = useMemo(() => {
    return allExemptions
      .filter((r) => Number(r.year) === Number(exYear))
      .sort((a, b) => (a.teacherName || '').localeCompare(b.teacherName || '', 'id', { sensitivity: 'base' }));
  }, [allExemptions, exYear]);

  useEffect(() => {
    if (!isAdmin && activeTab === 'exemptions') {
      setActiveTab('form');
    }
  }, [isAdmin, activeTab]);

  const syncRemoteExemptions = async (force = false) => {
    try {
      const settingsRes = await spreadsheetService.fetchSettings({ force });
      const rawEx = settingsRes?.success && settingsRes.data ? settingsRes.data.eflayer_exemptions_json : undefined;
      if (typeof rawEx === 'string' && rawEx.trim() !== '') {
        const trimmed = rawEx.trim();
        const current = (dbService.getConfig().eflayer_exemptions_json || '').trim();
        if (trimmed !== current) {
          dbService.updateConfig({ eflayer_exemptions_json: trimmed });
          setExemptionRevision((v) => v + 1);
        }
      }
    } catch {
      // Ignore background settings sync error
    }
  };

  // Load initial reports ONLY if the one-time startup session sync hasn't completed yet
  useEffect(() => {
    const unsubscribe = eflyerService.subscribe(() => {
      setReports(eflyerService.getCachedReports());
      setLoading(false);
    });

    if (!eflyerService.hasFetchedThisSession()) {
      eflyerService
        .fetchSpreadsheetReports()
        .then((sheetRes) => {
          if (sheetRes.success) {
            setReports(eflyerService.getCombinedReports(sheetRes.data));
            setSyncError(null);
          } else {
            setReports(eflyerService.getCachedReports());
            if (sheetRes.message) {
              setSyncError(sheetRes.message);
            }
          }
        })
        .catch((e: any) => {
          console.warn('Error loading reports:', e);
          setSyncError(e?.message || 'Gagal memuat data dari Spreadsheet');
        })
        .finally(() => {
          setLoading(false);
        });
    } else {
      setLoading(false);
    }

    return unsubscribe;
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    setSyncError(null);
    try {
      const [res] = await Promise.all([
        eflyerService.fetchSpreadsheetReports({ force: true }),
        syncRemoteExemptions(true),
      ]);
      if (res.success) {
        setReports(eflyerService.getCombinedReports(res.data));
        setSyncError(null);
      } else {
        if (res.message) {
          setSyncError(res.message);
        }
      }
    } catch (err: any) {
      setSyncError(err?.message || 'Gagal memuat data dari Spreadsheet');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAddEntry = () => {
    setErrorMessage('');
    setEntries((prev) => {
      if (prev.length >= MAX_EFLYER_ENTRIES) return prev;
      return [...prev, createEflyerEntry()];
    });
  };

  const handleRemoveEntry = (entryId: string) => {
    setEntries((prev) => (prev.length <= 1 ? prev : prev.filter((item) => item.id !== entryId)));
  };

  const maxUpdateDate = getTodayDateString();

  const handleEntryDateChange = (entryId: string, value: string) => {
    const todayLimit = getTodayDateString();
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value) && value > todayLimit) {
      setErrorMessage('Tanggal yang belum waktunya terkunci. Batas maksimal Tanggal Update adalah hari ini.');
      setEntries((prev) =>
        prev.map((item) => (item.id === entryId ? { ...item, tanggalUpdate: todayLimit } : item))
      );
      return;
    }
    setErrorMessage('');
    setEntries((prev) =>
      prev.map((item) => (item.id === entryId ? { ...item, tanggalUpdate: value } : item))
    );
  };

  const handleClearEntryProof = (entryId: string, boxNum: 1 | 2) => {
    setErrorMessage('');
    setEntries((prev) =>
      prev.map((item) =>
        item.id === entryId
          ? {
              ...item,
              ...(boxNum === 1
                ? { bukti1: '', bukti1Fp: undefined }
                : { bukti2: '', bukti2Fp: undefined }),
            }
          : item
      )
    );
  };

  const resolveFormTargetTeacher = (): User | null => {
    if (isAdmin && selectedTeacherName) {
      return teachers.find((t) => t.nama === selectedTeacherName) || null;
    }
    if (currentUser) return currentUser;
    return selectedTeacherName ? { id: selectedTeacherName, nama: selectedTeacherName, nip: selectedTeacherNip || '', role: 'Guru' } as User : null;
  };

  // Convert, Compress & Reject Duplicate Images immediately on upload
  const handleFileUpload = async (file: File, entryId: string, boxNum: 1 | 2) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Mohon unggah berkas berupa gambar (JPG, PNG, WEBP).');
      return;
    }

    setErrorMessage('');
    setCompressingTarget({ entryId, boxNum });

    try {
      const compressedDataUrl = await compressImage(file, 1200, 1200, 0.75);
      const fp = await computeImageFingerprint(compressedDataUrl);
      const targetTeacher = resolveFormTargetTeacher();

      // 1. Check against other entries/boxes in the current multi-upload form
      for (let i = 0; i < entries.length; i++) {
        const other = entries[i];
        const boxes: Array<{ bNum: 1 | 2; url: string; fp?: ImageFingerprint }> = [
          { bNum: 1, url: other.bukti1, fp: other.bukti1Fp },
          { bNum: 2, url: other.bukti2, fp: other.bukti2Fp },
        ];
        for (const bx of boxes) {
          if (other.id === entryId && bx.bNum === boxNum) continue;
          if (!bx.url) continue;
          if (
            bx.url === compressedDataUrl ||
            (fp && bx.fp && areFingerprintsSameImage(fp, bx.fp))
          ) {
            setErrorMessage(
              `Gambar ditolak: foto ini sama dengan yang sudah dimasukkan pada Tanggal #${i + 1} (Kotak ${bx.bNum}). Gunakan gambar tangkapan layar yang berbeda.`
            );
            return;
          }
        }
      }

      // 2. Ensure Drive thumbnails for this teacher are hashed, then check historical reports
      if (targetTeacher) {
        const newlyHashed = await eflyerService.ensureDriveFingerprintsForTeacher(reports, targetTeacher);
        if (newlyHashed > 0) {
          setFpRevision((v) => v + 1);
        }
        const dupCheck = eflyerService.checkDuplicateImageForUser(
          fp,
          compressedDataUrl,
          targetTeacher,
          reports
        );
        if (dupCheck.isDuplicate) {
          const prevDate = dupCheck.matchedReport?.tanggal_update || dupCheck.matchedReport?.timestamp || '';
          setErrorMessage(
            `Upload ditolak: gambar yang sama sudah pernah diunggah sebelumnya${prevDate ? ` (pada laporan tanggal ${prevDate})` : ''}. Sistem menolak gambar duplikat.`
          );
          return;
        }
      }

      setEntries((prev) =>
        prev.map((item) =>
          item.id === entryId
            ? {
                ...item,
                ...(boxNum === 1
                  ? { bukti1: compressedDataUrl, bukti1Fp: fp || undefined }
                  : { bukti2: compressedDataUrl, bukti2Fp: fp || undefined }),
              }
            : item
        )
      );
    } catch (err) {
      console.warn('Kompresi atau pemeriksaan gambar gagal:', err);
      setErrorMessage('Gagal memproses berkas gambar. Silakan coba gambar lain.');
    } finally {
      setCompressingTarget(null);
    }
  };

  // Toggle platform selection
  const togglePlatform = (p: string) => {
    if (selectedPlatforms.includes(p)) {
      if (selectedPlatforms.length > 1) {
        setSelectedPlatforms(selectedPlatforms.filter((item) => item !== p));
      }
    } else {
      setSelectedPlatforms([...selectedPlatforms, p]);
    }
  };

  // Form Submit Handler (Supports 1..5 Tanggal Update batch submission)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setRemoteStatus('');

    if (!selectedTeacherName.trim()) {
      setErrorMessage('Nama Guru pelapor wajib diisi.');
      return;
    }

    if (entries.length === 0 || entries.length > MAX_EFLYER_ENTRIES) {
      setErrorMessage(`Jumlah tanggal update harus antara 1 sampai ${MAX_EFLYER_ENTRIES}.`);
      return;
    }

    const todayLimit = getTodayDateString();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      const labelPrefix = entries.length > 1 ? `Tanggal Update #${i + 1}` : 'Tanggal Update';
      if (!entry.tanggalUpdate) {
        setErrorMessage(`${labelPrefix} wajib dipilih.`);
        return;
      }
      if (entry.tanggalUpdate > todayLimit) {
        setErrorMessage(`${labelPrefix} terkunci karena melewati tanggal berjalan hari ini.`);
        return;
      }
      if (!entry.bukti1) {
        setErrorMessage(`Bukti Screenshoot Kotak 1 pada ${labelPrefix} wajib diunggah.`);
        return;
      }
    }

    setSubmitting(true);
    setSubmitProgress({ current: 1, total: entries.length });

    try {
      // Final duplicate-image guard before saving anything
      const targetTeacher = resolveFormTargetTeacher();
      if (targetTeacher) {
        const newlyHashed = await eflyerService.ensureDriveFingerprintsForTeacher(reports, targetTeacher);
        if (newlyHashed > 0) {
          setFpRevision((v) => v + 1);
        }
      }

      const batchProofs: Array<{ label: string; url: string; fp: ImageFingerprint | null }> = [];
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const boxes: Array<{ boxNum: 1 | 2; url: string; fp?: ImageFingerprint }> = [
          { boxNum: 1, url: entry.bukti1, fp: entry.bukti1Fp },
          ...(entry.bukti2 ? [{ boxNum: 2 as const, url: entry.bukti2, fp: entry.bukti2Fp }] : []),
        ];
        for (const bx of boxes) {
          const fp = bx.fp || (await computeImageFingerprint(bx.url));
          const label = `Tanggal #${i + 1} Kotak ${bx.boxNum}`;
          for (const prev of batchProofs) {
            if (prev.url === bx.url || (fp && prev.fp && areFingerprintsSameImage(fp, prev.fp))) {
              setErrorMessage(`Upload ditolak: gambar pada ${label} sama dengan gambar pada ${prev.label}.`);
              setSubmitting(false);
              setSubmitProgress(null);
              return;
            }
          }
          if (targetTeacher) {
            const dup = eflyerService.checkDuplicateImageForUser(fp, bx.url, targetTeacher, reports);
            if (dup.isDuplicate) {
              const prevDate = dup.matchedReport?.tanggal_update || dup.matchedReport?.timestamp || '';
              setErrorMessage(
                `Upload ditolak: gambar pada ${label} sudah pernah diunggah sebelumnya${prevDate ? ` (${prevDate})` : ''}.`
              );
              setSubmitting(false);
              setSubmitProgress(null);
              return;
            }
          }
          batchProofs.push({ label, url: bx.url, fp });
        }
      }

      const platformStr = selectedPlatforms.includes('Lainnya') && customPlatform.trim()
        ? selectedPlatforms.map((p) => p === 'Lainnya' ? `Lainnya: ${customPlatform.trim()}` : p).join(', ')
        : selectedPlatforms.join(', ');

      const targetScriptUrl = config.eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
      const hasScriptUrl = Boolean(targetScriptUrl && targetScriptUrl.trim());
      let syncedCount = 0;
      let lastSyncMessage = '';

      for (let i = 0; i < entries.length; i++) {
        setSubmitProgress({ current: i + 1, total: entries.length });
        const entry = entries[i];
        const fp1 = entry.bukti1Fp || (await computeImageFingerprint(entry.bukti1));
        const fp1Str = fp1 ? serializeFingerprint(fp1) : undefined;
        const fp2 = entry.bukti2 ? (entry.bukti2Fp || (await computeImageFingerprint(entry.bukti2))) : null;
        const fp2Str = fp2 ? serializeFingerprint(fp2) : undefined;

        const reportPayload = {
          timestamp: new Date().toLocaleString('id-ID'),
          tanggal_update: entry.tanggalUpdate,
          nama: selectedTeacherName.trim(),
          platform: platformStr,
          bukti_1: entry.bukti1,
          bukti_2: entry.bukti2 || undefined,
          bukti1Fp: fp1Str,
          bukti2Fp: fp2Str,
        };

        // 1. Simpan ke sistem portal (aman dari kuota & seketika masuk ke rekap poin)
        let newRecord: EflyerReport;
        try {
          newRecord = eflyerService.saveLocalReport(reportPayload);
          setReports((prev) => [newRecord, ...prev]);
        } catch (saveErr: any) {
          console.error('Error saat menyimpan laporan lokal:', saveErr);
          newRecord = {
            ...reportPayload,
            id: `EFL-LOC-${Date.now()}-${i}`,
            source: 'local'
          };
          setReports((prev) => [newRecord, ...prev]);
        }

        // 2. Sinkronkan ke Google Drive & Spreadsheet secara berurutan agar aman dari ScriptLock
        if (hasScriptUrl) {
          try {
            const remoteRes = await eflyerService.submitToAppsScript(reportPayload, targetScriptUrl);
            if (remoteRes.success) {
              syncedCount++;
              eflyerService.updateLocalReportUrls(newRecord.id, remoteRes.driveUrls, true);
              setReports((prev) =>
                prev.map((r) =>
                  r.id === newRecord.id
                    ? {
                        ...r,
                        syncedToSheet: true,
                        bukti_1: remoteRes.driveUrls?.bukti_1 || r.bukti_1,
                        bukti_2: remoteRes.driveUrls?.bukti_2 || r.bukti_2,
                      }
                    : r
                )
              );
            } else {
              console.info('Catatan Google Apps Script:', remoteRes.message);
              lastSyncMessage = remoteRes.message;
            }
          } catch (scriptErr: any) {
            console.warn('Google Script submit error:', scriptErr);
          }
        }
      }

      // 3. Jika ada yang sukses terkirim ke Google Sheet, sinkronkan ulang data Sheet agar cache & PKG selalu terbaru
      if (syncedCount > 0) {
        try {
          const freshRes = await eflyerService.fetchSpreadsheetReports({ force: true });
          if (freshRes.success) {
            setReports(eflyerService.getCombinedReports(freshRes.data));
          }
        } catch {
          // Abaikan jika refresh latar belakang gagal; laporan tetap aman di state & localStorage
        }
      }

      const totalSubmitted = entries.length;
      if (hasScriptUrl) {
        if (syncedCount === totalSubmitted) {
          setRemoteStatus(
            totalSubmitted > 1
              ? `✓ ${totalSubmitted} laporan dan berkas foto sukses tersimpan ke Google Drive & Spreadsheet!`
              : '✓ Data dan berkas foto sukses tersimpan ke Google Drive & Spreadsheet!'
          );
        } else if (syncedCount > 0) {
          setRemoteStatus(
            `✓ ${totalSubmitted} laporan tersimpan di portal (${syncedCount}/${totalSubmitted} tersinkron ke Google Drive & Spreadsheet). ${lastSyncMessage}`
          );
        } else {
          setRemoteStatus(
            `✓ ${totalSubmitted} laporan tersimpan di sistem portal. ${lastSyncMessage ? `Catatan Google Script: ${lastSyncMessage}` : ''}`.trim()
          );
        }
      } else {
        setRemoteStatus(`✓ ${totalSubmitted} laporan tersimpan di penyimpanan portal internal.`);
      }

      setSubmitSuccess(true);
      setSubmitting(false);
      setSubmitProgress(null);

      // Reset form entries back to 1 fresh entry
      setEntries([createEflyerEntry()]);

      // Auto dismiss success toast
      setTimeout(() => {
        setSubmitSuccess(false);
      }, 8000);
    } catch (err: any) {
      setSubmitting(false);
      setSubmitProgress(null);
      setErrorMessage(err.message || 'Gagal menyimpan laporan.');
    }
  };

  // Find user's reports for progress
  const targetUserForProgress = useMemo(() => {
    if (isAdmin && selectedTeacherName) {
      const found = teachers.find((t) => t.nama === selectedTeacherName);
      if (found) return found;
    }
    return currentUser || (teachers[0] as User);
  }, [isAdmin, selectedTeacherName, currentUser, teachers]);

  // Background Drive thumbnail fingerprinting for active teacher & opened proof modal teacher
  useEffect(() => {
    const teacherToScan = proofListModal?.teacher || targetUserForProgress;
    if (!teacherToScan || reports.length === 0) return;
    let cancelled = false;
    eflyerService.ensureDriveFingerprintsForTeacher(reports, teacherToScan).then((hashed) => {
      if (!cancelled && hashed > 0) {
        setFpRevision((v) => v + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reports, targetUserForProgress, proofListModal?.teacher]);

  const teacherAnnotatedReports = useMemo(() => {
    if (!targetUserForProgress) return [];
    const annotated = eflyerService.annotateTeacherReports(reports, targetUserForProgress);
    return annotated.filter((r) => {
      const parsed = eflyerService.parseDate(r.tanggal_update || r.timestamp);
      return parsed.year === selectedYear;
    });
  }, [reports, targetUserForProgress, selectedYear, fpRevision]);

  const teacherMonthlySummary = useMemo(() => {
    if (!targetUserForProgress) return [];
    return eflyerService.calculateTeacherMonthlySummary(reports, targetUserForProgress, selectedYear);
  }, [reports, targetUserForProgress, selectedYear, fpRevision, exemptionRevision, config.eflayer_exemptions_json]);

  const teacherAnnualStats = useMemo(() => {
    const annual = eflyerService.calculateAnnualAverage(teacherMonthlySummary);
    const futureCount = teacherMonthlySummary.reduce((acc, m) => acc + (m.pendingFutureCount || 0), 0);
    const duplicateAcceptedCount = teacherMonthlySummary.reduce((acc, m) => acc + (m.duplicateAcceptedCount || 0), 0);
    const duplicateRejectedCount = teacherMonthlySummary.reduce((acc, m) => acc + (m.duplicateRejectedCount || 0), 0);
    const maxMonth = [...teacherMonthlySummary].sort((a, b) => b.shareCount - a.shareCount)[0];
    return {
      totalShare: annual.totalShare,
      avgPoin: annual.avgPoin,
      activeMonthCount: annual.activeMonthCount,
      exemptMonthCount: annual.exemptMonthCount,
      maxMonth,
      futureCount,
      duplicateAcceptedCount,
      duplicateRejectedCount,
    };
  }, [teacherMonthlySummary]);

  // Matrix of ALL teachers (Kepala Sekolah hanya tampil untuk akun Admin)
  const allTeachersMatrix = useMemo(() => {
    return matrixTeachers.map((teacher, index) => {
      const summaries = eflyerService.calculateTeacherMonthlySummary(reports, teacher, selectedYear);
      const annual = eflyerService.calculateAnnualAverage(summaries);
      const totalExcluded = summaries.reduce(
        (acc, m) => acc + (m.pendingFutureCount || 0) + (m.duplicateRejectedCount || 0),
        0
      );
      return {
        no: index + 1,
        teacher,
        summaries,
        totalShare: annual.totalShare,
        totalExcluded,
        avgPoin: annual.avgPoin,
        activeMonthCount: annual.activeMonthCount,
        exemptMonthCount: annual.exemptMonthCount,
      };
    });
  }, [matrixTeachers, reports, selectedYear, fpRevision, exemptionRevision, config.eflayer_exemptions_json]);

  const filteredTeachersMatrix = useMemo(() => {
    if (!searchTerm.trim()) return allTeachersMatrix;
    const term = searchTerm.toLowerCase();
    return allTeachersMatrix.filter(
      (item) =>
        item.teacher.nama.toLowerCase().includes(term) ||
        (item.teacher.nip && item.teacher.nip.includes(term)) ||
        (item.teacher.mapel && item.teacher.mapel.toLowerCase().includes(term))
    );
  }, [allTeachersMatrix, searchTerm]);

  // Annotated lookup across all teachers for Admin Log Riwayat
  const annotatedLookupMap = useMemo(() => {
    const map = new Map<string, EflyerReport>();
    for (const teacher of teachers) {
      const annotated = eflyerService.annotateTeacherReports(reports, teacher);
      for (const item of annotated) {
        map.set(eflyerService.getReportStableKey(item), item);
      }
    }
    return map;
  }, [teachers, reports, fpRevision]);

  // Log of all reports (guru yang menjadi Kepala Sekolah disembunyikan dari tampilan laporan)
  const filteredReportsLog = useMemo(() => {
    return reports
      .filter((r) => {
        if (headmasterUsers.some((hm) => eflyerService.isReportForUser(r, hm))) {
          return false;
        }
        const parsed = eflyerService.parseDate(r.tanggal_update || r.timestamp);
        if (parsed.year !== selectedYear) return false;
        if (filterMonth !== 'all' && parsed.month !== filterMonth) return false;
        if (searchTerm.trim()) {
          const term = searchTerm.toLowerCase();
          return (
            r.nama.toLowerCase().includes(term) ||
            r.platform.toLowerCase().includes(term)
          );
        }
        return true;
      })
      .map((r) => {
        const key = eflyerService.getReportStableKey(r);
        return annotatedLookupMap.get(key) || {
          ...r,
          isFutureDate: eflyerService.isFutureReport(r),
        };
      });
  }, [reports, selectedYear, filterMonth, searchTerm, annotatedLookupMap, headmasterUsers]);

  // Dynamic annotated reports for Proof List Modal
  const proofModalAnnotatedReports = useMemo(() => {
    if (!proofListModal) return [];
    const annotated = eflyerService.annotateTeacherReports(reports, proofListModal.teacher);
    return annotated.filter((r) => {
      const parsed = eflyerService.parseDate(r.tanggal_update || r.timestamp);
      if (parsed.year !== proofListModal.year) return false;
      if (proofListModal.monthIndex !== undefined && parsed.month !== proofListModal.monthIndex + 1) {
        return false;
      }
      return true;
    });
  }, [proofListModal, reports, fpRevision]);

  const showTempActionToast = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => {
      setActionToast((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  const canModifyReport = (item: EflyerReport): boolean => {
    if (isAdmin) return true;
    if (!currentUser) return false;
    return eflyerService.isReportForUser(item, currentUser);
  };

  const openEditModal = (report: EflyerReport) => {
    setEditingReport(report);
    setEditTanggal(eflyerService.parseDate(report.tanggal_update || report.timestamp).formatted);
    const rawPlats = (report.platform || 'Status WA')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const knownIds = new Set(PLATFORM_OPTIONS.map((p) => p.id.toLowerCase()));
    const parsedPlats: string[] = [];
    let customVal = '';
    for (const p of rawPlats) {
      if (p.toLowerCase().startsWith('lainnya:')) {
        if (!parsedPlats.includes('Lainnya')) parsedPlats.push('Lainnya');
        customVal = p.slice(8).trim();
      } else {
        const match = PLATFORM_OPTIONS.find((opt) => opt.id.toLowerCase() === p.toLowerCase());
        if (match && knownIds.has(match.id.toLowerCase())) {
          if (!parsedPlats.includes(match.id)) parsedPlats.push(match.id);
        } else {
          if (!parsedPlats.includes('Lainnya')) parsedPlats.push('Lainnya');
          customVal = customVal ? `${customVal}, ${p}` : p;
        }
      }
    }
    setEditPlatforms(parsedPlats.length > 0 ? parsedPlats : ['Status WA']);
    setEditCustomPlatform(customVal);
    setEditBukti1(report.bukti_1 || '');
    setEditBukti2(report.bukti_2 || '');
    setEditBukti1Fp(undefined);
    setEditBukti2Fp(undefined);
    setEditError('');
  };

  const toggleEditPlatform = (p: string) => {
    if (editPlatforms.includes(p)) {
      if (editPlatforms.length > 1) {
        setEditPlatforms(editPlatforms.filter((item) => item !== p));
      }
    } else {
      setEditPlatforms([...editPlatforms, p]);
    }
  };

  const handleEditFileUpload = async (file: File, boxNum: 1 | 2) => {
    if (!file || !editingReport) return;
    if (!file.type.startsWith('image/')) {
      setEditError('Mohon unggah berkas berupa gambar (JPG, PNG, WEBP).');
      return;
    }
    setEditError('');
    setEditCompressing(boxNum);
    try {
      const compressed = await compressImage(file, 1200, 1200, 0.75);
      const fp = await computeImageFingerprint(compressed);

      // Check against the other box in Edit modal
      const otherImg = boxNum === 1 ? editBukti2 : editBukti1;
      const otherFp = boxNum === 1 ? editBukti2Fp : editBukti1Fp;
      if (otherImg && (otherImg === compressed || (fp && otherFp && areFingerprintsSameImage(fp, otherFp)))) {
        setEditError(`Gambar ditolak: sama dengan gambar di Kotak ${boxNum === 1 ? 2 : 1}.`);
        return;
      }

      const ownerTeacher =
        teachers.find((t) => eflyerService.isReportForUser(editingReport, t)) ||
        currentUser ||
        ({ id: editingReport.nama, nama: editingReport.nama, nip: '', role: 'Guru' } as User);

      const newlyHashed = await eflyerService.ensureDriveFingerprintsForTeacher(reports, ownerTeacher);
      if (newlyHashed > 0) setFpRevision((v) => v + 1);

      const dup = eflyerService.checkDuplicateImageForUser(
        fp,
        compressed,
        ownerTeacher,
        reports,
        editingReport.id
      );
      if (dup.isDuplicate) {
        const prevDate = dup.matchedReport?.tanggal_update || dup.matchedReport?.timestamp || '';
        setEditError(
          `Upload ditolak: gambar yang sama sudah pernah diunggah sebelumnya${prevDate ? ` (${prevDate})` : ''}.`
        );
        return;
      }

      if (boxNum === 1) {
        setEditBukti1(compressed);
        setEditBukti1Fp(fp || undefined);
      } else {
        setEditBukti2(compressed);
        setEditBukti2Fp(fp || undefined);
      }
    } catch {
      setEditError('Gagal memproses gambar baru.');
    } finally {
      setEditCompressing(null);
    }
  };

  const handleSaveEditReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReport) return;
    setEditError('');

    const todayLimit = getTodayDateString();
    if (!editTanggal) {
      setEditError('Tanggal Update wajib diisi.');
      return;
    }
    if (editTanggal > todayLimit) {
      setEditError('Tanggal yang belum dirilis/melewati hari ini tidak diperbolehkan. Silakan pilih tanggal hingga hari ini.');
      return;
    }
    if (!editBukti1) {
      setEditError('Bukti Screenshoot Kotak 1 wajib tersedia.');
      return;
    }

    // Enforce image replacement when report date >= 2027-01-01 and image is flagged duplicate
    if (
      editTanggal >= DUPLICATE_REJECTION_EFFECTIVE_DATE &&
      editingReport.isDuplicateImage &&
      !editBukti1Fp
    ) {
      setEditError(
        'Laporan mulai 1 Januari 2027 dengan gambar duplikat pada akun yang sama wajib mengganti gambar bukti (Kotak 1) agar poin dapat dihitung.'
      );
      return;
    }

    setEditSaving(true);
    try {
      const ownerTeacher =
        teachers.find((t) => eflyerService.isReportForUser(editingReport, t)) ||
        currentUser ||
        ({ id: editingReport.nama, nama: editingReport.nama, nip: '', role: 'Guru' } as User);

      // Verify duplicate image if a new image was uploaded in edit modal
      if (editBukti1Fp) {
        const dup1 = eflyerService.checkDuplicateImageForUser(
          editBukti1Fp,
          editBukti1,
          ownerTeacher,
          reports,
          editingReport.id
        );
        if (dup1.isDuplicate) {
          setEditError('Gambar Kotak 1 sama dengan unggahan sebelumnya. Mohon pilih gambar lain.');
          setEditSaving(false);
          return;
        }
      }
      if (editBukti2 && editBukti2Fp) {
        if (editBukti1 === editBukti2 || (editBukti1Fp && areFingerprintsSameImage(editBukti1Fp, editBukti2Fp))) {
          setEditError('Gambar Kotak 2 tidak boleh sama dengan Kotak 1.');
          setEditSaving(false);
          return;
        }
        const dup2 = eflyerService.checkDuplicateImageForUser(
          editBukti2Fp,
          editBukti2,
          ownerTeacher,
          reports,
          editingReport.id
        );
        if (dup2.isDuplicate) {
          setEditError('Gambar Kotak 2 sama dengan unggahan sebelumnya.');
          setEditSaving(false);
          return;
        }
      }

      const platformStr =
        editPlatforms.includes('Lainnya') && editCustomPlatform.trim()
          ? editPlatforms.map((p) => (p === 'Lainnya' ? `Lainnya: ${editCustomPlatform.trim()}` : p)).join(', ')
          : editPlatforms.join(', ');

      const fp1Str = editBukti1Fp ? serializeFingerprint(editBukti1Fp) : editingReport.bukti1Fp;
      const fp2Str = editBukti2
        ? editBukti2Fp
          ? serializeFingerprint(editBukti2Fp)
          : editingReport.bukti2Fp
        : undefined;

      const targetScriptUrl = config.eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
      const res = await eflyerService.editReport(
        editingReport,
        {
          tanggal_update: editTanggal,
          platform: platformStr,
          bukti_1: editBukti1,
          bukti_2: editBukti2 || undefined,
          bukti1Fp: fp1Str,
          bukti2Fp: fp2Str,
        },
        targetScriptUrl
      );

      // Immediately refresh combined reports in state preserving loaded sheet items
      const existingSheetRows = reports.filter((r) => r.source !== 'local');
      setReports(eflyerService.getCombinedReports(existingSheetRows));
      setFpRevision((v) => v + 1);
      setEditingReport(null);
      showTempActionToast(res.message);

      if (res.syncedRemote) {
        eflyerService.fetchSpreadsheetReports({ force: true }).then((fresh) => {
          if (fresh.success) setReports(eflyerService.getCombinedReports(fresh.data));
        }).catch(() => {});
      }
    } catch (err: any) {
      setEditError(err?.message || 'Gagal menyimpan perubahan laporan.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteReport = async (target: EflyerReport) => {
    const stableKey = eflyerService.getReportStableKey(target);
    setDeletingKey(stableKey);
    try {
      const targetScriptUrl = config.eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
      const res = await eflyerService.deleteReport(target, targetScriptUrl);
      const targetKey = eflyerService.getReportStableKey(target);
      setReports((prev) =>
        prev.filter((r) => r.id !== target.id && eflyerService.getReportStableKey(r) !== targetKey)
      );
      setConfirmDeleteKey(null);
      setFpRevision((v) => v + 1);
      showTempActionToast(res.message);

      if (res.syncedRemote) {
        eflyerService.fetchSpreadsheetReports({ force: true }).then((fresh) => {
          if (fresh.success) setReports(eflyerService.getCombinedReports(fresh.data));
        }).catch(() => {});
      }
    } finally {
      setDeletingKey(null);
    }
  };

  // PDF Export for Admin
  const exportPDF = () => {
    const doc = new jsPDF({ orientation: 'landscape', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();

    // Header Kop Sekolah
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42); // slate-900
    doc.text(config.school_name.toUpperCase(), pageWidth / 2, 14, { align: 'center' });

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('REKAPITULASI PROGRES UPDATE EFLAYER & SOSMED GURU', pageWidth / 2, 19, { align: 'center' });
    doc.text(`Tahun Pelaporan: ${selectedYear} • Dicetak pada: ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`, pageWidth / 2, 24, { align: 'center' });

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(14, 27, pageWidth - 14, 27);

    // Kriteria Nilai Reference mini-note
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      'Kriteria Poin: 0 Share = 0 Poin | 1 Share = 56 Poin | ... | >= 20 Share = 100 Poin • Poin Akhir dibagi 12 bulan (bulan kosong pada Pengecualian Guru Baru/Cuti tidak masuk pembagi rata-rata)',
      14,
      32
    );

    // Table Data
    const tableHeaders = [
      'No',
      'Nama Pendidik',
      'Mapel',
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'Mei',
      'Jun',
      'Jul',
      'Agu',
      'Sep',
      'Okt',
      'Nov',
      'Des',
      'Tot. Share',
      'Rata Poin'
    ];

    const tableRows = allTeachersMatrix.map((item, idx) => {
      const monthCells = item.summaries.map((m) => {
        if (m.shareCount > 0) return `${m.shareCount} (${m.poin})`;
        if (m.isExempt) return m.exemptionCategory === 'cuti' ? 'Cuti' : 'Baru';
        return '-';
      });
      const avgLabel =
        item.avgPoin > 0
          ? item.exemptMonthCount > 0
            ? `${item.avgPoin} (/${item.activeMonthCount})`
            : `${item.avgPoin}`
          : '0';
      return [
        idx + 1,
        item.teacher.nama,
        item.teacher.mapel || 'Guru',
        ...monthCells,
        item.totalShare,
        avgLabel
      ];
    });

    autoTable(doc, {
      head: [tableHeaders],
      body: tableRows,
      startY: 35,
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 1.5,
        halign: 'center',
        valign: 'middle',
      },
      headStyles: {
        fillColor: [30, 58, 138], // blue-900
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 42, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 26, halign: 'left' },
        15: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
        16: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
    });

    // Signature Footer
    const finalY = (doc as any).lastAutoTable.finalY + 12;
    const signY = finalY > 175 ? 175 : finalY;

    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);

    // Left signature: Penanggung Jawab Sosmed
    doc.text('Mengetahui,', 25, signY);
    doc.text('Penanggung Jawab Sosmed & Humas', 25, signY + 5);
    doc.text('_____________________________', 25, signY + 25);
    doc.text('Tim IT & Media Sekolah', 25, signY + 30);

    // Right signature: Kepala Sekolah
    const rightCol = pageWidth - 70;
    doc.text('Depok, ' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), rightCol, signY);
    doc.text('Kepala Sekolah,', rightCol, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(config.headmaster || 'Abu Haripin, M.Pd', rightCol, signY + 25);
    doc.setFont('helvetica', 'normal');
    doc.text(`NIK: ${config.headmaster_nip || '03.13.01.13'}`, rightCol, signY + 30);

    doc.save(`Rekap_Update_Eflayer_SMPIT_Pondok_Duta_${selectedYear}.pdf`);
  };

  // Salin Laporan WhatsApp (bulanan atau tahunan) sesuai daftar matriks yang tampil
  const handleCopyWaEflyerReport = () => {
    if (allTeachersMatrix.length === 0) return;

    const schoolName = config.school_name || 'SMPIT Pondok Duta';
    const lines: string[] = [];

    if (waMonthFilter === 'annual') {
      const sorted = [...allTeachersMatrix].sort(
        (a, b) => a.avgPoin - b.avgPoin || a.teacher.nama.localeCompare(b.teacher.nama, 'id')
      );
      const belowTarget = sorted.filter((item) => item.avgPoin < 80);
      const reachedGood = sorted.filter((item) => item.avgPoin >= 80);

      lines.push(`*REKAP PROGRES UPDATE EFLAYER TAHUN ${selectedYear}*`);
      lines.push(`${schoolName}`);
      lines.push(``);
      lines.push(`*Ringkasan:*`);
      lines.push(`- Total Guru: ${allTeachersMatrix.length} Orang`);
      lines.push(`- Rata Poin >= 80: ${reachedGood.length} Guru`);
      lines.push(`- Rata Poin < 80: ${belowTarget.length} Guru`);

      if (belowTarget.length > 0) {
        lines.push(``);
        lines.push(`*PERLU PENINGKATAN (RATA POIN < 80):*`);
        belowTarget.forEach((item, idx) => {
          const activeSuffix = item.exemptMonthCount > 0 ? ` /${item.activeMonthCount} bln aktif` : '';
          lines.push(
            `${idx + 1}. ${item.teacher.nama} — ${item.totalShare} share (Rata ${item.avgPoin} poin${activeSuffix})`
          );
        });
      }

      if (reachedGood.length > 0) {
        lines.push(``);
        lines.push(`*RATA POIN BAIK (>= 80 POIN):*`);
        reachedGood
          .slice()
          .sort((a, b) => b.avgPoin - a.avgPoin || a.teacher.nama.localeCompare(b.teacher.nama, 'id'))
          .forEach((item, idx) => {
            const activeSuffix = item.exemptMonthCount > 0 ? ` /${item.activeMonthCount} bln aktif` : '';
            lines.push(
              `${idx + 1}. ${item.teacher.nama} — ${item.totalShare} share (Rata ${item.avgPoin} poin${activeSuffix})`
            );
          });
      }

      lines.push(``);
      lines.push(
        `_Mohon kepada Bapak/Ibu guru untuk terus mengunggah bukti Update Eflayer secara rutin melalui Portal Guru ${schoolName}._`
      );
    } else {
      const monthIdx = waMonthFilter;
      const monthName = MONTH_NAMES[monthIdx] || 'Bulan Ini';

      const reachedTarget: Array<{ nama: string; share: number; poin: number }> = [];
      const notYetTarget: Array<{ nama: string; share: number; poin: number }> = [];
      const exemptedList: Array<{ nama: string; label: string }> = [];

      allTeachersMatrix.forEach((item) => {
        const m = item.summaries[monthIdx];
        if (!m) return;
        if (m.countedInAvg === false) {
          exemptedList.push({
            nama: item.teacher.nama,
            label: m.exemptionCategory === 'cuti' ? 'Sedang Cuti' : 'Guru Baru',
          });
        } else if (m.shareCount >= 20) {
          reachedTarget.push({ nama: item.teacher.nama, share: m.shareCount, poin: m.poin });
        } else {
          notYetTarget.push({ nama: item.teacher.nama, share: m.shareCount, poin: m.poin });
        }
      });

      notYetTarget.sort((a, b) => a.share - b.share || a.nama.localeCompare(b.nama, 'id'));
      reachedTarget.sort((a, b) => b.share - a.share || a.nama.localeCompare(b.nama, 'id'));

      lines.push(`*REKAP UPDATE EFLAYER - BULAN ${monthName.toUpperCase()} ${selectedYear}*`);
      lines.push(`${schoolName}`);
      lines.push(``);
      lines.push(`*Ringkasan:*`);
      lines.push(`- Tuntas Target (>=20 Share / 100 Poin): ${reachedTarget.length} Guru`);
      lines.push(`- Belum Mencapai Target (<20 Share): ${notYetTarget.length} Guru`);
      if (exemptedList.length > 0) {
        lines.push(`- Pengecualian (Guru Baru / Cuti): ${exemptedList.length} Guru`);
      }

      if (notYetTarget.length > 0) {
        lines.push(``);
        lines.push(`*BELUM MENCAPAI TARGET (20 SHARE):*`);
        notYetTarget.forEach((g, idx) => {
          lines.push(`${idx + 1}. ${g.nama} — ${g.share}/20 share (${g.poin} poin)`);
        });
      }

      if (reachedTarget.length > 0) {
        lines.push(``);
        lines.push(`*SUDAH TUNTAS TARGET (100 POIN):*`);
        reachedTarget.forEach((g, idx) => {
          lines.push(`${idx + 1}. ${g.nama} — ${g.share} share (100 poin)`);
        });
      }

      if (exemptedList.length > 0) {
        lines.push(``);
        lines.push(`*PENGECUALIAN BULAN INI:*`);
        exemptedList.forEach((g, idx) => {
          lines.push(`${idx + 1}. ${g.nama} (${g.label})`);
        });
      }

      lines.push(``);
      lines.push(
        notYetTarget.length > 0
          ? `_Mohon kepada Bapak/Ibu guru yang belum mencapai target 20 share pada bulan ${monthName} ${selectedYear} untuk segera mengunggah bukti Update Eflayer melalui Portal Guru ${schoolName}._`
          : `_Alhamdulillah, seluruh guru aktif telah mencapai target 20 share Update Eflayer pada bulan ${monthName} ${selectedYear}._`
      );
    }

    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      });
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    setCopiedWaNotification(true);
    setTimeout(() => setCopiedWaNotification(false), 3000);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      {/* Top Banner & Tab Controls */}
      <section className="bg-linear-to-r from-fuchsia-900 via-purple-950 to-slate-950 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-7 shadow-xl border border-fuchsia-800/40 relative overflow-hidden">
        <div className="absolute -right-16 -top-16 w-72 h-72 bg-fuchsia-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-fuchsia-300">
              <Share2 className="w-4 h-4 shrink-0" />
              <span>Publikasi Media &amp; Eflayer</span>
            </div>

            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
              Update Eflayer &amp; Sosmed
            </h1>
            <p className="text-xs sm:text-sm text-fuchsia-100/85 max-w-2xl leading-relaxed">
              Pelaporan mandiri publikasi materi promosi, e-flyer dakwah, dan agenda sekolah di media sosial guru beserta rekapitulasi progres penilaian bulanan.
            </p>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
            {isAdmin && onOpenEflyerSettings && (
              <button
                type="button"
                onClick={onOpenEflyerSettings}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                title="Buka pengaturan GAS & Spreadsheet Update Eflayer di menu Pengaturan"
              >
                <Settings className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                <span>Pengaturan GAS</span>
              </button>
            )}

            <button
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-fuchsia-50 text-fuchsia-950 text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 shadow-sm"
              title="Sinkronkan data dengan Google Spreadsheet"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-fuchsia-700 shrink-0 ${refreshing || loading ? 'animate-spin' : ''}`} />
              <span>{refreshing || loading ? 'Menyinkronkan...' : 'Sinkronkan Sheet'}</span>
            </button>
          </div>
        </div>

        {/* Tab Switcher - Atas Bawah di Mobile agar Sangat Lega & Rapi, Berdampingan di Desktop */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 mt-5 pt-4 border-t border-white/10">
          <button
            onClick={() => setActiveTab('form')}
            className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'form'
                ? 'bg-white text-blue-950 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 hover:text-white text-slate-200'
            }`}
          >
            <Upload className="w-4 h-4 text-fuchsia-600 shrink-0" />
            <span>Isi Laporan Eflayer</span>
          </button>

          <button
            onClick={() => setActiveTab('progress')}
            className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'progress'
                ? 'bg-white text-blue-950 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 hover:text-white text-slate-200'
            }`}
          >
            <Award className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Laporan / Progres</span>
            {(loading || refreshing) && reports.length === 0 ? (
              <span
                className={`ml-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'progress'
                    ? 'bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-300'
                    : 'bg-fuchsia-950/80 text-fuchsia-200 border border-fuchsia-500/50'
                }`}
              >
                <RefreshCw className="w-2.5 h-2.5 animate-spin text-fuchsia-400 shrink-0" />
                <span>Sedang Ambil Data...</span>
              </span>
            ) : (
              <span
                className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 transition-colors flex items-center gap-1.5 ${
                  activeTab === 'progress'
                    ? 'bg-fuchsia-100 text-fuchsia-900 border border-fuchsia-300'
                    : 'bg-fuchsia-950/70 text-fuchsia-200 border border-fuchsia-500/40'
                }`}
              >
                {(loading || refreshing) && (
                  <RefreshCw className="w-2.5 h-2.5 animate-spin text-fuchsia-400 shrink-0" />
                )}
                <span>{reports.length} Data</span>
              </span>
            )}
          </button>

          {canViewAllMatrix && (
            <button
              onClick={() => {
                setExYear(selectedYear);
                setActiveTab('exemptions');
              }}
              className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === 'exemptions'
                  ? 'bg-white text-blue-950 shadow-md ring-2 ring-white/20'
                  : 'bg-white/10 hover:bg-white/20 hover:text-white text-slate-200'
              }`}
            >
              <CalendarOff className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Pengecualian</span>
              {yearExemptions.length > 0 && (
                <span
                  className={`ml-1 px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                    activeTab === 'exemptions'
                      ? 'bg-sky-100 text-sky-900 border border-sky-300'
                      : 'bg-sky-950/70 text-sky-200 border border-sky-400/40'
                  }`}
                >
                  {yearExemptions.length}
                </span>
              )}
            </button>
          )}
        </div>
      </section>

      {/* SPREADSHEET ACCESS WARNING IF RESTRICTED */}
      {syncError && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-start sm:items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="text-xs font-bold text-amber-900">Perhatian: Sinkronisasi Google Spreadsheet</p>
              <p className="text-[11px] text-amber-800">{syncError}</p>
            </div>
          </div>
          <button
            onClick={handleRefresh}
            disabled={refreshing}
            className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition shrink-0 cursor-pointer flex items-center gap-1.5 self-end sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Coba Sinkron Ulang</span>
          </button>
        </div>
      )}

      {/* SUCCESS TOAST */}
      {submitSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-start sm:items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5 sm:mt-0" />
            <div>
              <p className="text-sm font-black">Laporan Eflayer Berhasil Dikirim!</p>
              <p className="text-xs text-emerald-700">
                {remoteStatus || 'Data telah tercatat dan progres penilaian bulanan Anda langsung terupdate.'}
              </p>
            </div>
          </div>
          <button
            onClick={() => setActiveTab('progress')}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition shrink-0 self-end sm:self-auto cursor-pointer"
          >
            Lihat Progres & Poin
          </button>
        </div>
      )}

      {/* EDIT / DELETE ACTION TOAST */}
      {actionToast && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 text-blue-900 rounded-2xl flex items-center justify-between gap-3 shadow-xs animate-in fade-in">
          <div className="flex items-center gap-2 text-xs font-bold">
            <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{actionToast}</span>
          </div>
          <button
            onClick={() => setActionToast(null)}
            className="p-1 rounded-lg hover:bg-blue-100 text-blue-700 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 1: FORM ISIAN LAPORAN EFLAYER */}
      {/* ============================================================== */}
      {activeTab === 'form' && (
        <div id="eflayer-form-section" className="scroll-mt-20 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-7 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
              <Upload className="w-5 h-5 text-fuchsia-600" />
              <span>Formulir Pelaporan Update Eflayer</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pilih pelapor dan media publikasi, lalu isi hingga maksimal 5 tanggal update sekaligus (masing-masing 2 kotak bukti: Kotak 1 wajib, Kotak 2 pilihan).
            </p>
          </div>

          {errorMessage && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Field 1: Pelapor / Guru */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Nama Guru Pelapor <span className="text-rose-500">*</span>
              </label>
              {isAdmin ? (
                <div className="relative md:max-w-md">
                  <select
                    value={selectedTeacherName}
                    onChange={(e) => {
                      const name = e.target.value;
                      setSelectedTeacherName(name);
                      const match = teachers.find((t) => t.nama === name);
                      if (match) setSelectedTeacherNip(match.nip);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition appearance-none"
                  >
                    <option value="">-- Pilih Guru --</option>
                    {teachers.map((t) => (
                      <option key={t.id || t.nip} value={t.nama}>
                        {t.nama} ({t.mapel || 'Guru'})
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-900 flex items-center justify-between md:max-w-md">
                  <span>{currentUser?.nama || 'Guru SMPIT Pondok Duta'}</span>
                  <span className="text-[11px] font-mono text-slate-500">NIK: {currentUser?.nip}</span>
                </div>
              )}
            </div>

            {/* Field 2: Update Iklan/Eflayer di? */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-2">
                Update Iklan/Eflayer di Media Mana? <span className="text-rose-500">*</span>
              </label>
              <div className="flex flex-wrap items-center gap-2">
                {PLATFORM_OPTIONS.map((plat) => {
                  const isChecked = selectedPlatforms.includes(plat.id);
                  return (
                    <button
                      type="button"
                      key={plat.id}
                      onClick={() => togglePlatform(plat.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-2 cursor-pointer ${
                        isChecked
                          ? 'bg-blue-700 text-white border-blue-700 shadow-xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <span className={`w-2 h-2 rounded-full ${isChecked ? 'bg-white' : 'bg-slate-400'}`}></span>
                      <span>{plat.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Custom platform input if "Lainnya" is selected */}
              {selectedPlatforms.includes('Lainnya') && (
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={customPlatform}
                    onChange={(e) => setCustomPlatform(e.target.value)}
                    placeholder="Sebutkan media lainnya (misal: Twitter / X, Telegram, Grup Walimurid, dll)..."
                    className="w-full sm:max-w-md px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition"
                  />
                </div>
              )}
            </div>

            {/* Field 3: Multi-upload Tanggal Update (Maks 5) & 2 Kotak Bukti Screenshoot */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-800">
                    Daftar Tanggal Update &amp; Bukti Screenshoot <span className="text-rose-500">*</span>
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Maksimal {MAX_EFLYER_ENTRIES} tanggal update per kirim (batas hingga hari ini; tanggal mendatang dikunci). Setiap tanggal memiliki 2 kotak bukti (Kotak 1 wajib, Kotak 2 pilihan).
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold">
                    {entries.length} / {MAX_EFLYER_ENTRIES} Tanggal
                  </span>
                  <button
                    type="button"
                    onClick={handleAddEntry}
                    disabled={entries.length >= MAX_EFLYER_ENTRIES || submitting}
                    className="px-3 py-1.5 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Tanggal</span>
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                {entries.map((entry, idx) => {
                  const isCompressing1 =
                    compressingTarget?.entryId === entry.id && compressingTarget?.boxNum === 1;
                  const isCompressing2 =
                    compressingTarget?.entryId === entry.id && compressingTarget?.boxNum === 2;

                  return (
                    <div
                      key={entry.id}
                      className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-4"
                    >
                      {/* Header Bar: Nomor + Input Tanggal + Hapus */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/70">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="px-2.5 py-1 rounded-lg bg-blue-900 text-white text-[11px] font-black">
                            Tanggal #{idx + 1}
                          </span>
                          <div className="flex items-center gap-2">
                            <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                              Tanggal Update <span className="text-rose-500">*</span>
                            </label>
                            <input
                              type="date"
                              value={entry.tanggalUpdate}
                              max={maxUpdateDate}
                              onChange={(e) => handleEntryDateChange(entry.id, e.target.value)}
                              required
                              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-blue-600 focus:ring-2 focus:ring-blue-100 outline-none transition"
                            />
                          </div>
                        </div>

                        {entries.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveEntry(entry.id)}
                            disabled={submitting}
                            className="self-end sm:self-auto px-2.5 py-1.5 rounded-xl bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-xs font-bold transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title={`Hapus Tanggal #${idx + 1}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Hapus</span>
                          </button>
                        )}
                      </div>

                      {/* 2 Kotak Upload Bukti (Kotak 1 Wajib, Kotak 2 Pilihan) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* KOTAK 1 (WAJIB) */}
                        <div
                          className={`p-3 rounded-2xl border transition-all flex flex-col justify-between ${
                            entry.bukti1
                              ? 'border-emerald-300 bg-emerald-50/40 shadow-2xs'
                              : 'border-blue-300 border-dashed bg-white hover:bg-blue-50/40'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-blue-950 flex items-center gap-0.5">
                              <span>Kotak 1</span>
                              <span className="text-rose-500">*</span>
                            </span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                entry.bukti1 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                              }`}
                            >
                              {entry.bukti1 ? '✓ Ada' : 'Wajib'}
                            </span>
                          </div>

                          {isCompressing1 ? (
                            <div className="h-28 flex flex-col items-center justify-center text-center p-2">
                              <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin mb-1" />
                              <span className="text-[11px] font-bold text-blue-900">Mengompres...</span>
                            </div>
                          ) : entry.bukti1 ? (
                            <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-28 flex items-center justify-center">
                              <img
                                src={entry.bukti1}
                                alt={`Tanggal ${idx + 1} Bukti 1`}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openPreview(entry.bukti1)}
                                  className="p-2 rounded-lg bg-white/90 hover:bg-white text-slate-900 text-xs font-bold transition cursor-pointer"
                                  title="Lihat Gambar"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleClearEntryProof(entry.id, 1)}
                                  className="p-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition cursor-pointer"
                                  title="Hapus"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="h-28 flex flex-col items-center justify-center cursor-pointer p-2 text-center rounded-xl hover:bg-blue-50/60 transition">
                              <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center mb-1.5">
                                <Upload className="w-4 h-4" />
                              </div>
                              <span className="text-xs font-bold text-slate-800 leading-tight">
                                Unggah Bukti 1 (Wajib)
                              </span>
                              <span className="text-[10px] text-slate-400 mt-0.5">JPG / PNG / WEBP</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    handleFileUpload(file, entry.id, 1);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                        </div>

                        {/* KOTAK 2 (PILIHAN) */}
                        <div
                          className={`p-3 rounded-2xl border transition-all flex flex-col justify-between ${
                            entry.bukti2
                              ? 'border-emerald-300 bg-emerald-50/40 shadow-2xs'
                              : 'border-slate-200 border-dashed bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-bold text-slate-700">Kotak 2</span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-md ${
                                entry.bukti2 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {entry.bukti2 ? '✓ Ada' : 'Pilihan'}
                            </span>
                          </div>

                          {isCompressing2 ? (
                            <div className="h-28 flex flex-col items-center justify-center text-center p-2">
                              <div className="w-5 h-5 border-2 border-slate-600 border-t-transparent rounded-full animate-spin mb-1" />
                              <span className="text-[11px] font-bold text-slate-700">Mengompres...</span>
                            </div>
                          ) : entry.bukti2 ? (
                            <div className="relative group rounded-xl overflow-hidden border border-slate-200 bg-slate-100 h-28 flex items-center justify-center">
                              <img
                                src={entry.bukti2}
                                alt={`Tanggal ${idx + 1} Bukti 2`}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openPreview(entry.bukti2)}
                                  className="p-2 rounded-lg bg-white/90 hover:bg-white text-slate-900 text-xs font-bold transition cursor-pointer"
                                  title="Lihat Gambar"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleClearEntryProof(entry.id, 2)}
                                  className="p-2 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition cursor-pointer"
                                  title="Hapus"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          ) : (
                            <label className="h-28 flex flex-col items-center justify-center cursor-pointer p-2 text-center rounded-xl hover:bg-slate-100/70 transition">
                              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mb-1.5">
                                <Plus className="w-4 h-4" />
                              </div>
                              <span className="text-xs font-semibold text-slate-700 leading-tight">
                                Unggah Bukti 2 (Pilihan)
                              </span>
                              <span className="text-[10px] text-slate-400 mt-0.5">Opsional • JPG / PNG</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  if (file) {
                                    handleFileUpload(file, entry.id, 2);
                                  }
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {entries.length < MAX_EFLYER_ENTRIES && (
                <button
                  type="button"
                  onClick={handleAddEntry}
                  disabled={submitting}
                  className="w-full py-2.5 rounded-2xl border-2 border-dashed border-fuchsia-300 bg-fuchsia-50/40 hover:bg-fuchsia-50 text-fuchsia-800 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Tanggal Update Lainnya ({entries.length}/{MAX_EFLYER_ENTRIES})</span>
                </button>
              )}
            </div>

            {/* Submit Button */}
            <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-xs text-slate-500 font-medium">
                Total siap kirim: <strong className="text-slate-800">{entries.length}</strong> tanggal update
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm shadow-md hover:shadow-lg transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>
                      {submitProgress && submitProgress.total > 1
                        ? `Mengirim (${submitProgress.current}/${submitProgress.total})...`
                        : 'Menyimpan Laporan...'}
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>
                      {entries.length > 1
                        ? `Kirim ${entries.length} Laporan Eflayer`
                        : 'Kirim Laporan Eflayer'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 2: LAPORAN / PROGRES DARI JANUARI - DESEMBER */}
      {/* ============================================================== */}
      {activeTab === 'progress' && (
        <div className="space-y-6">
          {/* TAMPILAN ANIMASI SINKRONISASI / AMBIL DATA JIKA DATA MASIH 0 */}
          {(loading || refreshing) && reports.length === 0 ? (
            <div className="bg-white rounded-3xl border border-blue-200/80 p-8 sm:p-14 shadow-sm text-center flex flex-col items-center justify-center space-y-4 animate-in fade-in">
              <div className="relative">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-blue-50 to-indigo-100 border border-blue-200 flex items-center justify-center shadow-xs">
                  <RefreshCw className="w-8 h-8 text-blue-600 animate-spin" />
                </div>
                <span className="absolute -top-1 -right-1 flex h-4 w-4">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-4 w-4 bg-blue-600"></span>
                </span>
              </div>
              <div className="space-y-2 max-w-md">
                <h3 className="text-base sm:text-lg font-black text-slate-900">
                  Sedang Proses Mengambil Data...
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Sistem sedang menghubungkan dan menyinkronkan data dari <strong>Google Spreadsheet</strong>. Mohon tunggu beberapa saat, data akan otomatis muncul setelah proses selesai.
                </p>
              </div>
              <div className="flex items-center gap-2 px-3.5 py-1.5 bg-blue-50 border border-blue-200 rounded-full text-xs font-semibold text-blue-800">
                <div className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></div>
                <span>Sinkronisasi aktif ke cloud Google Spreadsheet...</span>
              </div>
            </div>
          ) : (
            <>
              {/* Notifikasi proses sinkronisasi background jika data sudah ada */}
              {(loading || refreshing) && reports.length > 0 && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-2xl flex items-center justify-center gap-2 text-xs font-bold text-blue-800 animate-pulse">
                  <RefreshCw className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                  <span>Sedang memperbarui &amp; menyinkronkan data dari Google Spreadsheet...</span>
                </div>
              )}

              {/* Controls Bar: Year Selection, Admin View Switcher, and Export PDF */}
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Pilih Tahun Laporan
                </label>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 bg-slate-50 focus:border-blue-600 outline-none cursor-pointer"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>
              </div>

              {canViewAllMatrix && (
                <div>
                  <label className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                    Tampilan Data
                  </label>
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    <button
                      onClick={() => setAdminViewMode('matrix')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        adminViewMode === 'matrix' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Matriks Semua Guru (12 Bulan)
                    </button>
                    <button
                      onClick={() => setAdminViewMode('log')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                        adminViewMode === 'log' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Log Riwayat Laporan
                    </button>
                    {isWakasek && (
                      <button
                        onClick={() => setAdminViewMode('personal')}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer ${
                          adminViewMode === 'personal' ? 'bg-white text-blue-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Progres Saya
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Export PDF & Salin Laporan WhatsApp */}
            {canViewAllMatrix && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5 bg-emerald-50/80 border border-emerald-200/80 rounded-xl p-1">
                  <select
                    value={waMonthFilter}
                    onChange={(e) =>
                      setWaMonthFilter(e.target.value === 'annual' ? 'annual' : parseInt(e.target.value, 10))
                    }
                    className="px-2 py-1.5 rounded-lg bg-white border border-emerald-200 text-[11px] font-bold text-emerald-900 outline-none cursor-pointer"
                    title="Pilih periode laporan WhatsApp"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx}>
                        {m}
                      </option>
                    ))}
                    <option value="annual">Rekap Tahunan</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleCopyWaEflyerReport}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                    title="Salin rekap laporan Update Eflayer untuk dikirim ke grup WhatsApp"
                  >
                    {copiedWaNotification ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedWaNotification ? 'Tersalin ke Clipboard!' : 'Salin Laporan WhatsApp'}</span>
                  </button>
                </div>

                <button
                  onClick={exportPDF}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-xs font-bold shadow-xs hover:shadow-md transition flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4 text-sky-200" />
                  <span>Unduh Laporan PDF (Semua Guru)</span>
                </button>
              </div>
            )}
          </div>

          {/* Reference Card: Skema Nilai Resmi */}
          <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200/80 rounded-2xl p-4 text-xs">
            <div className="flex items-center gap-2 font-bold text-amber-900 mb-1">
              <Award className="w-4 h-4 text-amber-600" />
              <span>Kriteria Penilaian Share Eflayer per Bulan (Resmi):</span>
            </div>
            <p className="text-amber-800/90 text-[11px] leading-relaxed">
              <strong>0 Share:</strong> 0 Poin • <strong>1 Share:</strong> 56 Poin • <strong>2 Share:</strong> 58 Poin • ... • <strong>10 Share:</strong> 74 Poin • ... • <strong>19 Share:</strong> 92 Poin • <strong>20+ Share:</strong> 100 Poin.
              (Setiap penambahan share menambah 2 poin hingga maksimal 100 poin).
              <br />
              <span className="font-semibold text-amber-950 mt-1 inline-block">
                • <strong>Poin Akhir (Rata Poin):</strong> Dihitung berdasarkan akumulasi poin selama 12 bulan penuh dibagi 12. Jika ada bulan yang kosong (0 poin), maka tetap menjadi pembagi 12 dan mempengaruhi poin akhir, <strong>kecuali</strong> bulan yang masuk daftar <strong>Pengecualian (Guru Baru / Sedang Cuti)</strong> — bulan pengecualian yang kosong tidak menjadi dasar pembagi rata-rata.
              </span>
            </p>
          </div>

          {/* ========================================================= */}
          {/* GURU VIEW: PERSONAL MONTHLY SUMMARY (12 BULAN) */}
          {/* ========================================================= */}
          {(!canViewAllMatrix || (isWakasek && adminViewMode === 'personal')) && (
            <div className="space-y-6">
              {/* Alert if there are unreleased future-dated, rejected duplicate (>= 2027), or accepted pre-2027 duplicate reports */}
              {(teacherAnnualStats.futureCount > 0 ||
                teacherAnnualStats.duplicateRejectedCount > 0 ||
                teacherAnnualStats.duplicateAcceptedCount > 0) && (
                <div className="p-4 bg-amber-50 border border-amber-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-xs text-amber-900 space-y-1">
                      <p className="font-bold">Informasi Status Laporan &amp; Deteksi Gambar Duplikat:</p>
                      <div className="text-amber-800 leading-relaxed space-y-0.5">
                        {teacherAnnualStats.futureCount > 0 && (
                          <p>
                            • <strong>{teacherAnnualStats.futureCount}</strong> laporan bertanggal belum dirilis (mendatang) tidak dihitung poin — silakan edit tanggalnya di bawah.
                          </p>
                        )}
                        {teacherAnnualStats.duplicateRejectedCount > 0 && (
                          <p className="text-rose-800 font-semibold">
                            • <strong>{teacherAnnualStats.duplicateRejectedCount}</strong> laporan mulai 1 Jan 2027 memakai gambar duplikat pada akun Anda sehingga poin ditolak (wajib edit/ganti gambar).
                          </p>
                        )}
                        {teacherAnnualStats.duplicateAcceptedCount > 0 && (
                          <p>
                            • <strong>{teacherAnnualStats.duplicateAcceptedCount}</strong> laporan terdeteksi memakai gambar duplikat sebelum 1 Jan 2027 — saat ini <strong>masih diterima dan tetap dihitung poin</strong> (penolakan otomatis poin duplikat akun sama berlaku mulai 1 Januari 2027).
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {teacherAnnualStats.exemptMonthCount > 0 && (
                <div className="p-4 bg-sky-50 border border-sky-200 rounded-2xl flex items-start gap-2.5 shadow-xs">
                  <CalendarOff className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-sky-950 space-y-0.5">
                    <p className="font-bold">Pengecualian Perhitungan Rata-rata Aktif ({selectedYear})</p>
                    <p className="text-sky-800 leading-relaxed">
                      Terdapat <strong>{teacherAnnualStats.exemptMonthCount} bulan kosong</strong> pada status pengecualian (Guru Baru / Sedang Cuti) yang tidak dimasukkan ke pembagi rata-rata. Rata-rata poin Anda dihitung dari <strong>{teacherAnnualStats.activeMonthCount} bulan aktif</strong>.
                    </p>
                  </div>
                </div>
              )}

              {/* Stat Ringkasan Guru */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Total Share Tahun {selectedYear}</span>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className="text-2xl font-black text-slate-900">{teacherAnnualStats.totalShare}</span>
                    <span className="text-xs font-bold text-slate-500">Share Iklan</span>
                  </div>
                </div>

                <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Rata-rata Poin</span>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className={`text-2xl font-black ${
                      teacherAnnualStats.avgPoin >= 80 ? 'text-emerald-600' : teacherAnnualStats.avgPoin >= 50 ? 'text-amber-600' : 'text-slate-700'
                    }`}>
                      {teacherAnnualStats.avgPoin}
                    </span>
                    <span className="text-xs font-bold text-slate-500">/ 100 Poin</span>
                  </div>
                  {teacherAnnualStats.exemptMonthCount > 0 && (
                    <span className="text-[10px] font-semibold text-sky-700 block mt-0.5">
                      Dihitung dari {teacherAnnualStats.activeMonthCount} bulan aktif
                    </span>
                  )}
                </div>

                <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase block">Bulan Teraktif</span>
                  <div className="mt-1">
                    <span className="text-sm font-black text-blue-900 block truncate">
                      {teacherAnnualStats.maxMonth ? teacherAnnualStats.maxMonth.monthName : '-'}
                    </span>
                    <span className="text-[11px] text-slate-500 font-semibold">
                      {teacherAnnualStats.maxMonth?.shareCount || 0} Share ({teacherAnnualStats.maxMonth?.poin || 0} Poin)
                    </span>
                  </div>
                </div>
              </div>

              {/* 12 Bulan Grid Cards */}
              <div className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-blue-600" />
                    <span>Rincian Progres & Nilai Bulanan (Januari - Desember {selectedYear})</span>
                  </h3>
                  <span className="text-xs font-semibold text-slate-500">
                    Target: 20 Share = 100 Poin
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                  {teacherMonthlySummary.map((m) => {
                    const isMax = m.shareCount >= 20;
                    const excludedInMonth = (m.pendingFutureCount || 0) + (m.duplicateRejectedCount || 0);
                    const dupAcceptedInMonth = m.duplicateAcceptedCount || 0;
                    const totalEntriesInMonth = m.shareCount + excludedInMonth;
                    const isExemptEmpty = m.countedInAvg === false;
                    return (
                      <div
                        key={m.monthIndex}
                        className={`p-4 rounded-2xl border transition flex flex-col justify-between ${
                          isExemptEmpty
                            ? 'bg-sky-50/70 border-sky-200'
                            : m.shareCount > 0 || excludedInMonth > 0
                            ? 'bg-slate-50/80 border-slate-200 hover:border-blue-300'
                            : 'bg-white border-slate-200/60 opacity-80'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className="text-xs font-black text-slate-800 uppercase tracking-wide">
                              {m.monthName}
                            </span>
                            {isExemptEmpty ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                                {m.exemptionCategory === 'cuti' ? 'Cuti' : 'Guru Baru'}
                              </span>
                            ) : (
                              <span
                                className={`text-[11px] font-black px-2 py-0.5 rounded-full ${
                                  m.poin >= 80
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : m.poin >= 50
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {m.poin} Poin
                              </span>
                            )}
                          </div>

                          <div className="flex items-baseline gap-1 my-1">
                            <strong className="text-lg font-black text-blue-950">{m.shareCount}</strong>
                            <span className="text-xs text-slate-500 font-medium">/ 20 Share</span>
                          </div>

                          {isExemptEmpty && (
                            <p className="text-[10px] font-bold text-sky-800 flex items-center gap-1 mt-0.5">
                              <CalendarOff className="w-3 h-3 shrink-0" />
                              <span>Dikecualikan • Tidak masuk rata-rata</span>
                            </p>
                          )}

                          {/* Status chips */}
                          {(m.pendingFutureCount || 0) > 0 && (
                            <p className="text-[10px] font-bold text-amber-700 flex items-center gap-1 mt-0.5">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{m.pendingFutureCount} belum dirilis</span>
                            </p>
                          )}
                          {(m.duplicateRejectedCount || 0) > 0 && (
                            <p className="text-[10px] font-bold text-rose-700 flex items-center gap-1 mt-0.5">
                              <ShieldAlert className="w-3 h-3 shrink-0" />
                              <span>{m.duplicateRejectedCount} duplikat ditolak (wajib edit)</span>
                            </p>
                          )}
                          {dupAcceptedInMonth > 0 && (
                            <p className="text-[10px] font-semibold text-amber-700 flex items-center gap-1 mt-0.5">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>{dupAcceptedInMonth} info duplikat (tetap dihitung)</span>
                            </p>
                          )}

                          {/* Progress Bar towards 20 share */}
                          <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden my-2">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isMax ? 'bg-emerald-500' : m.shareCount > 0 ? 'bg-blue-600' : 'bg-transparent'
                              }`}
                              style={{ width: `${Math.min((m.shareCount / 20) * 100, 100)}%` }}
                            />
                          </div>
                        </div>

                        {totalEntriesInMonth > 0 && targetUserForProgress && (
                          <button
                            onClick={() => {
                              setProofListModal({
                                title: `Bukti Share Bulan ${m.monthName} ${selectedYear}`,
                                teacher: targetUserForProgress,
                                year: selectedYear,
                                monthIndex: m.monthIndex,
                              });
                            }}
                            className="mt-2 w-full py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-blue-50 hover:text-blue-700 text-slate-700 text-[11px] font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3 text-blue-600" />
                            <span>Lihat &amp; Edit ({totalEntriesInMonth})</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Teacher Editable History Card */}
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-fuchsia-600" />
                      <span>Riwayat &amp; Aksi Pengeditan Laporan Anda ({selectedYear})</span>
                    </h3>
                    <p className="text-xs text-slate-500">
                      Anda dapat mengedit tanggal update, media publikasi, atau gambar bukti kapan saja.
                    </p>
                  </div>
                  <span className="text-xs font-bold text-slate-500">
                    Total {teacherAnnotatedReports.length} Laporan
                  </span>
                </div>

                {teacherAnnotatedReports.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Belum ada laporan yang diunggah untuk tahun {selectedYear}.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-3 text-center">No</th>
                          <th className="py-3 px-3">Tanggal Update</th>
                          <th className="py-3 px-3">Media</th>
                          <th className="py-3 px-3">Status Hitung</th>
                          <th className="py-3 px-3 text-center">Bukti</th>
                          <th className="py-3 px-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {teacherAnnotatedReports.map((item, idx) => {
                          const stableKey = eflyerService.getReportStableKey(item);
                          const isConfirmingDel = confirmDeleteKey === stableKey;
                          const isDeleting = deletingKey === stableKey;
                          return (
                            <tr key={item.id || idx} className="hover:bg-slate-50/80 transition">
                              <td className="py-2.5 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                              <td className="py-2.5 px-3 font-mono text-slate-800 whitespace-nowrap">
                                {eflyerService.parseDate(item.tanggal_update || item.timestamp).formatted}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-[10px] border border-blue-200 whitespace-nowrap">
                                  {item.platform}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {item.isFutureDate ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    <Clock className="w-3 h-3" />
                                    Belum Dirilis • Tidak Dihitung
                                  </span>
                                ) : item.isDuplicateImage && item.isDuplicateRejected ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-bold">
                                    <ShieldAlert className="w-3 h-3" />
                                    Duplikat (&ge; 2027) • Wajib Edit Gambar
                                  </span>
                                ) : item.isDuplicateImage ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    Info: Gambar Duplikat • Tetap Dihitung Poin (Mulai 1 Jan 2027 tidak akan dihitung poin)
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    <CheckCircle2 className="w-3 h-3" />
                                    Terhitung
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {item.bukti_1 && (
                                    <button
                                      type="button"
                                      onClick={() => openPreview(item.bukti_1)}
                                      className="px-2 py-1 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>1</span>
                                    </button>
                                  )}
                                  {item.bukti_2 && (
                                    <button
                                      type="button"
                                      onClick={() => openPreview(item.bukti_2!)}
                                      className="px-2 py-1 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Eye className="w-3 h-3" />
                                      <span>2</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                {isConfirmingDel ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => handleDeleteReport(item)}
                                      className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                                    >
                                      {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[10px] font-bold cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditModal(item)}
                                      className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(stableKey)}
                                      className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                      title="Hapus laporan"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* ADMIN VIEW MODE: MATRIX TABEL SEMUA GURU (Requirement c) */}
          {/* ========================================================= */}
          {canViewAllMatrix && adminViewMode === 'matrix' && (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Matriks Laporan Eflayer Seluruh Guru ({selectedYear})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Format sel: <strong>Jumlah Share (Poin Nilai)</strong>. Klik sel bulan untuk membuka berkas bukti, melihat status, dan mengedit laporan.
                  </p>
                </div>

                {/* Search */}
                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari guru atau mapel..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-blue-600 outline-none"
                  />
                </div>
              </div>

              {/* Responsive Matrix Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-900 text-white font-bold uppercase text-[10px] tracking-wider sticky top-0">
                    <tr>
                      <th className="py-3 px-3 text-center">No</th>
                      <th className="py-3 px-3">Nama Pendidik</th>
                      <th className="py-3 px-2">Mapel</th>
                      {MONTH_NAMES.map((m) => (
                        <th key={m} className="py-3 px-2 text-center whitespace-nowrap">
                          {m.substring(0, 3)}
                        </th>
                      ))}
                      <th className="py-3 px-3 text-center bg-blue-950">Total</th>
                      <th className="py-3 px-3 text-center bg-indigo-950">Rata Poin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeachersMatrix.length === 0 ? (
                      <tr>
                        <td colSpan={17} className="py-8 text-center text-slate-400">
                          Tidak ada data guru yang cocok dengan pencarian.
                        </td>
                      </tr>
                    ) : (
                      filteredTeachersMatrix.map((item) => {
                        const hasAnyReportsYear = item.totalShare + item.totalExcluded > 0;
                        return (
                        <tr key={item.teacher.id || item.teacher.nip} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                            {item.no}
                          </td>
                          <td
                            onClick={() => {
                              if (hasAnyReportsYear) {
                                setProofListModal({
                                  title: `Seluruh Bukti Share Tahun ${selectedYear} - ${item.teacher.nama}`,
                                  teacher: item.teacher,
                                  year: selectedYear,
                                });
                              }
                            }}
                            className={`py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap ${
                              hasAnyReportsYear ? 'cursor-pointer hover:text-blue-700 hover:underline' : ''
                            }`}
                            title={hasAnyReportsYear ? `Klik untuk melihat & mengedit bukti tahun ${selectedYear}` : undefined}
                          >
                            {item.teacher.nama}
                          </td>
                          <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">
                            {item.teacher.mapel || 'Guru'}
                          </td>
                          {item.summaries.map((m) => {
                            const hasShare = m.shareCount > 0;
                            const excludedCount = (m.pendingFutureCount || 0) + (m.duplicateRejectedCount || 0);
                            const dupAccepted = m.duplicateAcceptedCount || 0;
                            const isExemptEmpty = m.countedInAvg === false;
                            const isClickable = hasShare || excludedCount > 0;
                            return (
                              <td
                                key={m.monthIndex}
                                onClick={() => {
                                  if (isClickable) {
                                    setProofListModal({
                                      title: `Bukti Share Bulan ${m.monthName} ${selectedYear} - ${item.teacher.nama}`,
                                      teacher: item.teacher,
                                      year: selectedYear,
                                      monthIndex: m.monthIndex,
                                    });
                                  }
                                }}
                                className={`py-2.5 px-2 text-center font-mono whitespace-nowrap transition-all ${
                                  hasShare
                                    ? m.poin >= 80
                                      ? 'text-emerald-700 font-extrabold bg-emerald-50/60 hover:bg-emerald-100 hover:text-emerald-900 cursor-pointer shadow-xs active:scale-95'
                                      : 'text-blue-800 font-bold bg-blue-50/40 hover:bg-blue-100 hover:text-blue-900 cursor-pointer shadow-xs active:scale-95'
                                    : excludedCount > 0
                                    ? 'text-amber-700 font-bold bg-amber-50/70 hover:bg-amber-100 cursor-pointer'
                                    : isExemptEmpty
                                    ? 'bg-sky-50/70 text-sky-700 font-sans font-bold'
                                    : 'text-slate-300'
                                }`}
                                title={
                                  isClickable
                                    ? `Klik untuk membuka & mengedit bukti bulan ${m.monthName} (${item.teacher.nama})${excludedCount > 0 ? ` • ${excludedCount} laporan tidak dihitung` : ''}${dupAccepted > 0 ? ` • Info: ${dupAccepted} gambar duplikat (tetap dihitung)` : ''}`
                                    : isExemptEmpty
                                    ? `Dikecualikan (${m.exemptionCategory === 'cuti' ? 'Sedang Cuti' : 'Guru Baru'})${m.exemptionNotes ? `: ${m.exemptionNotes}` : ''} • Tidak masuk hitungan rata-rata`
                                    : `Belum ada upload bulan ${m.monthName}`
                                }
                              >
                                {hasShare ? (
                                  <span className="inline-flex items-center gap-1">
                                    <span className="underline decoration-dotted underline-offset-2">
                                      {m.shareCount} ({m.poin})
                                    </span>
                                    {excludedCount > 0 ? (
                                      <span className="w-1.5 h-1.5 rounded-full bg-rose-500" title={`${excludedCount} belum dirilis/duplikat ditolak`} />
                                    ) : dupAccepted > 0 ? (
                                      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" title={`Info: ${dupAccepted} gambar duplikat (< 2027, tetap dihitung)`} />
                                    ) : null}
                                  </span>
                                ) : excludedCount > 0 ? (
                                  <span className="text-[10px] underline decoration-dotted">0 ({excludedCount}!)</span>
                                ) : isExemptEmpty ? (
                                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-200 text-[9px] font-bold">
                                    {m.exemptionCategory === 'cuti' ? 'Cuti' : 'Baru'}
                                  </span>
                                ) : (
                                  '-'
                                )}
                              </td>
                            );
                          })}
                          <td
                            onClick={() => {
                              if (hasAnyReportsYear) {
                                setProofListModal({
                                  title: `Seluruh Bukti Share Tahun ${selectedYear} - ${item.teacher.nama} (${item.totalShare} Terhitung)`,
                                  teacher: item.teacher,
                                  year: selectedYear,
                                });
                              }
                            }}
                            className={`py-2.5 px-3 text-center font-black text-blue-900 bg-blue-50/30 ${
                              hasAnyReportsYear ? 'cursor-pointer hover:bg-blue-100/70 hover:underline' : ''
                            }`}
                            title={hasAnyReportsYear ? 'Klik untuk melihat & mengedit semua bukti tahun ini' : undefined}
                          >
                            {item.totalShare}
                          </td>
                          <td className="py-2.5 px-3 text-center font-black text-indigo-900 bg-indigo-50/30 whitespace-nowrap">
                            <div className="inline-flex flex-col items-center">
                              <span
                                className={`px-2 py-0.5 rounded-full ${
                                  item.avgPoin >= 80
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : item.avgPoin >= 50
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'text-slate-400'
                                }`}
                              >
                                {item.avgPoin > 0 ? item.avgPoin : '-'}
                              </span>
                              {item.exemptMonthCount > 0 && (
                                <span
                                  className="text-[9px] font-bold text-sky-700 mt-0.5"
                                  title={`Dihitung dari ${item.activeMonthCount} bulan aktif (${item.exemptMonthCount} bulan kosong dikecualikan)`}
                                >
                                  /{item.activeMonthCount} bln
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* ADMIN VIEW MODE: LOG RIWAYAT LAPORAN */}
          {/* ========================================================= */}
          {canViewAllMatrix && adminViewMode === 'log' && (
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Log Riwayat Seluruh Laporan Eflayer ({selectedYear})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Menampilkan total <strong>{filteredReportsLog.length}</strong> kiriman laporan
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-slate-50 outline-none"
                  >
                    <option value="all">Semua Bulan</option>
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        Bulan {m}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="Cari pelapor..."
                      className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-blue-600 outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-700 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3 text-center">No</th>
                      <th className="py-3 px-3">Tanggal Update</th>
                      <th className="py-3 px-3">Nama Pendidik</th>
                      <th className="py-3 px-3">Media</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-center">Bukti 1</th>
                      <th className="py-3 px-3 text-center">Bukti 2</th>
                      <th className="py-3 px-3 text-center">Sumber</th>
                      <th className="py-3 px-3 text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReportsLog.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Belum ada riwayat laporan yang tersimpan pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      filteredReportsLog.slice(0, 150).map((r, idx) => {
                        const stableKey = eflyerService.getReportStableKey(r);
                        const isConfirmingDel = confirmDeleteKey === stableKey;
                        const isDeleting = deletingKey === stableKey;
                        return (
                      <tr key={r.id || idx} className="hover:bg-slate-50/80 transition">
                        <td className="py-2.5 px-3 text-center font-mono text-slate-400">{idx + 1}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {r.tanggal_update || r.timestamp}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">{r.nama}</td>
                        <td className="py-2.5 px-3 text-slate-600">
                          <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 font-semibold text-[10px] border border-blue-200 whitespace-nowrap">
                            {r.platform}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {r.isFutureDate ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              <Clock className="w-3 h-3" />
                              Belum Dirilis
                            </span>
                          ) : r.isDuplicateImage && r.isDuplicateRejected ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                              <ShieldAlert className="w-3 h-3" />
                              Duplikat (Ditolak)
                            </span>
                          ) : r.isDuplicateImage ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              Info: Gambar Duplikat • Dihitung (Mulai 1 Jan 2027 tidak dihitung poin)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              Terhitung
                            </span>
                          )}
                        </td>

                        {/* Bukti 1 */}
                        <td className="py-2.5 px-3 text-center">
                          {r.bukti_1 ? (
                            <button
                              onClick={() => openPreview(r.bukti_1)}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Lihat</span>
                            </button>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>

                        {/* Bukti 2 */}
                        <td className="py-2.5 px-3 text-center">
                          {r.bukti_2 ? (
                            <button
                              onClick={() => openPreview(r.bukti_2!)}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Lihat</span>
                            </button>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 text-center text-[10px]">
                          <span
                            className={`px-1.5 py-0.5 rounded font-mono font-bold ${
                              r.source === 'local' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {r.source === 'local' ? 'Portal Baru' : 'Sheet'}
                          </span>
                        </td>

                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {!canModifyReport(r) ? (
                            <span className="text-slate-300">-</span>
                          ) : isConfirmingDel ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteReport(r)}
                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? '...' : 'Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-700 text-[10px] font-bold cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(r)}
                                className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                                title="Edit laporan"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(stableKey)}
                                className="px-1.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-bold transition cursor-pointer"
                                title="Hapus laporan"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            </>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* TAB 3: MENU PENGECUALIAN (GURU BARU & GURU SEDANG CUTI) */}
      {/* ============================================================== */}
      {canViewAllMatrix && activeTab === 'exemptions' && (
        <div className="space-y-6">
          <div className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex items-start gap-3">
            <CalendarOff className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" />
            <div className="text-xs text-sky-950 space-y-1">
              <p className="font-bold">Aturan Pengecualian Perhitungan Rata-Rata Eflayer</p>
              <p className="text-sky-800 leading-relaxed">
                Gunakan menu ini untuk menandai bulan yang dikecualikan bagi <strong>Guru Baru</strong> atau <strong>Guru yang Sedang Cuti</strong>. Bulan yang dipilih sebagai pengecualian apabila kosong (0 share) <strong>tidak akan dihitung sebagai pembagi rata-rata</strong>. Contoh: guru baru masuk bulan Juli, cukup pilih bulan Januari – Juni sebagai pengecualian sehingga rata-rata dihitung hanya dari Juli – Desember (6 bulan).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Form Tambah / Edit Pengecualian */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-sky-600" />
                    <span>{editingExemptionId ? 'Edit Pengecualian Guru' : 'Tambah Pengecualian Guru'}</span>
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Pilih guru, kategori, dan bulan yang dikecualikan.
                  </p>
                </div>
                {editingExemptionId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingExemptionId(null);
                      setExTeacherNip('');
                      setExMonths([]);
                      setExNotes('');
                      setExError('');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    Batal Edit
                  </button>
                )}
              </div>

              {exError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{exError}</span>
                </div>
              )}

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setExError('');
                  const selectedTeacher = teachers.find((t) => t.nip === exTeacherNip);
                  if (!selectedTeacher) {
                    setExError('Silakan pilih nama guru terlebih dahulu.');
                    return;
                  }
                  if (exMonths.length === 0) {
                    setExError('Pilih minimal 1 bulan pengecualian.');
                    return;
                  }
                  setExSaving(true);
                  try {
                    const { serialized } = eflyerService.saveExemptionRule({
                      id: editingExemptionId || undefined,
                      teacher: selectedTeacher,
                      year: exYear,
                      months: exMonths,
                      category: exCategory,
                      notes: exNotes,
                      updatedBy: currentUser?.nama || 'Admin',
                    });
                    setExemptionRevision((v) => v + 1);
                    setSelectedYear(exYear);

                    // Sinkronkan ke Google Spreadsheet (sheet settings) agar terbaca di semua akun & perangkat
                    const cloudRes = await spreadsheetService
                      .saveSettings({ eflayer_exemptions_json: serialized })
                      .catch((err) => ({ success: false, message: String(err?.message || err) }));

                    const monthLabels = exMonths
                      .slice()
                      .sort((a, b) => a - b)
                      .map((m) => MONTH_NAMES[m].substring(0, 3))
                      .join(', ');
                    showTempActionToast(
                      cloudRes?.success
                        ? `Pengecualian ${selectedTeacher.nama} (${exYear}: ${monthLabels}) tersimpan & tersinkron ke Google Spreadsheet.`
                        : `Pengecualian ${selectedTeacher.nama} (${exYear}: ${monthLabels}) tersimpan lokal (sinkron Spreadsheet tertunda).`
                    );

                    setEditingExemptionId(null);
                    setExTeacherNip('');
                    setExMonths([]);
                    setExNotes('');
                  } finally {
                    setExSaving(false);
                  }
                }}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Nama Guru <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={exTeacherNip}
                        onChange={(e) => {
                          setExTeacherNip(e.target.value);
                          setExError('');
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 focus:border-blue-600 outline-none appearance-none"
                      >
                        <option value="">-- Pilih Guru --</option>
                        {matrixTeachers.map((t) => (
                          <option key={t.id || t.nip} value={t.nip}>
                            {t.nama} ({t.mapel || 'Guru'})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Tahun <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={exYear}
                      onChange={(e) => setExYear(parseInt(e.target.value, 10))}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 focus:border-blue-600 outline-none cursor-pointer"
                    >
                      {Array.from(new Set([...availableYears, new Date().getFullYear(), new Date().getFullYear() + 1]))
                        .sort((a, b) => b - a)
                        .map((yr) => (
                          <option key={yr} value={yr}>
                            {yr}
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                {/* Kategori */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Kategori Pengecualian <span className="text-rose-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExCategory('guru_baru')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        exCategory === 'guru_baru'
                          ? 'bg-sky-50 border-sky-500 text-sky-950 ring-2 ring-sky-200'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-xs font-black block">Guru Baru</span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        Mulai masuk di tengah tahun
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setExCategory('cuti')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        exCategory === 'cuti'
                          ? 'bg-indigo-50 border-indigo-500 text-indigo-950 ring-2 ring-indigo-200'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="text-xs font-black block">Sedang Cuti</span>
                      <span className="text-[10px] text-slate-500 block mt-0.5">
                        Cuti melahirkan / sakit / khusus
                      </span>
                    </button>
                  </div>
                </div>

                {/* Preset cepat khusus Guru Baru */}
                {exCategory === 'guru_baru' && (
                  <div className="p-3 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-2">
                    <label className="block text-[11px] font-bold text-sky-900">
                      Pintasan Cepat: Mulai Bertugas di Bulan Apa?
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        const startMonth = parseInt(e.target.value, 10);
                        if (isNaN(startMonth)) return;
                        const beforeMonths: number[] = [];
                        for (let i = 0; i < startMonth; i++) {
                          beforeMonths.push(i);
                        }
                        setExMonths(beforeMonths);
                        if (!exNotes.trim()) {
                          setExNotes(`Guru baru masuk mulai ${MONTH_NAMES[startMonth]} ${exYear}`);
                        }
                        setExError('');
                      }}
                      className="w-full px-3 py-1.5 rounded-lg border border-sky-300 bg-white text-xs font-semibold text-slate-800 outline-none cursor-pointer"
                    >
                      <option value="">-- Pilih bulan mulai masuk (otomatis pilih bulan sebelumnya) --</option>
                      {MONTH_NAMES.slice(1).map((mName, idx) => (
                        <option key={mName} value={idx + 1}>
                          Masuk {mName} (Kecualikan Jan – {MONTH_NAMES[idx]})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Pilih Bulan (Jan - Des) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700">
                      Pilih Bulan Dikecualikan ({exMonths.length}/12) <span className="text-rose-500">*</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setExMonths([0, 1, 2, 3, 4, 5])}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                      >
                        Jan–Jun
                      </button>
                      <button
                        type="button"
                        onClick={() => setExMonths([6, 7, 8, 9, 10, 11])}
                        className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                      >
                        Jul–Des
                      </button>
                      <button
                        type="button"
                        onClick={() => setExMonths([])}
                        className="px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {MONTH_NAMES.map((mName, mIdx) => {
                      const active = exMonths.includes(mIdx);
                      return (
                        <button
                          type="button"
                          key={mName}
                          onClick={() => {
                            setExError('');
                            setExMonths((prev) =>
                              prev.includes(mIdx)
                                ? prev.filter((x) => x !== mIdx)
                                : [...prev, mIdx].sort((a, b) => a - b)
                            );
                          }}
                          className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                            active
                              ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 shrink-0" />}
                          <span>{mName.substring(0, 3)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Catatan */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Keterangan / Catatan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={exNotes}
                    onChange={(e) => setExNotes(e.target.value)}
                    placeholder="Contoh: Guru baru masuk Juli 2026 / Cuti melahirkan..."
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs focus:border-blue-600 outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={exSaving}
                  className="w-full py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{exSaving ? 'Menyimpan...' : editingExemptionId ? 'Simpan Perubahan Pengecualian' : 'Simpan Pengecualian'}</span>
                </button>
              </form>
            </div>

            {/* Daftar Guru dengan Pengecualian */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Daftar Pengecualian Guru (Tahun {exYear})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Total <strong>{exemptionFormYearList.length}</strong> aturan pengecualian aktif pada tahun {exYear}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedYear(exYear);
                    setActiveTab('progress');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold border border-blue-200 transition cursor-pointer shrink-0"
                >
                  Lihat Hasil di Matriks
                </button>
              </div>

              {exemptionFormYearList.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <CalendarOff className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-xs font-bold text-slate-600">
                    Belum ada guru yang masuk daftar pengecualian untuk tahun {exYear}.
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Tambahkan guru baru atau guru sedang cuti melalui formulir di samping agar bulan kosong mereka tidak mengurangi rata-rata poin.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {exemptionFormYearList.map((rule: EflyerExemptionRule) => {
                    const sortedMonths = [...rule.months].sort((a, b) => a - b);
                    const activeMonthsEstimate = 12 - sortedMonths.length;
                    const isConfirmingDel = confirmDeleteExId === rule.id;
                    return (
                      <div key={rule.id} className="p-4 sm:p-5 hover:bg-slate-50/70 transition space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-black text-slate-900">{rule.teacherName}</h4>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  rule.category === 'cuti'
                                    ? 'bg-indigo-100 text-indigo-800'
                                    : 'bg-sky-100 text-sky-800'
                                }`}
                              >
                                {rule.category === 'cuti' ? 'Sedang Cuti' : 'Guru Baru'}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Dasar pembagi rata-rata: <strong>{activeMonthsEstimate} bulan aktif</strong> ({sortedMonths.length} bulan dikecualikan jika kosong)
                              {rule.notes ? ` • ${rule.notes}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isConfirmingDel ? (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const { serialized } = eflyerService.deleteExemptionRule(rule.id);
                                    setExemptionRevision((v) => v + 1);
                                    setConfirmDeleteExId(null);
                                    const cloudRes = await spreadsheetService
                                      .saveSettings({ eflayer_exemptions_json: serialized })
                                      .catch(() => ({ success: false }));
                                    showTempActionToast(
                                      cloudRes?.success
                                        ? `Pengecualian untuk ${rule.teacherName} dihapus & disinkronkan ke Google Spreadsheet.`
                                        : `Pengecualian untuk ${rule.teacherName} dihapus secara lokal.`
                                    );
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Ya, Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteExId(null)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                                >
                                  Batal
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const matchedTeacher = teachers.find((t) =>
                                      eflyerService.isExemptionForUser(rule, t)
                                    );
                                    setEditingExemptionId(rule.id);
                                    setExTeacherNip(matchedTeacher?.nip || rule.teacherNip);
                                    setExYear(rule.year);
                                    setExCategory(rule.category);
                                    setExMonths([...rule.months]);
                                    setExNotes(rule.notes || '');
                                    setExError('');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteExId(rule.id)}
                                  className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                  title="Hapus pengecualian"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {sortedMonths.map((mIdx) => (
                            <span
                              key={mIdx}
                              className="px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700"
                            >
                              {MONTH_NAMES[mIdx]}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: IMAGE FULLSCREEN PREVIEW */}
      {/* ============================================================== */}
      {previewImage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-3xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl p-4 flex flex-col items-center">
            <button
              onClick={() => setPreviewImage(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
            <h4 className="text-sm font-bold text-slate-800 mb-3 self-start">Bukti Tangkapan Layar (Screenshoot)</h4>
            <div className="w-full max-h-[75vh] min-h-[300px] overflow-auto rounded-2xl flex flex-col items-center justify-center bg-slate-950 p-2">
              {!previewLoadError ? (
                <img
                  src={getDriveDirectImageUrl(previewImage)}
                  alt="Preview Bukti"
                  onError={() => setPreviewLoadError(true)}
                  className="max-h-[70vh] w-auto object-contain rounded-lg shadow-lg"
                />
              ) : extractDriveFileId(previewImage) ? (
                <div className="w-full h-full flex flex-col items-center gap-3 py-2">
                  <iframe
                    src={getDrivePreviewEmbedUrl(previewImage)}
                    className="w-full h-[65vh] rounded-xl border border-slate-700 bg-white"
                    title="Google Drive Preview"
                    allow="autoplay"
                  />
                  <span className="text-[11px] text-slate-400">
                    Menampilkan pratinjau dokumen Google Drive
                  </span>
                </div>
              ) : (
                <div className="text-center py-12 text-slate-400 text-xs">
                  Gambar tidak dapat ditampilkan secara langsung. Silakan buka melalui link Google Drive di bawah.
                </div>
              )}
            </div>
            {previewImage.startsWith('http') && (
              <a
                href={previewImage}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs"
              >
                <span>Buka Berkas Asli di Google Drive</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: MONTHLY PROOF LIST FOR A TEACHER (WITH EDIT/DELETE) */}
      {/* ============================================================== */}
      {proofListModal && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-4xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl p-6 flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="text-base font-black text-slate-900">{proofListModal.title}</h3>
                <p className="text-xs text-slate-500">
                  Daftar tangkapan layar bukti share — klik <strong>Edit</strong> untuk mengubah tanggal, media, atau gambar bukti
                </p>
              </div>
              <button
                onClick={() => setProofListModal(null)}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 pr-1">
              {proofModalAnnotatedReports.length === 0 ? (
                <p className="text-center py-8 text-xs text-slate-400">Tidak ada berkas bukti tersimpan.</p>
              ) : (
                proofModalAnnotatedReports.map((item, idx) => {
                  const stableKey = eflyerService.getReportStableKey(item);
                  const allowed = canModifyReport(item);
                  const isConfirmingDel = confirmDeleteKey === stableKey;
                  const isDeleting = deletingKey === stableKey;
                  return (
                  <div
                    key={item.id || idx}
                    className={`p-4 rounded-2xl border space-y-2.5 ${
                      item.isFutureDate
                        ? 'bg-amber-50/50 border-amber-200'
                        : item.isDuplicateImage && item.isDuplicateRejected
                        ? 'bg-rose-50/50 border-rose-200'
                        : item.isDuplicateImage
                        ? 'bg-amber-50/35 border-amber-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-800">
                          {idx + 1}. Tanggal: {eflyerService.parseDate(item.tanggal_update || item.timestamp).formatted}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                          {item.platform}
                        </span>
                        {item.isFutureDate ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            <Clock className="w-3 h-3" />
                            Belum Dirilis • Tidak Dihitung
                          </span>
                        ) : item.isDuplicateImage && item.isDuplicateRejected ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                            <ShieldAlert className="w-3 h-3" />
                            Duplikat (&ge; 2027) • Poin Tertolak • Wajib Edit Gambar
                          </span>
                        ) : item.isDuplicateImage ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            Info: Gambar Duplikat • Tetap Dihitung Poin (Mulai 1 Jan 2027 gambar duplikat tidak akan dihitung poin)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3 h-3" />
                            Terhitung
                          </span>
                        )}
                      </div>

                      {allowed && (
                        <div className="flex items-center gap-1.5">
                          {isConfirmingDel ? (
                            <>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleDeleteReport(item)}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {isDeleting ? 'Menghapus...' : 'Ya, Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(null)}
                                className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                              >
                                Batal
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteKey(stableKey)}
                                className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-rose-200 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs"
                                title="Hapus laporan"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Hapus</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[item.bukti_1, item.bukti_2, item.bukti_3, item.bukti_4].filter(Boolean).map((proof, pIdx) => (
                        <div
                          key={pIdx}
                          onClick={() => openPreview(proof!)}
                          className="aspect-video bg-slate-200 rounded-xl overflow-hidden border border-slate-300 cursor-pointer relative group flex items-center justify-center"
                        >
                          <img
                            src={getDriveThumbnailUrl(proof, 400)}
                            onError={(e) => {
                              const direct = getDriveDirectImageUrl(proof);
                              if ((e.currentTarget as HTMLImageElement).src !== direct) {
                                (e.currentTarget as HTMLImageElement).src = direct;
                              }
                            }}
                            alt={`Bukti ${pIdx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-slate-900/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white text-xs font-bold gap-1">
                            <Eye className="w-3.5 h-3.5" />
                            <span>Perbesar</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: EDIT REPORT */}
      {/* ============================================================== */}
      {editingReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in">
          <div className="relative max-w-xl w-full bg-white rounded-3xl overflow-hidden shadow-2xl p-6 flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                  <Pencil className="w-4 h-4 text-blue-600" />
                  <span>Edit Laporan Eflayer</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Pelapor: <strong>{editingReport.nama}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingReport(null)}
                disabled={editSaving}
                className="p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditReport} className="overflow-y-auto space-y-4 pr-1">
              {editingReport.isDuplicateImage && editingReport.isDuplicateRejected && (
                <div className="p-3 bg-rose-50 border border-rose-300 text-rose-800 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>
                    Laporan ini menggunakan gambar yang sama dengan unggahan lain pada akun Anda (mulai 1 Jan 2027 poin ditolak). Silakan klik <strong>Ganti Gambar</strong> pada Kotak 1 untuk memperbarui bukti agar poin dihitung.
                  </span>
                </div>
              )}
              {editingReport.isDuplicateImage && !editingReport.isDuplicateRejected && (
                <div className="p-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl text-xs font-semibold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    Info: Gambar pada laporan ini terdeteksi sama dengan unggahan lain pada akun Anda, namun karena bertanggal sebelum 1 Jan 2027 saat ini <strong>masih diterima dan dihitung poin</strong>. Mulai tanggal <strong>1 Januari 2027</strong>, gambar duplikat pada akun yang sama tidak akan dihitung poin.
                  </span>
                </div>
              )}
              {editError && (
                <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tanggal Update <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  value={editTanggal}
                  max={maxUpdateDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val && /^\d{4}-\d{2}-\d{2}$/.test(val) && val > maxUpdateDate) {
                      setEditError('Tanggal tidak boleh melebihi tanggal berjalan hari ini.');
                      setEditTanggal(maxUpdateDate);
                    } else {
                      setEditError('');
                      setEditTanggal(val);
                    }
                  }}
                  required
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 focus:border-blue-600 outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Jika laporan sebelumnya berstatus <em>Belum Dirilis</em>, ubah ke tanggal valid (hingga hari ini) agar langsung terhitung poinnya.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Media Publikasi <span className="text-rose-500">*</span>
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORM_OPTIONS.map((plat) => {
                    const active = editPlatforms.includes(plat.id);
                    return (
                      <button
                        type="button"
                        key={plat.id}
                        onClick={() => toggleEditPlatform(plat.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-blue-700 text-white border-blue-700'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {plat.label}
                      </button>
                    );
                  })}
                </div>
                {editPlatforms.includes('Lainnya') && (
                  <input
                    type="text"
                    value={editCustomPlatform}
                    onChange={(e) => setEditCustomPlatform(e.target.value)}
                    placeholder="Nama media lainnya..."
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none focus:border-blue-600"
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Edit Kotak 1 (Wajib) */}
                <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">
                      Bukti Kotak 1 <span className="text-rose-500">*</span>
                    </span>
                    <label className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer">
                      Ganti Gambar
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleEditFileUpload(f, 1);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  {editCompressing === 1 ? (
                    <div className="h-28 flex items-center justify-center text-xs text-blue-700 font-bold">
                      Memproses gambar...
                    </div>
                  ) : editBukti1 ? (
                    <div
                      onClick={() => openPreview(editBukti1)}
                      className="h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-200 cursor-pointer"
                    >
                      <img
                        src={getDriveThumbnailUrl(editBukti1, 400)}
                        onError={(e) => {
                          const direct = getDriveDirectImageUrl(editBukti1);
                          if ((e.currentTarget as HTMLImageElement).src !== direct) {
                            (e.currentTarget as HTMLImageElement).src = direct;
                          }
                        }}
                        alt="Edit Bukti 1"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="h-28 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400">
                      Belum ada gambar
                    </div>
                  )}
                </div>

                {/* Edit Kotak 2 (Pilihan) */}
                <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800">Bukti Kotak 2 (Pilihan)</span>
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer">
                        {editBukti2 ? 'Ganti' : 'Unggah'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleEditFileUpload(f, 2);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {editBukti2 && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditBukti2('');
                            setEditBukti2Fp(undefined);
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                  {editCompressing === 2 ? (
                    <div className="h-28 flex items-center justify-center text-xs text-blue-700 font-bold">
                      Memproses gambar...
                    </div>
                  ) : editBukti2 ? (
                    <div
                      onClick={() => openPreview(editBukti2)}
                      className="h-28 rounded-xl overflow-hidden border border-slate-200 bg-slate-200 cursor-pointer"
                    >
                      <img
                        src={getDriveThumbnailUrl(editBukti2, 400)}
                        onError={(e) => {
                          const direct = getDriveDirectImageUrl(editBukti2);
                          if ((e.currentTarget as HTMLImageElement).src !== direct) {
                            (e.currentTarget as HTMLImageElement).src = direct;
                          }
                        }}
                        alt="Edit Bukti 2"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="h-28 rounded-xl border border-dashed border-slate-300 flex items-center justify-center text-[11px] text-slate-400">
                      Opsional
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingReport(null)}
                  disabled={editSaving}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving || editCompressing !== null}
                  className="px-5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {editSaving ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
