import type { ErrorRequestHandler, RequestHandler } from "express";

export type ErrorCode =
  | "OUTSIDE_CITY"
  | "PHOTO_INVALID"
  | "PHOTO_TOO_LARGE"
  | "RECORDING_INVALID"
  | "SPEECH_UNAVAILABLE"
  | "TOO_MANY_REPORTS"
  | "SUGGESTION_CHANGED"
  | "ACCOUNT_DISABLED"
  // What was sent later no longer fits, and sending it again does not help.
  | "ISSUE_CHANGED"
  | "ISSUE_CLOSED";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    // For the app, when it has to react in its own way.
    readonly code?: ErrorCode,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = () => {
  throw new HttpError(404, "Not found");
};

export function errorHandler(isProduction: boolean): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }

    const status = knownStatus(error);
    if (status) {
      const { code, retryAfterSeconds } =
        error instanceof HttpError ? error : {};
      if (retryAfterSeconds !== undefined) {
        res.set("Retry-After", String(retryAfterSeconds));
      }
      res.status(status).json({ error: { message: error.message, code } });
      return;
    }

    // Without the query, which can hold a location.
    console.error(`${req.method} ${req.path}: ${describeError(error)}`);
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
function knownStatus(error: unknown): number | undefined {
  if (error instanceof HttpError) {
    return error.status;
  }
  if (!(error instanceof Error) || !("status" in error)) {
    return undefined;
  }
  const { status } = error;
  return typeof status === "number" && status >= 400 && status < 500
    ? status
    : undefined;
}

// The message can hold personal data, so only the code or the type of the error
// and the place in our code are kept.
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "unknown error";
  }
  const code = "code" in error ? String(error.code) : error.name;
  const place = /[\\/](?:src|dist)[\\/]([\w\\/.]+:\d+)/.exec(
    error.stack?.split(error.message).pop() ?? "",
  )?.[1];
  return place ? `${code} at ${place}` : code;
}
