import {
  ipKeyGenerator,
  MemoryStore,
  rateLimit,
  type RateLimitRequestHandler,
} from "express-rate-limit";
import type { Request } from "express";
import { HttpError } from "../errors";
import { currentUser } from "./middleware";

const MINUTE = 60 * 1000;

// Mobile networks put many people behind one address, so the limits per IP are
// much higher than the limits per number.
export const LIMITS = {
  loginPerPhone: { limit: 10, windowMs: 15 * MINUTE },
  loginPerIp: { limit: 100, windowMs: 15 * MINUTE },
  registerPerPhone: { limit: 5, windowMs: 60 * MINUTE },
  registerPerIp: { limit: 50, windowMs: 60 * MINUTE },
};

export const FAILED_LOGIN_BURST = {
  perPhone: 5,
  perIp: 20,
  windowMs: 15 * MINUTE,
};

type Limit = { limit: number; windowMs: number };

export function limitByIp(limit: Limit): RateLimitRequestHandler {
  return createLimiter(limit);
}

// Runs after the body is validated, so the number is always present.
export function limitByPhone(limit: Limit): RateLimitRequestHandler {
  return createLimiter(limit, (req) => req.body.phone);
}

// Runs after the login was checked.
export function limitByUser(limit: Limit): RateLimitRequestHandler {
  return createLimiter(limit, (req) => String(currentUser(req).id));
}

function createLimiter(
  { limit, windowMs }: Limit,
  keyGenerator?: (req: Request) => string,
): RateLimitRequestHandler {
  return rateLimit({
    limit,
    windowMs,
    ...(keyGenerator && { keyGenerator }),
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => {
      throw new HttpError(429, "Too many attempts. Try again later.");
    },
  });
}

function ipKey(ip: string | undefined): string {
  return ip ? ipKeyGenerator(ip) : "unknown";
}

export class FailedLogins {
  private readonly byPhone = createStore();
  private readonly byIp = createStore();

  // Returns true only when a count reaches its threshold, so that one burst is
  // reported once.
  async add(phone: string, ip: string | undefined): Promise<boolean> {
    const phoneCount = await this.byPhone.increment(phone);
    const ipCount = await this.byIp.increment(ipKey(ip));
    return (
      phoneCount.totalHits === FAILED_LOGIN_BURST.perPhone ||
      ipCount.totalHits === FAILED_LOGIN_BURST.perIp
    );
  }

  async clear(phone: string): Promise<void> {
    await this.byPhone.resetKey(phone);
  }
}

function createStore(): MemoryStore {
  const store = new MemoryStore();
  store.init({ windowMs: FAILED_LOGIN_BURST.windowMs } as Parameters<
    MemoryStore["init"]
  >[0]);
  return store;
}
