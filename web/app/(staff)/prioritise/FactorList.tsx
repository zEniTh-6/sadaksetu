import type { PriorityFactor, PrioritySuggestion } from "@/lib/priorities";
import { messages } from "@/messages";
import styles from "./Prioritise.module.css";

const { factors: texts, prioritise } = messages;

export function FactorList({ suggestion }: { suggestion: PrioritySuggestion }) {
  return (
    <table className={styles.factors}>
      <caption>{prioritise.factors}</caption>
      <thead>
        <tr>
          <th scope="col">{prioritise.factor}</th>
          <th scope="col">{prioritise.pointsHeading}</th>
        </tr>
      </thead>
      <tbody>
        {suggestion.factors.map((factor) => (
          <tr key={factor.type}>
            <th scope="row">
              {texts.names[factor.type]}
              <p className={styles.value}>{describe(factor)}</p>
            </th>
            <td>{prioritise.pointsOf(factor.points, factor.maxPoints)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{prioritise.total}</th>
          <td>{suggestion.score}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function describe(factor: PriorityFactor): string {
  switch (factor.type) {
    case "AI_RISK":
      return factor.value === null
        ? texts.notAvailable
        : texts.percent(factor.value);
    case "SUPPORTERS": {
      const { people, newAccounts, counted, isLowDiversity } = factor.value;
      return [
        texts.people(people),
        newAccounts > 0 && texts.newAccounts(newAccounts),
        isLowDiversity && texts.lowDiversity(counted),
      ]
        .filter(Boolean)
        .join(". ");
    }
    case "TIME_SPREAD":
      return texts.days(factor.value.days);
    case "SENSITIVE_PLACE": {
      const place = factor.value;
      return place
        ? texts.place(place.name, texts.placeTypes[place.type], place.distanceM)
        : texts.noPlace;
    }
    case "RECURRING":
      return factor.value ? texts.recurring : texts.notRecurring;
  }
}
