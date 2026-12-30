import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { onlyTokens } from "../packages/tokens/eslint-rules.mjs";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  onlyTokens,
  globalIgnores([".next/**", "next-env.d.ts"]),
]);
