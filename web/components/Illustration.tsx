import { illustration } from "@sadaksetu/tokens";
import styles from "./Illustration.module.css";

export function Illustration() {
  return (
    <div
      className={styles.panel}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: illustration }}
    />
  );
}
