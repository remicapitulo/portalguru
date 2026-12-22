import { AppDatabase, User, AcademicEvent, UploadRecord, UsulanItem, JurnalItem, KetidakhadiranItem, PiketItem, SchoolConfig, DocumentType, SemesterType, GradeClass } from '../types';
import { initialDatabase, initialConfig } from './initialData';
import { normalizeCoordinateString, normalizeRadiusMeter } from '../utils/piket';

const STORAGE_KEY = 'portal_guru_smpit_pondok_duta_db_v1';
const AUTH_KEY = 'portal_guru_logged_user';

type Listener = (db: AppDatabase) => void;

export interface TeacherProgressSummary {
  percentage: number;
  filledSlots: number;
  totalSlots: number;
  breakdown: Record<DocumentType, number>;
}

interface NormalizedUploadRecordEntry {
  rec: UploadRecord;
  recTid: string;
  cleanRecNip: string;
  cleanFileName: string;
  cleanRecName: string;
}

class FlexibleDatabaseService {
  private db: AppDatabase;
  private listeners: Set<Listener> = new Set();
  private teacherProgressCache: Map<string, TeacherProgressSummary> = new Map();
  private normalizedRecordsCache: NormalizedUploadRecordEntry[] | null = null;

  constructor() {
    this.db = this.loadFromStorage();
  }

