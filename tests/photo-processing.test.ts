import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { MAX_PHOTO_PIXELS, MAX_PHOTO_UPLOAD_BYTES, PhotoProcessingError, processPhoto } from "../lib/photos/image-processing";

const rejects = (code: PhotoProcessingError["code"]) => (error: unknown) => error instanceof PhotoProcessingError && error.code === code;

function pngChunk(type: string, data: Buffer): Buffer {
  const content = Buffer.concat([Buffer.from(type), data]);
  let crc = 0xffffffff;
  for (const byte of content) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  return Buffer.concat([header, content, checksum]);
}

test("supported decoded formats become bounded WebP replacements and thumbnails without an original", async () => {
  for (const format of ["jpeg", "png", "webp"] as const) {
    const original = await sharp({ create: { width: 2000, height: 1000, channels: 3, background: "#d78b7b" } }).toFormat(format).toBuffer();
    const processed = await processPhoto(original);
    assert.deepEqual(Object.keys(processed).sort(), ["format", "height", "imageBytes", "thumbnailBytes", "width"]);
    assert.equal(processed.format, "webp");
    assert.equal(processed.width, 1600);
    assert.equal(processed.height, 800);
    const image = await sharp(processed.imageBytes).metadata();
    const thumbnail = await sharp(processed.thumbnailBytes).metadata();
    assert.equal(image.format, "webp");
    assert.deepEqual([thumbnail.width, thumbnail.height], [320, 160]);
    assert.equal(thumbnail.format, "webp");
    assert.notDeepEqual(processed.imageBytes, original);
  }
});

test("EXIF orientation is corrected and EXIF/GPS, IPTC, XMP and ICC metadata are removed from both outputs", async () => {
  const source = await sharp({ create: { width: 120, height: 80, channels: 3, background: "red" } })
    .jpeg().withMetadata({ orientation: 6 })
    .withExifMerge({ IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "0/1 7/1 0/1" } })
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:exif="http://ns.adobe.com/exif/1.0/" exif:GPSLatitude="51,30N"/></rdf:RDF></x:xmpmeta>')
    .toBuffer();
  const caption = Buffer.from("Synthetic IPTC fixture");
  const iptc = Buffer.concat([Buffer.from([0x1c, 2, 5, 0, caption.length]), caption]);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(iptc.length);
  const photoshop = Buffer.concat([Buffer.from("Photoshop 3.0\0"), Buffer.from("8BIM"), Buffer.from([4, 4, 0, 0]), size, iptc, ...(iptc.length % 2 ? [Buffer.alloc(1)] : [])]);
  const app13 = Buffer.alloc(4);
  app13[0] = 0xff; app13[1] = 0xed;
  app13.writeUInt16BE(photoshop.length + 2, 2);
  const original = Buffer.concat([source.subarray(0, 2), app13, photoshop, source.subarray(2)]);
  const before = await sharp(original).metadata();
  assert.equal(before.orientation, 6);
  assert.ok(before.exif);
  assert.ok(before.iptc);
  assert.ok(before.xmp);
  assert.ok(before.icc);
  const processed = await processPhoto(original);
  assert.deepEqual([processed.width, processed.height], [80, 120]);
  for (const bytes of [processed.imageBytes, processed.thumbnailBytes]) {
    const metadata = await sharp(bytes).metadata();
    assert.equal(metadata.orientation, undefined);
    assert.equal(metadata.exif, undefined);
    assert.equal(metadata.iptc, undefined);
    assert.equal(metadata.xmp, undefined);
    assert.equal(metadata.icc, undefined);
    assert.equal(metadata.format, "webp");
  }
});

test("oversize files, empty uploads and decoded pixel bombs fail before becoming replacements", async () => {
  await assert.rejects(processPhoto(Buffer.alloc(MAX_PHOTO_UPLOAD_BYTES + 1)), rejects("TOO_LARGE"));
  await assert.rejects(processPhoto(Buffer.alloc(0)), rejects("INVALID_IMAGE"));
  const tiny = await sharp({ create: { width: 1, height: 1, channels: 3, background: "white" } }).png().toBuffer();
  const header = Buffer.from(tiny.subarray(16, 29));
  header.writeUInt32BE(5001, 0);
  header.writeUInt32BE(5000, 4);
  assert.ok(5001 * 5000 > MAX_PHOTO_PIXELS);
  const bomb = Buffer.concat([tiny.subarray(0, 8), pngChunk("IHDR", header), tiny.subarray(33)]);
  await assert.rejects(processPhoto(bomb), rejects("TOO_MANY_PIXELS"));
});

test("format validation ignores claimed names/MIME and rejects SVG, GIF, AVIF and malformed or truncated images", async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>');
  const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64");
  const avif = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).avif().toBuffer();
  for (const bytes of [svg, gif, avif, Buffer.from("a fake image.jpg")]) {
    await assert.rejects(processPhoto(bytes), rejects("UNSUPPORTED_FORMAT"));
  }
  const jpeg = await sharp({ create: { width: 128, height: 128, channels: 3, background: "red" } }).jpeg().toBuffer();
  await assert.rejects(processPhoto(jpeg.subarray(0, jpeg.length - 20)), rejects("INVALID_IMAGE"));
  await assert.rejects(processPhoto(Buffer.from([0xff, 0xd8, 0xff, 0])), rejects("INVALID_IMAGE"));
});

test("animated WebP, APNG controls and multi-picture JPEG containers are rejected", async () => {
  const frames = Buffer.alloc(2 * 4 * 3, 20);
  frames.fill(220, 2 * 2 * 3);
  const animated = await sharp(frames, { raw: { width: 2, height: 4, channels: 3, pageHeight: 2 } })
    .webp({ loop: 0, delay: [100, 100] }).toBuffer();
  assert.equal((await sharp(animated, { animated: true }).metadata()).pages, 2);
  await assert.rejects(processPhoto(animated), rejects("ANIMATED"));
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).png().toBuffer();
  const control = Buffer.alloc(8);
  control.writeUInt32BE(2, 0);
  const apng = Buffer.concat([png.subarray(0, 33), pngChunk("acTL", control), png.subarray(33)]);
  await assert.rejects(processPhoto(apng), rejects("ANIMATED"));
  const jpeg = await sharp({ create: { width: 2, height: 2, channels: 3, background: "red" } }).jpeg().toBuffer();
  const mpo = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe2, 0, 6]), Buffer.from("MPF\0"), jpeg.subarray(2)]);
  await assert.rejects(processPhoto(mpo), rejects("ANIMATED"));
});
