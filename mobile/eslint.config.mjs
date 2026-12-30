import expo from "eslint-config-expo/flat.js";
import { defineConfig } from "eslint/config";
import { onlyTokens } from "../packages/tokens/eslint-rules.mjs";

export default defineConfig(
  { ignores: [".expo/", "dist/", "expo-env.d.ts", "src/map/leafletFiles.ts"] },
  expo,
  onlyTokens,
);
