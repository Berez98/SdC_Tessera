export type ImageCompressionErrorCode =
  | "unsupported"
  | "too-large"
  | "invalid-image"
  | "webp-unavailable"
  | "compressed-too-large";

export class ImageCompressionError extends Error {
  readonly code: ImageCompressionErrorCode;

  constructor(
    code: ImageCompressionErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ImageCompressionError";
    this.code = code;
  }
}

const MAX_ORIGINAL_SIZE = 10 * 1024 * 1024;
const WEBP_QUALITY = 0.8;
const MAX_PHOTO_COMPRESSED_SIZE = 1024 * 1024;
const MAX_PHOTO_DIMENSION = 1600;
const MAX_AVATAR_COMPRESSED_SIZE = 512 * 1024;
const MAX_AVATAR_DIMENSION = 400;

function canvasToWebp(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new ImageCompressionError(
          "webp-unavailable",
          "Il browser non e riuscito a comprimere la foto in WebP.",
        ));
        return;
      }
      if (blob.type !== "image/webp") {
        reject(new ImageCompressionError(
          "webp-unavailable",
          "Il browser non supporta la compressione WebP richiesta.",
        ));
        return;
      }
      resolve(blob);
    }, "image/webp", WEBP_QUALITY);
  });
}

async function decodeForCompression(file: File, oversizeMessage: string): Promise<ImageBitmap> {
  if (file.size > MAX_ORIGINAL_SIZE) {
    throw new ImageCompressionError("too-large", oversizeMessage);
  }
  if (
    typeof window === "undefined"
    || typeof createImageBitmap !== "function"
    || typeof document === "undefined"
  ) {
    throw new ImageCompressionError(
      "unsupported",
      "La compressione delle foto richiede un browser compatibile.",
    );
  }

  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ImageCompressionError(
      "invalid-image",
      "Il file selezionato non e un'immagine decodificabile.",
    );
  }
}

async function renderWebp(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void,
  maxCompressedSize: number,
  oversizeMessage: string,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new ImageCompressionError(
        "unsupported",
        "Il browser non supporta Canvas 2D.",
      );
    }

    draw(context);
    const compressed = await canvasToWebp(canvas);
    if (compressed.size >= maxCompressedSize) {
      throw new ImageCompressionError("compressed-too-large", oversizeMessage);
    }
    return compressed;
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function compressImage(file: File): Promise<Blob> {
  const bitmap = await decodeForCompression(file, "La foto originale non puo superare 10 MiB.");
  const scale = Math.min(1, MAX_PHOTO_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  return renderWebp(bitmap, width, height, (context) => {
    context.drawImage(bitmap, 0, 0, width, height);
  }, MAX_PHOTO_COMPRESSED_SIZE, "La foto compressa deve essere inferiore a 1 MiB.");
}

export async function compressAvatar(file: File): Promise<Blob> {
  const bitmap = await decodeForCompression(file, "L'avatar originale non puo superare 10 MiB.");
  const side = Math.min(bitmap.width, bitmap.height);
  const originX = Math.floor((bitmap.width - side) / 2);
  const originY = Math.floor((bitmap.height - side) / 2);
  const size = Math.max(1, Math.round(side * Math.min(1, MAX_AVATAR_DIMENSION / side)));

  return renderWebp(bitmap, size, size, (context) => {
    context.drawImage(bitmap, originX, originY, side, side, 0, 0, size, size);
  }, MAX_AVATAR_COMPRESSED_SIZE, "L'avatar compresso deve essere inferiore a 512 KB.");
}
