import { z } from "zod";
import {
  ANSWERS,
  NOT_FIXED_REASONS,
  type NotFixedReason,
} from "../domain/disputes";
import {
  hasWholeLocation,
  optional,
  phoneFields,
  time,
  WHOLE_LOCATION,
} from "./reportForm";

const REASONS = Object.keys(NOT_FIXED_REASONS) as NotFixedReason[];

export const feedbackForm = z
  .strictObject({
    answer: z.enum(ANSWERS, `Choose one of ${ANSWERS.join(", ")}`),
    reason: optional(z.enum(REASONS, `Choose one of ${REASONS.join(", ")}`)),
    captured_at: optional(time),
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION)
  .refine((form) => form.answer !== "NOT_FIXED" || form.reason, {
    path: ["reason"],
    message: "Say what is wrong",
  })
  .refine((form) => form.answer !== "YES_FIXED" || !form.reason, {
    path: ["reason"],
    message: "Only for NOT_FIXED",
  });

export type FeedbackForm = z.infer<typeof feedbackForm>;
