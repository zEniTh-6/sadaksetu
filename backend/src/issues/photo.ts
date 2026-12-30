import { createHash } from "node:crypto";
import type { RequestHandler } from "express";
import multer from "multer";
import sharp from "sharp";
import { HttpError } from "../errors";

const JPEG_START = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_START = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_PIXELS = 60_000_000;
const THUMBNAIL_SIZE = 320;

export interface CheckedPhoto {
  content: Buffer;
  mimeType: string;
  sha256: string;
  thumbnail: Buffer;
}

export function uploadPhoto(maxBytes: number): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files: 1, fields: 20, fieldSize: 10_000 },
  }).single("photo");

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      next(error && toHttpError(error, maxBytes));
    });
  };
}

function toHttpError(error: unknown, maxBytes: number): unknown {
  if (!(error instanceof multer.MulterError)) {
    return new HttpError(400, "The upload could not be read. Try again.");
  }
  if (error.code === "LIMIT_FILE_SIZE") {
    const megabytes = Number((maxBytes / 1024 / 1024).toFixed(1));
    return new HttpError(
      413,
      `The photo is too large. The limit is ${megabytes} MB.`,
      "PHOTO_TOO_LARGE",
    );
  }
  return new HttpError(400, "Send one photo and only the listed fields.");
}

export async function checkPhoto(
  content: Buffer | undefined,
): Promise<CheckedPhoto> {
  if (!content?.length) {
    throw new HttpError(400, "Add a photo of the pothole.", "PHOTO_INVALID");
  }
  const mimeType = detectType(content);
  if (!mimeType) {
    throw new HttpError(
      400,
      "The photo must be a JPEG or PNG image.",
      "PHOTO_INVALID",
    );
  }
  return {
    content,
    mimeType,
    sha256: createHash("sha256").update(content).digest("hex"),
    thumbnail: await createThumbnail(content),
  };
}

function detectType(content: Buffer): string | undefined {
  if (content.subarray(0, JPEG_START.length).equals(JPEG_START)) {
    return "image/jpeg";
  }
  if (content.subarray(0, PNG_START.length).equals(PNG_START)) {
    return "image/png";
  }
  return undefined;
}

// Reads the whole image, so a damaged photo fails here. The thumbnail does not
// keep the EXIF data, which can hold the location of the phone.
async function createThumbnail(content: Buffer): Promise<Buffer> {
  try {
    return await sharp(content, {
      failOn: "error",
      limitInputPixels: MAX_PIXELS,
    })
      .rotate()
      .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "white" })
      .jpeg({ quality: 70 })
      .toBuffer();
  } catch {
    throw new HttpError(
      400,
      "The photo is damaged. Take it again.",
      "PHOTO_INVALID",
    );
  }
}