  private loadFromStorage(): AppDatabase {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.config && Array.isArray(parsed.users)) {
          let needsResave = false;

          // Check if users were corrupted with empty or dummy "Guru" placeholders
          const validUsers = parsed.users.filter(
            (u: User) =>
              u &&
              typeof u.nama === 'string' &&
              u.nama.trim().length > 2 &&
              u.nama.trim().toLowerCase() !== 'guru' &&
              typeof u.nip === 'string' &&
              u.nip.trim() !== '' &&
              !('nama_kegiatan' in (u as any))
          );

          // If fewer than 5 valid teachers remain, localStorage was corrupted by empty sync. Restore initialUsers!
          if (validUsers.length < 5) {
            parsed.users = JSON.parse(JSON.stringify(initialDatabase.users));
            needsResave = true;
          } else {
            parsed.users = validUsers;
          }

          // Ensure uploadRecords contains legitimate records from sheet PerangkatPembelajaran
          const validRecords = Array.isArray(parsed.uploadRecords)
            ? parsed.uploadRecords.filter(
                (r: UploadRecord) =>
                  r &&
                  typeof r.teacher_id === 'string' &&
                  r.teacher_id.trim() !== '' &&
                  typeof r.doc_type === 'string' &&
                  ['MODUL', 'CP', 'ATP', 'KKTP', 'PROTA', 'PROSEM'].includes(r.doc_type.trim().toUpperCase()) &&
                  !('nama_kegiatan' in (r as any))
              )
            : [];

          if (validRecords.length < 10) {
            parsed.uploadRecords = JSON.parse(JSON.stringify(initialDatabase.uploadRecords));
            needsResave = true;
          } else {
            parsed.uploadRecords = validRecords;
          }

          if (!parsed.config.drive_folder_perangkat_id) {
            parsed.config.drive_folder_perangkat_id = '1sgMfoLIvjrjRbBO6__inK2ZQ4d7XrJcp';
            parsed.config.drive_folder_perangkat_name = 'Folder Perangkat Pembelajaran';
            needsResave = true;
          }

          // Clean up any remaining dummy values from old cache to avoid confusion
          const isDummyHeadmaster = !parsed.config.headmaster || parsed.config.headmaster === 'H. Sudirman, M.Pd.I';
          const isInvalidHeadmasterNip = !parsed.config.headmaster_nip || parsed.config.headmaster_nip === '197508152002121003' || parsed.config.headmaster_nip === '03.18.10.49';
          const isDummyVice = !parsed.config.vice_headmaster || parsed.config.vice_headmaster === 'Drs. H. Ahmad Fauzi, M.Pd';
          const isInvalidViceNip = !parsed.config.vice_headmaster_nip || parsed.config.vice_headmaster_nip === '197805122005011002' || parsed.config.vice_headmaster_nip === '02.20.09.112';

          if (isDummyHeadmaster || isInvalidHeadmasterNip || isDummyVice || isInvalidViceNip) {
            needsResave = true;
          }

          const cleanViceNip = '03.18.10.49';
          const cleanHeadNip = '03.13.01.13';

          const isBrokenLogoUrl = !parsed.config.school_logo_url || parsed.config.school_logo_url.includes('1mnkKRHv-bqHsof1Lz4qdJd-o');
          if (isBrokenLogoUrl) {
            needsResave = true;
          }

          parsed.config = {
              ...initialConfig,
              ...parsed.config,
              npsn: (parsed.config.npsn === '20268412' || !parsed.config.npsn) ? '20276180' : parsed.config.npsn,
              foundation_name: (!parsed.config.foundation_name || parsed.config.foundation_name === 'Yayasan Pondok Duta')
                ? 'Yayasan Perguruan Islam Pondok Duta'
                : parsed.config.foundation_name,
              headmaster: isDummyHeadmaster ? 'Abu Haripin, M.Pd' : parsed.config.headmaster,
              headmaster_nip: isInvalidHeadmasterNip ? cleanHeadNip : parsed.config.headmaster_nip,
              headmaster_nik: isInvalidHeadmasterNip ? cleanHeadNip : (parsed.config.headmaster_nik || parsed.config.headmaster_nip),
              vice_headmaster: isDummyVice ? 'Nilam Cahya, S.Pd' : parsed.config.vice_headmaster,
              vice_headmaster_nip: isInvalidViceNip ? cleanViceNip : parsed.config.vice_headmaster_nip,
              vice_headmaster_nik: isInvalidViceNip ? cleanViceNip : (parsed.config.vice_headmaster_nik || parsed.config.vice_headmaster_nip),
              vice_headmaster_title: parsed.config.vice_headmaster_title || 'Tim Kurikulum',
              school_logo_url: isBrokenLogoUrl
                ? 'https://lh3.googleusercontent.com/d/1mnkKRHv-bgHsof1Lz4qdJcPwIg31MT9x'
                : parsed.config.school_logo_url,
              logo_folder_id: parsed.config.logo_folder_id || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ',
              penilaian_spreadsheet_id: (!parsed.config.penilaian_spreadsheet_id || parsed.config.penilaian_spreadsheet_id === '1D84CHqZvo7DQyhZ90uCphJhcOjDQh7EKt4Psey3BqdY')
                ? '1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU'
                : parsed.config.penilaian_spreadsheet_id,
              penilaian_apps_script_url: (!parsed.config.penilaian_apps_script_url || parsed.config.penilaian_apps_script_url.includes('AKfycbwNy8Gnl') || parsed.config.penilaian_apps_script_url.includes('AKfycbz2QHXUWcpxbsINs'))
                ? 'https://script.google.com/macros/s/AKfycby-gw1SGTIsKc1JWSK5AaHeARqn2TBxcL25SOeJt8VpOUVGCwlXFphxpmbnGm9e8Ts/exec'
                : parsed.config.penilaian_apps_script_url,
              piket_latitude: normalizeCoordinateString(parsed.config.piket_latitude, 'lat'),
              piket_longitude: normalizeCoordinateString(parsed.config.piket_longitude, 'lng'),
              piket_radius_meter: normalizeRadiusMeter(parsed.config.piket_radius_meter) ?? 50,
              piket_location_name: parsed.config.piket_location_name || 'Gerbang Utama SMPIT Pondok Duta'
            };

          if (!Array.isArray(parsed.piketList)) {
            parsed.piketList = [];
            needsResave = true;
          }

          if (!parsed.config.penilaian_spreadsheet_id || parsed.config.penilaian_spreadsheet_id === '1D84CHqZvo7DQyhZ90uCphJhcOjDQh7EKt4Psey3BqdY') {
            parsed.config.penilaian_spreadsheet_id = '1qVFbc3xC7jpQtZYmR-pfBQGuSa-OSxYZgfbYT-hToXU';
            needsResave = true;
          }

          if (!parsed.config.penilaian_apps_script_url || parsed.config.penilaian_apps_script_url.includes('AKfycbwNy8Gnl') || parsed.config.penilaian_apps_script_url.includes('AKfycbz2QHXUWcpxbsINs')) {
            parsed.config.penilaian_apps_script_url = 'https://script.google.com/macros/s/AKfycby-gw1SGTIsKc1JWSK5AaHeARqn2TBxcL25SOeJt8VpOUVGCwlXFphxpmbnGm9e8Ts/exec';
            needsResave = true;
          }

          if (!Array.isArray(parsed.ketidakhadiranList)) {
            parsed.ketidakhadiranList = [];
            needsResave = true;
          } else {
            // Bersihkan data dummy/mock bawaan template jika spreadsheet telah dibersihkan
            const hasLegacyMock = parsed.ketidakhadiranList.some((k: any) =>
              k && (k.id === 'KTH-001' || k.id === 'KTH-002' || k.id === 'KTH-003' || k.id === 'KTH-004' || k.id === 'KTH-005')
            );
            if (hasLegacyMock) {
              parsed.ketidakhadiranList = parsed.ketidakhadiranList.filter((k: any) =>
                k && !['KTH-001', 'KTH-002', 'KTH-003', 'KTH-004', 'KTH-005'].includes(k.id)
              );
              needsResave = true;
            }
            // Bersihkan string base64 raksasa jika ada baris yang sempat menyimpan base64 di cell
            parsed.ketidakhadiranList.forEach((k: any) => {
              if (k && typeof k.surat_bukti_url === 'string' && k.surat_bukti_url.startsWith('data:image')) {
                k.surat_bukti_url = '';
                needsResave = true;
              }
            });
            const sanitizedKth = this.sanitizeKetidakhadiranList(parsed.ketidakhadiranList);
            if (sanitizedKth.length !== parsed.ketidakhadiranList.length || sanitizedKth.some((k, idx) => k.id !== parsed.ketidakhadiranList[idx]?.id)) {
              parsed.ketidakhadiranList = sanitizedKth;
              needsResave = true;
            }
          }

          // Strict user deduplication on load to prevent duplicate accounts (e.g., duplicate Abu Haripin)
          if (Array.isArray(parsed.users) && parsed.users.length > 0) {
            const seenNips = new Set<string>();
            const seenNames = new Set<string>();
            const uniqueUsers: User[] = [];

            for (const u of parsed.users) {
              if (!u || !u.nama) continue;
              const cleanNip = String(u.nip || '').trim().toLowerCase();
              const cleanName = String(u.nama || '').trim().toLowerCase();

              if (cleanNip) {
                if (seenNips.has(cleanNip)) {
                  needsResave = true;
                  continue;
                }
                seenNips.add(cleanNip);
              }

              if (cleanName && cleanName !== 'guru') {
                if (seenNames.has(cleanName)) {
                  needsResave = true;
                  continue;
                }
                seenNames.add(cleanName);
              }

              uniqueUsers.push(u);
            }

            if (uniqueUsers.length !== parsed.users.length) {
              parsed.users = uniqueUsers;
              needsResave = true;
            }

            if (this.sanitizeCrossUserAliases(parsed.users)) {
              needsResave = true;
            }
          }

          if (needsResave) {
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
            } catch (err) {
              console.warn('Storage resave warning:', err);
            }
          }

          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load database from localStorage, initializing defaults', e);
    }
    return JSON.parse(JSON.stringify(initialDatabase));
  }

  private sanitizeCrossUserAliases(users: User[]): boolean {
    if (!Array.isArray(users) || users.length === 0) return false;
    const primaryNipOwner = new Map<string, string>();
    for (const u of users) {
      const cleanNip = (u.nip || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
      if (cleanNip && cleanNip !== 'admin') {
        primaryNipOwner.set(cleanNip, u.id || cleanNip);
      }
    }

    let changed = false;
    for (const u of users) {
      if (!Array.isArray(u.nip_aliases) || u.nip_aliases.length === 0) continue;
      const selfCleanNip = (u.nip || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
      const selfOwnerId = u.id || selfCleanNip;
      const filtered = u.nip_aliases.filter((alias) => {
        const cleanAlias = (alias || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
        const owner = primaryNipOwner.get(cleanAlias);
        if (owner && owner !== selfOwnerId) {
          return false;
        }
        return true;
      });
      if (filtered.length !== u.nip_aliases.length) {
        u.nip_aliases = filtered;
        changed = true;
      }
    }
    return changed;
  }

  private isNameMatchStrict(recName?: string, teacherName?: string): boolean {
    if (!recName || !teacherName) return false;
    const cleanRec = recName.toLowerCase().replace(/[^a-z]/g, '');
    const cleanTeacher = teacherName.toLowerCase().replace(/[^a-z]/g, '');
    if (cleanRec && cleanTeacher && cleanRec === cleanTeacher) return true;

    const titles = new Set([
      'spd', 'mpd', 'ssos', 'shum', 'skom', 'sor', 'ssi', 'sag', 'si',
      'spdi', 'mpdi', 'sgeo', 'st', 'se', 'mm', 'dra', 'drs', 'dr', 'hj'
    ]);
    const tokenize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 1 && !titles.has(w));

    const rTokens = tokenize(recName);
    const tTokens = tokenize(teacherName);
    if (rTokens.length === 0 || tTokens.length === 0) return false;
    if (rTokens.join('') === tTokens.join('')) return true;
    const common = rTokens.filter((w) => tTokens.includes(w));
    if (common.length >= 2) return true;
    return common.length === 1 && (rTokens.length === 1 || tTokens.length === 1);
  }

  private getOtherPrimaryNipSet(teacher?: User): Set<string> {
    const selfClean = (teacher?.nip || '').replace(/^T-|^USR-/i, '').trim().toLowerCase();
    const otherNips = new Set<string>();
    for (const u of this.db.users || []) {
      if (!u || !u.nip) continue;
      if (teacher && (u.id === teacher.id || u.nip === teacher.nip)) continue;
      const cleanNip = u.nip.replace(/^T-|^USR-/i, '').trim().toLowerCase();
      if (cleanNip && cleanNip !== 'admin' && cleanNip !== selfClean) {
        otherNips.add(cleanNip);
      }
    }
    return otherNips;
  }

  private invalidateProgressCaches() {
    this.teacherProgressCache.clear();
    this.normalizedRecordsCache = null;
  }

  private getNormalizedUploadRecords(): NormalizedUploadRecordEntry[] {
    if (this.normalizedRecordsCache) {
      return this.normalizedRecordsCache;
    }
    this.normalizedRecordsCache = (this.db.uploadRecords || []).map((rec) => {
      const recTid = (rec.teacher_id || '').trim();
      return {
        rec,
        recTid,
        cleanRecNip: recTid.replace(/^T-|^USR-/, '').trim(),
        cleanFileName: rec.file_name ? rec.file_name.toLowerCase().replace(/[^a-z]/g, '') : '',
        cleanRecName: rec.teacher_name ? rec.teacher_name.toLowerCase().replace(/[^a-z]/g, '') : '',
      };
    });
    return this.normalizedRecordsCache;
  }

  private saveToStorage() {
    try {
      this.invalidateProgressCaches();
      this.db.lastUpdated = new Date().toISOString();
      const safeForStorage: AppDatabase = {
        ...this.db,
        users: (this.db.users || []).map(({ password: _omit, ...rest }) => rest),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(safeForStorage));
      this.notify();
    } catch (e) {
      console.error('Failed to save to localStorage', e);
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.db);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => listener(this.db));
  }

  public getDatabase(): AppDatabase {
    return this.db;
  }

  // ===== AUTH & USER METHODS =====
  public getLoggedInUser(): User | null {
    try {
      const saved = localStorage.getItem(AUTH_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return null;
  }

  public setLoggedInUser(user: User | null) {
    if (user) {
      const { password: _omit, ...safeUser } = user;
      localStorage.setItem(AUTH_KEY, JSON.stringify(safeUser));
    } else {
      localStorage.removeItem(AUTH_KEY);
    }
  }

  public authenticate(nip: string, pass: string): { success: boolean; user?: User; message: string } {
    const cleanNip = nip.trim();
    const cleanPass = pass.trim();

    if (!cleanNip || !cleanPass) {
      return { success: false, message: 'NIK / NIP dan Password wajib diisi.' };
    }

    // Hanya mencari user yang benar-benar ada di database users
    // Tidak ada akun admin default, tidak ada password bypass hardcoded
    const user = this.db.users.find((u) => {
      if (!u || !u.nip) return false;
      const target = cleanNip.toLowerCase();
      const matchNip =
        u.nip.trim().toLowerCase() === target ||
        (u.nip_aliases && u.nip_aliases.some((a) => a.toLowerCase().trim() === target));
      if (!matchNip) return false;
      // Wajib cocok persis dengan password di database user
      return String(u.password || '').trim() === cleanPass;
    });

    if (user) {
      return { success: true, user, message: `Selamat datang, ${user.nama}` };
    }

    return { success: false, message: 'NIK / NIP atau Password salah atau tidak cocok dengan database user.' };
  }

  public getTeachers(): User[] {
    return this.db.users
      .filter((u) => {
        if (!u || !u.nip || !u.nama) return false;
        const cleanNip = u.nip.trim().toLowerCase();
        const cleanRole = String(u.role || '').trim().toLowerCase();
        const cleanName = u.nama.trim().toLowerCase();
        return cleanNip !== '' && cleanNip !== 'admin' && cleanRole !== 'administrator' && cleanName !== '' && cleanName !== 'guru';
      })
      .sort((a, b) => (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' }));
  }

  public getAllUsers(): User[] {
    return this.db.users;
  }

  public replaceUsers(users: User[]) {
    // Only accept valid teachers with a valid NIP and non-placeholder name
    const valid = users.filter(
      (u) => u && u.nip && u.nip.trim() !== '' && u.nama && u.nama.trim() !== '' && u.nama !== 'Guru'
    );
    if (valid.length >= 2) {
      // Deduplicate strictly by clean NIP and clean name
      const seenNips = new Set<string>();
      const seenNames = new Set<string>();
      const deduplicated: User[] = [];

      for (const u of valid) {
        const cleanNip = u.nip.trim().toLowerCase();
        const cleanName = u.nama.trim().toLowerCase();
        if (seenNips.has(cleanNip) || seenNames.has(cleanName)) {
          continue;
        }
        seenNips.add(cleanNip);
        seenNames.add(cleanName);
        deduplicated.push(u);
      }

      // Sort teachers alphabetically (preserving administrator at the top)
      deduplicated.sort((a, b) => {
        if (a.role?.toLowerCase() === 'administrator') return -1;
        if (b.role?.toLowerCase() === 'administrator') return 1;
        return (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' });
      });
      this.sanitizeCrossUserAliases(deduplicated);
      this.db.users = deduplicated;
      this.saveToStorage();
    }
  }

  public addTeacher(teacher: Omit<User, 'id'>): User {
    const newTeacher: User = {
      ...teacher,
      id: teacher.nip ? `USR-${teacher.nip}` : 'GUR-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      role: teacher.role || 'Guru',
      avatar: teacher.nama ? teacher.nama.charAt(0).toUpperCase() : 'G'
    };
    this.db.users.push(newTeacher);
    // Keep teachers sorted
    this.db.users.sort((a, b) => {
      if (a.role?.toLowerCase() === 'administrator') return -1;
      if (b.role?.toLowerCase() === 'administrator') return 1;
      return (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' });
    });
    this.saveToStorage();
    return newTeacher;
  }

  public updateTeacher(id: string, updates: Partial<User>) {
    this.db.users = this.db.users.map((u) => (u.id === id || u.nip === id ? { ...u, ...updates } : u));
    this.db.users.sort((a, b) => {
      if (a.role?.toLowerCase() === 'administrator') return -1;
      if (b.role?.toLowerCase() === 'administrator') return 1;
      return (a.nama || '').localeCompare(b.nama || '', 'id', { sensitivity: 'base' });
    });
    this.saveToStorage();
  }

  public deleteTeacher(id: string) {
    this.db.users = this.db.users.filter((u) => u.id !== id && u.nip !== id);
    // Also remove associated upload records
    this.db.uploadRecords = this.db.uploadRecords.filter((r) => r.teacher_id !== id);
    this.saveToStorage();
  }

  // ===== CONFIG METHODS =====
  public getConfig(): SchoolConfig {
    return this.db.config;
  }

  public updateConfig(updates: Partial<SchoolConfig>) {
    const sanitized = { ...updates };
    // Synchronize NIP and NIK aliases so both vice_headmaster_nip and vice_headmaster_nik always match
    if (sanitized.vice_headmaster_nik !== undefined && !sanitized.vice_headmaster_nip) {
      sanitized.vice_headmaster_nip = sanitized.vice_headmaster_nik;
    } else if (sanitized.vice_headmaster_nip !== undefined) {
      sanitized.vice_headmaster_nik = sanitized.vice_headmaster_nip;
    }
    if (sanitized.headmaster_nik !== undefined && !sanitized.headmaster_nip) {
      sanitized.headmaster_nip = sanitized.headmaster_nik;
    } else if (sanitized.headmaster_nip !== undefined) {
      sanitized.headmaster_nik = sanitized.headmaster_nip;
    }
    if (sanitized.piket_latitude !== undefined) {
      sanitized.piket_latitude = normalizeCoordinateString(sanitized.piket_latitude, 'lat');
    }
    if (sanitized.piket_longitude !== undefined) {
      sanitized.piket_longitude = normalizeCoordinateString(sanitized.piket_longitude, 'lng');
    }
    if (sanitized.piket_radius_meter !== undefined) {
      const normRadius = normalizeRadiusMeter(sanitized.piket_radius_meter);
      if (normRadius !== null) sanitized.piket_radius_meter = normRadius;
    }
    let hasChanged = false;
    for (const key of Object.keys(sanitized) as Array<keyof SchoolConfig>) {
      if (this.db.config[key] !== sanitized[key]) {
        hasChanged = true;
        break;
      }
    }
    if (!hasChanged) return;
    this.db.config = { ...this.db.config, ...sanitized };
    this.saveToStorage();
  }

  // ===== EVENTS / KALDIK METHODS =====
  public getEvents(): AcademicEvent[] {
    return this.db.events;
  }

  public getRecentAndUpcomingEvents(daysAhead = 30): AcademicEvent[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const limitDate = new Date(today);
    limitDate.setDate(today.getDate() + daysAhead);
    limitDate.setHours(23, 59, 59, 999);

    return this.db.events.filter((evt) => {
      if (!evt.tanggal_awal_kegiatan) return false;
      const start = new Date(evt.tanggal_awal_kegiatan);
      start.setHours(0, 0, 0, 0);

      let end = new Date(start);
      if (evt.tanggal_akhir_kegiatan) {
        const parsed = new Date(evt.tanggal_akhir_kegiatan);
        if (!isNaN(parsed.getTime())) end = parsed;
      }
      end.setHours(23, 59, 59, 999);

      // Event is between today and limitDate, or currently ongoing
      return end >= today && start <= limitDate;
    });
  }

  public addEvent(event: Omit<AcademicEvent, 'id'>): AcademicEvent {
    const newEvent: AcademicEvent = {
      ...event,
      id: 'EVT-' + Math.random().toString(36).substring(2, 8).toUpperCase()
    };
    this.db.events.unshift(newEvent);
    this.saveToStorage();
    return newEvent;
  }

  public updateEvent(id: string, updates: Partial<AcademicEvent>) {
    this.db.events = this.db.events.map((e) => (e.id === id ? { ...e, ...updates } : e));
    this.saveToStorage();
  }

  public deleteEvent(id: string) {
    this.db.events = this.db.events.filter((e) => e.id !== id);
    this.saveToStorage();
  }

  public replaceEvents(events: AcademicEvent[]) {
    this.db.events = events;
    this.saveToStorage();
  }

  // ===== PERANGKAT PEMBELAJARAN / UPLOAD RECORDS =====
  public matchTeacherRecord(r: UploadRecord, teacher: User): boolean {
    if (!teacher || !r) return false;
    const recTid = (r.teacher_id || '').trim();
    const cleanRecNip = recTid.replace(/^T-|^USR-/, '').trim();
    const teacherNip = (teacher.nip || '').trim();
    const cleanTeacherNip = teacherNip.replace(/^T-|^USR-/, '').trim();

    if (recTid === teacher.id) return true;
    if (recTid === teacherNip || recTid === `T-${cleanTeacherNip}`) return true;
    if (cleanRecNip && cleanTeacherNip && cleanRecNip === cleanTeacherNip) return true;

    // Check aliases
    if (teacher.nip_aliases && teacher.nip_aliases.some((alias) => {
      const cleanAlias = alias.replace(/^T-|^USR-/, '').trim();
      return cleanRecNip === cleanAlias || recTid === alias || recTid === `T-${cleanAlias}`;
    })) {
      return true;
    }

    // If record explicitly carries another user's primary NIP, never match by fuzzy name/filename
    const otherNips = this.getOtherPrimaryNipSet(teacher);
    if (cleanRecNip && otherNips.has(cleanRecNip.toLowerCase())) {
      return false;
    }

    // Check teacher name match from record or filename (strictly no backwards substring or cross-word collision)
    if (teacher.nama) {
      if (r.teacher_name && this.isNameMatchStrict(r.teacher_name, teacher.nama)) {
        return true;
      }
      if (r.file_name) {
        const cleanTName = teacher.nama.toLowerCase().replace(/[^a-z]/g, '');
        const cleanFileName = r.file_name.toLowerCase().replace(/[^a-z]/g, '');
        if (cleanTName.length >= 6 && cleanFileName.includes(cleanTName)) {
          return true;
        }
      }
    }
    return false;
  }

  public getUploadRecordsList(
    teacherId: string,
    docType?: DocumentType,
    semester?: SemesterType,
    kelas?: GradeClass
  ): UploadRecord[] {
    const cleanId = (teacherId || '').replace(/^T-|^USR-/, '').trim();
    const teacher = this.db.users.find(
      (u) =>
        u.id === teacherId ||
        u.nip === teacherId ||
        `T-${u.nip}` === teacherId ||
        `USR-${u.nip}` === teacherId ||
        (u.nip && u.nip.replace(/^T-|^USR-/, '').trim() === cleanId) ||
        (u.nip_aliases && u.nip_aliases.some((a) => a.replace(/^T-|^USR-/, '').trim() === cleanId))
    );

    return this.db.uploadRecords.filter((r) => {
      if (teacher && !this.matchTeacherRecord(r, teacher)) return false;
      if (!teacher && r.teacher_id !== teacherId && r.teacher_id !== `T-${teacherId}`) return false;
      if (docType && r.doc_type !== docType) return false;
      if (semester && r.semester !== semester) return false;
      if (kelas && r.kelas !== kelas) return false;
      return true;
    });
  }

  public getAllUploadRecords(): UploadRecord[] {
    return this.db.uploadRecords;
  }

  public replaceUploadRecords(records: UploadRecord[]) {
    if (Array.isArray(records)) {
      const valid = records.filter(
        (r) =>
          r &&
          typeof r.teacher_id === 'string' &&
          r.teacher_id.trim() !== '' &&
          typeof r.doc_type === 'string' &&
          ['MODUL', 'CP', 'ATP', 'KKTP', 'PROTA', 'PROSEM'].includes(r.doc_type.trim().toUpperCase()) &&
          !('nama_kegiatan' in (r as any))
      );
      if (valid.length >= 1) {
        this.db.uploadRecords = valid;
        this.saveToStorage();
      }
    }
  }

  public getUploadRecordsForSlot(
    teacherId: string,
    docType: DocumentType,
    semester: SemesterType,
    kelas: GradeClass
  ): UploadRecord[] {
    const cleanId = (teacherId || '').replace(/^T-|^USR-/, '').trim();
    const teacher = this.db.users.find(
      (u) =>
        u.id === teacherId ||
        u.nip === teacherId ||
        `T-${u.nip}` === teacherId ||
        `USR-${u.nip}` === teacherId ||
        (u.nip && u.nip.replace(/^T-|^USR-/, '').trim() === cleanId) ||
        (u.nip_aliases && u.nip_aliases.some((a) => a.replace(/^T-|^USR-/, '').trim() === cleanId))
    );

    return this.db.uploadRecords.filter(
      (r) =>
        (teacher ? this.matchTeacherRecord(r, teacher) : (r.teacher_id === teacherId || r.teacher_id === `T-${cleanId}`)) &&
        r.doc_type === docType &&
        r.semester === semester &&
        r.kelas === kelas
    );
  }

  public getUploadRecordsGroupedBySlot(teacherId: string): Map<string, UploadRecord[]> {
    const grouped = new Map<string, UploadRecord[]>();
    const cleanId = (teacherId || '').replace(/^T-|^USR-/, '').trim();
    const teacher = this.db.users.find(
      (u) =>
        u.id === teacherId ||
        u.nip === teacherId ||
        `T-${u.nip}` === teacherId ||
        `USR-${u.nip}` === teacherId ||
        (u.nip && u.nip.replace(/^T-|^USR-/, '').trim() === cleanId) ||
        (u.nip_aliases && u.nip_aliases.some((a) => a.replace(/^T-|^USR-/, '').trim() === cleanId))
    );

    const teacherNip = teacher ? (teacher.nip || '').trim() : '';
    const cleanTeacherNip = teacherNip.replace(/^T-|^USR-/, '').trim();
    const cleanAliases = teacher?.nip_aliases
      ? teacher.nip_aliases.map((alias) => ({
          raw: alias,
          clean: alias.replace(/^T-|^USR-/, '').trim(),
        }))
      : [];
    const cleanTName = teacher?.nama ? teacher.nama.toLowerCase().replace(/[^a-z]/g, '') : '';
    const otherNips = this.getOtherPrimaryNipSet(teacher);

    const normalized = this.getNormalizedUploadRecords();
    for (let i = 0; i < normalized.length; i++) {
      const { rec, recTid, cleanRecNip, cleanFileName } = normalized[i];
      let isMatch = false;

      if (teacher) {
        if (
          recTid === teacher.id ||
          recTid === teacherNip ||
          recTid === `T-${cleanTeacherNip}` ||
          (cleanRecNip && cleanTeacherNip && cleanRecNip === cleanTeacherNip)
        ) {
          isMatch = true;
        } else if (cleanAliases.length > 0) {
          for (let j = 0; j < cleanAliases.length; j++) {
            const al = cleanAliases[j];
            if (cleanRecNip === al.clean || recTid === al.raw || recTid === `T-${al.clean}`) {
              isMatch = true;
              break;
            }
          }
        }
        if (!isMatch && !(cleanRecNip && otherNips.has(cleanRecNip.toLowerCase()))) {
          if (rec.teacher_name && this.isNameMatchStrict(rec.teacher_name, teacher.nama)) {
            isMatch = true;
          } else if (cleanTName.length >= 6 && cleanFileName && cleanFileName.includes(cleanTName)) {
            isMatch = true;
          }
        }
      } else {
        isMatch = recTid === teacherId || recTid === `T-${cleanId}`;
      }

      if (!isMatch) continue;
      const key = `${rec.doc_type}|${rec.semester}|${rec.kelas}`;
      let arr = grouped.get(key);
      if (!arr) {
        arr = [];
        grouped.set(key, arr);
      }
      arr.push(rec);
    }

    return grouped;
  }

  public addUploadRecord(record: Omit<UploadRecord, 'id' | 'uploaded_at'>): UploadRecord {
    const newRec: UploadRecord = {
      ...record,
      id: 'REC-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
      status: 'uploaded',
      uploaded_at: new Date().toISOString()
    };
    this.db.uploadRecords.unshift(newRec);
    this.saveToStorage();
    return newRec;
  }

  public deleteUploadRecord(id: string, fileName?: string, fileUrl?: string) {
    const cleanId = (id || '').trim().toLowerCase();
    const cleanFile = (fileName || '').trim().toLowerCase();
    const cleanUrl = (fileUrl || '').trim();
    this.db.uploadRecords = this.db.uploadRecords.filter((r) => {
      if (cleanId && (r.id || '').trim().toLowerCase() === cleanId) return false;
      if (cleanFile && (r.file_name || '').trim().toLowerCase() === cleanFile) return false;
      if (cleanUrl && (r.file_url || '').trim() === cleanUrl) return false;
      return true;
    });
    this.saveToStorage();
  }

  public calculateTeacherProgress(teacherId: string): TeacherProgressSummary {
    const cacheKey = (teacherId || '').trim();
    const cached = this.teacherProgressCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const docTypes: DocumentType[] = ['MODUL', 'CP', 'ATP', 'KKTP', 'PROTA', 'PROSEM'];
    const semesters: SemesterType[] = ['Semester 1', 'Semester 2'];
    const classes: GradeClass[] = ['Kelas 7', 'Kelas 8', 'Kelas 9'];
    const docTypeSet = new Set<string>(docTypes);
    const semesterSet = new Set<string>(semesters);
    const classSet = new Set<string>(classes);

    const cleanId = cacheKey.replace(/^T-|^USR-/, '').trim();
    const teacher = this.db.users.find(
      (u) =>
        u.id === teacherId ||
        u.nip === teacherId ||
        `T-${u.nip}` === teacherId ||
        `USR-${u.nip}` === teacherId ||
        (u.nip && u.nip.replace(/^T-|^USR-/, '').trim() === cleanId) ||
        (u.nip_aliases && u.nip_aliases.some((a) => a.replace(/^T-|^USR-/, '').trim() === cleanId))
    );

    const teacherNip = teacher ? (teacher.nip || '').trim() : '';
    const cleanTeacherNip = teacherNip.replace(/^T-|^USR-/, '').trim();
    const cleanAliases = teacher?.nip_aliases
      ? teacher.nip_aliases.map((alias) => ({
          raw: alias,
          clean: alias.replace(/^T-|^USR-/, '').trim(),
        }))
      : [];
    const cleanTName = teacher?.nama ? teacher.nama.toLowerCase().replace(/[^a-z]/g, '') : '';
    const otherNips = this.getOtherPrimaryNipSet(teacher);

    const filledSlotKeys = new Set<string>();
    const normalizedRecords = this.getNormalizedUploadRecords();

    for (let i = 0; i < normalizedRecords.length; i++) {
      const entry = normalizedRecords[i];
      const { rec, recTid, cleanRecNip, cleanFileName } = entry;

      if (!docTypeSet.has(rec.doc_type) || !semesterSet.has(rec.semester) || !classSet.has(rec.kelas)) {
        continue;
      }

      let isMatch = false;
      if (teacher) {
        if (
          recTid === teacher.id ||
          recTid === teacherNip ||
          recTid === `T-${cleanTeacherNip}` ||
          (cleanRecNip && cleanTeacherNip && cleanRecNip === cleanTeacherNip)
        ) {
          isMatch = true;
        } else if (cleanAliases.length > 0) {
          for (let j = 0; j < cleanAliases.length; j++) {
            const al = cleanAliases[j];
            if (cleanRecNip === al.clean || recTid === al.raw || recTid === `T-${al.clean}`) {
              isMatch = true;
              break;
            }
          }
        }
        if (!isMatch && !(cleanRecNip && otherNips.has(cleanRecNip.toLowerCase()))) {
          if (rec.teacher_name && this.isNameMatchStrict(rec.teacher_name, teacher.nama)) {
            isMatch = true;
          } else if (cleanTName.length >= 6 && cleanFileName && cleanFileName.includes(cleanTName)) {
            isMatch = true;
          }
        }
      } else {
        isMatch = recTid === teacherId || recTid === `T-${cleanId}`;
      }

      if (isMatch) {
        filledSlotKeys.add(`${rec.doc_type}|${rec.semester}|${rec.kelas}`);
      }
    }

    const totalSlots = docTypes.length * semesters.length * classes.length; // 36 slots
    let filledSlots = 0;

    const breakdown: Record<DocumentType, number> = {
      MODUL: 0,
      CP: 0,
      ATP: 0,
      KKTP: 0,
      PROTA: 0,
      PROSEM: 0
    };

    for (let d = 0; d < docTypes.length; d++) {
      const doc = docTypes[d];
      let docCount = 0;
      for (let s = 0; s < semesters.length; s++) {
        const sem = semesters[s];
        for (let k = 0; k < classes.length; k++) {
          if (filledSlotKeys.has(`${doc}|${sem}|${classes[k]}`)) {
            filledSlots++;
            docCount++;
          }
        }
      }
      breakdown[doc] = docCount;
    }

    const percentage = totalSlots > 0 ? Math.round((filledSlots / totalSlots) * 100) : 0;

    const result: TeacherProgressSummary = {
      percentage,
      filledSlots,
      totalSlots,
      breakdown
    };

    this.teacherProgressCache.set(cacheKey, result);
    return result;
  }

  public restoreInitialTeachers() {
    this.db.users = JSON.parse(JSON.stringify(initialDatabase.users));
    this.db.uploadRecords = JSON.parse(JSON.stringify(initialDatabase.uploadRecords));
    this.saveToStorage();
  }

  // ===== USULAN / SUARA GURU =====
  public getUsulanList(): UsulanItem[] {
    return this.db.usulanList;
  }

  public addUsulan(item: Omit<UsulanItem, 'id' | 'tanggal' | 'status'>): UsulanItem {
    const newUsulan: UsulanItem = {
      ...item,
      id: 'USL-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      tanggal: new Date().toISOString(),
      status: ''
    };
    this.db.usulanList.unshift(newUsulan);
    this.saveToStorage();
    return newUsulan;
  }

  public deleteUsulan(id: string): boolean {
    const target = this.db.usulanList.find((u) => u.id === id);
    if (target && isUsulanDeleteLocked(target.status)) {
      return false;
    }
    this.db.usulanList = this.db.usulanList.filter((u) => u.id !== id);
    this.saveToStorage();
    return true;
  }

  public replaceUsulan(usulan: UsulanItem[]) {
    this.db.usulanList = usulan;
    this.saveToStorage();
  }

  public updateSyncStatus(status: 'connected' | 'syncing' | 'error' | 'idle', errorMsg?: string) {
    this.db.syncStatus = status;
    this.db.syncErrorMsg = errorMsg;
    if (status === 'connected') {
      this.db.lastSyncTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    }
    this.saveToStorage();
  }

  public getSpreadsheetEditUrl(): string {
    return `https://docs.google.com/spreadsheets/d/${this.db.config.spreadsheet_id || '1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc'}/edit`;
  }

  // ===== JURNAL MENGAJAR =====
  public getJurnalList(teacherId?: string): JurnalItem[] {
    if (teacherId) {
      return this.db.jurnalList.filter((j) => j.teacher_id === teacherId);
    }
    return this.db.jurnalList;
  }

  public addJurnal(jurnal: Omit<JurnalItem, 'id'>): JurnalItem {
    const newJurnal: JurnalItem = {
      ...jurnal,
      id: 'JRN-' + Math.random().toString(36).substring(2, 8).toUpperCase()
    };
    this.db.jurnalList.unshift(newJurnal);
    this.saveToStorage();
    return newJurnal;
  }

  public deleteJurnal(id: string) {
    this.db.jurnalList = this.db.jurnalList.filter((j) => j.id !== id);
    this.saveToStorage();
  }

  // ===== DAFTAR KETIDAKHADIRAN GURU (DATABASE UTAMA) =====
  public getKetidakhadiranList(nip?: string): KetidakhadiranItem[] {
    const list = this.db.ketidakhadiranList || [];
    if (nip) {
      const clean = nip.replace(/^T-|^USR-/, '').trim();
      return list.filter((k) => k.nip === nip || k.nip.replace(/^T-|^USR-/, '').trim() === clean);
    }
    return list;
  }

  private sanitizeKetidakhadiranList(list: KetidakhadiranItem[]): KetidakhadiranItem[] {
    if (!Array.isArray(list)) return [];
    const seenFingerprints = new Set<string>();
    const seenIds = new Map<string, number>();
    const result: KetidakhadiranItem[] = [];

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!item) continue;

      const rawId = String(item.id || `KTH-ROW-${i + 1}`).trim();
      const fingerprint = `${rawId}|${(item.nip || '').trim()}|${(item.tanggal_awal || '').trim()}|${(item.jenis || '').trim()}|${(item.keterangan || '').trim()}`;
      if (seenFingerprints.has(fingerprint)) {
        continue;
      }
      seenFingerprints.add(fingerprint);

      const count = seenIds.get(rawId) || 0;
      seenIds.set(rawId, count + 1);
      const uniqueId = count === 0 ? rawId : `${rawId}-${count + 1}`;

      result.push(uniqueId === item.id ? item : { ...item, id: uniqueId });
    }

    return result;
  }

  public replaceKetidakhadiran(list: KetidakhadiranItem[]) {
    this.db.ketidakhadiranList = this.sanitizeKetidakhadiranList(list);
    this.saveToStorage();
  }

  public addKetidakhadiran(item: Omit<KetidakhadiranItem, 'id' | 'created_at'>): KetidakhadiranItem {
    const newItem: KetidakhadiranItem = {
      ...item,
      id: 'KTH-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
      created_at: new Date().toISOString()
    };
    if (!Array.isArray(this.db.ketidakhadiranList)) {
      this.db.ketidakhadiranList = [];
    }
    this.db.ketidakhadiranList.unshift(newItem);
    this.saveToStorage();
    return newItem;
  }

  public updateKetidakhadiran(id: string, updates: Partial<KetidakhadiranItem>) {
    if (!Array.isArray(this.db.ketidakhadiranList)) return;
    this.db.ketidakhadiranList = this.db.ketidakhadiranList.map((item) =>
      item.id === id ? { ...item, ...updates } : item
    );
    this.saveToStorage();
  }

  public deleteKetidakhadiran(id: string) {
    if (!Array.isArray(this.db.ketidakhadiranList)) return;
    this.db.ketidakhadiranList = this.db.ketidakhadiranList.filter((item) => item.id !== id);
    this.saveToStorage();
  }

  // ===== PIKET PENYAMBUTAN GURU (DATABASE UTAMA SHEET "Piket") =====
  public getPiketList(nip?: string): PiketItem[] {
    const list = Array.isArray(this.db.piketList) ? this.db.piketList : [];
    if (nip) {
      const clean = nip.replace(/^T-|^USR-/, '').trim();
      return list.filter((p) => p.nip === nip || p.nip.replace(/^T-|^USR-/, '').trim() === clean);
    }
    return list;
  }

  public replacePiket(list: PiketItem[]) {
    this.db.piketList = Array.isArray(list) ? list : [];
    this.saveToStorage();
  }

  public addPiket(item: PiketItem): PiketItem {
    if (!Array.isArray(this.db.piketList)) {
      this.db.piketList = [];
    }
    const existingIdx = this.db.piketList.findIndex(
      (p) => p.id === item.id || (p.nip === item.nip && p.tanggal === item.tanggal)
    );
    if (existingIdx !== -1) {
      this.db.piketList[existingIdx] = { ...this.db.piketList[existingIdx], ...item };
    } else {
      this.db.piketList.unshift(item);
    }
    this.saveToStorage();
    return item;
  }

  public deletePiket(id: string) {
    if (!Array.isArray(this.db.piketList)) return;
    this.db.piketList = this.db.piketList.filter((item) => item.id !== id);
    this.saveToStorage();
  }

  // ===== BACKUP, RESTORE & EXPORT / IMPORT =====
  public exportDatabaseJSON(): string {
    return JSON.stringify(this.db, null, 2);
  }

  public importDatabaseJSON(jsonStr: string): { success: boolean; message: string } {
    try {
      const parsed = JSON.parse(jsonStr) as AppDatabase;
      if (!parsed || !parsed.config || !Array.isArray(parsed.users)) {
        return { success: false, message: 'Format file JSON tidak valid untuk database Portal Guru.' };
      }
      this.db = parsed;
      this.saveToStorage();
      return { success: true, message: 'Database berhasil diimpor & disinkronkan secara instan!' };
    } catch (e: any) {
      return { success: false, message: 'Gagal memproses file JSON: ' + (e.message || String(e)) };
    }
  }

  public resetToDefault() {
    this.db = JSON.parse(JSON.stringify(initialDatabase));
    this.saveToStorage();
  }
}

export function isUsulanDeleteLocked(status?: string): boolean {
  const s = String(status || '').trim().toLowerCase();
  if (!s) return false;
  if (s.includes('belum diproses') || s.includes('belum proses')) return false;
  return (
    s.includes('diterima') ||
    s.includes('proses') ||
    s.includes('ditolak') ||
    s.includes('pending')
  );
}

export const dbService = new FlexibleDatabaseService();
