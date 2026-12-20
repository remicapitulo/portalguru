export type UserRole =
  | 'Administrator'
  | 'Kepsek'
  | 'Kepala Sekolah'
  | 'Wakasek'
  | 'Guru'
  | 'Tendik'
  | 'OB'
  | 'admin'
  | 'kepsek'
  | 'wakasek'
  | 'guru'
  | 'tendik'
  | 'ob';

export interface User {
  id: string;
  nip: string;
  nama: string;
  password?: string;
  role: string;
  mapel?: string;
  email?: string;
  avatar?: string;
  nip_aliases?: string[];
}

export type DocumentType = 'MODUL' | 'CP' | 'ATP' | 'KKTP' | 'PROTA' | 'PROSEM';
export type SemesterType = 'Semester 1' | 'Semester 2';
export type GradeClass = 'Kelas 7' | 'Kelas 8' | 'Kelas 9';

export interface UploadRecord {
  id: string;
  teacher_id: string;
  teacher_name: string;
  doc_type: DocumentType;
  semester: SemesterType;
  kelas: GradeClass;
  academic_year: string;
  file_name: string;
  file_url: string; // Data URL or external link
  file_size?: string;
  uploaded_at: string;
  status?: string;
}

export type EventStatus = 'belum' | 'berlangsung' | 'selesai';

export interface AcademicEvent {
  id: string;
  rowIndex?: number;
  nama_kegiatan: string;
  tanggal_awal_kegiatan: string; // YYYY-MM-DD or formatted string
  tanggal_akhir_kegiatan?: string; // YYYY-MM-DD
  penanggung_jawab: string;
  proposal?: string; // URL or Drive link
  file_id?: string; // Google Drive File ID
  proposal_name?: string;
  deskripsi?: string;
  lokasi?: string;
  status?: EventStatus;
}

export type UsulanStatus = 'Terkirim' | 'Proses' | 'Diterima' | 'Ditolak' | '' | (string & {});
export type UsulanKategori = 'Usulan Program' | 'Permintaan Sarana' | 'Masukan/Evaluasi' | 'Ide Inovasi' | string;

export interface UsulanItem {
  id: string;
  rowIndex?: number;
  nip: string;
  nama: string;
  mapel: string;
  kategori?: UsulanKategori;
  isi: string;
  tanggal: string; // ISO String or date format
  status: UsulanStatus;
  tanggapan_admin?: string;
  tanggapan_oleh?: string;
  tanggapan_tanggal?: string;
}

export interface JurnalItem {
  id: string;
  teacher_id: string;
  teacher_name: string;
  tanggal: string;
  kelas: string;
  jam_ke: string;
  mapel: string;
  materi_pokok: string;
  kegiatan_pembelajaran: string;
  jumlah_hadir: number;
  jumlah_absen: number;
  catatan_refleksi?: string;
}

export interface SchoolConfig {
  school_name: string;
  foundation_name?: string;
  academic_year: string;
  semester_active: SemesterType;
  headmaster: string;
  headmaster_nip?: string;
  headmaster_nik?: string;
  vice_headmaster?: string;
  vice_headmaster_nip?: string;
  vice_headmaster_nik?: string;
  vice_headmaster_title?: string;
  school_address: string;
  npsn: string;
  school_logo_url?: string;
  logo_folder_id?: string;
  drive_folder_name?: string;
  drive_folder_id?: string;
  drive_folder_perangkat_id?: string;
  drive_folder_perangkat_name?: string;
  spreadsheet_id: string;
  apps_script_url: string;
  eflayer_spreadsheet_id?: string;
  eflayer_apps_script_url?: string;
  eflayer_exemptions_json?: string;
  penilaian_spreadsheet_id?: string;
  penilaian_apps_script_url?: string;
  piket_latitude?: string;
  piket_longitude?: string;
  piket_radius_meter?: number;
  piket_location_name?: string;
}

export type JenisKetidakhadiran = 'Sakit' | 'Izin' | 'Cuti' | 'Dinas Luar' | 'Lainnya';
export type StatusKetidakhadiran = 'Menunggu' | 'Menunggu Verifikasi' | 'Disetujui' | 'Ditolak' | 'Diverifikasi';

export interface KetidakhadiranItem {
  id: string;
  rowIndex?: number;
  nip: string;
  nama: string;
  mapel?: string;
  tanggal_awal: string; // YYYY-MM-DD
  tanggal_akhir?: string; // YYYY-MM-DD
  jenis: JenisKetidakhadiran;
  keterangan: string;
  inval_guru?: string; // Guru pengganti jika ada KBM
  kelas_terdampak?: string; // e.g. Kelas 7A, 8B
  surat_bukti_url?: string; // URL surat dokter / tugas / izin
  surat_bukti_name?: string;
  ada_surat?: 'Ada Surat' | 'Tidak Ada' | 'Ada' | 'Tidak' | string;
  status: StatusKetidakhadiran;
  catatan_admin?: string;
  created_at: string;
}

export interface NilaiRataMuridRecord {
  id: string;
  tahun_ajaran: string;
  nip: string;
  nama: string;
  mapel: string;
  k7_s1: number | null;
  k7_s2: number | null;
  k8_s1: number | null;
  k8_s2: number | null;
  k9_s1: number | null;
  k9_s2: number | null;
  rata_s1: number;
  rata_s2: number;
  rata_total: number;
  catatan?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface PiketItem {
  id: string;
  rowIndex?: number;
  nip: string;
  nama: string;
  mapel?: string;
  hari: string; // e.g. Senin, Selasa
  tanggal: string; // YYYY-MM-DD
  jam_kehadiran: string; // HH:mm:ss
  latitude?: number | string;
  longitude?: number | string;
  jarak_meter?: number;
  akurasi_gps?: number;
  sumber_waktu?: string;
  created_at?: string;
}

export interface AppDatabase {
  config: SchoolConfig;
  users: User[];
  events: AcademicEvent[];
  uploadRecords: UploadRecord[];
  usulanList: UsulanItem[];
  jurnalList: JurnalItem[];
  ketidakhadiranList: KetidakhadiranItem[];
  piketList: PiketItem[];
  lastUpdated: string;
  lastSyncTime?: string;
  syncStatus?: 'connected' | 'syncing' | 'error' | 'idle';
  syncErrorMsg?: string;
}
