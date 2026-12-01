import { NextResponse } from 'next/server';
import { v2 as cloudinary } from 'cloudinary';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 30;

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export async function POST(request) {
  const ip = getClientIp(request);
  const { allowed, retryAfter } = checkRateLimit(ip, 'upload', 15, 10 * 60_000);

  if (!allowed) {
    return NextResponse.json(
      { error: `Too many upload attempts. Please wait ${retryAfter} seconds.` },
      { status: 429, headers: { 'Retry-After': String(retryAfter) } }
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    const label = String(formData.get('label') || 'document').replace(/[^a-zA-Z0-9_-]/g, '');

    if (!file || typeof file === 'string') {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    const allowedImageTypes = [
      'image/jpeg',
      'image/jpg',
      'image/png',
      'image/webp',
      'image/pjpeg',
      'image/x-png',
      'image/heic',
      'image/heif',
    ];
    const isImage = file.type?.startsWith('image/') || allowedImageTypes.includes(file.type);
    const isPdf = file.type === 'application/pdf';

    if (!isImage && !isPdf) {
      return NextResponse.json(
        { error: 'Invalid file format. Please upload JPG, PNG, WEBP, or PDF.' },
        { status: 400 }
      );
    }

    const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: 'File is too large. Maximum allowed size is 5 MB.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const hasCloudinary = Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    );

    if (hasCloudinary) {
      try {
        const uploaded = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              folder: 'saphale_lions_hill_marathon_2026/documents',
              resource_type: 'auto',
              public_id: `${label || 'doc'}_${Date.now()}`,
              tags: ['saphale-lions-hill-marathon-2026', label || 'document'],
              ...(file.type !== 'application/pdf' && {
                quality: 'auto:good',
                fetch_format: 'auto',
              }),
            },
            (error, result) => {
              if (error) reject(error);
              else resolve(result);
            }
          );
          uploadStream.end(buffer);
        });

        return NextResponse.json({
          success: true,
          url: uploaded.secure_url,
          publicId: uploaded.public_id,
          label,
        });
      } catch (cloudErr) {
        console.warn('Cloudinary upload failed, falling back to base64 Data URL:', cloudErr.message);
      }
    }

    const mimeType = file.type || 'image/jpeg';
    const base64Url = `data:${mimeType};base64,${buffer.toString('base64')}`;

    return NextResponse.json({
      success: true,
      url: base64Url,
      label,
    });
  } catch (error) {
    console.error('Document upload error:', error);
    return NextResponse.json(
      { error: 'Unable to process document upload. Please try again.' },
      { status: 500 }
    );
  }
}
