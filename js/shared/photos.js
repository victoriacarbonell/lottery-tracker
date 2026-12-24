/**
 * Shrinks a photo from the camera or gallery to a JPEG data URL,
 * so dozens of tickets fit comfortably on the device and in backups.
 */
const MAX_SIDE_PX = 1600;
const TARGET_LENGTH = 400_000; // characters of data URL (≈ 300 KB)

/** @param {HTMLCanvasElement} canvas */
const drawingOn = (canvas) => /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));

/** Crops a photo to a centred square and shrinks it to a small JPEG, for a person's avatar. */
export async function compressAvatar(file, size = 256) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(size, side);
    canvas.height = canvas.width;
    drawingOn(canvas).drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function compressImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();

    let maxSide = MAX_SIDE_PX;
    let quality = 0.8;
    let dataUrl = '';
    // Lower size and quality step by step until the photo is small enough.
    for (let attempt = 0; attempt < 8; attempt++) {
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      drawingOn(canvas).drawImage(img, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length < TARGET_LENGTH) break;
      maxSide *= 0.8;
      quality = Math.max(0.5, quality - 0.05);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}
