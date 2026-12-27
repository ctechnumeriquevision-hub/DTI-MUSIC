export interface CompressImageOptions {
  maxWidth: number;
  maxHeight: number;
  maxLength: number;
  quality?: number;
  preferPng?: boolean;
}

export function isSafeImageUrl(url: string, maxLength = 180000): boolean {
  if (!url) return true;
  if (url.length > maxLength) return false;
  return (
    /^https:\/\/.+/.test(url) ||
    /^\.\/.+/.test(url) ||
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(url)
  );
}

/**
 * Compresses a user-selected image file on the client side using an offscreen canvas
 * so it fits safely within Firestore string limits without external storage CORS issues.
 */
export async function compressImageToDataUrl(
  file: File,
  {
    maxWidth,
    maxHeight,
    maxLength,
    quality = 0.85,
    preferPng = false,
  }: CompressImageOptions
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Veuillez choisir un fichier image (PNG, JPG ou WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
      el.src = objectUrl;
    });

    const srcW = Math.max(1, img.width || maxWidth);
    const srcH = Math.max(1, img.height || maxHeight);
    let scale = Math.min(1, maxWidth / srcW, maxHeight / srcH);

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Contexte graphique indisponible.');

    const qualities = [quality, 0.78, 0.68, 0.56];
    const scaleSteps = [1, 0.85, 0.7, 0.55];

    for (const sStep of scaleSteps) {
      const w = Math.max(1, Math.round(srcW * scale * sStep));
      const h = Math.max(1, Math.round(srcH * scale * sStep));
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      if (preferPng && sStep === 1) {
        const png = canvas.toDataURL('image/png');
        if (png.length <= maxLength && isSafeImageUrl(png, maxLength)) {
          return png;
        }
      }

      for (const q of qualities) {
        const webp = canvas.toDataURL('image/webp', q);
        if (webp.startsWith('data:image/webp;base64,') && webp.length <= maxLength) {
          return webp;
        }
        const jpeg = canvas.toDataURL('image/jpeg', q);
        if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= maxLength) {
          return jpeg;
        }
      }
    }

    throw new Error('Image trop volumineuse après compression. Essayez une image plus légère.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
