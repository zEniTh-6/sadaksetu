import { z } from "zod";

export const phoneField = z
  .string()
  .regex(/^[6-9]\d{9}$/, "Enter a 10-digit Indian mobile number");

export const nameField = z.string().trim().min(2).max(100);

// The versions of the privacy page in the mobile app. Add a new one when the
// text changes, and keep the older ones for apps that are not updated yet.
const PRIVACY_NOTICE_VERSIONS = ["2027-01", "2027-02"] as const;

export const privacyNoticeField = z.enum(
  PRIVACY_NOTICE_VERSIONS,
  "Agree to the terms and privacy notice",
);

// bcrypt ignores everything after 72 bytes.
export const passwordField = z
  .string()
  .min(8, "Use at least 8 characters")
  .refine((value) => Buffer.byteLength(value) <= 72, "Use a shorter password")
  .refine(
    (value) => /\p{L}/u.test(value) && /\d/.test(value),
    "Use at least one letter and one digit",
  );
