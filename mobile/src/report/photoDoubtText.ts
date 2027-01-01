import type { Issue } from "../api/issues";

const LOOKS_LIKE = {
  PERSON: "a person",
  SCREEN: "a screen or a screenshot",
  INDOOR: "a room",
  DOCUMENT: "a document",
  OBJECT: "something other than a road",
};

export function photoDoubtText({
  reason,
  isConfirmed,
}: NonNullable<Issue["photoDoubt"]>): { title: string; message: string } {
  if (isConfirmed) {
    return {
      title: "You confirmed this photo",
      message:
        "An SMKC Officer will look at it. You can still send a better one.",
    };
  }
  return {
    title: "Does this photo show the road?",
    message: `An automatic check thinks it looks like ${LOOKS_LIKE[reason]}. It can be wrong. Your report is saved, and an SMKC Officer will look at it.`,
  };
}
