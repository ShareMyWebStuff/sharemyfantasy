import "server-only";
import sharp from "sharp";

export const MAX_PHOTO_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTO_PIXELS = 25_000_000;
export const PHOTO_IMAGE_EDGE = 1600;
export const PHOTO_THUMBNAIL_EDGE = 320;

export class PhotoProcessingError extends Error {
  constructor(public readonly code: "TOO_LARGE" | "UNSUPPORTED_FORMAT" | "ANIMATED" | "TOO_MANY_PIXELS" | "INVALID_IMAGE") {
    const messages = {
      TOO_LARGE: "Choose a JPEG, PNG or WebP photo up to 10 MB.",
      UNSUPPORTED_FORMAT: "Choose a JPEG, PNG or WebP photo.",
      ANIMATED: "Choose a still photo. Animated or multi-page images are not supported.",
      TOO_MANY_PIXELS: "Choose a photo with 25 million pixels or fewer.",
      INVALID_IMAGE: "This photo could not be read. Choose a complete JPEG, PNG or WebP image.",
    };
    super(messages[code]);
    this.name = "PhotoProcessingError";
  }
}

export type ProcessedPhoto = Readonly<{
  imageBytes: Uint8Array;
  thumbnailBytes: Uint8Array;
  width: number;
  height: number;
  format: "webp";
}>;

function sniff(bytes: Buffer): "jpeg" | "png" | "webp" | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "png";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "webp";
  return null;
}

function rejectAnimatedPng(bytes: Buffer): void {
  // APNG is sometimes decoded as its first static frame by image libraries.
  // Reject its animation-control chunk explicitly instead of silently losing
  // frames. All offsets and chunk sizes are bounded by the uploaded bytes.
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(offset);
    if (size > bytes.length - offset - 12) throw new PhotoProcessingError("INVALID_IMAGE");
    const chunk = bytes.toString("ascii", offset + 4, offset + 8);
    if (chunk === "acTL") throw new PhotoProcessingError("ANIMATED");
    offset += size + 12;
    if (chunk === "IEND") return;
  }
  throw new PhotoProcessingError("INVALID_IMAGE");
}

function rejectAnimatedWebp(bytes: Buffer): void {
  if (bytes.readUInt32LE(4) !== bytes.length - 8) throw new PhotoProcessingError("INVALID_IMAGE");
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunk = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    if (size > bytes.length - offset - 8) throw new PhotoProcessingError("INVALID_IMAGE");
    if (chunk === "ANIM" || chunk === "ANMF" || (chunk === "VP8X" && size > 0 && (bytes[offset + 8] & 0x02) !== 0)) {
      throw new PhotoProcessingError("ANIMATED");
    }
    offset += 8 + size + (size % 2);
  }
  if (offset !== bytes.length) throw new PhotoProcessingError("INVALID_IMAGE");
}

function rejectMultiPictureJpeg(bytes: Buffer): void {
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset++] !== 0xff) return; // Full decoder rejects malformed data.
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xda || marker === 0xd9) return;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return;
    const size = bytes.readUInt16BE(offset);
    if (size < 2 || size > bytes.length - offset) return;
    if (marker === 0xe2 && size >= 6 && bytes.toString("ascii", offset + 2, offset + 6) === "MPF\0") {
      throw new PhotoProcessingError("ANIMATED");
    }
    offset += size;
  }
}

/** Decode, orient and replace the upload. Original bytes are never returned. */
export async function processPhoto(input: Uint8Array): Promise<ProcessedPhoto> {
  if (!(input instanceof Uint8Array) || input.byteLength === 0) throw new PhotoProcessingError("INVALID_IMAGE");
  if (input.byteLength > MAX_PHOTO_UPLOAD_BYTES) throw new PhotoProcessingError("TOO_LARGE");
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const format = sniff(bytes);
  if (!format) throw new PhotoProcessingError("UNSUPPORTED_FORMAT");
  if (format === "png") rejectAnimatedPng(bytes);
  if (format === "webp") rejectAnimatedWebp(bytes);
  if (format === "jpeg") rejectMultiPictureJpeg(bytes);
  try {
    const options = { failOn: "warning", limitInputPixels: MAX_PHOTO_PIXELS, animated: true, sequentialRead: true } as const;
    const metadata = await sharp(bytes, options).metadata();
    if (metadata.format !== format) throw new PhotoProcessingError("UNSUPPORTED_FORMAT");
    if ((metadata.pages ?? 1) !== 1 || (metadata.delay?.length ?? 0) > 0) throw new PhotoProcessingError("ANIMATED");
    if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_PHOTO_PIXELS) {
      throw new PhotoProcessingError("TOO_MANY_PIXELS");
    }
    // Sharp strips metadata unless a keepMetadata/withMetadata method is used.
    // Re-encoding requires an actual decode, so corrupt/truncated pixel data
    // cannot pass merely because its header reported an accepted format.
    const image = await sharp(bytes, options)
      .autoOrient()
      .resize({ width: PHOTO_IMAGE_EDGE, height: PHOTO_IMAGE_EDGE, fit: "inside", withoutEnlargement: true })
      .toColourspace("srgb")
      .webp({ quality: 85, effort: 4 })
      .timeout({ seconds: 10 })
      .toBuffer({ resolveWithObject: true });
    // The thumbnail is made from the already sanitized replacement, not the
    // source upload. Neither output retains EXIF/IPTC/XMP/ICC/GPS or a name.
    const thumbnail = await sharp(image.data, { failOn: "warning", limitInputPixels: MAX_PHOTO_PIXELS })
      .resize({ width: PHOTO_THUMBNAIL_EDGE, height: PHOTO_THUMBNAIL_EDGE, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85, effort: 4 })
      .timeout({ seconds: 10 })
      .toBuffer();
    if (image.data.byteLength > MAX_PHOTO_UPLOAD_BYTES || thumbnail.byteLength > MAX_PHOTO_UPLOAD_BYTES) {
      throw new PhotoProcessingError("TOO_LARGE");
    }
    return { imageBytes: image.data, thumbnailBytes: thumbnail, width: image.info.width, height: image.info.height, format: "webp" };
  } catch (error) {
    if (error instanceof PhotoProcessingError) throw error;
    if (error instanceof Error && /pixel limit/i.test(error.message)) throw new PhotoProcessingError("TOO_MANY_PIXELS");
    throw new PhotoProcessingError("INVALID_IMAGE");
  }
}
