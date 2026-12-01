import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { v2 as cloudinary } from 'cloudinary';

export const runtime = 'nodejs';
export const maxDuration = 30;

const ADMIN_COOKIE = 'olumpicvision_admin';

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

function parseCloudinaryUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  const configuredCloud = process.env.CLOUDINARY_CLOUD_NAME;
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
    return null;
  }

  const segments = parsed.pathname.split('/').filter(Boolean);
  if (segments.length < 4) return null;

  const [cloudName, resourceType, deliveryType, ...rest] = segments;
  if (configuredCloud && cloudName !== configuredCloud) {
    return null;
  }

  // Strip optional version prefix like v1796108115
  const pathParts = /^v\d+$/.test(rest[0]) ? rest.slice(1) : rest;
  if (pathParts.length === 0) return null;

  const fullPath = decodeURIComponent(pathParts.join('/'));
  const lastDot = fullPath.lastIndexOf('.');
  const hasExt = lastDot > fullPath.lastIndexOf('/');
  const ext = hasExt ? fullPath.slice(lastDot + 1).toLowerCase() : '';
  const publicId = resourceType === 'raw' ? fullPath : hasExt ? fullPath.slice(0, lastDot) : fullPath;

  return {
    cloudName,
    resourceType,
    deliveryType,
    publicId,
    format: ext,
    filename: pathParts[pathParts.length - 1],
  };
}

export async function GET(request) {
  const cookieStore = await cookies();
  if (cookieStore.get(ADMIN_COOKIE)?.value !== 'true') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const targetUrl = searchParams.get('url') || '';

  const cld = parseCloudinaryUrl(targetUrl);
  if (!cld) {
    return NextResponse.json({ error: 'Invalid Cloudinary document URL' }, { status: 400 });
  }

  try {
    // First try direct fetch (works for public images)
    let upstream = await fetch(targetUrl);

    // If Cloudinary blocks public delivery (e.g., 401 ACL failure for PDFs), use signed private_download_url
    if (!upstream.ok && process.env.CLOUDINARY_API_SECRET) {
      const signedDownloadUrl = cloudinary.utils.private_download_url(
        cld.publicId,
        cld.format || undefined,
        {
          resource_type: cld.resourceType,
          type: cld.deliveryType,
          expires_at: Math.floor(Date.now() / 1000) + 300,
        }
      );
      upstream = await fetch(signedDownloadUrl);
    }

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Unable to load document from Cloudinary (HTTP ${upstream.status}).` },
        { status: upstream.status }
      );
    }

    const buffer = await upstream.arrayBuffer();
    const contentType =
      upstream.headers.get('content-type') ||
      (cld.format === 'pdf' ? 'application/pdf' : 'application/octet-stream');

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `inline; filename="${cld.filename.replace(/"/g, '')}"`,
        'Cache-Control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('Admin document proxy error:', error);
    return NextResponse.json({ error: 'Failed to retrieve document.' }, { status: 500 });
  }
}
