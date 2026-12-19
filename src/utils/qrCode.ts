import QRCode from 'qrcode';

const qrDataUrlCache = new Map<string, string>();

export async function generateQrCodeDataUrl(url: string, darkColor = '#0f172a'): Promise<string> {
  const cleanUrl = url.trim();
  if (!cleanUrl) return '';
  const resolvedUrl =
    cleanUrl.startsWith('/') && typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${cleanUrl}`
      : cleanUrl;
  const cacheKey = `${resolvedUrl}:${darkColor}`;
  const cached = qrDataUrlCache.get(cacheKey);
  if (cached) return cached;

  const dataUrl = await QRCode.toDataURL(resolvedUrl, {
    width: 220,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: darkColor.startsWith('#') ? darkColor : '#0f172a',
      light: '#ffffff',
    },
  });
  qrDataUrlCache.set(cacheKey, dataUrl);
  return dataUrl;
}
