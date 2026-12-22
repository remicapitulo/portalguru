import React, { useState, useEffect } from 'react';
import { X, MessageCircle, Mail, ExternalLink } from 'lucide-react';
import { dbService } from './db/storage';
import { spreadsheetService } from './db/spreadsheetService';
import { penilaianService } from './db/penilaianService';
import { eflyerService } from './db/eflayerService';
import { AppDatabase, User } from './types';
import { Navbar } from './components/Navbar';
import { Sidebar, NavItem } from './components/Sidebar';
import { MobileBottomNav } from './components/MobileBottomNav';
import { LoginModal } from './components/LoginModal';
import { BerandaView } from './components/BerandaView';
import { PerangkatView } from './components/PerangkatView';
import { KaldikView } from './components/KaldikView';
import { UsulanView } from './components/UsulanView';
import { NilaiMuridView } from './components/NilaiMuridView';
import { DataGuruView } from './components/DataGuruView';
import { DatabaseManagerView, SettingsSectionType } from './components/DatabaseManagerView';
import { ReportPrintView } from './components/ReportPrintView';
import { UpdateEflyerView } from './components/UpdateEflyerView';
import { PenilaianView, PenilaianTabType } from './components/PenilaianView';
import { RekomendasiView } from './components/RekomendasiView';
import { KetidakhadiranView } from './components/KetidakhadiranView';
import { PiketView } from './components/PiketView';
import { PWAInstallButton } from './components/PWAInstallButton';
import {
  isAdminOrKepsek,
  isWakasekRole,
  isTendikOrOBRole,
  isBKSubjectOrTeacher,
  canAccessDataGuru,
  canAccessRekomendasi,
} from './utils/roles';

const VALID_TABS: ReadonlyArray<NavItem | 'report-print'> = [
  'beranda',
  'perangkat',
  'kaldik',
  'usulan',
  'nilai-murid',
  'eflayer',
  'ketidakhadiran',
  'piket',
  'penilaian',
  'rekomendasi',
  'data-guru',
  'db-manager',
  'report-print',
];

const VALID_SETTINGS_SECTIONS: ReadonlyArray<SettingsSectionType> = [
  'pimpinan',
  'spreadsheet',
  'code',
  'install',
  'penilaian',
  'eflayer',
];

const TAB_STORAGE_KEY = 'portal_guru_active_tab';
const SETTINGS_SECTION_STORAGE_KEY = 'portal_guru_settings_section';

function getInitialTab(): NavItem | 'report-print' {
  try {
    const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
    const normalizedHash = (rawHash === 'jurnal' ? 'nilai-murid' : rawHash) as NavItem | 'report-print';
    if (VALID_TABS.includes(normalizedHash)) {
      return normalizedHash;
    }
    const rawSaved = localStorage.getItem(TAB_STORAGE_KEY);
    const normalizedSaved = (rawSaved === 'jurnal' ? 'nilai-murid' : rawSaved) as NavItem | 'report-print' | null;
    if (normalizedSaved && VALID_TABS.includes(normalizedSaved)) {
      return normalizedSaved;
    }
  } catch {
    // Ignore storage/location access errors
  }
  return 'beranda';
}

function getInitialSettingsSection(): SettingsSectionType {
  try {
    const savedSection = localStorage.getItem(SETTINGS_SECTION_STORAGE_KEY) as SettingsSectionType | null;
    if (savedSection && VALID_SETTINGS_SECTIONS.includes(savedSection)) {
      return savedSection;
    }
  } catch {
    // Ignore storage access errors
  }
  return 'pimpinan';
}

