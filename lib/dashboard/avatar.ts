/*
 * The one way a picked photo becomes a profile picture (brief A3), used by the
 * onboarding's profile step and Settings › Ogólne. The original may be up to
 * 4 MB; it is cropped to a centred square and re-encoded as a 512px JPEG, so
 * EXIF and location data never leave the browser. The server keeps its own
 * 1 MB cap on the stored bytes (AVATAR_MAX_BYTES in me.server.ts).
 */

export const AVATAR_SOURCE_MAX_BYTES = 4 * 1024 * 1024;
const AVATAR_SIZE = 512;
const AVATAR_QUALITY = 0.85;

/** png, jpeg and webp everywhere; heic/heif and avif only where the browser can decode them (decoding decides). */
export const AVATAR_ACCEPT = ["image/png", "image/jpeg", "image/webp", "image/avif", "image/heic", "image/heif", ".heic", ".heif"].join(",");

const IMAGE_TYPE = /^image\/(png|jpeg|webp|avif|heic|heif)$/;
/** Some browsers leave a HEIC photo's type empty; its name still says what it is. */
const IMAGE_NAME = /\.(png|jpe?g|webp|avif|heic|heif)$/i;

export const AVATAR_ERRORS = {
  notImage: "Wybierz plik ze zdjęciem.",
  tooBig: "Zdjęcie może mieć maks. 4 MB.",
  unreadable: "Nie udało się wczytać tego zdjęcia.",
} as const;

export class AvatarError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AvatarError";
  }
}

/** The picked file as a 512px square JPEG data URL, or an AvatarError carrying the line to show. */
export async function avatarFromFile(file: File): Promise<string> {
  if (file.type ? !IMAGE_TYPE.test(file.type) : !IMAGE_NAME.test(file.name)) throw new AvatarError(AVATAR_ERRORS.notImage);
  if (file.size > AVATAR_SOURCE_MAX_BYTES) throw new AvatarError(AVATAR_ERRORS.tooBig);

  let bitmap: ImageBitmap;
  try {
    // from-image applies the photo's EXIF rotation before the metadata is dropped.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new AvatarError(AVATAR_ERRORS.unreadable);
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const context = canvas.getContext("2d");
    if (!context) throw new AvatarError(AVATAR_ERRORS.unreadable);
    // A transparent PNG gets a white ground instead of JPEG's black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    context.imageSmoothingQuality = "high";
    const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
    return canvas.toDataURL("image/jpeg", AVATAR_QUALITY);
  } finally {
    bitmap.close();
  }
}
