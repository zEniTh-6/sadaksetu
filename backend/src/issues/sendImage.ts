import type { Response } from "express";

export function sendImage(
  res: Response,
  content: Buffer,
  mimeType: string,
): void {
  res.set({
    "Content-Type": mimeType,
    "Cache-Control": "private",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(content);
}
