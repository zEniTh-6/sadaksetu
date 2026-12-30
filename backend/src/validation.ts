import { z } from "zod";
import { HttpError } from "./errors";

export const MAX_ID = 999_999_999_999;

// For ids in a path, which are text. In JSON, coercing would turn true into 1.
export const idField = z.coerce.number().int().positive().max(MAX_ID);

export function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const problems = result.error.issues.map((issue) =>
      [issue.path.join("."), issue.message].filter(Boolean).join(": "),
    );
    throw new HttpError(400, problems.join("; "));
  }
  return result.data;
}

export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
