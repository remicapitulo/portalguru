import React, { useState, useMemo, useRef } from 'react';
import {
  Sparkles,
  Play,
  Layers,
  Copy,
  Check,
  Download,
  CloudUpload,
  Search,
  Loader2,
  BookOpen,
  Briefcase,
  HeartHandshake,
  MoonStar,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  AlertCircle,
  MessageSquarePlus,
  Square,
  ShieldCheck,
  Clock,
  Building2,
  Award,
  Scale,
  BarChart3,
  CalendarDays,
  CalendarX,
  Info,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { User, SchoolConfig, SemesterType } from '../../types';
import {
  penilaianService,
  AiPkgAnalysisRecord,
  RaporDiktendikItem,
  PENILAIAN_SPREADSHEET_ID,
  isMatchingTeacherIdentity,
} from '../../db/penilaianService';
import { dbService } from '../../db/storage';
import { isBKSubjectOrTeacher } from '../../utils/roles';

const cleanListItem = (raw: string): string =>
  String(raw || '')
    .replace(/^\s*(?:[•●▪◦\-*–—]+|\d+[.)])\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

interface AnalisisAIPkgTabProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  academicYear: string;
  semester: SemesterType;
  isAdmin: boolean;
  refreshTrigger: number;
  activeGasUrl: string;
}

const NOTES_STORAGE_KEY = 'portal_guru_ai_pkg_notes_v1';

const EXPERT_META: Record<
  string,
  {
    icon: React.FC<{ className?: string }>;
    badgeCls: string;
    barCls: string;
    borderCls: string;
    bgCls: string;
  }
> = {
  pedagogik: {
    icon: BookOpen,
    badgeCls: 'bg-purple-100 text-purple-800 border-purple-200',
    barCls: 'bg-purple-600',
    borderCls: 'border-purple-200',
    bgCls: 'bg-purple-50/40',
  },
  hrd: {
    icon: Briefcase,
    badgeCls: 'bg-blue-100 text-blue-800 border-blue-200',
    barCls: 'bg-blue-600',
    borderCls: 'border-blue-200',
    bgCls: 'bg-blue-50/40',
  },
  psikolog: {
    icon: HeartHandshake,
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
    barCls: 'bg-rose-500',
    borderCls: 'border-rose-200',
    bgCls: 'bg-rose-50/40',
  },
  karakter: {
    icon: MoonStar,
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    barCls: 'bg-emerald-600',
    borderCls: 'border-emerald-200',
    bgCls: 'bg-emerald-50/40',
  },
  edtech: {
    icon: Cpu,
    badgeCls: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    barCls: 'bg-indigo-600',
    borderCls: 'border-indigo-200',
    bgCls: 'bg-indigo-50/40',
  },
};

const QUICK_NOTE_CHIPS = [
  'Pengelolaan kelas aktif & siswa antusias saat observasi.',
  'Perlu penguatan pemanfaatan media pembelajaran digital.',
  'Disiplin kehadiran pagi dan penyelesaian administrasi sangat baik.',
  'Tingkatkan variasi asesmen formatif dan umpan balik ke siswa.',
];

const loadNotesMap = (): Record<string, string> => {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

const saveNotesMap = (map: Record<string, string>) => {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota error
  }
};

