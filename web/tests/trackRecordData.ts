import type { Figures } from "@/lib/trackRecord";

export const figures = (): Figures => ({
  onTime: { isEnough: true, total: 12, onTime: 9, afterExtension: 4 },
  sentBack: {
    isEnough: true,
    total: 12,
    jobs: 3,
    notRepaired: 2,
    partlyRepaired: 1,
  },
  held: {
    isEnough: true,
    total: 7,
    held: 6,
    otherCause: 1,
    unknownCause: 2,
    tooEarly: 2,
  },
  disputes: {
    isEnough: true,
    total: 12,
    poorRepair: 1,
    otherCause: 0,
    unknownCause: 1,
  },
  openJobs: { total: 4, overdue: 2 },
  takenAwayLate: 1,
});

const few = { isEnough: false, total: 2 };
export const fewFigures: Figures = {
  onTime: { ...few, onTime: 0, afterExtension: 0 },
  sentBack: { ...few, jobs: 2, notRepaired: 2, partlyRepaired: 0 },
  held: { ...few, held: 0, otherCause: 0, unknownCause: 0, tooEarly: 0 },
  disputes: { ...few, poorRepair: 2, otherCause: 0, unknownCause: 0 },
  openJobs: { total: 0, overdue: 0 },
  takenAwayLate: 0,
};
