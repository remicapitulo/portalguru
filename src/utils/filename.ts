export const KALDIK_ALLOWED_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
] as const;

export const KALDIK_ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

export const KALDIK_FILE_ACCEPT =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,' + KALDIK_ALLOWED_MIME_TYPES.join(',');

const WINDOWS_RESERVED_NAMES = new Set([
  'CON',
  'PRN',
  'AUX',
  'NUL',
  'COM1',
  'COM2',
  'COM3',
  'COM4',
  'COM5',
  'COM6',
  'COM7',
  'COM8',
  'COM9',
  'LPT1',
  'LPT2',
  'LPT3',
  'LPT4',
  'LPT5',
  'LPT6',
  'LPT7',
  'LPT8',
  'LPT9',
]);

/**
 * Sanitasi nama folder atau nama file (tanpa ekstensi) agar sesuai standar Google Drive & OS:
 * - Mengganti "/" dan "\" menjadi "-" (Contoh: "Tahun Ajaran 2026/2027" -> "Tahun Ajaran 2026-2027")
 * - Mengganti karakter terlarang (: * ? " < > | dan control char) menjadi "-"
 * - Merapikan spasi berlebih dan tanda hubung beruntun
 */
export function sanitizeDriveItemName(rawName: string, fallback = 'Agenda_Kegiatan'): string {
  const input = String(rawName || '').trim();
  if (!input) return fallback;

  let cleaned = input
    // Ganti karakter pembatas path & karakter invalid filesystem dengan "-"
    .replace(/[/\\:*?"<>|\x00-\x1F\x7F]+/g, '-')
    // Ganti tanda hubung beruntun (tanpa merusak " - ") menjadi "-"
    .replace(/-{2,}/g, '-')
    // Rapikan spasi di sekitar "-" bila menempel aneh (misal "2026 -2027" atau "2026- 2027" tetap rapi, biarkan "A - B")
    .replace(/\s+/g, ' ')
    // Hapus titik, spasi, atau tanda hubung di awal/akhir
    .replace(/^[-.\s]+|[-.\s]+$/g, '');

  if (!cleaned) {
    return fallback;
  }

  // Potong panjang maksimal agar aman di semua OS & Drive
  if (cleaned.length > 120) {
    cleaned = cleaned.slice(0, 120).replace(/^[-.\s]+|[-.\s]+$/g, '') || fallback;
  }

  if (WINDOWS_RESERVED_NAMES.has(cleaned.toUpperCase())) {
    cleaned = `${cleaned}_Agenda`;
  }

  return cleaned;
}

export function getFileExtension(fileName: string): string {
  const trimmed = String(fileName || '').trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) return '';
  return trimmed.slice(dotIdx).toLowerCase();
}

export function isValidKaldikProposalFile(file: File): boolean {
  const ext = getFileExtension(file.name);
  if ((KALDIK_ALLOWED_EXTENSIONS as readonly string[]).includes(ext)) {
    return true;
  }
  if (file.type && (KALDIK_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return true;
  }
  return false;
}

export function inferKaldikMimeType(file: File): string {
  if (file.type && (KALDIK_ALLOWED_MIME_TYPES as readonly string[]).includes(file.type)) {
    return file.type;
  }
  const ext = getFileExtension(file.name);
  switch (ext) {
    case '.pdf':
      return 'application/pdf';
    case '.doc':
      return 'application/msword';
    case '.docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case '.xls':
      return 'application/vnd.ms-excel';
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.ppt':
      return 'application/vnd.ms-powerpoint';
    case '.pptx':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    default:
      return file.type || 'application/octet-stream';
  }
}

export function formatKaldikTargetNames(agendaName: string, originalFileName?: string): {
  folderName: string;
  fileName: string;
  extension: string;
  wasSanitized: boolean;
} {
  const rawTrimmed = String(agendaName || '').trim();
  const folderName = sanitizeDriveItemName(rawTrimmed);
  const ext = originalFileName ? getFileExtension(originalFileName) : '.pdf';
  const safeExt = ext || '.pdf';
  return {
    folderName,
    fileName: `${folderName}${safeExt}`,
    extension: safeExt,
    wasSanitized: Boolean(rawTrimmed && rawTrimmed !== folderName),
  };
}
