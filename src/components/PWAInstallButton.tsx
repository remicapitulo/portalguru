import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Smartphone,
  Tablet,
  Monitor,
  X,
  Sparkles,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navbar' | 'compact' | 'button' | 'banner' | 'floating';
  className?: string;
}

const PORTAL_PUBLIC_URL = 'https://guru.smpitpondokduta.sch.id/';

function getInstallTargetUrl(): string {
  if (typeof window === 'undefined') return PORTAL_PUBLIC_URL;
  const host = window.location.hostname.toLowerCase();
  if (host.includes('smpitpondokduta.sch.id')) {
    return `${window.location.origin}/`;
  }
  return PORTAL_PUBLIC_URL;
}

function downloadDesktopShortcut(): 'mac' | 'windows' {
  const url = getInstallTargetUrl();
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
  const isMac = /macintosh|mac os x/.test(ua) && !/iphone|ipad|ipod/.test(ua);

  let content = '';
  let filename = '';
  let mimeType = 'application/octet-stream';

  if (isMac) {
    content = `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>URL</key>\n\t<string>${url}</string>\n</dict>\n</plist>\n`;
    filename = 'Portal Guru SMPIT Pondok Duta.webloc';
    mimeType = 'application/xml';
  } else {
    content = `[InternetShortcut]\r\nURL=${url}\r\nIconIndex=0\r\n`;
    filename = 'Portal Guru SMPIT Pondok Duta.url';
    mimeType = 'application/internet-shortcut';
  }

  const blob = new Blob([content], { type: mimeType });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);

  return isMac ? 'mac' : 'windows';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'button',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isMacSafari, install } = usePWAInstall();
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [dismissedInSession, setDismissedInSession] = useState(false);
  const [installingNow, setInstallingNow] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'info';
    text: string;
  } | null>(null);
  const [activeDeviceFocus, setActiveDeviceFocus] = useState<'hp' | 'tablet' | 'pc' | null>(null);
  const mobileGuideRef = useRef<HTMLDivElement | null>(null);
  const desktopGuideRef = useRef<HTMLDivElement | null>(null);
  const iosGuideRef = useRef<HTMLDivElement | null>(null);

  // Otomatis menghilang jika aplikasi sudah terpasang di perangkat
  if (isInstalled) {
    return null;
  }

  // Untuk tombol melayang, jika ditutup sementara pada sesi ini (akan muncul lagi saat muat ulang jika belum terpasang)
  if (variant === 'floating' && dismissedInSession && !showInstallModal) {
    return null;
  }

  // Deteksi apakah perangkat saat ini mobile/tablet atau desktop
  const isMobileDevice =
    typeof navigator !== 'undefined' &&
    (/android|iphone|ipad|ipod|mobile/.test(navigator.userAgent.toLowerCase()) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

  const triggerFastInstall = async (targetDevice?: 'hp' | 'tablet' | 'pc') => {
    setInstallingNow(true);
    setStatusNotice(null);

    // 1. Prioritas Utama: Pemicu Instalasi PWA Native 1-Klik dari Browser (Chrome/Edge Android, Windows & Mac)
    if (isInstallable) {
      const accepted = await install();
      setInstallingNow(false);
      if (accepted) {
        setShowInstallModal(false);
        return;
      }
      setStatusNotice({
        type: 'info',
        text: 'Instalasi dibatalkan. Anda bisa klik tombol "Pasang Aplikasi ke Perangkat Sekarang" kapan saja untuk mencoba lagi.',
      });
      return;
    }

    // 2. Fallback Otomatis 1-Klik saat native prompt diblokir (Mode Samaran / Safari / Iframe Preview)
    const effectiveTarget = targetDevice || (isMobileDevice ? 'hp' : 'pc');
    setActiveDeviceFocus(effectiveTarget);

    if (effectiveTarget === 'pc' && !isMobileDevice) {
      const os = downloadDesktopShortcut();
      setInstallingNow(false);
      setStatusNotice({
        type: 'success',
        text:
          os === 'mac'
            ? 'Shortcut Aplikasi Mac "Portal Guru SMPIT Pondok Duta.webloc" berhasil diunduh! Klik 2× file tersebut, atau klik ikon Install di kanan atas address bar Chrome / menu File > Add to Dock di Safari.'
            : 'Shortcut Aplikasi Desktop "Portal Guru SMPIT Pondok Duta" berhasil diunduh! Klik 2× file tersebut di Desktop Anda, atau klik ikon Install (⤓) di kanan atas address bar browser.',
      });
      return;
    }

    if (effectiveTarget === 'pc' && isMobileDevice) {
      const os = downloadDesktopShortcut();
      setInstallingNow(false);
      setStatusNotice({
        type: 'success',
        text: `File shortcut Desktop (${os === 'mac' ? '.webloc' : '.url'}) berhasil diunduh! Untuk instalasi langsung di HP, pilih tombol "Install di HP" atau ketuk menu browser lalu pilih "Instal aplikasi".`,
      });
      return;
    }

    // Untuk HP / Tablet saat native prompt belum tersedia (misal Safari iOS atau mode Samaran)
    setInstallingNow(false);
    if (isIOS) {
      setStatusNotice({
        type: 'info',
        text: 'Pada iPhone/iPad (Safari), ketuk tombol Share (kotak panah atas) di bagian bawah lalu pilih "Add to Home Screen" untuk memasang Portal Guru.',
      });
      setTimeout(() => iosGuideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    } else if (isMacSafari) {
      setStatusNotice({
        type: 'info',
        text: 'Pada Safari Mac, buka menu "File" di kiri atas layar lalu pilih "Add to Dock (Tambahkan ke Dock)" untuk memasang Portal Guru.',
      });
      setTimeout(() => desktopGuideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    } else {
      setStatusNotice({
        type: 'info',
        text: 'Ketuk menu titik tiga (⋮) di pojok kanan atas Chrome lalu pilih "Instal aplikasi" / "Tambahkan ke Layar Utama" (pastikan tidak dalam mode Samaran).',
      });
      setTimeout(() => mobileGuideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
    }
  };

  // Klik tombol utama (floating / navbar / banner / button):
  // Jika browser siap prompt native -> LANGSUNG instal otomatis 1-klik tanpa modal!
  // Jika belum siap -> langsung buka panel "INSTALASI CEPAT 1-KLIK" seperti SPMB!
  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setStatusNotice(null);
    setActiveDeviceFocus(null);
    setShowInstallModal(true);
  };

  return (
    <>
      {variant === 'floating' && !dismissedInSession && (
        <div
          className={`no-print fixed bottom-20 right-3 sm:right-5 lg:bottom-5 z-40 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300 ${className}`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 pl-2 pr-2 py-1.5 rounded-full bg-slate-900/95 backdrop-blur-md text-white border-2 border-amber-400/85 shadow-2xl shadow-slate-950/45 ring-2 ring-amber-400/20">
            <img
              src="/pwa-192x192.png"
              alt="Logo Portal Guru"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover shrink-0 shadow-sm border border-white/15"
            />
            <button
              type="button"
              onClick={handlePrimaryClick}
              className="text-xs sm:text-sm font-extrabold tracking-tight text-white whitespace-nowrap pr-0.5 cursor-pointer hover:text-amber-200 transition"
            >
              Install Portal Guru
            </button>
            <button
              type="button"
              onClick={handlePrimaryClick}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 active:scale-95 text-slate-950 font-black text-xs shadow-sm transition-all cursor-pointer shrink-0"
              title="Pasang aplikasi Portal Guru ke perangkat Anda"
            >
              <Download className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Install</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDismissedInSession(true)}
            className="w-8 h-8 rounded-full bg-slate-800/95 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-600/70 shadow-lg flex items-center justify-center transition cursor-pointer shrink-0"
            title="Sembunyikan sementara"
            aria-label="Sembunyikan tombol Install Portal Guru"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {variant === 'navbar' && (
        <button
          onClick={handlePrimaryClick}
          type="button"
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white shadow-xs hover:shadow transition-all shrink-0 cursor-pointer ${className}`}
          title="Instal aplikasi Portal Guru (Android, Windows & Mac)"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Install Portal Guru</span>
          <span className="sm:hidden">Install</span>
        </button>
      )}

      {variant === 'banner' && (
        <div className="bg-gradient-to-r from-emerald-900 to-teal-900 text-white p-3.5 sm:p-4 rounded-2xl shadow-sm border border-emerald-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Logo Portal Guru"
              className="w-10 h-10 rounded-xl object-contain shrink-0 shadow-xs"
            />
            <div>
              <h4 className="font-extrabold text-xs sm:text-sm">Install Portal Guru (PWA)</h4>
              <p className="text-[11px] text-emerald-100/90 mt-0.5">
                Pasang langsung sebagai aplikasi mandiri di HP Android, iPhone, Windows, atau Mac dalam 1 klik.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handlePrimaryClick}
            className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs shrink-0 transition shadow-xs cursor-pointer flex items-center justify-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Pasang Sekarang</span>
          </button>
        </div>
      )}

      {variant === 'compact' && (
        <button
          onClick={handlePrimaryClick}
          type="button"
          className={`p-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 transition cursor-pointer ${className}`}
          title="Install Portal Guru"
        >
          <Download className="w-4 h-4" />
        </button>
      )}

      {variant === 'button' && (
        <button
          onClick={handlePrimaryClick}
          type="button"
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs hover:shadow transition cursor-pointer ${className}`}
        >
          <Download className="w-4 h-4" />
          <span>Install Portal Guru</span>
        </button>
      )}

      {/* MODAL INSTALASI CEPAT 1-KLIK (SERUPA SPMB) */}
      {showInstallModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => setShowInstallModal(false)}
          >
            <div
              className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="Logo Portal Guru"
                    className="w-12 h-12 rounded-2xl object-contain shrink-0 shadow-sm border border-slate-100"
                  />
                  <div>
                    <h3 className="font-black text-slate-900 text-base sm:text-lg leading-tight">
                      Install Portal Guru
                    </h3>
                    <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                      SMPIT Pondok Duta &middot; HP, Tablet &amp; Desktop
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowInstallModal(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  title="Tutup"
                  aria-label="Tutup jendela instalasi"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* HERO PANEL HIJAU: INSTALASI CEPAT 1-KLIK */}
              <div className="rounded-2xl bg-gradient-to-br from-emerald-800 via-emerald-900 to-teal-950 text-white p-4 sm:p-5 space-y-3.5 shadow-lg border border-emerald-700/50">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-amber-300 text-[11px] font-black tracking-wide uppercase">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>INSTALASI CEPAT 1-KLIK</span>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/15 text-[10px] font-bold text-emerald-100">
                    PWA Resmi
                  </span>
                </div>

                <p className="text-xs text-emerald-50/90 leading-relaxed">
                  Pilih perangkat Anda di bawah untuk langsung memasang aplikasi{' '}
                  <strong className="text-white">Portal Guru SMPIT Pondok Duta</strong>:
                </p>

                {/* Tombol Utama Besar Kuning/Amber */}
                <button
                  type="button"
                  disabled={installingNow}
                  onClick={() => triggerFastInstall()}
                  className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-black text-xs sm:text-sm shadow-md shadow-amber-950/30 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4 stroke-[2.5] shrink-0" />
                  <span>
                    {installingNow
                      ? 'Memproses Instalasi...'
                      : 'Pasang Aplikasi ke Perangkat Sekarang'}
                  </span>
                </button>

                {/* 3 Pilihan Cepat Perangkat (HP / Tablet / PC) */}
                <div className="grid grid-cols-3 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => triggerFastInstall('hp')}
                    className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border transition cursor-pointer text-center ${
                      activeDeviceFocus === 'hp'
                        ? 'bg-white/20 border-amber-300 text-white shadow-sm'
                        : 'bg-white/8 hover:bg-white/15 border-white/15 text-emerald-50'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 text-amber-300" />
                    <span className="text-[11px] font-extrabold leading-tight">Install di HP</span>
                    <span className="text-[9.5px] text-emerald-200/80 leading-tight">Android &amp; iOS</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerFastInstall('tablet')}
                    className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border transition cursor-pointer text-center ${
                      activeDeviceFocus === 'tablet'
                        ? 'bg-white/20 border-amber-300 text-white shadow-sm'
                        : 'bg-white/8 hover:bg-white/15 border-white/15 text-emerald-50'
                    }`}
                  >
                    <Tablet className="w-4 h-4 text-amber-300" />
                    <span className="text-[11px] font-extrabold leading-tight">Install Tablet</span>
                    <span className="text-[9.5px] text-emerald-200/80 leading-tight">Tab &amp; iPad</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerFastInstall('pc')}
                    className={`flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border transition cursor-pointer text-center ${
                      activeDeviceFocus === 'pc'
                        ? 'bg-white/20 border-amber-300 text-white shadow-sm'
                        : 'bg-white/8 hover:bg-white/15 border-white/15 text-emerald-50'
                    }`}
                  >
                    <Monitor className="w-4 h-4 text-amber-300" />
                    <span className="text-[11px] font-extrabold leading-tight">Install PC</span>
                    <span className="text-[9.5px] text-emerald-200/80 leading-tight">Laptop/Desktop</span>
                  </button>
                </div>
              </div>

              {/* BANNER STATUS HASIL INSTALASI / UNDUH SHORTCUT */}
              {statusNotice && (
                <div
                  className={`p-3.5 rounded-2xl border text-xs leading-relaxed flex items-start gap-2.5 animate-in fade-in duration-200 ${
                    statusNotice.type === 'success'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-sky-50 border-sky-200 text-sky-950'
                  }`}
                >
                  {statusNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  )}
                  <span className="font-semibold">{statusNotice.text}</span>
                </div>
              )}

              {/* RINGKASAN SINGKAT CARA PASANG PER PERANGKAT */}
              <div className="space-y-2.5 text-xs">
                <div
                  ref={mobileGuideRef}
                  className={`p-3 rounded-2xl border transition ${
                    activeDeviceFocus === 'hp' || activeDeviceFocus === 'tablet'
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 text-xs mb-1">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>1. HP &amp; Tablet Android (Chrome)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Klik tombol <strong>Install di HP / Tablet</strong> di atas, atau ketuk ikon{' '}
                    <strong className="text-slate-900">titik tiga (⋮)</strong> di pojok kanan atas browser lalu pilih{' '}
                    <strong className="text-emerald-700">&ldquo;Instal aplikasi&rdquo;</strong>.
                  </p>
                </div>

                <div
                  ref={desktopGuideRef}
                  className={`p-3 rounded-2xl border transition ${
                    activeDeviceFocus === 'pc'
                      ? 'bg-emerald-50/70 border-emerald-300'
                      : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 text-xs mb-1">
                    <Monitor className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>2. PC / Laptop Windows &amp; Mac</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Klik tombol <strong>Install PC</strong> di atas untuk pasang langsung / unduh shortcut, atau klik ikon{' '}
                    <strong className="text-emerald-700">Instal (⤓)</strong> di ujung kanan address bar (<code>guru.smpitpondokduta.sch.id</code>).
                  </p>
                </div>

                <div
                  ref={iosGuideRef}
                  className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80"
                >
                  <div className="flex items-center gap-2 font-extrabold text-slate-900 text-xs mb-1">
                    <Tablet className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                    <span>3. iPhone, iPad &amp; Mac Safari</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Di iPhone/iPad: ketuk <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>. Di Mac Safari: pilih menu <strong>File</strong> &rarr; <strong>Add to Dock</strong>.
                  </p>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
