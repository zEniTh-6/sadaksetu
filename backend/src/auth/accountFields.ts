import { z } from "zod";

export const phoneField = z
  .string()
  .regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");

export const nameField = z.string().trim().min(2).max(100);

// bcrypt ignores everything after 72 bytes.
export const passwordField = z
  .string()
  .min(8, "Use at least 8 characters")
  .refine((value) => Buffer.byteLength(value) <= 72, "Use a shorter password")
  .refine(
    (value) => /\p{L}/u.test(value) && /\d/.test(value),
    "Use at least one letter and one digit",
  );
