import { ApiError, messageOf } from "../api/client";
import { NotSavedError } from "../lib/notSaved";

export interface ReportProblem {
  title: string;
  message: string;
  // The step where the person can fix it. Without one, they can only try again.
  fixAt?: { step: "photo" | "location"; label: string };
}

export function explainReportError(error: unknown): ReportProblem {
  const message = messageOf(error);
  if (error instanceof NotSavedError) {
    return { title: "The report was not saved", message };
  }
  if (!(error instanceof ApiError)) {
    return { title: "The report was not sent", message };
  }
  switch (error.code) {
    case "OUTSIDE_CITY":
      return {
        title: "This place is outside the city",
        message:
          "SMKC only repairs roads in Sangli, Miraj and Kupwad. If the pin is in the wrong place, move it.",
        fixAt: { step: "location", label: "Move the pin" },
      };
    case "PHOTO_TOO_LARGE":
      return {
        title: "The photo is too large",
        message: `${message} Take it again.`,
        fixAt: { step: "photo", label: "Take a new photo" },
      };
    case "PHOTO_INVALID":
      return {
        title: "The photo could not be used",
        message,
        fixAt: { step: "photo", label: "Take a new photo" },
      };
    case "TOO_MANY_REPORTS":
      return {
        title: "Too many reports in one hour",
        message: `${message} Keep the app open to keep this report.`,
      };
  }
  if (error.status === 0) {
    return {
      title: "No connection",
      message: `${message} Your report is still here. Keep the app open and try again.`,
    };
  }
  return { title: "The report was not sent", message };
}
