// Shared by the mobile and web lint checks. Colours, text styles, corners and
// shadows come from the tokens, so their values may not be written in the apps.
const message =
  "Use a value from @sadaksetu/tokens (see docs/design-system.md).";

const TOKEN_PROPERTIES =
  "/^(fontSize|lineHeight|letterSpacing|fontFamily|fontWeight|boxShadow|border.*Radius)$/";
const COLOR_PROPERTIES = "/([cC]olor|^background|^fill|^stroke)$/";
const NAMED_COLORS =
  "/^(white|black|red|green|blue|yellow|orange|purple|pink|brown|gr[ae]y|navy|teal|silver|(light|dark)[a-z]+)$/i";

const selectors = [
  "Literal[value=/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/]",
  "Literal[value=/\\b(rgb|hsl|hwb|lab|lch|oklab|oklch)a?\\(/]",
  "TemplateElement[value.raw=/#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\\b/]",
  "TemplateElement[value.raw=/\\b(rgb|hsl|hwb|lab|lch|oklab|oklch)a?\\(/]",
  `Property[key.name=${TOKEN_PROPERTIES}] > Literal:not([value=0])`,
  `Property[key.name=${COLOR_PROPERTIES}] > Literal[value=${NAMED_COLORS}]`,
];

export const onlyTokens = {
  files: ["**/*.{ts,tsx}"],
  rules: {
    "no-restricted-syntax": [
      "error",
      ...selectors.map((selector) => ({ selector, message })),
    ],
  },
};
