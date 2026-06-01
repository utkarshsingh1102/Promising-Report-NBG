/**
 * Wraps an image URL through our same-origin proxy when it points at an
 * external CDN we can't reliably hotlink (Google Play, AppMagic, mzstatic).
 *
 * Local URLs (uploaded assets, blob/data URIs) and same-origin paths are
 * passed through unchanged so we don't add a network hop where it isn't
 * needed.
 */
const EXTERNAL_HOST_PATTERNS = [
  /(^|\.)googleusercontent\.com$/i,
  /(^|\.)mzstatic\.com$/i,
  /(^|\.)appmagic\.rocks$/i,
];

export function proxyUrl(src: string | null | undefined): string | undefined {
  if (!src) return src ?? undefined;
  if (src.startsWith('data:') || src.startsWith('blob:')) return src;
  if (src.startsWith('/') || src.startsWith('./')) return src;
  let parsed: URL;
  try {
    parsed = new URL(src);
  } catch {
    return src;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return src;
  const matches = EXTERNAL_HOST_PATTERNS.some((re) => re.test(parsed.hostname));
  if (!matches) return src;
  return `/api/proxy-image?url=${encodeURIComponent(src)}`;
}
