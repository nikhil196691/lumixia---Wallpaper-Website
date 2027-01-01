import crypto from 'crypto';
import sharp from 'sharp';

export interface ValidatedImageResult {
  originalBuffer: Buffer;
  thumbnailBuffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
  width: number;
  height: number;
  resolution: string;
  deviceType: 'desktop' | 'mobile' | 'ultrawide';
  fileSize: number;
  fileHash: string;
  dominantColor: string;
}

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MIN_LONG_SIDE = 800;
const MIN_SHORT_SIDE = 600;
const MAX_DIMENSION = 10000;

function detectMagicMime(buffer: Buffer): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; extension: 'jpg' | 'png' | 'webp' } | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function classifyDeviceType(width: number, height: number): 'desktop' | 'mobile' | 'ultrawide' {
  if (height > width) return 'mobile';
  if (width / Math.max(height, 1) >= 2.1) return 'ultrawide';
  return 'desktop';
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

export async function validateAndProcessImage(
  inputBuffer: Buffer,
  options?: { allowLowerMinRes?: boolean },
): Promise<ValidatedImageResult> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (inputBuffer.length > MAX_FILE_BYTES) {
    throw new Error('Image exceeds the 25 MB maximum file size limit.');
  }

  const magic = detectMagicMime(inputBuffer);
  if (!magic) {
    throw new Error('Unsupported or corrupted file format. Only valid JPEG, PNG, and WebP images are permitted.');
  }

  // Compute SHA-256 on normalized raw upload first for deterministic dedupe
  const fileHash = crypto.createHash('sha256').update(inputBuffer).digest('hex');

  const metadata = await sharp(inputBuffer, {
    failOn: 'error',
    limitInputPixels: 100_000_000,
  })
    .metadata()
    .catch(() => null);

  if (!metadata) {
    throw new Error('Image decoding failed. The file may be corrupted or malformed.');
  }

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;

  if (!width || !height) {
    throw new Error('Unable to read valid image dimensions.');
  }

  if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
    throw new Error(`Image dimensions exceed the maximum allowed ${MAX_DIMENSION}x${MAX_DIMENSION}px.`);
  }

  if (!options?.allowLowerMinRes) {
    const longSide = Math.max(width, height);
    const shortSide = Math.min(width, height);
    if (longSide < MIN_LONG_SIDE || shortSide < MIN_SHORT_SIDE) {
      throw new Error(
        `Minimum wallpaper resolution is ${MIN_LONG_SIDE}x${MIN_SHORT_SIDE}px (received ${width}x${height}px).`,
      );
    }
  }

  // Re-encode clean metadata-stripped original to neutralize embedded payloads while preserving quality
  let cleanOriginal: Buffer;
  const pipeline = sharp(inputBuffer, { failOn: 'error' }).rotate();
  if (magic.extension === 'png') {
    cleanOriginal = await pipeline.png({ compressionLevel: 8 }).toBuffer();
  } else if (magic.extension === 'webp') {
    cleanOriginal = await pipeline.webp({ quality: 94 }).toBuffer();
  } else {
    cleanOriginal = await pipeline.jpeg({ quality: 94, mozjpeg: true }).toBuffer();
  }

  // Generate optimized WebP thumbnail (max 720px on longest edge)
  const thumbPipeline = sharp(cleanOriginal).resize({
    width: width >= height ? 720 : undefined,
    height: height > width ? 720 : undefined,
    fit: 'inside',
    withoutEnlargement: true,
  });
  const thumbnailBuffer = await thumbPipeline.webp({ quality: 82 }).toBuffer();

  // Extract dominant color
  let dominantColor = '#1E293B';
  try {
    const stats = await sharp(thumbnailBuffer).stats();
    if (stats.dominant) {
      dominantColor = rgbToHex(stats.dominant.r, stats.dominant.g, stats.dominant.b);
    }
  } catch {
    // Keep neutral fallback
  }

  return {
    originalBuffer: cleanOriginal,
    thumbnailBuffer,
    mimeType: magic.mimeType,
    extension: magic.extension,
    width,
    height,
    resolution: `${width}x${height}`,
    deviceType: classifyDeviceType(width, height),
    fileSize: cleanOriginal.length,
    fileHash,
    dominantColor,
  };
}

