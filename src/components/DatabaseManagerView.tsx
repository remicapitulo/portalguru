import React, { useState, useRef, useEffect } from 'react';
import {
  FileSpreadsheet,
  RefreshCw,
  GitBranch,
  CheckCircle,
  Sliders,
  Save,
  Zap,
  ExternalLink,
  Copy,
  Check,
  Table,
  Link,
  Code2,
  FolderOpen,
  Upload,
  Trash2,
  Building,
  UserCheck,
  GraduationCap,
  Image as ImageIcon,
  ArrowRight,
  AlertTriangle,
  FileText,
  Loader2,
  Download,
  Smartphone,
  Laptop,
  Monitor,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  QrCode,
  Share2,
  Globe,
  Settings,
  Award,
  AlertCircle
} from 'lucide-react';
import { AppDatabase, SchoolConfig } from '../types';
import { dbService } from '../db/storage';
import { spreadsheetService } from '../db/spreadsheetService';
import {
  penilaianService,
  PENILAIAN_SPREADSHEET_ID,
  DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
  GAS_SCRIPT_CODE
} from '../db/penilaianService';
import {
  eflyerService,
  EFLAYER_SPREADSHEET_ID,
  DEFAULT_EFLAYER_APPS_SCRIPT_URL,
  EFLAYER_DRIVE_PARENT_FOLDER_ID,
  RECOMMENDED_APPS_SCRIPT_CODE
} from '../db/eflayerService';
import { usePWAInstall } from '../hooks/usePWAInstall';

export type SettingsSectionType = 'pimpinan' | 'spreadsheet' | 'code' | 'install' | 'penilaian' | 'eflayer';

interface DatabaseManagerViewProps {
  db: AppDatabase;
  config: SchoolConfig;
  onOpenReportPrint?: () => void;
  initialSection?: SettingsSectionType;
  onSectionChange?: (section: SettingsSectionType) => void;
}

