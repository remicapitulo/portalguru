import { AcademicEvent, UsulanItem, User, UploadRecord, PiketItem } from '../types';
import { dbService } from './storage';
import { cachedGasGet, invalidateServerGasCache } from './gasFetch';
import { normalizeCoordinateString, normalizeRadiusMeter } from '../utils/piket';

export interface SpreadsheetFolderInfo {
  success: boolean;
  academicYear?: string;
  folderId?: string;
  folderName?: string;
  folderPerangkatId?: string;
  folderPerangkatName?: string;
  message?: string;
}

export interface FetchOptions {
  force?: boolean;
  ttlMs?: number;
}

class GoogleSpreadsheetService {
  private readCache = new Map<string, { data: any; timestamp: number }>();
  private inFlightRequests = new Map<string, Promise<any>>();
  private inFlightSyncAll: Promise<{ success: boolean; message: string }> | null = null;
  private syncedAllThisSession = false;
  private readonly defaultTtlMs = 45_000;

  public hasSyncedAllThisSession(): boolean {
    return this.syncedAllThisSession;
  }

  private getApiUrl(): string {
    const config = dbService.getConfig();
    return config.apps_script_url || 'https://script.google.com/macros/s/AKfycby599LImP-J6RkN-zYc77G1MhqYFtCz8-GfzT_8zi8vUVXIkSFs2A6KhI5B7obT9Ft2/exec';
  }

  public invalidateCache(action?: string): void {
    if (action) {
      const apiUrl = this.getApiUrl();
      this.readCache.delete(`${apiUrl}|${action}`);
      this.readCache.delete(`${apiUrl}|getAll`);
    } else {
      this.readCache.clear();
    }
    invalidateServerGasCache(this.getApiUrl());
  }

  private setReadCache(apiUrl: string, action: string, payload: any) {
    this.readCache.set(`${apiUrl}|${action}`, {
      data: payload,
      timestamp: Date.now(),
    });
  }

  private async cachedGetAction<T>(
    action: string,
    options?: FetchOptions,
    fallbackMsg = 'Gagal terhubung ke Google Apps Script: '
  ): Promise<T> {
    const apiUrl = this.getApiUrl();
    const cacheKey = `${apiUrl}|${action}`;
    const ttlMs = options?.ttlMs ?? this.defaultTtlMs;

    if (!options?.force) {
      const cached = this.readCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < ttlMs) {
        return cached.data as T;
      }
      const existingFlight = this.inFlightRequests.get(cacheKey);
      if (existingFlight) {
        return existingFlight as Promise<T>;
      }
    }

    let requestPromise: Promise<any> | null = null;
    requestPromise = (async () => {
      try {
        const url = `${apiUrl}?action=${encodeURIComponent(action)}&_t=${Date.now()}`;
        const res = await cachedGasGet(url, { force: options?.force });
        const json = await res.json();
        if (json && json.success) {
          this.setReadCache(apiUrl, action, json);
        }
        return json;
      } catch (err: any) {
        console.warn(`Live ${action} failed, using cached data:`, err);
        return {
          success: false,
          message: fallbackMsg + (err?.message || String(err)),
        };
      } finally {
        if (this.inFlightRequests.get(cacheKey) === requestPromise) {
          this.inFlightRequests.delete(cacheKey);
        }
      }
    })();

