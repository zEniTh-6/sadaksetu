import { z } from "zod";
import {
  CHECK_FINDINGS,
  CHECK_REASONS,
  PROBLEM_SIZES,
} from "../domain/siteCheck";
import {
  hasWholeLocation,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "../issues/reportForm";

const text = z
  .string()
  .trim()
  .max(1000, "Use at most 1000 characters")
  .transform((value) => value || undefined)
  .optional();

export const siteCheckForm = z
  .strictObject({
    reason: z.enum(CHECK_REASONS, `Choose one of ${CHECK_REASONS.join(", ")}`),
    note: text,
  })
  .refine(({ reason, note }) => reason !== "OTHER" || note, {
    path: ["note"],
    message: "Describe the reason",
  });

export const checkPhotoForm = z
  .strictObject({ captured_at: required(time), ...phoneFields })
  .refine(hasWholeLocation, WHOLE_LOCATION);

export const checkFindingForm = z
  .strictObject({
    clientRequestId: z
      .uuid("Send a UUID")
      .transform((value) => value.toLowerCase()),
    finding: z.enum(CHECK_FINDINGS, "Choose what you found"),
    size: z.enum(PROBLEM_SIZES, "Choose a size").optional(),
    notes: text,
  })
  .refine(({ finding, size }) => finding !== "CONFIRMED" || size, {
    path: ["size"],
    message: "Choose a size",
  })
  .refine(({ finding, size }) => finding !== "NOT_FOUND" || !size, {
    path: ["size"],
    message: "Only for a problem that was found",
  })
  .refine(({ finding, notes }) => finding !== "NOT_FOUND" || notes, {
    path: ["notes"],
    message: "Say where you looked",
  });

export type SiteCheckForm = z.infer<typeof siteCheckForm>;
export type CheckPhotoForm = z.infer<typeof checkPhotoForm>;
export type CheckFindingForm = z.infer<typeof checkFindingForm>;
