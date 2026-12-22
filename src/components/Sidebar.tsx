import React from 'react';
import {
  Home,
  FileCheck2,
  CalendarDays,
  Lightbulb,
  BarChart3,
  Users,
  Settings,
  Globe,
  ExternalLink,
  LogOut,
  X,
  GraduationCap,
  ChevronLeft,
  Award,
  Share2,
  CalendarX,
  Sparkles,
  MapPin
} from 'lucide-react';
import {
  isAdminOrKepsek,
  isTendikOrOBRole,
  isBKSubjectOrTeacher,
  canAccessDataGuru as checkCanAccessDataGuru,
  canAccessRekomendasi as checkCanAccessRekomendasi,
} from '../utils/roles';

export type NavItem =
  | 'beranda'
  | 'perangkat'
  | 'kaldik'
  | 'usulan'
  | 'nilai-murid'
  | 'eflayer'
  | 'ketidakhadiran'
  | 'piket'
  | 'penilaian'
  | 'rekomendasi'
  | 'data-guru'
  | 'db-manager';

export interface MenuItemConfig {
  id: NavItem;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  mobileIcon: React.ReactNode;
  externalUrl?: string;
  badge?: string;
  badgeColor?: string;
}

export const SIDEBAR_MENU_ITEMS: MenuItemConfig[] = [
  {
    id: 'beranda',
    label: 'Beranda Portal',
    shortLabel: 'Beranda',
    icon: <Home className="w-5 h-5 shrink-0" />,
    mobileIcon: <Home className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'kaldik',
    label: 'Kalender Pendidikan',
    shortLabel: 'Kaldik',
    icon: <CalendarDays className="w-5 h-5 text-sky-400 shrink-0" />,
    mobileIcon: <CalendarDays className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'usulan',
    label: 'Suara Guru & Aspirasi',
    shortLabel: 'Aspirasi',
    icon: <Lightbulb className="w-5 h-5 text-amber-400 shrink-0" />,
    mobileIcon: <Lightbulb className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'ketidakhadiran',
    label: 'Ketidakhadiran',
    shortLabel: 'Perizinan',
    icon: <CalendarX className="w-5 h-5 text-rose-400 shrink-0" />,
    mobileIcon: <CalendarX className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'piket',
    label: 'Piket Penyambutan',
    shortLabel: 'Piket',
    icon: <MapPin className="w-5 h-5 text-emerald-400 shrink-0" />,
    mobileIcon: <MapPin className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'eflayer',
    label: 'Update Eflayer',
    shortLabel: 'Eflayer',
    icon: <Share2 className="w-5 h-5 text-fuchsia-400 shrink-0" />,
    mobileIcon: <Share2 className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'perangkat',
    label: 'Perangkat Pembelajaran',
    shortLabel: 'Perangkat',
    icon: <FileCheck2 className="w-5 h-5 text-pink-400 shrink-0" />,
    mobileIcon: <FileCheck2 className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'nilai-murid',
    label: 'Nilai Mapel',
    shortLabel: 'Nilai',
    icon: <BarChart3 className="w-5 h-5 text-teal-400 shrink-0" />,
    mobileIcon: <BarChart3 className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'penilaian',
    label: 'Penilaian Kinerja',
    shortLabel: 'Kinerja',
    icon: <Award className="w-5 h-5 text-purple-400 shrink-0" />,
    mobileIcon: <Award className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'rekomendasi',
    label: 'Rekomendasi',
    shortLabel: 'Rekomendasi',
    icon: <Sparkles className="w-5 h-5 text-amber-400 shrink-0" />,
    mobileIcon: <Sparkles className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'data-guru',
    label: 'Data Guru & Rekap',
    shortLabel: 'Data Guru',
    icon: <Users className="w-5 h-5 text-indigo-400 shrink-0" />,
    mobileIcon: <Users className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'db-manager',
    label: 'Pengaturan',
    shortLabel: 'Pengaturan',
    icon: <Settings className="w-5 h-5 text-emerald-400 shrink-0" />,
    mobileIcon: <Settings className="w-4 h-4 shrink-0" />,
  },
];

