import React, { useState, useEffect } from 'react';
import {
  Award,
  Users,
  ShieldCheck,
  Clock,
  Building2,
  Scale,
  FileDown,
  RefreshCw,
  Info,
  Sparkles,
  Settings,
} from 'lucide-react';
import { User, SchoolConfig, SemesterType } from '../types';
import { dbService } from '../db/storage';
import {
  penilaianService,
  DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
} from '../db/penilaianService';
import { eflyerService } from '../db/eflayerService';
import { isAdminOrKepsek, isWakasekRole } from '../utils/roles';
import { PenilaianRekanTab } from './penilaian/PenilaianRekanTab';
import { StatusPengisianTab } from './penilaian/StatusPengisianTab';
import { SupervisiTab } from './penilaian/SupervisiTab';
import { AbsensiTab } from './penilaian/AbsensiTab';
import { YayasanTab } from './penilaian/YayasanTab';
import { RaporDiktendikTab } from './penilaian/RaporDiktendikTab';
import { CetakRaporTab } from './penilaian/CetakRaporTab';
import { AnalisisAIPkgTab } from './penilaian/AnalisisAIPkgTab';

export type PenilaianTabType =
  | 'rekan'
  | 'status'
  | 'supervisi'
  | 'absensi'
  | 'yayasan'
  | 'rapor'
  | 'cetak'
  | 'ai-pkg';

interface PenilaianViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  requestedTab?: { tab: PenilaianTabType; nonce: number } | null;
  onActiveTabChange?: (tab: PenilaianTabType) => void;
  onOpenPenilaianSettings?: () => void;
}

