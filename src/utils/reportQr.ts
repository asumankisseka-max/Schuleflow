import QRCode from 'qrcode';

const qrCache = new Map<string, string>();

export function buildReportVerifyUrl(token: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://schuleflow.app';
  return `${origin}/?verify=${encodeURIComponent(token.trim())}`;
}

export async function generateReportQrDataUrl(
  token: string,
  darkColor = '#0f172a'
): Promise<string> {
  const clean = token.trim();
  if (!clean) return '';
  const cacheKey = `${clean}:${darkColor}`;
  const cached = qrCache.get(cacheKey);
  if (cached) return cached;

  const url = buildReportVerifyUrl(clean);
  const dataUrl = await QRCode.toDataURL(url, {
    width: 180,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: darkColor.startsWith('#') ? darkColor : '#0f172a',
      light: '#ffffff',
    },
  });
  qrCache.set(cacheKey, dataUrl);
  return dataUrl;
}
