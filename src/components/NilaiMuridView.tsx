import React, { useState, useMemo, useEffect } from 'react';
import {
  BarChart3,
  Save,
  RefreshCw,
  Search,
  CalendarRange,
  CheckCircle2,
  AlertCircle,
  BookOpen,
  Edit3,
  Trash2,
  Settings,
  Info,
  Sparkles,
} from 'lucide-react';
import { User, SchoolConfig, NilaiRataMuridRecord } from '../types';
import {
  penilaianService,
  DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
} from '../db/penilaianService';
import { isAdminOrKepsek, isWakasekRole, isHeadmasterUser, isBKSubjectOrTeacher } from '../utils/roles';
import { DecimalScoreInput } from './penilaian/DecimalScoreInput';

const isSameNip = (a?: string | null, b?: string | null): boolean => {
  const clean = (v?: string | null) =>
    String(v || '')
      .replace(/^['"`\s]+/, '')
      .replace(/^T-|^USR-/i, '')
      .trim()
      .toLowerCase();
  const ca = clean(a);
  const cb = clean(b);
  return Boolean(ca && cb && ca === cb);
};

interface NilaiMuridViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  requestedViewMode?: { mode: 'academic' | 'calendar'; nonce: number } | null;
  onViewModeChange?: (mode: 'academic' | 'calendar') => void;
  onOpenPenilaianSettings?: () => void;
}

const buildYearOptions = (activeAcademicYear: string): string[] => {
  const baseMatch = activeAcademicYear.match(/(\d{4})\s*\/\s*(\d{4})/);
  const baseStart = baseMatch ? Number(baseMatch[1]) : 2026;
  const years = [
    `${baseStart - 1}/${baseStart}`,
    `${baseStart}/${baseStart + 1}`,
    `${baseStart + 1}/${baseStart + 2}`,
  ];
  return Array.from(new Set(years));
};

const buildCalendarYearOptions = (activeAcademicYear: string): number[] => {
  const baseMatch = activeAcademicYear.match(/(\d{4})\s*\/\s*(\d{4})/);
  const baseStart = baseMatch ? Number(baseMatch[1]) : 2026;
  return [baseStart, baseStart + 1];
};

const formatScoreCell = (val: number | null | undefined): string => {
  if (val === null || val === undefined || !Number.isFinite(val) || val <= 0) {
    return '-';
  }
  return String(val);
};

export const NilaiMuridView: React.FC<NilaiMuridViewProps> = ({
  currentUser,
  config,
  allTeachers,
  requestedViewMode,
  onViewModeChange,
  onOpenPenilaianSettings,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser, config);
  const isWakasek = isWakasekRole(currentUser, config);
  const canManageAll = isAdmin || isWakasek;

  const activeGasUrl =
    config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
  const activeTa = config.academic_year || '2026/2027';

  const yearOptions = useMemo(() => buildYearOptions(activeTa), [activeTa]);
  const calendarOptions = useMemo(() => buildCalendarYearOptions(activeTa), [activeTa]);

  const [viewMode, setViewMode] = useState<'academic' | 'calendar'>(
    () => requestedViewMode?.mode || 'academic'
  );

  useEffect(() => {
    onViewModeChange?.(viewMode);
  }, [viewMode, onViewModeChange]);

  useEffect(() => {
    if (!requestedViewMode?.mode) return;
    setViewMode(requestedViewMode.mode);
  }, [requestedViewMode]);
  const [selectedTa, setSelectedTa] = useState<string>(activeTa);
  const [selectedCalYear, setSelectedCalYear] = useState<number>(calendarOptions[0] || 2026);
  const [searchQuery, setSearchQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  // Daftar guru mapel yang dinilai (Kepala Sekolah, Admin, Tendik, OB & BK dikecualikan)
  const teachingStaff = useMemo(() => {
    return allTeachers.filter((t) => {
      const roleLower = (t.role || '').toLowerCase().trim();
      if (
        t.nip === 'admin' ||
        !t.nama ||
        t.nama.trim().length <= 2 ||
        roleLower === 'admin' ||
        roleLower === 'administrator' ||
        roleLower === 'tendik' ||
        roleLower === 'ob'
      ) {
        return false;
      }
      if (isHeadmasterUser(t, config) || penilaianService.isHeadmaster(t, config)) {
        return false;
      }
      if (isBKSubjectOrTeacher(t)) {
        return false;
      }
      return true;
    });
  }, [allTeachers, config]);

  const [selectedNip, setSelectedNip] = useState<string>(() => {
    if (!canManageAll && currentUser) return currentUser.nip;
    return teachingStaff[0]?.nip || '';
  });

  const selectedTeacher = useMemo(() => {
    if (!canManageAll) {
      return (
        teachingStaff.find((t) => isSameNip(t.nip, currentUser?.nip)) ||
        currentUser ||
        null
      );
    }
    return (
      teachingStaff.find((t) => isSameNip(t.nip, selectedNip)) ||
      teachingStaff[0] ||
      null
    );
  }, [teachingStaff, selectedNip, canManageAll, currentUser]);

  const [mapelInput, setMapelInput] = useState<string>(
    selectedTeacher?.mapel || ''
  );
  const [k7s1, setK7s1] = useState<number>(0);
  const [k7s2, setK7s2] = useState<number>(0);
  const [k8s1, setK8s1] = useState<number>(0);
  const [k8s2, setK8s2] = useState<number>(0);
  const [k9s1, setK9s1] = useState<number>(0);
  const [k9s2, setK9s2] = useState<number>(0);
  const [catatan, setCatatan] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Background sync if needed
  useEffect(() => {
    if (!penilaianService.isSyncFresh(activeGasUrl)) {
      penilaianService
        .syncFromGAS(activeGasUrl)
        .then(() => setRefreshTick((v) => v + 1))
        .catch(() => {});
    }
  }, [activeGasUrl]);

  const recordsInTa = useMemo(() => {
    return penilaianService.getNilaiMuridList(selectedTa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTa, refreshTick]);

  // Load form values when teacher / TA / refresh changes
  const loadFormForTeacher = (
    nip: string,
    ta: string,
    overrideMapel?: string
  ) => {
    const teacherObj =
      teachingStaff.find((t) => isSameNip(t.nip, nip)) ||
      (isSameNip(currentUser?.nip, nip) ? currentUser : null);
    const listTa = penilaianService.getNilaiMuridList(ta);
    const ownLockedMapel = !canManageAll ? (teacherObj?.mapel || currentUser?.mapel || '').trim() : '';
    const targetMapelFilter = overrideMapel || ownLockedMapel;

    const existing = targetMapelFilter
      ? listTa.find(
          (r) =>
            isSameNip(r.nip, nip) &&
            r.mapel.toLowerCase() === targetMapelFilter.toLowerCase()
        )
      : listTa.find((r) => isSameNip(r.nip, nip));

    setMapelInput(
      ownLockedMapel || overrideMapel || existing?.mapel || teacherObj?.mapel || 'Guru Mapel'
    );
    setK7s1(existing?.k7_s1 ?? 0);
    setK7s2(existing?.k7_s2 ?? 0);
    setK8s1(existing?.k8_s1 ?? 0);
    setK8s2(existing?.k8_s2 ?? 0);
    setK9s1(existing?.k9_s1 ?? 0);
    setK9s2(existing?.k9_s2 ?? 0);
    setCatatan(existing?.catatan || '');
  };

  useEffect(() => {
    if (!selectedTeacher) return;
    loadFormForTeacher(selectedTeacher.nip, selectedTa);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTeacher?.nip, selectedTa, refreshTick]);

  const handleSelectTeacherChange = (nip: string) => {
    if (!canManageAll && !isSameNip(currentUser?.nip, nip)) return;
    setSelectedNip(nip);
    setFeedback(null);
    loadFormForTeacher(nip, selectedTa);
  };

  const handleEditRecord = (rec: NilaiRataMuridRecord) => {
    if (!canManageAll && !isSameNip(currentUser?.nip, rec.nip)) return;
    setViewMode('academic');
    setSelectedTa(rec.tahun_ajaran);
    setSelectedNip(rec.nip);
    loadFormForTeacher(rec.nip, rec.tahun_ajaran, rec.mapel);
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await penilaianService.syncFromGAS(activeGasUrl, { force: true });
      setRefreshTick((v) => v + 1);
      setFeedback({
        type: res.success ? 'success' : 'error',
        text: res.success
          ? '✓ Data nilai mapel berhasil disinkronkan dari Google Spreadsheet.'
          : res.error || 'Gagal menyinkronkan data dari Spreadsheet.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal terhubung ke Google Spreadsheet.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTeacher) {
      setFeedback({ type: 'error', text: 'Pilih guru mata pelajaran terlebih dahulu.' });
      return;
    }
    if (!canManageAll && !isSameNip(currentUser?.nip, selectedTeacher.nip)) {
      setFeedback({
        type: 'error',
        text: 'Anda hanya dapat menginput nilai untuk mata pelajaran Anda sendiri.',
      });
      return;
    }
    const cleanMapel = !canManageAll
      ? (currentUser?.mapel || selectedTeacher.mapel || mapelInput || 'Guru Mapel').trim()
      : (mapelInput.trim() || selectedTeacher.mapel || 'Guru Mapel');

    if (isBKSubjectOrTeacher(selectedTeacher) || isBKSubjectOrTeacher(cleanMapel)) {
      setFeedback({
        type: 'error',
        text: 'Nilai Mata Pelajaran BK / Bimbingan Konseling ditiadakan karena tidak termasuk acuan.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      await penilaianService.saveNilaiMurid(
        {
          tahun_ajaran: selectedTa,
          nip: selectedTeacher.nip,
          nama: selectedTeacher.nama,
          mapel: cleanMapel,
          k7_s1: k7s1 > 0 ? k7s1 : null,
          k7_s2: k7s2 > 0 ? k7s2 : null,
          k8_s1: k8s1 > 0 ? k8s1 : null,
          k8_s2: k8s2 > 0 ? k8s2 : null,
          k9_s1: k9s1 > 0 ? k9s1 : null,
          k9_s2: k9s2 > 0 ? k9s2 : null,
          catatan: catatan.trim(),
          updated_by: currentUser?.nama || 'Admin',
        },
        activeGasUrl
      );
      setRefreshTick((v) => v + 1);
      setFeedback({
        type: 'success',
        text: `✓ Nilai mapel (${cleanMapel} — ${selectedTeacher.nama}, TA ${selectedTa}) berhasil disimpan!`,
      });
      setTimeout(() => setFeedback(null), 5000);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal menyimpan nilai mapel.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecord = async (rec: NilaiRataMuridRecord) => {
    if (!canManageAll && !isSameNip(currentUser?.nip, rec.nip)) return;
    await penilaianService.deleteNilaiMurid(rec.id, activeGasUrl);
    setRefreshTick((v) => v + 1);
    setFeedback({
      type: 'success',
      text: `Data nilai ${rec.mapel} (${rec.nama}) pada TA ${rec.tahun_ajaran} dihapus.`,
    });
    setTimeout(() => setFeedback(null), 4000);
  };

  // Preview rata-rata form saat ini
  const previewVals = [k7s1, k7s2, k8s1, k8s2, k9s1, k9s2].filter((v) => v > 0);
  const previewAvgTotal =
    previewVals.length > 0
      ? Math.round((previewVals.reduce((a, b) => a + b, 0) / previewVals.length) * 10) / 10
      : 0;
  const previewS1Vals = [k7s1, k8s1, k9s1].filter((v) => v > 0);
  const previewS2Vals = [k7s2, k8s2, k9s2].filter((v) => v > 0);
  const previewAvgS1 =
    previewS1Vals.length > 0
      ? Math.round((previewS1Vals.reduce((a, b) => a + b, 0) / previewS1Vals.length) * 10) / 10
      : 0;
  const previewAvgS2 =
    previewS2Vals.length > 0
      ? Math.round((previewS2Vals.reduce((a, b) => a + b, 0) / previewS2Vals.length) * 10) / 10
      : 0;

  // Bangun daftar baris gabungan (Admin/Kepsek/Wakasek lihat semua guru non-Kepsek; Guru hanya mapel sendiri)
  const displayAcademicRows = useMemo(() => {
    const baseTeachers = canManageAll
      ? teachingStaff
      : teachingStaff.filter((t) => currentUser && isSameNip(t.nip, currentUser.nip));

    const effectiveTeachers =
      !canManageAll &&
      baseTeachers.length === 0 &&
      currentUser &&
      !isHeadmasterUser(currentUser, config) &&
      !isBKSubjectOrTeacher(currentUser)
        ? [currentUser]
        : baseTeachers;

    const rows: Array<{
      key: string;
      teacher: User;
      mapel: string;
      record?: NilaiRataMuridRecord;
    }> = [];

    effectiveTeachers.forEach((t) => {
      const ownMapel = (t.mapel || '').trim().toLowerCase();
      const teacherRecs = recordsInTa.filter((r) => {
        if (!isSameNip(r.nip, t.nip)) return false;
        if (!canManageAll && ownMapel) {
          return (r.mapel || '').trim().toLowerCase() === ownMapel;
        }
        return true;
      });

      if (teacherRecs.length > 0) {
        teacherRecs.forEach((rec) => {
          rows.push({
            key: rec.id,
            teacher: t,
            mapel: rec.mapel || t.mapel || 'Guru Mapel',
            record: rec,
          });
        });
      } else {
        rows.push({
          key: `empty-${t.nip}`,
          teacher: t,
          mapel: t.mapel || 'Guru Mapel',
          record: undefined,
        });
      }
    });

    if (!canManageAll || !searchQuery.trim()) return rows;
    const q = searchQuery.toLowerCase();
    return rows.filter(
      (r) =>
        r.teacher.nama.toLowerCase().includes(q) ||
        r.mapel.toLowerCase().includes(q) ||
        r.teacher.nip.toLowerCase().includes(q)
    );
  }, [canManageAll, teachingStaff, currentUser, config, recordsInTa, searchQuery]);

  // Data mode Tahun Kalender PKG (Jan–Des YYYY)
  const displayCalendarRows = useMemo(() => {
    const baseTeachers = canManageAll
      ? teachingStaff
      : teachingStaff.filter((t) => currentUser && isSameNip(t.nip, currentUser.nip));

    const effectiveTeachers =
      !canManageAll &&
      baseTeachers.length === 0 &&
      currentUser &&
      !isHeadmasterUser(currentUser, config) &&
      !isBKSubjectOrTeacher(currentUser)
        ? [currentUser]
        : baseTeachers;

    const filtered =
      !canManageAll || !searchQuery.trim()
        ? effectiveTeachers
        : effectiveTeachers.filter((t) => {
            const q = searchQuery.toLowerCase();
            return (
              t.nama.toLowerCase().includes(q) ||
              (t.mapel || '').toLowerCase().includes(q) ||
              t.nip.toLowerCase().includes(q)
            );
          });

    return filtered.map((t) => ({
      teacher: t,
      summary: penilaianService.getPkgNilaiMuridSummary(t.nip, `cal:${selectedCalYear}`),
    }));
  }, [canManageAll, teachingStaff, currentUser, config, searchQuery, selectedCalYear, refreshTick]);

  const filledTeachersCount = useMemo(() => {
    const allowedNips = new Set(teachingStaff.map((t) => t.nip));
    const uniqueNips = new Set(
      recordsInTa
        .filter((r) => r.rata_total > 0 && Array.from(allowedNips).some((n) => isSameNip(n, r.nip)))
        .map((r) => r.nip)
    );
    return uniqueNips.size;
  }, [recordsInTa, teachingStaff]);

  const schoolAvgInTa = useMemo(() => {
    const allowedNips = teachingStaff.map((t) => t.nip);
    const valid = recordsInTa
      .filter((r) => r.rata_total > 0 && allowedNips.some((n) => isSameNip(n, r.nip)))
      .map((r) => r.rata_total);
    if (valid.length === 0) return 0;
    return Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
  }, [recordsInTa, teachingStaff]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 animate-in fade-in duration-300">
      {/* HERO HEADER */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-r from-teal-900 via-emerald-950 to-slate-950 text-white p-5 sm:p-7 shadow-xl border border-teal-800/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-teal-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-teal-300">
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Capaian Akademik Mata Pelajaran · Kelas 7 s/d 9</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
              Nilai Mapel
            </h1>
            <p className="text-xs sm:text-sm text-teal-100/85 max-w-3xl leading-relaxed">
              Rekap nilai rata-rata hasil belajar murid per mata pelajaran untuk Kelas 7, 8, dan 9 (Semester 1 &amp; 2) sebagai acuan Analisis PKG.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin && onOpenPenilaianSettings && (
              <button
                type="button"
                onClick={onOpenPenilaianSettings}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5 text-teal-300" />
                <span>Database Sheet</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-teal-50 disabled:bg-slate-200 text-teal-950 text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer shadow-sm"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-teal-700 ${syncing ? 'animate-spin' : ''}`}
              />
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Data'}</span>
            </button>
          </div>
        </div>

        {/* MODE SWITCH & PERIOD SELECTOR */}
        <div className="relative z-10 mt-5 pt-4 border-t border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('academic')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                viewMode === 'academic'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Input &amp; Rekap Tahun Ajaran</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-white text-teal-950 shadow-sm'
                  : 'bg-white/10 hover:bg-white/20 text-slate-200'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span>Acuan PKG Tahun Kalender (Jan–Des)</span>
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {viewMode === 'academic' ? (
              <>
                <span className="text-teal-200 font-semibold">Tahun Ajaran:</span>
                <select
                  value={selectedTa}
                  onChange={(e) => setSelectedTa(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/25 text-white font-bold text-xs outline-none cursor-pointer"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y} className="text-slate-900">
                      TA {y}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <span className="text-teal-200 font-semibold">Tahun Kalender PKG:</span>
                <select
                  value={selectedCalYear}
                  onChange={(e) => setSelectedCalYear(Number(e.target.value))}
                  className="px-3 py-1.5 rounded-xl bg-white/15 border border-white/25 text-white font-bold text-xs outline-none cursor-pointer"
                >
                  {calendarOptions.map((yr) => (
                    <option key={yr} value={yr} className="text-slate-900">
                      Tahun Kalender {yr} (Jan–Des {yr})
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>
      </section>

      {/* EXPLANATION BANNER FOR CALENDAR-YEAR PKG MAPPING */}
      <div className="p-4 rounded-2xl bg-teal-50/80 border border-teal-200 flex items-start gap-3 text-xs text-teal-950">
        <Info className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
        <div className="space-y-1 leading-relaxed">
          <p className="font-bold">
            Skema Sinkronisasi Tahun Ajaran &amp; Tahun Kalender PKG (Januari–Desember):
          </p>
          <p className="text-teal-900/90">
            Data nilai murid diinput normal berdasarkan <strong>Tahun Ajaran</strong> (Semester 1 &amp; 2) agar tidak membingungkan guru. Saat dipakai untuk <strong>PKG Tahun Kalender (Jan–Des)</strong>, sistem otomatis menggabungkan lintas tahun ajaran — contoh untuk <strong>PKG {selectedCalYear}</strong>: mengambil{' '}
            <strong>Semester 2 TA {selectedCalYear - 1}/{selectedCalYear}</strong> (Jan–Jun {selectedCalYear}) +{' '}
            <strong>Semester 1 TA {selectedCalYear}/{selectedCalYear + 1}</strong> (Jul–Des {selectedCalYear}).
          </p>
        </div>
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-bold flex items-center gap-2 animate-in fade-in ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {viewMode === 'academic' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: INPUT FORM */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-teal-600" />
                  <span>Input Nilai Rata-rata Murid</span>
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tahun Ajaran <strong>{selectedTa}</strong> • Mendukung koma/titik desimal
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-xl bg-teal-50 text-teal-800 font-black text-xs border border-teal-200">
                Rata: {previewAvgTotal > 0 ? previewAvgTotal : '-'}
              </span>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Guru Pengampu
                  </label>
                  {canManageAll ? (
                    <select
                      value={selectedTeacher?.nip || ''}
                      onChange={(e) => handleSelectTeacherChange(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 bg-white focus:border-teal-600 outline-none"
                    >
                      {teachingStaff.map((t) => (
                        <option key={t.nip} value={t.nip}>
                          {t.nama}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 truncate">
                      {selectedTeacher?.nama || '-'}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Mata Pelajaran
                  </label>
                  {canManageAll || !(currentUser?.mapel || selectedTeacher?.mapel) ? (
                    <input
                      type="text"
                      value={mapelInput}
                      onChange={(e) => setMapelInput(e.target.value)}
                      placeholder="Contoh: Matematika, IPA..."
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 bg-white focus:border-teal-600 outline-none"
                    />
                  ) : (
                    <div className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 truncate">
                      {mapelInput || currentUser?.mapel || selectedTeacher?.mapel || 'Guru Mapel'}
                    </div>
                  )}
                </div>
              </div>

              {/* 6-SLOT INPUT GRID: KELAS 7, 8, 9 (SEM 1 & 2) */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    Nilai Rata-rata per Jenjang &amp; Semester
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Kosongkan jika tidak mengajar kelas tsb
                  </span>
                </div>

                {/* Kelas 7 */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800">Kelas 7</span>
                    <span className="text-[10px] font-semibold text-teal-700">
                      Sem 1: {k7s1 > 0 ? k7s1 : '-'} • Sem 2: {k7s2 > 0 ? k7s2 : '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 1 (Jul–Des)
                      </label>
                      <DecimalScoreInput
                        value={k7s1}
                        onChange={setK7s1}
                        resetKey={`k7s1-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 2 (Jan–Jun)
                      </label>
                      <DecimalScoreInput
                        value={k7s2}
                        onChange={setK7s2}
                        resetKey={`k7s2-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Kelas 8 */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800">Kelas 8</span>
                    <span className="text-[10px] font-semibold text-teal-700">
                      Sem 1: {k8s1 > 0 ? k8s1 : '-'} • Sem 2: {k8s2 > 0 ? k8s2 : '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 1 (Jul–Des)
                      </label>
                      <DecimalScoreInput
                        value={k8s1}
                        onChange={setK8s1}
                        resetKey={`k8s1-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 2 (Jan–Jun)
                      </label>
                      <DecimalScoreInput
                        value={k8s2}
                        onChange={setK8s2}
                        resetKey={`k8s2-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Kelas 9 */}
                <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-800">Kelas 9</span>
                    <span className="text-[10px] font-semibold text-teal-700">
                      Sem 1: {k9s1 > 0 ? k9s1 : '-'} • Sem 2: {k9s2 > 0 ? k9s2 : '-'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 1 (Jul–Des)
                      </label>
                      <DecimalScoreInput
                        value={k9s1}
                        onChange={setK9s1}
                        resetKey={`k9s1-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 mb-1">
                        Semester 2 (Jan–Jun)
                      </label>
                      <DecimalScoreInput
                        value={k9s2}
                        onChange={setK9s2}
                        resetKey={`k9s2-${selectedTeacher?.nip}-${selectedTa}-${mapelInput}-${refreshTick}`}
                        placeholder="0 - 100"
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-800 focus:border-teal-600 outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan Capaian / Ketuntasan Murid (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={catatan}
                  onChange={(e) => setCatatan(e.target.value)}
                  placeholder="Contoh: 92% murid melampaui KKTP; perlu penguatan literasi numerasi kelas 8..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 focus:border-teal-600 outline-none resize"
                />
              </div>

              <div className="p-3 bg-teal-50 rounded-xl border border-teal-200 grid grid-cols-3 gap-2 text-center text-xs">
                <div>
                  <span className="text-[10px] text-teal-700 font-semibold block">Rata Sem 1</span>
                  <strong className="font-mono font-black text-teal-950">
                    {previewAvgS1 > 0 ? previewAvgS1 : '-'}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-teal-700 font-semibold block">Rata Sem 2</span>
                  <strong className="font-mono font-black text-teal-950">
                    {previewAvgS2 > 0 ? previewAvgS2 : '-'}
                  </strong>
                </div>
                <div>
                  <span className="text-[10px] text-teal-700 font-semibold block">Rata Total</span>
                  <strong className="font-mono font-black text-teal-700">
                    {previewAvgTotal > 0 ? previewAvgTotal : '-'}
                  </strong>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Nilai Rata-rata Murid'}</span>
              </button>
            </form>
          </div>

          {/* RIGHT: REKAP SELURUH MATA PELAJARAN (K7-K9) */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-black text-slate-900">
                  {canManageAll
                    ? `Rekap Nilai Mapel (${selectedTa})`
                    : `Rekap Nilai Mapel Anda (${selectedTa})`}
                </h2>
                {canManageAll ? (
                  <p className="text-xs text-slate-500">
                    {filledTeachersCount} dari {teachingStaff.length} Guru terisi • Rata sekolah:{' '}
                    <strong className="text-teal-700 font-mono">
                      {schoolAvgInTa > 0 ? schoolAvgInTa : '-'}
                    </strong>
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Khusus mata pelajaran yang Anda ampu ({currentUser?.mapel || mapelInput || '-'})
                  </p>
                )}
              </div>

              {canManageAll && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari mapel atau guru..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:border-teal-600 outline-none"
                  />
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                    <th rowSpan={2} className="py-2 px-2 text-center w-8 border-r border-slate-200">
                      No
                    </th>
                    <th rowSpan={2} className="py-2 px-3 border-r border-slate-200">
                      Mata Pelajaran &amp; Guru
                    </th>
                    <th colSpan={2} className="py-1.5 px-2 text-center border-r border-slate-200 bg-sky-50/70 text-sky-900">
                      Kelas 7
                    </th>
                    <th colSpan={2} className="py-1.5 px-2 text-center border-r border-slate-200 bg-indigo-50/70 text-indigo-900">
                      Kelas 8
                    </th>
                    <th colSpan={2} className="py-1.5 px-2 text-center border-r border-slate-200 bg-purple-50/70 text-purple-900">
                      Kelas 9
                    </th>
                    <th rowSpan={2} className="py-2 px-2 text-center bg-teal-50 text-teal-900 font-black border-r border-slate-200">
                      Rata
                    </th>
                    <th rowSpan={2} className="py-2 px-2 text-center">
                      Aksi
                    </th>
                  </tr>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-600">
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S1</th>
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S2</th>
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S1</th>
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S2</th>
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S1</th>
                    <th className="py-1 px-1.5 text-center border-r border-slate-200">S2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayAcademicRows.map((row, idx) => {
                    const rec = row.record;
                    const isSelected = isSameNip(selectedTeacher?.nip, row.teacher.nip);
                    const canEditRow = canManageAll || isSameNip(currentUser?.nip, row.teacher.nip);
                    return (
                      <tr
                        key={row.key}
                        className={`hover:bg-teal-50/30 transition ${
                          isSelected ? 'bg-teal-50/50' : ''
                        }`}
                      >
                        <td className="py-2.5 px-2 text-center font-bold text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-slate-900 block">{row.mapel}</span>
                          <span className="text-[10px] text-slate-500 block">
                            {row.teacher.nama}
                          </span>
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {formatScoreCell(rec?.k7_s1)}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700 border-r border-slate-100">
                          {formatScoreCell(rec?.k7_s2)}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {formatScoreCell(rec?.k8_s1)}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700 border-r border-slate-100">
                          {formatScoreCell(rec?.k8_s2)}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700">
                          {formatScoreCell(rec?.k9_s1)}
                        </td>
                        <td className="py-2.5 px-1.5 text-center font-mono text-slate-700 border-r border-slate-100">
                          {formatScoreCell(rec?.k9_s2)}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono font-black text-teal-800 bg-teal-50/40">
                          {rec && rec.rata_total > 0 ? rec.rata_total : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <div className="inline-flex items-center gap-1">
                            {canEditRow && (
                              <button
                                type="button"
                                onClick={() =>
                                  rec
                                    ? handleEditRecord(rec)
                                    : handleSelectTeacherChange(row.teacher.nip)
                                }
                                className="px-2 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 font-bold text-[11px] transition cursor-pointer"
                              >
                                {rec ? 'Edit' : 'Isi'}
                              </button>
                            )}
                            {rec && canEditRow && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(rec)}
                                title="Hapus Data"
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW MODE B: ACUAN PKG TAHUN KALENDER (JAN - DES) LINTAS 2 TAHUN AJARAN */
        <div className="bg-white rounded-3xl border border-slate-200 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600" />
                <span>
                  Rekap Acuan Analisis PKG — Tahun Kalender {selectedCalYear} (Jan–Des {selectedCalYear})
                </span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Otomatis memadukan <strong>Semester 2 TA {selectedCalYear - 1}/{selectedCalYear}</strong> (Jan–Jun) dan{' '}
                <strong>Semester 1 TA {selectedCalYear}/{selectedCalYear + 1}</strong> (Jul–Des).
              </p>
            </div>

            {canManageAll && (
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama guru atau mapel..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 text-xs focus:border-teal-600 outline-none"
                />
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-bold">
                  <th rowSpan={2} className="py-2.5 px-2.5 text-center w-10 border-r border-slate-200">
                    No
                  </th>
                  <th rowSpan={2} className="py-2.5 px-3 border-r border-slate-200">
                    Guru &amp; Mata Pelajaran
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 text-center border-r border-slate-200 bg-sky-50 text-sky-900">
                    Jan–Jun {selectedCalYear} (Sem 2 TA {selectedCalYear - 1}/{selectedCalYear})
                  </th>
                  <th colSpan={4} className="py-1.5 px-2 text-center border-r border-slate-200 bg-indigo-50 text-indigo-900">
                    Jul–Des {selectedCalYear} (Sem 1 TA {selectedCalYear}/{selectedCalYear + 1})
                  </th>
                  <th rowSpan={2} className="py-2.5 px-3 text-center bg-teal-100/70 text-teal-950 font-black">
                    Acuan PKG {selectedCalYear}
                  </th>
                </tr>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-600">
                  <th className="py-1 px-2 text-center">K7</th>
                  <th className="py-1 px-2 text-center">K8</th>
                  <th className="py-1 px-2 text-center">K9</th>
                  <th className="py-1 px-2 text-center border-r border-slate-200 bg-sky-50/40 text-sky-900">Rata</th>
                  <th className="py-1 px-2 text-center">K7</th>
                  <th className="py-1 px-2 text-center">K8</th>
                  <th className="py-1 px-2 text-center">K9</th>
                  <th className="py-1 px-2 text-center border-r border-slate-200 bg-indigo-50/40 text-indigo-900">Rata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayCalendarRows.map(({ teacher, summary }, idx) => (
                  <tr key={teacher.nip} className="hover:bg-teal-50/20 transition">
                    <td className="py-2.5 px-2.5 text-center font-bold text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-bold text-slate-900 block">{teacher.nama}</span>
                      <span className="text-[10px] text-slate-500">
                        {summary.mapelList.length > 0
                          ? summary.mapelList.join(', ')
                          : teacher.mapel || 'Guru Mapel'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.firstHalfGrades.k7)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.firstHalfGrades.k8)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.firstHalfGrades.k9)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-sky-800 bg-sky-50/30 border-r border-slate-100">
                      {summary.firstHalfGrades.rataRata > 0
                        ? summary.firstHalfGrades.rataRata
                        : '-'}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.secondHalfGrades.k7)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.secondHalfGrades.k8)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700">
                      {formatScoreCell(summary.secondHalfGrades.k9)}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-indigo-800 bg-indigo-50/30 border-r border-slate-100">
                      {summary.secondHalfGrades.rataRata > 0
                        ? summary.secondHalfGrades.rataRata
                        : '-'}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-black text-teal-900 bg-teal-50/60">
                      {summary.overallRataRata > 0 ? summary.overallRataRata : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
