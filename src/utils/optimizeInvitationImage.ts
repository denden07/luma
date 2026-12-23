const MAX_DIMENSION = 2048;
const MAX_BYTES = 2 * 1024 * 1024;
const QUALITY = 0.82;

export class ImageOptimizationError extends Error {}

export async function optimizeInvitationImage(file: File): Promise<File> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new ImageOptimizationError('Choose a JPEG, PNG, or WebP image.');
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new ImageOptimizationError('Could not read the image. Please choose another file.'));
      image.src = url;
    });
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) throw new ImageOptimizationError('The image has invalid dimensions. Please choose another file.');

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new ImageOptimizationError('Your browser could not prepare the image. Please try another browser.');
    const requestedType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    let scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));

    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(result => result && result.size > 0
          ? resolve(result)
          : reject(new ImageOptimizationError('Could not compress the image. Please try another file or browser.')), requestedType, QUALITY);
      });
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(blob.type) ||
        (file.type !== 'image/jpeg' && blob.type === 'image/jpeg')) {
        throw new ImageOptimizationError('Your browser could not preserve this image format. Please try another browser.');
      }
      if (blob.size <= MAX_BYTES) {
        if (scale === 1 && file.size <= blob.size && file.size <= MAX_BYTES) return file;
        const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/png' ? 'png' : 'webp';
        const name = file.name.replace(/\.[^.]+$/, '') || 'image';
        return new File([blob], `${name}.${extension}`, { type: blob.type, lastModified: file.lastModified });
      }
      scale *= 0.75;
    }
    throw new ImageOptimizationError('Could not reduce this image enough. Please choose a smaller image.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
