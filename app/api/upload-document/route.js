import { NextResponse } from 'next/server';
import { v2 as cloudinary } from 'cloudinary';
import { MARATHON_EVENT, isMarathonRegistrationOpen } from '@/lib/marathon';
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
  const { allowed, retryAfter } = checkRateLimit(ip, 'upload', 30, 10 * 60_000);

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
    const isAuctionPhoto = label === 'auction-player-photo';

    if (!isAuctionPhoto && !isMarathonRegistrationOpen()) {
      return NextResponse.json(
        { error: MARATHON_EVENT.registrationClosedMessage },
        { status: 410 }
      );
    }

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

    if (isAuctionPhoto ? !isImage : !isImage && !isPdf) {
      return NextResponse.json(
        {
          error: isAuctionPhoto
            ? 'File must be an image (JPG, PNG, WEBP).'
            : 'Invalid file format. Please upload JPG, PNG, WEBP, or PDF.',
        },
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
        const uploadOptions = isAuctionPhoto
          ? {
              folder: 'auction_players/photos',
              resource_type: 'image',
              public_id: `${label}_${Date.now()}`,
              tags: ['auction-player-photo', label],
              quality: 'auto:good',
              fetch_format: 'auto',
            }
          : {
              folder: 'saphale_lions_hill_marathon_2026/documents',
              resource_type: 'auto',
              public_id: `${label || 'doc'}_${Date.now()}`,
              tags: ['saphale-lions-hill-marathon-2026', label || 'document'],
              ...(file.type !== 'application/pdf' && {
                quality: 'auto:good',
                fetch_format: 'auto',
              }),
            };

        const uploaded = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            uploadOptions,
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