export const DatabaseManagerView: React.FC<DatabaseManagerViewProps> = ({
  db,
  config,
  onOpenReportPrint,
  initialSection,
  onSectionChange,
}) => {
  // Navigation tab state inside Pengaturan (2 kelompok terpisah: Portal Guru & Penilaian Kinerja)
  const [activeSection, setActiveSection] = useState<SettingsSectionType>(initialSection || 'pimpinan');

  useEffect(() => {
    if (initialSection) {
      setActiveSection(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    onSectionChange?.(activeSection);
  }, [activeSection, onSectionChange]);

  // PWA Install hook for interactive installation inside Database Manager
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [pwaInstallSuccess, setPwaInstallSuccess] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'android' | 'desktop'>('android');
  const [copiedLink, setCopiedLink] = useState(false);

  // Config form state
  const [spreadsheetId, setSpreadsheetId] = useState(config.spreadsheet_id || '1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc');
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.apps_script_url || 'https://script.google.com/macros/s/AKfycby599LImP-J6RkN-zYc77G1MhqYFtCz8-GfzT_8zi8vUVXIkSFs2A6KhI5B7obT9Ft2/exec');
  const [schoolName, setSchoolName] = useState(config.school_name || 'SMPIT Pondok Duta');
  const [foundationName, setFoundationName] = useState(
    !config.foundation_name || config.foundation_name === 'Yayasan Pondok Duta'
      ? 'Yayasan Perguruan Islam Pondok Duta'
      : config.foundation_name
  );
  const [academicYear, setAcademicYear] = useState(config.academic_year || '2026/2027');
  const [npsn, setNpsn] = useState(config.npsn || '20276180');
  const [schoolAddress, setSchoolAddress] = useState(config.school_address || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat');
  const [headmaster, setHeadmaster] = useState(config.headmaster || 'Abu Haripin, M.Pd');
  const [headmasterNip, setHeadmasterNip] = useState(config.headmaster_nip || '03.13.01.13');
  const [viceHeadmaster, setViceHeadmaster] = useState(config.vice_headmaster || 'Nilam Cahya, S.Pd');
  const [viceHeadmasterNip, setViceHeadmasterNip] = useState(
    config.vice_headmaster_nip || config.vice_headmaster_nik || '03.18.10.49'
  );
  const [viceHeadmasterTitle, setViceHeadmasterTitle] = useState(
    !config.vice_headmaster_title || config.vice_headmaster_title.includes('Administrasi')
      ? 'Tim Kurikulum'
      : config.vice_headmaster_title
  );
  const [schoolLogoUrl, setSchoolLogoUrl] = useState(config.school_logo_url || '');
  const [logoFolderId, setLogoFolderId] = useState(config.logo_folder_id || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ');
  const [logoUrlInput, setLogoUrlInput] = useState('');
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  const [driveFolderId, setDriveFolderId] = useState(config.drive_folder_id || '1iW9MXmYQDE7hGZOM8z0JJpQ_QQGcenwS');
  const [driveFolderPerangkatId, setDriveFolderPerangkatId] = useState(
    config.drive_folder_perangkat_id || '1sgMfoLIvjrjRbBO6__inK2ZQ4d7XrJcp'
  );
  const [penilaianSpreadsheetId, setPenilaianSpreadsheetId] = useState(
    config.penilaian_spreadsheet_id || PENILAIAN_SPREADSHEET_ID
  );
  const [penilaianAppsScriptUrl, setPenilaianAppsScriptUrl] = useState(
    config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL
  );
  const [eflayerSpreadsheetId, setEflayerSpreadsheetId] = useState(
    config.eflayer_spreadsheet_id || EFLAYER_SPREADSHEET_ID
  );
  const [eflayerAppsScriptUrl, setEflayerAppsScriptUrl] = useState(
    config.eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL
  );

  // Penilaian Kinerja GAS & Spreadsheet dedicated state
  const [savingPenilaian, setSavingPenilaian] = useState(false);
  const [penilaianSavedMsg, setPenilaianSavedMsg] = useState<string | null>(null);
  const [testingPenilaianApi, setTestingPenilaianApi] = useState(false);
  const [penilaianTestResult, setPenilaianTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [initializingPenilaianSheets, setInitializingPenilaianSheets] = useState(false);
  const [initPenilaianSheetsResult, setInitPenilaianSheetsResult] = useState<{ success: boolean; message: string } | null>(null);
  const [syncingPenilaian, setSyncingPenilaian] = useState(false);
  const [copiedPenilaianScript, setCopiedPenilaianScript] = useState(false);

  // Update Eflayer GAS & Spreadsheet dedicated state
  const [savingEflayer, setSavingEflayer] = useState(false);
  const [eflayerSavedMsg, setEflayerSavedMsg] = useState<string | null>(null);
  const [testingEflayerApi, setTestingEflayerApi] = useState(false);
  const [eflayerTestResult, setEflayerTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [syncingEflayer, setSyncingEflayer] = useState(false);
  const [copiedEflayerScript, setCopiedEflayerScript] = useState(false);
  
  const [configSaved, setConfigSaved] = useState(false);
  const [identitySaved, setIdentitySaved] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ success: boolean; msg: string } | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Synchronize internal state reactively whenever database config updates
  useEffect(() => {
    setSpreadsheetId(config.spreadsheet_id || '1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc');
    setAppsScriptUrl(config.apps_script_url || 'https://script.google.com/macros/s/AKfycby599LImP-J6RkN-zYc77G1MhqYFtCz8-GfzT_8zi8vUVXIkSFs2A6KhI5B7obT9Ft2/exec');
    setSchoolName(config.school_name || 'SMPIT Pondok Duta');
    setFoundationName(
      !config.foundation_name || config.foundation_name === 'Yayasan Pondok Duta'
        ? 'Yayasan Perguruan Islam Pondok Duta'
        : config.foundation_name
    );
    setAcademicYear(config.academic_year || '2026/2027');
    setNpsn(config.npsn || '20276180');
    setSchoolAddress(config.school_address || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat');
    setHeadmaster(config.headmaster || 'Abu Haripin, M.Pd');
    setHeadmasterNip(config.headmaster_nip || '03.13.01.13');
    setViceHeadmaster(config.vice_headmaster || 'Nilam Cahya, S.Pd');
    setViceHeadmasterNip(
      config.vice_headmaster_nip || config.vice_headmaster_nik || '03.18.10.49'
    );
    setViceHeadmasterTitle(
      !config.vice_headmaster_title || config.vice_headmaster_title.includes('Administrasi')
        ? 'Tim Kurikulum'
        : config.vice_headmaster_title
    );
    setSchoolLogoUrl(config.school_logo_url || '');
    setLogoFolderId(config.logo_folder_id || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ');
    setDriveFolderId(config.drive_folder_id || '1iW9MXmYQDE7hGZOM8z0JJpQ_QQGcenwS');
    setDriveFolderPerangkatId(config.drive_folder_perangkat_id || '1sgMfoLIvjrjRbBO6__inK2ZQ4d7XrJcp');
    setPenilaianSpreadsheetId(config.penilaian_spreadsheet_id || PENILAIAN_SPREADSHEET_ID);
    setPenilaianAppsScriptUrl(config.penilaian_apps_script_url || DEFAULT_PENILAIAN_APPS_SCRIPT_URL);
    setEflayerSpreadsheetId(config.eflayer_spreadsheet_id || EFLAYER_SPREADSHEET_ID);
    setEflayerAppsScriptUrl(config.eflayer_apps_script_url || DEFAULT_EFLAYER_APPS_SCRIPT_URL);
  }, [config]);

  // Helper to normalize Google Drive image links so they work universally in <img> and PDF
  const normalizeLogoUrl = (rawUrl: string): string => {
    if (!rawUrl) return '';
    const trimmed = rawUrl.trim();
    const matchFile = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (matchFile && matchFile[1]) {
      return `https://lh3.googleusercontent.com/d/${matchFile[1]}`;
    }
    const matchId = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (matchId && matchId[1]) {
      return `https://lh3.googleusercontent.com/d/${matchId[1]}`;
    }
    return trimmed;
  };

  // Upload logo directly to Google Drive Folder: 1tFn4GYU5d231gJgqXSphAAGlyueOkljJ and sheet "settings"
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setLogoError('Ukuran file logo maksimal 5 MB.');
      setTimeout(() => setLogoError(null), 4000);
      return;
    }

    setLogoError(null);
    setIsUploadingLogo(true);

    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target?.result as string;
      // Optimistic preview in UI
      setSchoolLogoUrl(base64);

      try {
        const uploadRes = await spreadsheetService.uploadLogo(
          { name: file.name, data: base64 },
          logoFolderId.trim() || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'
        );

        if (uploadRes && uploadRes.success && uploadRes.fileUrl) {
          const directUrl = uploadRes.fileUrl;
          setSchoolLogoUrl(directUrl);
          dbService.updateConfig({
            school_logo_url: directUrl,
            logo_folder_id: logoFolderId.trim() || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'
          });
          setSyncFeedback({
            success: true,
            msg: 'Logo berhasil disimpan ke Google Drive (Folder: 1tFn4GYU5d231gJgqXSphAAGlyueOkljJ) & tersimpan di database sheet "settings"! Otomatis aktif di semua perangkat.'
          });
        } else {
          dbService.updateConfig({ school_logo_url: base64 });
          setSyncFeedback({
            success: true,
            msg: uploadRes?.message || 'Logo tersimpan di browser ini. Perbarui skrip Code.gs di Google Spreadsheet agar otomatis tersimpan ke folder Google Drive & sheet "settings".'
          });
        }
      } catch (uploadErr: any) {
        dbService.updateConfig({ school_logo_url: base64 });
        setSyncFeedback({
          success: true,
          msg: 'Logo tersimpan di browser ini. Pastikan skrip Code.gs di Spreadsheet sudah diterapkan.'
        });
      } finally {
        setIsUploadingLogo(false);
        setIdentitySaved(true);
        setTimeout(() => {
          setIdentitySaved(false);
          setSyncFeedback(null);
        }, 5000);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyLogoUrl = async () => {
    if (!logoUrlInput.trim()) return;
    const url = normalizeLogoUrl(logoUrlInput.trim());
    setSchoolLogoUrl(url);
    dbService.updateConfig({ school_logo_url: url });
    setLogoUrlInput('');
    setIdentitySaved(true);
    try {
      const res = await spreadsheetService.saveSettings({ school_logo_url: url });
      if (res && res.success) {
        setSyncFeedback({ success: true, msg: 'Tautan logo berhasil disimpan ke database sheet "settings"!' });
      }
    } catch (e) {}
    setTimeout(() => {
      setIdentitySaved(false);
      setSyncFeedback(null);
    }, 4000);
  };

  const handleRemoveLogo = async () => {
    setSchoolLogoUrl('');
    dbService.updateConfig({ school_logo_url: '' });
    setIdentitySaved(true);
    try {
      const res = await spreadsheetService.saveSettings({ school_logo_url: '' });
      if (res && res.success) {
        setSyncFeedback({ success: true, msg: 'Logo dihapus dari database sheet "settings"!' });
      }
    } catch (e) {}
    setTimeout(() => {
      setIdentitySaved(false);
      setSyncFeedback(null);
    }, 4000);
  };

  // Save all config & synchronize directly with Google Spreadsheet sheet "settings"
  const handleSaveAllConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSavingSettings(true);
    setSyncFeedback(null);

    const updatedConfig = {
      spreadsheet_id: spreadsheetId.trim(),
      apps_script_url: appsScriptUrl.trim(),
      school_name: schoolName.trim(),
      foundation_name: foundationName.trim() || 'Yayasan Perguruan Islam Pondok Duta',
      academic_year: academicYear.trim(),
      npsn: npsn.trim() || '20276180',
      school_address: schoolAddress.trim(),
      headmaster: headmaster.trim() || 'Abu Haripin, M.Pd',
      headmaster_nip: headmasterNip.trim() || '03.13.01.13',
      headmaster_nik: headmasterNip.trim() || '03.13.01.13',
      vice_headmaster: viceHeadmaster.trim() || 'Nilam Cahya, S.Pd',
      vice_headmaster_nip: viceHeadmasterNip.trim() || '03.18.10.49',
      vice_headmaster_nik: viceHeadmasterNip.trim() || '03.18.10.49',
      vice_headmaster_title: viceHeadmasterTitle.trim() || 'Tim Kurikulum',
      school_logo_url: schoolLogoUrl.trim(),
      logo_folder_id: logoFolderId.trim() || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ',
      drive_folder_id: driveFolderId.trim(),
      drive_folder_perangkat_id: driveFolderPerangkatId.trim(),
      penilaian_spreadsheet_id: penilaianSpreadsheetId.trim() || PENILAIAN_SPREADSHEET_ID,
      penilaian_apps_script_url: penilaianAppsScriptUrl.trim() || DEFAULT_PENILAIAN_APPS_SCRIPT_URL,
      eflayer_spreadsheet_id: eflayerSpreadsheetId.trim() || EFLAYER_SPREADSHEET_ID,
      eflayer_apps_script_url: eflayerAppsScriptUrl.trim() || DEFAULT_EFLAYER_APPS_SCRIPT_URL
    };

    // 1. Update local database immediately
    dbService.updateConfig(updatedConfig);
    setConfigSaved(true);
    setIdentitySaved(true);

    // 2. Synchronize directly to Google Spreadsheet Sheet "settings"
    try {
      const res = await spreadsheetService.saveSettings(updatedConfig);
      if (res && res.success) {
        setSyncFeedback({
          success: true,
          msg: 'Data profil pimpinan, penandatangan, dan logo berhasil disimpan ke database Google Spreadsheet (Sheet "settings")! Perubahan otomatis aktif di semua perangkat dan laporan cetak.'
        });
      } else {
        setSyncFeedback({
          success: true,
          msg: res?.message || 'Data tersimpan di browser ini. Perbarui skrip Code.gs di Google Spreadsheet agar sheet "settings" otomatis tersinkron ke semua perangkat.'
        });
      }
    } catch (err: any) {
      console.warn('saveSettings notice:', err);
    } finally {
      setIsSavingSettings(false);
      setTimeout(() => {
        setConfigSaved(false);
        setIdentitySaved(false);
        setSyncFeedback(null);
      }, 5000);
    }
  };

  // Pull settings directly from Google Spreadsheet Sheet "settings"
  const handleFetchSettingsFromSheet = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await spreadsheetService.fetchSettings({ force: true });
      if (res && res.success && res.data) {
        dbService.updateConfig(res.data);
        setSyncFeedback({
          success: true,
          msg: 'Data profil pimpinan dan logo berhasil ditarik dari sheet "settings" Google Spreadsheet!'
        });
      } else {
        setSyncFeedback({
          success: false,
          msg: res?.message || 'Belum ada data di sheet "settings" atau skrip Apps Script belum diperbarui.'
        });
      }
    } catch (e: any) {
      setSyncFeedback({
        success: false,
        msg: 'Gagal mengambil data dari sheet settings: ' + (e.message || String(e))
      });
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const handleSyncNow = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    const result = await spreadsheetService.syncAll({ force: true });
    setIsSyncing(false);
    setSyncFeedback({ success: result.success, msg: result.message });
    setTimeout(() => setSyncFeedback(null), 5000);
  };

  // Penilaian Kinerja GAS & Spreadsheet dedicated handlers
  const handleSavePenilaianSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingPenilaian(true);
    setPenilaianSavedMsg(null);
    try {
      const cleanSheetId = penilaianSpreadsheetId.trim() || PENILAIAN_SPREADSHEET_ID;
      const cleanGasUrl = penilaianAppsScriptUrl.trim() || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
      const payload = {
        penilaian_spreadsheet_id: cleanSheetId,
        penilaian_apps_script_url: cleanGasUrl,
      };
      dbService.updateConfig(payload);
      await spreadsheetService.saveSettings(payload).catch(() => null);
      setPenilaianSavedMsg('Pengaturan Web API GAS & Spreadsheet Penilaian Kinerja berhasil disimpan.');
      setTimeout(() => setPenilaianSavedMsg(null), 5000);
    } catch (err: any) {
      setPenilaianSavedMsg('Gagal menyimpan pengaturan: ' + (err?.message || String(err)));
    } finally {
      setSavingPenilaian(false);
    }
  };

  const handleTestPenilaianConnection = async () => {
    setTestingPenilaianApi(true);
    setPenilaianTestResult(null);
    try {
      const targetUrl = penilaianAppsScriptUrl.trim() || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
      const res = await penilaianService.testConnection(targetUrl);
      setPenilaianTestResult(res);
    } catch (err: any) {
      setPenilaianTestResult({ success: false, message: err?.message || 'Gagal menguji koneksi Web API GAS.' });
    } finally {
      setTestingPenilaianApi(false);
    }
  };

  const handleInitPenilaianSheets = async () => {
    setInitializingPenilaianSheets(true);
    setInitPenilaianSheetsResult(null);
    try {
      const targetUrl = penilaianAppsScriptUrl.trim() || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
      const res = await penilaianService.initSheetsInGAS(targetUrl);
      setInitPenilaianSheetsResult(res);
    } catch (err: any) {
      setInitPenilaianSheetsResult({ success: false, message: err?.message || 'Gagal menginisialisasi sheet.' });
    } finally {
      setInitializingPenilaianSheets(false);
    }
  };

  const handleSyncPenilaianNow = async () => {
    setSyncingPenilaian(true);
    setSyncFeedback(null);
    try {
      const targetUrl = penilaianAppsScriptUrl.trim() || DEFAULT_PENILAIAN_APPS_SCRIPT_URL;
      const res = await penilaianService.syncFromGAS(targetUrl, { force: true });
      setSyncFeedback({
        success: res.success,
        msg: res.success
          ? `Sinkronisasi Penilaian Kinerja berhasil (${res.count} data terbaru dimuat dari spreadsheet).`
          : `Sinkronisasi Penilaian Kinerja gagal: ${res.error || 'Periksa URL Web API GAS Penilaian.'}`
      });
    } catch (err: any) {
      setSyncFeedback({ success: false, msg: err?.message || 'Gagal menyinkronkan data penilaian.' });
    } finally {
      setSyncingPenilaian(false);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const handleCopyPenilaianScript = () => {
    navigator.clipboard.writeText(GAS_SCRIPT_CODE);
    setCopiedPenilaianScript(true);
    setTimeout(() => setCopiedPenilaianScript(false), 3000);
  };

  // Update Eflayer GAS & Spreadsheet dedicated handlers
  const handleSaveEflayerSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSavingEflayer(true);
    setEflayerSavedMsg(null);
    try {
      const cleanSheetId = eflayerSpreadsheetId.trim() || EFLAYER_SPREADSHEET_ID;
      const cleanGasUrl = eflayerAppsScriptUrl.trim() || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
      const payload = {
        eflayer_spreadsheet_id: cleanSheetId,
        eflayer_apps_script_url: cleanGasUrl,
      };
      dbService.updateConfig(payload);
      eflyerService.invalidateCache(cleanGasUrl, cleanSheetId);
      await spreadsheetService.saveSettings(payload).catch(() => null);
      setEflayerSavedMsg('Pengaturan Web API GAS & Spreadsheet Update Eflayer berhasil disimpan.');
      setTimeout(() => setEflayerSavedMsg(null), 5000);
    } catch (err: any) {
      setEflayerSavedMsg('Gagal menyimpan pengaturan: ' + (err?.message || String(err)));
    } finally {
      setSavingEflayer(false);
    }
  };

  const handleTestEflayerConnection = async () => {
    setTestingEflayerApi(true);
    setEflayerTestResult(null);
    try {
      const targetUrl = eflayerAppsScriptUrl.trim() || DEFAULT_EFLAYER_APPS_SCRIPT_URL;
      const res = await eflyerService.testConnection(targetUrl);
      setEflayerTestResult(res);
    } catch (err: any) {
      setEflayerTestResult({ success: false, message: err?.message || 'Gagal menguji koneksi Web API GAS Eflayer.' });
    } finally {
      setTestingEflayerApi(false);
    }
  };

  const handleSyncEflayerNow = async () => {
    setSyncingEflayer(true);
    setSyncFeedback(null);
    try {
      const res = await eflyerService.fetchSpreadsheetReports({ force: true });
      setSyncFeedback({
        success: res.success,
        msg: res.success
          ? `Sinkronisasi Update Eflayer berhasil (${res.data.length} laporan terbaru dimuat dari spreadsheet).`
          : `Sinkronisasi Update Eflayer gagal: ${res.message || 'Periksa URL Web API GAS Eflayer.'}`
      });
    } catch (err: any) {
      setSyncFeedback({ success: false, msg: err?.message || 'Gagal menyinkronkan data Update Eflayer.' });
    } finally {
      setSyncingEflayer(false);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const handleCopyEflayerScript = () => {
    navigator.clipboard.writeText(RECOMMENDED_APPS_SCRIPT_CODE);
    setCopiedEflayerScript(true);
    setTimeout(() => setCopiedEflayerScript(false), 3000);
  };

  const codeGsSnippet = `// =====================================================================
// Google Apps Script (Code.gs) - Portal Administrasi Guru SMPIT Pondok Duta
// Database: Sheet "user", "PerangkatPembelajaran", "Academic Year", "event", "usulan_guru"
// =====================================================================

// ===== 1. JALANKAN INI SEKALI DI EDITOR UNTUK MEMBERIKAN IZIN GOOGLE DRIVE =====
// Jika muncul error "Akses ditolak: DriveApp", pilih fungsi ini di toolbar atas dan klik "Jalankan"
function testDrivePermission() {
  const root = DriveApp.getRootFolder();
  Logger.log("Akses Drive Berhasil untuk: " + root.getName());
}

function getSpreadsheet() {
  try {
    return SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById("${spreadsheetId.trim() || '1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc'}");
  } catch (e) {
    return SpreadsheetApp.openById("${spreadsheetId.trim() || '1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc'}");
  }
}

// ===== DATABASE CONFIGURATION & SHEET CREATION =====
function getOrCreateSheet(sheetName) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (sheetName === "PerangkatPembelajaran" || sheetName === "UploadRecords") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow([
        "ID", "Teacher ID", "Doc Type", "Semester",
        "Kelas", "Status", "File Name", "Upload Date", "Academic Year", "File URL"
      ]);
      sheet.getRange("A1:J1").setFontWeight("bold").setBackground("#e2e8f0");
    } else if (sheetName === "user" || sheetName === "DataGuru") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(["Nama", "NIP", "Mapel", "Role", "Password"]);
      sheet.getRange("A1:E1").setFontWeight("bold").setBackground("#e2e8f0");
    } else if (sheetName === "usulan_guru") {
      sheet = ss.insertSheet(sheetName);
      // Kolom F dikosongkan karena status kirim diisi otomatis dari database SIPOSE
      sheet.appendRow(["Nama", "NIP", "Mapel", "Tanggal_Usulan", "Isi_Usulan"]);
      sheet.getRange("A1:E1").setFontWeight("bold").setBackground("#e2e8f0");
    } else if (sheetName === "event") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow([
        "Tanggal Awal", "Tanggal Selesai", "Nama Kegiatan",
        "Penanggung Jawab", "Link Proposal", "File ID", "Deskripsi", "Lokasi"
      ]);
      sheet.getRange("A1:H1").setFontWeight("bold").setBackground("#e2e8f0");
    } else if (sheetName === "Academic Year") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(["No", "Academic Year", "Folder ID", "Folder Perangkat"]);
      sheet.appendRow([1, "2026/2027", "1iW9MXmYQDE7hGZOM8z0JJpQ_QQGcenwS", "1sgMfoLIvjrjRbBO6__inK2ZQ4d7XrJcp"]);
      sheet.getRange("A1:D1").setFontWeight("bold").setBackground("#e2e8f0");
    } else if (sheetName === "settings") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow(["Pengaturan (Key)", "Nilai (Value)", "Keterangan"]);
      sheet.getRange("A1:C1").setFontWeight("bold").setBackground("#e2e8f0");
      sheet.appendRow(["school_name", "${schoolName.trim() || 'SMPIT Pondok Duta'}", "Nama Satuan Pendidikan"]);
      sheet.appendRow(["foundation_name", "${foundationName.trim() || 'Yayasan Perguruan Islam Pondok Duta'}", "Nama Yayasan (Kop Surat)"]);
      sheet.appendRow(["npsn", "${npsn.trim() || '20276180'}", "Nomor Pokok Sekolah Nasional"]);
      sheet.appendRow(["school_address", "${schoolAddress.trim() || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat'}", "Alamat Lengkap"]);
      sheet.appendRow(["headmaster", "${headmaster.trim() || 'Abu Haripin, M.Pd'}", "Kepala Sekolah (Tanda Tangan Kiri)"]);
      sheet.appendRow(["headmaster_nip", "${headmasterNip.trim() || '03.13.01.13'}", "NIK Kepala Sekolah"]);
      sheet.appendRow(["vice_headmaster", "${viceHeadmaster.trim() || 'Nilam Cahya, S.Pd'}", "Wakil Kepala Sekolah / Tim Kurikulum"]);
      sheet.appendRow(["vice_headmaster_nip", "${viceHeadmasterNip.trim() || '03.18.10.49'}", "NIK Wakil Kepala Sekolah"]);
      sheet.appendRow(["vice_headmaster_title", "${viceHeadmasterTitle.trim() || 'Tim Kurikulum'}", "Jabatan Penandatangan (Tanda Tangan Kanan)"]);
      sheet.appendRow(["school_logo_url", "${schoolLogoUrl.trim() || ''}", "URL Gambar Logo Sekolah (Google Drive / Online)"]);
      sheet.appendRow(["logo_folder_id", "${logoFolderId.trim() || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'}", "Folder Google Drive Logo Sekolah"]);
      sheet.appendRow(["piket_location_name", "Gerbang Utama SMPIT Pondok Duta", "Nama Titik Lokasi Piket Penyambutan"]);
      var latRow = sheet.getLastRow() + 1;
      sheet.getRange(latRow, 1).setValue("piket_latitude");
      sheet.getRange(latRow, 2).setNumberFormat("@").setValue("");
      sheet.getRange(latRow, 3).setValue("Latitude Titik Koordinat Piket (Teks Polos, Contoh: -6.365120)");
      var lngRow = sheet.getLastRow() + 1;
      sheet.getRange(lngRow, 1).setValue("piket_longitude");
      sheet.getRange(lngRow, 2).setNumberFormat("@").setValue("");
      sheet.getRange(lngRow, 3).setValue("Longitude Titik Koordinat Piket (Teks Polos, Contoh: 106.854320)");
      var radRow = sheet.getLastRow() + 1;
      sheet.getRange(radRow, 1).setValue("piket_radius_meter");
      sheet.getRange(radRow, 2).setNumberFormat("0").setValue(50);
      sheet.getRange(radRow, 3).setValue("Radius Area Kehadiran Piket dalam Meter");
    } else if (sheetName === "Piket") {
      sheet = ss.insertSheet(sheetName);
      sheet.appendRow([
        "ID", "NIP", "Nama_Guru", "Mapel", "Hari", "Tanggal",
        "Jam_Kehadiran", "Latitude", "Longitude", "Jarak_Meter",
        "Akurasi_GPS", "Sumber_Waktu", "Created_At"
      ]);
      sheet.getRange("A1:M1").setFontWeight("bold").setBackground("#dcfce7");
      SpreadsheetApp.flush();
    } else {
      sheet = ss.insertSheet(sheetName);
    }
  }
  return sheet;
}

// ===== AMBIL KONFIGURASI TAHUN AJARAN & FOLDER ID DARI SHEET "Academic Year" =====
// Kolom B: Academic Year, Kolom C: Folder ID (Lampiran/Umum), Kolom D: Folder Perangkat (Khusus Perangkat Pembelajaran)
function getAcademicYearConfig() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName("Academic Year");
    if (!sheet) return { year: "2026/2027", folderId: "", folderPerangkatId: "" };
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return { year: "2026/2027", folderId: "", folderPerangkatId: "" };

    const year = sheet.getRange(lastRow, 2).getValue().toString().trim() || "2026/2027";
    const folderId = sheet.getRange(lastRow, 3).getValue().toString().trim();
    let folderPerangkatId = "";
    if (sheet.getLastColumn() >= 4) {
      folderPerangkatId = sheet.getRange(lastRow, 4).getValue().toString().trim();
    }
    return { year: year, folderId: folderId, folderPerangkatId: folderPerangkatId };
  } catch (e) {
    return { year: "2026/2027", folderId: "", folderPerangkatId: "" };
  }
}

// ===== AMBIL INFORMASI FOLDER GOOGLE DRIVE (LAMPIRAN & PERANGKAT) =====
function getActiveFolderMetadata() {
  try {
    const config = getAcademicYearConfig();
    let cleanFolderId = config.folderId ? config.folderId.toString().trim() : "";
    let cleanFolderPerangkatId = config.folderPerangkatId ? config.folderPerangkatId.toString().trim() : "";

    if (cleanFolderId.includes("drive.google.com")) {
      const match = cleanFolderId.match(/folders\\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) cleanFolderId = match[1];
    }
    if (cleanFolderPerangkatId.includes("drive.google.com")) {
      const match = cleanFolderPerangkatId.match(/folders\\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) cleanFolderPerangkatId = match[1];
    }

    let folderNameLampiran = "Root Utama";
    let folderNamePerangkat = "Root Utama";

    try {
      if (cleanFolderId) folderNameLampiran = DriveApp.getFolderById(cleanFolderId).getName();
    } catch (e) {
      folderNameLampiran = "Belum Ada / Tidak Ditemukan";
    }

    try {
      if (cleanFolderPerangkatId) folderNamePerangkat = DriveApp.getFolderById(cleanFolderPerangkatId).getName();
    } catch (e) {
      folderNamePerangkat = "Belum Ada / Tidak Ditemukan";
    }

    return {
      success: true,
      academicYear: config.year,
      folderId: cleanFolderId,
      folderName: folderNameLampiran,
      folderPerangkatId: cleanFolderPerangkatId,
      folderPerangkatName: folderNamePerangkat
    };
  } catch (e) {
    return {
      success: false,
      academicYear: "2026/2027",
      folderId: "",
      folderName: "Error: " + e.toString(),
      folderPerangkatId: "",
      folderPerangkatName: "Error: " + e.toString()
    };
  }
}

// ===== AMBIL DATA GURU DARI SHEET "user" (KOLOM: Nama, NIP, Mapel, Role, Password) =====
function getUsersFromSheet() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("user") || ss.getSheetByName("DataGuru");
    if (!sheet) return [];
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const users = [];
    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      const nama = String(row[0] || "").trim();
      const nip = String(row[1] || "").trim();
      const mapel = String(row[2] || "").trim();
      const role = String(row[3] || "Guru").trim();
      const password = String(row[4] || "guru123").trim();

      if (!nama || !nip || nama.toLowerCase() === "nama") continue;

      users.push({
        rowIndex: i + 1,
        id: "T-" + nip,
        nip: nip,
        nama: nama,
        name: nama,
        mapel: mapel,
        subject: mapel,
        role: role,
        password: password
      });
    }
    return users;
  } catch (err) {
    return [];
  }
}

// ===== AMBIL DATA REKOR PERANGKAT PEMBELAJARAN =====
function getUploadRecords() {
  try {
    const ss = getSpreadsheet();
    let sheet = ss.getSheetByName("PerangkatPembelajaran") || ss.getSheetByName("UploadRecords");
    if (!sheet) return [];
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const records = [];
    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      if (!row[0] && !row[1]) continue;
      records.push({
        rowIndex: i + 1,
        id: String(row[0] || ("REC-" + i)),
        teacher_id: String(row[1] || "").trim(),
        doc_type: String(row[2] || "MODUL").trim(),
        semester: String(row[3] || "Semester 1").trim(),
        kelas: String(row[4] || "Kelas 7").trim(),
        status: String(row[5] || "uploaded").trim(),
        file_name: String(row[6] || "").trim(),
        upload_date: row[7] ? String(row[7]) : "",
        academic_year: String(row[8] || "2026/2027").trim(),
        file_url: String(row[9] || "").trim()
      });
    }
    return records;
  } catch (err) {
    return [];
  }
}

// ===== AMBIL DATA AGENDA DARI SHEET "event" =====
function formatSheetDateISO(val) {
  if (!val) return "";
  try {
    if (Object.prototype.toString.call(val) === "[object Date]" && !isNaN(val.getTime())) {
      return Utilities.formatDate(val, "Asia/Jakarta", "yyyy-MM-dd");
    }
    var s = String(val).trim();
    if (/^\\d{4}-\\d{2}-\\d{2}/.test(s)) return s.substring(0, 10);
    var parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      return Utilities.formatDate(parsed, "Asia/Jakarta", "yyyy-MM-dd");
    }
    return s;
  } catch (e) {
    return String(val || "");
  }
}

function getEventsData() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName("event");
    if (!sheet) return [];
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const events = [];
    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      if (!row[2]) continue;
      events.push({
        rowIndex: i + 1,
        tanggal_awal_kegiatan: formatSheetDateISO(row[0]),
        tanggal_akhir_kegiatan: formatSheetDateISO(row[1]),
        nama_kegiatan: String(row[2] || "").trim(),
        penanggung_jawab: String(row[3] || "-").trim(),
        proposal: String(row[4] || "").trim(),
        file_id: String(row[5] || "").trim(),
        deskripsi: String(row[6] || "").trim(),
        lokasi: String(row[7] || "").trim()
      });
    }
    return events;
  } catch (err) {
    return [];
  }
}

// Helper baca nilai sel teks/status aktual dari sheet "usulan_guru" (abaikan error rumus sementara seperti #REF! / #N/A)
function normalizeUsulanCell(rawVal) {
  const val = String(rawVal === null || rawVal === undefined ? "" : rawVal).trim();
  if (!val) return "";
  const upper = val.toUpperCase();
  if (
    upper === "#REF!" ||
    upper === "#N/A" ||
    upper === "#VALUE!" ||
    upper === "#NAME?" ||
    upper === "#DIV/0!" ||
    upper === "#NUM!" ||
    upper === "#ERROR!" ||
    upper === "#LOADING!" ||
    upper === "LOADING..."
  ) {
    return "";
  }
  return val;
}

function normalizeUsulanStatus(rawVal) {
  return normalizeUsulanCell(rawVal);
}

// ===== AMBIL DATA USULAN DARI SHEET "usulan_guru" =====
function getUsulanData() {
  try {
    const ss = getSpreadsheet();
    const sheet = ss.getSheetByName("usulan_guru");
    if (!sheet) return [];
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    // Baca kolom Status (default F / index 5) serta Tanggapan (default G-I) yang diisi otomatis dari SIPOSE
    const headers = data[0].map(h => String(h === null || h === undefined ? "" : h).trim().toLowerCase());
    const hasAnyKeyword = (text, keywords) => {
      for (let k = 0; k < keywords.length; k++) {
        if (text.indexOf(keywords[k]) !== -1) return true;
      }
      return false;
    };

    let statusColIdx = headers.findIndex(h => h === "status");
    if (statusColIdx < 5) {
      statusColIdx = headers.findIndex(h => h.indexOf("status") !== -1);
    }
    if (statusColIdx < 5) statusColIdx = 5;

    const usedCols = [statusColIdx];
    const findHeaderCol = (includeKeywords, excludeKeywords) => {
      for (let c = 5; c < headers.length; c++) {
        if (usedCols.indexOf(c) !== -1) continue;
        const h = headers[c];
        if (!h) continue;
        if (excludeKeywords && hasAnyKeyword(h, excludeKeywords)) continue;
        if (hasAnyKeyword(h, includeKeywords)) {
          usedCols.push(c);
          return c;
        }
      }
      return -1;
    };

    let tanggapanColIdx = findHeaderCol(
      ["tanggapan", "catatan", "komentar", "respon", "balasan", "note", "feedback", "keterangan"],
      ["tanggal", "tgl", "waktu", "date", "time", "jam", "oleh", "penanggap", "reviewer", "pada", "_at", " at"]
    );
    let tanggapanOlehColIdx = findHeaderCol(
      ["oleh", "penanggap", "reviewer", "admin", "petugas", "pic", "user", "_by", " by"],
      ["tanggal", "tgl", "waktu", "date", "time", "jam"]
    );
    let tanggapanTanggalColIdx = findHeaderCol(
      ["tanggal", "tgl", "waktu", "date", "time", "jam", "pada", "reviewed_at", "updated_at", "created_at", "responded_at", "_at"],
      null
    );

    const pickFallbackCol = (preferredIdx) => {
      if (usedCols.indexOf(preferredIdx) === -1) {
        usedCols.push(preferredIdx);
        return preferredIdx;
      }
      for (let c = 6; c <= 8; c++) {
        if (usedCols.indexOf(c) === -1) {
          usedCols.push(c);
          return c;
        }
      }
      return -1;
    };
    if (tanggapanColIdx === -1) tanggapanColIdx = pickFallbackCol(6);
    if (tanggapanOlehColIdx === -1) tanggapanOlehColIdx = pickFallbackCol(7);
    if (tanggapanTanggalColIdx === -1) tanggapanTanggalColIdx = pickFallbackCol(8);

    const readCol = (row, colIdx) => (colIdx >= 0 && colIdx < row.length ? normalizeUsulanCell(row[colIdx]) : "");

    const list = [];
    for (let i = 1; i < data.length; i++) {
      let row = data[i];
      const nama = String(row[0] === null || row[0] === undefined ? "" : row[0]).trim();
      const isi = String(row[4] === null || row[4] === undefined ? "" : row[4]).trim();
      if (!isi && !nama) continue;
      list.push({
        rowIndex: i + 1,
        nama: nama,
        nip: String(row[1] === null || row[1] === undefined ? "" : row[1]).trim(),
        mapel: String(row[2] === null || row[2] === undefined ? "" : row[2]).trim(),
        tanggal: row[3] ? String(row[3]) : "",
        isi: isi,
        // Hanya membaca kolom Status & Tanggapan dari sheet (tidak mengisi default "Terkirim")
        status: readCol(row, statusColIdx),
        tanggapan_admin: readCol(row, tanggapanColIdx),
        tanggapan_oleh: readCol(row, tanggapanOlehColIdx),
        tanggapan_tanggal: readCol(row, tanggapanTanggalColIdx)
      });
    }
    return list;
  } catch (err) {
    return [];
  }
}

// ===== MANAJEMEN HIRARKI FOLDER GOOGLE DRIVE PERANGKAT =====
// Alur otomatis: [Folder Root Perangkat] -> [Nama Guru] -> [Modul / CP / ATP / Prota / Promes] -> [Semester 1 / Semester 2]
function getOrCreateSubFolder(parentFolder, targetFolderName) {
  if (!parentFolder || !targetFolderName) return parentFolder;
  const nameToFind = targetFolderName.toString().trim();
  const nameLower = nameToFind.toLowerCase();
  try {
    const folders = parentFolder.getFolders();
    while (folders.hasNext()) {
      const f = folders.next();
      if (f.getName().trim().toLowerCase() === nameLower) {
        return f; // Gunakan folder yang sudah ada jika ditemukan
      }
    }
    return parentFolder.createFolder(nameToFind);
  } catch (e) {
    console.warn("Pemberitahuan pembuatan subfolder (" + nameToFind + "):", e);
    return parentFolder;
  }
}

function resolveTeacherUploadFolder(rootFolderId, namaGuru, docType, semester) {
  let targetFolder = null;
  try {
    let parent = rootFolderId ? DriveApp.getFolderById(rootFolderId) : DriveApp.getRootFolder();
    
    // 1. Level 1: Nama Guru (Contoh: "Abu Haripin, M.Pd" / "Novi Mulafaturrochmah, S.Pd.")
    let cleanTeacher = (namaGuru || "Guru").toString().trim();
    let teacherFolder = getOrCreateSubFolder(parent, cleanTeacher);
    
    // 2. Level 2: Jenis Dokumen (Modul / CP / ATP / Prota / Promes / KKTP)
    let cleanDoc = (docType || "MODUL").toString().trim();
    let upperDoc = cleanDoc.toUpperCase();
    let formattedDoc = cleanDoc;
    if (upperDoc === "MODUL") formattedDoc = "Modul";
    else if (upperDoc === "PROTA") formattedDoc = "Prota";
    else if (upperDoc === "PROSEM" || upperDoc === "PROMES") formattedDoc = "Promes";
    else if (upperDoc === "CP") formattedDoc = "CP";
    else if (upperDoc === "ATP") formattedDoc = "ATP";
    else if (upperDoc === "KKTP") formattedDoc = "KKTP";
    let docTypeFolder = getOrCreateSubFolder(teacherFolder, formattedDoc);
    
    // 3. Level 3: Semester (Semester 1 / Semester 2)
    let cleanSem = (semester || "Semester 1").toString().trim();
    if (cleanSem.toLowerCase().includes("2") || cleanSem.toLowerCase() === "s2") {
      cleanSem = "Semester 2";
    } else {
      cleanSem = "Semester 1";
    }
    let semesterFolder = getOrCreateSubFolder(docTypeFolder, cleanSem);
    
    targetFolder = semesterFolder;
  } catch (err) {
    console.warn("Gagal membuat hirarki subfolder DriveApp, fallback ke root folder:", err);
    try {
      targetFolder = rootFolderId ? DriveApp.getFolderById(rootFolderId) : DriveApp.getRootFolder();
    } catch (e2) {
      targetFolder = null;
    }
  }
  return targetFolder;
}

// ===== PROSES UPLOAD FILE (MENDUKUNG MULTI-FILE, PENOMORAN OTOMATIS & HIRARKI FOLDER DRIVE) =====
function processTeacherUpload(fileData, metaData) {
  try {
    if (!metaData) metaData = {};
    if (!fileData || !fileData.data) {
      return { isOk: false, success: false, msg: "Data berkas tidak ditemukan atau kosong." };
    }

    const ss = getSpreadsheet();
    const config = getAcademicYearConfig();
    // Prioritaskan Folder Khusus Perangkat Pembelajaran:
    // 1. metaData.folder_id (jika dikirim dari frontend)
    // 2. config.folderPerangkatId (dari Kolom D sheet "Academic Year")
    // 3. config.folderId (fallback Kolom C)
    let rawFolderId = (metaData && metaData.folder_id) || config.folderPerangkatId || config.folderId || "";
    let cleanFolderId = rawFolderId.toString().trim();
    if (cleanFolderId.includes("drive.google.com")) {
      const match = cleanFolderId.match(/folders\\/([a-zA-Z0-9-_]+)/);
      if (match && match[1]) cleanFolderId = match[1];
    }

    // 1. Ekstraksi Tahun Ajaran (Contoh: "2026/2027" -> "2627")
    let shortYear = "2627";
    if (metaData.academic_year) {
      let rawYears = metaData.academic_year.replace(/[^0-9]/g, '');
      if (rawYears.length === 8) shortYear = rawYears.substring(2, 4) + rawYears.substring(6, 8);
      else if (rawYears.length >= 4) shortYear = rawYears;
    }

    // 2. Ekstraksi Semester (Contoh: "Semester 1" -> "S1")
    let shortSemester = "S1";
    if (metaData.semester) {
      let semNum = metaData.semester.replace(/[^0-9]/g, '');
      shortSemester = "S" + (semNum ? semNum : "1");
    }

    // 3. Ekstraksi Kelas (Contoh: "Kelas 7" -> "7")
    let shortKelas = "7";
    if (metaData.kelas) {
      shortKelas = metaData.kelas.replace(/[^0-9]/g, '') || "7";
    }

    // 4. Tipe Dokumen (MODUL, CP, ATP, KKTP, PROTA, PROSEM)
    let docType = metaData.doc_type ? metaData.doc_type.toString().trim() : "MODUL";

    // 5. Nama Guru (Ambil nama asli atau lookup dari sheet "user")
    let namaGuru = metaData.teacher_name || "";
    if (!namaGuru && metaData.teacher_id) {
      try {
        const userSheet = ss.getSheetByName("user") || ss.getSheetByName("DataGuru");
        if (userSheet) {
          const uData = userSheet.getDataRange().getValues();
          const cleanNip = metaData.teacher_id.replace(/^T-|^USR-/, '').trim();
          for (let i = 1; i < uData.length; i++) {
            if (String(uData[i][1] || '').trim() === cleanNip) {
              namaGuru = String(uData[i][0] || '').trim();
              break;
            }
          }
        }
      } catch (eLookup) {}
    }
    if (!namaGuru) namaGuru = "Guru";

    // Ekstensi berkas
    let extension = ".docx";
    if (fileData.name && fileData.name.lastIndexOf(".") !== -1) {
      extension = fileData.name.substring(fileData.name.lastIndexOf("."));
    }

    // 6. Nama File Otomatis (Jika frontend telah menyediakan target_file_name yang bernomor, gunakan itu)
    let finalFileName = metaData.target_file_name || (shortYear + "-" + shortSemester + "-" + shortKelas + "-" + docType + "-" + namaGuru + extension);
    finalFileName = finalFileName.replace(/\\s+/g, ' ');

    // Decode File
    const parts = fileData.data.split(",");
    const metadataParts = parts[0].split(";");
    const contentType = metadataParts[0].split(":")[1] || "application/octet-stream";
    const bytes = Utilities.base64Decode(parts[1]);
    const blob = Utilities.newBlob(bytes, contentType, finalFileName);

    // 7. Cari / Buat Hirarki Folder: [Nama Guru] -> [Jenis Dokumen] -> [Semester]
    let destinationFolder = null;
    let targetFolderId = cleanFolderId;
    let folderBreadcrumb = namaGuru + " > " + docType + " > " + (metaData.semester || "Semester 1");
    try {
      destinationFolder = resolveTeacherUploadFolder(cleanFolderId, namaGuru, docType, metaData.semester);
      if (destinationFolder) {
        targetFolderId = destinationFolder.getId();
        try {
          folderBreadcrumb = namaGuru + " > " + docType + " > " + destinationFolder.getName();
        } catch (eName) {}
      }
    } catch (eFolder) {
      console.warn("Folder resolving notice:", eFolder);
    }

    let fileUrl = "";

    // Metode 1: Gunakan Drive API v2 (Bypass Aman - sesuai kode asli aplikasi sebelumnya)
    try {
      if (typeof Drive !== 'undefined' && Drive.Files && Drive.Files.insert) {
        const fileMetadata = {
          title: finalFileName,
          mimeType: contentType,
          parents: targetFolderId ? [{ id: targetFolderId }] : (cleanFolderId ? [{ id: cleanFolderId }] : [])
        };
        const uploadedFile = Drive.Files.insert(fileMetadata, blob);
        fileUrl = uploadedFile.alternateLink || uploadedFile.webContentLink || "";
      }
    } catch (eDriveV2) {
      console.warn("Drive API v2 insert notice:", eDriveV2);
    }

    // Metode 2: Fallback ke DriveApp jika Drive API v2 belum disetel
    if (!fileUrl) {
      try {
        let folder = destinationFolder || (targetFolderId ? DriveApp.getFolderById(targetFolderId) : (cleanFolderId ? DriveApp.getFolderById(cleanFolderId) : DriveApp.getRootFolder()));
        let uploadedFile = folder.createFile(blob);
        uploadedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        fileUrl = uploadedFile.getUrl();
      } catch (eDriveApp) {
        console.warn("DriveApp folder notice:", eDriveApp);
        try {
          let uploadedFile = DriveApp.createFile(blob);
          uploadedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
          fileUrl = uploadedFile.getUrl();
        } catch (eDriveRoot) {
          console.warn("DriveApp root notice:", eDriveRoot);
          fileUrl = targetFolderId ? ("https://drive.google.com/drive/folders/" + targetFolderId) : (cleanFolderId ? ("https://drive.google.com/drive/folders/" + cleanFolderId) : "https://drive.google.com");
        }
      }
    }

    // KUNCI UTAMA: PENCATATAN KE SPREADSHEET WAJIB SELALU TEREKSEKUSI
    let sheet = getOrCreateSheet("PerangkatPembelajaran");
    const newId = "REC-" + Utilities.getUuid().substring(0, 8).toUpperCase();
    const cleanTeacherNip = (metaData.teacher_id || "").replace(/^T-|^USR-/, '').trim();
    const teacherId = "T-" + cleanTeacherNip;

    sheet.appendRow([
      newId,
      teacherId,
      docType,
      metaData.semester || "Semester 1",
      metaData.kelas || "Kelas 7",
      "uploaded",
      finalFileName,
      new Date().toISOString(),
      metaData.academic_year || config.year || "2026/2027",
      fileUrl
    ]);

    return {
      isOk: true,
      success: true,
      msg: "Tersimpan di folder Google Drive (" + folderBreadcrumb + ") & database spreadsheet!",
      id: newId,
      fileName: finalFileName,
      fileUrl: fileUrl,
      folderId: targetFolderId,
      folderBreadcrumb: folderBreadcrumb
    };
  } catch (err) {
    return { isOk: false, success: false, msg: "Gagal memproses file: " + err.toString() };
  }
}

// ===== HAPUS PERANGKAT DARI GOOGLE DRIVE & SHEET "PerangkatPembelajaran" =====
function deletePerangkat(recordId, teacherId, fileName, fileUrl) {
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("PerangkatPembelajaran") || ss.getSheetByName("UploadRecords");
    if (!sheet) return { success: false, message: "Sheet PerangkatPembelajaran tidak ditemukan" };

    var data = sheet.getDataRange().getValues();
    var deletedCount = 0;
    var driveTrashedCount = 0;
    var targetId = recordId ? String(recordId).trim().toLowerCase() : "";
    var targetFile = fileName ? String(fileName).trim().toLowerCase() : "";
    var targetUrl = fileUrl ? String(fileUrl).trim() : "";

    // Helper: Hapus / Pindahkan file ke Sampah (Trash) Google Drive
    function trashDriveFile(urlOrId) {
      if (!urlOrId) return false;
      try {
        var clean = String(urlOrId).trim();
        var matchD = clean.match(/\\/d\\/([a-zA-Z0-9_-]{20,})/);
        var matchId = clean.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
        var matchDirect = clean.match(/^([a-zA-Z0-9_-]{25,})$/);
        var fileId = "";
        if (matchD && matchD[1]) {
          fileId = matchD[1];
        } else if (matchId && matchId[1]) {
          fileId = matchId[1];
        } else if (matchDirect && matchDirect[1]) {
          fileId = matchDirect[1];
        } else if (clean.length >= 25 && clean.indexOf("http") === -1 && clean.indexOf("/") === -1) {
          fileId = clean;
        }

        if (fileId) {
          var f = DriveApp.getFileById(fileId);
          if (f) {
            f.setTrashed(true);
            return true;
          }
        }
      } catch (eTrash) {
        console.warn("Notice trashDriveFile:", eTrash);
      }
      return false;
    }

    // 1. Hapus file Google Drive menggunakan URL yang dikirim langsung dari aplikasi
    if (targetUrl && trashDriveFile(targetUrl)) {
      driveTrashedCount++;
    }

    // 2. Loop mundur dari baris bawah ke atas pada spreadsheet
    for (var i = data.length - 1; i >= 1; i--) {
      var rowId = String(data[i][0] || '').trim().toLowerCase();
      var rowFileName = String(data[i][6] || '').trim().toLowerCase();
      var rowFileUrl = String(data[i][9] || '');

      var matchId = targetId && (rowId === targetId);
      var matchFile = targetFile && (rowFileName === targetFile);

      if (matchId || matchFile) {
        // Hapus file fisik di Google Drive berdasarkan link di kolom baris spreadsheet
        if (rowFileUrl && trashDriveFile(rowFileUrl)) {
          driveTrashedCount++;
        }

        sheet.deleteRow(i + 1);
        deletedCount++;
      }
    }

    // 3. Fallback: Cari berkas di Google Drive berdasarkan nama file yang tepat
    if (fileName) {
      try {
        var cleanName = String(fileName).trim();
        var filesByName = DriveApp.getFilesByName(cleanName);
        while (filesByName.hasNext()) {
          var fileByName = filesByName.next();
          fileByName.setTrashed(true);
          driveTrashedCount++;
        }
      } catch (eName) {
        console.warn("Notice fallback filesByName:", eName);
      }
    }

    return {
      success: true,
      message: "Berkas berhasil dihapus dari Google Drive & database spreadsheet!",
      deletedRows: deletedCount,
      driveTrashed: driveTrashedCount
    };
  } catch (err) {
    return { success: false, message: "Gagal menghapus: " + err.toString() };
  }
}

// ===== SANITASI NAMA FOLDER & FILE GOOGLE DRIVE (KALDIK) =====
// Contoh: "Tahun Ajaran 2026/2027" -> "Tahun Ajaran 2026-2027"
function sanitizeDriveName(rawName, fallback) {
  var fb = fallback || "Agenda_Kegiatan";
  var input = String(rawName || "").trim();
  if (!input) return fb;
  var cleaned = input
    .replace(/[\\/\\\\:*?"<>|\\x00-\\x1F\\x7F]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/\\s+/g, " ")
    .replace(/^[-.\\s]+|[-.\\s]+$/g, "");
  if (!cleaned) return fb;
  if (cleaned.length > 120) {
    cleaned = cleaned.substring(0, 120).replace(/^[-.\\s]+|[-.\\s]+$/g, "") || fb;
  }
  return cleaned;
}

// ===== UPLOAD FILE PROPOSAL / PANDUAN KALDIK KE GOOGLE DRIVE =====
// Otomatis membuat folder sesuai nama agenda & menamai file sesuai nama agenda
function uploadProposalToDrive(dataObj, userNip) {
  try {
    if (!dataObj || !dataObj.base64) {
      return { success: false, message: "Data berkas proposal tidak ditemukan." };
    }

    var config = getAcademicYearConfig();
    var rawFolderId = (dataObj.folder_id || config.folderId || "1iW9MXmYQDE7hGZOM8z0JJpQ_QQGcenwS").toString().trim();
    if (rawFolderId.indexOf("drive.google.com") !== -1) {
      var m = rawFolderId.match(/folders\\/([a-zA-Z0-9-_]+)/);
      if (m && m[1]) rawFolderId = m[1];
    }

    var rootFolder = null;
    try {
      rootFolder = rawFolderId ? DriveApp.getFolderById(rawFolderId) : DriveApp.getRootFolder();
    } catch (eRoot) {
      rootFolder = DriveApp.getRootFolder();
    }

    var rawAgendaName = dataObj.nama_kegiatan || dataObj.fileName || "Agenda_Kegiatan";
    var safeAgendaName = sanitizeDriveName(rawAgendaName, "Agenda_Kegiatan");

    var origName = String(dataObj.fileName || "");
    var ext = ".pdf";
    if (origName.lastIndexOf(".") !== -1) {
      ext = origName.substring(origName.lastIndexOf(".")).toLowerCase();
    }
    var finalFileName = safeAgendaName + ext;

    // Buat atau temukan subfolder sesuai nama agenda
    var agendaFolder = getOrCreateSubFolder(rootFolder, safeAgendaName);
    var targetFolderId = agendaFolder ? agendaFolder.getId() : rawFolderId;

    // Decode base64 (support data URL maupun raw base64)
    var rawData = String(dataObj.base64 || "");
    var contentType = dataObj.mimeType || "application/pdf";
    var base64Body = rawData;
    if (rawData.indexOf(";base64,") !== -1) {
      var parts = rawData.split(";base64,");
      contentType = parts[0].replace("data:", "") || contentType;
      base64Body = parts[1];
    }

    var decodedBytes = Utilities.base64Decode(base64Body);
    var blob = Utilities.newBlob(decodedBytes, contentType, finalFileName);

    var fileUrl = "";
    var fileId = "";

    // Metode 1: Drive API v2 jika aktif
    try {
      if (typeof Drive !== "undefined" && Drive.Files && Drive.Files.insert) {
        var meta = {
          title: finalFileName,
          mimeType: contentType,
          parents: targetFolderId ? [{ id: targetFolderId }] : []
        };
        var inserted = Drive.Files.insert(meta, blob);
        fileId = inserted.id || "";
        fileUrl = inserted.alternateLink || (fileId ? ("https://drive.google.com/file/d/" + fileId + "/view") : "");
      }
    } catch (eV2) {
      console.warn("Drive v2 uploadProposal notice:", eV2);
    }

    // Metode 2: DriveApp fallback
    if (!fileUrl) {
      var uploadedFile = agendaFolder ? agendaFolder.createFile(blob) : DriveApp.createFile(blob);
      try {
        uploadedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (eShare) {}
      fileId = uploadedFile.getId();
      fileUrl = uploadedFile.getUrl();
    } else if (fileId) {
      try {
        DriveApp.getFileById(fileId).setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (eShare2) {}
    }

    // Sinkronkan link & File ID ke Sheet "event"
    var sheet = getOrCreateSheet("event");
    var targetRow = Number(dataObj.rowIndex || 0);
    var lastRow = sheet.getLastRow();

    if (targetRow < 2 || targetRow > lastRow) {
      var rows = sheet.getDataRange().getValues();
      var searchTitle = String(dataObj.nama_kegiatan || "").trim().toLowerCase();
      for (var r = 1; r < rows.length; r++) {
        if (searchTitle && String(rows[r][2] || "").trim().toLowerCase() === searchTitle) {
          targetRow = r + 1;
          break;
        }
      }
    }

    if (targetRow >= 2 && targetRow <= sheet.getLastRow()) {
      if (dataObj.tanggal_awal_kegiatan) sheet.getRange(targetRow, 1).setValue(dataObj.tanggal_awal_kegiatan);
      if (dataObj.tanggal_akhir_kegiatan !== undefined) sheet.getRange(targetRow, 2).setValue(dataObj.tanggal_akhir_kegiatan || "");
      if (dataObj.nama_kegiatan) sheet.getRange(targetRow, 3).setValue(dataObj.nama_kegiatan);
      if (dataObj.penanggung_jawab) sheet.getRange(targetRow, 4).setValue(dataObj.penanggung_jawab);
      sheet.getRange(targetRow, 5).setValue(fileUrl);
      sheet.getRange(targetRow, 6).setValue(fileId);
      if (dataObj.deskripsi !== undefined) sheet.getRange(targetRow, 7).setValue(dataObj.deskripsi || "");
      if (dataObj.lokasi !== undefined) sheet.getRange(targetRow, 8).setValue(dataObj.lokasi || "");
    } else {
      sheet.appendRow([
        dataObj.tanggal_awal_kegiatan || "",
        dataObj.tanggal_akhir_kegiatan || "",
        dataObj.nama_kegiatan || safeAgendaName,
        dataObj.penanggung_jawab || userNip || "-",
        fileUrl,
        fileId,
        dataObj.deskripsi || "",
        dataObj.lokasi || ""
      ]);
      targetRow = sheet.getLastRow();
    }

    return {
      success: true,
      message: "File tersimpan di folder Drive \\"" + safeAgendaName + "\\" dengan nama \\"" + finalFileName + "\\"",
      fileUrl: fileUrl,
      fileId: fileId,
      fileName: finalFileName,
      folderName: safeAgendaName,
      folderId: targetFolderId,
      rowIndex: targetRow
    };
  } catch (err) {
    return { success: false, message: "Gagal upload file proposal: " + err.toString() };
  }
}

function saveEventToSheet(eventData) {
  try {
    if (!eventData || !eventData.nama_kegiatan) {
      return { success: false, message: "Nama kegiatan wajib diisi." };
    }
    var sheet = getOrCreateSheet("event");
    var targetRow = Number(eventData.rowIndex || 0);
    var lastRow = sheet.getLastRow();

    if (targetRow >= 2 && targetRow <= lastRow) {
      sheet.getRange(targetRow, 1).setValue(eventData.tanggal_awal_kegiatan || "");
      sheet.getRange(targetRow, 2).setValue(eventData.tanggal_akhir_kegiatan || "");
      sheet.getRange(targetRow, 3).setValue(eventData.nama_kegiatan);
      sheet.getRange(targetRow, 4).setValue(eventData.penanggung_jawab || "-");
      if (eventData.proposal !== undefined) sheet.getRange(targetRow, 5).setValue(eventData.proposal || "");
      if (eventData.file_id !== undefined) sheet.getRange(targetRow, 6).setValue(eventData.file_id || "");
      if (eventData.deskripsi !== undefined) sheet.getRange(targetRow, 7).setValue(eventData.deskripsi || "");
      if (eventData.lokasi !== undefined) sheet.getRange(targetRow, 8).setValue(eventData.lokasi || "");
    } else {
      sheet.appendRow([
        eventData.tanggal_awal_kegiatan || "",
        eventData.tanggal_akhir_kegiatan || "",
        eventData.nama_kegiatan,
        eventData.penanggung_jawab || "-",
        eventData.proposal || "",
        eventData.file_id || "",
        eventData.deskripsi || "",
        eventData.lokasi || ""
      ]);
      targetRow = sheet.getLastRow();
    }

    return { success: true, rowIndex: targetRow, message: "Agenda kalender berhasil disimpan ke spreadsheet." };
  } catch (err) {
    return { success: false, message: "Gagal menyimpan agenda: " + err.toString() };
  }
}

function deleteEventFromSheet(rowIndex, namaKegiatan, fileId) {
  try {
    if (fileId) {
      try {
        DriveApp.getFileById(String(fileId).trim()).setTrashed(true);
      } catch (eTrash) {}
    }
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("event");
    if (!sheet) return { success: true, message: "Sheet event belum ada." };

    var targetRow = Number(rowIndex || 0);
    if (targetRow >= 2 && targetRow <= sheet.getLastRow()) {
      var rowFileId = String(sheet.getRange(targetRow, 6).getValue() || "").trim();
      if (rowFileId && rowFileId !== String(fileId || "").trim()) {
        try { DriveApp.getFileById(rowFileId).setTrashed(true); } catch (e2) {}
      }
      sheet.deleteRow(targetRow);
      return { success: true, message: "Agenda berhasil dihapus dari spreadsheet." };
    }

    if (namaKegiatan) {
      var rows = sheet.getDataRange().getValues();
      var search = String(namaKegiatan).trim().toLowerCase();
      for (var i = rows.length - 1; i >= 1; i--) {
        if (String(rows[i][2] || "").trim().toLowerCase() === search) {
          sheet.deleteRow(i + 1);
          return { success: true, message: "Agenda berhasil dihapus dari spreadsheet." };
        }
      }
    }
    return { success: true, message: "Agenda sudah dihapus." };
  } catch (err) {
    return { success: false, message: "Gagal menghapus agenda: " + err.toString() };
  }
}

function deleteProposalFromDrive(rowIndex, userNip, fileId) {
  try {
    var targetFileId = String(fileId || "").trim();
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("event");
    var r = Number(rowIndex || 0);
    if (sheet && r >= 2 && r <= sheet.getLastRow()) {
      if (!targetFileId) {
        targetFileId = String(sheet.getRange(r, 6).getValue() || "").trim();
      }
      sheet.getRange(r, 5).setValue("");
      sheet.getRange(r, 6).setValue("");
    }
    if (targetFileId) {
      try {
        DriveApp.getFileById(targetFileId).setTrashed(true);
      } catch (eTrash) {}
    }
    return { success: true, message: "Lampiran proposal berhasil dihapus." };
  } catch (err) {
    return { success: false, message: "Gagal menghapus lampiran: " + err.toString() };
  }
}

// ===== API ROUTER (GET & POST) =====
function doGet(e) {
  try {
    const action = e && e.parameter ? e.parameter.action : null;

    if (action === "getSettings" || action === "settings") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: getSettingsFromSheet()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getUsers" || action === "getTeachers") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: getUsersFromSheet()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getPerangkat" || action === "getUploadRecords") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: getUploadRecords()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getUsulan") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: getUsulanData()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getAcademicYearConfig" || action === "getFolder") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        academicFolder: getActiveFolderMetadata()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getPiket") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        data: getPiketData()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getServerTime") {
      return ContentService.createTextOutput(JSON.stringify(getServerTimePayload()))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === "getAll" || action === "syncAll") {
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        events: getEventsData(),
        academicFolder: getActiveFolderMetadata(),
        settings: getSettingsFromSheet(),
        users: getUsersFromSheet(),
        perangkat: getUploadRecords(),
        usulan: getUsulanData(),
        piket: getPiketData()
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Default action: getEvents (juga menyertakan data settings agar tersinkron otomatis)
    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      data: getEventsData(),
      academicFolder: getActiveFolderMetadata(),
      settings: getSettingsFromSheet()
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    let requestData = e.postData && e.postData.contents ? JSON.parse(e.postData.contents) : e.parameter;
    const action = requestData.action;
    let result = { success: false, message: "Aksi tidak dikenal: " + action };

    if (action === "saveSettings") {
      result = saveSettingsToSheet(requestData.settingsData);
    } else if (action === "uploadLogo") {
      result = uploadLogoToDrive(requestData.fileData, requestData.folder_id || "1tFn4GYU5d231gJgqXSphAAGlyueOkljJ");
    } else if (action === "processTeacherUpload" || action === "uploadPerangkat") {
      result = processTeacherUpload(requestData.fileData, requestData.metaData);
    } else if (action === "deletePerangkat") {
      result = deletePerangkat(requestData.recordId, requestData.teacherId, requestData.fileName, requestData.fileUrl);
    } else if (action === "login") {
      result = processLogin(requestData.nip, requestData.password);
    } else if (action === "addUser") {
      result = addUserToSheet(requestData.userData);
    } else if (action === "updateUser") {
      result = updateUserInSheet(requestData.userData);
    } else if (action === "deleteUser") {
      result = deleteUserFromSheet(requestData.nip);
    } else if (action === "uploadProposal") {
      result = uploadProposalToDrive(requestData.dataObj, requestData.userNip);
    } else if (action === "deleteProposal") {
      result = deleteProposalFromDrive(requestData.rowIndex, requestData.userNip, requestData.fileId);
    } else if (action === "saveEvent") {
      result = saveEventToSheet(requestData.eventData);
    } else if (action === "deleteEvent") {
      result = deleteEventFromSheet(requestData.rowIndex, requestData.nama_kegiatan, requestData.file_id);
    } else if (action === "addUsulan") {
      result = addUsulanToSheet(requestData.userNip, requestData.isiUsulan);
    } else if (action === "deleteUsulan") {
      result = deleteUsulanFromSheet(requestData.rowIndex);
    } else if (action === "recordPiket") {
      result = recordPiketToSheet(requestData);
    } else if (action === "deletePiket") {
      result = deletePiketFromSheet(requestData.id, requestData.rowIndex);
    }

    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, message: err.toString() })).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

// ===== PENGATURAN SHEET "settings" & UPLOAD LOGO GOOGLE DRIVE =====
function normalizeSettingKey(rawKey) {
  if (!rawKey) return "";
  var k = String(rawKey).trim().toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_');
  
  // 1. PRIORITAS UTAMA: NIK / NIP dievaluasi LEBIH DULU agar tidak tertukar dengan nama pejabat!
  var isNikOrNip = k.indexOf("nik") !== -1 || k.indexOf("nip") !== -1;
  var isWakil = k.indexOf("wakil") !== -1 || k.indexOf("vice") !== -1 || k.indexOf("wakasek") !== -1 || k.indexOf("kurikulum") !== -1;
  var isKepala = k.indexOf("kepala") !== -1 || k.indexOf("headmaster") !== -1 || k.indexOf("kepsek") !== -1;

  if (isNikOrNip && isWakil) return "vice_headmaster_nip";
  if (isNikOrNip && isKepala) return "headmaster_nip";
  if (isNikOrNip && (k === "nik" || k === "nip" || k === "nik_wakil" || k === "nip_wakil")) return "vice_headmaster_nip";

  // 2. Evaluasi Jabatan / Title Penandatangan
  if (k.indexOf("title") !== -1 || k.indexOf("jabatan") !== -1 || k.indexOf("posisi") !== -1) return "vice_headmaster_title";

  // 3. Evaluasi Nama Pejabat
  if (isWakil) return "vice_headmaster";
  if (isKepala) return "headmaster";

  // 4. Identitas Satuan Pendidikan & Sekolah
  if (k.indexOf("school_name") !== -1 || k.indexOf("nama_sekolah") !== -1 || k === "sekolah" || k.indexOf("nama_satuan") !== -1) return "school_name";
  if (k.indexOf("foundation") !== -1 || k.indexOf("yayasan") !== -1) return "foundation_name";
  if (k.indexOf("npsn") !== -1) return "npsn";
  if (k.indexOf("address") !== -1 || k.indexOf("alamat") !== -1) return "school_address";
  if (k.indexOf("academic_year") !== -1 || k.indexOf("tahun_ajaran") !== -1 || k.indexOf("th_ajaran") !== -1 || k.indexOf("tapel") !== -1) return "academic_year";

  // 5. Logo & Folder Google Drive
  if (k.indexOf("logo_folder") !== -1 || k.indexOf("folder_logo") !== -1) return "logo_folder_id";
  if (k.indexOf("logo") !== -1) return "school_logo_url";
  if (k.indexOf("drive_folder_perangkat") !== -1 || k.indexOf("folder_perangkat") !== -1) return "drive_folder_perangkat_id";
  if (k.indexOf("drive_folder") !== -1 || k.indexOf("folder_drive") !== -1 || k.indexOf("folder_arsip") !== -1) return "drive_folder_id";

  // 6. Konfigurasi GPS Piket Penyambutan
  if (k === "piket_latitude" || k === "piket_lat") return "piket_latitude";
  if (k === "piket_longitude" || k === "piket_lng" || k === "piket_lon") return "piket_longitude";
  if (k === "piket_radius_meter" || k === "piket_radius") return "piket_radius_meter";
  if (k === "piket_location_name" || k === "piket_lokasi") return "piket_location_name";
  
  return k;
}

function normalizePiketCoord(raw, kind) {
  if (raw === undefined || raw === null) return "";
  var s = String(raw).trim().replace(/^'+/, "").replace(/\\s+/g, "");
  if (!s) return "";
  var minVal = kind === "lat" ? -90 : -180;
  var maxVal = kind === "lat" ? 90 : 180;

  function fmt(num) {
    if (!isFinite(num) || num < minVal || num > maxVal || num === 0) return "";
    return num.toFixed(6);
  }

  // Koma desimal Indonesia (contoh: "-6,369335")
  if (s.indexOf(",") !== -1 && s.indexOf(".") === -1) {
    var c1 = fmt(Number(s.replace(",", ".")));
    if (c1) return c1;
  }

  // Format titik desimal standar atau angka dalam rentang valid
  if (/^-?\\d+(?:\\.\\d+)?$/.test(s)) {
    var n = Number(s);
    if (isFinite(n) && n >= minVal && n <= maxVal) {
      return n === 0 ? "" : n.toFixed(6);
    }
  }

  // Campuran titik ribuan dan koma desimal
  if (s.indexOf(".") !== -1 && s.indexOf(",") !== -1) {
    var c2 = fmt(Number(s.replace(/\\./g, "").replace(",", ".")));
    if (c2) return c2;
  }

  // Pemulihan otomatis jika Google Sheets locale Indonesia mengubah titik menjadi ribuan
  // Contoh: "-636.933.492.728.361" -> "-6.369335", "10.684.988.906.886.900" -> "106.849889"
  var isNeg = s.charAt(0) === "-";
  var digits = s.replace(/[^0-9]/g, "");
  if (digits.length >= 6) {
    var intDigits = 1;
    if (kind === "lat") {
      if (isNeg && (digits.indexOf("10") === 0 || digits.indexOf("11") === 0)) {
        intDigits = 2;
      } else {
        intDigits = 1;
      }
    } else {
      if (digits.charAt(0) === "1") {
        intDigits = 3;
      } else if (Number(digits.slice(0, 2)) >= 90) {
        intDigits = 2;
      } else {
        intDigits = 3;
      }
    }
    if (digits.length > intDigits) {
      var reconstructed = (isNeg ? "-" : "") + digits.slice(0, intDigits) + "." + digits.slice(intDigits);
      var c3 = fmt(Number(reconstructed));
      if (c3) return c3;
    }
  }

  return "";
}

function normalizePiketRadius(raw) {
  if (raw === undefined || raw === null) return "";
  var cleaned = String(raw).trim().replace(/^'+/, "").replace(/[^0-9.,]/g, "").replace(",", ".");
  if (!cleaned) return "";
  var n = Number(cleaned);
  if (!isFinite(n) || n <= 0) return "";
  return String(Math.max(10, Math.min(10000, Math.round(n))));
}

function getSettingsFromSheet() {
  try {
    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("settings");
    if (!sheet) {
      sheet = getOrCreateSheet("settings");
    }

    var data = sheet.getDataRange().getValues();
    var settings = {
      school_name: "${schoolName.trim() || 'SMPIT Pondok Duta'}",
      foundation_name: "${foundationName.trim() || 'Yayasan Perguruan Islam Pondok Duta'}",
      npsn: "${npsn.trim() || '20276180'}",
      school_address: "${schoolAddress.trim() || 'Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat'}",
      academic_year: "${academicYear.trim() || '2026/2027'}",
      headmaster: "${headmaster.trim() || 'Abu Haripin, M.Pd'}",
      headmaster_nip: "${headmasterNip.trim() || '03.13.01.13'}",
      headmaster_nik: "${headmasterNip.trim() || '03.13.01.13'}",
      vice_headmaster: "${viceHeadmaster.trim() || 'Nilam Cahya, S.Pd'}",
      vice_headmaster_nip: "${viceHeadmasterNip.trim() || '03.18.10.49'}",
      vice_headmaster_nik: "${viceHeadmasterNip.trim() || '03.18.10.49'}",
      vice_headmaster_title: "${viceHeadmasterTitle.trim() || 'Tim Kurikulum'}",
      school_logo_url: "${schoolLogoUrl.trim() || ''}",
      logo_folder_id: "${logoFolderId.trim() || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'}"
    };

    if (data.length === 0 || (data.length === 1 && !data[0][0])) {
      saveSettingsToSheet(settings);
      return settings;
    }

    // A. Deteksi format tabel horizontal (Baris 1 = Kolom Header, Baris 2 = Nilai Data)
    var isHorizontal = false;
    if (data.length >= 2) {
      var headerMatches = 0;
      for (var c = 0; c < data[0].length; c++) {
        var kCheck = normalizeSettingKey(data[0][c]);
        if (kCheck && ["headmaster", "headmaster_nip", "vice_headmaster", "vice_headmaster_nip", "school_name", "npsn"].indexOf(kCheck) !== -1) {
          headerMatches++;
        }
      }
      if (headerMatches >= 2) {
        isHorizontal = true;
        for (var c = 0; c < data[0].length; c++) {
          var hKey = normalizeSettingKey(data[0][c]);
          var hVal = data[1][c];
          if (hKey && hVal !== undefined && hVal !== null && String(hVal).trim() !== "") {
            var hClean = String(hVal).trim();
            if (hKey === "piket_latitude") hClean = normalizePiketCoord(hVal, "lat");
            if (hKey === "piket_longitude") hClean = normalizePiketCoord(hVal, "lng");
            if (hKey === "piket_radius_meter") hClean = normalizePiketRadius(hVal);
            if (hClean !== "") {
              settings[hKey] = hClean;
              if (hKey === "vice_headmaster_nip") settings["vice_headmaster_nik"] = hClean;
              if (hKey === "headmaster_nip") settings["headmaster_nik"] = hClean;
            }
          }
        }
      }
    }

    // B. Format baris Key-Value vertikal (Kolom A = Key, Kolom B = Value)
    if (!isHorizontal) {
      for (var i = 0; i < data.length; i++) {
        var row = data[i];
        if (!row || row.length === 0) continue;
        
        var rawKey = String(row[0] || "").trim();
        var rawVal = row[1];

        // Jika kolom 0 adalah nomor urut (1, 2, 3), coba kolom 1 sebagai key dan kolom 2 sebagai value
        if (/^\\d+$/.test(rawKey) && row.length >= 3 && row[1]) {
          rawKey = String(row[1]).trim();
          rawVal = row[2];
        }

        if (!rawKey) continue;
        var normKey = normalizeSettingKey(rawKey);
        if (normKey && rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== "") {
          var vClean = String(rawVal).trim();
          if (normKey === "piket_latitude") vClean = normalizePiketCoord(rawVal, "lat");
          if (normKey === "piket_longitude") vClean = normalizePiketCoord(rawVal, "lng");
          if (normKey === "piket_radius_meter") vClean = normalizePiketRadius(rawVal);
          if (vClean !== "") {
            settings[normKey] = vClean;
            if (normKey === "vice_headmaster_nip") settings["vice_headmaster_nik"] = vClean;
            if (normKey === "headmaster_nip") settings["headmaster_nik"] = vClean;
          }
        }
      }
    }

    return settings;
  } catch (err) {
    Logger.log("Error getSettingsFromSheet: " + err.toString());
    return {
      school_name: "SMPIT Pondok Duta",
      headmaster: "Abu Haripin, M.Pd",
      headmaster_nip: "03.13.01.13",
      headmaster_nik: "03.13.01.13",
      vice_headmaster: "Nilam Cahya, S.Pd",
      vice_headmaster_nip: "03.18.10.49",
      vice_headmaster_nik: "03.18.10.49",
      vice_headmaster_title: "Tim Kurikulum",
      logo_folder_id: "1tFn4GYU5d231gJgqXSphAAGlyueOkljJ"
    };
  }
}

function saveSettingsToSheet(settingsData) {
  try {
    if (!settingsData || typeof settingsData !== "object") {
      return { success: false, message: "Data pengaturan tidak valid." };
    }

    var ss = getSpreadsheet();
    var sheet = ss.getSheetByName("settings");
    if (!sheet) {
      sheet = ss.insertSheet("settings");
    }

    var lastRow = sheet.getLastRow();
    if (lastRow === 0) {
      sheet.appendRow(["Pengaturan (Key)", "Nilai (Value)", "Keterangan"]);
      sheet.getRange("A1:C1").setFontWeight("bold").setBackground("#e2e8f0");
    }

    var currentData = sheet.getDataRange().getValues();
    var existingRowMap = {};
    for (var r = 1; r < currentData.length; r++) {
      var k = normalizeSettingKey(String(currentData[r][0] || "").trim());
      if (k) existingRowMap[k] = r + 1;
    }

    var descriptions = {
      school_name: "Nama Satuan Pendidikan",
      foundation_name: "Nama Yayasan (Kop Surat Baris 1)",
      npsn: "Nomor Pokok Sekolah Nasional",
      school_address: "Alamat Lengkap Satuan Pendidikan",
      academic_year: "Tahun Ajaran Aktif",
      headmaster: "Nama Lengkap & Gelar Kepala Sekolah (Tanda Tangan Kiri)",
      headmaster_nip: "NIK / NIP Kepala Sekolah",
      vice_headmaster: "Nama Lengkap & Gelar Wakil Kepala Sekolah (Tanda Tangan Kanan)",
      vice_headmaster_nip: "NIK / NIP Wakil Kepala Sekolah",
      vice_headmaster_title: "Jabatan Penandatangan Kanan",
      school_logo_url: "URL Gambar Logo Sekolah (Google Drive / Online)",
      logo_folder_id: "ID Folder Google Drive Tempat Logo Disimpan",
      piket_location_name: "Nama Titik Lokasi Piket Penyambutan",
      piket_latitude: "Latitude Titik Koordinat Piket Penyambutan",
      piket_longitude: "Longitude Titik Koordinat Piket Penyambutan",
      piket_radius_meter: "Radius Jarak Melingkar Kehadiran Piket (Meter)"
    };

    var savedData = {};
    var keys = Object.keys(settingsData);
    for (var j = 0; j < keys.length; j++) {
      var origKey = keys[j];
      var keyNorm = normalizeSettingKey(origKey);
      var val = settingsData[origKey];
      if (val === undefined || val === null) continue;
      val = String(val).trim();

      var isCoordKey = keyNorm === "piket_latitude" || keyNorm === "piket_longitude";
      if (keyNorm === "piket_latitude") {
        var normLat = normalizePiketCoord(val, "lat");
        if (normLat) val = normLat;
      } else if (keyNorm === "piket_longitude") {
        var normLng = normalizePiketCoord(val, "lng");
        if (normLng) val = normLng;
      } else if (keyNorm === "piket_radius_meter") {
        var normRad = normalizePiketRadius(val);
        if (normRad) val = normRad;
      }

      savedData[origKey] = val;

      var targetRow = existingRowMap[keyNorm];
      if (targetRow) {
        var existingCell = sheet.getRange(targetRow, 2);
        if (isCoordKey) {
          // Format teks polos '@' SEBELUM setValue agar locale Indonesia tidak mengubah titik desimal jadi ribuan
          existingCell.setNumberFormat("@");
          existingCell.setValue(val);
        } else if (keyNorm === "piket_radius_meter") {
          existingCell.setNumberFormat("0");
          existingCell.setValue(Number(val) || 50);
        } else {
          existingCell.setValue(val);
        }
      } else {
        var desc = descriptions[keyNorm] || "";
        var newRow = sheet.getLastRow() + 1;
        sheet.getRange(newRow, 1).setValue(origKey);
        var newValCell = sheet.getRange(newRow, 2);
        if (isCoordKey) {
          newValCell.setNumberFormat("@");
          newValCell.setValue(val);
        } else if (keyNorm === "piket_radius_meter") {
          newValCell.setNumberFormat("0");
          newValCell.setValue(Number(val) || 50);
        } else {
          newValCell.setValue(val);
        }
        sheet.getRange(newRow, 3).setValue(desc);
        existingRowMap[keyNorm] = newRow;
      }
    }

    SpreadsheetApp.flush();

    return {
      success: true,
      message: "Data profil pimpinan, penandatangan, dan logo berhasil disimpan di database sheet 'settings'!",
      data: savedData
    };
  } catch (err) {
    Logger.log("Error saveSettingsToSheet: " + err.toString());
    return { success: false, message: "Gagal menyimpan ke sheet 'settings': " + err.toString() };
  }
}

function uploadLogoToDrive(fileData, targetFolderId) {
  try {
    if (!fileData || !fileData.data) {
      return { success: false, message: "Data gambar logo kosong atau tidak terbaca." };
    }

    var folderId = (targetFolderId || "1tFn4GYU5d231gJgqXSphAAGlyueOkljJ").toString().trim();
    var folder = null;

    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (eFolder) {
      Logger.log("Drive folder ID tidak ditemukan, fallback ke root: " + eFolder.toString());
      try {
        folder = DriveApp.getRootFolder();
      } catch (eRoot) {
        folder = null;
      }
    }

    var rawData = fileData.data;
    var contentType = "image/png";
    var base64String = rawData;

    if (rawData.indexOf(";base64,") !== -1) {
      var parts = rawData.split(";base64,");
      contentType = parts[0].replace("data:", "") || "image/png";
      base64String = parts[1];
    }

    var decodedBytes = Utilities.base64Decode(base64String);
    var originalName = fileData.name || "logo_sekolah.png";
    var ext = ".png";
    if (originalName.lastIndexOf(".") !== -1) {
      ext = originalName.substring(originalName.lastIndexOf("."));
    }
    var cleanFileName = "Logo_SMPIT_Pondok_Duta_" + Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyyMMdd_HHmmss") + ext;
    var blob = Utilities.newBlob(decodedBytes, contentType, cleanFileName);

    var file = folder ? folder.createFile(blob) : DriveApp.createFile(blob);

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (eShare) {
      Logger.log("Notice sharing: " + eShare.toString());
    }

    var fileId = file.getId();
    var directLogoUrl = "https://lh3.googleusercontent.com/d/" + fileId;
    var driveViewUrl = file.getUrl();

    // Simpan langsung ke sheet "settings"
    saveSettingsToSheet({
      school_logo_url: directLogoUrl,
      logo_folder_id: folderId
    });

    return {
      success: true,
      fileId: fileId,
      fileUrl: directLogoUrl,
      driveUrl: driveViewUrl,
      fileName: cleanFileName,
      folderId: folderId,
      message: "Logo berhasil disimpan di Google Drive (Folder: " + folderId + ") & database sheet 'settings'!"
    };
  } catch (err) {
    Logger.log("Error uploadLogoToDrive: " + err.toString());
    return { success: false, message: "Gagal mengunggah logo ke Google Drive: " + err.toString() };
  }
}

// User CRUD Helpers
function processLogin(nip, password) {
  const users = getUsersFromSheet();
  const cleanNip = String(nip || "").trim();
  const cleanPass = String(password || "").trim();

  if (!cleanNip || !cleanPass) {
    return { success: false, message: "NIK / NIP dan Password wajib diisi!" };
  }

  // Hanya mencocokkan akun dan password yang terdaftar persis di sheet "user"
  const found = users.find(u => String(u.nip || "").trim().toLowerCase() === cleanNip.toLowerCase() && String(u.password || "").trim() === cleanPass);
  if (found) {
    return { success: true, user: found };
  }
  return { success: false, message: "NIK / NIP atau Password tidak cocok dengan database user!" };
}

function addUserToSheet(user) {
  const sheet = getOrCreateSheet("user");
  sheet.appendRow([user.nama, user.nip, user.mapel, user.role || "Guru", user.password || "guru123"]);
  return { success: true, message: "Guru berhasil ditambahkan ke sheet user." };
}

function updateUserInSheet(user) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName("user") || ss.getSheetByName("DataGuru");
  if (!sheet) return { success: false, message: "Sheet user tidak ditemukan." };
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).trim() === String(user.nip).trim()) {
      sheet.getRange(i + 1, 1).setValue(user.nama);
      sheet.getRange(i + 1, 3).setValue(user.mapel);
      sheet.getRange(i + 1, 4).setValue(user.role || "Guru");
      if (user.password) sheet.getRange(i + 1, 5).setValue(user.password);
      return { success: true, message: "Data guru berhasil diperbarui." };
    }
  }
  return { success: false, message: "Guru dengan NIK " + user.nip + " tidak ditemukan." };
}

function deleteUserFromSheet(nip) {
  const ss = getSpreadsheet();
  let sheet = ss.getSheetByName("user") || ss.getSheetByName("DataGuru");
  if (!sheet) return { success: false, message: "Sheet user tidak ditemukan." };
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]).trim() === String(nip).trim()) {
      sheet.deleteRow(i + 1);
      return { success: true, message: "Guru berhasil dihapus dari sheet user." };
    }
  }
  return { success: false, message: "Guru tidak ditemukan." };
}

function addUsulanToSheet(userNip, isiUsulan) {
  const users = getUsersFromSheet();
  const found = users.find(u => u.nip === String(userNip).trim()) || { nama: userNip, mapel: "-" };
  const sheet = getOrCreateSheet("usulan_guru");
  const tgl = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");

  // Cari baris kosong berikutnya berdasarkan kolom A-E saja agar tidak tergeser/bentrok dengan rumus kolom F (SIPOSE)
  const lastRow = Math.max(sheet.getLastRow(), 1);
  const valuesAE = sheet.getRange(1, 1, lastRow, 5).getValues();
  let nextRow = 2;
  for (let i = valuesAE.length - 1; i >= 1; i--) {
    const hasData = valuesAE[i].some(cell => String(cell === null || cell === undefined ? "" : cell).trim() !== "");
    if (hasData) {
      nextRow = i + 2;
      break;
    }
  }

  // Hanya tulis kolom A-E. Kolom F (Status) TIDAK diisi agar tidak menimpa rumus otomatis dari SIPOSE.
  sheet.getRange(nextRow, 1, 1, 5).setValues([[found.nama, userNip, found.mapel, tgl, isiUsulan]]);
  SpreadsheetApp.flush();
  const currentStatus = sheet.getMaxColumns() >= 6
    ? normalizeUsulanStatus(sheet.getRange(nextRow, 6).getDisplayValue())
    : "";
  return {
    success: true,
    message: "Usulan berhasil disimpan.",
    rowIndex: nextRow,
    tanggal: tgl,
    status: currentStatus
  };
}

function isUsulanStatusLocked(rawStatus) {
  const s = normalizeUsulanStatus(rawStatus).toLowerCase();
  if (!s) return false;
  if (s.indexOf("belum diproses") !== -1 || s.indexOf("belum proses") !== -1) return false;
  return (
    s.indexOf("diterima") !== -1 ||
    s.indexOf("proses") !== -1 ||
    s.indexOf("ditolak") !== -1 ||
    s.indexOf("pending") !== -1
  );
}

function deleteUsulanFromSheet(rowIndex) {
  const sheet = getOrCreateSheet("usulan_guru");
  if (rowIndex > 1 && rowIndex <= sheet.getLastRow()) {
    if (sheet.getMaxColumns() >= 6) {
      const colCount = Math.min(Math.max(sheet.getLastColumn(), 6), sheet.getMaxColumns());
      const headers = sheet.getRange(1, 1, 1, colCount).getValues()[0]
        .map(h => String(h === null || h === undefined ? "" : h).trim().toLowerCase());
      let statusColIdx = headers.findIndex(h => h === "status");
      if (statusColIdx < 5) {
        statusColIdx = headers.findIndex(h => h.indexOf("status") !== -1);
      }
      if (statusColIdx < 5) statusColIdx = 5;
      const currentStatus = normalizeUsulanStatus(sheet.getRange(rowIndex, statusColIdx + 1).getDisplayValue());
      if (isUsulanStatusLocked(currentStatus)) {
        return {
          success: false,
          locked: true,
          status: currentStatus,
          message: 'Usulan dengan status "' + currentStatus + '" tidak dapat dihapus.'
        };
      }
    }
    sheet.deleteRow(rowIndex);
    return { success: true, message: "Usulan berhasil dihapus." };
  }
  return { success: false, message: "Baris usulan tidak valid." };
}

// ===== PIKET PENYAMBUTAN GURU (SHEET "Piket") =====
function getIndonesianDayName(dateObj) {
  const days = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
  const isoDay = Number(Utilities.formatDate(dateObj, "Asia/Jakarta", "u"));
  if (isoDay === 7) return "Minggu";
  return days[isoDay] || "Senin";
}

function getServerTimePayload() {
  const now = new Date();
  return {
    success: true,
    epochMs: now.getTime(),
    iso: now.toISOString(),
    dateYmd: Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd"),
    timeHms: Utilities.formatDate(now, "Asia/Jakarta", "HH:mm:ss"),
    dayName: getIndonesianDayName(now),
    timeZone: "Asia/Jakarta",
    source: "Server Google (WIB)"
  };
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = function(deg) { return deg * Math.PI / 180; };
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function formatPiketDateCell(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, "Asia/Jakarta", "yyyy-MM-dd");
  }
  return String(val).trim();
}

function formatPiketTimeCell(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, "Asia/Jakarta", "HH:mm:ss");
  }
  return String(val).trim();
}

function getPiketData() {
  try {
    const sheet = getOrCreateSheet("Piket");
    if (!sheet) return [];
    const data = sheet.getDataRange().getValues();
    if (data.length <= 1) return [];

    const list = [];
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      const nama = String(row[2] === null || row[2] === undefined ? "" : row[2]).trim();
      const nip = String(row[1] === null || row[1] === undefined ? "" : row[1]).trim();
      if (!nama && !nip) continue;
      list.push({
        rowIndex: i + 1,
        id: String(row[0] || ("PKT-ROW-" + (i + 1))).trim(),
        nip: nip,
        nama: nama,
        mapel: String(row[3] || "").trim(),
        hari: String(row[4] || "").trim(),
        tanggal: formatPiketDateCell(row[5]),
        jam_kehadiran: formatPiketTimeCell(row[6]),
        latitude: (function() { var v = normalizePiketCoord(row[7], "lat"); return v ? Number(v) : ""; })(),
        longitude: (function() { var v = normalizePiketCoord(row[8], "lng"); return v ? Number(v) : ""; })(),
        jarak_meter: row[9] !== "" && row[9] !== null && row[9] !== undefined ? Number(row[9]) : "",
        akurasi_gps: row[10] !== "" && row[10] !== null && row[10] !== undefined ? Number(row[10]) : "",
        sumber_waktu: String(row[11] || "Server Google (WIB)").trim(),
        created_at: row[12] ? String(row[12]) : ""
      });
    }
    return list;
  } catch (err) {
    return [];
  }
}

function recordPiketToSheet(payload) {
  try {
    const userNip = String(payload.userNip || "").trim();
    const userNama = String(payload.userNama || userNip).trim();
    const userMapel = String(payload.userMapel || "").trim();
    const lat = Number(payload.latitude);
    const lng = Number(payload.longitude);
    const akurasi = Number(payload.akurasiGps || 0);

    if (!userNip) {
      return { success: false, message: "Identitas guru tidak ditemukan. Silakan login ulang." };
    }
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) {
      return { success: false, message: "Koordinat GPS tidak valid. Pastikan GPS HP aktif." };
    }

    const settings = getSettingsFromSheet();
    const targetLatStr = normalizePiketCoord(settings.piket_latitude, "lat");
    const targetLngStr = normalizePiketCoord(settings.piket_longitude, "lng");
    const targetLat = parseFloat(targetLatStr);
    const targetLng = parseFloat(targetLngStr);
    const maxRadius = parseFloat(normalizePiketRadius(settings.piket_radius_meter)) > 0
      ? parseFloat(normalizePiketRadius(settings.piket_radius_meter))
      : 50;

    if (!isFinite(targetLat) || !isFinite(targetLng)) {
      return {
        success: false,
        message: "Titik koordinat GPS sekolah belum diatur oleh Administrator."
      };
    }

    const distance = haversineMeters(lat, lng, targetLat, targetLng);
    if (distance > maxRadius) {
      return {
        success: false,
        outsideRadius: true,
        message: "Anda berada " + Math.round(distance) + " meter dari titik lokasi (batas maksimal " + maxRadius + " meter)."
      };
    }

    const sheet = getOrCreateSheet("Piket");
    const now = new Date();
    const tanggal = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd");
    const jam = Utilities.formatDate(now, "Asia/Jakarta", "HH:mm:ss");
    const hari = getIndonesianDayName(now);
    const createdAt = Utilities.formatDate(now, "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss") + " WIB";

    // Cegah duplikasi kehadiran di tanggal yang sama untuk guru yang sama
    const existing = sheet.getDataRange().getValues();
    for (let i = 1; i < existing.length; i++) {
      const rowNip = String(existing[i][1] || "").trim().toLowerCase();
      const rowTgl = formatPiketDateCell(existing[i][5]);
      if (rowNip === userNip.toLowerCase() && rowTgl === tanggal) {
        return {
          success: false,
          duplicate: true,
          message: "Anda sudah melakukan absensi Piket Penyambutan hari ini pada pukul " + formatPiketTimeCell(existing[i][6]) + " WIB."
        };
      }
    }

    const safeNip = userNip.replace(/[^a-zA-Z0-9]/g, "");
    const id = "PKT-" + tanggal.replace(/-/g, "") + "-" + safeNip;
    const sumberWaktu = "Server Google (WIB)";
    const latStr = lat.toFixed(6);
    const lngStr = lng.toFixed(6);
    const newRow = sheet.getLastRow() + 1;
    sheet.getRange(newRow, 1, 1, 13).setValues([[
      id, userNip, userNama, userMapel, hari, tanggal,
      jam, latStr, lngStr, distance, Math.round(akurasi), sumberWaktu, createdAt
    ]]);
    // Pastikan koordinat GPS tersimpan sebagai teks polos '@' agar locale Indonesia tidak merusak desimal
    sheet.getRange(newRow, 8, 1, 2).setNumberFormat("@").setValues([[latStr, lngStr]]);
    SpreadsheetApp.flush();

    return {
      success: true,
      message: "Kehadiran Piket Penyambutan berhasil dicatat pada pukul " + jam + " WIB.",
      data: {
        id: id,
        rowIndex: sheet.getLastRow(),
        nip: userNip,
        nama: userNama,
        mapel: userMapel,
        hari: hari,
        tanggal: tanggal,
        jam_kehadiran: jam,
        latitude: lat,
        longitude: lng,
        jarak_meter: distance,
        akurasi_gps: Math.round(akurasi),
        sumber_waktu: sumberWaktu,
        created_at: createdAt
      }
    };
  } catch (err) {
    return { success: false, message: "Gagal mencatat kehadiran piket: " + err.toString() };
  }
}

function deletePiketFromSheet(id, rowIndex) {
  try {
    const sheet = getOrCreateSheet("Piket");
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      return { success: false, message: "Data piket kosong." };
    }
    if (id) {
      const targetId = String(id).trim();
      const data = sheet.getDataRange().getValues();
      for (let i = data.length - 1; i >= 1; i--) {
        if (String(data[i][0] || "").trim() === targetId) {
          sheet.deleteRow(i + 1);
          return { success: true, message: "Data kehadiran piket berhasil dihapus." };
        }
      }
    }
    const r = Number(rowIndex || 0);
    if (r >= 2 && r <= lastRow) {
      sheet.deleteRow(r);
      return { success: true, message: "Data kehadiran piket berhasil dihapus." };
    }
    return { success: false, message: "Data kehadiran piket tidak ditemukan." };
  } catch (err) {
    return { success: false, message: "Gagal menghapus data piket: " + err.toString() };
  }
}`;

  const copyCode = () => {
    navigator.clipboard.writeText(codeGsSnippet);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const spreadsheetEditUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
  const penilaianSpreadsheetEditUrl = `https://docs.google.com/spreadsheets/d/${penilaianSpreadsheetId || PENILAIAN_SPREADSHEET_ID}/edit`;
  const eflayerSpreadsheetEditUrl = `https://docs.google.com/spreadsheets/d/${eflayerSpreadsheetId || EFLAYER_SPREADSHEET_ID}/edit`;
  const eflayerDriveParentUrl = `https://drive.google.com/drive/folders/${EFLAYER_DRIVE_PARENT_FOLDER_ID}`;

  const isPenilaianSection = activeSection === 'penilaian';
  const isEflayerSection = activeSection === 'eflayer';

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Top Banner: Unified Pengaturan Header */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-linear-to-r from-emerald-800 via-emerald-950 to-slate-950 text-white p-5 sm:p-7 shadow-xl border border-emerald-700/40">
        <div className="absolute -right-16 -top-16 w-80 h-80 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-1/3 -bottom-16 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <Settings className="w-4 h-4 shrink-0" />
              <span>Pengaturan Sistem</span>
              <span aria-hidden="true">·</span>
              <span>3 Database Terorganisir</span>
            </div>
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-white tracking-tight">
              Pengaturan Portal &amp; Integrasi Database
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 max-w-2xl leading-relaxed">
              Kelola 3 pengaturan database secara terorganisir: Website Portal, Penilaian Kinerja, dan Update Eflayer dalam satu tempat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isPenilaianSection ? (
              <>
                <a
                  href={penilaianSpreadsheetEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-purple-300 shrink-0" />
                  <span>Buka Sheet Penilaian</span>
                </a>
                <button
                  type="button"
                  onClick={handleSyncPenilaianNow}
                  disabled={syncingPenilaian}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 disabled:bg-slate-200 text-emerald-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 shrink-0 ${syncingPenilaian ? 'animate-spin' : ''}`} />
                  <span>{syncingPenilaian ? 'Menyinkronkan...' : 'Sinkronkan Penilaian'}</span>
                </button>
              </>
            ) : isEflayerSection ? (
              <>
                <a
                  href={eflayerSpreadsheetEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                  <span>Buka Sheet Eflayer</span>
                </a>
                <button
                  type="button"
                  onClick={handleSyncEflayerNow}
                  disabled={syncingEflayer}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 disabled:bg-slate-200 text-emerald-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 shrink-0 ${syncingEflayer ? 'animate-spin' : ''}`} />
                  <span>{syncingEflayer ? 'Menyinkronkan...' : 'Sinkronkan Eflayer'}</span>
                </button>
              </>
            ) : (
              <>
                <a
                  href={spreadsheetEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-semibold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  <span>Buka Sheet Portal</span>
                </a>
                <button
                  type="button"
                  onClick={handleSyncNow}
                  disabled={isSyncing}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-emerald-50 disabled:bg-slate-200 text-emerald-950 font-bold text-xs flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronisasi Portal'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {syncFeedback && (
        <div
          className={`p-4 rounded-2xl text-xs font-semibold flex items-center gap-2.5 animate-in fade-in ${
            syncFeedback.success
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {syncFeedback.success ? (
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{syncFeedback.msg}</span>
        </div>
      )}

      {/* 3 ORGANIZED DATABASE SETTINGS GROUPS: WEBSITE PORTAL, PENILAIAN KINERJA, UPDATE EFLAYER */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        {/* Group 1: Website Portal */}
        <div className="space-y-2.5 pb-4 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-blue-900">1. Website Portal</span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <span className="text-slate-500">Profil Kop Laporan, Spreadsheet Utama, Drive, &amp; PWA</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveSection('pimpinan')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeSection === 'pimpinan'
                  ? 'bg-white text-indigo-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Profil Pimpinan &amp; Logo</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('spreadsheet')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeSection === 'spreadsheet'
                  ? 'bg-white text-blue-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Spreadsheet &amp; Drive Portal</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('code')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeSection === 'code'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Skrip Code.gs Portal</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('install')}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer ${
                activeSection === 'install'
                  ? 'bg-white text-indigo-900 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Download className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Instalasi Chrome (PWA)</span>
            </button>
          </div>
        </div>

        {/* Group 2 & Group 3 side-by-side */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-0 md:divide-x md:divide-slate-200">
          {/* Group 2: Penilaian Kinerja */}
          <div className="md:pr-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-purple-900">2. Penilaian Kinerja</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500">Database &amp; Web API GAS Penilaian</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-purple-50/80 rounded-xl border border-purple-100">
              <button
                type="button"
                onClick={() => setActiveSection('penilaian')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer w-full sm:w-auto justify-center sm:justify-start ${
                  activeSection === 'penilaian'
                    ? 'bg-white text-purple-900 shadow-xs border border-purple-200'
                    : 'text-purple-800 hover:bg-white/70'
                }`}
              >
                <Award className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                <span>GAS &amp; Spreadsheet Penilaian</span>
              </button>
            </div>
          </div>

          {/* Group 3: Update Eflayer */}
          <div className="md:pl-5 space-y-2.5 pt-3 md:pt-0 border-t md:border-t-0 border-slate-200">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-fuchsia-900">3. Update Eflayer</span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="text-slate-500">Database, Drive Bukti, &amp; Web API GAS Eflayer</span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-fuchsia-50/80 rounded-xl border border-fuchsia-100">
              <button
                type="button"
                onClick={() => setActiveSection('eflayer')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg font-semibold text-xs whitespace-nowrap shrink-0 transition cursor-pointer w-full sm:w-auto justify-center sm:justify-start ${
                  activeSection === 'eflayer'
                    ? 'bg-white text-fuchsia-900 shadow-xs border border-fuchsia-200'
                    : 'text-fuchsia-800 hover:bg-white/70'
                }`}
              >
                <Share2 className="w-3.5 h-3.5 text-fuchsia-600 shrink-0" />
                <span>GAS &amp; Spreadsheet Update Eflayer</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* TAB 1: PROFIL PIMPINAN, LOGO SEKOLAH & PENANDATANGAN LAPORAN (REVISI UTAMA) */}
      {activeSection === 'pimpinan' && (
        <div className="bg-white p-6 lg:p-8 rounded-3xl border border-slate-200/90 shadow-xs space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base text-slate-900">
                  Profil Pimpinan Sekolah, Penandatangan & Pergantian Logo
                </h3>
                <p className="text-xs text-slate-500">
                  Pengisian nama Kepala Sekolah, Wakil Kepala Sekolah (Tim Kurikulum), dan Logo Sekolah yang otomatis tersinkron ke Lembar Laporan Unduh PDF
                </p>
              </div>
            </div>

            {identitySaved && (
              <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 animate-in fade-in">
                <CheckCircle className="w-4 h-4 text-emerald-600" />
                <span>Tersimpan & Tersinkron ke Laporan!</span>
              </span>
            )}
          </div>

          <form onSubmit={handleSaveAllConfig} className="space-y-6 text-xs">
            {/* 1. MENU PERGANTIAN LOGO SEKOLAH */}
            <div className="p-5 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-indigo-950 font-black uppercase tracking-wider text-[11px]">
                  <ImageIcon className="w-4 h-4 text-indigo-600" />
                  <span>Menu Pergantian Logo Sekolah (Sinkron ke Kop Laporan & Navigasi)</span>
                </div>
                {schoolLogoUrl ? (
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                    Logo Aktif Terpasang
                  </span>
                ) : (
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-200 px-2.5 py-0.5 rounded-full">
                    Gunakan Lambang Standar
                  </span>
                )}
              </div>

              {logoError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{logoError}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                {/* Logo Preview Box */}
                <div className="w-28 h-28 rounded-2xl bg-white border-2 border-dashed border-indigo-200 flex items-center justify-center p-2 shrink-0 shadow-2xs">
                  {schoolLogoUrl ? (
                    <img
                      src={schoolLogoUrl}
                      alt="Logo Sekolah"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-slate-400">
                      <GraduationCap className="w-10 h-10 mx-auto mb-1 text-slate-400" />
                      <span className="text-[9px] font-bold block">Tanpa Logo</span>
                    </div>
                  )}
                </div>

                {/* Actions & URL Input */}
                <div className="flex-1 space-y-3">
                  <div className="p-2.5 rounded-xl bg-indigo-50/80 border border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5 text-indigo-950 font-semibold">
                      <FolderOpen className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <span>Folder Google Drive Logo:</span>
                      <code className="bg-white px-2 py-0.5 rounded border border-indigo-200 text-indigo-700 font-mono text-[10px]">
                        {logoFolderId || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'}
                      </code>
                    </div>
                    <a
                      href={`https://drive.google.com/drive/folders/${logoFolderId || '1tFn4GYU5d231gJgqXSphAAGlyueOkljJ'}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-indigo-700 hover:text-indigo-900 font-bold hover:underline inline-flex items-center gap-1"
                    >
                      <span>Buka Folder Drive</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleLogoUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingLogo}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white font-bold text-xs flex items-center gap-2 shadow-xs transition cursor-pointer"
                    >
                      {isUploadingLogo ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Mengunggah Logo ke Drive &amp; Sheet settings...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-4 h-4" />
                          <span>Unggah File Logo Baru (PNG/JPG/SVG)</span>
                        </>
                      )}
                    </button>

                    {schoolLogoUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="px-3 py-2.5 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Hapus Logo</span>
                      </button>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                      Atau Tempel Tautan URL Gambar Logo Online:
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={logoUrlInput}
                        onChange={(e) => setLogoUrlInput(e.target.value)}
                        placeholder="https://domain-sekolah.sch.id/logo.png atau link Drive"
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-indigo-600 outline-none bg-white"
                      />
                      <button
                        type="button"
                        onClick={handleApplyLogoUrl}
                        className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-xl font-bold text-[11px] transition cursor-pointer"
                      >
                        Terapkan URL
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    * Berkas logo otomatis diunggah ke Google Drive (Folder <code>1tFn4GYU5d231gJgqXSphAAGlyueOkljJ</code>) dan link gambar disimpan di database sheet <code>settings</code> sehingga otomatis tersinkron dan tampil di semua perangkat lain &amp; lembar unduh PDF.
                  </p>
                </div>
              </div>
            </div>

            {/* 2. KOTAK PENGISIAN KEPALA SEKOLAH & WAKIL KEPALA SEKOLAH */}
            <div>
              <h4 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider mb-4 flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600" />
                <span>Kotak Pengisian Pimpinan & Penandatangan Laporan (Sinkron ke Laporan)</span>
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Kotak Pengisian Kepala Sekolah */}
                <div className="p-5 rounded-2xl bg-blue-50/70 border border-blue-200/80 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-blue-900 block text-xs">
                      1. Kepala Sekolah (Mengetahui di Laporan Kiri)
                    </span>
                    <span className="text-[10px] font-bold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">
                      Tanda Tangan Kiri
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      Nama Lengkap & Gelar Kepala Sekolah:
                    </label>
                    <input
                      type="text"
                      value={headmaster}
                      onChange={(e) => setHeadmaster(e.target.value)}
                      placeholder="Abu Haripin, M.Pd"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900 focus:border-blue-600 outline-none"
                      required
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Akan tercetak di lembar laporan: &ldquo;Mengetahui, Kepala Sekolah&rdquo;
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      NIK Kepala Sekolah:
                    </label>
                    <input
                      type="text"
                      value={headmasterNip}
                      onChange={(e) => setHeadmasterNip(e.target.value)}
                      placeholder="03.13.01.13"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 focus:border-blue-600 outline-none"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Tercetak di bawah garis nama Kepala Sekolah (NIK)
                    </span>
                  </div>
                </div>

                {/* Kotak Pengisian Wakil Kepala Sekolah / Tim Kurikulum */}
                <div className="p-5 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-indigo-900 block text-xs">
                      2. Wakil Kepala Sekolah / Tim Kurikulum
                    </span>
                    <span className="text-[10px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                      Tanda Tangan Kanan
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      Nama Lengkap & Gelar Wakil Kepala Sekolah:
                    </label>
                    <input
                      type="text"
                      value={viceHeadmaster}
                      onChange={(e) => setViceHeadmaster(e.target.value)}
                      placeholder="Nilam Cahya, S.Pd"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900 focus:border-indigo-600 outline-none"
                      required
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Akan tercetak di lembar laporan sebelah kanan
                    </span>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      NIK Wakil Kepala Sekolah:
                    </label>
                    <input
                      type="text"
                      value={viceHeadmasterNip}
                      onChange={(e) => setViceHeadmasterNip(e.target.value)}
                      placeholder="03.18.10.49"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-900 focus:border-indigo-600 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-1 text-[11px]">
                      Jabatan Penandatangan:
                    </label>
                    <input
                      type="text"
                      value={viceHeadmasterTitle}
                      onChange={(e) => setViceHeadmasterTitle(e.target.value)}
                      placeholder="Tim Kurikulum"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-slate-900 focus:border-indigo-600 outline-none"
                    />
                    <span className="text-[10px] text-slate-500 mt-1 block">
                      Sesuai revisi: gunakan &ldquo;Tim Kurikulum&rdquo; (bukan Tim Kurikulum & Administrasi)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. IDENTITAS LEMBAGA, YAYASAN & NPSN */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nama Yayasan (Kop Baris 1)
                </label>
                <input
                  type="text"
                  value={foundationName}
                  onChange={(e) => setFoundationName(e.target.value)}
                  placeholder="Yayasan Perguruan Islam Pondok Duta"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:border-indigo-600 outline-none"
                  required
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Sesuai revisi: &ldquo;Yayasan Perguruan Islam Pondok Duta&rdquo;
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nomor Pokok Sekolah Nasional (NPSN)
                </label>
                <input
                  type="text"
                  value={npsn}
                  onChange={(e) => setNpsn(e.target.value)}
                  placeholder="20276180"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-xs focus:border-indigo-600 outline-none"
                  required
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Sesuai revisi: NPSN resmi 20276180
                </span>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Nama Satuan Pendidikan / Sekolah
                </label>
                <input
                  type="text"
                  value={schoolName}
                  onChange={(e) => setSchoolName(e.target.value)}
                  placeholder="SMPIT Pondok Duta"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:border-indigo-600 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Tahun Ajaran Aktif
                </label>
                <input
                  type="text"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  placeholder="2026/2027"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:border-indigo-600 outline-none"
                  required
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-slate-700 mb-1">
                  Alamat Lengkap Sekolah
                </label>
                <input
                  type="text"
                  value={schoolAddress}
                  onChange={(e) => setSchoolAddress(e.target.value)}
                  placeholder="Jl. Duta Plaza No. 1, Cimanggis, Depok, Jawa Barat"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-semibold focus:border-indigo-600 outline-none"
                />
              </div>
            </div>

            {/* 4. TOMBOL SIMPAN & NAVIGASI KE LAPORAN CETAK */}
            <div className="pt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-t border-slate-100">
              {onOpenReportPrint && (
                <button
                  type="button"
                  onClick={onOpenReportPrint}
                  className="px-5 py-2.5 rounded-xl border border-indigo-200 hover:bg-indigo-50 text-indigo-700 font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Buka Lembar Unduh Laporan (PDF)</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}

              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={handleFetchSettingsFromSheet}
                  disabled={isSyncing}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 hover:bg-slate-100 disabled:opacity-50 text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                  title="Tarik data profil pimpinan dan logo langsung dari sheet 'settings' Google Spreadsheet"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-slate-600 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menarik...' : 'Tarik dari Sheet "settings"'}</span>
                </button>

                {identitySaved && (
                  <span className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-4 h-4" /> Tersimpan ke Sheet "settings"!
                  </span>
                )}

                <button
                  type="submit"
                  disabled={isSavingSettings}
                  className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded-xl font-bold flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 transition cursor-pointer"
                >
                  {isSavingSettings ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Menyimpan ke Sheet "settings"...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Simpan &amp; Sinkronisasi ke Laporan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: PENGATURAN KONEKSI SPREADSHEET & DRIVE */}
      {activeSection === 'spreadsheet' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Kolom Struktur Sheet */}
          <div className="lg:col-span-2 bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <Table className="w-4 h-4 text-emerald-600" />
              <span>Struktur Sheet & Kolom di Spreadsheet Anda</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1">
                <span className="font-extrabold text-indigo-900 block">Sheet &ldquo;PerangkatPembelajaran&rdquo;</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: ID | B: Teacher ID | C: Doc Type | D: Semester | E: Kelas | F: Status | G: File Name | H: Upload Date | I: Academic Year | J: File URL
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1">
                <span className="font-extrabold text-blue-900 block">Sheet &ldquo;user&rdquo;</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: Nama | B: NIK / NIP | C: Mapel | D: Role | E: Password
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1">
                <span className="font-extrabold text-sky-900 block">Sheet &ldquo;event&rdquo;</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: tanggal_awal_kegiatan | B: tanggal_akhir_kegiatan | C: nama_kegiatan | D: penanggung_jawab | E: proposal | F: file_id
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-1">
                <span className="font-extrabold text-amber-900 block">Sheet &ldquo;usulan_guru&rdquo;</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: Nama | B: NIK / NIP | C: Mapel | D: Tanggal_Usulan | E: Isi_Usulan | F: Status | G: Tanggapan | H: Ditanggapi_Oleh | I: Tanggal_Tanggapan
                </p>
                <p className="text-[10px] text-amber-800 font-medium mt-0.5">
                  Portal hanya menulis kolom A&ndash;E dan hanya membaca kolom F&ndash;I tanpa mengisinya agar rumus status &amp; tanggapan dari SIPOSE tetap aman.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-teal-50 border border-slate-200/90 space-y-1">
                <span className="font-extrabold text-teal-900 block">Sheet &ldquo;Academic Year&rdquo;</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: No | B: Academic Year | C: Folder ID (Lampiran) | D: Folder Perangkat (Perangkat Pembelajaran)
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-200/90 space-y-1">
                <span className="font-extrabold text-indigo-900 block">Sheet &ldquo;settings&rdquo; (Profil &amp; Logo)</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: Pengaturan (Key) | B: Nilai (Value) | C: Keterangan
                </p>
                <p className="text-[10px] text-indigo-700 font-medium mt-0.5">
                  Menyimpan otomatis profil pimpinan, penandatangan, tautan logo Google Drive, serta titik koordinat &amp; radius Piket.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/90 space-y-1">
                <span className="font-extrabold text-emerald-900 block">Sheet &ldquo;Piket&rdquo; (Piket Penyambutan)</span>
                <p className="text-[11px] text-slate-600 leading-relaxed font-mono">
                  Kolom: A: ID | B: NIP | C: Nama_Guru | D: Mapel | E: Hari | F: Tanggal | G: Jam_Kehadiran | H: Latitude | I: Longitude | J: Jarak_Meter | K: Akurasi_GPS | L: Sumber_Waktu | M: Created_At
                </p>
                <p className="text-[10px] text-emerald-800 font-medium mt-0.5">
                  Waktu kehadiran dihitung otomatis oleh server internet (WIB) dan dibatasi radius melingkar GPS dari koordinat sekolah.
                </p>
              </div>
            </div>
          </div>

          {/* Form Pengaturan Spreadsheet & Drive Portal Guru */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200/80 shadow-xs space-y-4">
            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <Sliders className="w-4 h-4 text-blue-600" />
              <span>Spreadsheet &amp; Drive Portal Guru</span>
            </h3>

            <form onSubmit={handleSaveAllConfig} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ID Google Spreadsheet
                </label>
                <input
                  type="text"
                  value={spreadsheetId}
                  onChange={(e) => setSpreadsheetId(e.target.value)}
                  placeholder="1fmApuBRDQ2cNFEqtsj9g169WvwoccXjZJSEBLtftKwc"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-blue-600 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Web App URL (Google Apps Script)
                </label>
                <input
                  type="text"
                  value={appsScriptUrl}
                  onChange={(e) => setAppsScriptUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-blue-600 outline-none"
                  required
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Folder ID Google Drive (Logo Sekolah)
                  </label>
                  {logoFolderId && (
                    <a
                      href={`https://drive.google.com/drive/folders/${logoFolderId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Buka Drive
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={logoFolderId}
                  onChange={(e) => setLogoFolderId(e.target.value)}
                  placeholder="1tFn4GYU5d231gJgqXSphAAGlyueOkljJ"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-indigo-600 outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Folder ID Google Drive (Lampiran / Agenda)
                  </label>
                  {driveFolderId && (
                    <a
                      href={`https://drive.google.com/drive/folders/${driveFolderId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-blue-600 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Buka Drive
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={driveFolderId}
                  onChange={(e) => setDriveFolderId(e.target.value)}
                  placeholder="1iW9MXmYQDE7hGZOM8z0JJpQ_QQGcenwS"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-blue-600 outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Folder ID Google Drive (Perangkat Pembelajaran)
                  </label>
                  {driveFolderPerangkatId && (
                    <a
                      href={`https://drive.google.com/drive/folders/${driveFolderPerangkatId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-indigo-600 hover:underline flex items-center gap-1 font-semibold"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Buka Drive
                    </a>
                  )}
                </div>
                <input
                  type="text"
                  value={driveFolderPerangkatId}
                  onChange={(e) => setDriveFolderPerangkatId(e.target.value)}
                  placeholder="1sgMfoLIvjrjRbBO6__inK2ZQ4d7XrJcp"
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 font-mono text-[11px] focus:border-blue-600 outline-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-between">
                {configSaved ? (
                  <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                    <CheckCircle className="w-3.5 h-3.5" /> Tersimpan!
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Sinkron otomatis</span>
                )}

                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Konfigurasi</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: CODE.GS VIEWER */}
      {activeSection === 'code' && (
        <div className="bg-slate-900 text-white p-7 rounded-3xl shadow-xl border border-slate-800 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/10 text-emerald-400">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-base text-white">
                Skrip Backend Google Apps Script (Code.gs)
              </h3>
              <p className="text-xs text-slate-400">
                Skrip ini bertindak sebagai jembatan pembaca dan penulis ke spreadsheet Anda
              </p>
            </div>
          </div>

          <button
            onClick={copyCode}
            className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition self-start sm:self-auto"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'Tersalin!' : 'Salin Code.gs'}</span>
          </button>
        </div>

        {/* Notice of new capabilities */}
        <div className="p-4 bg-emerald-950/60 rounded-2xl border border-emerald-500/40 text-xs text-emerald-200 space-y-1">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <CheckCircle className="w-4 h-4 text-emerald-400" />
            <span>Pembaruan Backend: Dukungan Penuh Sheet &ldquo;settings&rdquo; &amp; Folder Logo Drive</span>
          </div>
          <p className="text-[11px] leading-relaxed text-emerald-200/90">
            Skrip Code.gs di bawah ini sudah diperbarui dengan fungsi <code>getSettings</code>, <code>saveSettings</code>, dan <code>uploadLogo</code> yang otomatis menyimpan profil pimpinan ke sheet <code>settings</code> dan mengunggah berkas logo ke folder Google Drive: <code className="bg-emerald-900/60 text-white px-1.5 py-0.5 rounded font-mono">1tFn4GYU5d231gJgqXSphAAGlyueOkljJ</code>.
          </p>
        </div>

        <div className="p-4 bg-white/5 rounded-2xl border border-white/5 text-xs text-slate-300 space-y-2">
          <p className="font-bold text-sky-400">Cara Menerapkan Skrip &amp; Mengatasi &ldquo;Akses Ditolak: DriveApp&rdquo;:</p>
          <ol className="list-decimal pl-5 space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
            <li>Buka spreadsheet Anda &gt; Klik menu <strong>Ekstensi &gt; Apps Script</strong>.</li>
            <li>Salin kode di bawah ini lalu <strong>timpa seluruh isi file <code>Code.gs</code></strong> dan simpan (Ctrl+S).</li>
            <li>
              <strong className="text-amber-300">PENTING (Otorisasi Izin Drive):</strong> Di toolbar atas Apps Script, pada pilihan dropdown fungsi di samping tombol &ldquo;Debug&rdquo;, pilih fungsi <code>testDrivePermission</code> lalu klik <strong>Jalankan (Run)</strong>.
              <br />Saat muncul popup <em>&ldquo;Otorisasi Diperlukan&rdquo;</em>, klik <strong>Tinjau Izin</strong> &gt; Pilih akun Anda (<code>abuharipin@gmail.com</code>) &gt; Klik <strong>Lanjutan (Advanced)</strong> &gt; Klik <strong>Buka ... (tidak aman)</strong> &gt; Klik <strong>Izinkan</strong>.
            </li>
            <li>
              <strong className="text-emerald-300">Deploy Versi Baru:</strong> Klik <strong>Terapkan (Deploy) &gt; Kelola Penerapan</strong> &gt; Klik ikon <strong>Pensil (Edit)</strong>:
              <ul className="list-disc pl-4 mt-0.5 space-y-0.5 text-slate-400">
                <li>Jalankan sebagai: <strong className="text-white">Saya (abuharipin@gmail.com)</strong> <em>(Wajib &ldquo;Saya&rdquo;, bukan &ldquo;Pengguna yang mengakses...&rdquo;)</em></li>
                <li>Siapa yang memiliki akses: <strong className="text-white">Siapa saja (Anyone)</strong></li>
                <li>Versi: <strong className="text-amber-300">Versi Baru</strong> <em>(Wajib pilih Versi Baru agar kode terbarui)</em></li>
              </ul>
              Klik <strong>Terapkan (Deploy)</strong>.
            </li>
          </ol>
        </div>

        {/* Code Snippet Box */}
        <div className="relative">
          <pre className="max-h-96 overflow-auto p-4 bg-slate-950 rounded-2xl text-[11px] font-mono text-emerald-300 border border-slate-800 leading-relaxed selection:bg-blue-600 selection:text-white">
            <code>{codeGsSnippet}</code>
          </pre>
        </div>
      </div>
      )}

      {/* TAB 4: INSTALASI CHROME (PWA) BERDAMPINGAN DENGAN TAB PROFIL, SPREADSHEET & SKRIP */}
      {activeSection === 'install' && (
        <div className="bg-white p-6 lg:p-8 rounded-3xl border border-slate-200/90 shadow-xs space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-black text-base text-slate-900">
                  Instalasi Aplikasi Portal Guru di Google Chrome (PWA)
                </h3>
                <p className="text-xs text-slate-500">
                  Pengaturan pemasangan aplikasi berdampingan dengan profil, spreadsheet &amp; skrip. Jadikan portal ini aplikasi mandiri berkinerja tinggi.
                </p>
              </div>
            </div>

            {/* Direct Action Button */}
            <div className="flex items-center gap-2">
              {isInstalled ? (
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Aplikasi Sudah Terpasang</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    if (isInstallable) {
                      const ok = await install();
                      if (ok) setPwaInstallSuccess(true);
                    }
                  }}
                  className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-bold text-xs flex items-center gap-2 shadow-xs hover:shadow transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{isInstallable ? 'Instal Sekarang ke Chrome' : 'Coba Pasang di Chrome'}</span>
                </button>
              )}
            </div>
          </div>

          {pwaInstallSuccess && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-center gap-2.5 animate-in fade-in">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Selamat! Portal Guru berhasil dipasang di perangkat Anda sebagai aplikasi mandiri.</span>
            </div>
          )}

          {/* DUAL-SCREEN LAYOUT: LAYAR KIRI (PANDUAN & STATUS) + LAYAR SEBELAHNYA (PREVIEW VISUAL CHROME) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* ======================================================== */}
            {/* LAYAR KIRI: STATUS PWA & PANDUAN LANGKAH PEMASANGAN     */}
            {/* ======================================================== */}
            <div className="lg:col-span-6 space-y-5">
              {/* Status Bar */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Status Aplikasi
                  </span>
                  <p className="font-black text-xs text-slate-900 flex items-center gap-1.5">
                    {isInstalled ? (
                      <span className="text-emerald-700">Terpasang</span>
                    ) : (
                      <span className="text-amber-700">Siap Pasang</span>
                    )}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Service Worker
                  </span>
                  <p className="font-black text-xs text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Aktif Workbox</span>
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
                    Manifest PWA
                  </span>
                  <p className="font-black text-xs text-purple-700 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Standar PWA</span>
                  </p>
                </div>
              </div>

              {/* Panduan Langkah demi Langkah */}
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1">
                  <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-indigo-600" />
                    <span>1. Di HP / Tablet Android (Google Chrome)</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('android')}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                  >
                    Lihat Layar Sebelahnya &rarr;
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-2 text-xs text-slate-700">
                  <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                    <li>
                      Buka portal ini di browser <strong>Google Chrome</strong> di HP atau Tablet Anda.
                    </li>
                    <li>
                      Ketuk tombol menu titik tiga (<strong className="font-mono text-slate-900 font-bold">⋮</strong>) di sudut kanan atas Chrome.
                    </li>
                    <li>
                      Pilih <strong className="text-indigo-700 font-bold">&ldquo;Instal aplikasi&rdquo;</strong> atau <strong className="text-indigo-700 font-bold">&ldquo;Tambahkan ke Layar Utama&rdquo;</strong> (Add to Home screen).
                    </li>
                    <li>
                      Ketuk tombol <strong>&ldquo;Instal&rdquo;</strong> pada dialog pop-up konfirmasi yang muncul di bawah layar.
                    </li>
                    <li>
                      Ikon <strong>Portal Guru</strong> langsung tampil di layar beranda HP seperti aplikasi Android aslinya!
                    </li>
                  </ol>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between pb-1">
                  <h4 className="font-black text-sm text-slate-900 flex items-center gap-2">
                    <Laptop className="w-4 h-4 text-blue-600" />
                    <span>2. Di Laptop / Komputer Desktop (Google Chrome PC)</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    Lihat Layar Sebelahnya &rarr;
                  </button>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200 space-y-2 text-xs text-slate-700">
                  <ol className="list-decimal list-inside space-y-2 leading-relaxed">
                    <li>
                      Buka portal ini melalui <strong>Google Chrome</strong> di Windows atau Mac.
                    </li>
                    <li>
                      Lihat bilah alamat URL (Address Bar): klik ikon <strong className="text-indigo-700 font-bold">Instal (panah ⤓ di dalam monitor)</strong> di samping bintang bookmark.
                    </li>
                    <li>
                      Atau klik menu titik tiga (<strong className="font-mono text-slate-900 font-bold">⋮</strong>) &gt; <strong className="text-indigo-700 font-bold">&ldquo;Simpan dan bagikan&rdquo;</strong> &gt; <strong className="text-indigo-700 font-bold">&ldquo;Instal Portal Administrasi Guru...&rdquo;</strong>.
                    </li>
                    <li>
                      Klik <strong>&ldquo;Instal&rdquo;</strong>. Aplikasi langsung terbuka dalam jendela mandiri tanpa address bar browser.
                    </li>
                  </ol>
                </div>
              </div>

              {/* Keuntungan Memasang Aplikasi */}
              <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-2 text-xs">
                <span className="font-extrabold text-indigo-950 block text-[11px] uppercase tracking-wider">
                  Keunggulan Versi Aplikasi:
                </span>
                <div className="grid grid-cols-3 gap-2 text-slate-700 text-[10.5px]">
                  <div className="bg-white p-2 rounded-xl border border-indigo-100">
                    <strong className="text-indigo-900 block mb-0.5">⚡ 1-Ketuk</strong>
                    Buka langsung dari Home Screen.
                  </div>
                  <div className="bg-white p-2 rounded-xl border border-indigo-100">
                    <strong className="text-indigo-900 block mb-0.5">🎯 Bebas Tab</strong>
                    Tampilan bersih layar penuh.
                  </div>
                  <div className="bg-white p-2 rounded-xl border border-indigo-100">
                    <strong className="text-indigo-900 block mb-0.5">🔄 Sinkron</strong>
                    Data tetap live ke Spreadsheet.
                  </div>
                </div>
              </div>
            </div>

            {/* =================================================================================== */}
            {/* LAYAR SEBELAHNYA: SIMULASI VISUAL TAMPILAN GOOGLE CHROME & QR CODE CEPAT (SIDE-BY-SIDE) */}
            {/* =================================================================================== */}
            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between bg-slate-100 p-2 rounded-2xl border border-slate-200">
                <div className="flex items-center gap-2 pl-2">
                  <Monitor className="w-4 h-4 text-indigo-600 shrink-0" />
                  <span className="text-xs font-black text-slate-800">
                    Layar Sebelahnya: Tampilan di Chrome
                  </span>
                </div>

                {/* Device Switcher */}
                <div className="flex items-center gap-1 bg-white p-1 rounded-xl shadow-2xs border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('android')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      previewDevice === 'android'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Layar HP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                      previewDevice === 'desktop'
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    <span>Layar Desktop</span>
                  </button>
                </div>
              </div>

              {/* SIMULASI VISUAL: LAYAR HP ANDROID */}
              {previewDevice === 'android' ? (
                <div className="bg-slate-900 p-3 sm:p-4 rounded-3xl shadow-xl border-4 border-slate-800 text-slate-100 max-w-sm mx-auto">
                  {/* Status Bar HP */}
                  <div className="flex items-center justify-between text-[10px] text-slate-400 px-3 pb-2 border-b border-slate-800 font-mono">
                    <span>10:45</span>
                    <div className="flex items-center gap-1.5">
                      <span>4G</span>
                      <span>100%</span>
                    </div>
                  </div>

                  {/* Chrome Browser Mobile Bar */}
                  <div className="bg-slate-800 mt-2 p-2 rounded-xl flex items-center justify-between text-xs gap-2 border border-slate-700">
                    <div className="flex items-center gap-1.5 text-slate-300 truncate text-[11px] bg-slate-900/80 px-2.5 py-1 rounded-lg flex-1">
                      <span className="text-emerald-400 text-xs">🔒</span>
                      <span className="truncate">guru.smpitpondokduta.sch.id</span>
                    </div>
                    <div className="relative">
                      <span className="font-mono text-base text-slate-200 px-1 font-bold">⋮</span>
                      <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-indigo-500 animate-ping"></span>
                    </div>
                  </div>

                  {/* Web Page Viewport Preview */}
                  <div className="bg-slate-50 text-slate-900 mt-2 rounded-2xl p-4 min-h-[220px] flex flex-col justify-between border border-slate-300">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {schoolLogoUrl ? (
                          <img src={schoolLogoUrl} alt="Logo" className="w-6 h-6 object-contain" />
                        ) : (
                          <div className="w-6 h-6 rounded-md bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center">PD</div>
                        )}
                        <span className="font-black text-xs text-slate-900">{schoolName}</span>
                      </div>
                      <p className="text-[10.5px] text-slate-500">Portal Administrasi Guru &amp; Tendik</p>
                    </div>

                    {/* Pop-up dialog instalasi Chrome Android yang muncul di layar */}
                    <div className="bg-white p-3.5 rounded-2xl shadow-lg border-2 border-indigo-500/80 animate-in slide-in-from-bottom duration-300 space-y-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src="/pwa-192x192.png"
                          alt="Ikon Portal Guru"
                          className="w-8 h-8 rounded-xl object-contain shrink-0 shadow-xs"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-extrabold text-[11px] text-slate-900 leading-tight">
                            Tambahkan ke Layar Utama?
                          </p>
                          <p className="text-[9.5px] text-slate-400 truncate">
                            Portal Guru SMPIT Pondok Duta
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                        <span className="text-[10px] text-slate-400 font-bold px-2 py-1">Batal</span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (isInstallable) {
                              const ok = await install();
                              if (ok) setPwaInstallSuccess(true);
                            }
                          }}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-black shadow-xs cursor-pointer"
                        >
                          Instal
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-center text-[10px] text-slate-400 mt-2.5">
                    Tampilan pop-up resmi saat browser Chrome mendeteksi portal ini
                  </p>
                </div>
              ) : (
                /* SIMULASI VISUAL: LAYAR DESKTOP / LAPTOP CHROME */
                <div className="bg-slate-900 p-3 sm:p-4 rounded-3xl shadow-xl border-4 border-slate-800 text-slate-100">
                  {/* Window Bar */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block"></span>
                      <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block"></span>
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block"></span>
                    </div>
                    {/* Chrome Tab */}
                    <div className="bg-slate-800 px-3 py-1 rounded-t-lg text-[10.5px] font-medium text-slate-200 border-t border-x border-slate-700 flex items-center gap-1.5 max-w-[220px] truncate">
                      <img src="/favicon-32x32.png" alt="Icon" className="w-3.5 h-3.5 rounded-xs shrink-0" />
                      <span className="truncate">Portal Guru - SMPIT Pondok Duta</span>
                    </div>
                    <span className="text-[10px] text-slate-500 font-mono">Chrome Windows/Mac</span>
                  </div>

                  {/* Chrome Omnibox Desktop */}
                  <div className="bg-slate-800 mt-2 p-2 rounded-xl flex items-center justify-between text-xs gap-2 border border-slate-700">
                    <div className="flex items-center gap-2 text-slate-300 truncate text-[11px] bg-slate-900/90 px-3 py-1.5 rounded-lg flex-1">
                      <span className="text-emerald-400">🔒</span>
                      <span className="truncate">https://guru.smpitpondokduta.sch.id</span>
                    </div>

                    {/* Omnibox Install App Button Highlight */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async () => {
                          if (isInstallable) {
                            const ok = await install();
                            if (ok) setPwaInstallSuccess(true);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[10.5px] flex items-center gap-1 shadow-xs animate-pulse cursor-pointer"
                        title="Klik untuk menginstal aplikasi ke Chrome"
                      >
                        <Download className="w-3 h-3" />
                        <span>Instal App</span>
                      </button>
                      <span className="font-mono text-base text-slate-400 px-1">⋮</span>
                    </div>
                  </div>

                  {/* Web Viewport Desktop Mockup */}
                  <div className="bg-slate-50 text-slate-900 mt-2 rounded-2xl p-4 min-h-[170px] border border-slate-300 flex flex-col justify-between">
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                      <div className="flex items-center gap-2">
                        {schoolLogoUrl ? (
                          <img src={schoolLogoUrl} alt="Logo" className="w-6 h-6 object-contain" />
                        ) : (
                          <div className="w-6 h-6 rounded-md bg-indigo-600 text-white font-bold text-[10px] flex items-center justify-center">PD</div>
                        )}
                        <span className="font-extrabold text-xs text-slate-900">{schoolName}</span>
                      </div>
                      <span className="text-[10px] font-bold text-slate-500">TA {academicYear}</span>
                    </div>

                    {/* Pop-up dialog install Desktop */}
                    <div className="self-end bg-white p-3 rounded-xl shadow-lg border border-indigo-200 max-w-xs space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Download className="w-4 h-4 text-indigo-600" />
                        <span className="font-extrabold text-[11px] text-slate-900">Instal aplikasi ini?</span>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        Aplikasi akan ditambahkan ke desktop &amp; menu Windows Anda.
                      </p>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={async () => {
                            if (isInstallable) {
                              const ok = await install();
                              if (ok) setPwaInstallSuccess(true);
                            }
                          }}
                          className="px-3 py-1 rounded-md bg-indigo-600 text-white font-bold text-[10px] hover:bg-indigo-700 cursor-pointer"
                        >
                          Instal
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-center text-[10px] text-slate-400 mt-2">
                    Ikon instalasi (⤓) otomatis tampil di bilah alamat Chrome Desktop
                  </p>
                </div>
              )}

              {/* QR Code Cepat & Salin Tautan untuk HP */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center gap-2 text-slate-900">
                  <QrCode className="w-4 h-4 text-indigo-600" />
                  <span className="font-extrabold text-xs">Pindai QR / Salin Link untuk Buka di Chrome HP:</span>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  {/* Clean SVG QR Code Representation */}
                  <div className="w-24 h-24 bg-white p-2 rounded-xl border border-slate-200 shrink-0 shadow-2xs flex items-center justify-center">
                    <svg viewBox="0 0 100 100" className="w-full h-full text-slate-900 fill-current">
                      {/* Standard QR Code Matrix SVG Pattern */}
                      <rect x="0" y="0" width="30" height="30" fill="currentColor" />
                      <rect x="5" y="5" width="20" height="20" fill="white" />
                      <rect x="10" y="10" width="10" height="10" fill="currentColor" />

                      <rect x="70" y="0" width="30" height="30" fill="currentColor" />
                      <rect x="75" y="5" width="20" height="20" fill="white" />
                      <rect x="80" y="10" width="10" height="10" fill="currentColor" />

                      <rect x="0" y="70" width="30" height="30" fill="currentColor" />
                      <rect x="5" y="75" width="20" height="20" fill="white" />
                      <rect x="10" y="80" width="10" height="10" fill="currentColor" />

                      <rect x="35" y="10" width="8" height="8" fill="currentColor" />
                      <rect x="50" y="10" width="8" height="8" fill="currentColor" />
                      <rect x="40" y="25" width="15" height="8" fill="currentColor" />
                      <rect x="10" y="40" width="10" height="15" fill="currentColor" />
                      <rect x="35" y="40" width="12" height="12" fill="currentColor" />
                      <rect x="55" y="40" width="10" height="10" fill="currentColor" />
                      <rect x="75" y="40" width="15" height="8" fill="currentColor" />
                      <rect x="40" y="60" width="18" height="12" fill="currentColor" />
                      <rect x="65" y="60" width="10" height="15" fill="currentColor" />
                      <rect x="40" y="80" width="12" height="10" fill="currentColor" />
                      <rect x="60" y="80" width="15" height="12" fill="currentColor" />
                      <rect x="85" y="75" width="10" height="15" fill="currentColor" />
                    </svg>
                  </div>

                  <div className="space-y-2 flex-1 w-full">
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Arahkan kamera HP ke kode QR di atas untuk langsung membuka link website di Google Chrome Android dan memasangnya ke Layar Utama.
                    </p>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={typeof window !== 'undefined' ? window.location.origin : 'https://guru.smpitpondokduta.sch.id'}
                        className="flex-1 px-2.5 py-1.5 bg-white rounded-lg border border-slate-200 text-[11px] font-mono text-slate-600 outline-none truncate"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window !== 'undefined') {
                            navigator.clipboard.writeText(window.location.origin);
                            setCopiedLink(true);
                            setTimeout(() => setCopiedLink(false), 2500);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs flex items-center gap-1 shadow-xs transition cursor-pointer shrink-0"
                      >
                        {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedLink ? 'Tersalin!' : 'Salin'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: PENGATURAN PENILAIAN KINERJA (GAS & SPREADSHEET TERPISAH) */}
      {activeSection === 'penilaian' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Form Konfigurasi GAS & Spreadsheet Penilaian */}
            <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-200">
                <div className="w-10 h-10 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-purple-700">Penilaian Kinerja Diktendik</div>
                  <h3 className="font-bold text-base text-slate-900">
                    Koneksi GAS &amp; Spreadsheet PKG
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Terpisah dari database Portal Guru agar performa pencatatan penilaian, supervisi, ketidakhadiran, dan Analisis PKG tetap cepat.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSavePenilaianSettings} className="space-y-4 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">
                      ID Google Spreadsheet Penilaian
                    </label>
                    <a
                      href={penilaianSpreadsheetEditUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-purple-700 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Buka Spreadsheet</span>
                    </a>
                  </div>
                  <input
                    type="text"
                    value={penilaianSpreadsheetId}
                    onChange={(e) => setPenilaianSpreadsheetId(e.target.value)}
                    placeholder={PENILAIAN_SPREADSHEET_ID}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 focus:border-purple-600 outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    URL Web App Google Apps Script (GAS Penilaian)
                  </label>
                  <input
                    type="url"
                    value={penilaianAppsScriptUrl}
                    onChange={(e) => setPenilaianAppsScriptUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 focus:border-purple-600 outline-none"
                    required
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Endpoint aktif untuk sinkronisasi Penilaian Rekan, Supervisi, Absensi, Yayasan, Rapor Diktendik, Ketidakhadiran, Nilai Mapel (Nilai_Rata_Murid), Analisis PKG, dan Rekomendasi PKG (Rekomendasi_PKG).
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleTestPenilaianConnection}
                    disabled={testingPenilaianApi}
                    className="px-3.5 py-2 rounded-xl bg-white border border-purple-200 hover:bg-purple-50 text-purple-800 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingPenilaianApi ? 'animate-spin' : ''}`} />
                    <span>{testingPenilaianApi ? 'Menguji...' : 'Uji Koneksi API'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={savingPenilaian}
                    className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:bg-purple-400 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ml-auto cursor-pointer"
                  >
                    {savingPenilaian ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan Pengaturan</span>
                      </>
                    )}
                  </button>
                </div>

                {penilaianSavedMsg && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{penilaianSavedMsg}</span>
                  </div>
                )}

                {penilaianTestResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                      penilaianTestResult.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {penilaianTestResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{penilaianTestResult.message}</span>
                  </div>
                )}
              </form>
            </div>

            {/* Struktur 9 Sheet Database Penilaian */}
            <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Table className="w-4 h-4 text-purple-600" />
                    <span>Struktur Sheet Spreadsheet Penilaian Kinerja</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    9 lembar kerja otomatis yang dikelola oleh Web App GAS Penilaian
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleInitPenilaianSheets}
                  disabled={initializingPenilaianSheets}
                  className="px-3.5 py-2 bg-purple-700 hover:bg-purple-800 disabled:bg-purple-400 text-white rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${initializingPenilaianSheets ? 'animate-spin' : ''}`} />
                  <span>{initializingPenilaianSheets ? 'Menyiapkan Sheet...' : 'Inisialisasi Semua Sheet'}</span>
                </button>
              </div>

              {initPenilaianSheetsResult && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    initPenilaianSheetsResult.success
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {initPenilaianSheetsResult.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span>{initPenilaianSheetsResult.message}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Penilaian_Antar_Rekan</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    8 indikator sikap, adab, &amp; keteladanan antar rekan sejawat dan penyeimbang kepala sekolah.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Supervisi</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Skor 1a. KBM dan 1b. Administrasi yang diinput oleh Kepala Sekolah atau Tim Kurikulum.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Absensi_Disiplin</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Komponen 2a Hadir, 2b Telat, 2c Pulang, 2d Doa Bersama, dan 2e Share Eflayer.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Kegiatan_Yayasan</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Partisipasi 3a Milad, 3b Ta&apos;lim Bulanan, dan 3c Sosialisasi Program Yayasan.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Rapor_Diktendik</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Rekapitulasi nilai akhir tertimbang, predikat kinerja, serta catatan pembinaan rapor.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Ketidakhadiran</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Catatan izin, sakit, cuti, dinas luar, serta guru inval yang terhubung dengan kedisiplinan.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-teal-50/70 border border-teal-200 space-y-1">
                  <span className="font-mono font-bold text-teal-900 block">Nilai_Rata_Murid</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Rata-rata nilai murid seluruh mapel Kelas 7–9 (Semester 1 &amp; 2) per Tahun Ajaran sebagai acuan Analisis PKG.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-purple-50/60 border border-purple-200 space-y-1">
                  <span className="font-mono font-bold text-purple-900 block">Analisis_AI_PKG</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Riwayat evaluasi 5 pakar PKG per guru beserta skor tertimbang, predikat, kekuatan utama, dan rekomendasi tindak lanjut.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1 sm:col-span-2">
                  <span className="font-mono font-bold text-amber-900 block">Rekomendasi_PKG</span>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Rencana program pengembangan pendidik (seminar, workshop, pelatihan/IHT, coaching) hasil agregasi 5 pakar seluruh guru beserta status &amp; catatan realisasi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Skrip Backend GAS Penilaian Kinerja */}
          <div className="bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white/10 text-purple-300 shrink-0">
                  <Code2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    Skrip Google Apps Script Khusus Penilaian Kinerja
                  </h3>
                  <p className="text-xs text-slate-400">
                    Pasang skrip ini di Spreadsheet Penilaian (ID: {penilaianSpreadsheetId || PENILAIAN_SPREADSHEET_ID}), lalu Deploy sebagai Web App (Execute as: Me, Who has access: Anyone).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyPenilaianScript}
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer self-start sm:self-auto"
              >
                {copiedPenilaianScript ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedPenilaianScript ? 'Kode Tersalin!' : 'Salin Kode GAS Penilaian'}</span>
              </button>
            </div>

            <pre className="max-h-96 overflow-auto p-4 bg-slate-950 rounded-xl text-[11px] font-mono text-purple-200 border border-slate-800 leading-relaxed selection:bg-purple-600 selection:text-white">
              <code>{GAS_SCRIPT_CODE}</code>
            </pre>
          </div>
        </div>
      )}

      {/* TAB 6: PENGATURAN UPDATE EFLAYER (GAS & SPREADSHEET TERPISAH) */}
      {activeSection === 'eflayer' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Form Konfigurasi GAS & Spreadsheet Update Eflayer */}
            <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-slate-200">
                <div className="w-10 h-10 rounded-xl bg-fuchsia-50 text-fuchsia-700 flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-fuchsia-700">3. Update Eflayer &amp; Sosmed</div>
                  <h3 className="font-bold text-base text-slate-900">
                    Koneksi GAS &amp; Spreadsheet Eflayer
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Menghubungkan laporan publikasi e-flyer &amp; bukti tangkapan layar guru langsung ke Google Spreadsheet dan 4 subfolder Google Drive.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveEflayerSettings} className="space-y-4 text-xs">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-700">
                      ID Google Spreadsheet Update Eflayer
                    </label>
                    <a
                      href={eflayerSpreadsheetEditUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] text-fuchsia-700 hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Buka Spreadsheet</span>
                    </a>
                  </div>
                  <input
                    type="text"
                    value={eflayerSpreadsheetId}
                    onChange={(e) => setEflayerSpreadsheetId(e.target.value)}
                    placeholder={EFLAYER_SPREADSHEET_ID}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 focus:border-fuchsia-600 outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    URL Web App Google Apps Script (GAS Update Eflayer)
                  </label>
                  <input
                    type="url"
                    value={eflayerAppsScriptUrl}
                    onChange={(e) => setEflayerAppsScriptUrl(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-800 focus:border-fuchsia-600 outline-none"
                    required
                  />
                  <span className="text-[11px] text-slate-500 mt-1 block">
                    Endpoint aktif untuk menerima pengiriman laporan &amp; bukti screenshot dari menu Update Eflayer (sheet <code className="font-mono text-slate-700">Form Responses 1</code>).
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleTestEflayerConnection}
                    disabled={testingEflayerApi}
                    className="px-3.5 py-2 rounded-xl bg-white border border-fuchsia-200 hover:bg-fuchsia-50 text-fuchsia-800 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingEflayerApi ? 'animate-spin' : ''}`} />
                    <span>{testingEflayerApi ? 'Menguji...' : 'Uji Koneksi API'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={savingEflayer}
                    className="px-4 py-2 rounded-xl bg-fuchsia-700 hover:bg-fuchsia-800 disabled:bg-fuchsia-400 text-white text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ml-auto cursor-pointer"
                  >
                    {savingEflayer ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Menyimpan...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>Simpan Pengaturan</span>
                      </>
                    )}
                  </button>
                </div>

                {eflayerSavedMsg && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{eflayerSavedMsg}</span>
                  </div>
                )}

                {eflayerTestResult && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                      eflayerTestResult.success
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {eflayerTestResult.success ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{eflayerTestResult.message}</span>
                  </div>
                )}
              </form>
            </div>

            {/* Folder Penyimpanan Google Drive & Panduan Deploy */}
            <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <FolderOpen className="w-4 h-4 text-fuchsia-600" />
                    <span>Folder Penyimpanan Bukti Google Drive (4 Subfolder)</span>
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Raport Guru &gt; Laporan Update Sosmed — otomatis menyimpan screenshot Bukti 1 s.d. Bukti 4
                  </p>
                </div>

                <a
                  href={eflayerDriveParentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
                >
                  <span>Buka Folder Utama</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-bold text-slate-800 block">1. Bukti Update (Screenshoot) 1</span>
                  <code className="text-[10px] text-slate-600 font-mono break-all">
                    1X8toPB6eS9zrWvyNGeQt-qrlc_Gm4HrsqD1i0TRn9YigjstMY7rvsdwdQo7qegfsL9-4qb1u
                  </code>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-bold text-slate-800 block">2. Bukti Update (Screenshoot) 2</span>
                  <code className="text-[10px] text-slate-600 font-mono break-all">
                    1zsVrS_PECmdPlqSKOq87kbiH8o8RPR8VGdmPsKomgHFlO4DD4gfqtdpruJc3iMeHfebdjri2
                  </code>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-bold text-slate-800 block">3. Bukti Update (Screenshoot) 3</span>
                  <code className="text-[10px] text-slate-600 font-mono break-all">
                    13ywN4mi08nVKkW1FUKV4uRQd7g6aYXZXQmlEy09nMeZd0zL4IZdrtsTpeEhKeTTFSOnZP5lY
                  </code>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-bold text-slate-800 block">4. Bukti Update (Screenshoot) 4</span>
                  <code className="text-[10px] text-slate-600 font-mono break-all">
                    13B_LX0hLZXlZ1a6djk7D5k_5NXWEbNk7WRCxAPAhOYGWKqoElqZtNWRhXhpSCm7AdumuiX9W
                  </code>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-fuchsia-50/60 border border-fuchsia-200 space-y-2 text-xs">
                <h5 className="font-bold text-fuchsia-950">Panduan Singkat Pemasangan / Pembaruan Script:</h5>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-700 leading-relaxed">
                  <li>
                    Buka Spreadsheet Update Eflayer &rarr; pilih menu <strong>Ekstensi (Extensions)</strong> &rarr; <strong>Apps Script</strong>.
                  </li>
                  <li>
                    Salin kode skrip di bawah ini dan tempelkan ke editor Apps Script, lalu klik <strong>Simpan (Save)</strong>.
                  </li>
                  <li>
                    Klik <strong>Terapkan (Deploy)</strong> &rarr; <strong>Penerapan Baru / Kelola Penerapan (New version)</strong> dengan akses <strong>Siapa saja (Anyone)</strong>.
                  </li>
                  <li>
                    Salin URL Web App berakhiran <code className="font-mono">/exec</code> ke kolom di sebelah kiri, lalu klik <strong>Simpan Pengaturan</strong>.
                  </li>
                </ol>
              </div>
            </div>
          </div>

          {/* Skrip Backend GAS Update Eflayer */}
          <div className="bg-slate-900 text-white p-6 rounded-2xl border border-slate-800 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-white/10 text-fuchsia-300 shrink-0">
                  <Code2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    Skrip Google Apps Script Khusus Update Eflayer
                  </h3>
                  <p className="text-xs text-slate-400">
                    Pasang skrip ini di Spreadsheet Update Eflayer (ID: {eflayerSpreadsheetId || EFLAYER_SPREADSHEET_ID}), lalu Deploy sebagai Web App (Execute as: Me, Who has access: Anyone).
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCopyEflayerScript}
                className="px-4 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer self-start sm:self-auto"
              >
                {copiedEflayerScript ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEflayerScript ? 'Kode Tersalin!' : 'Salin Kode GAS Eflayer'}</span>
              </button>
            </div>

            <pre className="max-h-96 overflow-auto p-4 bg-slate-950 rounded-xl text-[11px] font-mono text-fuchsia-200 border border-slate-800 leading-relaxed selection:bg-fuchsia-600 selection:text-white">
              <code>{RECOMMENDED_APPS_SCRIPT_CODE}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
