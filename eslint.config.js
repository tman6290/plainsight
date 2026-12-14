import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "design/**",
      "var/**",
      // Python virtual environments ship JavaScript of their own.
      "**/.venv/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  {
    // S7.4: report text and model output render as text only.
    files: ["apps/observer/**/*.{ts,tsx}", "apps/dashboard/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "S7.4: render text as text. No dangerouslySetInnerHTML.",
        },
        {
          selector: "MemberExpression[property.name='innerHTML']",
          message: "S7.4: render text as text. No innerHTML.",
        },
      ],
    },
  },
);
