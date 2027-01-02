import express, { type Express } from "express";
import { adminRoutes } from "./admin/routes";
import { authRoutes } from "./auth/routes";
import { getCity } from "./city";
import type { Config } from "./config";
import { contractorRoutes } from "./contractor/routes";
import { errorHandler, notFound } from "./errors";
import { getHealth } from "./health";
import { feedRoutes } from "./feed/routes";
import { issueRoutes } from "./issues/routes";
import { meRoutes } from "./me/routes";
import { officerRoutes } from "./officer/routes";

export function createApp(config: Omit<Config, "port" | "db">): Express {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxyHops);
  app.use(express.json());

  app.get("/health", getHealth);
  app.get("/city", getCity(config.reports));
  app.use("/auth", authRoutes(config.auth));
  app.use("/admin", adminRoutes(config));
  app.use("/issues", issueRoutes(config));
  app.use("/feed", feedRoutes(config));
  app.use("/officer", officerRoutes(config));
  app.use("/contractor", contractorRoutes(config));
  app.use("/me", meRoutes(config.auth));

  app.use(notFound);
  app.use(errorHandler(config.isProduction));
  return app;
}
