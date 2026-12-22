import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MapPin,
  Clock,
  CheckCircle2,
  Lock,
  Navigation,
  RefreshCw,
  FileBarChart2,
  Calendar,
  CalendarDays,
  CalendarRange,
  AlertTriangle,
  Wifi,
  WifiOff,
  Settings,
  X,
  ExternalLink,
  Copy,
  Check,
  Download,
  Search,
  Trash2,
  Users,
  Crosshair,
  ShieldCheck,
  Info,
} from 'lucide-react';
import { PiketItem, SchoolConfig, User } from '../types';
import { dbService } from '../db/storage';
import { spreadsheetService } from '../db/spreadsheetService';
import { isAdminOrKepsek } from '../utils/roles';
import {
  INDONESIAN_MONTHS,
  InternetTimeResult,
  PIKET_END_LABEL,
  PIKET_LATE_START_LABEL,
  PIKET_LOCK_END_LABEL,
  PIKET_LOCK_START_LABEL,
  PIKET_ONTIME_END_LABEL,
  PIKET_START_LABEL,
  calculateBearingDegrees,
  classifyPiketPunctuality,
  fetchTrustedInternetTime,
  formatTanggalIndo,
  getIsoWeekKey,
  getWibPartsFromEpoch,
  haversineDistanceMeters,
  isPiketTimeWindowOpen,
  isPiketWeekday,
  isValidCoordinate,
  normalizeCoordinateString,
  normalizeRadiusMeter,
  parseCoordinatePairInput,
} from '../utils/piket';

interface PiketViewProps {
  currentUser: User | null;
  config: SchoolConfig;
  allTeachers: User[];
  piketList: PiketItem[];
  requestedTab?: { tab: PiketTab; nonce: number } | null;
  onActiveTabChange?: (tab: PiketTab) => void;
}

type PiketTab = 'kehadiran' | 'laporan';
type RekapMode = 'harian' | 'bulanan' | 'tahunan';

