export const IMAGE_ACCEPT_ATTR =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,.jpg,.jpeg,.png,.webp,.heic,.heif,.gif';

export const ALLOWED_IMAGE_EXTS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
  'gif',
]);

export const MAX_IMAGE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export type DetectedImageFormat = 'jpeg' | 'png' | 'webp' | 'gif' | 'heic';

export interface ImageHeaderInfo {
  format: DetectedImageFormat;
  mimeType: string;
  ext: string;
  animated: boolean;
}

export interface ValidatedImageResult {
  ext: string;
  mimeType: string;
  header: ImageHeaderInfo | null;
  isHeic: boolean;
  isWebp: boolean;
  isAnimated: boolean;
}

export const getImageFileExtension = (name?: string | null): string => {
  if (!name) return '';
  const clean = name.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
};

let cachedWebpSupport: boolean | null = null;
export const supportsWebpEncoding = (): boolean => {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  try {
    if (typeof document === 'undefined') {
      cachedWebpSupport = false;
      return false;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    cachedWebpSupport = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
};

export const detectImageHeader = async (blob: Blob): Promise<ImageHeaderInfo | null> => {
  try {
    const sliceLen = Math.min(64, blob.size);
    if (sliceLen < 4) return null;
    const buf = new Uint8Array(await blob.slice(0, sliceLen).arrayBuffer());

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { format: 'jpeg', mimeType: 'image/jpeg', ext: 'jpg', animated: false };
    }

    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      sliceLen >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { format: 'png', mimeType: 'image/png', ext: 'png', animated: false };
    }

    // WebP: RIFF....WEBP (and check ANIM chunk in VP8X header for animated WebP)
    const ascii = (start: number, end: number) =>
      String.fromCharCode(...buf.slice(start, Math.min(end, buf.length)));
    if (sliceLen >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
      const hasAnimChunk = sliceLen >= 34 && ascii(12, sliceLen).includes('ANIM');
      return {
        format: 'webp',
        mimeType: 'image/webp',
        ext: 'webp',
        animated: hasAnimChunk,
      };
    }

    // GIF: GIF87a / GIF89a
    if (sliceLen >= 6 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) {
      return { format: 'gif', mimeType: 'image/gif', ext: 'gif', animated: true };
    }

    // HEIC / HEIF (ISO BMFF ftyp)
    if (sliceLen >= 12 && ascii(4, 8) === 'ftyp') {
      const brands = ascii(8, Math.min(sliceLen, 48)).toLowerCase();
      if (/(heic|heix|hevc|hevx|mif1|msf1)/.test(brands)) {
        return {
          format: 'heic',
          mimeType: brands.startsWith('m') ? 'image/heif' : 'image/heic',
          ext: brands.startsWith('m') ? 'heif' : 'heic',
          animated: false,
        };
      }
    }
  } catch {}
  return null;
};

export const validateImageFile = async (
  file: Blob,
  fileName?: string,
  maxBytes = MAX_IMAGE_FILE_BYTES
): Promise<ValidatedImageResult> => {
  if (!file || file.size === 0) {
    throw new Error('O arquivo selecionado está vazio (0 bytes). Escolha outra imagem.');
  }
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`A imagem excede o limite de ${maxMb} MB.`);
  }

  const ext = getImageFileExtension(fileName);
  const mime = (file.type || '').toLowerCase().trim();
  const hasReliableMime = Boolean(mime && mime !== 'application/octet-stream');

  const validByMime =
    hasReliableMime &&
    (mime.startsWith('image/jpeg') ||
      mime.startsWith('image/jpg') ||
      mime.startsWith('image/png') ||
      mime.startsWith('image/webp') ||
      mime.startsWith('image/heic') ||
      mime.startsWith('image/heif') ||
      mime.startsWith('image/gif'));
  const validByExt = ALLOWED_IMAGE_EXTS.has(ext);

  const header = await detectImageHeader(file);

  if (!header && !validByMime && !validByExt) {
    throw new Error('Formato de imagem inválido. Envie JPG, PNG, WEBP, GIF, HEIC ou HEIF.');
  }

  const isHeic =
    header?.format === 'heic' ||
    (!header && (ext === 'heic' || ext === 'heif' || mime.includes('heic') || mime.includes('heif')));

  const isWebp =
    header?.format === 'webp' ||
    (!header && (ext === 'webp' || mime.startsWith('image/webp')));

  const isAnimated = Boolean(header?.animated || ext === 'gif' || mime === 'image/gif');

  const resolvedExt = header?.ext || (validByExt ? ext : isWebp ? 'webp' : 'jpg');
  const resolvedMime =
    header?.mimeType ||
    (validByMime ? mime : isWebp ? 'image/webp' : resolvedExt === 'png' ? 'image/png' : 'image/jpeg');

  return {
    ext: resolvedExt,
    mimeType: resolvedMime,
    header,
    isHeic,
    isWebp,
    isAnimated,
  };
};

