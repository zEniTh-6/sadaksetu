import type { Evidence } from "../api/jobs";
import type { Action } from "./actions";
import { submit } from "./queue";

type WithEvidence = Extract<Action, { evidence: object }>;
// Spread over the union, so that each type keeps its own ids.
type Target<T> = T extends unknown ? Omit<T, "evidence"> : never;

export async function submitEvidence(
  target: Target<WithEvidence>,
  about: string,
  { note, phoneLocation, photos }: Omit<Evidence, "clientRequestId">,
  isOpen: () => boolean,
): Promise<void> {
  const action = { ...target, evidence: { note, phoneLocation } } as Action;
  await submit(action, about, isOpen, photos);
}
