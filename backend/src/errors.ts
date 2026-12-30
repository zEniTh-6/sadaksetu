import type { ErrorRequestHandler, RequestHandler } from "express";

export type ErrorCode =
  "OUTSIDE_CITY" | "PHOTO_INVALID" | "PHOTO_TOO_LARGE" | "TOO_MANY_REPORTS";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    // For the app, when it has to react in its own way.
    readonly code?: ErrorCode,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = () => {
  throw new HttpError(404, "Not found");
};

export function errorHandler(isProduction: boolean): ErrorRequestHandler {
  return (error, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const status = clientErrorStatus(error);
    if (status) {
      const code = error instanceof HttpError ? error.code : undefined;
      res.status(status).json({ error: { message: error.message, code } });
      return;
    }

    console.error(error);
    if (isProduction || !(error instanceof Error)) {
      res.status(500).json({ error: { message: "Internal server error" } });
      return;
    }
    res
      .status(500)
      .json({ error: { message: error.message, stack: error.stack } });
  };
}

// Express and its body parser also put a 4xx status on errors such as invalid JSON.
function clientErrorStatus(error: unknown): number | undefined {
  if (!(error instanceof Error) || !("status" in error)) {
    return undefined;
  }
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500
    ? status
    : undefined;
}
