import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Downloaded AI agent skills (not our app code):
    ".claude/**",
    // Built copy of Shreyansh's site (scripts/build-site.mjs):
    "public/**",
    ".site-dist/**",
    "hero-site/**",
    "hero-built/**",
    "sim-lab/**",
    "simulator-built/**",
    ".sim-dist/**",
  ]),
]);

export default eslintConfig;
