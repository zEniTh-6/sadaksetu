import type { Response } from "express";

export function sendImage(
  res: Response,
  content: Buffer,
  mimeType: string,
): void {
  send(res, content, mimeType, "private");
}

// Nobody keeps a copy, so that the photo is gone as soon as an Officer takes
// the mark away.
export function sendPublicImage(
  res: Response,
  content: Buffer,
  mimeType = "image/jpeg",
): void {
  send(res, content, mimeType, "no-store");
}

export function sendUncached(
  res: Response,
  content: Buffer,
  mimeType: string,
): void {
  send(res, content, mimeType, "no-store");
}

function send(
  res: Response,
  content: Buffer,
  mimeType: string,
  cacheControl: string,
): void {
  res.set({
    "Content-Type": mimeType,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
  });
  res.send(content);
}