export function getVisibleMenuItems(options: {
  role?: string;
  mapel?: string;
  isAdmin?: boolean;
  isWakasek?: boolean;
  canAccessDataGuru?: boolean;
  canAccessRekomendasi?: boolean;
}): MenuItemConfig[] {
  const role = options.role || 'Guru';
  const mapel = options.mapel || '';
  const isAdmin = options.isAdmin ?? isAdminOrKepsek({ role });
  const isWakasek = options.isWakasek ?? false;
  const hasDataGuruAccess = options.canAccessDataGuru ?? checkCanAccessDataGuru({ role });
  const hasRekomendasiAccess = options.canAccessRekomendasi ?? checkCanAccessRekomendasi({ role });
  const isTendikOrOB = isTendikOrOBRole({ role });
  const isBKTeacher = !isAdmin && !isWakasek && isBKSubjectOrTeacher({ role, mapel });

  return SIDEBAR_MENU_ITEMS.filter((item) => {
    if (item.id === 'data-guru') {
      return hasDataGuruAccess;
    }
    if (item.id === 'rekomendasi') {
      return hasRekomendasiAccess;
    }
    if (item.id === 'db-manager') {
      return isAdmin;
    }
    if (isTendikOrOB) {
      return (
        item.id === 'beranda' ||
        item.id === 'kaldik' ||
        item.id === 'usulan' ||
        item.id === 'eflayer' ||
        item.id === 'ketidakhadiran' ||
        item.id === 'piket' ||
        item.id === 'penilaian'
      );
    }
    if (isBKTeacher && item.id === 'nilai-murid') {
      return false;
    }
    return true;
  });
}

