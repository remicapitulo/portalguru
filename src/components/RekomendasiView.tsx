import React, { useState, useMemo, useEffect } from 'react';
import {
  Sparkles,
  RefreshCw,
  Download,
  Plus,
  BookOpen,
  Briefcase,
  HeartHandshake,
  MoonStar,
  Cpu,
  CheckCircle2,
  AlertTriangle,
  Calendar,
  UserCheck,
  Target,
  Trash2,
  Loader2,
  Search,
  ArrowRight,
  ClipboardCheck,
  X,
  Save,
  GraduationCap,
  Lock,
  CloudUpload,
  Database,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { User, SchoolConfig, SemesterType } from '../types';
import { dbService } from '../db/storage';
import {
  penilaianService,
  AiPkgAnalysisRecord,
  PkgRecommendationProgram,
  PkgSchoolRecommendationPlan,
  RecommendationProgramType,
  RecommendationPriority,
  RecommendationStatus,
  DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
} from '../db/penilaianService';
import { isHeadmasterUser, isTendikOrOBRole, canAccessRekomendasi, isBKSubjectOrTeacher } from '../utils/roles';

interface RekomendasiViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  onOpenAnalisisPkg?: () => void;
  onOpenPenilaianSettings?: () => void;
}

const PAKAR_DIMENSIONS = [
  {
    id: 'pedagogik',
    nama: 'Pedagogik & Pembelajaran',
    shortName: 'Pedagogik',
    bobot: 35,
    icon: BookOpen,
    cardCls: 'border-purple-200 bg-purple-50/40',
    badgeCls: 'bg-purple-100 text-purple-800 border-purple-200',
    barCls: 'bg-purple-600',
    textCls: 'text-purple-700',
  },
  {
    id: 'hrd',
    nama: 'HRD & Kedisiplinan Kerja',
    shortName: 'HRD & Disiplin',
    bobot: 25,
    icon: Briefcase,
    cardCls: 'border-blue-200 bg-blue-50/40',
    badgeCls: 'bg-blue-100 text-blue-800 border-blue-200',
    barCls: 'bg-blue-600',
    textCls: 'text-blue-700',
  },
  {
    id: 'psikolog',
    nama: 'Psikolog Remaja & Relasi',
    shortName: 'Psikolog & Relasi',
    bobot: 20,
    icon: HeartHandshake,
    cardCls: 'border-rose-200 bg-rose-50/40',
    badgeCls: 'bg-rose-100 text-rose-800 border-rose-200',
    barCls: 'bg-rose-500',
    textCls: 'text-rose-700',
  },
  {
    id: 'karakter',
    nama: 'Karakter Islami & Keteladanan',
    shortName: 'Karakter Islami',
    bobot: 10,
    icon: MoonStar,
    cardCls: 'border-emerald-200 bg-emerald-50/40',
    badgeCls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    barCls: 'bg-emerald-600',
    textCls: 'text-emerald-700',
  },
  {
    id: 'edtech',
    nama: 'Inovasi & Literasi Digital',
    shortName: 'Inovasi & EdTech',
    bobot: 10,
    icon: Cpu,
    cardCls: 'border-amber-200 bg-amber-50/40',
    badgeCls: 'bg-amber-100 text-amber-800 border-amber-200',
    barCls: 'bg-amber-500',
    textCls: 'text-amber-700',
  },
] as const;

const PROGRAM_TYPES: RecommendationProgramType[] = [
  'Seminar',
  'Workshop',
  'Pelatihan / IHT',
  'Coaching / Mentoring',
  'Supervisi Kolaboratif',
  'Program Karakter',
];

const PRIORITY_STYLES: Record<RecommendationPriority, string> = {
  Tinggi: 'bg-rose-100 text-rose-800 border-rose-200',
  Sedang: 'bg-amber-100 text-amber-800 border-amber-200',
  Pengayaan: 'bg-sky-100 text-sky-800 border-sky-200',
};