export async function generateThumbnailOnly(inputBuffer: Buffer): Promise<{
  thumbnailBuffer: Buffer;
  width: number;
  height: number;
  fileSize: number;
  fileHash: string;
  dominantColor: string;
}> {
  const metadata = await sharp(inputBuffer).metadata();
  const width = metadata.width ?? 1920;
  const height = metadata.height ?? 1080;
  const fileHash = crypto.createHash('sha256').update(inputBuffer).digest('hex');

  const thumbnailBuffer = await sharp(inputBuffer)
    .resize({
      width: width >= height ? 720 : undefined,
      height: height > width ? 720 : undefined,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .webp({ quality: 82 })
    .toBuffer();

  const stats = await sharp(thumbnailBuffer).stats();
  const dominantColor = stats.dominant
    ? rgbToHex(stats.dominant.r, stats.dominant.g, stats.dominant.b)
    : '#1E293B';

  return {
    thumbnailBuffer,
    width,
    height,
    fileSize: inputBuffer.length,
    fileHash,
    dominantColor,
  };
}

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_LIVE_BYTES = 40 * 1024 * 1024; // 40 MB

export async function processAvatarImage(inputBuffer: Buffer): Promise<Buffer> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('Avatar file is empty.');
  }
  if (inputBuffer.length > MAX_AVATAR_BYTES) {
    throw new Error('Avatar image must not exceed 5 MB.');
  }
  const magic = detectMagicMime(inputBuffer);
  if (!magic) {
    throw new Error('Only valid JPEG, PNG, and WebP avatar images are allowed.');
  }
  const metadata = await sharp(inputBuffer, { failOn: 'error', limitInputPixels: 25_000_000 })
    .metadata()
    .catch(() => null);
  if (!metadata || !metadata.width || !metadata.height) {
    throw new Error('Invalid or corrupted avatar image.');
  }
  return sharp(inputBuffer, { failOn: 'error' })
    .rotate()
    .resize(256, 256, { fit: 'cover', position: 'centre' })
    .webp({ quality: 86 })
    .toBuffer();
}

export interface ValidatedLiveMediaResult {
  originalBuffer: Buffer;
  thumbnailBuffer: Buffer | null;
  mimeType: 'video/mp4' | 'video/webm' | 'image/gif';
  extension: 'mp4' | 'webm' | 'gif';
  width: number;
  height: number;
  resolution: string;
  deviceType: 'desktop' | 'mobile' | 'ultrawide';
  fileSize: number;
  fileHash: string;
  dominantColor: string;
}

function detectLiveMagic(buffer: Buffer): { mimeType: 'video/mp4' | 'video/webm' | 'image/gif'; extension: 'mp4' | 'webm' | 'gif' } | null {
  if (buffer.length < 12) return null;
  // GIF: GIF87a or GIF89a
  const head6 = buffer.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { mimeType: 'image/gif', extension: 'gif' };
  }
  // WebM / EBML: 1A 45 DF A3
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { mimeType: 'video/webm', extension: 'webm' };
  }
  // MP4 / ISO BMFF: bytes 4..8 == 'ftyp'
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { mimeType: 'video/mp4', extension: 'mp4' };
  }
  return null;
}

export async function validateAndProcessLiveMedia(
  inputBuffer: Buffer,
  posterBuffer?: Buffer | null,
  hintDims?: { width?: number; height?: number },
): Promise<ValidatedLiveMediaResult> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('Uploaded live wallpaper file is empty.');
  }
  if (inputBuffer.length > MAX_LIVE_BYTES) {
    throw new Error('Live wallpaper exceeds the 40 MB maximum file size limit.');
  }
  const magic = detectLiveMagic(inputBuffer);
  if (!magic) {
    throw new Error('Unsupported live wallpaper format. Upload a valid MP4, WebM, or GIF file.');
  }

  const fileHash = crypto.createHash('sha256').update(inputBuffer).digest('hex');

  if (magic.extension === 'gif') {
    const metadata = await sharp(inputBuffer, { failOn: 'error', limitInputPixels: 50_000_000 })
      .metadata()
      .catch(() => null);
    if (!metadata || !metadata.width || !metadata.height) {
      throw new Error('GIF decoding failed. The file may be corrupted.');
    }
    const width = metadata.width;
    const height = metadata.height;
    const thumbnailBuffer = await sharp(inputBuffer, { pages: 1 })
      .resize({
        width: width >= height ? 720 : undefined,
        height: height > width ? 720 : undefined,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
    let dominantColor = '#1E293B';
    try {
      const stats = await sharp(thumbnailBuffer).stats();
      if (stats.dominant) dominantColor = rgbToHex(stats.dominant.r, stats.dominant.g, stats.dominant.b);
    } catch {
      // Keep neutral fallback
    }
    return {
      originalBuffer: inputBuffer,
      thumbnailBuffer,
      mimeType: magic.mimeType,
      extension: magic.extension,
      width,
      height,
      resolution: `${width}x${height}`,
      deviceType: classifyDeviceType(width, height),
      fileSize: inputBuffer.length,
      fileHash,
      dominantColor,
    };
  }

  // Video (MP4/WebM): optionally generate WebP poster thumbnail from provided poster image
  let thumbnailBuffer: Buffer | null = null;
  let width = Math.max(0, Math.min(MAX_DIMENSION, Math.round(hintDims?.width || 0)));
  let height = Math.max(0, Math.min(MAX_DIMENSION, Math.round(hintDims?.height || 0)));
  let dominantColor = '#0F172A';

  if (posterBuffer && posterBuffer.length > 0) {
    const poster = await validateAndProcessImage(posterBuffer, { allowLowerMinRes: true });
    thumbnailBuffer = poster.thumbnailBuffer;
    dominantColor = poster.dominantColor;
    if (!width || !height) {
      width = poster.width;
      height = poster.height;
    }
  }

  if (!width || !height) {
    width = 1920;
    height = 1080;
  }

  return {
    originalBuffer: inputBuffer,
    thumbnailBuffer,
    mimeType: magic.mimeType,
    extension: magic.extension,
    width,
    height,
    resolution: `${width}x${height}`,
    deviceType: classifyDeviceType(width, height),
    fileSize: inputBuffer.length,
    fileHash,
    dominantColor,
  };
}
