// A photo made smaller before it goes to the service (a phone's photo is many megabytes); one the browser cannot read goes
// as it is.

const JPEG_QUALITY = 0.85;

/** longSide: the most pixels its longer side keeps. */
export async function shrinkPhoto(file: File, longSide: number): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, {imageOrientation: 'from-image'});
    const k = Math.min(1, longSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * k);
    canvas.height = Math.round(bitmap.height * k);
    // A new canvas always gives its 2D context.
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const small = await new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
    );
    return small || file;
  } catch {
    return file;
  }
}