const TYPE_STYLES: Record<RecommendationProgramType, string> = {
  Seminar: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Workshop: 'bg-purple-100 text-purple-800 border-purple-200',
  'Pelatihan / IHT': 'bg-teal-100 text-teal-800 border-teal-200',
  'Coaching / Mentoring': 'bg-rose-100 text-rose-800 border-rose-200',
  'Supervisi Kolaboratif': 'bg-blue-100 text-blue-800 border-blue-200',
  'Program Karakter': 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

const STATUS_STYLES: Record<RecommendationStatus, string> = {
  Direncanakan: 'bg-slate-100 text-slate-700 border-slate-300',
  Dijadwalkan: 'bg-amber-100 text-amber-800 border-amber-300',
  Terlaksana: 'bg-emerald-100 text-emerald-800 border-emerald-300',
};

const FOCUS_QUICK_PROMPTS = [
  'Prioritaskan pelatihan pedagogik pembelajaran berdiferensiasi dan asesmen formatif',
  'Fokus penguatan literasi digital, pemanfaatan AI pembelajaran, dan media interaktif',
  'Tingkatkan kedisiplinan kehadiran, komitmen tugas, dan keteladanan adab islami',
  'Sertakan program coaching intensif bagi guru dengan skor di bawah 83',
];

const cleanItemText = (raw: string): string =>
  String(raw || '')
    .replace(/^\s*(?:[•●▪◦\-*–—]+|\d+[.)])\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();

export const RekomendasiView: React.FC<RekomendasiViewProps> = ({
  currentUser,
  config,
  allTeachers,
  onOpenAnalisisPkg,
  onOpenPenilaianSettings,
}) => {
  const hasAccess = canAccessRekomendasi(currentUser, config);
  const activeGasUrl = config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;

  const yearOptions = useMemo(() => {
    const set = new Set<string>([config.academic_year || '2026/2027', '2025/2026', '2026/2027', '2027/2028']);
    penilaianService.getAllAiPkgAnalyses().forEach((item) => {
      if (item.tahun_ajaran) set.add(item.tahun_ajaran);
    });
    return Array.from(set).sort();
  }, [config.academic_year]);

  const [selectedTa, setSelectedTa] = useState<string>(config.academic_year || '2026/2027');
  const [selectedSemester, setSelectedSemester] = useState<'ALL' | 'Semester 1' | 'Semester 2'>('ALL');
  const [refreshTick, setRefreshTick] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSavingCloud, setIsSavingCloud] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [focusNotes, setFocusNotes] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [filterType, setFilterType] = useState<'ALL' | RecommendationProgramType>('ALL');
  const [filterPriority, setFilterPriority] = useState<'ALL' | RecommendationPriority>('ALL');
  const [teacherSearch, setTeacherSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteValue, setEditingNoteValue] = useState('');

  // Manual Add Program Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [manualJudul, setManualJudul] = useState('');
  const [manualJenis, setManualJenis] = useState<RecommendationProgramType>('Workshop');
  const [manualPrioritas, setManualPrioritas] = useState<RecommendationPriority>('Tinggi');
  const [manualDimensi, setManualDimensi] = useState('Pedagogik & Pembelajaran');
  const [manualLatarBelakang, setManualLatarBelakang] = useState('');
  const [manualMateriText, setManualMateriText] = useState('');
  const [manualSasaranText, setManualSasaranText] = useState('Seluruh Dewan Guru');
  const [manualNarasumber, setManualNarasumber] = useState('');
  const [manualJadwal, setManualJadwal] = useState('');
  const [manualIndikator, setManualIndikator] = useState('');

  // Active educators (exclude Kepsek, Admin bot, Tendik/OB)
  const activeEducators = useMemo(() => {
    return allTeachers.filter((t) => {
      const nipLower = (t.nip || '').trim().toLowerCase();
      if (!nipLower || nipLower === 'admin') return false;
      if (isHeadmasterUser(t, config) || penilaianService.isHeadmaster(t, config)) return false;
      if (isTendikOrOBRole(t)) return false;
      return true;
    });
  }, [allTeachers, config]);

  const headmasterNips = useMemo(() => {
    return new Set(
      allTeachers
        .filter((t) => isHeadmasterUser(t, config) || penilaianService.isHeadmaster(t, config))
        .map((t) => t.nip.trim().toLowerCase())
    );
  }, [allTeachers, config]);

  // Aggregate AI PKG records for selected TA & Semester (deduplicated per NIP when ALL)
  const evaluatedRecords = useMemo<AiPkgAnalysisRecord[]>(() => {
    const raw = penilaianService.getAllAiPkgAnalyses(
      selectedTa,
      selectedSemester === 'ALL' ? undefined : selectedSemester
    );

    const byNip = new Map<string, AiPkgAnalysisRecord>();
    for (const rec of raw) {
      const nipKey = (rec.nip || '').trim().toLowerCase();
      if (!nipKey || nipKey === 'admin' || headmasterNips.has(nipKey)) continue;
      if (rec.nama?.toLowerCase().includes('abu haripin')) continue;

      const existing = byNip.get(nipKey);
      if (!existing) {
        byNip.set(nipKey, rec);
      } else {
        const prevTime = new Date(existing.analyzedAt || 0).getTime();
        const currTime = new Date(rec.analyzedAt || 0).getTime();
        if (currTime >= prevTime) {
          byNip.set(nipKey, rec);
        }
      }
    }

    return Array.from(byNip.values()).sort(
      (a, b) => Number(a.skorAkhirTertimbang || 0) - Number(b.skorAkhirTertimbang || 0)
    );
  }, [selectedTa, selectedSemester, refreshTick, headmasterNips]);

  // Calculate 5-Pakar dimension averages & below-target teachers (<83)
  const dimensionSummary = useMemo(() => {
    return PAKAR_DIMENSIONS.map((dim) => {
      let totalScore = 0;
      let count = 0;
      const belowTargetTeachers: string[] = [];

      for (const rec of evaluatedRecords) {
        const expert = rec.pakar?.find((p) => p.id === dim.id);
        const score = Number(expert?.skor || 0);
        if (score > 0) {
          totalScore += score;
          count += 1;
          if (score < 83) {
            belowTargetTeachers.push(`${rec.nama} (${score})`);
          }
        }
      }

      const avgScore = count > 0 ? Math.round((totalScore / count) * 10) / 10 : 0;
      return {
        ...dim,
        avgScore,
        evaluatedCount: count,
        belowTargetCount: belowTargetTeachers.length,
        belowTargetTeachers,
      };
    });
  }, [evaluatedRecords]);

  const schoolAvgPkg = useMemo(() => {
    if (evaluatedRecords.length === 0) return 0;
    const sum = evaluatedRecords.reduce((acc, r) => acc + Number(r.skorAkhirTertimbang || 0), 0);
    return Math.round((sum / evaluatedRecords.length) * 10) / 10;
  }, [evaluatedRecords]);

  // Saved plan for selected TA + Semester
  const semesterKey = selectedSemester === 'ALL' ? 'Semua Semester' : selectedSemester;
  const activePlan = useMemo<PkgSchoolRecommendationPlan | undefined>(() => {
    return penilaianService.getPkgRecommendationPlan(selectedTa, semesterKey);
  }, [selectedTa, semesterKey, refreshTick]);

  useEffect(() => {
    if (activePlan?.focusNotes && !focusNotes) {
      setFocusNotes(activePlan.focusNotes);
    }
  }, [activePlan]);

  const handleSyncData = async () => {
    if (!hasAccess) return;
    setIsSyncing(true);
    setFeedback(null);
    try {
      const result = await penilaianService.syncFromGAS(activeGasUrl, { force: true });
      setRefreshTick((t) => t + 1);
      if (result.success) {
        setFeedback({
          type: 'success',
          text: `Data Analisis 5 Pakar berhasil disinkronkan (${result.count} entri dari Spreadsheet).`,
        });
      } else {
        setFeedback({
          type: 'error',
          text: result.error || 'Gagal menyinkronkan data dari Google Spreadsheet.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Terjadi kendala saat menyinkronkan data.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGenerateRecommendation = async () => {
    if (!hasAccess) {
      setFeedback({
        type: 'error',
        text: 'Akses ditolak. Menu Rekomendasi hanya dapat diakses dan dikelola oleh Admin, Kepala Sekolah, atau Wakasek.',
      });
      return;
    }
    if (activeEducators.length === 0 && evaluatedRecords.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Belum ada data pendidik aktif maupun hasil Analisis PKG pada periode ini.',
      });
      return;
    }

    setIsGenerating(true);
    setFeedback(null);

    try {
      const targetSemesters: SemesterType[] =
        selectedSemester === 'ALL' ? ['Semester 1', 'Semester 2'] : [selectedSemester];

      let savedExtraNotesMap: Record<string, string> = {};
      try {
        const rawNotes = localStorage.getItem('portal_guru_ai_pkg_notes_v1');
        if (rawNotes) savedExtraNotesMap = JSON.parse(rawNotes) || {};
      } catch {
        savedExtraNotesMap = {};
      }

      const avgPositive = (nums: number[]): number => {
        const valid = nums.filter((n) => Number.isFinite(n) && n > 0);
        if (valid.length === 0) return 0;
        return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
      };

      const mergeNotes = (entries: Array<{ tag?: string; text?: string }>): string[] => {
        const seen = new Set<string>();
        const out: string[] = [];
        for (const entry of entries) {
          const cleaned = String(entry.text || '').replace(/\s+/g, ' ').trim();
          if (!cleaned || cleaned === '-') continue;
          const key = `${entry.tag || ''}::${cleaned.toLowerCase()}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(entry.tag ? `[${entry.tag}] ${cleaned}` : cleaned);
        }
        return out;
      };

      const liveEducators = activeEducators.map((t) => {
        const isBk = isBKSubjectOrTeacher(t);
        const perangkat = dbService.calculateTeacherProgress(t.nip);
        const nilaiMurid = isBk ? null : penilaianService.getPkgNilaiMuridSummary(t.nip, `ta:${selectedTa}`);
        const ketidakhadiran = penilaianService.getPkgKetidakhadiranSummary(t, `ta:${selectedTa}`);
        const piketPeriodKey =
          selectedSemester === 'ALL'
            ? `ta:${selectedTa}`
            : `sem:${selectedTa}:${selectedSemester === 'Semester 2' ? '2' : '1'}`;
        const piket = penilaianService.getPkgPiketSummary(t, piketPeriodKey);

        const semBundles = targetSemesters.map((sem) => ({
          sem,
          supRec: penilaianService.getSupervisi(t.nip, selectedTa, sem),
          absRec: penilaianService.getAbsensi(t.nip, selectedTa, sem),
          yayRec: penilaianService.getYayasan(t.nip, selectedTa, sem),
          peerReport: penilaianService.calculateTeacherReport(t, selectedTa, sem),
          rapor: penilaianService.calculateSingleRaporDiktendik(t, selectedTa, sem),
          aiRec: penilaianService.getAiPkgAnalysis(t.nip, selectedTa, sem),
        }));

        const supervisiKbm = avgPositive(semBundles.map((b) => b.rapor.supervisi.kbm));
        const supervisiAdm = avgPositive(semBundles.map((b) => b.rapor.supervisi.administrasi));
        const supervisiRata = avgPositive(semBundles.map((b) => b.rapor.supervisi.rataRata));
        const supervisiNotes = mergeNotes(
          semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: b.supRec?.catatan,
          }))
        );

        const absensiKehadiran = avgPositive(semBundles.map((b) => b.rapor.absensi.kehadiran));
        const absensiTerlambat = avgPositive(semBundles.map((b) => b.rapor.absensi.keterlambatan));
        const absensiPulang = avgPositive(semBundles.map((b) => b.rapor.absensi.kepulangan));
        const absensiDoa = avgPositive(semBundles.map((b) => b.rapor.absensi.doa_bersama));
        const absensiEflayer = avgPositive(semBundles.map((b) => b.rapor.absensi.share_eflayer));
        const absensiRata = avgPositive(semBundles.map((b) => b.rapor.absensi.rataRata));
        const absensiNotes = mergeNotes(
          semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: b.absRec?.catatan,
          }))
        );

        const yayasanMilad = avgPositive(semBundles.map((b) => b.rapor.yayasan.milad));
        const yayasanTalim = avgPositive(semBundles.map((b) => b.rapor.yayasan.talim));
        const yayasanSosial = avgPositive(semBundles.map((b) => b.rapor.yayasan.sosialisasi));
        const yayasanRata = avgPositive(semBundles.map((b) => b.rapor.yayasan.rataRata));
        const yayasanNotes = mergeNotes(
          semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: b.yayRec?.catatan,
          }))
        );

        const adabRata = avgPositive(semBundles.map((b) => b.rapor.adab.rataRata));
        const peerReviewCount = Math.max(...semBundles.map((b) => b.rapor.peerReviewCount || 0), 0);
        const peerNoteEntries: Array<{ tag?: string; text?: string }> = [];
        for (const b of semBundles) {
          const semPrefix = selectedSemester === 'ALL' ? `${b.sem} - ` : '';
          if (b.peerReport.headmasterReview?.catatan) {
            peerNoteEntries.push({
              tag: `${semPrefix}Pimpinan`,
              text: b.peerReport.headmasterReview.catatan,
            });
          }
          (b.peerReport.peerReviews || []).forEach((pr) => {
            if (pr.catatan) {
              peerNoteEntries.push({
                tag: `${semPrefix}Rekan`,
                text: pr.catatan,
              });
            }
          });
        }
        const peerNotes = mergeNotes(peerNoteEntries);

        const raporRata = avgPositive(semBundles.map((b) => b.rapor.rata_rata));
        const latestFilledRapor = [...semBundles].reverse().find((b) => b.rapor.rata_rata > 0)?.rapor || semBundles[0].rapor;
        const raporNotes = mergeNotes(
          semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: b.rapor.catatanYayasan,
          }))
        );

        const extraNotes = mergeNotes([
          ...semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: savedExtraNotesMap[`${selectedTa}__${b.sem}__${t.nip}`],
          })),
          ...semBundles.map((b) => ({
            tag: selectedSemester === 'ALL' ? b.sem : undefined,
            text: b.aiRec?.extraNotes,
          })),
        ]);

        return {
          nip: t.nip,
          nama: t.nama,
          mapel: t.mapel || 'Guru Mata Pelajaran',
          role: t.role || 'guru',
          isBK: isBk,
          perangkat: {
            percentage: perangkat?.percentage ?? 0,
            filledSlots: perangkat?.filledSlots ?? 0,
            totalSlots: perangkat?.totalSlots ?? 36,
            breakdown: perangkat?.breakdown ?? {},
          },
          supervisi: {
            kbm: supervisiKbm,
            administrasi: supervisiAdm,
            rataRata: supervisiRata,
            catatan: supervisiNotes.join(' | '),
          },
          absensi: {
            kehadiran: absensiKehadiran,
            keterlambatan: absensiTerlambat,
            kepulangan: absensiPulang,
            doa_bersama: absensiDoa,
            share_eflayer: absensiEflayer,
            rataRata: absensiRata,
            catatan: absensiNotes.join(' | '),
          },
          yayasan: {
            milad: yayasanMilad,
            talim: yayasanTalim,
            sosialisasi: yayasanSosial,
            rataRata: yayasanRata,
            catatan: yayasanNotes.join(' | '),
          },
          adab: {
            rataRata: adabRata,
            peerReviewCount,
            peerNotes,
          },
          nilaiMurid: isBk
            ? { isBK: true, catatanList: [] as string[] }
            : {
                isBK: false,
                overallRataRata: nilaiMurid?.overallRataRata ?? 0,
                filledCount: nilaiMurid?.filledCount ?? 0,
                firstHalfGrades: nilaiMurid?.firstHalfGrades ?? { k7: null, k8: null, k9: null, rataRata: 0 },
                secondHalfGrades: nilaiMurid?.secondHalfGrades ?? { k7: null, k8: null, k9: null, rataRata: 0 },
                mapelList: nilaiMurid?.mapelList ?? [],
                catatanList: nilaiMurid?.catatanList ?? [],
              },
          ketidakhadiran: {
            periodLabel: ketidakhadiran.periodLabel,
            totalRecords: ketidakhadiran.totalRecords,
            totalDays: ketidakhadiran.totalDays,
            nonTugasDays: ketidakhadiran.nonTugasDays,
            adaSuratCount: ketidakhadiran.adaSuratCount,
            tanpaSuratCount: ketidakhadiran.tanpaSuratCount,
            withInvalCount: ketidakhadiran.withInvalCount,
            byJenis: ketidakhadiran.byJenis,
            details: ketidakhadiran.details.slice(0, 20),
          },
          piket: {
            periodLabel: piket.periodLabel,
            totalSessions: piket.totalSessions,
            uniqueWeeks: piket.uniqueWeeks,
            completedWeeks: piket.completedWeeks,
            uncompletedLateWeeks: piket.uncompletedLateWeeks,
            onTimeCount: piket.onTimeCount,
            lebihAwalCount: piket.lebihAwalCount,
            tepatWaktuCount: piket.tepatWaktuCount,
            lateCount: piket.lateCount,
            onTimeRate: piket.onTimeRate,
            piketScore: piket.piketScore,
            recentDetails: piket.recentDetails.slice(0, 10),
          },
          rapor: {
            rata_rata: raporRata,
            kategori: raporRata > 0 ? latestFilledRapor.kategori : '-',
            catatan: raporNotes.join(' | '),
          },
          extraNotes: extraNotes.join(' | '),
        };
      });

      const teacherSummaries = evaluatedRecords.map((rec) => {
        const pakarScores: Record<string, number> = {};
        (rec.pakar || []).forEach((p) => {
          pakarScores[p.id] = Number(p.skor || 0);
        });
        return {
          nip: rec.nip,
          nama: rec.nama,
          mapel: rec.mapel || 'Guru',
          skorAkhirTertimbang: Number(rec.skorAkhirTertimbang || 0),
          predikat: rec.predikat || 'C',
          pakarScores,
          areaPerbaikan: (rec.areaPerbaikan || []).map(cleanItemText).filter(Boolean),
          rekomendasiTindakLanjut: (rec.rekomendasiTindakLanjut || []).map(cleanItemText).filter(Boolean),
        };
      });

      const response = await fetch('/api/pkg/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requester: currentUser
            ? {
                nip: currentUser.nip,
                nama: currentUser.nama,
                role: currentUser.role,
              }
            : null,
          schoolName: config.school_name || 'SMPIT Pondok Duta',
          academicYear: selectedTa,
          semester: semesterKey,
          totalActiveTeachers: activeEducators.length,
          focusNotes: focusNotes.trim(),
          dimensionAverages: dimensionSummary.map((d) => ({
            id: d.id,
            nama: d.nama,
            bobot: d.bobot,
            avgScore: d.avgScore,
            belowTargetCount: d.belowTargetCount,
            belowTargetTeachers: d.belowTargetTeachers,
          })),
          teacherSummaries,
          liveEducators,
        }),
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.success || !json.plan) {
        const rawErr = String(json?.error || `Gagal menyusun rekomendasi program dari Dewan 5 Pakar (HTTP ${response.status}).`);
        if (rawErr.includes('503') || rawErr.toLowerCase().includes('high demand') || rawErr.toLowerCase().includes('unavailable')) {
          throw new Error('Server AI sedang mengalami lonjakan permintaan sementara (503). Silakan tunggu beberapa detik lalu klik Susun Ulang Rekomendasi.');
        }
        throw new Error(rawErr);
      }

      const cloudSave = await penilaianService.savePkgRecommendationPlanToGAS(
        json.plan,
        activeGasUrl,
        currentUser?.nama || 'Admin'
      );
      setRefreshTick((t) => t + 1);
      setFeedback({
        type: 'success',
        text: cloudSave.success
          ? `Berhasil menyusun ${json.plan.programRekomendasi?.length || 0} program tindak lanjut dari 5 pakar (mencakup ${liveEducators.length} pendidik aktif) dan menyimpannya ke Sheet "Rekomendasi_PKG" di Google Spreadsheet.`
          : `Berhasil menyusun ${json.plan.programRekomendasi?.length || 0} program tindak lanjut (tersimpan lokal; sinkronisasi sheet belum berhasil).`,
      });
    } catch (err: any) {
      const msg = String(err?.message || 'Terjadi kesalahan saat menyusun rekomendasi 5 pakar.');
      setFeedback({
        type: 'error',
        text:
          msg.includes('503') || msg.toLowerCase().includes('high demand') || msg.toLowerCase().includes('unavailable')
            ? 'Server AI sedang mengalami lonjakan permintaan sementara (503). Silakan tunggu beberapa detik lalu coba lagi.'
            : msg,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const syncPlanToSheetInBackground = (plan?: PkgSchoolRecommendationPlan) => {
    if (!plan || !hasAccess) return;
    penilaianService
      .savePkgRecommendationPlanToGAS(plan, activeGasUrl, currentUser?.nama || 'Admin')
      .then(() => setRefreshTick((t) => t + 1))
      .catch(() => {});
  };

  const handleManualCloudSave = async () => {
    if (!hasAccess || !activePlan) return;
    setIsSavingCloud(true);
    setFeedback(null);
    try {
      const res = await penilaianService.savePkgRecommendationPlanToGAS(
        activePlan,
        activeGasUrl,
        currentUser?.nama || 'Admin'
      );
      setRefreshTick((t) => t + 1);
      setFeedback({
        type: res.success ? 'success' : 'error',
        text: res.message,
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal menyimpan rekomendasi ke Google Spreadsheet.',
      });
    } finally {
      setIsSavingCloud(false);
    }
  };

  const handleStatusChange = (programId: string, newStatus: RecommendationStatus) => {
    if (!hasAccess) return;
    const updated = penilaianService.updatePkgRecommendationProgram(selectedTa, semesterKey, programId, {
      status: newStatus,
    });
    setRefreshTick((t) => t + 1);
    syncPlanToSheetInBackground(updated);
  };

  const handleSaveProgramNote = (programId: string) => {
    if (!hasAccess) return;
    const updated = penilaianService.updatePkgRecommendationProgram(selectedTa, semesterKey, programId, {
      catatanTindakLanjut: editingNoteValue.trim(),
    });
    setEditingNoteId(null);
    setEditingNoteValue('');
    setRefreshTick((t) => t + 1);
    syncPlanToSheetInBackground(updated);
  };

  const handleDeleteProgram = (programId: string) => {
    if (!hasAccess) return;
    const updated = penilaianService.deletePkgRecommendationProgram(selectedTa, semesterKey, programId);
    setConfirmDeleteId(null);
    setRefreshTick((t) => t + 1);
    syncPlanToSheetInBackground(updated);
  };

  const handleAddManualProgram = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAccess) return;
    if (!manualJudul.trim()) return;

    const materiList = manualMateriText
      .split('\n')
      .map((s) => cleanItemText(s))
      .filter(Boolean);
    const sasaranList = manualSasaranText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const updated = penilaianService.addManualPkgRecommendationProgram(
      selectedTa,
      semesterKey,
      {
        judul: manualJudul.trim(),
        jenis: manualJenis,
        prioritas: manualPrioritas,
        dimensiTerkait: manualDimensi.trim() || 'Pengembangan Pendidik',
        latarBelakang:
          manualLatarBelakang.trim() ||
          `Program tindak lanjut peningkatan kapasitas pendidik untuk TA ${selectedTa}.`,
        materiUtama: materiList.length > 0 ? materiList : ['Penguatan materi inti & praktik implementasi'],
        sasaranGuru: sasaranList.length > 0 ? sasaranList : ['Seluruh Dewan Guru'],
        narasumberSaran: manualNarasumber.trim() || 'Tim Kurikulum / Narasumber Ahli',
        jadwalSaran: manualJadwal.trim() || 'Semester Berjalan',
        indikatorKeberhasilan:
          manualIndikator.trim() || 'Peningkatan kompetensi dan skor PKG guru peserta',
        status: 'Direncanakan',
        catatanTindakLanjut: currentUser ? `Ditambahkan oleh ${currentUser.nama}` : '',
      },
      {
        totalTeachersEvaluated: evaluatedRecords.length,
        avgTotalScore: schoolAvgPkg,
        dimensionAverages: dimensionSummary.map((d) => ({
          id: d.id,
          nama: d.nama,
          bobot: d.bobot,
          avgScore: d.avgScore,
        })),
      }
    );

    setManualJudul('');
    setManualLatarBelakang('');
    setManualMateriText('');
    setManualSasaranText('Seluruh Dewan Guru');
    setManualNarasumber('');
    setManualJadwal('');
    setManualIndikator('');
    setShowAddModal(false);
    setRefreshTick((t) => t + 1);
    syncPlanToSheetInBackground(updated);
    setFeedback({
      type: 'success',
      text: 'Program tindak lanjut manual berhasil ditambahkan dan dikirim ke Sheet "Rekomendasi_PKG".',
    });
  };

  const filteredPrograms = useMemo<PkgRecommendationProgram[]>(() => {
    const list = activePlan?.programRekomendasi || [];
    return list.filter((p) => {
      if (filterType !== 'ALL' && p.jenis !== filterType) return false;
      if (filterPriority !== 'ALL' && p.prioritas !== filterPriority) return false;
      return true;
    });
  }, [activePlan, filterType, filterPriority]);

  const statusCounts = useMemo(() => {
    const list = activePlan?.programRekomendasi || [];
    return {
      total: list.length,
      direncanakan: list.filter((p) => p.status === 'Direncanakan').length,
      dijadwalkan: list.filter((p) => p.status === 'Dijadwalkan').length,
      terlaksana: list.filter((p) => p.status === 'Terlaksana').length,
    };
  }, [activePlan]);

  const filteredTeacherRows = useMemo(() => {
    const q = teacherSearch.trim().toLowerCase();
    return evaluatedRecords.filter((rec) => {
      if (!q) return true;
      return (
        rec.nama.toLowerCase().includes(q) ||
        (rec.mapel || '').toLowerCase().includes(q) ||
        rec.nip.toLowerCase().includes(q)
      );
    });
  }, [evaluatedRecords, teacherSearch]);

  const handleDownloadPDF = () => {
    if (!hasAccess) return;
    if (!activePlan || activePlan.programRekomendasi.length === 0) return;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    // KOP SURAT RESMI
    if (config.school_logo_url) {
      try {
        doc.addImage(config.school_logo_url, 'PNG', (pageWidth - 14) / 2, 7, 14, 14);
      } catch {
        // Ignore CORS image issue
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
    doc.text((config.school_name || 'SMPIT PONDOK DUTA').toUpperCase(), pageWidth / 2, startTextY + 5.5, {
      align: 'center',
    });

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

    // JUDUL
    const titleY = lineY + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text('REKOMENDASI PROGRAM PENGEMBANGAN KAPASITAS GURU', pageWidth / 2, titleY, {
      align: 'center',
    });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Berdasarkan Agregasi Evaluasi Dewan 5 Pakar PKG  •  TA ${selectedTa} (${semesterKey})`,
      pageWidth / 2,
      titleY + 4.5,
      { align: 'center' }
    );

    // RINGKASAN STRATEGIS
    let curY = titleY + 10;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 58, 138);
    doc.text('RINGKASAN STRATEGIS DEWAN 5 PAKAR:', 14, curY);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    const stratLines = doc.splitTextToSize(activePlan.ringkasanStrategis || '-', pageWidth - 28);
    doc.text(stratLines, 14, curY + 4.2);
    curY += 4.2 + stratLines.length * 3.6 + 3;

    // TABEL RATA-RATA 5 DIMENSI
    autoTable(doc, {
      head: [['Dimensi Pakar', 'Bobot', 'Rata-rata Sekolah', 'Guru Perlu Penguatan (<83)']],
      body: dimensionSummary.map((d) => [
        d.nama,
        `${d.bobot}%`,
        `${d.avgScore} / 100`,
        d.belowTargetCount > 0 ? `${d.belowTargetCount} guru (${d.belowTargetTeachers.join(', ')})` : '0 guru (Optimal)',
      ]),
      startY: curY,
      theme: 'grid',
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: 255,
        fontStyle: 'bold',
      },
      margin: { left: 14, right: 14 },
    });

    const afterDimY = ((doc as any).lastAutoTable?.finalY || curY + 25) + 5;

    // TABEL PROGRAM TINDAK LANJUT
    autoTable(doc, {
      head: [['No', 'Program & Jenis Kegiatan', 'Sasaran & Jadwal', 'Materi Utama & Indikator', 'Status']],
      body: activePlan.programRekomendasi.map((p, i) => [
        i + 1,
        `${p.judul}\n[${p.jenis} • Prioritas ${p.prioritas}]\nDimensi: ${p.dimensiTerkait}`,
        `Sasaran: ${p.sasaranGuru.join(', ')}\nJadwal: ${p.jadwalSaran}\nNarasumber: ${p.narasumberSaran}`,
        `Materi:\n${p.materiUtama.map((m, mi) => `${mi + 1}. ${cleanItemText(m)}`).join('\n')}\n\nIndikator: ${p.indikatorKeberhasilan}${p.catatanTindakLanjut ? `\nCatatan: ${p.catatanTindakLanjut}` : ''}`,
        p.status,
      ]),
      startY: afterDimY,
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 2.2,
        lineColor: [203, 213, 225],
        lineWidth: 0.15,
        valign: 'top',
      },
      headStyles: {
        fillColor: [88, 28, 135],
        textColor: 255,
        fontStyle: 'bold',
      },
      columnStyles: {
        0: { cellWidth: 8, halign: 'center' },
        1: { cellWidth: 44 },
        2: { cellWidth: 42 },
        3: { cellWidth: 68 },
        4: { cellWidth: 20, halign: 'center' },
      },
      margin: { left: 14, right: 14 },
    });

    // TANDA TANGAN KEPALA SEKOLAH
    const finalY = (doc as any).lastAutoTable?.finalY || afterDimY + 40;
    let sigY = finalY + 8;
    if (sigY + 34 > pageHeight - 10) {
      doc.addPage();
      sigY = 20;
    }

    const sigX = pageWidth - 72;
    const todayStr = new Date().toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`Depok, ${todayStr}`, sigX, sigY);
    doc.text('Mengetahui,', sigX, sigY + 4.5);
    doc.text('Kepala Sekolah,', sigX, sigY + 9);

    doc.setFont('helvetica', 'bold');
    doc.text(config.headmaster || 'Abu Haripin, M.Pd', sigX, sigY + 25);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(`NIP/NIK. ${config.headmaster_nip || config.headmaster_nik || '03.13.01.13'}`, sigX, sigY + 29);

    doc.save(`Rekomendasi_Pengembangan_Guru_TA_${selectedTa.replace(/\//g, '-')}.pdf`);
  };

  if (!hasAccess) {
    return (
      <div className="max-w-2xl mx-auto mt-10 bg-white rounded-3xl border border-rose-200 shadow-sm p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="w-7 h-7" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-black text-slate-900">Akses Terbatas</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Menu <strong>Rekomendasi</strong> hanya dapat dilihat dan dikelola oleh{' '}
            <strong>Administrator, Kepala Sekolah, atau Wakasek</strong>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300">
      {/* Hero Header */}
      <section className="rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 sm:p-7 shadow-xl border border-indigo-500/20 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-64 h-64 rounded-full bg-amber-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 max-w-2xl min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>Tindak Lanjut Evaluasi Dewan 5 Pakar PKG</span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/20 text-slate-200 text-[11px] font-bold">
                  <Lock className="w-3 h-3 text-emerald-300 shrink-0" />
                  <span>Khusus Admin / Kepsek / Wakasek</span>
                </div>
              </div>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
                Rekomendasi
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Agregasi menyeluruh hasil penilaian 5 pakar terhadap seluruh guru untuk merumuskan program
                tindak lanjut konkret seperti seminar, workshop, pelatihan/IHT, dan coaching.
              </p>
            </div>

            {/* Period Selectors */}
            <div className="flex items-center gap-2 shrink-0 self-start lg:pt-1">
              <select
                value={selectedTa}
                onChange={(e) => setSelectedTa(e.target.value)}
                aria-label="Pilih Tahun Ajaran"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-bold text-white outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer whitespace-nowrap"
              >
                {yearOptions.map((ta) => (
                  <option key={ta} value={ta} className="text-slate-900">
                    TA {ta}
                  </option>
                ))}
              </select>

              <select
                value={selectedSemester}
                onChange={(e) => setSelectedSemester(e.target.value as 'ALL' | 'Semester 1' | 'Semester 2')}
                aria-label="Pilih Cakupan Semester"
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-xs font-bold text-white outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer whitespace-nowrap"
              >
                <option value="ALL" className="text-slate-900">
                  Semua Semester
                </option>
                <option value="Semester 1" className="text-slate-900">
                  Semester 1
                </option>
                <option value="Semester 2" className="text-slate-900">
                  Semester 2
                </option>
              </select>
            </div>
          </div>

          <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2.5">
            {/* Utility Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {onOpenPenilaianSettings && (
                <button
                  type="button"
                  onClick={onOpenPenilaianSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition cursor-pointer whitespace-nowrap"
                  title="Buka Pengaturan Spreadsheet & Kode GAS Penilaian"
                >
                  <Database className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>Database Sheet</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleSyncData}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-bold text-white transition disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Data'}</span>
              </button>
            </div>

            {/* Primary Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {activePlan && (
                <button
                  type="button"
                  onClick={handleManualCloudSave}
                  disabled={isSavingCloud}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold shadow-md transition disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  title="Simpan ulang rencana rekomendasi ke database"
                >
                  {isSavingCloud ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{isSavingCloud ? 'Menyimpan...' : 'Simpan ke Sheet'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold shadow-md transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Tambah Manual</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPDF}
                disabled={!activePlan || activePlan.programRekomendasi.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-bold shadow-md transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                <span>Unduh PDF</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-start gap-3 p-4 rounded-2xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
          )}
          <div className="flex-1">{feedback.text}</div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-700"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Ringkasan Cakupan & 5 Dimensi Pakar */}
      <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              Peta Capaian 5 Dimensi Pakar Sekolah
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Agregasi nilai seluruh guru teranalisis pada TA {selectedTa} ({semesterKey}) sebagai landasan program tindak lanjut.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="px-3.5 py-2 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs">
              <span className="text-indigo-600 font-semibold">Cakupan Guru: </span>
              <span className="font-black text-indigo-950">
                {evaluatedRecords.length} / {activeEducators.length || evaluatedRecords.length} Guru
              </span>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-purple-50 border border-purple-200 text-xs">
              <span className="text-purple-600 font-semibold">Rata-rata PKG: </span>
              <span className="font-black text-purple-950">{schoolAvgPkg || '-'}</span>
            </div>
            <div className="px-3.5 py-2 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs">
              <span className="text-emerald-600 font-semibold">Program Aktif: </span>
              <span className="font-black text-emerald-950">{statusCounts.total} Kegiatan</span>
            </div>
          </div>
        </div>

        {evaluatedRecords.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div className="space-y-1 max-w-lg mx-auto">
              <h3 className="text-sm font-black text-slate-900">
                Belum Ada Riwayat Skor 5 Pakar Tersimpan pada TA {selectedTa} ({semesterKey})
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Anda tetap dapat langsung menyusun Rekomendasi 5 Pakar di bawah berdasarkan data portal terkini (Perangkat, Supervisi, Nilai Mapel, Absensi, Yayasan, Penilaian Rekan, &amp; Ketidakhadiran) dari {activeEducators.length} pendidik aktif, atau jalankan Analisis PKG individual terlebih dahulu.
              </p>
            </div>
            {onOpenAnalisisPkg && (
              <button
                type="button"
                onClick={onOpenAnalisisPkg}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
              >
                <span>Buka Analisis PKG (5 Pakar)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            {dimensionSummary.map((dim) => {
              const IconComp = dim.icon;
              const isNeedsFocus = dim.avgScore > 0 && dim.avgScore < 85;
              return (
                <div
                  key={dim.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 ${dim.cardCls}`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-bold border ${dim.badgeCls}`}>
                        <IconComp className="w-3.5 h-3.5" />
                        <span>{dim.bobot}%</span>
                      </span>
                      {isNeedsFocus && (
                        <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">
                          Prioritas
                        </span>
                      )}
                    </div>
                    <h3 className="text-xs font-black text-slate-900 leading-snug">
                      {dim.nama}
                    </h3>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between">
                      <span className={`text-2xl font-black ${dim.textCls}`}>
                        {dim.avgScore || '-'}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500">/ 100</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden border border-slate-200/70">
                      <div
                        className={`h-full rounded-full ${dim.barCls} transition-all duration-500`}
                        style={{ width: `${Math.min(100, Math.max(0, dim.avgScore))}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug">
                      {dim.belowTargetCount > 0 ? (
                        <span className="font-semibold text-rose-700">
                          {dim.belowTargetCount} guru di bawah 83
                        </span>
                      ) : (
                        <span className="font-semibold text-emerald-700">
                          Semua guru ≥ 83
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Panel Generate Rekomendasi 5 Pakar */}
      <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Susun Rekomendasi Tindak Lanjut 5 Pakar</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tambahkan arahan kebijakan Kepala Sekolah/Wakasek agar program seminar, workshop, atau pelatihan tepat sasaran.
            </p>
          </div>
          <button
            type="button"
            onClick={handleGenerateRecommendation}
            disabled={isGenerating || (activeEducators.length === 0 && evaluatedRecords.length === 0)}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-xs font-extrabold shadow-lg shadow-indigo-500/25 transition disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Menyusun Rekomendasi 5 Pakar...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>{activePlan ? 'Susun Ulang Rekomendasi 5 Pakar' : 'Susun Rekomendasi 5 Pakar'}</span>
              </>
            )}
          </button>
        </div>

        <div className="space-y-2.5">
          <textarea
            value={focusNotes}
            onChange={(e) => setFocusNotes(e.target.value)}
            rows={2}
            placeholder="Contoh: Prioritaskan pelatihan pembelajaran berdiferensiasi di Semester Genap, coaching guru dengan nilai mapel di bawah KKM, dan penguatan adab keteladanan..."
            className="w-full rounded-2xl border border-slate-200 bg-slate-50/70 focus:bg-white px-4 py-3 text-xs sm:text-sm text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
          />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500">Fokus cepat:</span>
            {FOCUS_QUICK_PROMPTS.map((promptText) => (
              <button
                key={promptText}
                type="button"
                onClick={() =>
                  setFocusNotes((prev) => (prev.trim() ? `${prev.trim()}. ${promptText}` : promptText))
                }
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 text-[11px] font-medium text-slate-700 border border-slate-200 transition cursor-pointer text-left"
              >
                + {promptText}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Hasil Ringkasan Strategis & Daftar Program Rekomendasi */}
      {activePlan && (
        <section className="space-y-5">
          {/* Strategic Summary Card */}
          <div className="rounded-3xl bg-gradient-to-br from-indigo-50 via-white to-amber-50/50 border border-indigo-200/80 p-5 sm:p-6 shadow-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-black text-indigo-800 uppercase tracking-wider">
                <ClipboardCheck className="w-4 h-4 text-indigo-600" />
                <span>Kesimpulan Strategis Dewan 5 Pakar</span>
              </div>
              <span className="text-[11px] text-slate-500 font-medium">
                Disusun pada{' '}
                {new Date(activePlan.generatedAt).toLocaleDateString('id-ID', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <p className="text-sm text-slate-800 leading-relaxed">{activePlan.ringkasanStrategis}</p>
          </div>

          {/* Filter & Status Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={filterType}
                onChange={(e) => setFilterType(e.target.value as 'ALL' | RecommendationProgramType)}
                aria-label="Filter Jenis Kegiatan"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">Semua Jenis Kegiatan ({activePlan.programRekomendasi.length})</option>
                {PROGRAM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>

              <select
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value as 'ALL' | RecommendationPriority)}
                aria-label="Filter Prioritas"
                className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="ALL">Semua Prioritas</option>
                <option value="Tinggi">Prioritas Tinggi</option>
                <option value="Sedang">Prioritas Sedang</option>
                <option value="Pengayaan">Pengayaan</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200">
                Direncanakan: {statusCounts.direncanakan}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                Dijadwalkan: {statusCounts.dijadwalkan}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                Terlaksana: {statusCounts.terlaksana}
              </span>
            </div>
          </div>

          {/* Program Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredPrograms.map((prog, idx) => (
              <article
                key={prog.id}
                className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-indigo-300 transition"
              >
                <div className="space-y-4">
                  {/* Top Badges & Status */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-black">
                        #{idx + 1}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          TYPE_STYLES[prog.jenis] || TYPE_STYLES.Workshop
                        }`}
                      >
                        {prog.jenis}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                          PRIORITY_STYLES[prog.prioritas] || PRIORITY_STYLES.Sedang
                        }`}
                      >
                        Prioritas {prog.prioritas}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <select
                        value={prog.status}
                        onChange={(e) =>
                          handleStatusChange(prog.id, e.target.value as RecommendationStatus)
                        }
                        aria-label={`Status program ${prog.judul}`}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border outline-none cursor-pointer ${
                          STATUS_STYLES[prog.status] || STATUS_STYLES.Direncanakan
                        }`}
                      >
                        <option value="Direncanakan">Direncanakan</option>
                        <option value="Dijadwalkan">Dijadwalkan</option>
                        <option value="Terlaksana">Terlaksana</option>
                      </select>

                      {confirmDeleteId === prog.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDeleteProgram(prog.id)}
                            className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(prog.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          title="Hapus program"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Title & Dimension */}
                  <div>
                    <h3 className="text-base font-black text-slate-900 leading-snug">{prog.judul}</h3>
                    <p className="text-xs font-semibold text-indigo-700 mt-1">
                      Fokus Dimensi: {prog.dimensiTerkait}
                    </p>
                  </div>

                  {/* Latar Belakang */}
                  <div className="rounded-2xl bg-slate-50 border border-slate-100 p-3.5 text-xs text-slate-700 leading-relaxed">
                    <span className="font-bold text-slate-900 block mb-1">Dasar Temuan Evaluasi:</span>
                    {prog.latarBelakang}
                  </div>

                  {/* Materi Utama */}
                  {prog.materiUtama && prog.materiUtama.length > 0 && (
                    <div className="space-y-1.5">
                      <span className="text-xs font-bold text-slate-800 block">
                        Materi / Agenda Kegiatan:
                      </span>
                      <ol className="space-y-1.5">
                        {prog.materiUtama.map((materi, mIdx) => (
                          <li key={mIdx} className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                            <span className="w-5 h-5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black flex items-center justify-center shrink-0 mt-0.5">
                              {mIdx + 1}
                            </span>
                            <span className="flex-1">{cleanItemText(materi)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  {/* Sasaran Guru */}
                  <div className="space-y-1.5">
                    <span className="text-xs font-bold text-slate-800 block">Sasaran Peserta:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {prog.sasaranGuru.map((guru, gIdx) => (
                        <span
                          key={gIdx}
                          className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200/80 text-[11px] font-semibold"
                        >
                          {guru}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Metadata Footer + Editable Follow-Up Notes */}
                <div className="border-t border-slate-100 pt-3.5 space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex items-start gap-2 text-slate-600">
                      <UserCheck className="w-4 h-4 text-purple-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-800 block text-[11px]">Narasumber / Fasilitator</span>
                        <span>{prog.narasumberSaran}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-slate-600">
                      <Calendar className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold text-slate-800 block text-[11px]">Saran Jadwal</span>
                        <span>{prog.jadwalSaran}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2 text-slate-600">
                    <Target className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold text-slate-800 block text-[11px]">Indikator Keberhasilan</span>
                      <span>{prog.indikatorKeberhasilan}</span>
                    </div>
                  </div>

                  {/* Catatan Realisasi / PIC */}
                  {editingNoteId === prog.id ? (
                    <div className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={editingNoteValue}
                        onChange={(e) => setEditingNoteValue(e.target.value)}
                        placeholder="Catatan realisasi, tanggal fix, atau PIC kegiatan..."
                        className="flex-1 px-3 py-1.5 rounded-xl border border-indigo-300 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveProgramNote(prog.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingNoteId(null)}
                        className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-xs font-bold cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <p className="text-[11px] text-slate-500 italic truncate">
                        {prog.catatanTindakLanjut
                          ? `Catatan Realisasi: ${prog.catatanTindakLanjut}`
                          : 'Belum ada catatan realisasi / PIC.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(prog.id);
                          setEditingNoteValue(prog.catatanTindakLanjut || '');
                        }}
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 shrink-0 cursor-pointer"
                      >
                        {prog.catatanTindakLanjut ? 'Edit Catatan' : '+ Catatan PIC'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Pemetaan Capaian Guru Teranalisis */}
      {evaluatedRecords.length > 0 && (
        <section className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Pemetaan Skor 5 Pakar Guru Teranalisis
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Diurutkan dari skor PKG terendah untuk memudahkan penentuan prioritas peserta pendampingan/pelatihan.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teacherSearch}
                onChange={(e) => setTeacherSearch(e.target.value)}
                placeholder="Cari nama guru atau mapel..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-black text-slate-500 uppercase tracking-wider bg-slate-50/70">
                  <th className="py-3 px-3">Guru & Mapel</th>
                  <th className="py-3 px-2.5 text-center">Pedagogik</th>
                  <th className="py-3 px-2.5 text-center">HRD</th>
                  <th className="py-3 px-2.5 text-center">Psikolog</th>
                  <th className="py-3 px-2.5 text-center">Karakter</th>
                  <th className="py-3 px-2.5 text-center">EdTech</th>
                  <th className="py-3 px-3 text-center">Skor PKG</th>
                  <th className="py-3 px-3">Dimensi Fokus Penguatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredTeacherRows.map((rec) => {
                  const getScore = (id: string) =>
                    Number(rec.pakar?.find((p) => p.id === id)?.skor || 0);
                  const sortedPakar = [...(rec.pakar || [])].sort(
                    (a, b) => Number(a.skor || 0) - Number(b.skor || 0)
                  );
                  const weakest = sortedPakar[0];

                  return (
                    <tr key={`${rec.nip}-${rec.semester}`} className="hover:bg-slate-50/80">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900">{rec.nama}</div>
                        <div className="text-[11px] text-slate-500">
                          {rec.mapel || 'Guru'} • {rec.semester}
                        </div>
                      </td>
                      {(['pedagogik', 'hrd', 'psikolog', 'karakter', 'edtech'] as const).map((dimId) => {
                        const s = getScore(dimId);
                        return (
                          <td key={dimId} className="py-3 px-2.5 text-center font-bold">
                            <span
                              className={`inline-block min-w-[36px] px-1.5 py-0.5 rounded-md ${
                                s > 0 && s < 83
                                  ? 'bg-rose-100 text-rose-800'
                                  : s >= 90
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {s || '-'}
                            </span>
                          </td>
                        );
                      })}
                      <td className="py-3 px-3 text-center">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-100 text-purple-900 font-black">
                          {rec.skorAkhirTertimbang} ({rec.predikat})
                        </span>
                      </td>
                      <td className="py-3 px-3 text-slate-700">
                        {weakest ? (
                          <span className="font-semibold">
                            {weakest.nama} ({weakest.skor})
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal Tambah Program Manual */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  Tambah Program Rekomendasi Manual
                </h3>
                <p className="text-xs text-slate-500">
                  Tambahkan agenda seminar, workshop, atau pelatihan khusus sekolah.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualProgram} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Judul Program / Kegiatan *</label>
                <input
                  type="text"
                  required
                  value={manualJudul}
                  onChange={(e) => setManualJudul(e.target.value)}
                  placeholder="Contoh: Workshop Penyusunan Modul Ajar Berdiferensiasi"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Jenis Kegiatan</label>
                  <select
                    value={manualJenis}
                    onChange={(e) => setManualJenis(e.target.value as RecommendationProgramType)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {PROGRAM_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Prioritas</label>
                  <select
                    value={manualPrioritas}
                    onChange={(e) => setManualPrioritas(e.target.value as RecommendationPriority)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="Tinggi">Tinggi</option>
                    <option value="Sedang">Sedang</option>
                    <option value="Pengayaan">Pengayaan</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Dimensi Pakar Terkait</label>
                <input
                  type="text"
                  value={manualDimensi}
                  onChange={(e) => setManualDimensi(e.target.value)}
                  placeholder="Pedagogik & Pembelajaran / HRD / EdTech"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Latar Belakang / Tujuan</label>
                <textarea
                  rows={2}
                  value={manualLatarBelakang}
                  onChange={(e) => setManualLatarBelakang(e.target.value)}
                  placeholder="Mengapa program ini perlu diselenggarakan berdasarkan evaluasi guru..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Materi Utama (satu poin per baris)
                </label>
                <textarea
                  rows={3}
                  value={manualMateriText}
                  onChange={(e) => setManualMateriText(e.target.value)}
                  placeholder={'Pemetaan kebutuhan belajar siswa\nPenyusunan asesmen formatif\nPraktik peer teaching'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500 resize-y"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Sasaran Guru (pisahkan dengan koma)
                </label>
                <input
                  type="text"
                  value={manualSasaranText}
                  onChange={(e) => setManualSasaranText(e.target.value)}
                  placeholder="Seluruh Dewan Guru atau nama guru tertentu"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Saran Narasumber</label>
                  <input
                    type="text"
                    value={manualNarasumber}
                    onChange={(e) => setManualNarasumber(e.target.value)}
                    placeholder="Pengawas Sekolah / Praktisi"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Rencana Jadwal</label>
                  <input
                    type="text"
                    value={manualJadwal}
                    onChange={(e) => setManualJadwal(e.target.value)}
                    placeholder="Awal Semester 2"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Indikator Keberhasilan</label>
                <input
                  type="text"
                  value={manualIndikator}
                  onChange={(e) => setManualIndikator(e.target.value)}
                  placeholder="Minimal 85% guru menghasilkan perangkat ajar tervalidasi"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-sm cursor-pointer"
                >
                  Simpan Program
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
