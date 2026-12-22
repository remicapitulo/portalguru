import React, { useEffect, useMemo, useState } from 'react';
import {
  Lightbulb,
  Send,
  Filter,
  Trash2,
  Calendar,
  Clock,
  CheckCircle2,
  XCircle,
  Info,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  AlertTriangle,
  Lock
} from 'lucide-react';
import { UsulanItem, User, UsulanStatus, UsulanKategori } from '../types';
import { dbService, isUsulanDeleteLocked } from '../db/storage';
import { spreadsheetService } from '../db/spreadsheetService';
import { isAdminOrKepsek } from '../utils/roles';

interface UsulanViewProps {
  currentUser: User | null;
  usulanList: UsulanItem[];
  openFormNonce?: number;
}

const WIB_TIMEZONE = 'Asia/Jakarta';

type StatusTone = 'emerald' | 'amber' | 'rose' | 'sky' | 'slate';

const TANGGAPAN_TONE_STYLES: Record<
  StatusTone,
  { box: string; label: string; body: string; meta: string }
> = {
  emerald: {
    box: 'bg-emerald-50/60 border-emerald-200/80',
    label: 'text-emerald-700',
    body: 'text-emerald-800',
    meta: 'text-emerald-600/80',
  },
  amber: {
    box: 'bg-amber-50/60 border-amber-200/80',
    label: 'text-amber-700',
    body: 'text-amber-900',
    meta: 'text-amber-700/75',
  },
  rose: {
    box: 'bg-rose-50/60 border-rose-200/80',
    label: 'text-rose-700',
    body: 'text-rose-900',
    meta: 'text-rose-600/80',
  },
  sky: {
    box: 'bg-sky-50/60 border-sky-200/80',
    label: 'text-sky-700',
    body: 'text-sky-900',
    meta: 'text-sky-600/80',
  },
  slate: {
    box: 'bg-slate-50 border-slate-200/80',
    label: 'text-slate-700',
    body: 'text-slate-800',
    meta: 'text-slate-500',
  },
};

interface ParsedUsulanDate {
  date: Date;
  hasTime: boolean;
}

const parseUsulanDate = (raw?: string | null): ParsedUsulanDate | null => {
  const val = String(raw ?? '').trim();
  if (!val || val === '0' || val === '-') return null;

  const ymdOnly = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(val);
  if (ymdOnly) {
    const [, y, m, d] = ymdOnly;
    const date = new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T00:00:00+07:00`);
    return !isNaN(date.getTime()) && date.getUTCFullYear() >= 1970 ? { date, hasTime: false } : null;
  }

  const ymdTime =
    /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*WIB)?$/i.exec(val);
  if (ymdTime) {
    const [, y, m, d, hh, mm, ss = '00'] = ymdTime;
    const date = new Date(
      `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm}:${ss}+07:00`
    );
    return !isNaN(date.getTime()) && date.getUTCFullYear() >= 1970 ? { date, hasTime: true } : null;
  }

  const dmy =
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[\s,]+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s*WIB)?)?$/i.exec(
      val
    );
  if (dmy) {
    const [, d, m, y, hh, mm, ss = '00'] = dmy;
    const hasTime = Boolean(hh && mm);
    const timePart = hasTime ? `${hh.padStart(2, '0')}:${mm}:${ss}` : '00:00:00';
    const date = new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${timePart}+07:00`);
    return !isNaN(date.getTime()) && date.getUTCFullYear() >= 1970 ? { date, hasTime } : null;
  }

  if (/^\d+$/.test(val)) return null;

  const parsed = new Date(val);
  if (isNaN(parsed.getTime()) || parsed.getUTCFullYear() < 1970) return null;

  return { date: parsed, hasTime: /\d{1,2}:\d{2}/.test(val) };
};

const isBlankSheetEpochDate = (val: string): boolean => {
  if (!val || /^\d+$/.test(val)) return val === '0';
  const ts = Date.parse(val);
  return !isNaN(ts) && new Date(ts).getUTCFullYear() < 1970;
};

