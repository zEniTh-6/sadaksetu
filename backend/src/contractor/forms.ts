import { z } from "zod";
import { idField } from "../validation";
import {
  hasWholeLocation,
  optional,
  phoneFields,
  required,
  time,
  WHOLE_LOCATION,
} from "../issues/reportForm";

// The job that the phone showed. Reopening an issue or giving it to someone else
// makes a new job, and what was made for the old one does not count for it.
const jobField = { job_id: optional(idField) };

const note = optional(
  z.string().trim().max(1000, "Use at most 1000 characters"),
);

export const progressForm = z
  .strictObject({
    note,
    captured_at: required(time),
    ...jobField,
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

// captured_at is repeated, once for each photo and in the same order.
export const submissionForm = z
  .strictObject({
    note,
    captured_at: z.preprocess(
      (value) => (Array.isArray(value) ? value : [value]),
      z.array(time),
    ),
    ...jobField,
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

export type ProgressForm = z.infer<typeof progressForm>;
export type SubmissionForm = z.infer<typeof submissionForm>;

// By the phone's clock: when the button was pressed, and now.
export const startForm = z.strictObject({
  jobId: idField.optional(),
  startedAt: time.optional(),
  deviceTime: time.optional(),
});

export type StartForm = z.infer<typeof startForm>;
