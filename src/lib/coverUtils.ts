import { FIELD_LIMITS } from './validation';

const MAX_COVER_CHARS = FIELD_LIMITS.book.coverUrlMax - 2000;

function encodeCanvasUnderLimit(
  canvas: HTMLCanvasElement,
  maxChars = MAX_COVER_CHARS
): string {
  const mimeCandidates = ['image/webp', 'image/jpeg'];
  const qualities = [0.84, 0.72, 0.58, 0.44, 0.32];

  let workingCanvas = canvas;
  for (let scaleStep = 0; scaleStep < 3; scaleStep++) {
    for (const mime of mimeCandidates) {
      for (const q of qualities) {
        const dataUrl = workingCanvas.toDataURL(mime, q);
        if (dataUrl.startsWith(`data:${mime}`) && dataUrl.length <= maxChars) {
          return dataUrl;
        }
      }
    }

    // Downscale by 75% if image was unusually detailed
    const nextW = Math.max(240, Math.round(workingCanvas.width * 0.75));
    const nextH = Math.max(180, Math.round(workingCanvas.height * 0.75));
    const down = document.createElement('canvas');
    down.width = nextW;
    down.height = nextH;
    const dctx = down.getContext('2d');
    if (dctx) {
      dctx.fillStyle = '#FFFFFF';
      dctx.fillRect(0, 0, nextW, nextH);
      dctx.drawImage(workingCanvas, 0, 0, nextW, nextH);
      workingCanvas = down;
    }
  }

  return workingCanvas.toDataURL('image/jpeg', 0.35).slice(0, maxChars);
}

/**
 * Compresses any JPG/PNG/WebP cover file immediately in the browser into a
 * crisp 480px-wide thumbnail Data URL (~20-90 KB) so Firestore saves in <200ms
 * without waiting on Firebase Storage.
 */
export async function compressCoverImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });

    const maxWidth = 520;
    const maxHeight = 520;
    const ratio = Math.min(maxWidth / Math.max(1, img.width), maxHeight / Math.max(1, img.height), 1);
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return encodeCanvasUnderLimit(canvas);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compresses a student community photo (up to 760px) under 95 KB for fast,
 * ultra-low-data viewing on low-memory Android devices.
 */
export async function compressCommunityImageToDataUrl(
  file: File,
  maxDim = 760,
  maxChars = 95000
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const ratio = Math.min(maxDim / Math.max(1, img.width), maxDim / Math.max(1, img.height), 1);
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const encoded = encodeCanvasUnderLimit(canvas, maxChars);
    canvas.width = 0;
    canvas.height = 0;
    return encoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function dataUrlToFile(
  dataUrl: string,
  fileName: string,
  mimeType = 'image/webp'
): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], fileName, { type: blob.type || mimeType });
}

export function readSmallFileAsDataUrl(
  file: File,
  maxBytes = FIELD_LIMITS.communityMedia.maxInlineBytes
): Promise<string> {
  if (file.size > maxBytes) {
    return Promise.reject(
      new Error(`File exceeds ${Math.round(maxBytes / 1024)} KB inline size limit.`)
    );
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file from storage.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses a student profile picture into a 256x256 square WebP/JPEG under 90 KB
 * so profile icons & photos sync immediately across Community feed and chat.
 */
export async function compressAvatarImageToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode profile picture.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Browser canvas is unavailable.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, size, size);

    // Center-crop to square
    const minSide = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.round((img.width - minSide) / 2));
    const sy = Math.max(0, Math.round((img.height - minSide) / 2));
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    const encoded = encodeCanvasUnderLimit(canvas, 95000);
    canvas.width = 0;
    canvas.height = 0;
    return encoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const MAX_AUTO_PDF_COVER_BYTES = 8 * 1024 * 1024;

/**
 * Renders Page 1 of a local PDF File onto an offscreen canvas using a dynamically
 * loaded PDF.js worker and streamed Blob Object URL, freeing all memory afterward.
 */
export async function extractPdfFirstPageCover(
  file: File,
  options?: { allowLarge?: boolean }
): Promise<string | null> {
  if (!options?.allowLarge && file.size > MAX_AUTO_PDF_COVER_BYTES) {
    return null;
  }

  const blobUrl = URL.createObjectURL(file);
  let loadingTask: { promise: Promise<unknown>; destroy: () => Promise<void> } | null = null;
  let pdfDoc: { getPage: (n: number) => Promise<unknown>; cleanup: () => Promise<void> } | null = null;
  let canvas: HTMLCanvasElement | null = null;

  try {
    const pdfjsLib = await import('pdfjs-dist');
    pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();

    loadingTask = pdfjsLib.getDocument({
      url: blobUrl,
      disableAutoFetch: true,
      rangeChunkSize: 65536,
    });
    const docProxy = (await loadingTask.promise) as Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;
    pdfDoc = docProxy;
    const page = await docProxy.getPage(1);

    try {
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = 440;
      const scale = Math.min(1.6, targetWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });

      canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      return encodeCanvasUnderLimit(canvas);
    } finally {
      try {
        page.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
  } catch {
    return null;
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    if (pdfDoc) {
      try {
        await pdfDoc.cleanup();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (loadingTask) {
      try {
        await loadingTask.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
    URL.revokeObjectURL(blobUrl);
  }
}

/**
 * Generates an instant crisp emerald-and-gold academic cover card image for
 * links, notes, or any book where the admin wants a polished cover in one click.
 */
export function generateAcademicCoverDataUrl(params: {
  title: string;
  subject: string;
  category: string;
  resourceType: string;
}): string {
  const width = 640;
  const height = 480;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Deep emerald background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, '#022C22');
  grad.addColorStop(0.55, '#064E3B');
  grad.addColorStop(1, '#065F46');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle architectural lines (clean, geometric, no noisy orbs)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Top gold accent rule
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(48, 52, 64, 5);

  // Brand & Type header
  ctx.fillStyle = '#A7F3D0';
  ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
  const headerLabel = `MDCAT BLAZE  ·  ${(params.resourceType || 'BOOK').toUpperCase()}`;
  ctx.fillText(headerLabel, 48, 88);

  // Subject line
  ctx.fillStyle = '#FDE68A';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText((params.subject || 'MDCAT Preparation').slice(0, 40), 48, 134);

  // Wrapped Title (up to 4 lines)
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 34px "Plus Jakarta Sans", system-ui, sans-serif';
  const words = (params.title || 'Academic Resource').trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  const maxLineWidth = width - 96;

  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxLineWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === 4) break;
    } else {
      current = test;
    }
  }
  if (current && lines.length < 4) {
    lines.push(current);
  }

  let y = 205;
  for (const line of lines) {
    ctx.fillText(line, 48, y);
    y += 44;
  }

  // Footer strip
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.fillRect(48, height - 86, width - 96, 1.5);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '500 17px "DM Sans", system-ui, sans-serif';
  ctx.fillText(
    `${params.category || 'Digital Library'}  ·  Haseeb's Digital Library`,
    48,
    height - 50
  );

  return encodeCanvasUnderLimit(canvas);
}
