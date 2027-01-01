// Constraints mirrored verbatim from firebase-blueprint.json & firestore.rules

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const LIMITS = {
  idMax: 128,
  emailMax: 200,
  displayNameMax: 120,
  urlMax: 1000,
  subjectCodeMax: 24,
  subjectNameMax: 100,
  subjectDescMax: 300,
  lessonTitleMax: 200,
  lessonDescMax: 500,
  lessonBodyMax: 100000,
  mediaTitleMax: 200,
  maxImages: 20,
  maxPdfs: 10,
  maxAiQuestions: 30,
  aiQuestionMax: 500,
  aiAnswerMax: 600,
  fileNameMax: 200,
  mimeTypeMax: 150,
  maxUploadBytes: 4 * 1024 * 1024, // 4 MB native Firestore upload limit
  chunkRawBytes: 450 * 1024, // ~600 KB base64 per chunk (< 1 MiB Firestore doc cap)
  senderPhoneMin: 6,
  senderPhoneMax: 30,
  waveRefMax: 100,
  paymentNoteMax: 400,
} as const;

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`;
}

export function detectFileKind(mimeType: string, fileName: string): 'pdf' | 'image' | 'document' {
  const lowerMime = mimeType.toLowerCase();
  const lowerName = fileName.toLowerCase();
  if (lowerMime === 'application/pdf' || lowerName.endsWith('.pdf')) return 'pdf';
  if (
    lowerMime.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|svg)$/.test(lowerName)
  ) {
    return 'image';
  }
  return 'document';
}

export function sanitizeId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (cleaned && ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${fallbackPrefix}-${Date.now().toString(36)}`;
}

export function makeUniqueId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  const ts = Date.now().toString(36);
  return sanitizeId(`${prefix}-${ts}-${rand}`, prefix);
}

export function isValidSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > LIMITS.urlMax) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function clampString(value: string, max: number): string {
  return value.trim().slice(0, max);
}

export function toPdfEmbedUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  // Convert standard Google Drive sharing links to preview embed links
  const driveMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveMatch && driveMatch[1]) {
    return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
  }
  const driveOpenMatch = trimmed.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
  if (driveOpenMatch && driveOpenMatch[1]) {
    return `https://drive.google.com/file/d/${driveOpenMatch[1]}/preview`;
  }
  return trimmed;
}

export function validatePhoneInput(phone: string): string | null {
  const trimmed = phone.trim();
  if (trimmed.length < LIMITS.senderPhoneMin) {
    return 'Veuillez entrer un numéro Wave valide (au moins 6 chiffres).';
  }
  if (trimmed.length > LIMITS.senderPhoneMax) {
    return 'Le numéro saisi est trop long.';
  }
  return null;
}
