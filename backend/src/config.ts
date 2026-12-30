import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";
import type { LocationCheckConfig } from "./domain/locationCheck";

const port = z.coerce.number().int().min(1).max(65535);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]),
  PORT: port,
  DB_HOST: z.string().min(1),
  DB_PORT: port,
  DB_SERVICE: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  JWT_SECRET: z.string().min(32),
  ACCESS_TOKEN_MINUTES: z.coerce.number().int().positive().default(15),
  REFRESH_TOKEN_DAYS: z.coerce.number().int().positive().default(30),
  MAX_PHOTO_MB: z.coerce.number().positive().max(20).default(5),
  REPORTS_PER_HOUR: z.coerce.number().int().positive().default(10),
  DUPLICATE_RADIUS_M: z.coerce.number().positive().max(1000).default(50),
  BOUNDARY_MARGIN_M: z.coerce.number().min(0).default(500),
  JOB_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(100).default(5),
  LOCATION_MISMATCH_M: z.coerce.number().positive().default(100),
  LOCATION_ACCURACY_FACTOR: z.coerce.number().min(0).default(1.5),
  GOOD_ACCURACY_M: z.coerce.number().min(0).default(50),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
});

export interface DbConfig {
  user: string;
  password: string;
  connectString: string;
}

export interface AuthConfig {
  jwtSecret: string;
  accessTokenMinutes: number;
  refreshTokenDays: number;
}

export interface ReportConfig {
  maxPhotoBytes: number;
  reportsPerHour: number;
  duplicateRadiusM: number;
  boundaryMarginM: number;
  jobMaxAttempts: number;
}

export interface Config {
  isProduction: boolean;
  port: number;
  trustProxyHops: number;
  auth: AuthConfig;
  reports: ReportConfig;
  locationCheck: LocationCheckConfig;
  db: DbConfig;
}

// Variables already set in the environment win over the ones in .env.
export function readEnv(): NodeJS.ProcessEnv {
  const fromFile = existsSync(".env")
    ? parseEnv(readFileSync(".env", "utf8"))
    : {};
  return { ...fromFile, ...process.env };
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  ${issue.path.join(".")}: ${issue.message}`,
    );
    throw new Error(
      `Invalid environment variables:\n${problems.join("\n")}\nSee .env.example.`,
    );
  }

  const values = result.data;
  return {
    isProduction: values.NODE_ENV === "production",
    port: values.PORT,
    trustProxyHops: values.TRUST_PROXY_HOPS,
    auth: {
      jwtSecret: values.JWT_SECRET,
      accessTokenMinutes: values.ACCESS_TOKEN_MINUTES,
      refreshTokenDays: values.REFRESH_TOKEN_DAYS,
    },
    reports: {
      maxPhotoBytes: values.MAX_PHOTO_MB * 1024 * 1024,
      reportsPerHour: values.REPORTS_PER_HOUR,
      duplicateRadiusM: values.DUPLICATE_RADIUS_M,
      boundaryMarginM: values.BOUNDARY_MARGIN_M,
      jobMaxAttempts: values.JOB_MAX_ATTEMPTS,
    },
    locationCheck: {
      mismatchM: values.LOCATION_MISMATCH_M,
      accuracyFactor: values.LOCATION_ACCURACY_FACTOR,
      goodAccuracyM: values.GOOD_ACCURACY_M,
    },
    db: {
      user: values.DB_USER,
      password: values.DB_PASSWORD,
      connectString: `${values.DB_HOST}:${values.DB_PORT}/${values.DB_SERVICE}`,
    },
  };
}