interface SidebarProps {
  currentTab: NavItem;
  onSelectTab: (tab: NavItem) => void;
  isOpen: boolean;
  onClose: () => void;
  isCollapsed?: boolean;
  onToggleCollapse?: () => void;
  role?: string;
  mapel?: string;
  isWakasek?: boolean;
  canAccessDataGuru?: boolean;
  canAccessRekomendasi?: boolean;
  onLogout: () => void;
  logoUrl?: string;
  schoolName?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isOpen,
  onClose,
  isCollapsed = false,
  onToggleCollapse,
  role = 'Guru',
  mapel = '',
  isWakasek = false,
  canAccessDataGuru: canAccessDataGuruProp,
  canAccessRekomendasi: canAccessRekomendasiProp,
  onLogout,
  logoUrl,
  schoolName,
}) => {
  const visibleMenuItems = getVisibleMenuItems({
    role,
    mapel,
    isWakasek,
    canAccessDataGuru: canAccessDataGuruProp,
    canAccessRekomendasi: canAccessRekomendasiProp,
  });

  const showCollapsed = isCollapsed && !isOpen;

  return (
    <>
      {/* Mobile Drawer Overlay */}
      {isOpen && (
        <div
          onClick={onClose}
          className="no-print fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 lg:hidden transition-opacity print:hidden"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`no-print print:hidden fixed top-0 left-0 bottom-0 z-50 bg-gradient-to-b from-slate-950 via-blue-950 to-slate-950 text-slate-100 flex flex-col transition-all duration-300 ease-in-out border-r border-white/10 shadow-2xl ${
          // Mobile: slide in/out
          isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${
          // Desktop: collapsed (80px) vs expanded width (260px)
          isCollapsed ? 'lg:w-20' : 'lg:w-64 w-72'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-20 border-b border-white/10 flex items-center shrink-0 transition-all ${
            showCollapsed ? 'justify-center px-0' : 'justify-between px-4'
          }`}
        >
          {showCollapsed ? (
            /* Centered Logo in Minimize Mode (No squishing, no cut-off) */
            <button
              onClick={onToggleCollapse}
              className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-sky-500/25 hover:scale-105 active:scale-95 transition-all overflow-hidden p-1"
              title="Perlebar Menu Sidebar"
            >
              {logoUrl ? (
                <img src={logoUrl} alt="Logo" className="w-full h-full object-contain rounded-xl bg-white p-0.5" />
              ) : (
                <GraduationCap className="w-5 h-5 shrink-0" />
              )}
            </button>
          ) : (
            /* Expanded Mode */
            <>
              <div className="flex items-center gap-3 overflow-hidden">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-sky-400 to-blue-600 flex items-center justify-center text-white shadow-lg shadow-sky-500/25 shrink-0 overflow-hidden p-1">
                  {logoUrl ? (
                    <img src={logoUrl} alt="Logo" className="w-full h-full object-contain rounded-xl bg-white p-0.5" />
                  ) : (
                    <GraduationCap className="w-5 h-5" />
                  )}
                </div>

                <div className="flex flex-col truncate">
                  <span className="font-extrabold text-sm tracking-wide text-white truncate">
                    AdminGuru
                  </span>
                  <span className="text-[11px] text-sky-300/80 font-medium truncate">
                    {schoolName || 'SMPIT Pondok Duta'}
                  </span>
                </div>
              </div>

              {onToggleCollapse && (
                <button
                  onClick={onToggleCollapse}
                  className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
                  title="Ciutkan Sidebar"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
            </>
          )}

          {/* Mobile Close Button */}
          {isOpen && (
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 lg:hidden transition"
              title="Tutup Menu"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Navigation Menu List */}
        <div className={`flex-1 overflow-y-auto py-4 space-y-1.5 custom-scrollbar ${showCollapsed ? 'px-2' : 'px-3'}`}>
          {!showCollapsed && (
            <div className="px-3 pt-1 pb-2 text-[10px] font-black text-slate-400/90 tracking-wider uppercase">
              Menu Utama
            </div>
          )}

          {visibleMenuItems.map((item) => {
            const isActive = item.id ? currentTab === item.id : false;

            return (
              <button
                key={item.label}
                onClick={() => {
                  if (item.id) {
                    onSelectTab(item.id);
                  }
                  if (window.innerWidth < 1024) onClose();
                }}
                title={showCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-xl text-xs font-semibold transition-all group relative cursor-pointer ${
                  showCollapsed
                    ? 'justify-center w-11 h-11 mx-auto p-0'
                    : 'justify-between px-3.5 py-3 gap-2.5'
                } ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/30'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {/* Icon + Label */}
                <div className={`flex items-center ${showCollapsed ? 'justify-center w-full' : 'gap-3 min-w-0 flex-1 truncate'}`}>
                  <span className={`${isActive ? 'text-white' : 'text-slate-400 group-hover:text-white'} transition-colors shrink-0`}>
                    {item.icon}
                  </span>

                  {!showCollapsed && (
                    <span className="truncate text-left">{item.label}</span>
                  )}
                </div>

                {/* External indicator (Non-wrapping single line) */}
                {!showCollapsed && item.externalUrl && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-white shrink-0" />
                  </div>
                )}

                {/* Tooltip for collapsed mode on desktop hover */}
                {showCollapsed && (
                  <div className="absolute left-full ml-3 px-3 py-1.5 bg-slate-900 text-white text-xs font-bold rounded-lg shadow-xl border border-white/10 pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-50 hidden lg:block">
                    {item.label}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Sidebar Footer */}
        <div className={`p-3 border-t border-white/10 bg-black/30 space-y-1.5 shrink-0 ${showCollapsed ? 'flex flex-col items-center' : ''}`}>
          <a
            href="https://smpitpondokduta.sch.id"
            target="_blank"
            rel="noopener noreferrer"
            title="Website Resmi SMPIT Pondok Duta"
            className={`flex items-center rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-white/10 transition border border-white/5 ${
              showCollapsed ? 'justify-center w-11 h-11 p-0' : 'w-full justify-between px-3 py-2'
            }`}
          >
            <div className={`flex items-center ${showCollapsed ? 'justify-center' : 'gap-2.5 truncate'}`}>
              <Globe className="w-4 h-4 text-sky-400 shrink-0" />
              {!showCollapsed && <span className="truncate">Website Sekolah</span>}
            </div>
            {!showCollapsed && <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
          </a>

          <button
            onClick={onLogout}
            title="Keluar / Logout"
            className={`flex items-center rounded-xl text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 transition ${
              showCollapsed ? 'justify-center w-11 h-11 p-0' : 'w-full gap-2.5 px-3 py-2'
            }`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!showCollapsed && <span>Keluar Akun</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