const replaceFileExtension = (name: string, nextExt: string): string => {
  const clean = (name || 'imagem').trim() || 'imagem';
  const stripped = clean.replace(/\.[a-z0-9]{1,8}$/i, '');
  return `${stripped}.${nextExt}`;
};

const convertHeicBlob = async (
  file: Blob,
  fileName: string,
  header: ImageHeaderInfo | null
): Promise<{ blob: Blob; name: string }> => {
  // Handle mislabeled JPEG / PNG / WebP files wearing a .heic extension
  if (header && header.format !== 'heic') {
    return {
      blob: new Blob([file], { type: header.mimeType }),
      name: replaceFileExtension(fileName, header.ext),
    };
  }

  const { default: heic2any } = await import('heic2any');
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: 0.9,
  });
  const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
  if (!jpegBlob || jpegBlob.size === 0) {
    throw new Error('Conversão HEIC retornou vazio.');
  }
  return {
    blob: jpegBlob,
    name: replaceFileExtension(fileName, 'jpg'),
  };
};

const loadImageFromBlob = (blob: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Não foi possível decodificar esta imagem. Verifique o arquivo e tente novamente.'));
    };
    img.src = objectUrl;
  });

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> =>
  new Promise((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), mimeType, quality);
    } catch {
      resolve(null);
    }
  });

const resolveTargetMimeType = (
  preferredFormat: 'auto' | 'webp' | 'jpeg' | 'png'
): { mimeType: string; ext: string } => {
  if ((preferredFormat === 'webp' || preferredFormat === 'auto') && supportsWebpEncoding()) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  if (preferredFormat === 'png') {
    return { mimeType: 'image/png', ext: 'png' };
  }
  return { mimeType: 'image/jpeg', ext: 'jpg' };
};

