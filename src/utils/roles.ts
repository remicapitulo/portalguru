import { User, SchoolConfig } from '../types';

export function normalizeCleanId(val?: string | null): string {
  return String(val || '').replace(/^['"`\s]+/, '').trim().toLowerCase();
}

export function isViceHeadmasterIdentity(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  if (!user) return false;
  const nama = String(user.nama || '').toLowerCase();
  const cleanNip = normalizeCleanId(user.nip);
  const roleLower = String(user.role || '').trim().toLowerCase();
  const cleanViceNip = normalizeCleanId(config?.vice_headmaster_nip || '03.18.10.49');

  // Guard khusus agar akun Wakasek / Nilam tidak pernah tertukar sebagai Kepala Sekolah/Admin
  if (
    nama.includes('nilam') ||
    cleanNip === '03.18.10.49' ||
    cleanNip === '02.20.09.112' ||
    (cleanViceNip && cleanNip === cleanViceNip)
  ) {
    return roleLower !== 'admin' && roleLower !== 'administrator';
  }

  return (
    roleLower === 'wakasek' ||
    roleLower.includes('wakasek') ||
    roleLower.includes('wakil') ||
    roleLower.includes('kurikulum')
  );
}

export function isStrictAdmin(user?: Partial<User> | null): boolean {
  if (!user) return false;
  const roleLower = String(user.role || '').trim().toLowerCase();
  const cleanNip = normalizeCleanId(user.nip);
  return (
    roleLower === 'admin' ||
    roleLower === 'administrator' ||
    roleLower.includes('admin') ||
    cleanNip === 'admin'
  );
}

export function isAdminOrKepsek(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  if (!user) return false;

  const roleLower = String(user.role || '').trim().toLowerCase();
  const namaLower = String(user.nama || '').trim().toLowerCase();
  const cleanNip = normalizeCleanId(user.nip);

  // Admin / Administrator selalu mendapat akses penuh
  if (isStrictAdmin(user)) {
    return true;
  }

  // Pastikan Wakasek (misal Nilam) tidak terdeteksi sebagai Kepsek
  if (isViceHeadmasterIdentity(user, config)) {
    return false;
  }

  // Role Kepala Sekolah / Kepsek / Headmaster bertindak setara Admin
  if (
    roleLower === 'kepsek' ||
    roleLower === 'kepala sekolah' ||
    roleLower === 'kepala_sekolah' ||
    roleLower === 'headmaster' ||
    roleLower.includes('kepala') ||
    roleLower.includes('kepsek')
  ) {
    return true;
  }

  // Fallback berdasarkan NIP Kepala Sekolah atau nama Abu Haripin (selama role bukan 'guru')
  const cleanHeadmasterNip = normalizeCleanId(config?.headmaster_nip || '03.13.01.13');
  if (roleLower !== 'guru') {
    if (cleanHeadmasterNip && cleanNip === cleanHeadmasterNip) return true;
    if (cleanNip === '03.13.01.13' || namaLower.includes('abu haripin')) return true;
  }

  return false;
}

export function isHeadmasterUser(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  if (!user) return false;
  if (isViceHeadmasterIdentity(user, config)) return false;

  const roleLower = String(user.role || '').trim().toLowerCase();
  const namaLower = String(user.nama || '').trim().toLowerCase();
  const cleanNip = normalizeCleanId(user.nip);
  const cleanHeadmasterNip = normalizeCleanId(config?.headmaster_nip || '03.13.01.13');

  if (
    roleLower === 'kepsek' ||
    roleLower === 'kepala sekolah' ||
    roleLower === 'kepala_sekolah' ||
    roleLower === 'headmaster' ||
    roleLower.includes('kepala') ||
    roleLower.includes('kepsek')
  ) {
    return true;
  }

  if (cleanHeadmasterNip && cleanNip === cleanHeadmasterNip) return true;
  if (cleanNip === '03.13.01.13' || namaLower.includes('abu haripin')) return true;

  return false;
}

export function isWakasekRole(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  if (!user) return false;
  if (isAdminOrKepsek(user, config)) return false;

  const roleLower = String(user.role || '').trim().toLowerCase();
  if (roleLower === 'guru') return false;

  return isViceHeadmasterIdentity(user, config);
}

export function canAccessDataGuru(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  return isAdminOrKepsek(user, config) || isWakasekRole(user, config);
}

export function canAccessRekomendasi(user?: Partial<User> | null, config?: Partial<SchoolConfig> | null): boolean {
  return isAdminOrKepsek(user, config) || isWakasekRole(user, config);
}

export function isTendikOrOBRole(user?: Partial<User> | null): boolean {
  if (!user) return false;
  const roleLower = String(user.role || '').trim().toLowerCase();
  const mapelLower = String(user.mapel || '').trim().toLowerCase();

  if (
    roleLower === 'tendik' ||
    roleLower === 'ob' ||
    roleLower.includes('tendik') ||
    roleLower.includes('tenaga kependidikan') ||
    roleLower.includes('tata usaha') ||
    roleLower.includes('bendahara') ||
    roleLower.includes('office boy') ||
    roleLower.includes('kebersihan') ||
    roleLower.includes('security') ||
    roleLower.includes('satpam') ||
    roleLower.includes('staf') ||
    roleLower.includes('staff') ||
    roleLower.includes('operator') ||
    roleLower.includes('pustakawan')
  ) {
    return true;
  }

  // Jangan pernah mengklasifikasikan Kepsek/Admin sebagai Tendik/OB hanya dari mapel
  if (
    roleLower === 'admin' ||
    roleLower === 'administrator' ||
    roleLower === 'kepsek' ||
    roleLower === 'kepala sekolah' ||
    roleLower === 'headmaster'
  ) {
    return false;
  }

  return (
    mapelLower.includes('tendik') ||
    mapelLower.includes('tata usaha') ||
    mapelLower.includes('bendahara') ||
    /\bob\b/i.test(mapelLower) ||
    mapelLower.includes('kebersihan') ||
    mapelLower.includes('office boy') ||
    mapelLower.includes('security') ||
    mapelLower.includes('satpam')
  );
}

export function isBKSubjectOrTeacher(subjectOrUser?: string | Partial<User> | null): boolean {
  if (!subjectOrUser) return false;
  const raw =
    typeof subjectOrUser === 'string'
      ? subjectOrUser
      : `${subjectOrUser.mapel || ''} ${subjectOrUser.role || ''}`;
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('bimbingan') ||
    normalized.includes('konseling') ||
    normalized.includes('konselor') ||
    /\bbk\b/i.test(normalized)
  );
}

export function isSafeHttpOrBlobUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('blob:') || trimmed.startsWith('data:image/') || trimmed.startsWith('data:application/pdf')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
