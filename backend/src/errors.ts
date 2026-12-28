import type { ErrorRequestHandler, RequestHandler } from "express";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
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
      res.status(status).json({ error: { message: error.message } });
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
