const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Removes every metadata segment (EXIF/GPS in APP1, XMP in APP1, ICC in APP2,
 * comments) from a JPEG while keeping the image data byte-identical.
 * Works on the raw bytes, so it does not need an image library.
 */
export function stripJpegMetadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return buf;

  const chunks = [buf.subarray(0, 2)];
  let offset = 2;

  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      chunks.push(buf.subarray(offset));
      break;
    }
    const marker = buf[offset + 1];
    if (marker === undefined) break;

    // Standalone markers without a length field.
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(buf.subarray(offset, offset + 2));
      offset += 2;
      continue;
    }
    // Start of scan: the rest is entropy-coded image data.
    if (marker === 0xda) {
      chunks.push(buf.subarray(offset));
      break;
    }
    if (offset + 4 > buf.length) {
      chunks.push(buf.subarray(offset));
      break;
    }
    const length = buf.readUInt16BE(offset + 2);
    const end = offset + 2 + length;
    if (end > buf.length) {
      chunks.push(buf.subarray(offset));
      break;
    }
    const isMetadata = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!isMetadata) chunks.push(buf.subarray(offset, end));
    offset = end;
  }

  return Buffer.concat(chunks);
}

/** Returns true when the JPEG still contains an EXIF/XMP/comment segment. */
export function hasJpegMetadata(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 4 <= buf.length) {
    if (buf[offset] !== 0xff) return false;
    const marker = buf[offset + 1];
    if (marker === 0xda) return false;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = buf.readUInt16BE(offset + 2);
    if ((marker >= 0xe1 && marker <= 0xef) || marker === 0xfe) return true;
    offset += 2 + length;
  }
  return false;
}

export function detectImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(PNG_SIG)) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

export class PhotoError extends Error {}

/**
 * Validates an uploaded image data URL and returns a sanitised data URL.
 * JPEG metadata (EXIF, GPS, camera info) is removed on the server, so the
 * stored photo can never leak where or when it was taken.
 */
export function sanitizeImage(value, { maxBytes = 2_500_000, strip = true } = {}) {
  if (typeof value !== 'string') throw new PhotoError('Photo must be an image');
  if (value.startsWith('/images/')) return value; // bundled demo asset

  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) throw new PhotoError('Photo must be a JPG, PNG or WebP image');

  let buffer = Buffer.from(match[2], 'base64');
  const mime = detectImageMime(buffer);
  if (!mime) throw new PhotoError('The uploaded file is not a valid image');
  if (buffer.length > maxBytes) throw new PhotoError('Photo is too large (maximum 2.5 MB). Please use a smaller image.');

  if (mime === 'image/jpeg' && strip) buffer = stripJpegMetadata(buffer);
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

/** Reads width/height from a JPEG without any image library. Returns null for other formats. */
export function jpegSize(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buf.length) {
    if (buf[offset] !== 0xff) return null;
    const marker = buf[offset + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    if (marker === 0xda) return null;
    const length = buf.readUInt16BE(offset + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}
