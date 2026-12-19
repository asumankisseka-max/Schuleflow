import { ValidationAppError } from './errors.ts';

export const MAX_MEDIA_BYTES = 3 * 1024 * 1024; // 3 MB

const MIME_EXT_MAP: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export function verifyImageMagicBytes(mimeType: string, buffer: Buffer): void {
  const normalizedMime = mimeType.toLowerCase();
  if (normalizedMime === 'image/svg+xml' || normalizedMime.includes('svg')) {
    throw new ValidationAppError(
      'SVG images are not permitted for security reasons. Upload a PNG, JPEG, WebP, or GIF image.'
    );
  }

  const headerSample = buffer
    .subarray(0, 512)
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (
    headerSample.startsWith('<svg') ||
    headerSample.startsWith('<?xml') ||
    headerSample.includes('<svg')
  ) {
    throw new ValidationAppError(
      'SVG/XML payloads are rejected for security reasons. Upload a valid PNG, JPEG, WebP, or GIF image.'
    );
  }

  const matchesPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;

  const matchesJpeg =
    buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;

  const matchesGif =
    buffer.length >= 6 &&
    (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
      buffer.subarray(0, 6).toString('ascii') === 'GIF89a');

  const matchesWebp =
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP';

  if (normalizedMime === 'image/png' && matchesPng) return;
  if ((normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') && matchesJpeg) return;
  if (normalizedMime === 'image/gif' && matchesGif) return;
  if (normalizedMime === 'image/webp' && matchesWebp) return;

  throw new ValidationAppError(
    `Uploaded image binary signature does not match declared MIME type "${mimeType}".`
  );
}

export function parseBase64ImageDataUrl(dataUrl: string): {
  mimeType: string;
  ext: string;
  buffer: Buffer;
} {
  const trimmed = dataUrl.trim();
  const match = trimmed.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new ValidationAppError(
      'Invalid image payload. Expected a base64-encoded PNG, JPEG, WebP, or GIF image.'
    );
  }
  const mimeType = match[1].toLowerCase();
  if (mimeType === 'image/svg+xml' || mimeType.includes('svg')) {
    throw new ValidationAppError(
      'SVG images are rejected for security reasons. Upload a PNG, JPEG, WebP, or GIF image.'
    );
  }
  const ext = MIME_EXT_MAP[mimeType];
  if (!ext) {
    throw new ValidationAppError(
      `Unsupported image type "${mimeType}". Use PNG, JPEG, WebP, or GIF.`
    );
  }

  const base64Clean = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Clean, 'base64');
  if (buffer.length === 0) {
    throw new ValidationAppError('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_MEDIA_BYTES) {
    throw new ValidationAppError('Image exceeds the 3 MB upload limit.');
  }

  verifyImageMagicBytes(mimeType, buffer);

  return { mimeType, ext, buffer };
}

export function isInlineDataImageUrl(value: string | null | undefined): boolean {
  return Boolean(value && value.trim().startsWith('data:image/'));
}

export function normalizeMediaRefForStorage(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

export function resolveMediaUrlForClient(
  value: string | null | undefined,
  options?: {
    stripInlineDataUrl?: boolean;
  }
): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  if (isInlineDataImageUrl(trimmed)) {
    return options?.stripInlineDataUrl ? undefined : trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  return undefined;
}

export function validateAndStoreMediaUpload(params: { dataUrl: string }): {
  url: string;
  storage: 'database';
} {
  const trimmed = params.dataUrl.trim();
  if (!isInlineDataImageUrl(trimmed)) {
    if (/^https?:\/\//i.test(trimmed)) {
      return { url: trimmed, storage: 'database' };
    }
    throw new ValidationAppError('Media value must be a valid image data URL or HTTPS URL.');
  }

  // Always enforce MIME whitelist, SVG/XML rejection, 3 MB limit, and binary magic bytes
  parseBase64ImageDataUrl(trimmed);
  return { url: trimmed, storage: 'database' };
}
