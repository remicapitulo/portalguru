import React, { useEffect, useState } from 'react';
import {
  MapPin,
  CalendarX,
  Share2,
  CalendarDays,
  PlusCircle,
  MessageSquarePlus,
  ClipboardList,
  FileBarChart2,
  UserCheck,
  BarChart3,
  FileEdit,
  Award,
  Users,
  ShieldCheck,
  Clock,
  MoreHorizontal,
  Building2,
  Scale,
  FileDown,
  Sparkles,
  X,
} from 'lucide-react';
import { NavItem } from './Sidebar';
import type { PenilaianTabType } from './PenilaianView';

export type KetidakhadiranSubTab = 'daftar' | 'kalender' | 'form' | 'rekap' | 'spreadsheet';
export type PiketSubTab = 'kehadiran' | 'laporan';
export type EflayerSubTab = 'form' | 'progress' | 'exemptions';
export type NilaiMode = 'academic' | 'calendar';

interface ShortcutButtonConfig {
  id: string;
  label: string;
  icon: React.ReactNode;
  active?: boolean;
  accentClass?: string;
  isPrimaryAction?: boolean;
  onClick: () => void;
}

interface MobileBottomNavProps {
  activeMainTab: NavItem | 'report-print';
  isAdmin: boolean;
  isWakasek: boolean;
  // 1. Beranda shortcuts
  onOpenPiket: () => void;
  onOpenPerizinan: () => void;
  onOpenEflayer: () => void;
  onOpenKaldik: () => void;
  // 2. Kalender Pendidikan
  onOpenKaldikAdd: () => void;
  // 3. Suara Guru & Aspirasi
  onOpenUsulanForm: () => void;
  // 4. Ketidakhadiran
  ketidakhadiranTab: KetidakhadiranSubTab;
  onSelectKetidakhadiranTab: (tab: 'form' | 'daftar' | 'rekap') => void;
  // 5. Piket Penyambutan
  piketTab: PiketSubTab;
  onSelectPiketTab: (tab: PiketSubTab) => void;
  // 6. Update Eflayer
  eflayerTab: EflayerSubTab;
  onSelectEflayerTab: (tab: 'form' | 'progress') => void;
  // 7. Perangkat Pembelajaran
  onOpenPerangkatLaporan: () => void;
  // 8. Nilai Mapel
  nilaiMode: NilaiMode;
  onSelectNilaiMode: (mode: NilaiMode) => void;
  // 9. Penilaian Kinerja
  penilaianTab: PenilaianTabType;
  onSelectPenilaianTab: (tab: PenilaianTabType) => void;
}

