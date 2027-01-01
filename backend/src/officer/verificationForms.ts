import { z } from "zod";
import { FINDINGS } from "../domain/repairDecision";
import {
  hasWholeLocation,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "../issues/reportForm";
import { reasonField } from "./reviewForms";

export const sitePhotoForm = z
  .strictObject({ captured_at: required(time), ...phoneFields })
  .refine(hasWholeLocation, WHOLE_LOCATION);

const text = z
  .string()
  .trim()
  .max(1000, "Use at most 1000 characters")
  .transform((value) => value || undefined)
  .optional();

const metres = z
  .number("Enter the size in metres")
  .min(0.01, "Enter the size in metres")
  .max(1000, "Enter the size in metres")
  .transform((value) => Number(value.toFixed(2)))
  .optional();

export const findingForm = z
  .strictObject({
    finding: z.enum(FINDINGS, "Choose what you found"),
    lengthM: metres,
    widthM: metres,
    notes: text,
    differenceReason: text,
  })
  .refine(
    ({ finding, lengthM, widthM }) =>
      finding === "NOT_REPAIRED"
        ? (lengthM === undefined) === (widthM === undefined)
        : lengthM !== undefined && widthM !== undefined,
    "Enter the length and the width of the repair",
  );

export const approveForm = z.strictObject({ reason: text });

export const rejectRepairForm = z.strictObject({ reason: reasonField });

export type SitePhotoForm = z.infer<typeof sitePhotoForm>;
export type FindingForm = z.infer<typeof findingForm>;
