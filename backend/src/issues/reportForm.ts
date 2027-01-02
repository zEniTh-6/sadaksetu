import { z } from "zod";
import { VOICE_LANGUAGES } from "../domain/recordings";

// Form fields are text, and an empty field means that it was not filled in.
function blankAsMissing(value: unknown): unknown {
  return typeof value === "string" && value.trim() === "" ? undefined : value;
}

// Rounded to what the database keeps.
function numberField(
  min: number,
  max: number,
  decimals: number,
  message: string,
) {
  return z.preprocess(
    (value) => (typeof value === "string" ? Number(value) : value),
    z
      .number(message)
      .min(min, message)
      .max(max, message)
      .transform((value) => Number(value.toFixed(decimals))),
  );
}

export function required<T extends z.ZodType>(field: T) {
  return z.preprocess(blankAsMissing, field);
}

export function optional<T extends z.ZodType>(field: T) {
  return z.preprocess(blankAsMissing, field.optional());
}

export const latitude = numberField(
  -90,
  90,
  6,
  "Enter a latitude from -90 to 90",
);
export const longitude = numberField(
  -180,
  180,
  6,
  "Enter a longitude from -180 to 180",
);
const accuracy = numberField(0, 999_999, 1, "Enter the accuracy in metres");

// Wide, because a phone with a wrong clock must still be able to report.
const EARLIEST_TIME = new Date("1970-01-01T00:00:00Z");
const LATEST_TIME = new Date("2100-01-01T00:00:00Z");

export const time = z.iso
  .datetime({ offset: true, error: "Enter a time like 2027-01-04T10:15:00Z" })
  .transform((value) => new Date(value))
  .refine(
    (value) => value >= EARLIEST_TIME && value < LATEST_TIME,
    "Enter a time between 1970 and 2100",
  );

export const nearbyQuery = z.object({
  lat: required(latitude),
  lng: required(longitude),
});

// Where and when the phone took the photo.
export const phoneFields = {
  device_lat: optional(latitude),
  device_lng: optional(longitude),
  device_accuracy_m: optional(accuracy),
  device_time: optional(time),
  client_request_id: required(
    z.uuid("Send a UUID").transform((value) => value.toLowerCase()),
  ),
};

export function hasWholeLocation(form: {
  device_lat?: number;
  device_lng?: number;
}): boolean {
  return (form.device_lat === undefined) === (form.device_lng === undefined);
}

export const WHOLE_LOCATION = "Send device_lat and device_lng together";

export const MAX_DESCRIPTION = 1000;
const descriptionText = z
  .string("Describe the problem")
  .trim()
  .max(MAX_DESCRIPTION, `Use at most ${MAX_DESCRIPTION} characters`);
export const descriptionField = required(descriptionText);

export const reportForm = z
  .strictObject({
    // Left out if there is only a recording.
    description: optional(descriptionText),
    voice_language: optional(
      z.enum(VOICE_LANGUAGES, `Choose one of ${VOICE_LANGUAGES.join(", ")}`),
    ),
    lat: required(latitude),
    lng: required(longitude),
    captured_at: optional(time),
    ...phoneFields,
  })
  .refine(hasWholeLocation, WHOLE_LOCATION);

// A new photo for a report that was sent before.
export const newPhotoForm = z
  .strictObject({ captured_at: optional(time), ...phoneFields })
  .refine(hasWholeLocation, WHOLE_LOCATION);

export type NewPhotoForm = z.infer<typeof newPhotoForm>;
export type ReportForm = z.infer<typeof reportForm>;