export const PenilaianView: React.FC<PenilaianViewProps> = ({
  currentUser,
  config,
  allTeachers,
  requestedTab,
  onActiveTabChange,
  onOpenPenilaianSettings,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser, config);
  const isWakasek = isWakasekRole(currentUser, config);
  const canViewStatusPengisian = isAdmin || isWakasek;
  const canManageSupervisi = isAdmin || isWakasek;

  const PENILAIAN_SUBTAB_KEY = 'portal_guru_penilaian_subtab';
  const validPenilaianTabs: ReadonlyArray<PenilaianTabType> = [
    'rekan',
    'status',
    'supervisi',
    'absensi',
    'yayasan',
    'rapor',
    'cetak',
    'ai-pkg',
  ];

  const [activeTab, setActiveTab] = useState<PenilaianTabType>(() => {
    if (requestedTab?.tab && validPenilaianTabs.includes(requestedTab.tab)) {
      return requestedTab.tab;
    }
    try {
      const saved = localStorage.getItem(PENILAIAN_SUBTAB_KEY) as PenilaianTabType | null;
      if (saved && validPenilaianTabs.includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'rekan';
  });

  useEffect(() => {
    try {
      localStorage.setItem(PENILAIAN_SUBTAB_KEY, activeTab);
    } catch {
      // Ignore storage errors
    }
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    if (!requestedTab?.tab) return;
    setActiveTab(requestedTab.tab);
  }, [requestedTab]);
  const academicYear = config.academic_year || '2026/2027';
  const semester: SemesterType = config.semester_active || 'Semester 1';
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [teacherForPrint, setTeacherForPrint] = useState<User | null>(null);

  const activeGasUrl = config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!config.penilaian_apps_script_url) {
      dbService.updateConfig({ penilaian_apps_script_url: DEFAULT_PENILAIAN_APPS_SCRIPT_URL });
    }
  }, [config.penilaian_apps_script_url]);

  // Attach only if the one-time initial session sync hasn't completed yet
  useEffect(() => {
    let isActive = true;
    const needPenilaianSync = !penilaianService.isSyncFresh(activeGasUrl);
    const needEflyerSync = !eflyerService.hasFetchedThisSession();

    if (!needPenilaianSync && !needEflyerSync) {
      return;
    }

    if (needPenilaianSync) {
      setSyncing(true);
    }

    Promise.all([
      needPenilaianSync
        ? penilaianService.syncFromGAS(activeGasUrl)
        : Promise.resolve({ success: true, count: 0, fromCache: true }),
      needEflyerSync
        ? eflyerService.fetchSpreadsheetReports().catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([res]) => {
        if (!isActive) return;
        setRefreshTrigger((prev) => prev + 1);
        if (res && res.success && !res.fromCache) {
          setSyncMessage(`Berhasil memuat ${res.count} data terbaru dari database Google Spreadsheet.`);
          setTimeout(() => setSyncMessage(null), 4000);
        }
      })
      .catch((err) => {
        console.warn('Initial sync warning:', err);
      })
      .finally(() => {
        if (isActive && needPenilaianSync) {
          setSyncing(false);
        }
      });

    return () => {
      isActive = false;
    };
  }, [activeGasUrl]);

  const handleSyncRemote = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const [res] = await Promise.all([
        penilaianService.syncFromGAS(activeGasUrl, { force: true }),
        eflyerService.fetchSpreadsheetReports({ force: true }).catch(() => null),
      ]);
      setRefreshTrigger((prev) => prev + 1);
      if (res.success) {
        setSyncMessage(`Berhasil memuat ${res.count} data terbaru dari database Google Spreadsheet.`);
      } else {
        setSyncMessage(`Sinkronisasi gagal: ${res.error || 'Periksa URL Web App GAS Penilaian di menu Pengaturan.'}`);
      }
    } catch (err: any) {
      setSyncMessage(`Gagal menghubungi Google Apps Script: ${err.message || 'Coba ulangi beberapa saat lagi.'}`);
    } finally {
      setSyncing(false);
      setTimeout(() => setSyncMessage(null), 6000);
    }
  };

  const handleSelectTeacherForPrint = (teacher: User) => {
    setTeacherForPrint(teacher);
    setActiveTab('cetak');
  };

  // Access control route-guard:
  // - Status Pengisian Guru (admin / kepala sekolah / wakasek)
  // - Rapor Diktendik (hanya admin/kepala sekolah)
  // - Analisis PKG (hanya admin/kepala sekolah)
  useEffect(() => {
    if (activeTab === 'status' && !canViewStatusPengisian) {
      setActiveTab('rekan');
    } else if (!isAdmin && (activeTab === 'rapor' || activeTab === 'ai-pkg')) {
      setActiveTab('rekan');
    }
  }, [isAdmin, canViewStatusPengisian, activeTab]);

  const tabButtonClass = (isActive: boolean) =>
    `px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
      isActive
        ? 'bg-white text-purple-950 shadow-sm'
        : 'bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white'
    }`;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16 animate-in fade-in duration-300">
      {/* CLEAN HERO HEADER & TAB NAVIGATION */}
      <section className="no-print relative overflow-hidden rounded-2xl sm:rounded-3xl bg-linear-to-r from-purple-900 via-indigo-950 to-slate-950 text-white p-5 sm:p-7 shadow-xl border border-purple-800/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-purple-300">
              <Award className="w-4 h-4 shrink-0" />
              <span>Sistem Penilaian Kinerja Diktendik</span>
              <span aria-hidden="true">·</span>
              <span>{semester}</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-white">
              Penilaian Kinerja
            </h1>
            <p className="text-xs sm:text-sm text-purple-100/85 max-w-3xl leading-relaxed">
              Evaluasi terpadu Pendidik &amp; Tenaga Kependidikan mencakup Penilaian Rekan, Supervisi KBM &amp; Administrasi, Absensi, Kegiatan Yayasan, dan Rapor Diktendik.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin && onOpenPenilaianSettings && (
              <button
                type="button"
                onClick={onOpenPenilaianSettings}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                title="Buka pengaturan GAS & Spreadsheet Penilaian Kinerja"
              >
                <Settings className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                <span>Pengaturan GAS</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleSyncRemote}
              disabled={syncing}
              className="px-4 py-2.5 rounded-xl bg-white hover:bg-purple-50 disabled:bg-slate-200 text-purple-950 text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
              title="Sinkronkan data terbaru dengan Google Spreadsheet Penilaian"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-purple-700 shrink-0 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Menyinkronkan...' : 'Sinkronkan Data'}</span>
            </button>
          </div>
        </div>

        {/* CLEAN WRAPPING TAB BAR (NO CLIPPING / NO HORIZONTAL SCROLLBAR) */}
        <div className="relative z-10 mt-5 pt-4 border-t border-white/15">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('rekan')}
              className={tabButtonClass(activeTab === 'rekan')}
            >
              <Award className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'rekan' ? 'text-purple-700' : 'text-purple-300'}`} />
              <span>Penilaian Rekan</span>
            </button>

            {canViewStatusPengisian && (
              <button
                type="button"
                onClick={() => setActiveTab('status')}
                className={tabButtonClass(activeTab === 'status')}
              >
                <Users className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'status' ? 'text-purple-700' : 'text-sky-300'}`} />
                <span>Status Pengisian</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('supervisi')}
              className={tabButtonClass(activeTab === 'supervisi')}
            >
              <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'supervisi' ? 'text-purple-700' : 'text-purple-300'}`} />
              <span>{canManageSupervisi ? 'Supervisi' : 'Supervisi Saya'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('absensi')}
              className={tabButtonClass(activeTab === 'absensi')}
            >
              <Clock className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'absensi' ? 'text-purple-700' : 'text-sky-300'}`} />
              <span>{isAdmin ? 'Absensi' : 'Absensi Saya'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('yayasan')}
              className={tabButtonClass(activeTab === 'yayasan')}
            >
              <Building2 className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'yayasan' ? 'text-purple-700' : 'text-emerald-300'}`} />
              <span>Kegiatan Yayasan</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('rapor')}
                className={tabButtonClass(activeTab === 'rapor')}
              >
                <Scale className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'rapor' ? 'text-purple-700' : 'text-amber-300'}`} />
                <span>Rapor Diktendik</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('cetak')}
              className={tabButtonClass(activeTab === 'cetak')}
            >
              <FileDown className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'cetak' ? 'text-purple-700' : 'text-fuchsia-300'}`} />
              <span>{isAdmin ? 'Unduh Rapor' : 'Rapor Saya'}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('ai-pkg')}
                className={tabButtonClass(activeTab === 'ai-pkg')}
              >
                <Sparkles className={`w-3.5 h-3.5 shrink-0 ${activeTab === 'ai-pkg' ? 'text-purple-700' : 'text-amber-300'}`} />
                <span>Analisis PKG</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Sync Status Banner */}
      {syncMessage && (
        <div className="no-print p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl text-xs font-semibold text-indigo-950 flex items-center gap-2 animate-in fade-in">
          <Info className="w-4 h-4 text-indigo-700 shrink-0" />
          <span>{syncMessage}</span>
        </div>
      )}

      {/* TAB CONTENT RENDERING */}
      {activeTab === 'rekan' && (
        <PenilaianRekanTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          activeGasUrl={activeGasUrl}
          refreshTrigger={refreshTrigger}
          onDataUpdated={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}

      {activeTab === 'status' && canViewStatusPengisian && (
        <StatusPengisianTab
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          refreshTrigger={refreshTrigger}
          config={config}
        />
      )}

      {activeTab === 'supervisi' && (
        <SupervisiTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          activeGasUrl={activeGasUrl}
          refreshTrigger={refreshTrigger}
          onDataUpdated={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}

      {activeTab === 'absensi' && (
        <AbsensiTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          activeGasUrl={activeGasUrl}
          refreshTrigger={refreshTrigger}
          onDataUpdated={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}

      {activeTab === 'yayasan' && (
        <YayasanTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          activeGasUrl={activeGasUrl}
          refreshTrigger={refreshTrigger}
          onDataUpdated={() => setRefreshTrigger((prev) => prev + 1)}
        />
      )}

      {activeTab === 'rapor' && (
        <RaporDiktendikTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          refreshTrigger={refreshTrigger}
          activeGasUrl={activeGasUrl}
          onSelectTeacherForPrint={handleSelectTeacherForPrint}
        />
      )}

      {activeTab === 'cetak' && (
        <CetakRaporTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          refreshTrigger={refreshTrigger}
          initialSelectedTeacher={teacherForPrint}
        />
      )}

      {activeTab === 'ai-pkg' && isAdmin && (
        <AnalisisAIPkgTab
          currentUser={currentUser}
          config={config}
          allTeachers={allTeachers}
          academicYear={academicYear}
          semester={semester}
          isAdmin={isAdmin}
          refreshTrigger={refreshTrigger}
          activeGasUrl={activeGasUrl}
        />
      )}
    </div>
  );
};
