import { z } from "zod";
import {
  hasWholeLocation,
  optional,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "../issues/reportForm";

const note = optional(
  z.string().trim().max(1000, "Use at most 1000 characters"),
);

export const progressForm = z
  .strictObject({ note, captured_at: required(time), ...phoneFields })
  .refine(hasWholeLocation, WHOLE_LOCATION);

// captured_at is repeated, once for each photo and in the same order.
export const submissionForm = z
  .strictObject({
    note,
    captured_at: z.preprocess(
      (value) => (Array.isArray(value) ? value : [value]),
      z.array(time),
    ),
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

export type ProgressForm = z.infer<typeof progressForm>;
export type SubmissionForm = z.infer<typeof submissionForm>;
