import sharp from "sharp";

const PUBLIC_SIZE = 1080;
// The models look at a smaller picture than this.
const AI_SIZE = 1024;

// Smaller than the original and without its EXIF data, which can hold the
// location and the model of the phone.
export function createPublicCopy(content: Buffer): Promise<Buffer> {
  return createCopy(content, PUBLIC_SIZE, 75);
}

export function createAiCopy(content: Buffer): Promise<Buffer> {
  return createCopy(content, AI_SIZE, 90);
}

function createCopy(
  content: Buffer,
  size: number,
  quality: number,
): Promise<Buffer> {
  return sharp(content)
    .rotate()
    .resize(size, size, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "white" })
    .jpeg({ quality })
    .toBuffer();
}
