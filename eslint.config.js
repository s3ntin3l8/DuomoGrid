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
    // Every text of the desk comes from the message catalog, so a literal one cannot slip past it.
    files: ["web/src/**/*.tsx"],
    ignores: ["web/src/i18n/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...[
          "JSXText[value=/\\p{L}/u]",
          ...[
            "Literal[value=/\\p{L}/u]",
            "JSXExpressionContainer > Literal[value=/\\p{L}/u]",
            "JSXExpressionContainer > TemplateLiteral > TemplateElement[value.raw=/\\p{L}/u]",
          ].map((literal) => `JSXAttribute[name.name=/^(aria-label|title|placeholder|alt)$/] > ${literal}`),
        ].map((selector) => ({ selector, message: "Put this text in web/src/i18n/ and show it with t()." })),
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
    ignores: ["visual/.kit/", "visual/.out/", "dist/", "node_modules/", "drizzle/", "coverage/", "extension/", "web/dist/", "android/", "ios/"],
  },
);
