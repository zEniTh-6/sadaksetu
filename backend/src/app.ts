import express, { type Express } from "express";
import { errorHandler, notFound } from "./errors";
import { getHealth } from "./health";

export function createApp(isProduction: boolean): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());

  app.get("/health", getHealth);

  app.use(notFound);
  app.use(errorHandler(isProduction));
  return app;
}