export const AnalisisAIPkgTab: React.FC<AnalisisAIPkgTabProps> = ({
  currentUser,
  config,
  allTeachers,
  academicYear,
  semester,
  isAdmin,
  refreshTrigger,
  activeGasUrl,
}) => {
  const isTeacher = currentUser?.role?.toLowerCase() === 'guru';
  const canManageAll = isAdmin && !isTeacher;

  const evaluatedTeachers = useMemo(() => {
    const baseList = allTeachers.filter(
      (t) =>
        t.nip !== 'admin' &&
        t.nama &&
        t.nama.trim().length > 2 &&
        !penilaianService.isHeadmaster(t, config)
    );
    if (!canManageAll && currentUser) {
      const selfList = baseList.filter((t) =>
        isMatchingTeacherIdentity(t.nip, currentUser, currentUser.nip_aliases)
      );
      return selfList.length > 0 ? selfList : [currentUser];
    }
    return baseList;
  }, [allTeachers, config, canManageAll, currentUser]);

  const [selectedNip, setSelectedNip] = useState<string>(() => {
    if (!canManageAll && currentUser) return evaluatedTeachers[0]?.nip || currentUser.nip;
    return evaluatedTeachers[0]?.nip || '';
  });

  const [predikatFilter, setPredikatFilter] = useState<'all' | 'A' | 'B+' | 'B' | 'C'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'analyzed' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [notesMap, setNotesMap] = useState<Record<string, string>>(() => loadNotesMap());
  const [localVersion, setLocalVersion] = useState(0);
  const [showFormulaModal, setShowFormulaModal] = useState(false);

  const currentRunningTa = (config.academic_year || '').trim();
  const isCurrentAcademicYear =
    !currentRunningTa || String(academicYear || '').trim() === currentRunningTa;

  const pkgPeriodOptions = useMemo(() => {
    const match = String(academicYear || '2026/2027').match(/(\d{4})(?:\s*\/\s*(\d{4}))?/);
    const startYear = match ? Number(match[1]) : 2026;
    const endYear = match && match[2] ? Number(match[2]) : startYear + 1;
    const calA = startYear;
    const calB = startYear + 1;
    const options = [
      {
        key: `cal:${calA}`,
        label: `Kalender PKG ${calA} (Jan–Des ${calA})`,
        detail: `Sem 2 TA ${calA - 1}/${calA} (Jan–Jun) + Sem 1 TA ${calA}/${calA + 1} (Jul–Des)`,
      },
      {
        key: `cal:${calB}`,
        label: `Kalender PKG ${calB} (Jan–Des ${calB})`,
        detail: `Sem 2 TA ${calA}/${calB} (Jan–Jun) + Sem 1 TA ${calB}/${calB + 1} (Jul–Des)`,
      },
      {
        key: `ta:${academicYear}`,
        label: `Satu Tahun Ajaran ${academicYear}`,
        detail: `Sem 1 + Sem 2 dalam TA ${academicYear}`,
      },
    ];

    if (isCurrentAcademicYear) {
      options.push(
        {
          key: `sem:${academicYear}:1`,
          label: `Semester 1 Tahun Ajaran ${academicYear}`,
          detail: `Jul–Des ${startYear} • Semester 1 TA ${academicYear} (Tahun Ajaran Berjalan)`,
        },
        {
          key: `sem:${academicYear}:2`,
          label: `Semester 2 Tahun Ajaran ${academicYear}`,
          detail: `Jan–Jun ${endYear} • Semester 2 TA ${academicYear} (Tahun Ajaran Berjalan)`,
        }
      );
    }

    return options;
  }, [academicYear, isCurrentAcademicYear]);

  const [nilaiMuridPeriodKey, setNilaiMuridPeriodKey] = useState<string>(() => {
    const match = String(academicYear || '2026/2027').match(/(\d{4})/);
    const startYear = match ? Number(match[1]) : 2026;
    return semester === 'Semester 2' ? `cal:${startYear + 1}` : `cal:${startYear}`;
  });

  React.useEffect(() => {
    const match = String(academicYear || '2026/2027').match(/(\d{4})/);
    const startYear = match ? Number(match[1]) : 2026;
    setNilaiMuridPeriodKey((prev) => {
      if (pkgPeriodOptions.some((o) => o.key === prev) && !prev.startsWith('cal:')) {
        return prev;
      }
      return semester === 'Semester 2' ? `cal:${startYear + 1}` : `cal:${startYear}`;
    });
  }, [academicYear, semester, pkgPeriodOptions]);

  const [analyzingNip, setAnalyzingNip] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] = useState<{
    running: boolean;
    current: number;
    total: number;
    currentName: string;
  } | null>(null);
  const cancelBulkRef = useRef(false);

  const [syncingGas, setSyncingGas] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Pull integrated rapor + AI analysis map for all evaluated teachers
  const teacherRows = useMemo(() => {
    const raporList = penilaianService.calculateRaporDiktendik(
      evaluatedTeachers,
      academicYear,
      semester,
      config
    );
    return raporList.map((rapor) => {
      const aiResult = penilaianService.getAiPkgAnalysis(
        rapor.teacher.nip,
        academicYear,
        semester
      );
      // Effective predikat: AI PKG predikat if analyzed, otherwise Rapor predikat (mapping D -> C to match A/B+/B/C filter)
      const raporPredikatNormalized: 'A' | 'B+' | 'B' | 'C' =
        rapor.kategori === 'D' ? 'C' : rapor.kategori;
      const effectivePredikat = aiResult ? aiResult.predikat : raporPredikatNormalized;

      return {
        rapor,
        aiResult,
        effectivePredikat,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evaluatedTeachers, academicYear, semester, config, refreshTrigger, localVersion]);

  const filteredRows = useMemo(() => {
    return teacherRows.filter(({ rapor, aiResult, effectivePredikat }) => {
      if (predikatFilter !== 'all' && effectivePredikat !== predikatFilter) return false;
      if (statusFilter === 'analyzed' && !aiResult) return false;
      if (statusFilter === 'pending' && aiResult) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          rapor.teacher.nama.toLowerCase().includes(q) ||
          rapor.teacher.nip.toLowerCase().includes(q) ||
          (rapor.teacher.mapel && rapor.teacher.mapel.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [teacherRows, predikatFilter, statusFilter, searchQuery]);

  const activeTeacherRow = useMemo(() => {
    return (
      teacherRows.find((r) => r.rapor.teacher.nip === selectedNip) ||
      filteredRows[0] ||
      teacherRows[0] ||
      null
    );
  }, [teacherRows, filteredRows, selectedNip]);

  const activeTeacher = activeTeacherRow?.rapor.teacher || null;
  const activeRapor = activeTeacherRow?.rapor || null;
  const activeAnalysis = activeTeacherRow?.aiResult || null;

  const activeNilaiMurid = useMemo(() => {
    if (!activeTeacher) return null;
    return penilaianService.getPkgNilaiMuridSummary(activeTeacher.nip, nilaiMuridPeriodKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeacher?.nip, nilaiMuridPeriodKey, refreshTrigger, localVersion]);

  const activeKetidakhadiran = useMemo(() => {
    if (!activeTeacher) return null;
    return penilaianService.getPkgKetidakhadiranSummary(activeTeacher, nilaiMuridPeriodKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeacher?.nip, activeTeacher?.nama, nilaiMuridPeriodKey, refreshTrigger, localVersion]);

  const activePiket = useMemo(() => {
    if (!activeTeacher) return null;
    return penilaianService.getPkgPiketSummary(activeTeacher, nilaiMuridPeriodKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTeacher?.nip, activeTeacher?.nama, nilaiMuridPeriodKey, refreshTrigger, localVersion]);

  const activePeriodOption = useMemo(
    () => pkgPeriodOptions.find((o) => o.key === nilaiMuridPeriodKey) || pkgPeriodOptions[0],
    [pkgPeriodOptions, nilaiMuridPeriodKey]
  );

  const noteKey = activeTeacher
    ? `${academicYear}__${semester}__${activeTeacher.nip}`
    : '';
  const currentExtraNote = noteKey ? notesMap[noteKey] || '' : '';

  const handleNoteChange = (value: string) => {
    if (!noteKey) return;
    const updated = { ...notesMap, [noteKey]: value };
    setNotesMap(updated);
    saveNotesMap(updated);
  };

  const buildPayloadForTeacher = (rapor: RaporDiktendikItem, extraNoteOverride?: string) => {
    const t = rapor.teacher;
    const supRec = penilaianService.getSupervisi(t.nip, academicYear, semester);
    const absRec = penilaianService.getAbsensi(t.nip, academicYear, semester);
    const yayRec = penilaianService.getYayasan(t.nip, academicYear, semester);
    const peerReport = penilaianService.calculateTeacherReport(t, academicYear, semester);
    const perangkat = dbService.calculateTeacherProgress(t.nip);
    const isBk = isBKSubjectOrTeacher(t);
    const nilaiMuridSummary = isBk
      ? {
          periodMode: nilaiMuridPeriodKey.startsWith('cal:')
            ? ('calendar' as const)
            : nilaiMuridPeriodKey.startsWith('sem:')
            ? ('semester' as const)
            : ('academic' as const),
          periodLabel: nilaiMuridPeriodKey,
          firstHalfLabel: '',
          secondHalfLabel: '',
          firstHalfGrades: { k7: null, k8: null, k9: null, rataRata: 0 },
          secondHalfGrades: { k7: null, k8: null, k9: null, rataRata: 0 },
          overallRataRata: 0,
          filledCount: 0,
          mapelList: [],
          catatanList: [],
        }
      : penilaianService.getPkgNilaiMuridSummary(t.nip, nilaiMuridPeriodKey);
    const ketidakhadiranSummary = penilaianService.getPkgKetidakhadiranSummary(t, nilaiMuridPeriodKey);
    const piketSummary = penilaianService.getPkgPiketSummary(t, nilaiMuridPeriodKey);

    const rawPeerNotes: string[] = [];
    const seenPeerNoteKeys = new Set<string>();
    const pushUniquePeerNote = (label: string, raw?: string) => {
      const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!cleaned || cleaned === '-') return;
      const dedupeKey = `${label}::${cleaned.toLowerCase()}`;
      if (seenPeerNoteKeys.has(dedupeKey)) return;
      seenPeerNoteKeys.add(dedupeKey);
      rawPeerNotes.push(`[${label}] ${cleaned}`);
    };
    if (peerReport.headmasterReview?.catatan) {
      pushUniquePeerNote('Pimpinan', peerReport.headmasterReview.catatan);
    }
    (peerReport.peerReviews || []).forEach((r) => {
      pushUniquePeerNote('Rekan', r.catatan);
    });
    const peerNotes = rawPeerNotes;

    const k = `${academicYear}__${semester}__${t.nip}`;
    const noteText =
      extraNoteOverride !== undefined ? extraNoteOverride : notesMap[k] || '';

    return {
      teacher: {
        nip: t.nip,
        nama: t.nama,
        mapel: t.mapel || 'Guru Mata Pelajaran',
        role: t.role,
      },
      academicYear,
      semester,
      metrics: {
        supervisi: {
          ...rapor.supervisi,
          catatan: supRec?.catatan || '',
        },
        absensi: {
          ...rapor.absensi,
          catatan: absRec?.catatan || '',
        },
        yayasan: {
          ...rapor.yayasan,
          catatan: yayRec?.catatan || '',
        },
        adab: rapor.adab,
        peerReviewCount: rapor.peerReviewCount,
        peerNotes,
        rapor: {
          jumlah: rapor.jumlah,
          rata_rata: rapor.rata_rata,
          kategori: rapor.kategori,
          catatanYayasan: rapor.catatanYayasan,
        },
        perangkat: perangkat
          ? {
              percentage: perangkat.percentage,
              filledSlots: perangkat.filledSlots,
              totalSlots: perangkat.totalSlots,
              breakdown: perangkat.breakdown,
            }
          : { percentage: 0, filledSlots: 0, totalSlots: 36, breakdown: {} },
        ketidakhadiranCount: ketidakhadiranSummary.totalRecords,
        ketidakhadiranSummary,
        piketSummary,
        nilaiMurid: nilaiMuridSummary,
      },
      extraNotes: noteText,
    };
  };

  const runSingleAnalysis = async (
    rapor: RaporDiktendikItem,
    extraNoteOverride?: string,
    silent = false
  ): Promise<AiPkgAnalysisRecord | null> => {
    const t = rapor.teacher;
    setAnalyzingNip(t.nip);
    if (!silent) setFeedback(null);

    try {
      const payload = buildPayloadForTeacher(rapor, extraNoteOverride);
      const res = await fetch('/api/pkg/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.analysis) {
        const rawErr = String(data.error || `Gagal menjalankan analisis (HTTP ${res.status}).`);
        if (rawErr.includes('503') || rawErr.toLowerCase().includes('high demand') || rawErr.toLowerCase().includes('unavailable')) {
          throw new Error('Server AI sedang mengalami lonjakan permintaan sementara (503). Silakan tunggu beberapa detik lalu coba analisis lagi.');
        }
        throw new Error(rawErr);
      }

      const saved = penilaianService.saveAiPkgAnalysisLocal(data.analysis);
      setLocalVersion((v) => v + 1);

      if (!silent) {
        setFeedback({
          type: 'success',
          text: `✓ Analisis 5 Pakar untuk ${t.nama} selesai! Skor Tertimbang: ${saved.skorAkhirTertimbang} (Predikat ${saved.predikat}).`,
        });
      }
      return saved;
    } catch (err: any) {
      if (!silent) {
        const msg = String(err?.message || `Gagal menganalisis ${t.nama}.`);
        setFeedback({
          type: 'error',
          text:
            msg.includes('503') || msg.toLowerCase().includes('high demand') || msg.toLowerCase().includes('unavailable')
              ? 'Server AI sedang mengalami lonjakan permintaan sementara (503). Silakan tunggu beberapa detik lalu coba lagi.'
              : msg,
        });
      }
      throw err;
    } finally {
      setAnalyzingNip(null);
    }
  };

  const handleBulkAnalyze = async (onlyPending = false) => {
    const targets = filteredRows.filter((row) =>
      onlyPending ? !row.aiResult : true
    );
    if (targets.length === 0) {
      setFeedback({
        type: 'info',
        text: onlyPending
          ? 'Seluruh guru pada filter saat ini sudah memiliki hasil Analisis PKG.'
          : 'Tidak ada guru yang cocok dengan filter saat ini.',
      });
      return;
    }

    cancelBulkRef.current = false;
    setFeedback(null);
    setBulkProgress({
      running: true,
      current: 0,
      total: targets.length,
      currentName: targets[0].rapor.teacher.nama,
    });

    let successCount = 0;
    let lastError = '';

    for (let i = 0; i < targets.length; i++) {
      if (cancelBulkRef.current) break;
      const item = targets[i];
      setSelectedNip(item.rapor.teacher.nip);
      setBulkProgress({
        running: true,
        current: i + 1,
        total: targets.length,
        currentName: item.rapor.teacher.nama,
      });

      try {
        await runSingleAnalysis(item.rapor, undefined, true);
        successCount++;
      } catch (err: any) {
        lastError = err.message || 'Kesalahan jaringan/server';
      }
    }

    const wasCancelled = cancelBulkRef.current;
    setBulkProgress(null);
    setFeedback({
      type: successCount > 0 ? 'success' : 'error',
      text: wasCancelled
        ? `Analisis massal dihentikan. ${successCount} dari ${targets.length} guru berhasil dianalisis.`
        : successCount === targets.length
        ? `✓ Analisis Massal 5 Pakar selesai! ${successCount} guru berhasil dievaluasi.`
        : `Selesai menganalisis ${successCount}/${targets.length} guru. Catatan error: ${lastError}`,
    });
  };

  const handleCancelBulk = () => {
    cancelBulkRef.current = true;
  };

  const handleSyncToGAS = async (singleOnly = false) => {
    const targetRecords = singleOnly
      ? activeAnalysis
        ? [activeAnalysis]
        : []
      : teacherRows
          .map((r) => r.aiResult)
          .filter((a): a is AiPkgAnalysisRecord => Boolean(a));

    if (targetRecords.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Belum ada hasil Analisis PKG yang siap dikirim ke Google Spreadsheet.',
      });
      return;
    }

    setSyncingGas(true);
    setFeedback(null);
    try {
      const res = await penilaianService.saveAiPkgToGAS(
        targetRecords,
        academicYear,
        semester,
        activeGasUrl
      );
      setLocalVersion((v) => v + 1);
      setFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.message || 'Gagal mengirim payload ke Google Apps Script.',
      });
    } finally {
      setSyncingGas(false);
    }
  };

  const handleCopyResult = async () => {
    if (!activeAnalysis || !activeTeacher) return;

    const lines = [
      `HASIL ANALISIS PKG (DEWAN 5 PAKAR) - ${config.school_name.toUpperCase()}`,
      `Tahun Ajaran: ${academicYear} (${semester})`,
      `Nama Guru: ${activeTeacher.nama} (NIP: ${activeTeacher.nip})`,
      `Tugas/Mapel: ${activeTeacher.mapel || 'Guru Mata Pelajaran'}`,
      `==================================================`,
      `SKOR AKHIR TERTIMBANG: ${activeAnalysis.skorAkhirTertimbang} / 100`,
      `PREDIKAT KINERJA: ${activeAnalysis.predikatLabel}`,
      ``,
      `RINGKASAN EKSEKUTIF:`,
      activeAnalysis.ringkasanEksekutif,
      ``,
      `RINCIAN PENILAIAN 5 PAKAR:`,
      ...activeAnalysis.pakar.map(
        (p, idx) =>
          `${idx + 1}. ${p.nama} (Bobot ${p.bobot}%) — Skor: ${p.skor} (Kontribusi: +${p.kontribusi})\n   Analisis: ${p.analisis}${p.poinKunci ? `\n   Fokus Utama: ${p.poinKunci}` : ''}`
      ),
      ``,
      `KEKUATAN UTAMA:`,
      ...activeAnalysis.kekuatanUtama.map((k, idx) => `${idx + 1}. ${cleanListItem(k)}`),
      ``,
      `AREA PERBAIKAN PRIORITAS:`,
      ...activeAnalysis.areaPerbaikan.map((a, idx) => `${idx + 1}. ${cleanListItem(a)}`),
      ``,
      `REKOMENDASI TINDAK LANJUT:`,
      ...activeAnalysis.rekomendasiTindakLanjut.map((r, idx) => `${idx + 1}. ${cleanListItem(r)}`),
    ];

    if (activeAnalysis.extraNotes) {
      lines.push('', `CATATAN TAMBAHAN / OBSERVASI:`, activeAnalysis.extraNotes);
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal menyalin hasil ke clipboard browser.',
      });
    }
  };

  const handleDownloadPDF = () => {
    if (!activeAnalysis || !activeTeacher) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
    const pageHeight = doc.internal.pageSize.getHeight(); // 297mm

    // 1. KOP SURAT RESMI (Standar Kop Laporan Perangkat Pembelajaran)
    if (config.school_logo_url) {
      try {
        doc.addImage(config.school_logo_url, 'PNG', (pageWidth - 14) / 2, 7, 14, 14);
      } catch {
        // Fallback jika CORS logo tidak didukung
      }
    }

    const startTextY = config.school_logo_url ? 24.5 : 12;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      (config.foundation_name || 'YAYASAN PERGURUAN ISLAM PONDOK DUTA').toUpperCase(),
      pageWidth / 2,
      startTextY,
      { align: 'center' }
    );

    doc.setFontSize(13.5);
    doc.setTextColor(23, 37, 84);
    doc.text(
      (config.school_name || 'SMPIT PONDOK DUTA').toUpperCase(),
      pageWidth / 2,
      startTextY + 5.5,
      { align: 'center' }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(
      config.school_address || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat',
      pageWidth / 2,
      startTextY + 10,
      { align: 'center' }
    );

    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `NPSN: ${config.npsn || '20276180'}  •  Website: smpitpondokduta.sch.id  •  Status: Terakreditasi A`,
      pageWidth / 2,
      startTextY + 14,
      { align: 'center' }
    );

    const lineY = startTextY + 16.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.8);
    doc.line(14, lineY, pageWidth - 14, lineY);
    doc.setLineWidth(0.3);
    doc.line(14, lineY + 1.2, pageWidth - 14, lineY + 1.2);

    // 2. JUDUL DOKUMEN
    const titleY = lineY + 6.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('LAPORAN ANALISIS PENILAIAN KINERJA GURU (5 PAKAR)', pageWidth / 2, titleY, {
      align: 'center',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Tahun Pelajaran ${academicYear}  •  ${semester}`, pageWidth / 2, titleY + 4.3, {
      align: 'center',
    });

    // 3. IDENTITAS GURU & KARTU SKOR TERTIMBANG
    const idBoxY = titleY + 7;
    const idBoxH = 19;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, idBoxY, 128, idBoxH, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Nama Guru', 18, idBoxY + 5);
    doc.setTextColor(15, 23, 42);
    doc.text(`: ${activeTeacher.nama}`, 42, idBoxY + 5);

    doc.setTextColor(100, 116, 139);
    doc.text('NIP / ID', 18, idBoxY + 10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(`: ${activeTeacher.nip}`, 42, idBoxY + 10);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(100, 116, 139);
    doc.text('Mapel / Tugas', 18, idBoxY + 15);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(`: ${activeTeacher.mapel || 'Guru Mata Pelajaran'}`, 42, idBoxY + 15);

    // Score Summary Box on Right
    doc.setFillColor(88, 28, 135);
    doc.roundedRect(145, idBoxY, 51, idBoxH, 2.5, 2.5, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(216, 180, 254);
    doc.text('SKOR TERTIMBANG', 170.5, idBoxY + 4.5, { align: 'center' });
    doc.setFontSize(14);
    doc.setTextColor(255, 255, 255);
    doc.text(`${activeAnalysis.skorAkhirTertimbang}`, 170.5, idBoxY + 11.5, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setTextColor(253, 224, 71);
    doc.text(`Predikat: ${activeAnalysis.predikatLabel}`, 170.5, idBoxY + 16.5, {
      align: 'center',
    });

    // 4. RINGKASAN EKSEKUTIF
    let curY = idBoxY + idBoxH + 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(88, 28, 135);
    doc.text('RINGKASAN EKSEKUTIF:', 14, curY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);
    const summaryLines = doc.splitTextToSize(
      activeAnalysis.ringkasanEksekutif || '-',
      pageWidth - 28
    );
    doc.text(summaryLines, 14, curY + 4);
    curY += 4 + summaryLines.length * 3.4 + 2;

    // 5. TABEL PENILAIAN 5 PAKAR
    autoTable(doc, {
      head: [['No', 'Persona Pakar', 'Bobot', 'Skor', 'Poin', 'Analisis Panel Pakar']],
      body: activeAnalysis.pakar.map((p, idx) => [
        idx + 1,
        p.nama,
        `${p.bobot}%`,
        `${p.skor}`,
        `+${p.kontribusi}`,
        p.poinKunci
          ? `${p.analisis}\n\nFokus Penguatan: ${cleanListItem(p.poinKunci)}`
          : p.analisis,
      ]),
      startY: curY,
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 2,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        textColor: [30, 41, 59],
        valign: 'top',
      },
      headStyles: {
        fillColor: [46, 16, 101],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'center',
        fontSize: 7.2,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 38, fontStyle: 'bold' },
        2: { cellWidth: 13, halign: 'center' },
        3: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
        4: { cellWidth: 13, halign: 'center' },
        5: { cellWidth: 98 },
      },
    });

    curY = ((doc as any).lastAutoTable?.finalY || curY + 50) + 4;

    // 6. KEKUATAN, AREA PERBAIKAN, REKOMENDASI (dengan indentasi gantung & penomoran rapi)
    const aspekCol0Width = 44;
    const aspekCol1Width = 138;
    const cellPadX = 3;
    const cellPadY = 2.6;
    const markerWidth = 5.5;
    const itemTextMaxWidth = aspekCol1Width - cellPadX * 2 - markerWidth;
    const itemFontSize = 7.2;
    const lineHeightMm = 3.25;
    const itemGapMm = 1.6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(itemFontSize);

    interface BulletRowLayout {
      wrappedItems: { num: string; lines: string[] }[];
      requiredHeight: number;
    }

    const buildBulletLayout = (items: string[]): BulletRowLayout => {
      const cleaned = items.map(cleanListItem).filter(Boolean);
      if (cleaned.length === 0) {
        return { wrappedItems: [], requiredHeight: 9 };
      }
      const wrappedItems = cleaned.map((item, idx) => ({
        num: `${idx + 1}.`,
        lines: doc.splitTextToSize(item, itemTextMaxWidth) as string[],
      }));
      const totalLines = wrappedItems.reduce((sum, it) => sum + it.lines.length, 0);
      const totalGaps = Math.max(0, wrappedItems.length - 1) * itemGapMm;
      const requiredHeight = cellPadY * 2 + totalLines * lineHeightMm + totalGaps + 0.6;
      return { wrappedItems, requiredHeight };
    };

    const bulletLayoutByRow = new Map<number, BulletRowLayout>([
      [0, buildBulletLayout(activeAnalysis.kekuatanUtama)],
      [1, buildBulletLayout(activeAnalysis.areaPerbaikan)],
      [2, buildBulletLayout(activeAnalysis.rekomendasiTindakLanjut)],
    ]);

    autoTable(doc, {
      head: [['Aspek Evaluasi Strategis', 'Uraian Butir Hasil Analisis']],
      body: [
        ['Kekuatan Utama', ''],
        ['Area Perbaikan Prioritas', ''],
        ['Rekomendasi Tindak Lanjut', ''],
        ...(activeAnalysis.extraNotes
          ? [['Catatan Observasi / Kepala Sekolah', activeAnalysis.extraNotes]]
          : []),
      ],
      startY: curY,
      theme: 'grid',
      rowPageBreak: 'avoid',
      styles: {
        fontSize: itemFontSize,
        cellPadding: { top: 2.8, right: 3, bottom: 2.8, left: 3 },
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        textColor: [30, 41, 59],
        valign: 'top',
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: 'bold',
        fontSize: 7.4,
      },
      columnStyles: {
        0: { cellWidth: aspekCol0Width, fontStyle: 'bold', fillColor: [248, 250, 252] },
        1: { cellWidth: aspekCol1Width },
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          const layout = bulletLayoutByRow.get(data.row.index);
          if (layout) {
            data.cell.text = [];
            data.cell.styles.minCellHeight = layout.requiredHeight;
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 1) {
          const layout = bulletLayoutByRow.get(data.row.index);
          if (!layout) return;

          const startX = data.cell.x + cellPadX;
          const textX = startX + markerWidth;
          let cursorY = data.cell.y + cellPadY + 2.1;

          if (layout.wrappedItems.length === 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(itemFontSize);
            doc.setTextColor(100, 116, 139);
            doc.text('-', startX, cursorY);
            return;
          }

          layout.wrappedItems.forEach((item) => {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(itemFontSize);
            doc.setTextColor(51, 65, 85);
            doc.text(item.num, startX, cursorY);

            doc.setFont('helvetica', 'normal');
            doc.setFontSize(itemFontSize);
            doc.setTextColor(30, 41, 59);
            item.lines.forEach((line, lineIdx) => {
              doc.text(line, textX, cursorY + lineIdx * lineHeightMm);
            });

            cursorY += item.lines.length * lineHeightMm + itemGapMm;
          });
        }
      },
    });

    const finalY = ((doc as any).lastAutoTable?.finalY || curY + 40) + 6;
    const signY = finalY + 26 > pageHeight - 10 ? 20 : finalY;
    if (finalY + 26 > pageHeight - 10) {
      doc.addPage();
    }

    const colRight = pageWidth - 45;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Depok, ${new Date().toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })}`,
      colRight,
      signY,
      { align: 'center' }
    );
    doc.text('Kepala Sekolah,', colRight, signY + 4, { align: 'center' });

    const headmasterName = config.headmaster || 'Abu Haripin, M.Pd';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(headmasterName, colRight, signY + 16, { align: 'center' });
    const nameWidth = doc.getTextWidth(headmasterName);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.25);
    doc.line(colRight - nameWidth / 2, signY + 17, colRight + nameWidth / 2, signY + 17);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(`NIP: ${config.headmaster_nip || '03.13.01.13'}`, colRight, signY + 20.5, {
      align: 'center',
    });

    const safeName = (activeTeacher.nama || 'Guru').replace(/[^a-zA-Z0-9]/g, '_');
    const safeYear = (academicYear || '2026_2027').replace(/[^a-zA-Z0-9]/g, '_');
    doc.save(`Analisis_PKG_${safeName}_${safeYear}.pdf`);
  };

  const getPredikatBadgeStyle = (predikat: string) => {
    switch (predikat) {
      case 'A':
        return 'bg-emerald-100 text-emerald-800 border-emerald-300';
      case 'B+':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'B':
        return 'bg-indigo-100 text-indigo-800 border-indigo-300';
      default:
        return 'bg-amber-100 text-amber-800 border-amber-300';
    }
  };

  const analyzedCount = teacherRows.filter((r) => Boolean(r.aiResult)).length;

  return (
    <div className="space-y-6">
      {/* TOP BAR: FILTER PREDIKAT, PENCARIAN & AKSI MASSAL / GAS */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {canManageAll && (
              <>
                {/* Filter Predikat selaras dengan halaman utama */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs font-bold">
                  <button
                    onClick={() => setPredikatFilter('all')}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      predikatFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua ({teacherRows.length})
                  </button>
                  <button
                    onClick={() => setPredikatFilter('A')}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      predikatFilter === 'A'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    A
                  </button>
                  <button
                    onClick={() => setPredikatFilter('B+')}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      predikatFilter === 'B+'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    B+
                  </button>
                  <button
                    onClick={() => setPredikatFilter('B')}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      predikatFilter === 'B'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-indigo-700 hover:bg-indigo-50'
                    }`}
                  >
                    B
                  </button>
                  <button
                    onClick={() => setPredikatFilter('C')}
                    className={`px-2.5 py-1.5 rounded-lg transition cursor-pointer ${
                      predikatFilter === 'C'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'text-amber-700 hover:bg-amber-50'
                    }`}
                  >
                    C
                  </button>
                </div>

                {/* Filter Status Analisis */}
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'all' | 'analyzed' | 'pending')
                  }
                  className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 bg-white focus:border-purple-600 outline-none cursor-pointer"
                >
                  <option value="all">Status: Semua ({teacherRows.length})</option>
                  <option value="analyzed">Sudah Dianalisis ({analyzedCount})</option>
                  <option value="pending">
                    Belum Dianalisis ({teacherRows.length - analyzedCount})
                  </option>
                </select>

                {/* Search */}
                <div className="relative min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama, NIP, mapel..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-purple-600 outline-none"
                  />
                </div>
              </>
            )}

            {!canManageAll && (
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Analisis PKG 5 Pakar
                  </span>
                  <strong className="text-xs font-black text-slate-900">
                    {activeTeacher?.nama || 'Profil Guru'}
                  </strong>
                </div>
              </div>
            )}
          </div>

          {/* Bulk Actions, Scoring Info & GAS Sync */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFormulaModal(true)}
              className="px-3.5 py-2 bg-slate-100 hover:bg-purple-50 text-slate-700 hover:text-purple-800 border border-slate-200 hover:border-purple-200 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Lihat informasi cara perhitungan poin Penilaian 5 Persona dan kategorinya"
            >
              <Info className="w-3.5 h-3.5 text-purple-600" />
              <span>Cara Hitung Poin</span>
            </button>

            {canManageAll && (
              <>
                {bulkProgress?.running ? (
                  <button
                    onClick={handleCancelBulk}
                    className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>
                      Hentikan ({bulkProgress.current}/{bulkProgress.total})
                    </span>
                  </button>
                ) : (
                  <button
                    onClick={() => handleBulkAnalyze(false)}
                    disabled={Boolean(analyzingNip) || filteredRows.length === 0}
                    className="px-3.5 py-2 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                    title="Jalankan Analisis 5 Pakar secara berurutan untuk seluruh guru pada filter aktif"
                  >
                    <Layers className="w-3.5 h-3.5 text-purple-200" />
                    <span>Analisis Massal ({filteredRows.length} Guru)</span>
                  </button>
                )}

                <button
                  onClick={() => handleSyncToGAS(false)}
                  disabled={syncingGas || analyzedCount === 0}
                  className="px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                  title="Kirim seluruh riwayat Analisis PKG ke Sheet Analisis_AI_PKG di Google Sheets"
                >
                  <CloudUpload
                    className={`w-3.5 h-3.5 text-emerald-100 ${
                      syncingGas ? 'animate-bounce' : ''
                    }`}
                  />
                  <span>
                    {syncingGas
                      ? 'Menyimpan Analisis...'
                      : `Simpan Analisis (${analyzedCount})`}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Bulk Progress Indicator */}
        {bulkProgress?.running && (
          <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-purple-950">
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-purple-700" />
                Memproses Analisis Massal 5 Pakar: {bulkProgress.currentName}
              </span>
              <span className="font-mono">
                {bulkProgress.current} / {bulkProgress.total}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-purple-200 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-purple-600 to-indigo-600 transition-all duration-300"
                style={{
                  width: `${Math.round(
                    (bulkProgress.current / Math.max(1, bulkProgress.total)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 animate-in fade-in ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-blue-50 border-blue-200 text-blue-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          {feedback.type === 'success' && analyzedCount > 0 && (
            <a
              href={`https://docs.google.com/spreadsheets/d/${PENILAIAN_SPREADSHEET_ID}/edit`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-bold shrink-0 flex items-center gap-1"
            >
              <span>Buka Sheet</span>
              <ArrowUpRight className="w-3 h-3" />
            </a>
          )}
        </div>
      )}

      {/* MAIN GRID: DAFTAR GURU (LEFT) + DETAIL ANALISIS 5 PAKAR (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: DAFTAR GURU TERFILTER (ADMIN ONLY) */}
        {canManageAll && (
          <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-black text-slate-900 uppercase tracking-wide">
                Daftar Guru ({filteredRows.length})
              </span>
              <span className="text-[11px] font-semibold text-purple-700">
                {analyzedCount} Teranalisis
              </span>
            </div>

            <div className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 font-semibold">
                  Tidak ada guru yang sesuai filter.
                </div>
              ) : (
                filteredRows.map(({ rapor, aiResult, effectivePredikat }) => {
                  const isSelected = activeTeacher?.nip === rapor.teacher.nip;
                  const isRunning = analyzingNip === rapor.teacher.nip;
                  return (
                    <div
                      key={rapor.teacher.nip}
                      onClick={() => setSelectedNip(rapor.teacher.nip)}
                      className={`p-3.5 transition cursor-pointer flex items-center justify-between gap-2.5 ${
                        isSelected
                          ? 'bg-purple-50/90 border-l-4 border-l-purple-700'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-black text-slate-900 truncate">
                            {rapor.teacher.nama}
                          </p>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border shrink-0 ${getPredikatBadgeStyle(
                              effectivePredikat
                            )}`}
                          >
                            {effectivePredikat}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate">
                          {rapor.teacher.mapel || 'Guru'} • NIP: {rapor.teacher.nip}
                        </p>
                        <div className="flex items-center gap-2 mt-1.5 text-[10px] font-semibold">
                          <span className="text-slate-600">
                            Rapor:{' '}
                            <strong className="font-mono text-slate-900">
                              {rapor.rata_rata || '-'}
                            </strong>
                          </span>
                          <span className="text-slate-300">•</span>
                          {aiResult ? (
                            <span className="text-purple-700 flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              PKG: <strong className="font-mono">{aiResult.skorAkhirTertimbang}</strong>
                            </span>
                          ) : (
                            <span className="text-slate-400">Belum dianalisis</span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedNip(rapor.teacher.nip);
                          runSingleAnalysis(rapor);
                        }}
                        disabled={Boolean(analyzingNip) || Boolean(bulkProgress?.running)}
                        className="px-2.5 py-1.5 rounded-xl bg-purple-100 hover:bg-purple-700 text-purple-800 hover:text-white text-[11px] font-bold transition shrink-0 cursor-pointer disabled:opacity-40 flex items-center gap-1"
                        title="Jalankan Analisis 5 Pakar"
                      >
                        {isRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3 h-3 fill-current" />
                        )}
                        <span>{aiResult ? 'Ulang' : 'Analisis'}</span>
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* RIGHT COLUMN: WORKSPACE ANALISIS AI PKG PER GURU */}
        <div className={`${canManageAll ? 'lg:col-span-8' : 'lg:col-span-12'} space-y-5`}>
          {activeTeacher && activeRapor ? (
            <>
              {/* KARTU 1: DATA EXISTING TERINTEGRASI + CATATAN TAMBAHAN + TOMBOL AKSI */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-100 text-purple-800">
                        Data Tersinkronisasi • {academicYear} ({semester})
                      </span>
                      {activeAnalysis?.syncedToGas && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Tersimpan di Google Sheets
                        </span>
                      )}
                    </div>
                    <h2 className="text-lg font-black text-slate-900 mt-1.5">
                      {activeTeacher.nama}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {activeTeacher.mapel || 'Guru Mata Pelajaran'} • NIP:{' '}
                      <span className="font-mono">{activeTeacher.nip}</span>
                    </p>
                  </div>

                  {/* Action Buttons per Guru */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => runSingleAnalysis(activeRapor)}
                      disabled={Boolean(analyzingNip) || Boolean(bulkProgress?.running)}
                      className="px-4 py-2.5 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-sm"
                    >
                      {analyzingNip === activeTeacher.nip ? (
                        <Loader2 className="w-4 h-4 animate-spin text-purple-200" />
                      ) : (
                        <Sparkles className="w-4 h-4 text-amber-300" />
                      )}
                      <span>
                        {analyzingNip === activeTeacher.nip
                          ? 'Menganalisis 5 Pakar...'
                          : 'Jalankan Analisis 5 Pakar'}
                      </span>
                    </button>

                    <button
                      onClick={handleCopyResult}
                      disabled={!activeAnalysis}
                      className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                      title="Salin seluruh hasil analisis ke clipboard"
                    >
                      {copied ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Copy className="w-4 h-4 text-slate-600" />
                      )}
                      <span>{copied ? 'Tersalin' : 'Salin Hasil'}</span>
                    </button>

                    <button
                      onClick={handleDownloadPDF}
                      disabled={!activeAnalysis}
                      className="px-3.5 py-2.5 bg-purple-700 hover:bg-purple-800 disabled:opacity-40 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                      title="Unduh laporan Analisis PKG dalam format PDF resmi"
                    >
                      <Download className="w-4 h-4 text-purple-200" />
                      <span>Unduh PDF</span>
                    </button>
                  </div>
                </div>

                {/* Selector Periode Acuan 1 Tahun (Nilai Mapel + Ketidakhadiran 1 Tahun) */}
                <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0 mt-0.5">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-teal-950">
                        {nilaiMuridPeriodKey.startsWith('sem:')
                          ? 'Periode Acuan Semester Berjalan PKG (Nilai Mapel & Ketidakhadiran)'
                          : 'Periode Acuan 1 Tahun PKG (Nilai Mapel & Ketidakhadiran)'}
                      </p>
                      <p className="text-[11px] text-teal-800/90 mt-0.5">
                        {activePeriodOption.detail} •{' '}
                        {nilaiMuridPeriodKey.startsWith('sem:')
                          ? 'Rekap ketidakhadiran semester terpilih ikut dianalisis'
                          : 'Rekap ketidakhadiran 1 tahun penuh ikut dianalisis'}
                      </p>
                    </div>
                  </div>
                  <select
                    value={nilaiMuridPeriodKey}
                    onChange={(e) => setNilaiMuridPeriodKey(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-teal-300 bg-white text-xs font-bold text-teal-950 focus:border-teal-600 outline-none cursor-pointer shrink-0"
                  >
                    {pkgPeriodOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Auto-Pulled Integrated Metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-purple-700 uppercase">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Supervisi</span>
                    </div>
                    <p className="text-lg font-black text-purple-950 font-mono mt-1">
                      {activeRapor.supervisi.rataRata || '-'}
                    </p>
                    <p className="text-[10px] text-purple-700 mt-0.5">
                      KBM: {activeRapor.supervisi.kbm || '-'} • Adm:{' '}
                      {activeRapor.supervisi.administrasi || '-'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-blue-700 uppercase">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Absensi</span>
                    </div>
                    <p className="text-lg font-black text-blue-950 font-mono mt-1">
                      {activeRapor.absensi.rataRata || '-'}
                    </p>
                    <p className="text-[10px] text-blue-700 mt-0.5 truncate">
                      {nilaiMuridPeriodKey.startsWith('sem:') ? 'Izin Sem:' : 'Izin 1 Thn:'}{' '}
                      {activeKetidakhadiran?.totalRecords ?? 0}x (
                      {activeKetidakhadiran?.totalDays ?? 0} hr)
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-700 uppercase">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>Yayasan</span>
                    </div>
                    <p className="text-lg font-black text-emerald-950 font-mono mt-1">
                      {activeRapor.yayasan.rataRata || '-'}
                    </p>
                    <p className="text-[10px] text-emerald-700 mt-0.5">
                      Milad: {activeRapor.yayasan.milad || '-'} • Ta'lim:{' '}
                      {activeRapor.yayasan.talim || '-'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-indigo-700 uppercase">
                      <Award className="w-3.5 h-3.5" />
                      <span>Adab Rekan</span>
                    </div>
                    <p className="text-lg font-black text-indigo-950 font-mono mt-1">
                      {activeRapor.adab.rataRata || '-'}
                    </p>
                    <p className="text-[10px] text-indigo-700 mt-0.5">
                      {activeRapor.peerReviewCount} Penilai Sejawat
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200/80">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-teal-700 uppercase">
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Nilai Mapel</span>
                    </div>
                    {isBKSubjectOrTeacher(activeTeacher) ? (
                      <>
                        <p className="text-sm font-black text-slate-600 mt-1.5">
                          Ditiadakan
                        </p>
                        <p className="text-[10px] text-teal-700 mt-0.5 truncate">
                          BK tidak termasuk acuan PKG
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="text-lg font-black text-teal-950 font-mono mt-1">
                          {activeNilaiMurid && activeNilaiMurid.filledCount > 0
                            ? activeNilaiMurid.overallRataRata
                            : '-'}
                        </p>
                        <p className="text-[10px] text-teal-700 mt-0.5 truncate">
                          {nilaiMuridPeriodKey.startsWith('sem:')
                            ? (() => {
                                const g = nilaiMuridPeriodKey.endsWith(':2')
                                  ? activeNilaiMurid?.secondHalfGrades
                                  : activeNilaiMurid?.firstHalfGrades;
                                return `K7: ${g?.k7 ?? '-'} • K8: ${g?.k8 ?? '-'} • K9: ${g?.k9 ?? '-'}`;
                              })()
                            : `P1: ${activeNilaiMurid?.firstHalfGrades.rataRata || '-'} • P2: ${activeNilaiMurid?.secondHalfGrades.rataRata || '-'}`}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-slate-600 uppercase">
                      <Scale className="w-3.5 h-3.5" />
                      <span>Rapor Existing</span>
                    </div>
                    <p className="text-lg font-black text-slate-900 font-mono mt-1">
                      {activeRapor.rata_rata || '-'}
                    </p>
                    <p className="text-[10px] text-slate-600 mt-0.5">
                      Kategori: <strong>{activeRapor.kategori}</strong>
                    </p>
                  </div>
                </div>

                {/* Ringkasan Ketidakhadiran 1 Tahun (Ringkas: Sakit, Izin & Total) */}
                {activeKetidakhadiran && (
                  <div className="p-3.5 rounded-xl bg-rose-50/50 border border-rose-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <CalendarX className="w-4 h-4 text-rose-600 shrink-0" />
                      <span className="text-xs font-extrabold text-rose-950 truncate">
                        Ketidakhadiran {activeKetidakhadiran.periodLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200">
                        Sakit: {activeKetidakhadiran.byJenis.sakit.count}x (
                        {activeKetidakhadiran.byJenis.sakit.days} hr)
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200">
                        Izin: {activeKetidakhadiran.byJenis.izin.count}x (
                        {activeKetidakhadiran.byJenis.izin.days} hr)
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white text-slate-900 border border-rose-200 shadow-2xs">
                        Total: {activeKetidakhadiran.totalRecords}x (
                        {activeKetidakhadiran.totalDays} hari)
                      </span>
                    </div>
                  </div>
                )}

                {/* Ringkasan Piket Penyambutan (Masuk Poin Analisis PKG) */}
                {activePiket && (
                  <div className="p-3.5 rounded-xl bg-sky-50/60 border border-sky-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-sky-600 shrink-0" />
                        <span className="text-xs font-extrabold text-sky-950 truncate">
                          Piket Penyambutan {activePiket.periodLabel}
                        </span>
                      </div>
                      <p className="text-[10px] text-sky-800/80 mt-0.5 pl-6">
                        Tepat 05.00–06.50 • Terlambat 06.51–07.10 • Dikunci 07.11–04.59 &amp; Sab–Min • Reset Senin
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold shrink-0">
                      <span className="px-2.5 py-1 rounded-lg bg-white text-slate-800 border border-sky-200 shadow-2xs">
                        Tuntas: {activePiket.completedWeeks}/{activePiket.uniqueWeeks} mgg
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 border border-emerald-200">
                        Tepat: {activePiket.onTimeCount}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 border border-amber-200">
                        Terlambat: {activePiket.lateCount}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-sky-100 text-sky-900 border border-sky-300">
                        Poin Piket: {activePiket.totalSessions > 0 ? activePiket.piketScore : '-'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Catatan Rapor Diktendik Existing */}
                {activeRapor.catatanYayasan && activeRapor.catatanYayasan !== '-' && (
                  <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    <span className="font-bold text-slate-800">Catatan Rapor Existing: </span>
                    <span className="italic">"{activeRapor.catatanYayasan}"</span>
                  </div>
                )}

                {/* Kolom Input Catatan Tambahan Singkat */}
                <div className="space-y-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <MessageSquarePlus className="w-3.5 h-3.5 text-purple-600" />
                    <span>
                      Catatan Tambahan / Temuan Observasi Kelas / Catatan Kepala Sekolah (Opsional)
                    </span>
                  </label>
                  <textarea
                    rows={2}
                    value={currentExtraNote}
                    onChange={(e) => handleNoteChange(e.target.value)}
                    placeholder="Contoh: Guru sangat komunikatif dengan siswa kelas 8 saat supervisi, perlu penguatan asesmen digital berbasis proyek..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:border-purple-600 focus:ring-2 focus:ring-purple-100 outline-none resize-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_NOTE_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          handleNoteChange(
                            currentExtraNote
                              ? `${currentExtraNote.trim()} ${chip}`
                              : chip
                          )
                        }
                        className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-purple-100 text-slate-600 hover:text-purple-800 text-[10px] font-semibold transition cursor-pointer"
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* KARTU 2: HASIL EVALUASI 5 PAKAR TERSTRUKTUR */}
              {activeAnalysis ? (
                <div className="space-y-5 animate-in fade-in duration-300">
                  {/* HERO SKOR TERTIMBANG & PREDIKAT */}
                  <div className="rounded-3xl bg-gradient-to-br from-purple-950 via-indigo-950 to-slate-900 text-white p-5 sm:p-6 shadow-lg border border-purple-900/40">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
                      <div className="space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-purple-500/25 text-purple-200 border border-purple-400/30">
                            Hasil Evaluasi Dewan 5 Pakar
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Dianalisis:{' '}
                            {new Date(activeAnalysis.analyzedAt).toLocaleString('id-ID', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-white">
                          Ringkasan Eksekutif Kinerja
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                          {activeAnalysis.ringkasanEksekutif}
                        </p>
                      </div>

                      {/* Score Badge */}
                      <div className="shrink-0 bg-white/10 backdrop-blur-xs border border-white/15 rounded-2xl p-4 min-w-[190px] text-center space-y-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-purple-200 block">
                          Skor Akhir Tertimbang
                        </span>
                        <div className="text-4xl font-black font-mono text-white tracking-tight">
                          {activeAnalysis.skorAkhirTertimbang}
                          <span className="text-sm font-semibold text-slate-300">/100</span>
                        </div>
                        <div className="pt-1">
                          <span
                            className={`inline-block px-3 py-1 rounded-full text-xs font-black border ${getPredikatBadgeStyle(
                              activeAnalysis.predikat
                            )}`}
                          >
                            {activeAnalysis.predikatLabel}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* RINCIAN 5 PERSONA PAKAR BESERTA BOBOTNYA */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-slate-900 uppercase tracking-wide">
                        Rincian Penilaian 5 Persona Pakar (Total Bobot 100%)
                      </h3>
                      {canManageAll && !activeAnalysis.syncedToGas && (
                        <button
                          onClick={() => handleSyncToGAS(true)}
                          disabled={syncingGas}
                          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                        >
                          <CloudUpload className="w-3.5 h-3.5" />
                          <span>Simpan Guru Ini ke Spreadsheet</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                      {activeAnalysis.pakar.map((expert) => {
                        const meta = EXPERT_META[expert.id] || EXPERT_META.pedagogik;
                        const IconComp = meta.icon;
                        return (
                          <div
                            key={expert.id}
                            className={`rounded-2xl border p-4 bg-white shadow-xs space-y-3 ${meta.borderCls} ${
                              expert.id === 'pedagogik' ? 'md:col-span-2' : ''
                            }`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeCls}`}
                                >
                                  <IconComp className="w-4 h-4" />
                                </div>
                                <div>
                                  <h4 className="text-xs sm:text-sm font-black text-slate-900">
                                    {expert.nama}
                                  </h4>
                                  <div className="flex items-center gap-2 mt-0.5">
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${meta.badgeCls}`}
                                    >
                                      Bobot {expert.bobot}%
                                    </span>
                                    <span className="text-[11px] font-semibold text-slate-500">
                                      Kontribusi:{' '}
                                      <strong className="font-mono text-slate-800">
                                        +{expert.kontribusi}
                                      </strong>
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <span className="text-xl font-black font-mono text-slate-900">
                                  {expert.skor}
                                </span>
                                <span className="text-[10px] text-slate-400 block">/ 100</span>
                              </div>
                            </div>

                            {/* Progress Bar */}
                            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-500 ${meta.barCls}`}
                                style={{ width: `${Math.min(100, Math.max(0, expert.skor))}%` }}
                              />
                            </div>

                            <p className="text-xs text-slate-700 leading-relaxed">
                              {expert.analisis}
                            </p>

                            {expert.poinKunci && (
                              <div className={`p-2.5 rounded-xl text-[11px] ${meta.bgCls}`}>
                                <span className="font-bold text-slate-800">Fokus Penguatan: </span>
                                <span className="text-slate-700">{expert.poinKunci}</span>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* RINGKASAN KEKUATAN, AREA PERBAIKAN & REKOMENDASI */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Kekuatan Utama */}
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <h4 className="text-xs font-black uppercase tracking-wide">
                          Kekuatan Utama
                        </h4>
                      </div>
                      <ol className="space-y-2 text-xs text-emerald-950">
                        {activeAnalysis.kekuatanUtama.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-4 shrink-0 text-right text-emerald-700 font-bold tabular-nums leading-relaxed">
                              {idx + 1}.
                            </span>
                            <span className="leading-relaxed flex-1">{cleanListItem(item)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Area Perbaikan Prioritas */}
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-amber-900">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                        <h4 className="text-xs font-black uppercase tracking-wide">
                          Area Perbaikan Prioritas
                        </h4>
                      </div>
                      <ol className="space-y-2 text-xs text-amber-950">
                        {activeAnalysis.areaPerbaikan.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-4 shrink-0 text-right text-amber-700 font-bold tabular-nums leading-relaxed">
                              {idx + 1}.
                            </span>
                            <span className="leading-relaxed flex-1">{cleanListItem(item)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* Rekomendasi Tindak Lanjut */}
                    <div className="rounded-2xl border border-purple-200 bg-purple-50/50 p-4 space-y-2.5">
                      <div className="flex items-center gap-2 text-purple-900">
                        <ArrowUpRight className="w-4 h-4 text-purple-600 shrink-0" />
                        <h4 className="text-xs font-black uppercase tracking-wide">
                          Rekomendasi Tindak Lanjut
                        </h4>
                      </div>
                      <ol className="space-y-2 text-xs text-purple-950">
                        {activeAnalysis.rekomendasiTindakLanjut.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="w-4 shrink-0 text-right text-purple-700 font-bold tabular-nums leading-relaxed">
                              {idx + 1}.
                            </span>
                            <span className="leading-relaxed flex-1">{cleanListItem(item)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                </div>
              ) : (
                /* EMPTY STATE SEBELUM ANALISIS DIJALANKAN */
                <div className="bg-white rounded-3xl border border-dashed border-purple-300 p-8 sm:p-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center mx-auto">
                    <Sparkles className="w-7 h-7" />
                  </div>
                  <div className="max-w-lg mx-auto space-y-1.5">
                    <h3 className="text-base font-black text-slate-900">
                      Siap Menjalankan Analisis PKG (5 Pakar)
                    </h3>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Data Supervisi, Absensi, Rekap Ketidakhadiran 1 Tahun (beserta alasan),
                      Kegiatan Yayasan, Penilaian Rekan, Nilai Mapel (K7–K9), dan Rapor Diktendik
                      milik <strong>{activeTeacher.nama}</strong> sudah otomatis tertarik. Tambahkan
                      catatan observasi jika diperlukan, lalu klik tombol{' '}
                      <strong>Jalankan Analisis 5 Pakar</strong>.
                    </p>
                  </div>
                  <button
                    onClick={() => runSingleAnalysis(activeRapor)}
                    disabled={Boolean(analyzingNip)}
                    className="px-5 py-2.5 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-800 hover:to-indigo-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition inline-flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    {analyzingNip === activeTeacher.nip ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-amber-300" />
                    )}
                    <span>
                      {analyzingNip === activeTeacher.nip
                        ? 'Sedang Menganalisis...'
                        : 'Jalankan Analisis 5 Pakar Sekarang'}
                    </span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="p-10 bg-white rounded-3xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
              Pilih guru pada daftar di sebelah kiri untuk melihat data dan menjalankan Analisis PKG.
            </div>
          )}
        </div>
      </div>

      {/* MODAL INFORMASI CARA PERHITUNGAN POIN 5 PERSONA + KATEGORI */}
      {showFormulaModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm"
          onClick={() => setShowFormulaModal(false)}
        >
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200 p-5 sm:p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-black text-slate-900">
                    Cara Perhitungan Poin Penilaian 5 Persona &amp; Kategori
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Transparansi bobot evaluasi PKG SMPIT Pondok Duta termasuk poin Piket Penyambutan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1. Rumus Skor Akhir */}
            <div className="rounded-2xl bg-purple-50/70 border border-purple-200 p-4 space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-purple-800">
                1. Rumus Skor Akhir Tertimbang (Skala 0 – 100)
              </p>
              <p className="text-xs sm:text-[13px] font-mono font-bold text-purple-950 bg-white border border-purple-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed">
                Skor Akhir = (Pedagogik × 0,35) + (HRD × 0,25) + (Psikolog × 0,20) + (Karakter × 0,10) + (EdTech × 0,10)
              </p>
            </div>

            {/* 2. Rincian 5 Persona */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                2. Bobot &amp; Komponen 5 Persona (Dewan 5 Pakar)
              </p>
              <div className="grid grid-cols-1 gap-2 text-xs">
                <div className="p-3 rounded-xl border border-purple-200 bg-purple-50/30 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-purple-950">Pedagogik &amp; Desain Pembelajaran</p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      36 slot perangkat ajar, nilai &amp; catatan Supervisi KBM/Administrasi, serta Nilai Murni Rata-rata Ujian Mapel Kelas 7–9 (untuk Guru BK ditiadakan). Untuk Tendik/Non-Guru dinilai dari Supervisi Tugas (1a–1b).
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-purple-100 text-purple-800 font-black shrink-0">35%</span>
                </div>

                <div className="p-3 rounded-xl border border-blue-200 bg-blue-50/30 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-blue-950">HRD Pendidikan &amp; Manajemen Kinerja</p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Presensi &amp; kedisiplinan (2a–2e), <strong>Poin Piket Penyambutan</strong>, komitmen Kegiatan Yayasan (3a–3c), serta Ketidakhadiran 1 Tahun (Dinas Luar tidak mengurangi poin).
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-100 text-blue-800 font-black shrink-0">25%</span>
                </div>

                <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/30 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-rose-950">Psikolog Pendidikan &amp; Perkembangan Remaja</p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Pengelolaan emosi, empati, keamanan psikologis siswa, serta komunikasi terhadap pimpinan, siswa, orang tua, dan rekan sejawat (skor &amp; catatan penilaian sejawat/pimpinan).
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 font-black shrink-0">20%</span>
                </div>

                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/30 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-emerald-950">Karakter &amp; Nilai Islami (Tarbiyah)</p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Adab berpakaian islami, kepatuhan seragam, keteladanan akhlak, ketaatan amanah, dan integrasi nilai keislaman dalam keseharian sekolah.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-black shrink-0">10%</span>
                </div>

                <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/30 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-extrabold text-indigo-950">Praktisi Inovasi &amp; Teknologi Pendidikan (EdTech)</p>
                    <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
                      Pemanfaatan media ajar digital, kelengkapan portal perangkat ajar, konsistensi share e-flyer sekolah, dan kreativitas pembelajaran/layanan.
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-black shrink-0">10%</span>
                </div>
              </div>
            </div>

            {/* 3. Perhitungan Poin Piket Penyambutan */}
            <div className="rounded-2xl bg-sky-50/70 border border-sky-200 p-4 space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-sky-900">
                3. Cara Hitung Poin Piket Penyambutan (Masuk Dimensi HRD 25%)
              </p>
              <ul className="space-y-1.5 text-[11.5px] text-slate-700 leading-relaxed list-disc pl-5">
                <li>
                  <strong>05.00 – 06.50 WIB (Senin–Jumat):</strong> Tepat waktu → <strong className="text-emerald-700">100 poin/minggu</strong>. Tombol Hadir otomatis dikunci hingga hari Senin depan.
                </li>
                <li>
                  <strong>06.51 – 07.10 WIB (Senin–Jumat):</strong> Terlambat → <strong className="text-amber-700">70 poin/minggu</strong> jika tidak tergantikan. Tombol Hadir tetap dibuka pada hari kerja berikutnya di minggu yang sama sampai hadir tepat waktu (bila berhasil tepat waktu di minggu yang sama, poin minggu tersebut naik menjadi <strong>100</strong>).
                </li>
                <li>
                  <strong>07.11 – 04.59 WIB &amp; Sabtu–Minggu:</strong> Tombol Hadir dikunci.
                </li>
                <li>
                  <strong>Reset Setiap Senin:</strong> Tidak ada hari pengganti yang dibawa ke minggu berikutnya.
                </li>
                <li>
                  <strong>Rumus Poin Piket:</strong>{' '}
                  <span className="font-mono font-bold text-sky-950">Total Poin Mingguan ÷ Jumlah Minggu Tercatat</span>
                  {' '}(diperhitungkan sekitar 15–20% di dalam dimensi HRD &amp; Kedisiplinan Kerja bila data piket tersedia).
                </li>
              </ul>
            </div>

            {/* 4. Kategori / Predikat PKG */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                4. Kategori / Predikat Skor Akhir PKG
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-3 rounded-xl border border-emerald-300 bg-emerald-50">
                  <span className="text-lg font-black text-emerald-800 block">A</span>
                  <span className="text-[11px] font-bold text-emerald-900 font-mono block">91,0 – 100</span>
                  <span className="text-[10.5px] text-emerald-700 font-semibold">Amat Baik</span>
                </div>
                <div className="p-3 rounded-xl border border-blue-300 bg-blue-50">
                  <span className="text-lg font-black text-blue-800 block">B+</span>
                  <span className="text-[11px] font-bold text-blue-900 font-mono block">86,0 – 90,9</span>
                  <span className="text-[10.5px] text-blue-700 font-semibold">Baik Sekali</span>
                </div>
                <div className="p-3 rounded-xl border border-indigo-300 bg-indigo-50">
                  <span className="text-lg font-black text-indigo-800 block">B</span>
                  <span className="text-[11px] font-bold text-indigo-900 font-mono block">81,0 – 85,9</span>
                  <span className="text-[10.5px] text-indigo-700 font-semibold">Baik</span>
                </div>
                <div className="p-3 rounded-xl border border-amber-300 bg-amber-50">
                  <span className="text-lg font-black text-amber-800 block">C</span>
                  <span className="text-[11px] font-bold text-amber-900 font-mono block">&lt; 81,0</span>
                  <span className="text-[10.5px] text-amber-700 font-semibold">Perlu Pembinaan</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowFormulaModal(false)}
                className="px-5 py-2.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
