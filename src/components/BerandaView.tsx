import React, { useState, useMemo } from 'react';
import {
  Sparkles,
  Calendar,
  Clock,
  UserCheck,
  FileText,
  BookOpen,
  Lightbulb,
  FileCheck2,
  Users,
  Database,
  FileSpreadsheet,
  CalendarCheck,
  Award,
  CheckCircle2,
  AlertCircle,
  CalendarX,
  GraduationCap,
  Vote,
  ExternalLink,
  Share2,
  Boxes,
  ClipboardList,
  MapPin
} from 'lucide-react';
import { User, AcademicEvent, SchoolConfig, AppDatabase } from '../types';
import { NavItem } from './Sidebar';
import { dbService } from '../db/storage';
import { isTendikOrOBRole, canAccessDataGuru } from '../utils/roles';

interface BerandaViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  events: AcademicEvent[];
  db: AppDatabase;
  onNavigate: (tab: NavItem) => void;
  onOpenEflayer?: () => void;
  onOpenPerangkat?: () => void;
  onOpenPerizinan?: () => void;
  onOpenPiket?: () => void;
  onOpenUploadModal?: () => void;
}

export const BerandaView: React.FC<BerandaViewProps> = ({
  currentUser,
  config,
  events,
  db,
  onNavigate,
  onOpenEflayer,
  onOpenPerangkat,
  onOpenPerizinan,
  onOpenPiket,
}) => {
  const [eventFilterMode, setEventFilterMode] = useState<'h30' | 'all'>('h30');

  const isTendikOrOB = isTendikOrOBRole(currentUser);

  // Filter out administrator and obtain real teachers
  const teachers = useMemo(() => {
    return (db.users || [])
      .filter((u) => !u.role || (u.role.toLowerCase() !== 'administrator' && u.nip !== 'admin'))
      .sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' }));
  }, [db.users]);

  const totalGuru = teachers.length;

  // Calculate actual progress for each teacher using the verified multi-slot matcher
  const { avgProgress, lengkapCount } = useMemo(() => {
    if (teachers.length === 0) return { avgProgress: 0, lengkapCount: 0 };
    const progressList = teachers.map((t) => dbService.calculateTeacherProgress(t.id));
    const avg = Math.round(
      progressList.reduce((acc, curr) => acc + curr.percentage, 0) / teachers.length
    );
    const lengkap = progressList.filter(
      (p) => p.percentage >= 100 || p.filledSlots >= 36
    ).length;
    return { avgProgress: avg, lengkapCount: lengkap };
  }, [teachers, db.uploadRecords]);

  const totalBerkas = db.uploadRecords ? db.uploadRecords.length : 0;

  // Calculate specific progress for the currently logged-in user
  const currentUserProgress = useMemo(() => {
    if (!currentUser?.nip && !currentUser?.id) return null;
    return dbService.calculateTeacherProgress(currentUser.nip || currentUser.id);
  }, [currentUser, db.uploadRecords]);

  // Dates & Event Filtering
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const h30Date = useMemo(() => {
    const d = new Date(today);
    d.setDate(today.getDate() + 30);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [today]);

  // Upcoming events from today onwards
  const upcomingEvents = useMemo(() => {
    return (events || []).filter((evt) => {
      if (!evt.tanggal_awal_kegiatan) return false;
      const start = new Date(evt.tanggal_awal_kegiatan);
      let end = evt.tanggal_akhir_kegiatan ? new Date(evt.tanggal_akhir_kegiatan) : start;
      end.setHours(23, 59, 59, 999);
      return end >= today;
    });
  }, [events, today]);

  // Events within the next 30 days (H0 - H+30)
  const h30Events = useMemo(() => {
    return (events || []).filter((evt) => {
      if (!evt.tanggal_awal_kegiatan) return false;
      const start = new Date(evt.tanggal_awal_kegiatan);
      start.setHours(0, 0, 0, 0);

      let end = new Date(start);
      if (evt.tanggal_akhir_kegiatan) {
        const parsed = new Date(evt.tanggal_akhir_kegiatan);
        if (!isNaN(parsed.getTime())) end = parsed;
      }
      end.setHours(23, 59, 59, 999);

      return end >= today && start <= h30Date;
    });
  }, [events, today, h30Date]);

  const displayedEvents = eventFilterMode === 'all' ? (events || []) : h30Events;

  // Group events by Month Year
  const groupedEvents: Record<string, AcademicEvent[]> = {};
  displayedEvents.forEach((evt) => {
    const d = new Date(evt.tanggal_awal_kegiatan);
    const monthKey = !isNaN(d.getTime())
      ? d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
      : 'Lainnya';
    if (!groupedEvents[monthKey]) groupedEvents[monthKey] = [];
    groupedEvents[monthKey].push(evt);
  });

  const hasDataGuruAccess = canAccessDataGuru(currentUser, config);

  return (
    <div className="space-y-6 sm:space-y-8 max-w-7xl mx-auto pb-12">
      {/* HERO SECTION */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-linear-to-r from-blue-900 via-indigo-950 to-slate-950 text-white p-5 sm:p-7 lg:p-9 shadow-xl border border-blue-800/40">
        {/* Ambient background accents */}
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 lg:gap-8">
          {/* Main Greeting & Identity Details */}
          <div className="space-y-3.5 sm:space-y-4 min-w-0 flex-1">
            {/* Header badge: Portal Tag */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/20 text-sky-200 border border-blue-400/30 text-[11px] sm:text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Portal Administrasi Guru</span>
              </span>
            </div>

            {/* Respectful Greeting & Prominent Teacher Name */}
            <div>
              <p className="text-xs sm:text-sm font-bold tracking-wider text-sky-300/90 uppercase mb-1">
                Selamat Datang,
              </p>
              <h1 className="text-xl sm:text-2xl md:text-3xl lg:text-4xl font-black text-white tracking-tight leading-tight text-balance">
                {currentUser ? currentUser.nama : 'Bapak/Ibu Pendidik'}
              </h1>
            </div>

            {/* Profile Identity Badges: Role, Mapel, NIK */}
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {currentUser?.role && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] sm:text-xs text-slate-200 font-semibold backdrop-blur-xs">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{currentUser.role}</span>
                </span>
              )}
              {currentUser?.mapel && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] sm:text-xs text-slate-200 font-semibold backdrop-blur-xs">
                  <BookOpen className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>Mapel: <strong className="text-white font-bold">{currentUser.mapel}</strong></span>
                </span>
              )}
              {currentUser?.nip && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] sm:text-xs text-slate-300 font-mono backdrop-blur-xs">
                  <span className="text-slate-400 font-sans">NIK:</span>
                  <span className="text-slate-200 font-bold">{currentUser.nip}</span>
                </span>
              )}
            </div>

            <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed font-normal max-w-xl">
              Pusat kendali mandiri berkas perangkat kurikulum merdeka, nilai rata-rata murid, dan agenda sekolah secara teratur, tertib, dan transparan.
            </p>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-stretch sm:items-center gap-2 sm:gap-2.5 pt-1">
              <button
                onClick={() => {
                  if (onOpenEflayer) {
                    onOpenEflayer();
                  } else {
                    try {
                      localStorage.setItem('portal_guru_eflayer_subtab', 'form');
                    } catch {
                      // Ignore storage errors
                    }
                    onNavigate('eflayer');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-white text-blue-950 hover:bg-sky-50 font-bold text-xs lg:text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95 min-h-[44px] whitespace-nowrap"
                title="Langsung ke Formulir Update Eflayer"
              >
                <Share2 className="w-4 h-4 text-fuchsia-600 shrink-0" />
                <span>Eflayer</span>
              </button>

              {isTendikOrOB ? (
                <button
                  onClick={() => onNavigate('penilaian')}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-2 text-center active:scale-95 min-h-[44px] cursor-pointer whitespace-nowrap"
                >
                  <Award className="w-4 h-4 text-purple-300 shrink-0" />
                  <span>Penilaian Kinerja</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    if (onOpenPerangkat) {
                      onOpenPerangkat();
                    } else {
                      onNavigate('perangkat');
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-2 text-center active:scale-95 min-h-[44px] cursor-pointer whitespace-nowrap"
                  title="Langsung ke Bagian Upload Perangkat Pembelajaran"
                >
                  <FileCheck2 className="w-4 h-4 text-sky-300 shrink-0" />
                  <span>Perangkat</span>
                </button>
              )}

              <button
                onClick={() => {
                  if (onOpenPerizinan) {
                    onOpenPerizinan();
                  } else {
                    try {
                      localStorage.setItem('portal_guru_ketidakhadiran_subtab', 'form');
                    } catch {
                      // Ignore storage errors
                    }
                    onNavigate('ketidakhadiran');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-2 text-center active:scale-95 min-h-[44px] cursor-pointer whitespace-nowrap"
                title="Langsung ke Formulir Ajukan Izin / Sakit"
              >
                <CalendarX className="w-4 h-4 text-rose-300 shrink-0" />
                <span>Perizinan</span>
              </button>

              <button
                onClick={() => {
                  if (onOpenPiket) {
                    onOpenPiket();
                  } else {
                    try {
                      localStorage.setItem('portal_guru_piket_subtab', 'kehadiran');
                    } catch {
                      // Ignore storage errors
                    }
                    onNavigate('piket');
                  }
                }}
                className="px-4 py-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-emerald-300/35 transition-all flex items-center justify-center gap-2 text-center active:scale-95 min-h-[44px] cursor-pointer whitespace-nowrap"
                title="Langsung ke Absensi Kehadiran Piket"
              >
                <MapPin className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>Piket</span>
              </button>

              <a
                href="https://spmb.smpitpondokduta.sch.id/"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Portal SPMB SMPIT Pondok Duta"
                className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center active:scale-95 min-h-[44px] whitespace-nowrap"
              >
                <GraduationCap className="w-4 h-4 text-emerald-300 shrink-0" />
                <span>SPMB</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/70 shrink-0" />
              </a>

              <a
                href="https://vote.smpitpondokduta.sch.id/"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Portal E-Voting SMPIT Pondok Duta"
                className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center active:scale-95 min-h-[44px] whitespace-nowrap"
              >
                <Vote className="w-4 h-4 text-amber-300 shrink-0" />
                <span>Voting</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/70 shrink-0" />
              </a>

              <a
                href="http://inventaris.smpitpondokduta.sch.id/"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Sistem Inventaris SMPIT Pondok Duta (SIMINSA)"
                className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center active:scale-95 min-h-[44px] whitespace-nowrap"
              >
                <Boxes className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>SIMINSA</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/70 shrink-0" />
              </a>

              <a
                href="http://pengajuan.smpitpondokduta.sch.id/"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Sistem Pengajuan Online Sekolah (SIPOSE)"
                className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center active:scale-95 min-h-[44px] whitespace-nowrap"
              >
                <ClipboardList className="w-4 h-4 text-violet-300 shrink-0" />
                <span>SIPOSE</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/70 shrink-0" />
              </a>

              <a
                href="http://rapor.smpitpondokduta.sch.id/"
                target="_blank"
                rel="noopener noreferrer"
                title="Buka Portal E-Rapor SMPIT Pondok Duta (RAPOR)"
                className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs lg:text-sm backdrop-blur-xs border border-white/20 transition-all flex items-center justify-center gap-1.5 sm:gap-2 text-center active:scale-95 min-h-[44px] whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-orange-300 shrink-0" />
                <span>RAPOR</span>
                <ExternalLink className="w-3.5 h-3.5 text-white/70 shrink-0" />
              </a>
            </div>
          </div>

          {/* Right Column: Teacher Identity Card (Desktop & Large Screens) */}
          {currentUser && (
            <div className="hidden lg:flex flex-col w-72 shrink-0 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4.5 shadow-lg text-white space-y-3">
              <div className="flex items-center gap-3 pb-3 border-b border-white/15">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center text-white font-black text-lg shadow-md ring-2 ring-white/30 shrink-0">
                  {currentUser.avatar || currentUser.nama.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-sky-300 block">
                    {isTendikOrOB ? 'Status Tenaga Kependidikan' : 'Status Pendidik'}
                  </span>
                  <h3 className="text-xs font-bold text-white truncate" title={currentUser.nama}>
                    {currentUser.nama}
                  </h3>
                  <span className="text-[11px] text-slate-300 truncate block">
                    {currentUser.role} {currentUser.mapel ? `• ${currentUser.mapel}` : ''}
                  </span>
                </div>
              </div>

              {/* Progress Summary if teacher progress exists */}
              {!isTendikOrOB && currentUserProgress && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 text-[11px]">Kelengkapan Berkas</span>
                    <span className="font-bold text-sky-300">{currentUserProgress.percentage}%</span>
                  </div>
                  <div className="w-full h-2 bg-white/15 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-teal-400 to-emerald-400 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(currentUserProgress.percentage, 100)}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-300">
                    <span>{currentUserProgress.filledSlots} / 36 Terisi</span>
                    <span className="font-semibold text-emerald-300">
                      {currentUserProgress.percentage >= 100 ? '✓ Lengkap' : 'Dalam Proses'}
                    </span>
                  </div>
                </div>
              )}

              {/* Tendik / OB Status & Menu Notice */}
              {isTendikOrOB && (
                <div className="space-y-1.5 pt-0.5 text-slate-300 text-xs">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300">Hak Akses Portal:</span>
                    <span className="font-bold text-emerald-400">Aktif (7 Menu)</span>
                  </div>
                  <p className="text-[10.5px] text-slate-300/80 leading-relaxed">
                    Beranda, Kalender Pendidikan, Suara Guru, Update Eflayer, Ketidakhadiran, Piket Penyambutan, &amp; Penilaian Kinerja.
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[10px] text-slate-300">
                <span className="flex items-center gap-1.5 font-medium text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  Pendidik Aktif
                </span>
                <span className="font-mono text-slate-300">NIK: {currentUser.nip}</span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* QUICK METRICS OVERVIEW */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
        {/* 1. Total Guru */}
        <div
          onClick={() => onNavigate(hasDataGuruAccess ? 'data-guru' : (isTendikOrOB ? 'penilaian' : 'perangkat'))}
          className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-blue-300 hover:shadow-md transition cursor-pointer flex items-center gap-2.5 sm:gap-4 group min-w-0"
          title={hasDataGuruAccess ? "Klik untuk membuka daftar lengkap Data Guru" : (isTendikOrOB ? "Buka Penilaian Kinerja" : "Kelola Perangkat Pembelajaran")}
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-blue-50 group-hover:bg-blue-100 text-blue-600 flex items-center justify-center font-bold transition shrink-0">
            <Users className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs text-slate-500 block font-medium truncate">Total Guru</span>
            <div className="flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-slate-900">{totalGuru}</span>
              <span className="text-[10px] sm:text-xs font-bold text-slate-500">Guru</span>
            </div>
            <span className="text-[9.5px] sm:text-[10px] text-slate-400 font-semibold block truncate mt-0.5">
              <span className="sm:hidden">Pendidik Aktif</span>
              <span className="hidden sm:inline">{db.users ? db.users.length : totalGuru} Akun • Pendidik Aktif</span>
            </span>
          </div>
        </div>

        {/* 2. Guru Lengkap (100% 36 slot) */}
        <div
          onClick={() => onNavigate(hasDataGuruAccess ? 'data-guru' : (isTendikOrOB ? 'penilaian' : 'perangkat'))}
          className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-emerald-300 hover:shadow-md transition cursor-pointer flex items-center gap-2.5 sm:gap-4 group min-w-0"
          title={hasDataGuruAccess ? "Klik untuk melihat rekapitulasi kelengkapan berkas guru" : (isTendikOrOB ? "Buka Penilaian Kinerja" : "Kelola Perangkat Pembelajaran")}
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-emerald-50 group-hover:bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold transition shrink-0">
            <CheckCircle2 className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs text-slate-500 block font-medium truncate">Guru Lengkap</span>
            <div className="flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-emerald-600">{lengkapCount}</span>
              <span className="text-[10px] sm:text-xs font-bold text-slate-500">/ {totalGuru} Guru</span>
            </div>
            <span className="text-[9.5px] sm:text-[10px] text-emerald-700 font-semibold block truncate mt-0.5">
              <span className="sm:hidden">{totalGuru > 0 ? Math.round((lengkapCount / totalGuru) * 100) : 0}% Lengkap</span>
              <span className="hidden sm:inline">{totalGuru > 0 ? Math.round((lengkapCount / totalGuru) * 100) : 0}% Penuhi 36 Slot</span>
            </span>
          </div>
        </div>

        {/* 3. Rata-rata Kelengkapan */}
        <div
          onClick={() => onNavigate(isTendikOrOB ? 'penilaian' : 'perangkat')}
          className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-purple-300 hover:shadow-md transition cursor-pointer flex items-center gap-2.5 sm:gap-4 group min-w-0"
          title={isTendikOrOB ? "Buka Penilaian Kinerja" : "Klik untuk mengelola Perangkat Pembelajaran"}
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-purple-50 group-hover:bg-purple-100 text-purple-600 flex items-center justify-center font-bold transition shrink-0">
            <Award className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs text-slate-500 block font-medium truncate">Rata Kelengkapan</span>
            <div className="flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-purple-600">{avgProgress}%</span>
            </div>
            <span className="text-[9.5px] sm:text-[10px] text-purple-700 font-semibold block truncate mt-0.5">
              <span className="sm:hidden">{totalBerkas} Berkas</span>
              <span className="hidden sm:inline">{totalBerkas} Berkas Terverifikasi</span>
            </span>
          </div>
        </div>

        {/* 4. Kegiatan Terjadwal */}
        <div
          onClick={() => onNavigate('kaldik')}
          className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-sky-300 hover:shadow-md transition cursor-pointer flex items-center gap-2.5 sm:gap-4 group min-w-0"
          title="Klik untuk membuka Kalender Pendidikan (Kaldik)"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-sky-50 group-hover:bg-sky-100 text-sky-600 flex items-center justify-center font-bold transition shrink-0">
            <Calendar className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs text-slate-500 block font-medium truncate">Kegiatan Kaldik</span>
            <div className="flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-sky-700">{upcomingEvents.length}</span>
              <span className="text-[10px] sm:text-xs font-bold text-slate-500">Agenda</span>
            </div>
            <span className="text-[9.5px] sm:text-[10px] text-sky-700 font-semibold block truncate mt-0.5">
              <span>{h30Events.length} dlm 30 Hari</span>
            </span>
          </div>
        </div>

        {/* 5. Daftar Ketidakhadiran */}
        <div
          onClick={() => onNavigate('ketidakhadiran')}
          className="col-span-2 lg:col-span-1 bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs hover:border-rose-300 hover:shadow-md transition cursor-pointer flex items-center gap-2.5 sm:gap-4 group min-w-0"
          title="Klik untuk membuka menu Ketidakhadiran"
        >
          <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-rose-50 group-hover:bg-rose-100 text-rose-600 flex items-center justify-center font-bold transition shrink-0">
            <CalendarX className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] sm:text-xs text-slate-500 block font-medium truncate">Ketidakhadiran</span>
            <div className="flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-rose-700">{db.ketidakhadiranList ? db.ketidakhadiranList.length : 0}</span>
              <span className="text-[10px] sm:text-xs font-bold text-slate-500">Catatan</span>
            </div>
            <span className="text-[9.5px] sm:text-[10px] text-rose-700 font-semibold block truncate mt-0.5">
              <span>Rekap Izin / Sakit</span>
            </span>
          </div>
        </div>
      </div>

      {/* INFORMASI TERKINI (H0 s.d H+30) */}
      <section className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 p-4 sm:p-6 lg:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 pb-4 sm:pb-6 border-b border-slate-100">
          <div>
            <h2 className="text-base sm:text-lg lg:text-xl font-black text-blue-950 flex items-center gap-2">
              <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-blue-700 shrink-0" />
              <span>INFORMASI TERKINI & AGENDA KEGIATAN</span>
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
              Kalender kegiatan sekolah terpantau otomatis secara real-time
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => setEventFilterMode('h30')}
              className={`w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                eventFilterMode === 'h30'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>30 Hari ke Depan</span>
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                  eventFilterMode === 'h30' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {h30Events.length}
              </span>
            </button>
            <button
              onClick={() => setEventFilterMode('all')}
              className={`w-full sm:w-auto justify-center px-4 py-2.5 sm:py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                eventFilterMode === 'all'
                  ? 'bg-blue-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>Semua Agenda</span>
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
                  eventFilterMode === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                }`}
              >
                {events.length}
              </span>
            </button>
          </div>
        </div>

        {/* Event List by Month */}
        <div className="mt-6 space-y-7">
          {Object.keys(groupedEvents).length === 0 ? (
            <div className="text-center py-10 text-slate-500 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
              <Clock className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">Tidak ada agenda untuk periode ini.</p>
              <p className="text-xs text-slate-500 mt-0.5">Semua kegiatan dapat dilihat di menu Kalender Pendidikan.</p>
            </div>
          ) : (
            Object.entries(groupedEvents).map(([monthName, list]) => (
              <div key={monthName} className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-extrabold text-blue-900 uppercase tracking-wider">
                  <Calendar className="w-4 h-4 text-blue-600" />
                  <span>{monthName}</span>
                  <div className="flex-1 h-px bg-slate-200 ml-2" />
                </div>

                <div className="space-y-2.5">
                  {list.map((item) => {
                    const start = new Date(item.tanggal_awal_kegiatan);
                    const dayNum = !isNaN(start.getTime()) ? start.getDate() : 1;
                    const dayName = !isNaN(start.getTime())
                      ? start.toLocaleDateString('id-ID', { weekday: 'short' })
                      : '';

                    let end = new Date(start);
                    if (item.tanggal_akhir_kegiatan) {
                      const pEnd = new Date(item.tanggal_akhir_kegiatan);
                      if (!isNaN(pEnd.getTime())) end = pEnd;
                    }
                    end.setHours(23, 59, 59, 999);

                    let statusBadge = (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                        <Clock className="w-3 h-3" /> Belum Dilaksanakan
                      </span>
                    );

                    if (today > end) {
                      statusBadge = (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Sudah Dilaksanakan
                        </span>
                      );
                    } else if (today >= start && today <= end) {
                      statusBadge = (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 animate-pulse">
                          <Sparkles className="w-3 h-3" /> Sedang Berlangsung
                        </span>
                      );
                    }

                    return (
                      <div
                        key={item.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-2xl border border-slate-200 hover:border-blue-400 bg-white hover:bg-slate-50/70 transition shadow-xs gap-3 group"
                      >
                        <div className="flex items-start sm:items-center gap-3.5">
                          {/* Date Block */}
                          <div className="w-12 h-12 rounded-xl bg-slate-100 group-hover:bg-blue-50 border border-slate-200 flex flex-col items-center justify-center shrink-0 transition">
                            <span className="text-base font-black text-slate-900 group-hover:text-blue-700 leading-none">
                              {String(dayNum).padStart(2, '0')}
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 uppercase mt-0.5">
                              {dayName}
                            </span>
                          </div>

                          {/* Event info */}
                          <div>
                            <h4 className="text-sm font-bold text-slate-900 group-hover:text-blue-900 transition">
                              {item.nama_kegiatan}
                            </h4>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-500">
                              {statusBadge}
                              <span className="flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-teal-600" />
                                {item.tanggal_awal_kegiatan}
                                {item.tanggal_akhir_kegiatan && item.tanggal_akhir_kegiatan !== item.tanggal_awal_kegiatan
                                  ? ` s.d ${item.tanggal_akhir_kegiatan}`
                                  : ''}
                              </span>
                              {item.penanggung_jawab && (
                                <span className="flex items-center gap-1">
                                  <UserCheck className="w-3.5 h-3.5 text-indigo-600" />
                                  PJ: {item.penanggung_jawab}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Proposal Link */}
                        {item.proposal && (
                          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                            <a
                              href={item.proposal}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-blue-300 bg-slate-50 hover:bg-blue-50 text-blue-700 text-xs font-bold transition flex items-center gap-1.5"
                            >
                              <FileText className="w-3.5 h-3.5 text-red-500" />
                              <span>Lihat File</span>
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
