/**
 * Client-side photo pipeline.
 *
 * 1. Read the file with the FileReader API.
 * 2. Draw it to a canvas at a maximum of 1280 px, blurred (privacy for need
 *    reports) and re-encoded as JPEG.
 * 3. The canvas re-encode drops EXIF/GPS metadata, and the server sanitises the
 *    bytes again so nothing can slip through.
 */
export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No file selected.'));
      return;
    }
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please choose a JPG, PNG or WebP photo.'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('That photo is larger than 12 MB. Please choose a smaller one.'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The photo could not be read. Please try another one.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a valid image.'));
      img.onload = () => resolve(img);
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export async function processImage(file, { maxSize = 1280, quality = 0.82, blur = 0 } = {}) {
  const img = await loadImageFile(file);
  const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  if (blur > 0) {
    // Blur radius scales with the image so the effect looks the same on any photo.
    ctx.filter = `blur(${Math.max(2, Math.round((blur * Math.max(width, height)) / 420))}px)`;
  }
  ctx.drawImage(img, 0, 0, width, height);
  ctx.filter = 'none';

  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  // Keep the payload under ~900 KB so the JSON body stays small.
  let q = quality;
  while (dataUrl.length > 1_150_000 && q > 0.4) {
    q -= 0.12;
    dataUrl = canvas.toDataURL('image/jpeg', Math.max(0.4, q));
  }
  return { dataUrl, width, height, bytes: Math.round((dataUrl.length * 3) / 4) };
}

/** Data URL -> Blob, used for downloads such as the stats CSV. */
export function dataUrlToBlob(dataUrl) {
  const [head, b64] = String(dataUrl).split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bytes = atob(b64 || '');
  const arr = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) arr[i] = bytes.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export function downloadBlob(content, filename, type = 'text/csv;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Fallback image per category, served from the bundled public folder. */
export const CATEGORY_IMAGES = {
  cooked: '/images/food/cooked.jpg',
  bakery: '/images/food/bakery.jpg',
  produce: '/images/food/produce.jpg',
  dairy: '/images/food/dairy.jpg',
  packaged: '/images/food/packaged.jpg',
  sweets: '/images/food/sweets.jpg',
  raw: '/images/food/raw.jpg',
  beverages: '/images/food/beverages.jpg',
};

export const photoFor = (listing) => listing?.photo || CATEGORY_IMAGES[listing?.category] || CATEGORY_IMAGES.cooked;