export const compressImageToDataUrl = async (
  file: File,
  options?: {
    maxDimension?: number;
    quality?: number;
    preferredFormat?: 'auto' | 'webp' | 'jpeg' | 'png';
    maxBytes?: number;
    maxDataUrlChars?: number;
  }
): Promise<string> => {
  const maxDimension = options?.maxDimension ?? 320;
  const quality = options?.quality ?? 0.85;
  const preferredFormat = options?.preferredFormat ?? 'auto';
  const maxDataUrlChars = options?.maxDataUrlChars;

  const validated = await validateImageFile(file, file.name, options?.maxBytes);
  let sourceBlob: Blob = file;

  if (validated.isHeic) {
    try {
      const converted = await convertHeicBlob(file, file.name, validated.header);
      sourceBlob = converted.blob;
    } catch {
      throw new Error(
        'Não foi possível converter esta foto HEIC do iPhone. Envie em JPG, PNG ou WEBP.'
      );
    }
  }

  const img = await loadImageFromBlob(sourceBlob);
  const primary = resolveTargetMimeType(preferredFormat);
  const fallbackMime = preferredFormat === 'png' ? 'image/png' : 'image/jpeg';

  const encodeAt = (targetDim: number, targetQuality: number): string => {
    const scale = Math.min(1, targetDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto gráfico indisponível para processar a imagem.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const primaryDataUrl = canvas.toDataURL(primary.mimeType, targetQuality);
    if (primaryDataUrl.startsWith(`data:${primary.mimeType}`)) {
      return primaryDataUrl;
    }
    return canvas.toDataURL(fallbackMime, targetQuality);
  };

  let result = encodeAt(maxDimension, quality);
  if (!maxDataUrlChars || result.length <= maxDataUrlChars) {
    return result;
  }

  // Step down quality and dimension gently so avatars stay sharp while guaranteed compact for cloud sync
  const attempts: Array<{ dim: number; q: number }> = [
    { dim: maxDimension, q: Math.min(quality, 0.72) },
    { dim: Math.min(maxDimension, 256), q: 0.68 },
    { dim: Math.min(maxDimension, 224), q: 0.62 },
    { dim: Math.min(maxDimension, 192), q: 0.56 },
    { dim: Math.min(maxDimension, 160), q: 0.52 },
  ];

  for (const step of attempts) {
    const candidate = encodeAt(step.dim, step.q);
    if (candidate.length < result.length) {
      result = candidate;
    }
    if (result.length <= maxDataUrlChars) {
      return result;
    }
  }

  return result;
};

export const prepareChatImageForUpload = async (
  file: File,
  options?: {
    maxDimension?: number;
    quality?: number;
    compressThresholdBytes?: number;
    onHeicStart?: () => void;
    onHeicEnd?: () => void;
  }
): Promise<{
  blob: Blob;
  name: string;
  wasHeicConverted: boolean;
  wasCompressed: boolean;
}> => {
  const maxDimension = options?.maxDimension ?? 1920;
  const quality = options?.quality ?? 0.86;
  const compressThresholdBytes = options?.compressThresholdBytes ?? 900 * 1024; // 900 KB

  const validated = await validateImageFile(file, file.name, MAX_IMAGE_FILE_BYTES);

  let workingBlob: Blob = file;
  let workingName = file.name || `foto.${validated.ext}`;
  let wasHeicConverted = false;

  if (validated.isHeic) {
    options?.onHeicStart?.();
    try {
      const converted = await convertHeicBlob(file, workingName, validated.header);
      workingBlob = converted.blob;
      workingName = converted.name;
      wasHeicConverted = true;
    } catch {
      throw new Error(
        'Não foi possível converter esta foto HEIC do iPhone. Envie em JPG, PNG ou WEBP.'
      );
    } finally {
      options?.onHeicEnd?.();
    }
  } else if (!getImageFileExtension(workingName) || (validated.header && validated.header.ext !== getImageFileExtension(workingName))) {
    workingName = replaceFileExtension(workingName, validated.ext);
  }

  // Preserve animated GIF / animated WebP frames without flattening onto canvas
  if (validated.isAnimated) {
    const typedBlob =
      workingBlob.type === validated.mimeType
        ? workingBlob
        : new Blob([workingBlob], { type: validated.mimeType });
    return {
      blob: typedBlob,
      name: workingName,
      wasHeicConverted,
      wasCompressed: false,
    };
  }

  // Run canvas resize/compression pipeline for static images (JPG, PNG, WebP, converted HEIC)
  try {
    const img = await loadImageFromBlob(workingBlob);
    const needsResize = Math.max(img.width, img.height) > maxDimension;
    const needsCompression = needsResize || workingBlob.size > compressThresholdBytes;

    if (!needsCompression) {
      const typedBlob =
        workingBlob.type === validated.mimeType || wasHeicConverted
          ? workingBlob
          : new Blob([workingBlob], { type: validated.mimeType });
      return {
        blob: typedBlob,
        name: workingName,
        wasHeicConverted,
        wasCompressed: false,
      };
    }

    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
    canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: workingBlob, name: workingName, wasHeicConverted, wasCompressed: false };
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    // Keep WebP as WebP when encoding is supported; otherwise use WebP/JPEG via auto
    const targetFormat: 'webp' | 'auto' | 'jpeg' = validated.isWebp ? 'webp' : 'auto';
    const target = resolveTargetMimeType(targetFormat);
    const compressedBlob = await canvasToBlob(canvas, target.mimeType, quality);

    if (compressedBlob && compressedBlob.size > 0 && (needsResize || compressedBlob.size < workingBlob.size)) {
      return {
        blob: compressedBlob,
        name: replaceFileExtension(workingName, target.ext),
        wasHeicConverted,
        wasCompressed: true,
      };
    }
  } catch {
    // Fallback to original validated blob if canvas decode fails on edge-case browser
  }

  return {
    blob: workingBlob,
    name: workingName,
    wasHeicConverted,
    wasCompressed: false,
  };
};