interface GpsFix {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

const TAB_KEY = 'portal_guru_piket_subtab';
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatDistance(meters: number | null): string {
  if (meters === null || !Number.isFinite(meters)) return '-';
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${Math.round(meters)} m`;
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const PiketView: React.FC<PiketViewProps> = ({
  currentUser,
  config,
  allTeachers,
  piketList,
  requestedTab,
  onActiveTabChange,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser, config);

  const [activeTab, setActiveTab] = useState<PiketTab>(() => {
    if (requestedTab?.tab) return requestedTab.tab;
    try {
      const saved = localStorage.getItem(TAB_KEY);
      if (saved === 'kehadiran' || saved === 'laporan') return saved;
    } catch {
      // Ignore storage error
    }
    return 'kehadiran';
  });

  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, activeTab);
    } catch {
      // Ignore storage error
    }
    onActiveTabChange?.(activeTab);
  }, [activeTab, onActiveTabChange]);

  useEffect(() => {
    if (!requestedTab?.tab) return;
    setActiveTab(requestedTab.tab);
    if (requestedTab.tab === 'kehadiran') {
      const tid = window.setTimeout(() => {
        document.getElementById('piket-checkin-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return () => window.clearTimeout(tid);
    }
  }, [requestedTab]);

  // Internet / Provider clock state
  const [timeSync, setTimeSync] = useState<InternetTimeResult>(() => {
    const now = Date.now();
    const parts = getWibPartsFromEpoch(now);
    return {
      epochMs: now,
      dateYmd: parts.dateYmd,
      timeHms: parts.timeHms,
      dayName: parts.dayName,
      source: 'Menghubungkan ke server waktu...',
      syncedAtPerf: typeof performance !== 'undefined' ? performance.now() : 0,
      isVerifiedInternet: false,
    };
  });
  const [syncingTime, setSyncingTime] = useState(false);
  const [liveClock, setLiveClock] = useState(() => getWibPartsFromEpoch(Date.now()));

  // GPS state
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'locating' | 'active' | 'denied' | 'error' | 'unsupported'>('idle');
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsFix, setGpsFix] = useState<GpsFix | null>(null);
  const watchIdRef = useRef<number | null>(null);

  // Sync / Submit / Feedback states
  const [syncingSheet, setSyncingSheet] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<PiketItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Report filters
  const [rekapMode, setRekapMode] = useState<RekapMode>('harian');
  const [filterDate, setFilterDate] = useState(() => getWibPartsFromEpoch(Date.now()).dateYmd);
  const [filterMonth, setFilterMonth] = useState(() => getWibPartsFromEpoch(Date.now()).month);
  const [filterYear, setFilterYear] = useState(() => getWibPartsFromEpoch(Date.now()).year);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedWa, setCopiedWa] = useState(false);

  // Admin GPS Location Settings Modal
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [locName, setLocName] = useState(config.piket_location_name || 'Gerbang Utama SMPIT Pondok Duta');
  const [locLat, setLocLat] = useState(config.piket_latitude || '');
  const [locLng, setLocLng] = useState(config.piket_longitude || '');
  const [locRadius, setLocRadius] = useState(String(config.piket_radius_meter || 50));
  const [savingSettings, setSavingSettings] = useState(false);
  const [grabbingAdminGps, setGrabbingAdminGps] = useState(false);

  const showToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Keep modal fields synced with config when opening
  useEffect(() => {
    if (settingsModalOpen) {
      setLocName(config.piket_location_name || 'Gerbang Utama SMPIT Pondok Duta');
      setLocLat(normalizeCoordinateString(config.piket_latitude, 'lat'));
      setLocLng(normalizeCoordinateString(config.piket_longitude, 'lng'));
      setLocRadius(String(normalizeRadiusMeter(config.piket_radius_meter) ?? 50));
    }
  }, [settingsModalOpen, config.piket_location_name, config.piket_latitude, config.piket_longitude, config.piket_radius_meter]);

  // Refresh Internet/Provider time
  const refreshInternetTime = useCallback(async () => {
    setSyncingTime(true);
    try {
      const result = await fetchTrustedInternetTime(() => spreadsheetService.fetchServerTimeFromGas());
      setTimeSync(result);
      setLiveClock(getWibPartsFromEpoch(result.epochMs));
      if (result.isVerifiedInternet) {
        setFilterDate((prev) => prev || result.dateYmd);
      }
    } finally {
      setSyncingTime(false);
    }
  }, []);

  useEffect(() => {
    refreshInternetTime();
    const resyncInterval = window.setInterval(refreshInternetTime, 5 * 60_000);
    return () => window.clearInterval(resyncInterval);
  }, [refreshInternetTime]);

  // Monotonic ticking clock anchored to trusted internet time
  useEffect(() => {
    const tick = () => {
      const elapsed = performance.now() - timeSync.syncedAtPerf;
      const estimatedEpoch = timeSync.epochMs + Math.max(0, elapsed);
      setLiveClock(getWibPartsFromEpoch(estimatedEpoch));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [timeSync]);

  // Sync Piket sheet AND live GPS settings (manual refresh or initial load if syncAll not yet done)
  const handleSyncSheet = useCallback(async (force = true) => {
    setSyncingSheet(true);
    try {
      const [settingsRes, piketRes] = await Promise.all([
        spreadsheetService.syncPiketSettings({ force }),
        spreadsheetService.syncPiket({ force }),
      ]);
      if (force) {
        if (piketRes.success) {
          const latNote = settingsRes.data?.piket_latitude && settingsRes.data?.piket_longitude
            ? ` Titik GPS: ${settingsRes.data.piket_latitude}, ${settingsRes.data.piket_longitude}.`
            : '';
          showToast('success', `Data Piket berhasil disinkronkan (${piketRes.data?.length || 0} catatan).${latNote}`);
        } else {
          showToast('error', piketRes.message || 'Gagal menyinkronkan sheet Piket.');
        }
      }
    } finally {
      setSyncingSheet(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (!spreadsheetService.hasSyncedAllThisSession()) {
      handleSyncSheet(false);
    }
  }, [handleSyncSheet]);

  // Request one-shot GPS refresh
  const requestSingleGpsFix = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unsupported');
      setGpsError('Perangkat atau browser ini tidak mendukung GPS / Geolocation.');
      return;
    }

    setGpsStatus('locating');
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          timestamp: pos.timestamp,
        });
        setGpsStatus('active');
        setGpsError(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsError('Izin lokasi ditolak. Aktifkan GPS dan izinkan akses lokasi di browser HP Anda.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsStatus('error');
          setGpsError('Sinyal GPS tidak tersedia. Pastikan GPS HP dalam keadaan ON dan berada di area terbuka.');
        } else if (err.code === err.TIMEOUT) {
          setGpsStatus('error');
          setGpsError('Waktu pencarian sinyal GPS habis. Coba tekan "Perbarui Lokasi GPS" kembali.');
        } else {
          setGpsStatus('error');
          setGpsError('Gagal mendapatkan lokasi GPS. Pastikan GPS HP aktif.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    );
  }, []);

  // Watch GPS position while on Kehadiran tab
  useEffect(() => {
    if (activeTab !== 'kehadiran') {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      return;
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGpsStatus('unsupported');
      setGpsError('Perangkat atau browser ini tidak mendukung GPS / Geolocation.');
      return;
    }

    setGpsStatus((prev) => (prev === 'active' ? prev : 'locating'));
    setGpsError(null);

    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsFix({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          timestamp: pos.timestamp,
        });
        setGpsStatus('active');
        setGpsError(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsError('Izin lokasi ditolak. Aktifkan GPS dan izinkan akses lokasi di browser HP Anda.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setGpsStatus('error');
          setGpsError('Sinyal GPS tidak tersedia. Pastikan GPS HP aktif.');
        } else {
          setGpsStatus((prev) => (prev === 'active' ? prev : 'error'));
          setGpsError((prev) => prev || 'Sinyal GPS lemah / waktu habis. Tekan "Perbarui Lokasi GPS".');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 15000,
      }
    );
    watchIdRef.current = id;

    return () => {
      if (watchIdRef.current !== null) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [activeTab]);

  // Geofence calculations
  const normConfigLat = normalizeCoordinateString(config.piket_latitude, 'lat');
  const normConfigLng = normalizeCoordinateString(config.piket_longitude, 'lng');
  const targetConfigured = isValidCoordinate(normConfigLat, normConfigLng);
  const targetLat = targetConfigured ? Number(normConfigLat) : null;
  const targetLng = targetConfigured ? Number(normConfigLng) : null;
  const radiusMeter = normalizeRadiusMeter(config.piket_radius_meter) ?? 50;
  const locationLabel = config.piket_location_name || 'Gerbang Utama SMPIT Pondok Duta';

  const distanceMeter = useMemo(() => {
    if (!gpsFix || targetLat === null || targetLng === null) return null;
    return haversineDistanceMeters(gpsFix.lat, gpsFix.lng, targetLat, targetLng);
  }, [gpsFix, targetLat, targetLng]);

  const bearingDeg = useMemo(() => {
    if (!gpsFix || targetLat === null || targetLng === null) return 0;
    return calculateBearingDegrees(targetLat, targetLng, gpsFix.lat, gpsFix.lng);
  }, [gpsFix, targetLat, targetLng]);

  const isWithinRadius = distanceMeter !== null && distanceMeter <= radiusMeter;

  // Check if current user already attended today (WIB internet date)
  const todayYmd = liveClock.dateYmd;
  const cleanUserNip = String(currentUser?.nip || '').replace(/^T-|^USR-/, '').trim().toLowerCase();

  const todayAttendanceList = useMemo(() => {
    return (piketList || [])
      .filter((p) => String(p.tanggal || '').slice(0, 10) === todayYmd)
      .sort((a, b) => (b.jam_kehadiran || '').localeCompare(a.jam_kehadiran || ''));
  }, [piketList, todayYmd]);

  const myTodayRecord = useMemo(() => {
    if (!cleanUserNip) return null;
    return todayAttendanceList.find(
      (p) => String(p.nip || '').replace(/^T-|^USR-/, '').trim().toLowerCase() === cleanUserNip
    ) || null;
  }, [todayAttendanceList, cleanUserNip]);

  // Weekly rule (Mon–Fri, resets every Monday, no cross-week carryover):
  // - 05.00–06.50 WIB: Tepat waktu (1x/week fulfills obligation -> button locked until next Monday)
  // - 06.51–07.10 WIB: Terlambat (button stays open Mon–Fri until replaced by an on-time check-in in the same week)
  // - 07.11–04.59 WIB & Saturday–Sunday: Button locked
  const currentWeekKey = getIsoWeekKey(todayYmd);
  const isWeekend = !isPiketWeekday(todayYmd);
  const isTimeOpen = isPiketTimeWindowOpen(liveClock.timeHms);

  const myWeekRecords = useMemo(() => {
    if (!cleanUserNip || !currentWeekKey) return [];
    return (piketList || []).filter((p) => {
      const pNip = String(p.nip || '').replace(/^T-|^USR-/, '').trim().toLowerCase();
      if (pNip !== cleanUserNip) return false;
      const dateStr = String(p.tanggal || '').slice(0, 10);
      return getIsoWeekKey(dateStr) === currentWeekKey && isPiketWeekday(dateStr);
    });
  }, [piketList, cleanUserNip, currentWeekKey]);

  const hasOnTimeThisWeek = useMemo(
    () => myWeekRecords.some((r) => classifyPiketPunctuality(r.jam_kehadiran).isOnTime),
    [myWeekRecords]
  );
  const hasLateThisWeek = useMemo(
    () => myWeekRecords.some((r) => classifyPiketPunctuality(r.jam_kehadiran).status === 'terlambat'),
    [myWeekRecords]
  );
  const needsReplacementThisWeek = hasLateThisWeek && !hasOnTimeThisWeek;

  // Can click "Hadir" only when: logged in, not yet checked in today, weekday (Mon–Fri),
  // not yet fulfilled with an on-time check-in this week, inside 05.00–07.10 WIB, GPS active & in radius.
  const canCheckIn = Boolean(
    currentUser &&
      !myTodayRecord &&
      !isWeekend &&
      !hasOnTimeThisWeek &&
      isTimeOpen &&
      targetConfigured &&
      gpsStatus === 'active' &&
      gpsFix &&
      isWithinRadius &&
      !submitting
  );

  const lockReason = useMemo(() => {
    if (!currentUser) return 'Silakan login terlebih dahulu untuk melakukan absensi piket.';
    if (myTodayRecord) return null;
    if (isWeekend) {
      return `Tombol Hadir dikunci pada hari Sabtu dan Minggu. Absensi Piket Penyambutan hanya dibuka Senin–Jumat pukul ${PIKET_START_LABEL}–${PIKET_END_LABEL} WIB.`;
    }
    if (hasOnTimeThisWeek) {
      return 'Kewajiban piket minggu ini sudah tuntas (sudah hadir tepat waktu). Tombol Hadir dikunci dan dibuka kembali hari Senin depan.';
    }
    if (!isTimeOpen) {
      return `Tombol Hadir dikunci di luar jam piket (${PIKET_LOCK_START_LABEL}–${PIKET_LOCK_END_LABEL} WIB). Jam buka: ${PIKET_START_LABEL}–${PIKET_END_LABEL} WIB (tepat waktu ${PIKET_START_LABEL}–${PIKET_ONTIME_END_LABEL}, terlambat ${PIKET_LATE_START_LABEL}–${PIKET_END_LABEL}).`;
    }
    if (!targetConfigured) {
      return isAdmin
        ? 'Titik koordinat GPS sekolah belum ditentukan. Klik "Atur Lokasi GPS" di kanan atas.'
        : 'Titik koordinat GPS sekolah belum diatur oleh Administrator.';
    }
    if (gpsStatus === 'unsupported') return 'Browser/HP tidak mendukung GPS. Gunakan Chrome atau Safari versi terbaru.';
    if (gpsStatus === 'denied') return 'GPS / izin lokasi diblokir. Aktifkan GPS HP dan izinkan akses lokasi pada situs ini.';
    if (gpsStatus === 'locating' || gpsStatus === 'idle') return 'Sedang membaca sinyal GPS HP Anda...';
    if (!gpsFix || gpsStatus === 'error') return 'Lokasi GPS belum terbaca. Pastikan GPS HP aktif lalu tekan "Perbarui Lokasi GPS".';
    if (distanceMeter !== null && distanceMeter > radiusMeter) {
      return `Anda berada ${formatDistance(distanceMeter)} dari titik lokasi (${Math.round(distanceMeter - radiusMeter)} m di luar radius ${radiusMeter} m). Tombol Hadir dikunci.`;
    }
    return null;
  }, [currentUser, myTodayRecord, isWeekend, hasOnTimeThisWeek, isTimeOpen, targetConfigured, isAdmin, gpsStatus, gpsFix, distanceMeter, radiusMeter]);

  // Submit attendance
  const handleCheckIn = async () => {
    if (!canCheckIn || !currentUser || !gpsFix || distanceMeter === null) return;
    setSubmitting(true);
    try {
      const res = await spreadsheetService.recordPiketToSpreadsheet({
        userNip: currentUser.nip,
        userNama: currentUser.nama,
        userMapel: currentUser.mapel || currentUser.role || '',
        latitude: gpsFix.lat,
        longitude: gpsFix.lng,
        akurasiGps: gpsFix.accuracy,
        jarakMeter: distanceMeter,
      });

      if (res.success && res.data) {
        dbService.addPiket(res.data);
        showToast('success', res.message || `Kehadiran piket berhasil dicatat pukul ${res.data.jam_kehadiran} WIB.`);
        // Re-sync in background to keep rowIndex exact
        spreadsheetService.syncPiket({ force: true }).catch(() => {});
      } else {
        showToast('error', res.message || 'Gagal mencatat kehadiran piket. Pastikan Apps Script terbaru sudah di-deploy.');
        if (res.duplicate) {
          spreadsheetService.syncPiket({ force: true }).catch(() => {});
        }
      }
    } catch (err: any) {
      showToast('error', 'Terjadi kesalahan koneksi: ' + (err?.message || String(err)));
    } finally {
      setSubmitting(false);
    }
  };

  // Admin: Capture current GPS position as school target
  const handleAdminUseCurrentGps = () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      showToast('error', 'Browser ini tidak mendukung GPS.');
      return;
    }
    setGrabbingAdminGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocLat(pos.coords.latitude.toFixed(6));
        setLocLng(pos.coords.longitude.toFixed(6));
        setGrabbingAdminGps(false);
        showToast('info', `Titik GPS saat ini diambil (akurasi ±${Math.round(pos.coords.accuracy)} m). Klik Simpan untuk menerapkan.`);
      },
      () => {
        setGrabbingAdminGps(false);
        showToast('error', 'Gagal membaca GPS saat ini. Pastikan GPS aktif dan izin lokasi diberikan.');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
    );
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanLat = normalizeCoordinateString(locLat, 'lat');
    const cleanLng = normalizeCoordinateString(locLng, 'lng');
    const radiusNum = Math.max(10, Math.min(1000, normalizeRadiusMeter(locRadius) ?? 50));

    if (!isValidCoordinate(cleanLat, cleanLng)) {
      showToast('error', 'Masukkan koordinat Latitude dan Longitude yang valid (contoh: -6.365120 dan 106.854320).');
      return;
    }

    setLocLat(cleanLat);
    setLocLng(cleanLng);
    setLocRadius(String(radiusNum));
    setSavingSettings(true);
    const updates = {
      piket_location_name: locName.trim() || 'Gerbang Utama SMPIT Pondok Duta',
      piket_latitude: cleanLat,
      piket_longitude: cleanLng,
      piket_radius_meter: String(radiusNum),
    };

    try {
      const res = await spreadsheetService.saveSettings(updates);
      dbService.updateConfig({
        piket_location_name: updates.piket_location_name,
        piket_latitude: updates.piket_latitude,
        piket_longitude: updates.piket_longitude,
        piket_radius_meter: radiusNum,
      });
      setSettingsModalOpen(false);
      if (res.success) {
        showToast('success', `Titik lokasi Piket (${cleanLat}, ${cleanLng} · ${radiusNum} m) berhasil disimpan ke database spreadsheet.`);
      } else {
        showToast('info', `Titik disimpan di perangkat ini. Pastikan Apps Script terbaru aktif untuk sinkronisasi: ${res.message || ''}`);
      }
    } catch {
      dbService.updateConfig({
        piket_location_name: updates.piket_location_name,
        piket_latitude: updates.piket_latitude,
        piket_longitude: updates.piket_longitude,
        piket_radius_meter: radiusNum,
      });
      setSettingsModalOpen(false);
      showToast('info', 'Titik koordinat disimpan secara lokal (gagal terhubung ke server).');
    } finally {
      setSavingSettings(false);
    }
  };

  // Delete attendance record (Admin only)
  const confirmDeleteRecord = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await spreadsheetService.deletePiketFromSpreadsheet(deleteTarget.id, deleteTarget.rowIndex);
      dbService.deletePiket(deleteTarget.id);
      if (res.success) {
        showToast('success', 'Data kehadiran piket berhasil dihapus dari portal dan spreadsheet.');
      } else {
        showToast('info', res.message || 'Data dihapus dari tampilan lokal.');
      }
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  // Available years for report filter
  const availableYears = useMemo(() => {
    const years = new Set<number>([liveClock.year, filterYear]);
    for (const p of piketList || []) {
      const m = /^(\d{4})-/.exec(String(p.tanggal || ''));
      if (m) years.add(Number(m[1]));
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [piketList, liveClock.year, filterYear]);

  // Filtered rows for Laporan Piket
  const filteredReportRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (piketList || [])
      .filter((item) => {
        const tgl = String(item.tanggal || '').slice(0, 10);
        const matchDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tgl);
        if (!matchDate) return false;
        const y = Number(matchDate[1]);
        const m = Number(matchDate[2]) - 1;

        if (rekapMode === 'harian' && tgl !== filterDate) return false;
        if (rekapMode === 'bulanan' && (y !== filterYear || m !== filterMonth)) return false;
        if (rekapMode === 'tahunan' && y !== filterYear) return false;

        if (!q) return true;
        return (
          (item.nama || '').toLowerCase().includes(q) ||
          (item.nip || '').toLowerCase().includes(q) ||
          (item.mapel || '').toLowerCase().includes(q) ||
          (item.hari || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const cmpDate = (b.tanggal || '').localeCompare(a.tanggal || '');
        if (cmpDate !== 0) return cmpDate;
        return (b.jam_kehadiran || '').localeCompare(a.jam_kehadiran || '');
      });
  }, [piketList, rekapMode, filterDate, filterMonth, filterYear, searchQuery]);

  // Monthly / Yearly per-teacher recap summary
  const teacherSummaryList = useMemo(() => {
    const map = new Map<
      string,
      {
        nip: string;
        nama: string;
        mapel: string;
        total: number;
        onTimeCount: number;
        lateCount: number;
        months: number[];
        lastDate: string;
        lastTime: string;
      }
    >();

    for (const item of filteredReportRows) {
      const key = String(item.nip || item.nama || '').trim().toLowerCase();
      if (!key) continue;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          nip: item.nip,
          nama: item.nama,
          mapel: item.mapel || '',
          total: 0,
          onTimeCount: 0,
          lateCount: 0,
          months: new Array(12).fill(0),
          lastDate: item.tanggal,
          lastTime: item.jam_kehadiran,
        };
        map.set(key, entry);
      }
      entry.total += 1;
      const pInfo = classifyPiketPunctuality(item.jam_kehadiran);
      if (pInfo.status === 'terlambat') entry.lateCount += 1;
      else if (pInfo.isOnTime) entry.onTimeCount += 1;
      const m = /^\d{4}-(\d{2})-/.exec(String(item.tanggal || ''));
      if (m) {
        const mIdx = Number(m[1]) - 1;
        if (mIdx >= 0 && mIdx < 12) entry.months[mIdx] += 1;
      }
      if (
        item.tanggal > entry.lastDate ||
        (item.tanggal === entry.lastDate && item.jam_kehadiran > entry.lastTime)
      ) {
        entry.lastDate = item.tanggal;
        entry.lastTime = item.jam_kehadiran;
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.nama.localeCompare(b.nama, 'id', { sensitivity: 'base' });
    });
  }, [filteredReportRows]);

  const reportPunctualityStats = useMemo(() => {
    let onTime = 0;
    let late = 0;
    for (const item of filteredReportRows) {
      const info = classifyPiketPunctuality(item.jam_kehadiran);
      if (info.status === 'terlambat') late += 1;
      else if (info.isOnTime) onTime += 1;
    }
    const counted = onTime + late;
    const rate = counted > 0 ? Math.round((onTime / counted) * 1000) / 10 : 0;
    return { onTime, late, rate };
  }, [filteredReportRows]);

  const activePeriodLabel = useMemo(() => {
    if (rekapMode === 'harian') return formatTanggalIndo(filterDate);
    if (rekapMode === 'bulanan') return `${INDONESIAN_MONTHS[filterMonth]} ${filterYear}`;
    return `Tahun ${filterYear}`;
  }, [rekapMode, filterDate, filterMonth, filterYear]);

  // Copy WhatsApp report
  const handleCopyWhatsApp = async () => {
    const title = `*LAPORAN PIKET PENYAMBUTAN*\n${config.school_name || 'SMPIT Pondok Duta'}\nPeriode: ${activePeriodLabel}`;
    let body = '';

    if (rekapMode === 'harian') {
      if (filteredReportRows.length === 0) {
        body = '_Belum ada guru yang tercatat hadir pada tanggal ini._';
      } else {
        body = filteredReportRows
          .map(
            (r, idx) =>
              `${idx + 1}. ${r.nama} (${r.hari}, ${formatTanggalIndo(r.tanggal)} - ${r.jam_kehadiran} WIB · ${classifyPiketPunctuality(r.jam_kehadiran).shortLabel})`
          )
          .join('\n');
        body += `\n\nTotal Hadir: *${filteredReportRows.length} Guru* (Tepat waktu: ${reportPunctualityStats.onTime}, Terlambat: ${reportPunctualityStats.late})`;
      }
    } else {
      if (teacherSummaryList.length === 0) {
        body = '_Belum ada data kehadiran piket pada periode ini._';
      } else {
        body = teacherSummaryList
          .map((t, idx) => `${idx + 1}. ${t.nama}: *${t.total} hari* (Tepat waktu: ${t.onTimeCount}, Terlambat: ${t.lateCount})`)
          .join('\n');
        body += `\n\nTotal Kehadiran: *${filteredReportRows.length} catatan* (${teacherSummaryList.length} guru)`;
      }
    }

    const message = `${title}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedWa(true);
      showToast('success', 'Laporan WhatsApp berhasil disalin! Silakan tempel (paste) di grup WhatsApp.');
      window.setTimeout(() => setCopiedWa(false), 2500);
    } catch {
      showToast('error', 'Gagal menyalin ke clipboard.');
    }
  };

  // Export CSV (Excel-friendly UTF-8 BOM)
  const handleExportCsv = () => {
    const headers = ['No', 'Nama Guru', 'NIP/NIK', 'Mapel', 'Hari', 'Tanggal', 'Jam Kehadiran (WIB)', 'Status Waktu', 'Jarak (m)'];
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...filteredReportRows.map((r, idx) =>
        [
          idx + 1,
          r.nama,
          r.nip,
          r.mapel || '',
          r.hari,
          r.tanggal,
          r.jam_kehadiran,
          classifyPiketPunctuality(r.jam_kehadiran).shortLabel,
          r.jarak_meter !== undefined ? r.jarak_meter : '',
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug =
      rekapMode === 'harian'
        ? filterDate
        : rekapMode === 'bulanan'
        ? `${filterYear}-${String(filterMonth + 1).padStart(2, '0')}`
        : `${filterYear}`;
    a.download = `Laporan_Piket_${rekapMode}_${slug}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Compute SVG radar dot position (center = 120,120; geofence circle radius = 64px)
  const radarDot = useMemo(() => {
    if (distanceMeter === null || !gpsFix || targetLat === null || targetLng === null) return null;
    const ratio = distanceMeter / radiusMeter;
    const clampedRatio = Math.min(ratio, 1.48); // keep dot inside SVG viewBox
    const pxDist = clampedRatio * 64;
    const rad = ((bearingDeg - 90) * Math.PI) / 180;
    return {
      cx: 120 + Math.cos(rad) * pxDist,
      cy: 120 + Math.sin(rad) * pxDist,
      isInside: distanceMeter <= radiusMeter,
    };
  }, [distanceMeter, gpsFix, targetLat, targetLng, radiusMeter, bearingDeg]);

  const activeTeacherCount = useMemo(
    () =>
      (allTeachers || []).filter(
        (u) => !u.role || (u.role.toLowerCase() !== 'administrator' && u.nip !== 'admin')
      ).length,
    [allTeachers]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* HEADER BANNER */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-linear-to-r from-emerald-900 via-teal-950 to-slate-950 text-white p-5 sm:p-7 lg:p-8 shadow-xl border border-emerald-700/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-teal-400/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-300">
              <MapPin className="w-4 h-4 shrink-0" />
              <span>Absensi GPS Radius {radiusMeter} Meter</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-white tracking-tight">
              Piket Penyambutan
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl leading-relaxed">
              Pencatatan kehadiran guru piket penyambutan siswa di lingkungan SMPIT Pondok Duta berdasarkan lokasi GPS sekolah dan waktu real-time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setSettingsModalOpen(true)}
                className="px-3.5 py-2.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 border border-amber-300/35 font-bold text-xs flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span>Atur Lokasi GPS</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSyncSheet(true)}
              disabled={syncingSheet}
              className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs flex items-center gap-2 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 text-emerald-300 shrink-0 ${syncingSheet ? 'animate-spin' : ''}`} />
              <span>{syncingSheet ? 'Menyinkronkan...' : 'Sinkron Sheet'}</span>
            </button>
          </div>
        </div>

        {/* 2 SUB NAVIGATION TABS */}
        <div className="relative z-10 mt-6 pt-4 border-t border-white/15 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('kehadiran')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'kehadiran'
                ? 'bg-white text-emerald-950 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 text-emerald-50'
            }`}
          >
            <MapPin className={`w-4 h-4 ${activeTab === 'kehadiran' ? 'text-emerald-600' : 'text-emerald-300'}`} />
            <span>Kehadiran Piket</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('laporan')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'laporan'
                ? 'bg-white text-emerald-950 shadow-md ring-2 ring-white/20'
                : 'bg-white/10 hover:bg-white/20 text-emerald-50'
            }`}
          >
            <FileBarChart2 className={`w-4 h-4 ${activeTab === 'laporan' ? 'text-teal-600' : 'text-teal-300'}`} />
            <span>Laporan Piket</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-black ${
                activeTab === 'laporan' ? 'bg-emerald-100 text-emerald-800' : 'bg-white/20 text-white'
              }`}
            >
              {piketList.length}
            </span>
          </button>
        </div>
      </section>

      {/* TOAST FEEDBACK */}
      {toast && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : 'bg-sky-50 border-sky-200 text-sky-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
            {toast.type === 'error' && <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />}
            {toast.type === 'info' && <Info className="w-4 h-4 text-sky-600 shrink-0" />}
            <span>{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg hover:bg-black/5 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 1: KEHADIRAN PIKET                                           */}
      {/* ================================================================ */}
      {activeTab === 'kehadiran' && (
        <div className="space-y-6">
          {/* Missing Target Coordinate Warning for Admin */}
          {!targetConfigured && (
            <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5 text-xs">
                  <p className="font-bold text-amber-950">Titik Koordinat GPS Sekolah Belum Diatur</p>
                  <p className="text-amber-800 leading-relaxed">
                    Tombol <strong>Hadir</strong> dikunci sementara sampai titik koordinat GPS sekolah ditentukan.
                    {isAdmin
                      ? ' Silakan tekan "Atur Lokasi GPS" lalu gunakan lokasi GPS Anda saat berada di gerbang sekolah.'
                      : ' Mohon hubungi Administrator atau Kepala Sekolah untuk menentukan titik lokasi.'}
                  </p>
                </div>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shrink-0 self-start sm:self-auto cursor-pointer"
                >
                  Atur Sekarang
                </button>
              )}
            </div>
          )}

          {/* Main Grid: Radar & Check-In Action */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* LEFT (Desktop) / BOTTOM (Mobile): Live Radar Geofence Visualization */}
            <div className="order-2 lg:order-1 lg:col-span-7 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Area Geofence Piket ({radiusMeter} m)</span>
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">{locationLabel}</p>
                </div>

                {/* Live Status Indicator */}
                {!targetConfigured ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    Belum Diatur
                  </span>
                ) : gpsStatus !== 'active' || !gpsFix ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                    <Crosshair className={`w-3.5 h-3.5 ${gpsStatus === 'locating' ? 'animate-spin' : ''}`} />
                    {gpsStatus === 'locating' ? 'Mencari GPS...' : 'GPS Nonaktif'}
                  </span>
                ) : isWithinRadius ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Dalam Area ({formatDistance(distanceMeter)})
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                    <Lock className="w-3.5 h-3.5" />
                    Di Luar Area ({formatDistance(distanceMeter)})
                  </span>
                )}
              </div>

              {/* SVG Radar Circle */}
              <div className="relative rounded-2xl bg-slate-50 border border-slate-200/80 p-4 flex flex-col items-center justify-center">
                <svg viewBox="0 0 240 240" className="w-full max-w-[270px] aspect-square select-none">
                  {/* Outer danger zone */}
                  <circle cx="120" cy="120" r="102" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 4" />
                  {/* Axis crosshairs */}
                  <line x1="120" y1="18" x2="120" y2="222" stroke="#e2e8f0" strokeWidth="1" />
                  <line x1="18" y1="120" x2="222" y2="120" stroke="#e2e8f0" strokeWidth="1" />
                  {/* Geofence safe circle (50m) */}
                  <circle
                    cx="120"
                    cy="120"
                    r="64"
                    fill={isWithinRadius ? 'rgba(16, 185, 129, 0.14)' : 'rgba(20, 184, 166, 0.08)'}
                    stroke={isWithinRadius ? '#10b981' : '#0f766e'}
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                  {/* Inner 25m ring */}
                  <circle cx="120" cy="120" r="32" fill="none" stroke="rgba(16, 185, 129, 0.35)" strokeWidth="1" />

                  {/* Direction labels */}
                  <text x="120" y="13" textAnchor="middle" className="fill-slate-400 text-[9px] font-bold">U</text>
                  <text x="120" y="235" textAnchor="middle" className="fill-slate-400 text-[9px] font-bold">S</text>
                  <text x="9" y="123" textAnchor="middle" className="fill-slate-400 text-[9px] font-bold">B</text>
                  <text x="231" y="123" textAnchor="middle" className="fill-slate-400 text-[9px] font-bold">T</text>

                  {/* Radius label */}
                  <text x="120" y="51" textAnchor="middle" className="fill-emerald-700 text-[9px] font-bold">
                    Radius {radiusMeter}m
                  </text>

                  {/* Line from school center to teacher dot */}
                  {radarDot && (
                    <line
                      x1="120"
                      y1="120"
                      x2={radarDot.cx}
                      y2={radarDot.cy}
                      stroke={radarDot.isInside ? '#059669' : '#e11d48'}
                      strokeWidth="1.75"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Center school pin */}
                  <circle cx="120" cy="120" r="8" fill="#0f766e" stroke="#ffffff" strokeWidth="2.5" />
                  <circle cx="120" cy="120" r="2.5" fill="#ffffff" />

                  {/* Teacher GPS dot */}
                  {radarDot && (
                    <g>
                      <circle
                        cx={radarDot.cx}
                        cy={radarDot.cy}
                        r="11"
                        fill={radarDot.isInside ? 'rgba(16, 185, 129, 0.25)' : 'rgba(225, 29, 72, 0.22)'}
                      />
                      <circle
                        cx={radarDot.cx}
                        cy={radarDot.cy}
                        r="6"
                        fill={radarDot.isInside ? '#10b981' : '#e11d48'}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    </g>
                  )}
                </svg>

                <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-600 font-medium mt-2">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-700" />
                    Titik Sekolah
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className={`w-2.5 h-2.5 rounded-full ${isWithinRadius ? 'bg-emerald-500' : 'bg-rose-600'}`} />
                    Posisi Anda
                  </span>
                </div>
              </div>

              {/* Telemetry Stats Row */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Jarak Anda
                  </span>
                  <span
                    className={`text-sm sm:text-base font-black tabular-nums mt-0.5 block ${
                      distanceMeter === null
                        ? 'text-slate-400'
                        : isWithinRadius
                        ? 'text-emerald-600'
                        : 'text-rose-600'
                    }`}
                  >
                    {formatDistance(distanceMeter)}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Batas Radius
                  </span>
                  <span className="text-sm sm:text-base font-black text-slate-800 tabular-nums mt-0.5 block">
                    {radiusMeter} m
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Akurasi GPS
                  </span>
                  <span
                    className={`text-sm sm:text-base font-black tabular-nums mt-0.5 block ${
                      !gpsFix
                        ? 'text-slate-400'
                        : gpsFix.accuracy <= 35
                        ? 'text-emerald-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {gpsFix ? `±${gpsFix.accuracy} m` : '-'}
                  </span>
                </div>
              </div>

              {/* GPS Error Notice */}
              {gpsError && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{gpsError}</span>
                </div>
              )}

              {/* Coordinates + Google Maps external preview */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                <span className="font-mono">
                  {targetConfigured
                    ? `Titik: ${Number(targetLat).toFixed(6)}, ${Number(targetLng).toFixed(6)}`
                    : 'Titik sekolah belum diatur'}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={requestSingleGpsFix}
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                  >
                    <Crosshair className={`w-3.5 h-3.5 ${gpsStatus === 'locating' ? 'animate-spin' : ''}`} />
                    <span>Perbarui Lokasi GPS</span>
                  </button>
                  {targetConfigured && (
                    <a
                      href={`https://www.google.com/maps?q=${encodeURIComponent(`${targetLat},${targetLng}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                    >
                      <span>Lihat di Maps</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT (Desktop) / TOP (Mobile): Trusted Internet Clock + Check-In Button */}
            <div id="piket-checkin-section" className="scroll-mt-20 order-1 lg:order-2 lg:col-span-5 flex flex-col">
              <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/80 shadow-md bg-white flex flex-col">
                {/* Live Internet Clock Header */}
                <div className="bg-slate-950 text-white p-5 sm:p-6 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                      {timeSync.isVerifiedInternet ? (
                        <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      <span>
                        {(() => {
                          try {
                            const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
                            const tzShort =
                              new Intl.DateTimeFormat('id-ID', {
                                timeZoneName: 'short',
                                timeZone: tz,
                              })
                                .formatToParts(new Date())
                                .find((p) => p.type === 'timeZoneName')?.value || 'WIB';
                            return timeSync.isVerifiedInternet
                              ? `Zona Waktu: ${tzShort} (${tz})`
                              : `Mode Offline · ${tzShort}`;
                          } catch {
                            return timeSync.isVerifiedInternet
                              ? 'Zona Waktu: WIB (Asia/Jakarta)'
                              : 'Mode Offline';
                          }
                        })()}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={refreshInternetTime}
                      disabled={syncingTime}
                      className="text-[11px] text-slate-300 hover:text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Sinkron ulang jam internet"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncingTime ? 'animate-spin' : ''}`} />
                      <span>Sinkron Jam</span>
                    </button>
                  </div>

                  <div className="text-center sm:text-left">
                    <div className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums text-white font-mono">
                      {liveClock.timeHms}
                      <span className="text-sm font-bold text-emerald-400 ml-2 font-sans">WIB</span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-300 font-semibold mt-1">
                      {liveClock.dayName}, {formatTanggalIndo(liveClock.dateYmd)}
                    </p>
                  </div>

                  {/* Check-in Button directly below clock */}
                  <div className="pt-1">
                    {myTodayRecord ? (
                      <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 p-4 text-center space-y-1.5">
                        <div className="inline-flex items-center gap-2 text-emerald-300 font-black text-sm">
                          <CheckCircle2 className="w-5 h-5 shrink-0" />
                          <span>Sudah Hadir Hari Ini</span>
                        </div>
                        <p className="text-xs text-emerald-100 font-medium tabular-nums">
                          {myTodayRecord.hari}, {formatTanggalIndo(myTodayRecord.tanggal)} pukul{' '}
                          <strong>{myTodayRecord.jam_kehadiran} WIB</strong>
                        </p>
                        {(() => {
                          const info = classifyPiketPunctuality(myTodayRecord.jam_kehadiran);
                          return (
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                                info.isOnTime
                                  ? 'bg-emerald-500/25 border-emerald-300/40 text-emerald-100'
                                  : 'bg-amber-500/25 border-amber-300/40 text-amber-100'
                              }`}
                            >
                              {info.label}
                            </span>
                          );
                        })()}
                        {myTodayRecord.jarak_meter !== undefined && (
                          <p className="text-[11px] text-emerald-200/85">
                            Terverifikasi dalam jarak {formatDistance(myTodayRecord.jarak_meter)} dari titik lokasi.
                          </p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleCheckIn}
                        disabled={!canCheckIn}
                        className={`w-full py-4 px-5 rounded-2xl font-black text-base flex items-center justify-center gap-2.5 transition-all shadow-md ${
                          canCheckIn
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 cursor-pointer active:scale-[0.98] shadow-emerald-500/25'
                            : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed shadow-none'
                        }`}
                      >
                        {submitting ? (
                          <>
                            <RefreshCw className="w-5 h-5 animate-spin" />
                            <span>Menyimpan Kehadiran...</span>
                          </>
                        ) : canCheckIn ? (
                          <>
                            <CheckCircle2 className="w-5 h-5" />
                            <span>HADIR</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-5 h-5" />
                            <span>Hadir (Terkunci)</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Status Notice & Footer */}
                <div className="p-4 sm:p-5 space-y-3 bg-white">
                  {!myTodayRecord && (
                    lockReason ? (
                      <p className="text-[11.5px] text-center text-rose-700 bg-rose-50 border border-rose-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed font-medium">
                        {lockReason}
                      </p>
                    ) : (
                      <p className="text-[11.5px] text-center text-emerald-700 bg-emerald-50 border border-emerald-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed font-medium">
                        Posisi Anda berada di dalam area {radiusMeter} m. Silakan tekan tombol <strong>HADIR</strong> untuk mencatat jam kehadiran.
                      </p>
                    )
                  )}

                  {!myTodayRecord && needsReplacementThisWeek && !isWeekend && !hasOnTimeThisWeek && (
                    <p className="text-[11.5px] text-center text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5 leading-relaxed font-medium">
                      Anda sebelumnya hadir <strong>terlambat</strong> minggu ini. Tombol Hadir masih dibuka pada hari kerja (Senin–Jumat) sampai Anda hadir tepat waktu ({PIKET_START_LABEL}–{PIKET_ONTIME_END_LABEL} WIB) sebagai pengganti. Perhitungan direset setiap Senin.
                    </p>
                  )}

                  <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
                    <div className="flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        <strong>Senin–Jumat:</strong> Tepat waktu <strong>{PIKET_START_LABEL}–{PIKET_ONTIME_END_LABEL}</strong> • Terlambat <strong>{PIKET_LATE_START_LABEL}–{PIKET_END_LABEL}</strong> • Dikunci <strong>{PIKET_LOCK_START_LABEL}–{PIKET_LOCK_END_LABEL} WIB</strong> &amp; Sabtu–Minggu.
                      </span>
                    </div>
                    <p className="pl-5 text-[10.5px] text-slate-500">
                      Jika sudah hadir tepat waktu <strong>1×/minggu</strong>, tombol Hadir dikunci hingga Senin depan. Jika hadir terlambat, tombol tetap dibuka hingga diganti hadir tepat waktu di minggu yang sama (direset setiap Senin). Ketepatan waktu masuk hitungan poin <strong>Analisis PKG</strong>.
                    </p>
                  </div>

                  <div className="flex items-center justify-center gap-1.5 text-[10.5px] text-slate-500">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Waktu dari server internet ({timeSync.source}).</span>
                  </div>

                  <p className="text-[10.5px] text-slate-400 text-center leading-relaxed">
                    HP wajib mengaktifkan GPS. Absensi dicatat maksimal 1× per hari pada hari kerja (Senin–Jumat).
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* TODAY'S CHECK-IN LIST */}
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Guru Piket Hadir Hari Ini</span>
                </h3>
                <p className="text-xs text-slate-500">
                  {liveClock.dayName}, {formatTanggalIndo(todayYmd)}
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold tabular-nums">
                {todayAttendanceList.length} Hadir
              </span>
            </div>

            {todayAttendanceList.length === 0 ? (
              <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                <Clock className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-600">
                  Belum ada guru yang mengisi kehadiran piket hari ini.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {todayAttendanceList.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/50 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{item.nama}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {item.mapel || 'Guru'} &bull; {item.hari}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      {(() => {
                        const info = classifyPiketPunctuality(item.jam_kehadiran);
                        return (
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold font-mono tabular-nums ${
                              info.isOnTime
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {item.jam_kehadiran}
                          </span>
                        );
                      })()}
                      <p
                        className={`text-[10px] font-bold ${
                          classifyPiketPunctuality(item.jam_kehadiran).isOnTime
                            ? 'text-emerald-600'
                            : 'text-amber-700'
                        }`}
                      >
                        {classifyPiketPunctuality(item.jam_kehadiran).shortLabel}
                      </p>
                      {item.jarak_meter !== undefined && (
                        <p className="text-[10px] text-slate-400 tabular-nums">
                          {formatDistance(item.jarak_meter)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================ */}
      {/* TAB 2: LAPORAN PIKET                                             */}
      {/* ================================================================ */}
      {activeTab === 'laporan' && (
        <div className="space-y-5">
          {/* Control Panel: Rekap Mode + Date/Month/Year + Search + Export */}
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              {/* Rekap Mode Switcher */}
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setRekapMode('harian')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    rekapMode === 'harian'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Rekap Harian</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRekapMode('bulanan')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    rekapMode === 'bulanan'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarDays className="w-3.5 h-3.5" />
                  <span>Rekap Bulanan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRekapMode('tahunan')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                    rekapMode === 'tahunan'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>Rekap Tahunan</span>
                </button>
              </div>

              {/* Export Actions */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyWhatsApp}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  {copiedWa ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedWa ? 'Tersalin' : 'Salin Laporan WhatsApp'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredReportRows.length === 0}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh CSV</span>
                </button>
              </div>
            </div>

            {/* Period Filters + Search */}
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              {rekapMode === 'harian' && (
                <input
                  type="date"
                  value={filterDate}
                  onChange={(e) => setFilterDate(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700 outline-none focus:border-emerald-500"
                />
              )}

              {rekapMode === 'bulanan' && (
                <select
                  value={filterMonth}
                  onChange={(e) => setFilterMonth(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700 outline-none focus:border-emerald-500"
                >
                  {INDONESIAN_MONTHS.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              )}

              {(rekapMode === 'bulanan' || rekapMode === 'tahunan') && (
                <select
                  value={filterYear}
                  onChange={(e) => setFilterYear(Number(e.target.value))}
                  className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700 outline-none focus:border-emerald-500"
                >
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              )}

              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama guru, NIP, mapel, atau hari..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-medium text-slate-700 outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            {/* Summary KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700 block">
                  Total Kehadiran
                </span>
                <span className="text-xl sm:text-2xl font-black text-emerald-900 tabular-nums">
                  {filteredReportRows.length}
                </span>
                <span className="text-[11px] text-emerald-700/80 block">{activePeriodLabel}</span>
              </div>
              <div className="p-3.5 rounded-2xl bg-teal-50/70 border border-teal-200/80">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-teal-700 block">
                  Guru Berpartisipasi
                </span>
                <span className="text-xl sm:text-2xl font-black text-teal-900 tabular-nums">
                  {teacherSummaryList.length}
                </span>
                <span className="text-[11px] text-teal-700/80 block">
                  dari {activeTeacherCount || teacherSummaryList.length} pendidik
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200/80">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-amber-700 block">
                  Ketepatan Waktu ({PIKET_START_LABEL}–{PIKET_ONTIME_END_LABEL})
                </span>
                <span className="text-xl sm:text-2xl font-black text-slate-900 tabular-nums">
                  {filteredReportRows.length > 0 ? `${reportPunctualityStats.rate}%` : '-'}
                </span>
                <span className="text-[11px] text-amber-800/80 block">
                  Tepat: {reportPunctualityStats.onTime} &bull; Terlambat: {reportPunctualityStats.late}
                </span>
              </div>
            </div>
          </div>

          {/* Per-Teacher Summary Table for Bulanan & Tahunan */}
          {(rekapMode === 'bulanan' || rekapMode === 'tahunan') && (
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  Ringkasan Rekap {rekapMode === 'bulanan' ? 'Bulanan' : 'Tahunan'} per Guru
                </h3>
                <p className="text-xs text-slate-500">Periode: {activePeriodLabel}</p>
              </div>

              {teacherSummaryList.length === 0 ? (
                <div className="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-xs font-semibold">
                  Belum ada data kehadiran piket pada periode {activePeriodLabel}.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        <th className="py-3 px-3 w-10 text-center">No</th>
                        <th className="py-3 px-3.5 min-w-[200px]">Nama Guru</th>
                        {rekapMode === 'tahunan' &&
                          SHORT_MONTHS.map((m) => (
                            <th key={m} className="py-3 px-2 text-center w-10">
                              {m}
                            </th>
                          ))}
                        <th className="py-3 px-3.5 text-center whitespace-nowrap">Total Hadir</th>
                        <th className="py-3 px-3.5 text-center whitespace-nowrap">Tepat Waktu</th>
                        <th className="py-3 px-3.5 text-right whitespace-nowrap">Kehadiran Terakhir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {teacherSummaryList.map((t, idx) => (
                        <tr key={`${t.nip}-${t.nama}`} className="hover:bg-emerald-50/30 transition-colors">
                          <td className="py-3 px-3 text-center font-bold text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3 px-3.5">
                            <p className="font-bold text-slate-900">{t.nama}</p>
                            <p className="text-[10.5px] text-slate-500">
                              {t.mapel || '-'} &bull; NIK: {t.nip}
                            </p>
                          </td>
                          {rekapMode === 'tahunan' &&
                            t.months.map((cnt, mIdx) => (
                              <td key={mIdx} className="py-3 px-2 text-center tabular-nums">
                                {cnt > 0 ? (
                                  <span className="inline-flex items-center justify-center min-w-[22px] px-1 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold text-[11px]">
                                    {cnt}
                                  </span>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                            ))}
                          <td className="py-3 px-3.5 text-center">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-[11px] tabular-nums">
                              {t.total} hari
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-800 font-bold text-[10.5px] tabular-nums">
                              {t.onTimeCount} tepat
                            </span>
                            {t.lateCount > 0 && (
                              <span className="ml-1 inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[10.5px] tabular-nums">
                                {t.lateCount} terlambat
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-right text-slate-600 whitespace-nowrap tabular-nums">
                            <span className="font-semibold">{formatTanggalIndo(t.lastDate)}</span>
                            <span className="block text-[10.5px] text-slate-400 font-mono">
                              {t.lastTime} WIB
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Detailed Attendance Log Table: Nama Guru, Hari, Tanggal, Jam Kehadiran */}
          <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-black text-slate-900">
                  Daftar Rincian Kehadiran Piket
                </h3>
                <p className="text-xs text-slate-500">
                  {activePeriodLabel} &bull; {filteredReportRows.length} catatan kehadiran
                </p>
              </div>
            </div>

            {filteredReportRows.length === 0 ? (
              <div className="p-10 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200 space-y-1.5">
                <Calendar className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="text-xs font-semibold text-slate-600">
                  Tidak ada catatan kehadiran piket untuk periode {activePeriodLabel}.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        <th className="py-3 px-3.5 w-12 text-center">No</th>
                        <th className="py-3 px-3.5">Nama Guru</th>
                        <th className="py-3 px-3.5 w-32">Hari</th>
                        <th className="py-3 px-3.5 w-44">Tanggal</th>
                        <th className="py-3 px-3.5 w-36 whitespace-nowrap">Jam Kehadiran</th>
                        <th className="py-3 px-3.5 w-28 text-center">Jarak</th>
                        {isAdmin && <th className="py-3 px-3.5 w-16 text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredReportRows.map((item, idx) => (
                        <tr key={item.id} className="hover:bg-emerald-50/30 transition-colors">
                          <td className="py-3.5 px-3.5 text-center font-bold text-slate-400 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-3.5">
                            <p className="font-bold text-slate-900">{item.nama}</p>
                            <p className="text-[10.5px] text-slate-500">
                              {item.mapel || 'Guru'} &bull; NIK: {item.nip}
                            </p>
                          </td>
                          <td className="py-3.5 px-3.5 font-semibold text-slate-700">
                            {item.hari || '-'}
                          </td>
                          <td className="py-3.5 px-3.5 font-medium text-slate-700 tabular-nums whitespace-nowrap">
                            {formatTanggalIndo(item.tanggal)}
                          </td>
                          <td className="py-3.5 px-3.5 whitespace-nowrap">
                            {(() => {
                              const info = classifyPiketPunctuality(item.jam_kehadiran);
                              return (
                                <div className="flex flex-col items-start gap-0.5">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold font-mono text-[11px] tabular-nums ${
                                      info.isOnTime
                                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                        : 'bg-amber-50 border-amber-200 text-amber-800'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3 shrink-0" />
                                    {item.jam_kehadiran || '-'} WIB
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold ${
                                      info.isOnTime ? 'text-emerald-600' : 'text-amber-700'
                                    }`}
                                  >
                                    {info.shortLabel}
                                  </span>
                                </div>
                              );
                            })()}
                          </td>
                          <td className="py-3.5 px-3.5 text-center tabular-nums text-slate-600 font-medium">
                            {item.jarak_meter !== undefined ? formatDistance(item.jarak_meter) : '-'}
                          </td>
                          {isAdmin && (
                            <td className="py-3.5 px-3.5 text-right">
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                                title="Hapus catatan piket"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden space-y-3">
                  {filteredReportRows.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 truncate">{item.nama}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {item.mapel || 'Guru'} &bull; NIK: {item.nip}
                          </p>
                        </div>
                        {(() => {
                          const info = classifyPiketPunctuality(item.jam_kehadiran);
                          return (
                            <div className="text-right shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-bold font-mono text-[11px] tabular-nums ${
                                  info.isOnTime
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                    : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                              >
                                {item.jam_kehadiran} WIB
                              </span>
                              <span
                                className={`block text-[10px] font-bold mt-0.5 ${
                                  info.isOnTime ? 'text-emerald-600' : 'text-amber-700'
                                }`}
                              >
                                {info.shortLabel}
                              </span>
                            </div>
                          );
                        })()}
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-600">
                        <span className="font-semibold">
                          {item.hari}, {formatTanggalIndo(item.tanggal)}
                        </span>
                        <div className="flex items-center gap-2">
                          {item.jarak_meter !== undefined && (
                            <span className="text-slate-400 tabular-nums">
                              {formatDistance(item.jarak_meter)}
                            </span>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(item)}
                              className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ADMIN MODAL: ATUR TITIK KOORDINAT GPS SEKOLAH */}
      {settingsModalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>Pengaturan Titik Koordinat GPS Piket</span>
              </h3>
              <button
                type="button"
                onClick={() => setSettingsModalOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 text-[11.5px] text-emerald-900 space-y-1">
              <p className="font-bold">Cara termudah menentukan koordinat:</p>
              <p className="leading-relaxed">
                Berdiri di gerbang/titik piket sekolah lalu klik <strong>&ldquo;Ambil Lokasi GPS Saya Saat Ini&rdquo;</strong>, atau tempel koordinat dari Google Maps (contoh: <code>-6.365120, 106.854320</code>) ke kolom Latitude.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Nama Titik Lokasi</label>
                <input
                  type="text"
                  value={locName}
                  onChange={(e) => setLocName(e.target.value)}
                  placeholder="Gerbang Utama SMPIT Pondok Duta"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:border-emerald-500 font-medium"
                />
              </div>

              <button
                type="button"
                onClick={handleAdminUseCurrentGps}
                disabled={grabbingAdminGps}
                className="w-full py-2.5 px-4 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <Crosshair className={`w-4 h-4 ${grabbingAdminGps ? 'animate-spin' : ''}`} />
                <span>{grabbingAdminGps ? 'Membaca Sinyal GPS...' : 'Ambil Lokasi GPS Saya Saat Ini'}</span>
              </button>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Latitude</label>
                  <input
                    type="text"
                    value={locLat}
                    onChange={(e) => {
                      const val = e.target.value;
                      const pair = parseCoordinatePairInput(val);
                      if (pair) {
                        setLocLat(pair.lat);
                        setLocLng(pair.lng);
                      } else {
                        setLocLat(val);
                      }
                    }}
                    placeholder="-6.365120"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:border-emerald-500 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Longitude</label>
                  <input
                    type="text"
                    value={locLng}
                    onChange={(e) => setLocLng(e.target.value)}
                    placeholder="106.854320"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:border-emerald-500 font-mono"
                    required
                  />
                </div>
              </div>

              <div className="flex items-end gap-3">
                <div className="flex-1">
                  <label className="block font-bold text-slate-700 mb-1">Radius Area (Meter)</label>
                  <input
                    type="number"
                    min={10}
                    max={1000}
                    value={locRadius}
                    onChange={(e) => setLocRadius(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:border-emerald-500 font-bold"
                    required
                  />
                </div>
                {isValidCoordinate(locLat, locLng) && (
                  <a
                    href={`https://www.google.com/maps?q=${encodeURIComponent(`${locLat.trim()},${locLng.trim()}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Cek di Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSettingsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {savingSettings ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Simpan Koordinat</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-black text-slate-900 text-sm">Hapus Catatan Piket?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hapus kehadiran piket <strong>{deleteTarget.nama}</strong> tanggal{' '}
                  <strong>{formatTanggalIndo(deleteTarget.tanggal)}</strong> ({deleteTarget.jam_kehadiran} WIB)?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDeleteRecord}
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
