import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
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
  return handleUpload(
    createUpload(maxBytes, 1).single("photo"),
    maxBytes,
    "Send one photo and only the listed fields.",
  );
}

const REPORT_FILES = [
  { name: "photo", maxCount: 1 },
  { name: "recording", maxCount: 1 },
];

export interface ReportFiles {
  photo?: Buffer;
  recording?: Buffer;
}

// The photo of a report with or without a recording.
export function uploadReport(
  maxPhotoBytes: number,
  maxRecordingBytes: number,
): RequestHandler {
  const largest = Math.max(maxPhotoBytes, maxRecordingBytes);
  const upload = createUpload(largest, 2).fields(REPORT_FILES);
  return (req, res, next) => {
    void upload(req, res, (error: unknown) => {
      const tooLarge =
        (error instanceof multer.MulterError &&
          error.code === "LIMIT_FILE_SIZE") ||
        (readFiles(req).photo?.length ?? 0) > maxPhotoBytes;
      if (error instanceof multer.MulterError && error.field === "recording") {
        next(recordingTooLong());
      } else if (tooLarge) {
        next(photoTooLarge(maxPhotoBytes));
      } else {
        next(
          error &&
            toHttpError(
              error,
              maxPhotoBytes,
              "Send one photo and only the listed fields.",
            ),
        );
      }
    });
  };
}

export function readFiles(req: Request): ReportFiles {
  const files = req.files as Record<string, Express.Multer.File[]> | undefined;
  return {
    photo: files?.photo?.[0].buffer,
    recording: files?.recording?.[0].buffer,
  };
}

export function uploadRecording(maxBytes: number): RequestHandler {
  const upload = createUpload(maxBytes, 1).single("recording");
  return (req, res, next) => {
    void upload(req, res, (error: unknown) => {
      if (
        error instanceof multer.MulterError &&
        error.code === "LIMIT_FILE_SIZE"
      ) {
        next(recordingTooLong());
      } else {
        next(
          error &&
            toHttpError(
              error,
              maxBytes,
              "Send one recording and only the listed fields.",
            ),
        );
      }
    });
  };
}

const recordingTooLong = () =>
  new HttpError(413, "The recording is too long.", "RECORDING_INVALID");

export function uploadPhotos(maxBytes: number, maxPhotos: number) {
  return handleUpload(
    createUpload(maxBytes, maxPhotos).array("photos"),
    maxBytes,
    `Send up to ${maxPhotos} photos and only the listed fields.`,
  );
}

function createUpload(maxBytes: number, files: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxBytes, files, fields: 20, fieldSize: 10_000 },
  });
}

function handleUpload(
  upload: RequestHandler,
  maxBytes: number,
  wrongFields: string,
): RequestHandler {
  return (req, res, next) => {
    void upload(req, res, (error: unknown) => {
      next(error && toHttpError(error, maxBytes, wrongFields));
    });
  };
}

function toHttpError(
  error: unknown,
  maxBytes: number,
  wrongFields: string,
): unknown {
  if (!(error instanceof multer.MulterError)) {
    return new HttpError(400, "The upload could not be read. Try again.");
  }
  if (error.code === "LIMIT_FILE_SIZE") {
    return photoTooLarge(maxBytes);
  }
  return new HttpError(400, wrongFields);
}

function photoTooLarge(maxBytes: number): HttpError {
  const megabytes = Number((maxBytes / 1024 / 1024).toFixed(1));
  return new HttpError(
    413,
    `The photo is too large. The limit is ${megabytes} MB.`,
    "PHOTO_TOO_LARGE",
  );
}

export async function checkPhoto(
  content: Buffer | undefined,
): Promise<CheckedPhoto> {
  if (!content?.length) {
    throw new HttpError(400, "Add a photo.", "PHOTO_INVALID");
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
