import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

// Enough detail for the pothole check, and well below the 5 MB limit.
const LONGEST_SIDE = 1600;
const JPEG_QUALITY = 0.8;

export function sizeToFit(
  width: number,
  height: number,
): { width: number } | { height: number } | undefined {
  if (Math.max(width, height) <= LONGEST_SIDE) {
    return undefined;
  }
  return width >= height ? { width: LONGEST_SIDE } : { height: LONGEST_SIDE };
}

export async function preparePhoto(photo: {
  uri: string;
  width: number;
  height: number;
}): Promise<string> {
  const context = ImageManipulator.manipulate(photo.uri);
  const size = sizeToFit(photo.width, photo.height);
  if (size) {
    context.resize(size);
  }
  const image = await context.renderAsync();
  const { uri } = await image.saveAsync({
    format: SaveFormat.JPEG,
    compress: JPEG_QUALITY,
  });
  return uri;
}
