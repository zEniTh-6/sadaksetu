import sharp from "sharp";

const SIZE = 1080;

// Smaller than the original and without its EXIF data, which can hold the
// location and the model of the phone.
export function createPublicCopy(content: Buffer): Promise<Buffer> {
  return sharp(content)
    .rotate()
    .resize(SIZE, SIZE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "white" })
    .jpeg({ quality: 75 })
    .toBuffer();
}
