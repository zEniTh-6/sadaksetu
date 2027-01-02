import { z } from "zod";
import { idField } from "../validation";
import { FINDINGS } from "../domain/repairDecision";
import {
  hasWholeLocation,
  optional,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "../issues/reportForm";

export const sitePhotoForm = z
  .strictObject({
    captured_at: required(time),
    // The request of the Admin that the phone showed, if there was one.
    revisit_id: optional(idField),
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

const text = z
  .string()
  .trim()
  .max(1000, "Use at most 1000 characters")
  .transform((value) => value || undefined)
  .optional();

const clientRequestId = z
  .uuid("Send a UUID")
  .transform((id) => id.toLowerCase());

export const findingForm = z.strictObject({
  clientRequestId,
  revisitId: idField.nullable().default(null),
  finding: z.enum(FINDINGS, "Choose what you found"),
  notes: text,
  differenceReason: text,
});

export const reinspectionForm = findingForm.omit({
  differenceReason: true,
  revisitId: true,
});

export type SitePhotoForm = z.infer<typeof sitePhotoForm>;
export type FindingForm = z.infer<typeof findingForm>;
export type ReinspectionForm = z.infer<typeof reinspectionForm>;
