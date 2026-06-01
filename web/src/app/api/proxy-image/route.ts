import { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Server-side image proxy. Some CDNs (Google Play, AppMagic) intermittently
 * fail to load via cross-origin <img> from localhost — hotlink protection,
 * CORP, or an ad-blocker treating play-lh.googleusercontent.com as a
 * third-party tracker. Routing through this same-origin endpoint avoids all
 * of those.
 *
 * Allowlist keeps this from being abused as an open SSRF.
 */
const ALLOWED_HOSTS = [
  'play-lh.googleusercontent.com',
  'images.appmagic.rocks',
  'lh3.googleusercontent.com',
  'lh4.googleusercontent.com',
  'lh5.googleusercontent.com',
  'lh6.googleusercontent.com',
];

const ALLOWED_HOST_SUFFIXES = ['.mzstatic.com', '.googleusercontent.com'];

function isHostAllowed(hostname: string): boolean {
  if (ALLOWED_HOSTS.includes(hostname)) return true;
  return ALLOWED_HOST_SUFFIXES.some((suf) => hostname.endsWith(suf));
}

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get('url');
  if (!raw) return new Response('missing url', { status: 400 });

  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    return new Response('bad url', { status: 400 });
  }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') {
    return new Response('bad protocol', { status: 400 });
  }
  if (!isHostAllowed(target.hostname)) {
    return new Response('host not allowed', { status: 403 });
  }

  const upstream = await fetch(target.toString(), {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      Referer: 'https://play.google.com/',
      Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    },
    cache: 'no-store',
  });

  if (!upstream.ok || !upstream.body) {
    return new Response(`upstream ${upstream.status}`, { status: 502 });
  }

  const contentType = upstream.headers.get('content-type') ?? 'image/jpeg';
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, immutable',
      'Cross-Origin-Resource-Policy': 'same-site',
    },
  });
}
