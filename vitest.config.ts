import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  oxc: {
    jsx: { runtime: "automatic" },
  },
  test: {
    globals: true,
    setupFiles: ["./test/setup.ts"],
    // The Android app (android/) has its own Gradle tests, the iOS app (ios/) its own XCTest ones.
    exclude: [...configDefaults.exclude, "android/**", "ios/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "json", "html"],
      reportsDirectory: "coverage",
    },
  },
});
