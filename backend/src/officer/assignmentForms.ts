import { z } from "zod";
import { MAX_ID } from "../validation";
import { reasonField } from "./reviewForms";

const deadline = z.iso.date("Choose a date");

const assignment = {
  contractorId: z.number().int().positive().max(MAX_ID),
  deadline,
  instructions: z
    .string()
    .trim()
    .max(1000, "Use at most 1000 characters")
    .transform((text) => text || undefined)
    .optional(),
};

export const assignForm = z.strictObject(assignment);

export const reassignForm = z.strictObject({
  ...assignment,
  reason: reasonField,
});

export const deadlineForm = z.strictObject({ deadline, reason: reasonField });

export const clockForm = z.strictObject({ reason: reasonField });
