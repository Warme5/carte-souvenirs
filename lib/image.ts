export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // plafond : 2 Mo par photo
const MAX_INPUT_BYTES = 120 * 1024 * 1024; // on refuse les fichiers de plus de 120 Mo

// Ce que le sélecteur de fichiers propose : photos, Live Photos, photos animées et vidéos
export const MEDIA_ACCEPT = "image/*,video/*,.heic,.heif";

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;
const VIDEO_EXT = /\.(mov|mp4|m4v|webm|3gp)$/i;
const HEIC_RE = /(image\/hei[cf]|\.hei[cf]$)/i;

// Certains téléphones envoient les Live Photos avec un type vide ou « video/quicktime » :
// on regarde donc aussi l'extension du fichier, au lieu de refuser sur le seul type.
export function isSupportedMedia(file: File): boolean {
  const type = file.type.toLowerCase();
  return (
    type.startsWith("image/") ||
    type.startsWith("video/") ||
    IMAGE_EXT.test(file.name) ||
    VIDEO_EXT.test(file.name)
  );
}

export function isVideo(file: File): boolean {
  return file.type.toLowerCase().startsWith("video/") || VIDEO_EXT.test(file.name);
}

function isHeic(file: File | Blob): boolean {
  return HEIC_RE.test(file.type) || HEIC_RE.test((file as File).name ?? "");
}

type Decoded = {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

// Décode une image : méthode rapide, puis méthode universelle (balise <img>)
async function decodeImage(blob: Blob): Promise<Decoded> {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
  } catch {
    // navigateur plus ancien : on réessaie sans option
  }
  try {
    const bmp = await createImageBitmap(blob);
    return { source: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
  } catch {
    // on passe par une balise <img>
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await withTimeout(img.decode(), 20000, "Image illisible");
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

// Live Photo ou vidéo : on garde UNE image fixe (au milieu de la séquence)
async function decodeVideoFrame(file: Blob): Promise<Decoded> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    video.load();
    // Sur iPhone, la vidéo ne se charge qu'une fois « lancée » : on la lance sans son
    void video.play().catch(() => {});

    await withTimeout(
      new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.oncanplay = () => resolve();
        video.onerror = () => reject(new Error("Vidéo illisible"));
      }),
      15000,
      "Vidéo trop longue à lire"
    );
    video.pause();

    const target = Number.isFinite(video.duration) ? Math.min(video.duration / 2, 1.5) : 0;
    if (target > 0) {
      await withTimeout(
        new Promise<void>((resolve, reject) => {
          video.onseeked = () => resolve();
          video.onerror = () => reject(new Error("Vidéo illisible"));
          video.currentTime = target;
        }),
        15000,
        "Vidéo trop longue à lire"
      );
    }

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) throw new Error("Vidéo illisible");

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas indisponible");
    ctx.drawImage(video, 0, 0, width, height);
    return { source: canvas, width, height, release: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// HEIC/HEIF que le navigateur ne sait pas lire (Chrome, Android) : conversion en JPEG
async function heicToJpeg(file: Blob): Promise<Blob> {
  const { default: heic2any } = await import("heic2any");
  const out = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
  return Array.isArray(out) ? out[0] : out;
}

async function decode(file: File): Promise<Decoded> {
  if (file.size > MAX_INPUT_BYTES) throw new Error("Fichier trop volumineux");
  if (isVideo(file)) return decodeVideoFrame(file);
  try {
    return await decodeImage(file);
  } catch (e) {
    if (isHeic(file)) return decodeImage(await heicToJpeg(file));
    throw e;
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Compression impossible"))),
      "image/jpeg",
      quality
    );
  });
}

// Convertit une photo, une Live Photo (image fixe) ou une vidéo (image fixe) en JPEG
// de moins de maxBytes.
export async function compressImage(
  file: File,
  maxBytes = MAX_PHOTO_BYTES
): Promise<Blob> {
  const decoded = await decode(file);
  const MIN_SIDE = 640;
  let maxSide = 1600;

  try {
    for (;;) {
      const scale = Math.min(1, maxSide / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas indisponible");

      // Le JPEG n'a pas de transparence : fond blanc (sinon les PNG deviennent noirs)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(decoded.source, 0, 0, width, height);

      // On baisse la qualité d'abord, puis la taille si ça ne suffit pas
      for (const quality of [0.85, 0.75, 0.65, 0.55]) {
        const blob = await toBlob(canvas, quality);
        if (blob.size <= maxBytes) return blob;
      }

      if (maxSide <= MIN_SIDE) {
        throw new Error("Photo trop lourde même après compression");
      }
      maxSide = Math.max(MIN_SIDE, Math.round(maxSide * 0.8));
    }
  } finally {
    decoded.release();
  }
}