const getWibMonthYear = (raw?: string | null): { month: number; year: number } | null => {
  const parsed = parseUsulanDate(raw);
  if (!parsed) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WIB_TIMEZONE,
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(parsed.date);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value) - 1;
  if (isNaN(year) || isNaN(month)) return null;
  return { month, year };
};

const formatWibDate = (date: Date): string =>
  date.toLocaleDateString('id-ID', {
    timeZone: WIB_TIMEZONE,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const formatWibTime = (date: Date): string => {
  const formatted = date
    .toLocaleTimeString('id-ID', {
      timeZone: WIB_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .replace(/\./g, ':');
  return `${formatted.startsWith('24:') ? `00:${formatted.slice(3)}` : formatted} WIB`;
};

const formatUsulanDateTime = (raw?: string | null): { dateStr: string; timeStr: string } => {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || isBlankSheetEpochDate(trimmed)) return { dateStr: '-', timeStr: '' };
  const parsed = parseUsulanDate(trimmed);
  if (!parsed) return { dateStr: trimmed, timeStr: '' };
  return {
    dateStr: formatWibDate(parsed.date),
    timeStr: parsed.hasTime ? formatWibTime(parsed.date) : '',
  };
};

const formatTanggapanDateTime = (raw?: string | null): string => {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || trimmed === '-' || isBlankSheetEpochDate(trimmed)) return '';
  const parsed = parseUsulanDate(trimmed);
  if (!parsed) return trimmed;
  const datePart = formatWibDate(parsed.date);
  return parsed.hasTime ? `${datePart}, ${formatWibTime(parsed.date)}` : datePart;
};

export const UsulanView: React.FC<UsulanViewProps> = ({
  currentUser,
  usulanList,
  openFormNonce,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser);

  // Form modal & states
  const [formModalOpen, setFormModalOpen] = useState(false);

  useEffect(() => {
    if (!openFormNonce) return;
    setFormModalOpen(true);
  }, [openFormNonce]);
  const [isiUsulan, setIsiUsulan] = useState('');
  const [kategori, setKategori] = useState<UsulanKategori>('Usulan Program');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccessMessage, setSubmitSuccessMessage] = useState<string | null>(null);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);

  // Filter states
  const [filterBulan, setFilterBulan] = useState<string>('all');
  const [filterTahun, setFilterTahun] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<UsulanItem | null>(null);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 15;

  // Extract available years
  const availableYears = useMemo(
    () =>
      Array.from(
        new Set(
          usulanList
            .map((u) => getWibMonthYear(u.tanggal)?.year ?? null)
            .filter((y): y is number => y !== null)
        )
      ).sort((a, b) => b - a),
    [usulanList]
  );

  // Ringkasan & opsi filter status dinamis mengikuti isi aktual kolom Status di spreadsheet
  const statusSummary = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const u of usulanList) {
      const label = String(u.status || '').trim();
      if (!label) continue;
      const key = label.toLowerCase();
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { label, count: 1 });
      }
    }
    return Array.from(counts.values()).sort((a, b) =>
      a.label.localeCompare(b.label, 'id', { sensitivity: 'base' })
    );
  }, [usulanList]);

  const hasEmptyStatus = useMemo(
    () => usulanList.some((u) => String(u.status || '').trim() === ''),
    [usulanList]
  );

  // Apply filters & sort newest first (oldest at the bottom)
  const filteredList = useMemo(() => {
    const filtered = usulanList.filter((item) => {
      const my = item.tanggal ? getWibMonthYear(item.tanggal) : null;
      const matchBulan =
        filterBulan === 'all' || (my !== null && my.month === parseInt(filterBulan, 10));
      const matchTahun =
        filterTahun === 'all' || (my !== null && my.year === parseInt(filterTahun, 10));
      const itemStatus = String(item.status || '').trim();
      const matchStatus =
        filterStatus === 'all' ||
        (filterStatus === '__empty__'
          ? itemStatus === ''
          : itemStatus.toLowerCase() === filterStatus.toLowerCase());

      return matchBulan && matchTahun && matchStatus;
    });

    return [...filtered].sort((a, b) => {
      const validA = parseUsulanDate(a.tanggal)?.date.getTime() ?? 0;
      const validB = parseUsulanDate(b.tanggal)?.date.getTime() ?? 0;

      if (validB !== validA) {
        return validB - validA;
      }

      const rowA = a.rowIndex ?? Number.MAX_SAFE_INTEGER;
      const rowB = b.rowIndex ?? Number.MAX_SAFE_INTEGER;
      return rowB - rowA;
    });
  }, [usulanList, filterBulan, filterTahun, filterStatus]);

  const totalPages = Math.ceil(filteredList.length / itemsPerPage) || 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const currentItems = filteredList.slice(startIndex, startIndex + itemsPerPage);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isiUsulan.trim() || !currentUser) return;

    setSubmitting(true);
    // Instant local add
    dbService.addUsulan({
      nip: currentUser.nip,
      nama: currentUser.nama,
      mapel: currentUser.mapel || 'Guru Mata Pelajaran',
      kategori,
      isi: isiUsulan.trim(),
    });

    // Send to Google Spreadsheet (only columns A-E) then read back actual row & column F status
    try {
      const res = await spreadsheetService.addUsulanToSpreadsheet(currentUser.nip, isiUsulan.trim());
      if (res?.success) {
        await spreadsheetService.syncUsulan({ force: true });
      }
    } catch (err) {
      console.warn('Sync to spreadsheet failed:', err);
    }

    setIsiUsulan('');
    setSubmitting(false);
    setFormModalOpen(false);
    setCurrentPage(1);
    setSubmitSuccessMessage('Aspirasi baru berhasil dikirimkan dan tercatat di daftar usulan.');
    setTimeout(() => setSubmitSuccessMessage(null), 5000);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const item = deleteTarget;
    setDeleteTarget(null);
    setDeleteErrorMessage(null);

    if (isUsulanDeleteLocked(item.status)) {
      setDeleteErrorMessage(`Usulan dengan status "${item.status}" tidak dapat dihapus.`);
      setTimeout(() => setDeleteErrorMessage(null), 5000);
      return;
    }

    if (item.rowIndex && currentUser) {
      try {
        const res = await spreadsheetService.deleteUsulanFromSpreadsheet(item.rowIndex, currentUser.nip);
        if (res && res.success === false && (res.locked || /tidak dapat dihapus/i.test(res.message || ''))) {
          setDeleteErrorMessage(res.message || 'Usulan dengan status tersebut tidak dapat dihapus.');
          setTimeout(() => setDeleteErrorMessage(null), 5000);
          await spreadsheetService.syncUsulan({ force: true });
          return;
        }
      } catch (err) {
        console.warn('Delete on spreadsheet failed:', err);
      }
    }

    dbService.deleteUsulan(item.id);
  };

  const getStatusStyle = (status: string) => {
    const s = status.toLowerCase();
    if (
      s.includes('ditolak') ||
      s.includes('tidak disetujui') ||
      s.includes('belum disetujui') ||
      s.includes('belum diterima') ||
      s.includes('batal') ||
      s.includes('gagal') ||
      s.includes('rejected')
    ) {
      return {
        tone: 'rose' as const,
        className: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    }
    if (
      s.includes('belum') ||
      s.includes('proses') ||
      s.includes('menunggu') ||
      s.includes('pending') ||
      s.includes('tinjau') ||
      s.includes('review') ||
      s.includes('antre')
    ) {
      return {
        tone: 'amber' as const,
        className: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    }
    if (
      s.includes('diterima') ||
      s.includes('disetujui') ||
      s.includes('selesai') ||
      s.includes('realisasi') ||
      s.includes('tuntas') ||
      s.includes('approved')
    ) {
      return {
        tone: 'emerald' as const,
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    }
    if (
      s.includes('terkirim') ||
      s.includes('masuk') ||
      s.includes('tercatat') ||
      s.includes('baru')
    ) {
      return {
        tone: 'sky' as const,
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    }
    return {
      tone: 'slate' as const,
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  };

  const getStatusBadge = (status: UsulanStatus) => {
    const label = String(status || '').trim();
    if (!label) {
      return <span className="text-[11px] font-medium text-slate-400">-</span>;
    }

    const { tone, className } = getStatusStyle(label);
    return (
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap ${className}`}
      >
        {tone === 'emerald' && <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />}
        {tone === 'amber' && <Clock className="w-3 h-3 text-amber-600 shrink-0" />}
        {tone === 'rose' && <XCircle className="w-3 h-3 text-rose-600 shrink-0" />}
        {tone === 'sky' && <Send className="w-3 h-3 text-sky-600 shrink-0" />}
        <span>{label}</span>
      </span>
    );
  };

  const renderTanggapanBox = (item: UsulanItem) => {
    const body = String(item.tanggapan_admin || '').trim();
    if (!body) return null;

    const statusLabel = String(item.status || '').trim();
    const { tone } = getStatusStyle(statusLabel);
    const toneStyle = TANGGAPAN_TONE_STYLES[tone];
    const heading = statusLabel ? `Tanggapan ${statusLabel}:` : 'Tanggapan:';

    const oleh = String(item.tanggapan_oleh || '').trim();
    const tanggapanTime = formatTanggapanDateTime(item.tanggapan_tanggal);
    const metaParts: string[] = [];
    if (oleh) metaParts.push(`Oleh: ${oleh}`);
    if (tanggapanTime) metaParts.push(tanggapanTime);

    return (
      <div className={`rounded-xl border px-3.5 py-2.5 ${toneStyle.box}`}>
        <p className={`text-[11px] leading-relaxed whitespace-pre-line ${toneStyle.body}`}>
          <span className={`font-bold ${toneStyle.label}`}>{heading}</span> {body}
        </p>
        {metaParts.length > 0 && (
          <p className={`mt-1 text-[10px] leading-snug tabular-nums ${toneStyle.meta}`}>
            {metaParts.join(' · ')}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Banner */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-linear-to-r from-amber-800 via-amber-950 to-slate-950 text-white p-5 sm:p-7 shadow-xl border border-amber-700/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-orange-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Lightbulb className="w-4 h-4 shrink-0" />
              <span>Ruang Aspirasi &amp; Request Manajemen</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-white tracking-tight">
              Suara Guru &amp; Aspirasi
            </h1>
            <p className="text-xs sm:text-sm text-amber-100/85 max-w-2xl leading-relaxed">
              Wadah penyampaian ide, kebutuhan sarana/prasarana, masukan, dan aspirasi ke manajemen
            </p>
          </div>

          <button
            type="button"
            onClick={() => setFormModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-white hover:bg-amber-50 text-amber-950 font-bold text-xs flex items-center gap-2 shadow-sm transition self-start sm:self-auto whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Sampaikan Aspirasi Baru</span>
          </button>
        </div>
      </section>

      {submitSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{submitSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSubmitSuccessMessage(null)}
            className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {deleteErrorMessage && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{deleteErrorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteErrorMessage(null)}
            className="p-1 rounded-lg hover:bg-rose-100 text-rose-700"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Full-width List Section */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h3 className="font-black text-slate-900 text-base">
              Daftar Usulan &amp; Tanggapan Manajemen
            </h3>
            <p className="text-xs text-slate-500">
              Total {filteredList.length} usulan tercatat (diurutkan dari terbaru ke terlama)
            </p>
          </div>

          {/* Quick Status Summary (mengikuti status aktual dari kolom Status database) */}
          {statusSummary.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              {statusSummary.map(({ label, count }) => (
                <span
                  key={label.toLowerCase()}
                  className={`px-2.5 py-1 rounded-lg border ${getStatusStyle(label).className}`}
                >
                  {count} {label}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Filter Row */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-2xl border border-slate-200 text-xs">
          <span className="font-bold text-slate-600 flex items-center gap-1 px-1">
            <Filter className="w-3.5 h-3.5 text-amber-600" /> Filter:
          </span>

          {/* Month Filter */}
          <select
            value={filterBulan}
            onChange={(e) => {
              setFilterBulan(e.target.value);
              setCurrentPage(1);
            }}
            className="bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 font-medium text-slate-700 outline-none"
          >
            <option value="all">Semua Bulan</option>
            <option value="0">Januari</option>
            <option value="1">Februari</option>
            <option value="2">Maret</option>
            <option value="3">April</option>
            <option value="4">Mei</option>
            <option value="5">Juni</option>
            <option value="6">Juli</option>
            <option value="7">Agustus</option>
            <option value="8">September</option>
            <option value="9">Oktober</option>
            <option value="10">November</option>
            <option value="11">Desember</option>
          </select>

          {/* Year Filter */}
          <select
            value={filterTahun}
            onChange={(e) => {
              setFilterTahun(e.target.value);
              setCurrentPage(1);
            }}
            className="bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 font-medium text-slate-700 outline-none"
          >
            <option value="all">Semua Tahun</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value);
              setCurrentPage(1);
            }}
            className="bg-white px-2.5 py-1.5 rounded-xl border border-slate-200 font-medium text-slate-700 outline-none"
          >
            <option value="all">Semua Status</option>
            {statusSummary.map(({ label }) => (
              <option key={label.toLowerCase()} value={label}>
                {label}
              </option>
            ))}
            {hasEmptyStatus && <option value="__empty__">Belum Ada Status</option>}
          </select>
        </div>

        {/* Empty State */}
        {currentItems.length === 0 ? (
          <div className="p-10 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed border-slate-200">
            <Lightbulb className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-600">
              Tidak ada usulan yang sesuai dengan filter yang dipilih.
            </p>
          </div>
        ) : (
          <>
            {/* DESKTOP VIEW: Table Layout (md and above) */}
            <div className="hidden md:block overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    <th className="py-3 px-3.5 w-12 text-center">No</th>
                    <th className="py-3 px-3.5 w-36 whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-3.5 w-52">Pengusul</th>
                    <th className="py-3 px-3.5">Aspirasi &amp; Tanggapan Manajemen</th>
                    <th className="py-3 px-3.5 w-36 whitespace-nowrap">Status</th>
                    <th className="py-3 px-3.5 w-20 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {currentItems.map((item, idx) => {
                    const { dateStr, timeStr } = formatUsulanDateTime(item.tanggal);

                    const isOwner = currentUser && currentUser.nip === item.nip;
                    const hasDeleteRole = isOwner || isAdmin;
                    const isDeleteLocked = isUsulanDeleteLocked(item.status);
                    const canDelete = hasDeleteRole && !isDeleteLocked;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-amber-50/30 transition-colors align-top"
                      >
                        <td className="py-3.5 px-3.5 text-center font-bold text-slate-400 tabular-nums">
                          {startIndex + idx + 1}
                        </td>
                        <td className="py-3.5 px-3.5 whitespace-nowrap text-slate-600 font-medium tabular-nums">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>{dateStr}</span>
                          </div>
                          {timeStr && (
                            <div className="pl-5 text-[10.5px] text-slate-400 font-medium tabular-nums mt-0.5">
                              {timeStr}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3.5">
                          <p className="font-bold text-slate-900 leading-snug">{item.nama}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{item.mapel}</p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">NIK: {item.nip}</p>
                        </td>
                        <td className="py-3.5 px-3.5 space-y-2.5">
                          {item.kategori && (
                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[10px]">
                              {item.kategori}
                            </span>
                          )}
                          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {item.isi}
                          </p>
                          {renderTanggapanBox(item)}
                        </td>
                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          {getStatusBadge(item.status)}
                        </td>
                        <td className="py-3.5 px-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {canDelete ? (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                                title="Hapus Usulan"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : hasDeleteRole && isDeleteLocked ? (
                              <span
                                className="inline-flex items-center justify-center p-1.5 rounded-lg text-slate-300 cursor-not-allowed"
                                title={`Usulan dengan status "${String(item.status).trim()}" tidak dapat dihapus`}
                                aria-label={`Usulan dengan status ${String(item.status).trim()} tidak dapat dihapus`}
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* MOBILE VIEW: Card Layout (below md) */}
            <div className="md:hidden space-y-3.5">
              {currentItems.map((item) => {
                const { dateStr, timeStr } = formatUsulanDateTime(item.tanggal);

                const isOwner = currentUser && currentUser.nip === item.nip;
                const hasDeleteRole = isOwner || isAdmin;
                const isDeleteLocked = isUsulanDeleteLocked(item.status);
                const canDelete = hasDeleteRole && !isDeleteLocked;

                return (
                  <div
                    key={item.id}
                    className="p-4 rounded-2xl border border-slate-200/90 hover:border-amber-300 transition shadow-xs bg-white space-y-2.5"
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-extrabold text-sm text-slate-900">
                            {item.nama}
                          </span>
                          <span className="text-xs text-slate-500 font-normal">
                            ({item.mapel})
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1 tabular-nums">
                            <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                            {dateStr}
                            {timeStr ? ` · ${timeStr}` : ''}
                          </span>
                          {item.kategori && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-semibold">
                              {item.kategori}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {getStatusBadge(item.status)}
                      </div>
                    </div>

                    {/* Content */}
                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50/60 p-3 rounded-xl border border-slate-100">
                      {item.isi}
                    </p>

                    {/* Admin Response Note */}
                    {renderTanggapanBox(item)}

                    {/* Footer Actions */}
                    <div className="pt-2 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100">
                      <span>NIK: {item.nip}</span>

                      <div className="flex items-center gap-2">
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                            title="Hapus Usulan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : hasDeleteRole && isDeleteLocked ? (
                          <span
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400"
                            title={`Usulan dengan status "${String(item.status).trim()}" tidak dapat dihapus`}
                          >
                            <Lock className="w-3 h-3" />
                            <span>Terkunci</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs font-semibold text-slate-600">
            <span>
              Halaman <strong>{safeCurrentPage}</strong> dari <strong>{totalPages}</strong>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeCurrentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pg) => (
                <button
                  type="button"
                  key={pg}
                  onClick={() => setCurrentPage(pg)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold transition ${
                    pg === safeCurrentPage
                      ? 'bg-amber-600 text-white'
                      : 'border border-slate-200 hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  {pg}
                </button>
              ))}

              <button
                type="button"
                disabled={safeCurrentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 disabled:opacity-40 disabled:pointer-events-none transition"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* NEW ASPIRATION MODAL */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-lg bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
                <Send className="w-4 h-4 text-amber-600" />
                <span>Sampaikan Aspirasi Baru</span>
              </h3>
              <button
                type="button"
                onClick={() => setFormModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                title="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-2xl text-xs text-amber-900 space-y-1">
              <p className="font-bold flex items-center gap-1.5 text-amber-800">
                <Info className="w-3.5 h-3.5 shrink-0" />
                Sampaikan Ide &amp; Kebutuhan Anda
              </p>
              <p className="text-[11px] leading-relaxed text-amber-900/90">
                Gunakan formulir ini untuk mengajukan kebutuhan fasilitas, perbaikan sarana, ide kegiatan, atau masukan untuk perbaikan berkelanjutan di SMPIT Pondok Duta.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Kategori Aspirasi
                </label>
                <select
                  value={kategori}
                  onChange={(e) => setKategori(e.target.value as UsulanKategori)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:border-amber-500"
                >
                  <option value="Usulan Program">Usulan Program / Kegiatan</option>
                  <option value="Permintaan Sarana">Permintaan Sarana &amp; Prasarana</option>
                  <option value="Ide Inovasi">Ide Inovasi Pembelajaran</option>
                  <option value="Masukan/Evaluasi">Masukan &amp; Evaluasi Sekolah</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Detail Usulan / Aspirasi
                </label>
                <textarea
                  value={isiUsulan}
                  onChange={(e) => setIsiUsulan(e.target.value)}
                  placeholder="Tuliskan secara lengkap rincian kebutuhan, kendala di kelas, atau ide inovasi Anda..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 outline-none focus:border-amber-500 h-40 resize-none leading-relaxed"
                  required
                  autoFocus
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="py-2.5 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs hover:shadow transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Kirimkan Aspirasi</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-black text-slate-900 text-sm">Hapus Aspirasi?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hapus aspirasi dari <strong>{deleteTarget.nama}</strong> dari portal dan spreadsheet?
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