export default function App() {
  const [db, setDb] = useState<AppDatabase>(dbService.getDatabase());
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    return dbService.getLoggedInUser();
  });

  const [currentTab, setCurrentTab] = useState<NavItem | 'report-print'>(() => getInitialTab());
  const [dbManagerSection, setDbManagerSection] = useState<SettingsSectionType>(() => getInitialSettingsSection());
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(() => !dbService.getLoggedInUser());
  const [developerModalOpen, setDeveloperModalOpen] = useState(false);
  const [ketidakhadiranTabRequest, setKetidakhadiranTabRequest] = useState<{
    tab: 'daftar' | 'kalender' | 'form' | 'rekap' | 'spreadsheet';
    nonce: number;
  } | null>(null);
  const [ketidakhadiranActiveTab, setKetidakhadiranActiveTab] = useState<
    'daftar' | 'kalender' | 'form' | 'rekap' | 'spreadsheet'
  >(() => {
    try {
      const saved = localStorage.getItem('portal_guru_ketidakhadiran_subtab');
      if (saved === 'daftar' || saved === 'kalender' || saved === 'form' || saved === 'rekap' || saved === 'spreadsheet') {
        return saved;
      }
    } catch {}
    return 'daftar';
  });

  const [eflayerTabRequest, setEflayerTabRequest] = useState<{
    tab: 'form' | 'progress' | 'exemptions';
    nonce: number;
  } | null>(null);
  const [eflayerActiveTab, setEflayerActiveTab] = useState<'form' | 'progress' | 'exemptions'>(() => {
    try {
      const saved = localStorage.getItem('portal_guru_eflayer_subtab');
      if (saved === 'form' || saved === 'progress' || saved === 'exemptions') {
        return saved;
      }
    } catch {}
    return 'form';
  });

  const [perangkatFocusNonce, setPerangkatFocusNonce] = useState<number>(0);

  const [piketTabRequest, setPiketTabRequest] = useState<{
    tab: 'kehadiran' | 'laporan';
    nonce: number;
  } | null>(null);
  const [piketActiveTab, setPiketActiveTab] = useState<'kehadiran' | 'laporan'>(() => {
    try {
      const saved = localStorage.getItem('portal_guru_piket_subtab');
      if (saved === 'kehadiran' || saved === 'laporan') {
        return saved;
      }
    } catch {}
    return 'kehadiran';
  });

  const [kaldikAddNonce, setKaldikAddNonce] = useState<number>(0);
  const [usulanFormNonce, setUsulanFormNonce] = useState<number>(0);

  const [nilaiViewModeRequest, setNilaiViewModeRequest] = useState<{
    mode: 'academic' | 'calendar';
    nonce: number;
  } | null>(null);
  const [nilaiActiveMode, setNilaiActiveMode] = useState<'academic' | 'calendar'>('academic');

  const [penilaianTabRequest, setPenilaianTabRequest] = useState<{
    tab: PenilaianTabType;
    nonce: number;
  } | null>(null);
  const [penilaianActiveTab, setPenilaianActiveTab] = useState<PenilaianTabType>(() => {
    try {
      const saved = localStorage.getItem('portal_guru_penilaian_subtab') as PenilaianTabType | null;
      if (
        saved === 'rekan' ||
        saved === 'status' ||
        saved === 'supervisi' ||
        saved === 'absensi' ||
        saved === 'yayasan' ||
        saved === 'rapor' ||
        saved === 'cetak' ||
        saved === 'ai-pkg'
      ) {
        return saved;
      }
    } catch {}
    return 'rekan';
  });

  // Subscribe to database changes and auto-sync from spreadsheet
  useEffect(() => {
    const unsubscribe = dbService.subscribe((updatedDb) => {
      setDb({ ...updatedDb });
    });

    // Initial one-time background sync from Google Spreadsheets (Main DB, Penilaian DB, & Eflyer DB)
    spreadsheetService.syncAll().catch((err) => {
      console.warn('Initial spreadsheet sync warning:', err);
    });

    const activePenilaianGasUrl = db.config.penilaian_apps_script_url;
    penilaianService.syncFromGAS(activePenilaianGasUrl).catch((err) => {
      console.warn('Initial penilaian spreadsheet sync warning:', err);
    });

    eflyerService.fetchSpreadsheetReports().catch((err) => {
      console.warn('Initial eflyer spreadsheet sync warning:', err);
    });

    return unsubscribe;
  }, []);

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    dbService.setLoggedInUser(user);
  };

  const handleLogout = () => {
    setCurrentUser(null);
    dbService.setLoggedInUser(null);
    setLoginModalOpen(true);
  };

  const handleAuthenticate = (nip: string, pass: string) => {
    return dbService.authenticate(nip, pass);
  };

  const teachers = dbService.getTeachers();

  const isAdmin = isAdminOrKepsek(currentUser, db.config);
  const isWakasek = isWakasekRole(currentUser, db.config);
  const hasDataGuruAccess = canAccessDataGuru(currentUser, db.config);
  const hasRekomendasiAccess = canAccessRekomendasi(currentUser, db.config);
  const isTendikOrOB = isTendikOrOBRole(currentUser);
  const isBKTeacher = !isAdmin && !isWakasek && isBKSubjectOrTeacher(currentUser);

  // Persist active tab to localStorage and URL hash so page refresh keeps the active menu
  useEffect(() => {
    try {
      localStorage.setItem(TAB_STORAGE_KEY, currentTab);
      const targetHash = `#${currentTab}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    } catch {
      // Ignore storage/history errors
    }
  }, [currentTab]);

  // Persist active settings section across reloads
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_SECTION_STORAGE_KEY, dbManagerSection);
    } catch {
      // Ignore storage errors
    }
  }, [dbManagerSection]);

  // Sync if user changes URL hash manually or via browser navigation
  useEffect(() => {
    const handleHashChange = () => {
      const rawHash = window.location.hash.replace(/^#\/?/, '').trim();
      const hashTab = (rawHash === 'jurnal' ? 'nilai-murid' : rawHash) as NavItem | 'report-print';
      if (VALID_TABS.includes(hashTab)) {
        setCurrentTab(hashTab);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Route-guard: Automatically redirect users back to Beranda if attempting to open restricted menus
  useEffect(() => {
    if (!hasDataGuruAccess && (currentTab === 'data-guru' || currentTab === 'report-print')) {
      setCurrentTab('beranda');
      return;
    }
    if (!hasRekomendasiAccess && currentTab === 'rekomendasi') {
      setCurrentTab('beranda');
      return;
    }
    if (!isAdmin && currentTab === 'db-manager') {
      setCurrentTab('beranda');
      return;
    }
    if (isTendikOrOB && (currentTab === 'perangkat' || currentTab === 'nilai-murid')) {
      setCurrentTab('beranda');
      return;
    }
    if (isBKTeacher && currentTab === 'nilai-murid') {
      setCurrentTab('beranda');
      return;
    }
  }, [isAdmin, hasDataGuruAccess, hasRekomendasiAccess, isTendikOrOB, isBKTeacher, currentTab]);

  const effectiveTab: NavItem | 'report-print' =
    (!hasDataGuruAccess && (currentTab === 'data-guru' || currentTab === 'report-print')) ||
    (!hasRekomendasiAccess && currentTab === 'rekomendasi') ||
    (!isAdmin && currentTab === 'db-manager') ||
    (isTendikOrOB && (currentTab === 'perangkat' || currentTab === 'nilai-murid')) ||
    (isBKTeacher && currentTab === 'nilai-murid')
      ? 'beranda'
      : currentTab;

  const hasMobileBottomNav =
    effectiveTab === 'beranda' ||
    effectiveTab === 'kaldik' ||
    effectiveTab === 'usulan' ||
    effectiveTab === 'ketidakhadiran' ||
    effectiveTab === 'piket' ||
    effectiveTab === 'eflayer' ||
    effectiveTab === 'perangkat' ||
    effectiveTab === 'nilai-murid' ||
    effectiveTab === 'penilaian';

  return (
    <div className="min-h-screen bg-slate-50 flex antialiased text-slate-900 selection:bg-blue-600 selection:text-white overflow-x-hidden">
      {/* Sidebar: Fixed on left with smooth collapse / expand and mobile drawer */}
      <Sidebar
        currentTab={effectiveTab === 'report-print' ? 'data-guru' : effectiveTab}
        onSelectTab={(tab) => {
          setKetidakhadiranTabRequest(null);
          setEflayerTabRequest(null);
          setPerangkatFocusNonce(0);
          setPiketTabRequest(null);
          setKaldikAddNonce(0);
          setUsulanFormNonce(0);
          setNilaiViewModeRequest(null);
          setPenilaianTabRequest(null);
          if (!hasDataGuruAccess && tab === 'data-guru') {
            setCurrentTab('beranda');
          } else if (!hasRekomendasiAccess && tab === 'rekomendasi') {
            setCurrentTab('beranda');
          } else if (!isAdmin && tab === 'db-manager') {
            setCurrentTab('beranda');
          } else if (isTendikOrOB && (tab === 'perangkat' || tab === 'nilai-murid')) {
            setCurrentTab('beranda');
          } else if (isBKTeacher && tab === 'nilai-murid') {
            setCurrentTab('beranda');
          } else {
            setCurrentTab(tab);
          }
        }}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        isCollapsed={isDesktopCollapsed}
        onToggleCollapse={() => setIsDesktopCollapsed(!isDesktopCollapsed)}
        role={isAdmin ? 'Administrator' : (currentUser?.role || 'Guru')}
        mapel={currentUser?.mapel || ''}
        isWakasek={isWakasek}
        canAccessDataGuru={hasDataGuruAccess}
        canAccessRekomendasi={hasRekomendasiAccess}
        onLogout={handleLogout}
        logoUrl={db.config.school_logo_url}
        schoolName={db.config.school_name}
      />

      {/* Main Right Column: Topbar + Dynamic Page Content + Footer */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 print:pl-0 overflow-x-hidden ${
          isDesktopCollapsed ? 'lg:pl-20' : 'lg:pl-64'
        }`}
      >
        {/* Topbar: Indented alongside Sidebar so it's NEVER overlapped or clipped */}
        <div className="no-print">
          <Navbar
            currentUser={currentUser}
            config={db.config}
            currentTab={effectiveTab}
            onToggleMobileSidebar={() => setSidebarOpen(!sidebarOpen)}
            isDesktopCollapsed={isDesktopCollapsed}
            onToggleDesktopCollapse={() => setIsDesktopCollapsed(!isDesktopCollapsed)}
            onLogout={handleLogout}
            onOpenLogin={() => setLoginModalOpen(true)}
            onOpenDbManager={isAdmin ? () => {
              setDbManagerSection('pimpinan');
              setCurrentTab('db-manager');
            } : undefined}
          />
        </div>

        {/* Dynamic Page Body */}
        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 print:p-0 min-w-0">
          {effectiveTab === 'beranda' && (
            <BerandaView
              currentUser={currentUser}
              config={db.config}
              events={db.events}
              db={db}
              onNavigate={(tab) => {
                setKetidakhadiranTabRequest(null);
                setEflayerTabRequest(null);
                setPerangkatFocusNonce(0);
                setPiketTabRequest(null);
                setKaldikAddNonce(0);
                setUsulanFormNonce(0);
                setNilaiViewModeRequest(null);
                setPenilaianTabRequest(null);
                if (!hasDataGuruAccess && tab === 'data-guru') {
                  setCurrentTab('beranda');
                } else if (!hasRekomendasiAccess && tab === 'rekomendasi') {
                  setCurrentTab('beranda');
                } else if (!isAdmin && tab === 'db-manager') {
                  setCurrentTab('beranda');
                } else if (isTendikOrOB && (tab === 'perangkat' || tab === 'nilai-murid')) {
                  setCurrentTab('beranda');
                } else if (isBKTeacher && tab === 'nilai-murid') {
                  setCurrentTab('beranda');
                } else {
                  setCurrentTab(tab);
                }
              }}
              onOpenEflayer={() => {
                try {
                  localStorage.setItem('portal_guru_eflayer_subtab', 'form');
                } catch {
                  // Ignore storage errors
                }
                setEflayerTabRequest((prev) => ({
                  tab: 'form',
                  nonce: (prev?.nonce ?? 0) + 1,
                }));
                setCurrentTab('eflayer');
              }}
              onOpenPerangkat={() => {
                if (isTendikOrOB) {
                  setCurrentTab('beranda');
                  return;
                }
                setPerangkatFocusNonce((prev) => prev + 1);
                setCurrentTab('perangkat');
              }}
              onOpenPerizinan={() => {
                try {
                  localStorage.setItem('portal_guru_ketidakhadiran_subtab', 'form');
                } catch {
                  // Ignore storage errors
                }
                setKetidakhadiranTabRequest((prev) => ({
                  tab: 'form',
                  nonce: (prev?.nonce ?? 0) + 1,
                }));
                setCurrentTab('ketidakhadiran');
              }}
              onOpenPiket={() => {
                try {
                  localStorage.setItem('portal_guru_piket_subtab', 'kehadiran');
                } catch {
                  // Ignore storage errors
                }
                setPiketTabRequest((prev) => ({
                  tab: 'kehadiran',
                  nonce: (prev?.nonce ?? 0) + 1,
                }));
                setCurrentTab('piket');
              }}
            />
          )}

          {currentTab === 'perangkat' && (
            <PerangkatView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              focusUploadNonce={perangkatFocusNonce}
              onOpenReportPrint={hasDataGuruAccess ? () => setCurrentTab('report-print') : undefined}
            />
          )}

          {currentTab === 'kaldik' && (
            <KaldikView
              currentUser={currentUser}
              config={db.config}
              events={db.events}
              openAddNonce={kaldikAddNonce}
            />
          )}

          {currentTab === 'usulan' && (
            <UsulanView
              currentUser={currentUser}
              usulanList={db.usulanList}
              openFormNonce={usulanFormNonce}
            />
          )}

          {currentTab === 'nilai-murid' && (
            <NilaiMuridView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              requestedViewMode={nilaiViewModeRequest}
              onViewModeChange={setNilaiActiveMode}
              onOpenPenilaianSettings={isAdmin ? () => {
                setDbManagerSection('penilaian');
                setCurrentTab('db-manager');
              } : undefined}
            />
          )}

          {currentTab === 'eflayer' && (
            <UpdateEflyerView
              currentUser={currentUser}
              db={db}
              config={db.config}
              requestedTab={eflayerTabRequest}
              onActiveTabChange={setEflayerActiveTab}
              onOpenEflyerSettings={isAdmin ? () => {
                setDbManagerSection('eflayer');
                setCurrentTab('db-manager');
              } : undefined}
            />
          )}

          {currentTab === 'ketidakhadiran' && (
            <KetidakhadiranView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              ketidakhadiranList={db.ketidakhadiranList || []}
              requestedTab={ketidakhadiranTabRequest}
              onActiveTabChange={setKetidakhadiranActiveTab}
            />
          )}

          {currentTab === 'piket' && (
            <PiketView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              piketList={db.piketList || []}
              requestedTab={piketTabRequest}
              onActiveTabChange={setPiketActiveTab}
            />
          )}

          {currentTab === 'penilaian' && (
            <PenilaianView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              requestedTab={penilaianTabRequest}
              onActiveTabChange={setPenilaianActiveTab}
              onOpenPenilaianSettings={isAdmin ? () => {
                setDbManagerSection('penilaian');
                setCurrentTab('db-manager');
              } : undefined}
            />
          )}

          {effectiveTab === 'rekomendasi' && hasRekomendasiAccess && (
            <RekomendasiView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              onOpenAnalisisPkg={() => {
                try {
                  localStorage.setItem('portal_guru_penilaian_subtab', 'ai-pkg');
                } catch {}
                setPenilaianActiveTab('ai-pkg');
                setPenilaianTabRequest((prev) => ({
                  tab: 'ai-pkg',
                  nonce: (prev?.nonce ?? 0) + 1,
                }));
                setCurrentTab('penilaian');
              }}
              onOpenPenilaianSettings={isAdmin ? () => {
                setDbManagerSection('penilaian');
                setCurrentTab('db-manager');
              } : undefined}
            />
          )}

          {currentTab === 'data-guru' && hasDataGuruAccess && (
            <DataGuruView
              currentUser={currentUser}
              config={db.config}
              allTeachers={teachers}
              db={db}
              onOpenReportPrint={() => setCurrentTab('report-print')}
            />
          )}

          {currentTab === 'db-manager' && isAdmin && (
            <DatabaseManagerView
              db={db}
              config={db.config}
              onOpenReportPrint={() => setCurrentTab('report-print')}
              initialSection={dbManagerSection}
              onSectionChange={setDbManagerSection}
            />
          )}

          {currentTab === 'report-print' && hasDataGuruAccess && (
            <ReportPrintView
              db={db}
              config={db.config}
              onBack={() => setCurrentTab('data-guru')}
            />
          )}
        </main>

        {/* Global Footer */}
        <footer
          className={`no-print mt-auto pt-5 px-4 sm:px-6 lg:px-8 border-t border-slate-200/80 text-xs text-slate-500 bg-white/60 ${
            hasMobileBottomNav ? 'pb-24 lg:pb-5' : 'pb-5'
          }`}
        >
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left">
            <div className="space-y-0.5">
              <p>
                &copy; {new Date().getFullYear()} <strong>{db.config.school_name}</strong>. Seluruh Hak Cipta Dilindungi.
              </p>
              <p className="italic text-slate-400 text-[11px]">
                &ldquo;Mendidik dengan Hati, Mengajar dengan Inspirasi, Mengelola dengan Rapi.&rdquo;
              </p>
            </div>
            <p className="text-xs text-slate-500 shrink-0">
              Dibuat Oleh:{' '}
              <button
                type="button"
                onClick={() => setDeveloperModalOpen(true)}
                className="font-bold text-emerald-600 hover:text-emerald-700 hover:underline transition cursor-pointer"
              >
                Abu Haripin
              </button>
            </p>
          </div>
        </footer>
      </div>

      {/* Authentication Modal */}
      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onLoginSuccess={handleLoginSuccess}
        onAuthenticate={handleAuthenticate}
      />

      {/* Hubungi Pengembang Modal */}
      {developerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setDeveloperModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-slate-900 text-white rounded-3xl shadow-2xl border border-slate-700/80 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-black text-base text-white tracking-tight">
                  Hubungi Pengembang
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Abu Haripin &middot; Jasa Pembuatan Aplikasi Web &amp; PWA
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeveloperModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Tertarik memesan aplikasi web, sistem SPMB sekolah, atau sistem manajemen lainnya? Silakan pilih saluran komunikasi berikut:
            </p>

            <div className="space-y-3">
              <a
                href="https://wa.me/6285310999527"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-emerald-950/50 hover:bg-emerald-950/80 border border-emerald-500/40 hover:border-emerald-400 transition group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-emerald-400 leading-tight">
                      Chat via WhatsApp
                    </p>
                    <p className="text-xs text-slate-200 font-mono mt-0.5">
                      0853-1099-9527
                    </p>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-emerald-400 group-hover:translate-x-0.5 transition shrink-0" />
              </a>

              <a
                href="mailto:abuharipin@gmail.com"
                className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-sky-950/50 hover:bg-sky-950/80 border border-sky-500/40 hover:border-sky-400 transition group"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-sky-400 leading-tight">
                      Kirim Email
                    </p>
                    <p className="text-xs text-slate-200 truncate mt-0.5">
                      abuharipin@gmail.com
                    </p>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-sky-400 group-hover:translate-x-0.5 transition shrink-0" />
              </a>
            </div>

            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setDeveloperModalOpen(false)}
                className="px-5 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Mobile Fixed Bottom Contextual Shortcut Navigation */}
      <MobileBottomNav
        activeMainTab={effectiveTab}
        isAdmin={isAdmin}
        isWakasek={isWakasek}
        onOpenPiket={() => {
          try {
            localStorage.setItem('portal_guru_piket_subtab', 'kehadiran');
          } catch {}
          setPiketActiveTab('kehadiran');
          setPiketTabRequest((prev) => ({
            tab: 'kehadiran',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
          setCurrentTab('piket');
        }}
        onOpenPerizinan={() => {
          try {
            localStorage.setItem('portal_guru_ketidakhadiran_subtab', 'form');
          } catch {}
          setKetidakhadiranActiveTab('form');
          setKetidakhadiranTabRequest((prev) => ({
            tab: 'form',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
          setCurrentTab('ketidakhadiran');
        }}
        onOpenEflayer={() => {
          try {
            localStorage.setItem('portal_guru_eflayer_subtab', 'form');
          } catch {}
          setEflayerActiveTab('form');
          setEflayerTabRequest((prev) => ({
            tab: 'form',
            nonce: (prev?.nonce ?? 0) + 1,
          }));
          setCurrentTab('eflayer');
        }}
        onOpenKaldik={() => {
          setKaldikAddNonce(0);
          setCurrentTab('kaldik');
        }}
        onOpenKaldikAdd={() => {
          setKaldikAddNonce((prev) => prev + 1);
        }}
        onOpenUsulanForm={() => {
          setUsulanFormNonce((prev) => prev + 1);
        }}
        ketidakhadiranTab={ketidakhadiranActiveTab}
        onSelectKetidakhadiranTab={(tab) => {
          setKetidakhadiranActiveTab(tab);
          setKetidakhadiranTabRequest((prev) => ({
            tab,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        piketTab={piketActiveTab}
        onSelectPiketTab={(tab) => {
          setPiketActiveTab(tab);
          setPiketTabRequest((prev) => ({
            tab,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        eflayerTab={eflayerActiveTab}
        onSelectEflayerTab={(tab) => {
          setEflayerActiveTab(tab);
          setEflayerTabRequest((prev) => ({
            tab,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        onOpenPerangkatLaporan={() => {
          if (hasDataGuruAccess) {
            setCurrentTab('report-print');
          } else {
            document.getElementById('perangkat-progress-section')?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }
        }}
        nilaiMode={nilaiActiveMode}
        onSelectNilaiMode={(mode) => {
          setNilaiActiveMode(mode);
          setNilaiViewModeRequest((prev) => ({
            mode,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
        penilaianTab={penilaianActiveTab}
        onSelectPenilaianTab={(tab) => {
          setPenilaianActiveTab(tab);
          setPenilaianTabRequest((prev) => ({
            tab,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }}
      />
      {/* Floating PWA Install Button (Auto-hides if installed) */}
      <PWAInstallButton variant="floating" />
    </div>
  );
}
