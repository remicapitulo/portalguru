import React, { useMemo, useState } from 'react';
import {
  Lightbulb,
  Send,
  Filter,
  Trash2,
  Calendar,
  MessageSquare,
  Clock,
  CheckCircle2,
  XCircle,
  Info,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  AlertTriangle
} from 'lucide-react';
import { UsulanItem, User, UsulanStatus, UsulanKategori } from '../types';
import { dbService } from '../db/storage';
import { spreadsheetService } from '../db/spreadsheetService';
import { isAdminOrKepsek } from '../utils/roles';

interface UsulanViewProps {
  currentUser: User | null;
  usulanList: UsulanItem[];
}

export const UsulanView: React.FC<UsulanViewProps> = ({
  currentUser,
  usulanList,
}) => {
  const isAdmin = isAdminOrKepsek(currentUser);

  // Form modal & states
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [isiUsulan, setIsiUsulan] = useState('');
  const [kategori, setKategori] = useState<UsulanKategori>('Usulan Program');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccessMessage, setSubmitSuccessMessage] = useState<string | null>(null);

  // Filter states
  const [filterBulan, setFilterBulan] = useState<string>('all');
  const [filterTahun, setFilterTahun] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');

  // Admin response modal state
  const [responseModalOpen, setResponseModalOpen] = useState(false);
  const [selectedUsulan, setSelectedUsulan] = useState<UsulanItem | null>(null);
  const [newStatus, setNewStatus] = useState<UsulanStatus>('Proses');
  const [adminNote, setAdminNote] = useState('');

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
            .map((u) => {
              const d = new Date(u.tanggal);
              return isNaN(d.getTime()) ? null : d.getFullYear();
            })
            .filter(Boolean) as number[]
        )
      ).sort((a, b) => b - a),
    [usulanList]
  );

  // Apply filters & sort newest first (oldest at the bottom)
  const filteredList = useMemo(() => {
    const filtered = usulanList.filter((item) => {
      if (!item.tanggal) return true;
      const d = new Date(item.tanggal);

      const matchBulan = filterBulan === 'all' || d.getMonth() === parseInt(filterBulan, 10);
      const matchTahun = filterTahun === 'all' || d.getFullYear() === parseInt(filterTahun, 10);
      const matchStatus = filterStatus === 'all' || item.status.toLowerCase() === filterStatus.toLowerCase();

      return matchBulan && matchTahun && matchStatus;
    });

    return [...filtered].sort((a, b) => {
      const timeA = a.tanggal ? new Date(a.tanggal).getTime() : 0;
      const timeB = b.tanggal ? new Date(b.tanggal).getTime() : 0;
      const validA = isNaN(timeA) ? 0 : timeA;
      const validB = isNaN(timeB) ? 0 : timeB;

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

    // Send to Google Spreadsheet in background
    try {
      await spreadsheetService.addUsulanToSpreadsheet(currentUser.nip, isiUsulan.trim());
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

    dbService.deleteUsulan(item.id);
    if (item.rowIndex && currentUser) {
      try {
        await spreadsheetService.deleteUsulanFromSpreadsheet(item.rowIndex, currentUser.nip);
      } catch (err) {
        console.warn('Delete on spreadsheet failed:', err);
      }
    }
  };

  const handleOpenResponse = (item: UsulanItem) => {
    setSelectedUsulan(item);
    setNewStatus(item.status);
    setAdminNote(item.tanggapan_admin || '');
    setResponseModalOpen(true);
  };

  const handleSaveResponse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUsulan) return;

    dbService.updateUsulanStatus(selectedUsulan.id, newStatus, adminNote.trim());
    setResponseModalOpen(false);
  };

  const getStatusBadge = (status: UsulanStatus) => {
    switch (status) {
      case 'Diterima':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" /> Diterima
          </span>
        );
      case 'Proses':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 whitespace-nowrap">
            <Clock className="w-3 h-3 text-amber-600 shrink-0" /> Sedang Diproses
          </span>
        );
      case 'Ditolak':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
            <XCircle className="w-3 h-3 text-rose-600 shrink-0" /> Belum Disetujui
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200 whitespace-nowrap">
            <Send className="w-3 h-3 text-sky-600 shrink-0" /> Terkirim
          </span>
        );
    }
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

          {/* Quick Status Summary */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              {usulanList.filter((u) => u.status === 'Diterima').length} Diterima
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              {usulanList.filter((u) => u.status === 'Proses').length} Proses
            </span>
          </div>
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
            <option value="Terkirim">Terkirim</option>
            <option value="Proses">Sedang Diproses</option>
            <option value="Diterima">Diterima</option>
            <option value="Ditolak">Belum Disetujui</option>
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
                    <th className="py-3 px-3.5 w-32 whitespace-nowrap">Tanggal</th>
                    <th className="py-3 px-3.5 w-52">Pengusul</th>
                    <th className="py-3 px-3.5">Aspirasi &amp; Tanggapan Manajemen</th>
                    <th className="py-3 px-3.5 w-36 whitespace-nowrap">Status</th>
                    <th className="py-3 px-3.5 w-36 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {currentItems.map((item, idx) => {
                    const dateStr = item.tanggal
                      ? new Date(item.tanggal).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : '-';

                    const isOwner = currentUser && currentUser.nip === item.nip;
                    const canDelete = isOwner || isAdmin;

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
                        </td>
                        <td className="py-3.5 px-3.5">
                          <p className="font-bold text-slate-900 leading-snug">{item.nama}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{item.mapel}</p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">NIK: {item.nip}</p>
                        </td>
                        <td className="py-3.5 px-3.5 space-y-2">
                          {item.kategori && (
                            <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[10px]">
                              {item.kategori}
                            </span>
                          )}
                          <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                            {item.isi}
                          </p>
                          {item.tanggapan_admin && (
                            <div className="p-2.5 rounded-xl bg-blue-50/70 border border-blue-100 text-blue-900 flex items-start gap-2">
                              <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                              <div className="text-[11px] leading-relaxed">
                                <span className="font-bold text-blue-700 uppercase tracking-wide mr-1">
                                  Tanggapan:
                                </span>
                                {item.tanggapan_admin}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3.5 whitespace-nowrap">
                          {getStatusBadge(item.status)}
                        </td>
                        <td className="py-3.5 px-3.5 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => handleOpenResponse(item)}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold text-[11px] transition inline-flex items-center gap-1 cursor-pointer"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>Tindak Lanjuti</span>
                              </button>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(item)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                                title="Hapus Usulan"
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

            {/* MOBILE VIEW: Card Layout (below md) */}
            <div className="md:hidden space-y-3.5">
              {currentItems.map((item) => {
                const dateStr = item.tanggal
                  ? new Date(item.tanggal).toLocaleDateString('id-ID', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '-';

                const isOwner = currentUser && currentUser.nip === item.nip;
                const canDelete = isOwner || isAdmin;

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
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {dateStr}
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
                    {item.tanggapan_admin && (
                      <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-100 text-xs text-blue-900 flex items-start gap-2">
                        <MessageSquare className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold block text-[11px] text-blue-700 uppercase tracking-wide">
                            Tanggapan Manajemen:
                          </span>
                          <p className="text-[11px] mt-0.5 leading-relaxed">{item.tanggapan_admin}</p>
                        </div>
                      </div>
                    )}

                    {/* Footer Actions */}
                    <div className="pt-2 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-100">
                      <span>NIK: {item.nip}</span>

                      <div className="flex items-center gap-2">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleOpenResponse(item)}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-bold transition flex items-center gap-1"
                          >
                            <MessageSquare className="w-3 h-3" />
                            <span>Tindak Lanjuti</span>
                          </button>
                        )}

                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 transition"
                            title="Hapus Usulan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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

      {/* ADMIN RESPONSE MODAL */}
      {responseModalOpen && selectedUsulan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-black text-slate-900 text-sm">
                Tindak Lanjuti Usulan Guru
              </h3>
              <button
                type="button"
                onClick={() => setResponseModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl text-xs text-slate-600">
              <p className="font-bold text-slate-800">{selectedUsulan.nama}</p>
              <p className="mt-1 line-clamp-3 text-slate-600 italic">
                &ldquo;{selectedUsulan.isi}&rdquo;
              </p>
            </div>

            <form onSubmit={handleSaveResponse} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Status Usulan
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as UsulanStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-bold outline-none"
                >
                  <option value="Terkirim">Terkirim</option>
                  <option value="Proses">Sedang Diproses</option>
                  <option value="Diterima">Diterima &amp; Disetujui</option>
                  <option value="Ditolak">Belum Dapat Disetujui</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Catatan / Tanggapan dari Manajemen
                </label>
                <textarea
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder="Contoh: Disetujui, pengadaan barang dialokasikan pada anggaran pekan ini..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs outline-none h-24 resize-none"
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResponseModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-xs hover:shadow"
                >
                  Simpan Tanggapan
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
