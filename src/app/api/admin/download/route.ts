import { NextRequest, NextResponse } from 'next/server';
import { cloudinary } from '@/lib/cloudinary';

export const dynamic = 'force-dynamic';

function isAuthorized(req: NextRequest): boolean {
  const token = req.cookies.get('admin_token')?.value;
  const secret = req.headers.get('x-admin-secret');
  const adminSecret = process.env.ADMIN_SECRET;
  return token === 'authenticated' || Boolean(adminSecret && secret === adminSecret);
}

function detectResumeFileType(
  buf: Uint8Array,
  fallbackExt: string
): { ext: string; contentType: string } {
  // PDF magic: %PDF
  if (buf.length >= 4 && buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return { ext: 'pdf', contentType: 'application/pdf' };
  }
  // DOCX / OOXML magic: PK\x03\x04
  if (buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04) {
    return {
      ext: 'docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  // Legacy DOC / OLE2 magic: D0 CF 11 E0
  if (buf.length >= 4 && buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) {
    return { ext: 'doc', contentType: 'application/msword' };
  }

  const normalized = fallbackExt.toLowerCase();
  if (normalized === 'docx') {
    return {
      ext: 'docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  if (normalized === 'doc') {
    return { ext: 'doc', contentType: 'application/msword' };
  }
  return { ext: normalized || 'pdf', contentType: 'application/pdf' };
}

function parseCloudinaryAssetUrl(rawUrl: string): {
  resourceType: 'image' | 'raw' | 'video';
  deliveryType: 'upload' | 'authenticated' | 'private';
  publicId: string;
  ext: string;
  apiFormat: string;
} | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'res.cloudinary.com') {
      return null;
    }

    const match = parsed.pathname.match(
      /^\/([^/]+)\/(image|raw|video)\/(upload|authenticated|private)\/(?:[^/]+_[^/]+\/)*(?:v\d+\/)?(.+)$/
    );
    if (!match) return null;

    const expectedCloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    if (expectedCloud && match[1] !== expectedCloud) {
      return null;
    }

    const resourceType = match[2] as 'image' | 'raw' | 'video';
    const deliveryType = match[3] as 'upload' | 'authenticated' | 'private';
    const fullPath = decodeURIComponent(match[4]);

    const extMatch = fullPath.match(/\.([a-z0-9]+)$/i);
    const ext = extMatch ? extMatch[1] : '';
    // For Cloudinary `raw` resources, the extension (if any) is part of public_id itself,
    // whereas `image`/`video` resources separate public_id from format extension.
    const publicId =
      resourceType === 'raw'
        ? fullPath
        : ext
        ? fullPath.slice(0, -(ext.length + 1))
        : fullPath;
    const apiFormat = resourceType === 'raw' ? '' : ext;

    return { resourceType, deliveryType, publicId, ext, apiFormat };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = req.nextUrl.searchParams.get('url');
  const name = req.nextUrl.searchParams.get('name') || 'Resume';

  if (!url) {
    return NextResponse.json({ error: 'URL is required' }, { status: 400 });
  }

  const asset = parseCloudinaryAssetUrl(url);
  if (!asset) {
    return NextResponse.json({ error: 'Invalid or unsupported resume URL' }, { status: 400 });
  }

  try {
    // Generate an authenticated Cloudinary API download URL so restricted PDFs
    // under image/upload and raw files both succeed without 401 ACL errors.
    const privateDownloadUrl = cloudinary.utils.private_download_url(
      asset.publicId,
      asset.apiFormat,
      {
        resource_type: asset.resourceType,
        type: asset.deliveryType,
        attachment: true,
      }
    );

    let upstreamRes = await fetch(privateDownloadUrl, { cache: 'no-store' });

    if (!upstreamRes.ok) {
      upstreamRes = await fetch(url, { cache: 'no-store' });
    }

    if (!upstreamRes.ok) {
      return NextResponse.json(
        { error: `Failed to fetch resume from storage (HTTP ${upstreamRes.status})` },
        { status: 502 }
      );
    }

    const arrayBuffer = await upstreamRes.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const { ext, contentType } = detectResumeFileType(bytes, asset.ext);

    const safeName = name.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Candidate';
    const filename = `Resume_${safeName}.${ext}`;

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(bytes.byteLength),
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error) {
    console.error('Resume download error:', error);
    return NextResponse.json({ error: 'Failed to download resume file' }, { status: 500 });
  }
}
