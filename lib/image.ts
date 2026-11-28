export const MAX_PHOTO_BYTES = 2 * 1024 * 1024; // plafond : 2 Mo par photo

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Compression impossible"))),
      "image/jpeg",
      quality
    );
  });
}

// Convertit n'importe quelle image (JPEG, PNG, WebP…) en JPEG de moins de maxBytes.
export async function compressImage(
  file: File,
  maxBytes = MAX_PHOTO_BYTES
): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const MIN_SIDE = 640;
  let maxSide = 1600;

  try {
    for (;;) {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas indisponible");

      // Le JPEG n'a pas de transparence : fond blanc (sinon les PNG deviennent noirs)
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);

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
    bitmap.close();
  }
}
