import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { z } from "zod";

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

export interface Config {
  isProduction: boolean;
  port: number;
  trustProxyHops: number;
  auth: AuthConfig;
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
    db: {
      user: values.DB_USER,
      password: values.DB_PASSWORD,
      connectString: `${values.DB_HOST}:${values.DB_PORT}/${values.DB_SERVICE}`,
    },
  };
}
