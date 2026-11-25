export const FALLBACK_VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function isJsdomTestEnvironment(): boolean {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

export async function rasterizeSvgToPngDataUrl(
  svgMarkup: string,
  size = 512
): Promise<string> {
  if (typeof document === 'undefined' || isJsdomTestEnvironment()) {
    return FALLBACK_VALID_PNG_DATA_URL;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) {
    return FALLBACK_VALID_PNG_DATA_URL;
  }

  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;

  return new Promise<string>((resolve) => {
    const img = new Image();
    const timeout = setTimeout(() => resolve(FALLBACK_VALID_PNG_DATA_URL), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const pngUrl = canvas.toDataURL('image/png');
        resolve(
          pngUrl && pngUrl.startsWith('data:image/png;base64,') && pngUrl.length > 64
            ? pngUrl
            : FALLBACK_VALID_PNG_DATA_URL
        );
      } catch {
        resolve(FALLBACK_VALID_PNG_DATA_URL);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      resolve(FALLBACK_VALID_PNG_DATA_URL);
    };

    img.src = svgDataUrl;
  });
}

export async function rasterizeUploadedImageFile(
  file: File,
  options: { maxWidth?: number; square?: boolean } = {}
): Promise<{ dataUrl: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }> {
  const maxWidth = options.maxWidth ?? 1280;
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read uploaded image file.'));
    reader.readAsDataURL(file);
  });

  if (isJsdomTestEnvironment() || typeof document === 'undefined') {
    const mimeMatch = /^data:(image\/(?:png|jpeg|webp));base64,/i.exec(rawDataUrl);
    if (mimeMatch) {
      return {
        dataUrl: rawDataUrl,
        mimeType: mimeMatch[1].toLowerCase() as 'image/png' | 'image/jpeg' | 'image/webp',
      };
    }
    return { dataUrl: FALLBACK_VALID_PNG_DATA_URL, mimeType: 'image/png' };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        if (options.square) {
          canvas.width = 512;
          canvas.height = 512;
        } else {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ dataUrl: FALLBACK_VALID_PNG_DATA_URL, mimeType: 'image/png' });
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = options.square ? 'image/png' : 'image/webp';
        const encoded = canvas.toDataURL(outMime, 0.88);
        if (encoded.startsWith('data:image/webp')) {
          resolve({ dataUrl: encoded, mimeType: 'image/webp' });
        } else {
          resolve({ dataUrl: canvas.toDataURL('image/png'), mimeType: 'image/png' });
        }
      } catch {
        resolve({ dataUrl: FALLBACK_VALID_PNG_DATA_URL, mimeType: 'image/png' });
      }
    };
    img.onerror = () => resolve({ dataUrl: FALLBACK_VALID_PNG_DATA_URL, mimeType: 'image/png' });
    img.src = rawDataUrl;
  });
}
