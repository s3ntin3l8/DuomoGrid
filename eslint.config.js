import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports" },
      ],
    },
  },
  {
    // The demo and the visual-check hooks are plain Node scripts; the hooks also hand functions to the browser.
    files: ["scripts/demo/**/*.mjs", "visual/**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly", URL: "readonly", window: "readonly" },
    },
  },
  {
    // visual/.kit and visual/.out are extracted from the visual-kit image and written by it, not sources of this repo.
    ignores: ["visual/.kit/", "visual/.out/", "dist/", "node_modules/", "drizzle/", "coverage/", "extension/", "web/", "android/", "ios/"],
  },
);