const PENILAIAN_MORE_TABS: ReadonlyArray<PenilaianTabType> = [
  'yayasan',
  'rapor',
  'cetak',
  'ai-pkg',
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeMainTab,
  isAdmin,
  isWakasek,
  onOpenPiket,
  onOpenPerizinan,
  onOpenEflayer,
  onOpenKaldik,
  onOpenKaldikAdd,
  onOpenUsulanForm,
  ketidakhadiranTab,
  onSelectKetidakhadiranTab,
  piketTab,
  onSelectPiketTab,
  eflayerTab,
  onSelectEflayerTab,
  onOpenPerangkatLaporan,
  nilaiMode,
  onSelectNilaiMode,
  penilaianTab,
  onSelectPenilaianTab,
}) => {
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);

  // Tutup bottom sheet Menu Lain otomatis saat berpindah halaman utama
  useEffect(() => {
    if (activeMainTab !== 'penilaian') {
      setMoreSheetOpen(false);
    }
  }, [activeMainTab]);

  const canViewStatusPengisian = isAdmin || isWakasek;

  let shortcuts: ShortcutButtonConfig[] = [];

  switch (activeMainTab) {
    case 'beranda':
      shortcuts = [
        {
          id: 'beranda-piket',
          label: 'Piket',
          icon: <MapPin className="w-4 h-4 shrink-0" />,
          accentClass: 'text-emerald-600',
          onClick: onOpenPiket,
        },
        {
          id: 'beranda-perizinan',
          label: 'Perizinan',
          icon: <CalendarX className="w-4 h-4 shrink-0" />,
          accentClass: 'text-rose-600',
          onClick: onOpenPerizinan,
        },
        {
          id: 'beranda-eflayer',
          label: 'Eflayer',
          icon: <Share2 className="w-4 h-4 shrink-0" />,
          accentClass: 'text-fuchsia-600',
          onClick: onOpenEflayer,
        },
        {
          id: 'beranda-kaldik',
          label: 'Kaldik',
          icon: <CalendarDays className="w-4 h-4 shrink-0" />,
          accentClass: 'text-sky-600',
          onClick: onOpenKaldik,
        },
      ];
      break;

    case 'kaldik':
      shortcuts = [
        {
          id: 'kaldik-add',
          label: 'Tambah Agenda',
          icon: <PlusCircle className="w-4 h-4 shrink-0" />,
          isPrimaryAction: true,
          onClick: onOpenKaldikAdd,
        },
      ];
      break;

    case 'usulan':
      shortcuts = [
        {
          id: 'usulan-add',
          label: 'Sampaikan Aspirasi Baru',
          icon: <MessageSquarePlus className="w-4 h-4 shrink-0" />,
          isPrimaryAction: true,
          onClick: onOpenUsulanForm,
        },
      ];
      break;

    case 'ketidakhadiran':
      shortcuts = [
        {
          id: 'izin-form',
          label: 'Perizinan',
          icon: <FileEdit className="w-4 h-4 shrink-0" />,
          active: ketidakhadiranTab === 'form',
          accentClass: 'text-rose-600',
          onClick: () => onSelectKetidakhadiranTab('form'),
        },
        {
          id: 'izin-daftar',
          label: 'Riwayat',
          icon: <ClipboardList className="w-4 h-4 shrink-0" />,
          active: ketidakhadiranTab === 'daftar',
          accentClass: 'text-blue-600',
          onClick: () => onSelectKetidakhadiranTab('daftar'),
        },
        {
          id: 'izin-rekap',
          label: 'Laporan',
          icon: <FileBarChart2 className="w-4 h-4 shrink-0" />,
          active: ketidakhadiranTab === 'rekap',
          accentClass: 'text-emerald-600',
          onClick: () => onSelectKetidakhadiranTab('rekap'),
        },
      ];
      break;

    case 'piket':
      shortcuts = [
        {
          id: 'piket-kehadiran',
          label: 'Kehadiran',
          icon: <UserCheck className="w-4 h-4 shrink-0" />,
          active: piketTab === 'kehadiran',
          accentClass: 'text-emerald-600',
          onClick: () => onSelectPiketTab('kehadiran'),
        },
        {
          id: 'piket-laporan',
          label: 'Laporan',
          icon: <FileBarChart2 className="w-4 h-4 shrink-0" />,
          active: piketTab === 'laporan',
          accentClass: 'text-blue-600',
          onClick: () => onSelectPiketTab('laporan'),
        },
      ];
      break;

    case 'eflayer':
      shortcuts = [
        {
          id: 'eflayer-form',
          label: 'Isi Laporan',
          icon: <Share2 className="w-4 h-4 shrink-0" />,
          active: eflayerTab === 'form',
          accentClass: 'text-fuchsia-600',
          onClick: () => onSelectEflayerTab('form'),
        },
        {
          id: 'eflayer-progress',
          label: 'Progres',
          icon: <BarChart3 className="w-4 h-4 shrink-0" />,
          active: eflayerTab === 'progress',
          accentClass: 'text-blue-600',
          onClick: () => onSelectEflayerTab('progress'),
        },
      ];
      break;

    case 'perangkat':
      shortcuts = [
        {
          id: 'perangkat-laporan',
          label: 'Laporan',
          icon: <FileBarChart2 className="w-4 h-4 shrink-0" />,
          isPrimaryAction: true,
          onClick: onOpenPerangkatLaporan,
        },
      ];
      break;

    case 'nilai-murid':
      shortcuts = [
        {
          id: 'nilai-academic',
          label: 'Input Nilai',
          icon: <FileEdit className="w-4 h-4 shrink-0" />,
          active: nilaiMode === 'academic',
          accentClass: 'text-teal-600',
          onClick: () => onSelectNilaiMode('academic'),
        },
        {
          id: 'nilai-calendar',
          label: 'Acuan PKG',
          icon: <Award className="w-4 h-4 shrink-0" />,
          active: nilaiMode === 'calendar',
          accentClass: 'text-blue-600',
          onClick: () => onSelectNilaiMode('calendar'),
        },
      ];
      break;

    case 'penilaian': {
      const isMoreTabActive = PENILAIAN_MORE_TABS.includes(penilaianTab);
      shortcuts = [
        {
          id: 'pkg-rekan',
          label: 'Rekan',
          icon: <Users className="w-4 h-4 shrink-0" />,
          active: penilaianTab === 'rekan' && !moreSheetOpen,
          accentClass: 'text-purple-600',
          onClick: () => {
            setMoreSheetOpen(false);
            onSelectPenilaianTab('rekan');
          },
        },
        ...(canViewStatusPengisian
          ? [
              {
                id: 'pkg-status',
                label: 'Status',
                icon: <ShieldCheck className="w-4 h-4 shrink-0" />,
                active: penilaianTab === 'status' && !moreSheetOpen,
                accentClass: 'text-sky-600',
                onClick: () => {
                  setMoreSheetOpen(false);
                  onSelectPenilaianTab('status');
                },
              },
            ]
          : []),
        {
          id: 'pkg-supervisi',
          label: 'Supervisi',
          icon: <UserCheck className="w-4 h-4 shrink-0" />,
          active: penilaianTab === 'supervisi' && !moreSheetOpen,
          accentClass: 'text-indigo-600',
          onClick: () => {
            setMoreSheetOpen(false);
            onSelectPenilaianTab('supervisi');
          },
        },
        {
          id: 'pkg-absensi',
          label: 'Absensi',
          icon: <Clock className="w-4 h-4 shrink-0" />,
          active: penilaianTab === 'absensi' && !moreSheetOpen,
          accentClass: 'text-emerald-600',
          onClick: () => {
            setMoreSheetOpen(false);
            onSelectPenilaianTab('absensi');
          },
        },
        {
          id: 'pkg-more',
          label: 'Menu Lain',
          icon: <MoreHorizontal className="w-4 h-4 shrink-0" />,
          active: moreSheetOpen || isMoreTabActive,
          accentClass: 'text-slate-700',
          onClick: () => setMoreSheetOpen((prev) => !prev),
        },
      ];
      break;
    }

    default:
      return null;
  }

  if (shortcuts.length === 0) {
    return null;
  }

  const moreDrawerItems: Array<{
    id: PenilaianTabType;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    accentBg: string;
    visible: boolean;
  }> = [
    {
      id: 'yayasan',
      label: 'Kegiatan Yayasan',
      subtitle: 'Penilaian partisipasi & kegiatan yayasan',
      icon: <Building2 className="w-4 h-4 text-amber-600" />,
      accentBg: 'bg-amber-50 border-amber-200',
      visible: true,
    },
    {
      id: 'rapor',
      label: 'Rapor Diktendik',
      subtitle: 'Rekap bobot & peringkat kinerja',
      icon: <Scale className="w-4 h-4 text-indigo-600" />,
      accentBg: 'bg-indigo-50 border-indigo-200',
      visible: isAdmin,
    },
    {
      id: 'cetak',
      label: isAdmin ? 'Unduh Rapor' : 'Rapor Saya',
      subtitle: 'Cetak & unduh rapor penilaian kinerja',
      icon: <FileDown className="w-4 h-4 text-emerald-600" />,
      accentBg: 'bg-emerald-50 border-emerald-200',
      visible: true,
    },
    {
      id: 'ai-pkg',
      label: 'Analisis PKG',
      subtitle: 'Analisis dan catatan pembinaan PKG',
      icon: <Sparkles className="w-4 h-4 text-fuchsia-600" />,
      accentBg: 'bg-fuchsia-50 border-fuchsia-200',
      visible: isAdmin,
    },
  ];

  const isSinglePrimaryAction = shortcuts.length === 1 && shortcuts[0].isPrimaryAction;

  return (
    <>
      {/* Bottom Sheet Drawer untuk Menu Lain pada Penilaian Kinerja */}
      {activeMainTab === 'penilaian' && moreSheetOpen && (
        <div
          className="no-print print:hidden lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/45 backdrop-blur-[1px] animate-in fade-in duration-150"
          onClick={() => setMoreSheetOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl border-t border-slate-200 shadow-2xl px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-slate-300 mx-auto" />
            <div className="flex items-center justify-between gap-2 px-1">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Menu Lain
                </h3>
                <p className="text-[11px] text-slate-500">
                  Sub-menu lanjutan Penilaian Kinerja
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreSheetOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Tutup Menu Lain"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {moreDrawerItems
                .filter((item) => item.visible)
                .map((item) => {
                  const isItemActive = penilaianTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMoreSheetOpen(false);
                        onSelectPenilaianTab(item.id);
                      }}
                      className={`w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 text-left transition active:scale-[0.99] cursor-pointer ${
                        isItemActive
                          ? 'bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-600/20'
                          : 'bg-slate-50/80 border-slate-200/80 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                            isItemActive ? 'bg-white/15 border-white/25' : item.accentBg
                          }`}
                        >
                          {isItemActive ? (
                            <span className="text-white">{item.icon}</span>
                          ) : (
                            item.icon
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.label}</div>
                          <div
                            className={`text-[11px] truncate ${
                              isItemActive ? 'text-blue-100' : 'text-slate-500'
                            }`}
                          >
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      {isItemActive && (
                        <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-white/20 text-white shrink-0">
                          Aktif
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Shortcut Bar */}
      <nav
        aria-label="Shortcut Sub Menu HP"
        className="no-print print:hidden lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom)]"
      >
        <div
          className={`px-2.5 py-1.5 ${
            isSinglePrimaryAction
              ? 'flex items-center justify-center'
              : 'flex items-center gap-1'
          }`}
        >
          {shortcuts.map((item) => {
            if (item.isPrimaryAction) {
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="w-full max-w-sm min-h-[44px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/25 flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
                >
                  {item.icon}
                  <span className="text-xs font-bold whitespace-nowrap tracking-tight">
                    {item.label}
                  </span>
                </button>
              );
            }

            const isActive = Boolean(item.active);

            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={isActive ? 'page' : undefined}
                className={`flex-1 min-w-0 min-h-[46px] px-1.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all duration-150 cursor-pointer active:scale-95 ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/25'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span
                  className={`${
                    isActive ? 'text-white' : item.accentClass || 'text-slate-600'
                  } transition-colors`}
                >
                  {item.icon}
                </span>
                <span
                  className={`text-[10px] leading-tight whitespace-nowrap truncate max-w-full tracking-tight ${
                    isActive ? 'font-extrabold text-white' : 'font-semibold text-slate-700'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};
