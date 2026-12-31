import { z } from "zod";
import { PRIORITIES } from "../domain/priority";
import { MAX_ID } from "../validation";

// The citizen reads this text, so it says what is wrong with the report.
const REJECT_REASONS = {
  NOT_A_POTHOLE: "The photo does not show a pothole",
  UNCLEAR_PHOTO: "The photo is not clear enough",
  WRONG_LOCATION: "The pothole was not found at this place",
  NOT_CITY_ROAD: "The road is not maintained by the corporation",
  ALREADY_REPAIRED: "The pothole is already repaired",
  OTHER: "Other",
};

type RejectReason = keyof typeof REJECT_REASONS;

export const reasonField = z
  .string("Give a reason")
  .trim()
  .min(1, "Give a reason")
  .max(1000, "Use at most 1000 characters");

export const rejectForm = z
  .strictObject({
    reason: z.enum(
      Object.keys(REJECT_REASONS) as RejectReason[],
      `Choose one of ${Object.keys(REJECT_REASONS).join(", ")}`,
    ),
    details: z
      .string()
      .trim()
      .max(900, "Use at most 900 characters")
      .default(""),
  })
  .refine((form) => form.reason !== "OTHER" || form.details !== "", {
    path: ["details"],
    message: "Describe the reason",
  })
  .transform(({ reason, details }) => {
    if (reason === "OTHER") {
      return details;
    }
    return [REJECT_REASONS[reason], details].filter(Boolean).join(": ");
  });

export const duplicateForm = z.strictObject({
  mainIssueId: z.int().positive().max(MAX_ID),
  reason: reasonField,
});

export const infoRequestForm = z.strictObject({
  message: z
    .string("Write a message")
    .trim()
    .min(1, "Write a message")
    .max(1000, "Use at most 1000 characters"),
  clientRequestId: z.uuid("Send a UUID").transform((id) => id.toLowerCase()),
});

export const flagForm = z.strictObject({ reason: reasonField });

const priority = z.enum(PRIORITIES, `Choose one of ${PRIORITIES.join(", ")}`);

export const priorityForm = z.strictObject({
  priority,
  suggestedPriority: priority,
  reason: z
    .string()
    .trim()
    .max(1000, "Use at most 1000 characters")
    .transform((text) => text || undefined)
    .optional(),
});
