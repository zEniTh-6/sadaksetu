import { notFound } from "next/navigation";

export function readIssueId(id: string): number {
  if (!/^[1-9]\d{0,11}$/.test(id)) {
    notFound();
  }
  return Number(id);
}
