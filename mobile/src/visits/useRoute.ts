import { useCallback, useEffect, useRef, useState } from "react";
import type { RouteLimits } from "../api/visits";
import { dayInCity } from "../lib/dates";
import { readCopy, saveCopy } from "../lib/savedCopy";
import type { Coordinates } from "../report/draft";
import { createPlan, updatePlan, type RoutePlan, type Stop } from "./route";
import { findRouteStart } from "./routeStart";

const COPY = "route";

// The plan of today, kept on this phone only. Signing out deletes it.
export function useRoute(stops: Stop[] | undefined, limits?: RouteLimits) {
  const [plan, setPlan] = useState<RoutePlan>();
  const [start, setStart] = useState<Coordinates>();
  const [isLocating, setLocating] = useState(false);
  const latest = useRef<RoutePlan>(undefined);
  const latestStops = useRef<Stop[]>([]);

  const change = useCallback((next: RoutePlan) => {
    latest.current = next;
    setPlan(next);
    void saveCopy(COPY, next);
  }, []);

  const suggest = useCallback(
    async (isAsked: boolean) => {
      if (!limits) {
        return;
      }
      setLocating(true);
      const from = await findRouteStart(limits);
      setLocating(false);
      // What the Officer did in the meantime counts more than a suggestion that
      // nobody asked for.
      if (!isAsked && (latest.current?.isChanged || !from)) {
        return;
      }
      setStart(from);
      change(
        createPlan(
          latestStops.current,
          from,
          new Date(),
          latest.current?.skipped,
        ),
      );
    },
    [limits, change],
  );

  useEffect(() => {
    if (!stops) {
      return;
    }
    latestStops.current = stops;
    void (async () => {
      const today = dayInCity(new Date());
      const known = latest.current ?? (await readCopy<RoutePlan>(COPY))?.data;
      const isNew = known?.day !== today;
      change(known ? updatePlan(known, stops) : createPlan(stops, undefined));
      if (isNew) {
        await suggest(false);
      }
    })();
  }, [stops, change, suggest]);

  return { plan, start, isLocating, change, suggestAgain: () => suggest(true) };
}