    this.inFlightRequests.set(cacheKey, requestPromise);
    return requestPromise as Promise<T>;
  }

  // 1. Fetch Events & Academic Year from Sheet "event" & "Academic Year"
  public async fetchEvents(options?: FetchOptions): Promise<{
    success: boolean;
    data?: AcademicEvent[];
    academicFolder?: SpreadsheetFolderInfo;
    message?: string;
  }> {
    return this.cachedGetAction('getEvents', options);
  }

  private cleanUsulanCell(raw: unknown): string {
    const val = String(raw ?? '').trim();
    if (!val) return '';
    if (
      /^#(REF|N\/A|VALUE|NAME|DIV\/0|NUM|ERROR|LOADING)[!?]?$/i.test(val) ||
      val.toUpperCase() === 'LOADING...'
    ) {
      return '';
    }
    return val;
  }

  private mapUsulanRows(rows: any[]): UsulanItem[] {
    const pickCell = (...values: unknown[]): string | undefined => {
      for (const v of values) {
        const cleaned = this.cleanUsulanCell(v);
        if (cleaned) return cleaned;
      }
      return undefined;
    };

    return rows.map((u: any, i: number) => ({
      id: `USL-SS-${u.rowIndex || i + 2}`,
      rowIndex: u.rowIndex || i + 2,
      nama: u.nama || 'Guru',
      nip: String(u.nip || '').trim(),
      mapel: u.mapel || 'Guru Mapel',
      tanggal: u.tanggal || new Date().toISOString(),
      isi: u.isi || '',
      status: this.cleanUsulanCell(u.status),
      tanggapan_admin: pickCell(
        u.tanggapan_admin,
        u.tanggapan,
        u.catatan_tanggapan,
        u.catatan_admin,
        u.catatan,
        u.respon,
        u.balasan
      ),
      tanggapan_oleh: pickCell(
        u.tanggapan_oleh,
        u.ditanggapi_oleh,
        u.penanggap,
        u.oleh,
        u.reviewer,
        u.reviewed_by
      ),
      tanggapan_tanggal: pickCell(
        u.tanggapan_tanggal,
        u.tanggal_tanggapan,
        u.waktu_tanggapan,
        u.tgl_tanggapan,
        u.reviewed_at
      ),
    }));
  }

  // 2. Fetch Usulan from Sheet "usulan_guru"
  public async fetchUsulan(options?: FetchOptions): Promise<{
    success: boolean;
    data?: UsulanItem[];
    message?: string;
  }> {
    return this.cachedGetAction('getUsulan', options);
  }

  public async syncUsulan(options?: FetchOptions): Promise<{
    success: boolean;
    data?: UsulanItem[];
    message?: string;
  }> {
    const res = await this.fetchUsulan(options);
    if (res.success && Array.isArray(res.data)) {
      const mapped = this.mapUsulanRows(res.data);
      dbService.replaceUsulan(mapped);
      return { success: true, data: mapped };
    }
    return { success: false, message: res.message };
  }

  // 3. Fetch Users from Sheet "user"
  public async fetchUsers(options?: FetchOptions): Promise<{
    success: boolean;
    data?: User[];
    message?: string;
  }> {
    return this.cachedGetAction('getUsers', options);
  }

  // 4. Fetch Perangkat Pembelajaran from Sheet "PerangkatPembelajaran"
  public async fetchPerangkat(options?: FetchOptions): Promise<{
    success: boolean;
    data?: any[];
    message?: string;
  }> {
    return this.cachedGetAction('getPerangkat', options);
  }

  // 5. Fetch Settings (Pimpinan, Logo, Instansi) from Sheet "settings"
  public async fetchSettings(options?: FetchOptions): Promise<{
    success: boolean;
    data?: Record<string, any>;
    message?: string;
  }> {
    return this.cachedGetAction('getSettings', options);
  }

  // 6. Complete Sync: Attempts unified action=getAll (1 request), falling back cleanly to 5 parallel calls for legacy GAS
  public async syncAll(options?: FetchOptions): Promise<{ success: boolean; message: string }> {
    if (!options?.force && this.syncedAllThisSession) {
      return { success: true, message: 'Data sudah disinkronisasi pada sesi ini.' };
    }
    if (!options?.force && this.inFlightSyncAll) {
      return this.inFlightSyncAll;
    }

    let syncTask: Promise<{ success: boolean; message: string }> | null = null;
    syncTask = (async (): Promise<{ success: boolean; message: string }> => {
      try {
        dbService.updateSyncStatus('syncing');
        const apiUrl = this.getApiUrl();

        let eventsRes: any = null;
        let usulanRes: any = null;
        let usersRes: any = null;
        let perangkatRes: any = null;
        let settingsRes: any = null;

        // Try single-trip action=getAll first
        try {
          const allRes = await cachedGasGet(`${apiUrl}?action=getAll&_t=${Date.now()}`, { force: options?.force });
          const allJson = await allRes.json();
          if (allJson && allJson.success && Array.isArray(allJson.users)) {
            eventsRes = {
              success: true,
              data: Array.isArray(allJson.events) ? allJson.events : [],
              academicFolder: allJson.academicFolder,
              settings: allJson.settings,
            };
            usulanRes = { success: true, data: Array.isArray(allJson.usulan) ? allJson.usulan : [] };
            usersRes = { success: true, data: allJson.users };
            perangkatRes = { success: true, data: Array.isArray(allJson.perangkat) ? allJson.perangkat : [] };
            settingsRes = { success: true, data: allJson.settings || {} };
            if (Array.isArray(allJson.piket)) {
              const piketRes = { success: true, data: allJson.piket };
              this.setReadCache(apiUrl, 'getPiket', piketRes);
              dbService.replacePiket(this.mapPiketRows(allJson.piket));
            }

            this.setReadCache(apiUrl, 'getEvents', eventsRes);
            this.setReadCache(apiUrl, 'getUsulan', usulanRes);
            this.setReadCache(apiUrl, 'getUsers', usersRes);
            this.setReadCache(apiUrl, 'getPerangkat', perangkatRes);
            this.setReadCache(apiUrl, 'getSettings', settingsRes);
          }
        } catch {
          // Fall back to 5 parallel endpoint calls if legacy GAS or JSON parse fails
        }

        if (!eventsRes || !usulanRes || !usersRes || !perangkatRes || !settingsRes) {
          [eventsRes, usulanRes, usersRes, perangkatRes, settingsRes] = await Promise.all([
            this.fetchEvents(options),
            this.fetchUsulan(options),
            this.fetchUsers(options),
            this.fetchPerangkat(options),
            this.fetchSettings(options),
          ]);
        }

        let hasSuccess = false;

      // Sync Settings from Sheet "settings" (or attached inside eventsRes)
      const settingsObj =
        settingsRes.success && settingsRes.data && typeof settingsRes.data === 'object'
          ? settingsRes.data
          : (eventsRes as any)?.settings && typeof (eventsRes as any).settings === 'object'
          ? (eventsRes as any).settings
          : null;

      if (settingsObj) {
        const s = settingsObj;
        const configUpdates: any = {};
        if (s.school_name) configUpdates.school_name = String(s.school_name).trim();
        if (s.foundation_name) configUpdates.foundation_name = String(s.foundation_name).trim();
        if (s.npsn) configUpdates.npsn = String(s.npsn).trim();
        if (s.school_address) configUpdates.school_address = String(s.school_address).trim();
        if (s.academic_year) configUpdates.academic_year = String(s.academic_year).trim();
        
        // Headmaster Name & NIK/NIP
        if (s.headmaster && s.headmaster !== 'H. Sudirman, M.Pd.I') {
          configUpdates.headmaster = String(s.headmaster).trim();
        }
        const hNip = s.headmaster_nip ?? s.headmaster_nik ?? s.nik_kepala ?? s.nip_kepala ?? s.nik_kepsek ?? s.nip_kepsek;
        if (hNip !== undefined && hNip !== null && String(hNip).trim() !== '' && String(hNip).trim() !== '197508152002121003') {
          const strNip = String(hNip).trim();
          // Nilam Cahya's NIP (03.18.10.49) must not be set as headmaster_nip
          if (strNip === '03.18.10.49' || strNip === '02.20.09.112') {
            configUpdates.headmaster_nip = '03.13.01.13';
            configUpdates.headmaster_nik = '03.13.01.13';
          } else {
            configUpdates.headmaster_nip = strNip;
            configUpdates.headmaster_nik = strNip;
          }
        } else {
          configUpdates.headmaster_nip = '03.13.01.13';
          configUpdates.headmaster_nik = '03.13.01.13';
        }

        // Vice Headmaster Name & NIK/NIP (Nilam Cahya, S.Pd)
        if (s.vice_headmaster && s.vice_headmaster !== 'Drs. H. Ahmad Fauzi, M.Pd') {
          configUpdates.vice_headmaster = String(s.vice_headmaster).trim();
        }
        const vNip = s.vice_headmaster_nip ?? s.vice_headmaster_nik ?? s.nik_wakil ?? s.nip_wakil ?? s.nik_wakasek ?? s.nip_wakasek ?? s.nik_kurikulum;
        if (vNip !== undefined && vNip !== null && String(vNip).trim() !== '' && String(vNip).trim() !== '197805122005011002') {
          configUpdates.vice_headmaster_nip = String(vNip).trim();
          configUpdates.vice_headmaster_nik = String(vNip).trim();
        } else {
          configUpdates.vice_headmaster_nip = '03.18.10.49';
          configUpdates.vice_headmaster_nik = '03.18.10.49';
        }

        if (s.vice_headmaster_title) configUpdates.vice_headmaster_title = String(s.vice_headmaster_title).trim();
        if (s.school_logo_url !== undefined && s.school_logo_url !== null) {
          configUpdates.school_logo_url = String(s.school_logo_url).trim();
        }
        if (s.logo_folder_id) configUpdates.logo_folder_id = String(s.logo_folder_id).trim();
        if (s.penilaian_spreadsheet_id && String(s.penilaian_spreadsheet_id).trim().length > 10) {
          configUpdates.penilaian_spreadsheet_id = String(s.penilaian_spreadsheet_id).trim();
        }
        if (s.penilaian_apps_script_url && String(s.penilaian_apps_script_url).trim().startsWith('https://')) {
          configUpdates.penilaian_apps_script_url = String(s.penilaian_apps_script_url).trim();
        }
        if (s.eflayer_spreadsheet_id && String(s.eflayer_spreadsheet_id).trim().length > 10) {
          configUpdates.eflayer_spreadsheet_id = String(s.eflayer_spreadsheet_id).trim();
        }
        if (s.eflayer_apps_script_url && String(s.eflayer_apps_script_url).trim().startsWith('https://')) {
          configUpdates.eflayer_apps_script_url = String(s.eflayer_apps_script_url).trim();
        }
        if (s.eflayer_exemptions_json !== undefined && s.eflayer_exemptions_json !== null && String(s.eflayer_exemptions_json).trim() !== '') {
          configUpdates.eflayer_exemptions_json = String(s.eflayer_exemptions_json).trim();
        }
        const normLat = normalizeCoordinateString(s.piket_latitude, 'lat');
        if (normLat) {
          configUpdates.piket_latitude = normLat;
        }
        const normLng = normalizeCoordinateString(s.piket_longitude, 'lng');
        if (normLng) {
          configUpdates.piket_longitude = normLng;
        }
        const normRadius = normalizeRadiusMeter(s.piket_radius_meter);
        if (normRadius !== null) {
          configUpdates.piket_radius_meter = normRadius;
        }
        if (s.piket_location_name !== undefined && s.piket_location_name !== null && String(s.piket_location_name).trim() !== '') {
          configUpdates.piket_location_name = String(s.piket_location_name).trim();
        }

        if (Object.keys(configUpdates).length > 0) {
          dbService.updateConfig(configUpdates);
          hasSuccess = true;
        }
      }

      // Sync Users from Sheet "user" ONLY IF valid rows exist (never wipe with empty or corrupt rows)
      if (usersRes.success && Array.isArray(usersRes.data) && usersRes.data.length > 0) {
        const validRows = usersRes.data.filter(
          (u: any) =>
            u &&
            typeof u.nama === 'string' &&
            u.nama.trim().length > 2 &&
            u.nama.trim().toLowerCase() !== 'guru' &&
            typeof u.nip === 'string' &&
            u.nip.trim() !== '' &&
            !('nama_kegiatan' in u)
        );
        if (validRows.length >= 2) {
          hasSuccess = true;
          const mappedUsers: User[] = validRows.map((u: any, i: number) => {
            const cleanNip = String(u.nip || '').replace(/^T-|^USR-/, '').trim();
            const fullName = u.nama || u.name;
            return {
              id: cleanNip ? `USR-${cleanNip}` : `USR-${i + 1}`,
              nip: cleanNip,
              nama: fullName,
              mapel: u.mapel || u.subject || 'Guru Mapel',
              role: u.role || 'Guru',
              password: u.password !== undefined && u.password !== null ? String(u.password).trim() : '',
              avatar: fullName ? fullName.charAt(0).toUpperCase() : 'G',
              nip_aliases: [cleanNip, `T-${cleanNip}`, fullName]
            };
          });
          dbService.replaceUsers(mappedUsers);
        }
      }

      // Sync Perangkat from Sheet "PerangkatPembelajaran" ONLY IF valid rows exist
      if (perangkatRes.success && Array.isArray(perangkatRes.data) && perangkatRes.data.length > 0) {
        const validRecords = perangkatRes.data.filter(
          (r: any) =>
            r &&
            typeof r.teacher_id === 'string' &&
            r.teacher_id.trim() !== '' &&
            typeof r.doc_type === 'string' &&
            ['MODUL', 'CP', 'ATP', 'KKTP', 'PROTA', 'PROSEM'].includes(r.doc_type.trim().toUpperCase()) &&
            !('nama_kegiatan' in r)
        );
        if (validRecords.length >= 1) {
          hasSuccess = true;
          const mappedRecords: UploadRecord[] = validRecords.map((r: any, i: number) => ({
            id: r.id || `REC-SS-${i + 1}`,
            teacher_id: String(r.teacher_id || '').trim(),
            teacher_name: r.teacher_name || '',
            doc_type: (r.doc_type || 'MODUL') as any,
            semester: (r.semester || 'Semester 1') as any,
            kelas: (r.kelas || 'Kelas 7') as any,
            status: r.status || 'uploaded',
            file_name: r.file_name || 'Berkas.pdf',
            uploaded_at: r.upload_date || new Date().toISOString(),
            academic_year: r.academic_year || dbService.getConfig().academic_year,
            file_url: r.file_url || ''
          }));
          dbService.replaceUploadRecords(mappedRecords);
        }
      }

      if (eventsRes.success && Array.isArray(eventsRes.data)) {
        hasSuccess = true;
        const mappedEvents: AcademicEvent[] = eventsRes.data.map((evt: any, i: number) => ({
          id: `EVT-SS-${evt.rowIndex || i + 2}`,
          rowIndex: evt.rowIndex || i + 2,
          tanggal_awal_kegiatan: evt.tanggal_awal_kegiatan ? String(evt.tanggal_awal_kegiatan).split('T')[0] : '',
          tanggal_akhir_kegiatan: evt.tanggal_akhir_kegiatan ? String(evt.tanggal_akhir_kegiatan).split('T')[0] : '',
          nama_kegiatan: evt.nama_kegiatan || 'Kegiatan',
          penanggung_jawab: evt.penanggung_jawab || '-',
          proposal: evt.proposal || '',
          file_id: evt.file_id || '',
          proposal_name: evt.proposal_name || '',
          deskripsi: evt.deskripsi || '',
          lokasi: evt.lokasi || '',
        }));

        dbService.replaceEvents(mappedEvents);

        if (eventsRes.academicFolder && eventsRes.academicFolder.success) {
          dbService.updateConfig({
            academic_year: eventsRes.academicFolder.academicYear || dbService.getConfig().academic_year,
            drive_folder_id: eventsRes.academicFolder.folderId || dbService.getConfig().drive_folder_id,
            drive_folder_name: eventsRes.academicFolder.folderName || dbService.getConfig().drive_folder_name,
            drive_folder_perangkat_id: eventsRes.academicFolder.folderPerangkatId || dbService.getConfig().drive_folder_perangkat_id,
            drive_folder_perangkat_name: eventsRes.academicFolder.folderPerangkatName || dbService.getConfig().drive_folder_perangkat_name
          });
        }
      }

      if (usulanRes.success && Array.isArray(usulanRes.data)) {
        hasSuccess = true;
        dbService.replaceUsulan(this.mapUsulanRows(usulanRes.data));
      }

      if (hasSuccess) {
        this.syncedAllThisSession = true;
        dbService.updateSyncStatus('connected', 'Tersinkronisasi dengan Google Spreadsheet');
        return {
          success: true,
          message: 'Data berhasil disinkronisasi langsung dari Google Spreadsheet!',
        };
      } else {
        const errorMsg = eventsRes.message || usulanRes.message || 'Gagal menyinkronkan data.';
        dbService.updateSyncStatus('error', errorMsg);
        return {
          success: false,
          message: errorMsg,
        };
      }
      } catch (err: any) {
        const errTxt = err.message || String(err);
        dbService.updateSyncStatus('error', errTxt);
        return { success: false, message: 'Gagal terhubung: ' + errTxt };
      } finally {
        if (this.inFlightSyncAll === syncTask) {
          this.inFlightSyncAll = null;
        }
      }
    })();

    this.inFlightSyncAll = syncTask;
    return syncTask;
  }

  // 4. Login via Google Spreadsheet (Sheet "user" — uses shared cache first, retries once with force refresh on miss/mismatch)
  public async loginViaSpreadsheet(nip: string, password: string): Promise<{
    success: boolean;
    user?: User;
    message: string;
  }> {
    const cleanNip = String(nip || '').trim();
    const cleanPass = String(password || '').trim();

    if (!cleanNip || !cleanPass) {
      return { success: false, message: 'NIK / NIP dan Password wajib diisi!' };
    }

    const mapUsersFromRes = (rawList: any[]): User[] =>
      rawList
        .filter((u: any) => u && (u.nama || u.name) && u.nip)
        .map((u: any, i: number) => {
          const rawNip = String(u.nip || '').trim();
          const cleanUserNip = rawNip.replace(/^T-|^USR-/, '').trim();
          const fullName = u.nama || u.name;
          return {
            id: cleanUserNip ? `USR-${cleanUserNip}` : `USR-${i + 1}`,
            nip: cleanUserNip,
            nama: fullName,
            mapel: u.mapel || u.subject || 'Guru Mapel',
            role: u.role || 'Guru',
            password: u.password !== undefined && u.password !== null ? String(u.password).trim() : '',
            avatar: fullName ? fullName.charAt(0).toUpperCase() : 'G',
            nip_aliases: [cleanUserNip, rawNip, `T-${cleanUserNip}`, fullName]
          };
        });

    const findMatchingUser = (usersList: User[]): User | undefined => {
      const target = cleanNip.toLowerCase();
      return usersList.find((u) => {
        const uNip = u.nip.toLowerCase().trim();
        return (
          uNip === target ||
          (u.nip_aliases && u.nip_aliases.some((a) => a.toLowerCase().trim() === target))
        );
      });
    };

    try {
      let usersRes = await this.fetchUsers();
      let mappedUsers: User[] =
        usersRes.success && Array.isArray(usersRes.data) && usersRes.data.length > 0
          ? mapUsersFromRes(usersRes.data)
          : [];
      let matched = mappedUsers.length > 0 ? findMatchingUser(mappedUsers) : undefined;

      // Retry once live (bypassing cache) if user isn't found yet or password was just changed
      if (!usersRes.success || !matched || String(matched.password || '').trim() !== cleanPass) {
        const freshRes = await this.fetchUsers({ force: true });
        if (freshRes.success && Array.isArray(freshRes.data) && freshRes.data.length > 0) {
          usersRes = freshRes;
          mappedUsers = mapUsersFromRes(freshRes.data);
          matched = findMatchingUser(mappedUsers);
        }
      }

      if (mappedUsers.length > 0) {
        dbService.replaceUsers(mappedUsers);

        if (!matched) {
          return { success: false, message: 'NIK / NIP tidak terdaftar di database spreadsheet!' };
        }

        if (String(matched.password || '').trim() !== cleanPass) {
          return {
            success: false,
            message: 'Password salah! Pastikan password sesuai dengan yang tersimpan di database spreadsheet.'
          };
        }

        return {
          success: true,
          user: matched,
          message: `Selamat datang, ${matched.nama}`
        };
      }
    } catch (err: any) {
      console.warn('Real-time spreadsheet fetch failed during login, checking local storage:', err);
    }

    // Fallback jika koneksi internet terputus (offline)
    return dbService.authenticate(cleanNip, cleanPass);
  }

  // 5. Add Usulan to Sheet "Usulan_Guru" (hanya kolom A-E; kolom F/Status otomatis dari SIPOSE)
  public async addUsulanToSpreadsheet(userNip: string, isiUsulan: string): Promise<{
    success: boolean;
    message: string;
    rowIndex?: number;
    tanggal?: string;
    status?: string;
  }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'addUsulan',
          userNip,
          isiUsulan,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getUsulan');
      return data;
    } catch (err: any) {
      console.warn('Apps script addUsulan failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 6. Delete Usulan from Sheet "Usulan_Guru"
  public async deleteUsulanFromSpreadsheet(rowIndex: number, userNip: string): Promise<{
    success: boolean;
    message: string;
    locked?: boolean;
    status?: string;
  }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteUsulan',
          rowIndex,
          userNip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getUsulan');
      return data;
    } catch (err: any) {
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // ===== PIKET PENYAMBUTAN (SHEET "Piket") =====
  private mapPiketRows(rows: any[]): PiketItem[] {
    return rows
      .filter((r: any) => r && (r.nama || r.nip || r.tanggal))
      .map((r: any, i: number) => ({
        id: String(r.id || `PKT-SS-${r.rowIndex || i + 2}`),
        rowIndex: r.rowIndex || i + 2,
        nip: String(r.nip || '').trim(),
        nama: String(r.nama || 'Guru').trim(),
        mapel: String(r.mapel || '').trim(),
        hari: String(r.hari || '').trim(),
        tanggal: String(r.tanggal || '').trim(),
        jam_kehadiran: String(r.jam_kehadiran || r.jam || '').trim(),
        latitude: (() => {
          const n = normalizeCoordinateString(r.latitude, 'lat');
          return n ? Number(n) : undefined;
        })(),
        longitude: (() => {
          const n = normalizeCoordinateString(r.longitude, 'lng');
          return n ? Number(n) : undefined;
        })(),
        jarak_meter: r.jarak_meter !== undefined && r.jarak_meter !== '' ? Number(r.jarak_meter) : undefined,
        akurasi_gps: r.akurasi_gps !== undefined && r.akurasi_gps !== '' ? Number(r.akurasi_gps) : undefined,
        sumber_waktu: String(r.sumber_waktu || '').trim(),
        created_at: String(r.created_at || '').trim(),
      }));
  }

  public async syncPiketSettings(options?: FetchOptions): Promise<{
    success: boolean;
    data?: {
      piket_latitude?: string;
      piket_longitude?: string;
      piket_radius_meter?: number;
      piket_location_name?: string;
    };
    message?: string;
  }> {
    try {
      const res = await this.fetchSettings(options);
      if (res && res.success && res.data && typeof res.data === 'object') {
        const s = res.data;
        const updates: {
          piket_latitude?: string;
          piket_longitude?: string;
          piket_radius_meter?: number;
          piket_location_name?: string;
        } = {};
        const normLat = normalizeCoordinateString(s.piket_latitude, 'lat');
        const normLng = normalizeCoordinateString(s.piket_longitude, 'lng');
        const normRadius = normalizeRadiusMeter(s.piket_radius_meter);
        if (normLat) updates.piket_latitude = normLat;
        if (normLng) updates.piket_longitude = normLng;
        if (normRadius !== null) updates.piket_radius_meter = normRadius;
        if (s.piket_location_name !== undefined && s.piket_location_name !== null && String(s.piket_location_name).trim() !== '') {
          updates.piket_location_name = String(s.piket_location_name).trim();
        }
        if (Object.keys(updates).length > 0) {
          dbService.updateConfig(updates);
        }
        return { success: true, data: updates };
      }
      return { success: false, message: res?.message || 'Gagal membaca titik koordinat dari sheet settings.' };
    } catch (err: any) {
      return { success: false, message: 'Koneksi error: ' + (err?.message || String(err)) };
    }
  }

  public async fetchPiket(options?: FetchOptions): Promise<{
    success: boolean;
    data?: PiketItem[];
    message?: string;
  }> {
    return this.cachedGetAction('getPiket', options);
  }

  public async syncPiket(options?: FetchOptions): Promise<{
    success: boolean;
    data?: PiketItem[];
    message?: string;
  }> {
    try {
      const res = await this.fetchPiket(options);
      if (res.success && Array.isArray(res.data)) {
        const mapped = this.mapPiketRows(res.data);
        dbService.replacePiket(mapped);
        return { success: true, data: mapped };
      }
      return {
        success: false,
        message: res.message || 'Gagal mengambil data dari sheet Piket. Pastikan Apps Script terbaru sudah di-deploy.',
      };
    } catch (err: any) {
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  public async fetchServerTimeFromGas(): Promise<{
    success: boolean;
    epochMs?: number;
    dateYmd?: string;
    timeHms?: string;
    dayName?: string;
    source?: string;
  }> {
    try {
      const res = await fetch(`${this.getApiUrl()}?action=getServerTime&_t=${Date.now()}`);
      const data = await res.json();
      if (data && data.success && data.epochMs) {
        return data;
      }
      return { success: false };
    } catch {
      return { success: false };
    }
  }

  public async recordPiketToSpreadsheet(payload: {
    userNip: string;
    userNama: string;
    userMapel?: string;
    latitude: number;
    longitude: number;
    akurasiGps?: number;
    jarakMeter?: number;
  }): Promise<{
    success: boolean;
    message: string;
    duplicate?: boolean;
    outsideRadius?: boolean;
    data?: PiketItem;
  }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'recordPiket',
          ...payload,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        this.invalidateCache('getPiket');
        this.invalidateCache('getAll');
      }
      return data;
    } catch (err: any) {
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  public async deletePiketFromSpreadsheet(
    id: string,
    rowIndex?: number
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deletePiket',
          id,
          rowIndex,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        this.invalidateCache('getPiket');
        this.invalidateCache('getAll');
      }
      return data;
    } catch (err: any) {
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 7. Upload Proposal to Google Drive (auto-folder & auto-filename by agenda) & update Sheet "event"
  public async uploadProposalToDrive(
    dataObj: {
      rowIndex?: number;
      nama_kegiatan: string;
      tanggal_awal_kegiatan?: string;
      tanggal_akhir_kegiatan?: string;
      penanggung_jawab?: string;
      deskripsi?: string;
      lokasi?: string;
      folder_id?: string;
      fileName: string;
      mimeType: string;
      base64: string;
    },
    userNip: string
  ): Promise<{
    success: boolean;
    message: string;
    fileUrl?: string;
    fileId?: string;
    fileName?: string;
    folderName?: string;
    folderId?: string;
    rowIndex?: number;
  }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'uploadProposal',
          dataObj,
          userNip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getEvents');
      return data;
    } catch (err: any) {
      return { success: false, message: 'Gagal mengunggah ke Drive: ' + (err.message || String(err)) };
    }
  }

  // 7b. Save / Update Agenda Event in Sheet "event"
  public async saveEventToSpreadsheet(
    eventData: {
      rowIndex?: number;
      nama_kegiatan: string;
      tanggal_awal_kegiatan: string;
      tanggal_akhir_kegiatan?: string;
      penanggung_jawab: string;
      proposal?: string;
      file_id?: string;
      deskripsi?: string;
      lokasi?: string;
    },
    userNip: string
  ): Promise<{ success: boolean; message: string; rowIndex?: number }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'saveEvent',
          eventData,
          userNip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getEvents');
      return data;
    } catch (err: any) {
      return { success: false, message: 'Gagal menyinkronkan agenda: ' + (err.message || String(err)) };
    }
  }

  // 7c. Delete Agenda Event from Sheet "event"
  public async deleteEventFromSpreadsheet(
    params: { rowIndex?: number; nama_kegiatan?: string; file_id?: string },
    userNip: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteEvent',
          ...params,
          userNip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getEvents');
      return data;
    } catch (err: any) {
      return { success: false, message: 'Gagal menghapus agenda dari spreadsheet: ' + (err.message || String(err)) };
    }
  }

  // 8. Delete Proposal from Google Drive & update Sheet "event"
  public async deleteProposalFromDrive(
    rowIndex: number,
    userNip: string,
    fileId?: string
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteProposal',
          rowIndex,
          fileId,
          userNip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getEvents');
      return data;
    } catch (err: any) {
      return { success: false, message: 'Gagal menghapus file: ' + (err.message || String(err)) };
    }
  }

  // 9. Add User to Sheet "user"
  public async addUserToSpreadsheet(user: {
    nama: string;
    nip: string;
    mapel: string;
    role: string;
    password?: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'addUser',
          userData: user,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getUsers');
      return data;
    } catch (err: any) {
      console.warn('addUserToSpreadsheet failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 10. Update User in Sheet "user"
  public async updateUserInSpreadsheet(user: {
    nama: string;
    nip: string;
    mapel: string;
    role: string;
    password?: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'updateUser',
          userData: user,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getUsers');
      return data;
    } catch (err: any) {
      console.warn('updateUserInSpreadsheet failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 11. Delete User from Sheet "user"
  public async deleteUserFromSpreadsheet(nip: string): Promise<{ success: boolean; message: string }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deleteUser',
          nip,
        }),
      });
      const data = await res.json();
      if (data?.success) this.invalidateCache('getUsers');
      return data;
    } catch (err: any) {
      console.warn('deleteUserFromSpreadsheet failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 12. Upload Perangkat Pembelajaran to Google Drive & Sheet "PerangkatPembelajaran"
  public async uploadPerangkat(
    fileData: { name: string; data: string },
    metaData: {
      teacher_id: string;
      teacher_name: string;
      doc_type: string;
      semester: string;
      kelas: string;
      academic_year: string;
      target_file_name?: string;
      folder_id?: string;
    }
  ): Promise<{ isOk: boolean; success?: boolean; msg: string; fileUrl?: string; fileName?: string; id?: string }> {
    try {
      const config = dbService.getConfig();
      const targetFolderId = metaData.folder_id || config.drive_folder_perangkat_id || config.drive_folder_id || '';
      const payloadMetaData = {
        ...metaData,
        folder_id: targetFolderId,
      };
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'processTeacherUpload',
          fileData,
          metaData: payloadMetaData,
        }),
      });
      const data = await res.json();
      this.invalidateCache('getPerangkat');
      return data;
    } catch (err: any) {
      console.warn('uploadPerangkat failed:', err);
      return { isOk: false, success: false, msg: 'Gagal mengunggah berkas: ' + (err.message || String(err)) };
    }
  }

  // 13. Delete Perangkat Pembelajaran from Google Drive & Sheet "PerangkatPembelajaran"
  public async deletePerangkatFromSpreadsheet(
    recordId: string,
    teacherId: string,
    fileName?: string,
    fileUrl?: string
  ): Promise<{ success: boolean; message: string; deletedCount?: number; driveTrashedCount?: number }> {
    try {
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'deletePerangkat',
          recordId,
          teacherId,
          fileName: fileName || '',
          fileUrl: fileUrl || ''
        }),
      });
      const data = await res.json();
      this.invalidateCache('getPerangkat');
      return data;
    } catch (err: any) {
      console.warn('deletePerangkat failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 14. Save Settings to Sheet "settings"
  public async saveSettings(settingsData: Record<string, any>): Promise<{
    success: boolean;
    data?: Record<string, any>;
    message: string;
  }> {
    try {
      const sanitizedSettings = { ...settingsData };
      if (sanitizedSettings.piket_latitude !== undefined) {
        const normLat = normalizeCoordinateString(sanitizedSettings.piket_latitude, 'lat');
        if (normLat) sanitizedSettings.piket_latitude = normLat;
      }
      if (sanitizedSettings.piket_longitude !== undefined) {
        const normLng = normalizeCoordinateString(sanitizedSettings.piket_longitude, 'lng');
        if (normLng) sanitizedSettings.piket_longitude = normLng;
      }
      if (sanitizedSettings.piket_radius_meter !== undefined) {
        const normRadius = normalizeRadiusMeter(sanitizedSettings.piket_radius_meter);
        if (normRadius !== null) sanitizedSettings.piket_radius_meter = String(normRadius);
      }

      // Immediately reflect updates in local database state
      dbService.updateConfig(sanitizedSettings);

      // Ensure both NIP and NIK aliases are sent so any column name in sheet settings matches
      const payloadSettings = {
        ...sanitizedSettings,
        headmaster_nik: sanitizedSettings.headmaster_nip || sanitizedSettings.headmaster_nik || '',
        vice_headmaster_nik: sanitizedSettings.vice_headmaster_nip || sanitizedSettings.vice_headmaster_nik || '',
        nik_wakil: sanitizedSettings.vice_headmaster_nip || sanitizedSettings.vice_headmaster_nik || '',
        nik_kepala: sanitizedSettings.headmaster_nip || sanitizedSettings.headmaster_nik || '',
      };

      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'saveSettings',
          settingsData: payloadSettings,
        }),
      });
      const data = await res.json();
      if (data && data.success) {
        this.invalidateCache('getSettings');
        this.invalidateCache('getAll');
        const responseData = data.data && typeof data.data === 'object' ? { ...data.data } : { ...sanitizedSettings };
        if (responseData.piket_latitude !== undefined) {
          const rLat = normalizeCoordinateString(responseData.piket_latitude, 'lat');
          if (rLat) responseData.piket_latitude = rLat;
        }
        if (responseData.piket_longitude !== undefined) {
          const rLng = normalizeCoordinateString(responseData.piket_longitude, 'lng');
          if (rLng) responseData.piket_longitude = rLng;
        }
        if (responseData.piket_radius_meter !== undefined) {
          const rRad = normalizeRadiusMeter(responseData.piket_radius_meter);
          if (rRad !== null) responseData.piket_radius_meter = rRad;
        }
        dbService.updateConfig(responseData);
        return {
          success: true,
          data: responseData,
          message: data.message || 'Pengaturan pimpinan & logo berhasil disimpan ke sheet "settings"!',
        };
      }
      return {
        success: false,
        message: data?.message || 'Gagal menyimpan pengaturan ke database spreadsheet.',
      };
    } catch (err: any) {
      console.warn('saveSettings failed:', err);
      return { success: false, message: 'Koneksi error: ' + (err.message || String(err)) };
    }
  }

  // 15. Upload Logo to Google Drive Folder (1tFn4GYU5d231gJgqXSphAAGlyueOkljJ) & save to Sheet "settings"
  public async uploadLogo(
    fileData: { name: string; data: string },
    customFolderId?: string
  ): Promise<{
    success: boolean;
    fileUrl?: string;
    fileId?: string;
    driveUrl?: string;
    fileName?: string;
    message: string;
  }> {
    try {
      const folder_id = customFolderId?.trim() || dbService.getConfig().logo_folder_id || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ';
      const res = await fetch(this.getApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'uploadLogo',
          fileData,
          folder_id,
        }),
      });
      const data = await res.json();
      if (data && data.success && data.fileUrl) {
        this.invalidateCache('getSettings');
        dbService.updateConfig({
          school_logo_url: data.fileUrl,
          logo_folder_id: folder_id
        });
        return {
          success: true,
          fileUrl: data.fileUrl,
          fileId: data.fileId,
          driveUrl: data.driveUrl,
          fileName: data.fileName,
          message: data.message || 'Logo berhasil disimpan ke Google Drive (Folder: ' + folder_id + ') & sheet "settings"!'
        };
      }
      return {
        success: false,
        message: data?.message || 'Gagal mengunggah logo ke Google Drive.'
      };
    } catch (err: any) {
      console.warn('uploadLogo failed:', err);
      return { success: false, message: 'Gagal mengunggah logo ke Google Drive: ' + (err.message || String(err)) };
    }
  }
}

export const spreadsheetService = new GoogleSpreadsheetService();
