import { z } from "zod";
import { HttpError } from "./errors";

export const idField = z.coerce.number().int().positive().max(999_999_999_999);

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
