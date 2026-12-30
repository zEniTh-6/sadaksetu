const onlyVariables = ["/^var\\(--/", "inherit", "0", "none"];

const config = {
  ignoreFiles: [".next/**", "node_modules/**"],
  rules: {
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": ["/^(rgb|hsl|hwb|lab|lch|oklab|oklch)a?$/"],
    "declaration-property-value-allowed-list": {
      font: onlyVariables,
      "font-size": onlyVariables,
      "font-family": onlyVariables,
      "font-weight": onlyVariables,
      "line-height": onlyVariables,
      "letter-spacing": onlyVariables,
      "border-radius": onlyVariables,
      "box-shadow": onlyVariables,
    },
  },
};

export default config;
