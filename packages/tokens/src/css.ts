import {
  colors,
  fontFamilies,
  radius,
  shadows,
  spacing,
  sizes,
  typography,
} from "./tokens";

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

function variables(prefix: string, values: Record<string, string>): string[] {
  return Object.entries(values).map(
    ([name, value]) => `--${prefix}-${kebab(name)}: ${value};`,
  );
}

function pixels(values: Record<string, number>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(values).map(([name, value]) => [name, `${value}px`]),
  );
}

// The same tokens as CSS variables, for the web app. Use a text style with
// `font: var(--text-title); letter-spacing: var(--tracking-title);`.
export function cssVariables(): string {
  const { serif, sans, devanagari } = fontFamilies;
  const lines = [
    `--family-serif: "${serif}", "${devanagari}", serif;`,
    `--family-sans: "${sans}", "${devanagari}", sans-serif;`,
    ...variables("color", colors),
    ...variables("space", pixels(spacing)),
    ...variables("radius", pixels(radius)),
    ...variables("shadow", shadows),
    ...variables("size", pixels(sizes)),
  ];
  for (const [name, style] of Object.entries(typography)) {
    lines.push(
      `--text-${kebab(name)}: ${style.weight} ${style.size}px/${style.lineHeight}px var(--family-${style.family});`,
      `--tracking-${kebab(name)}: ${style.letterSpacing}px;`,
    );
  }
  return `:root {\n  ${lines.join("\n  ")}\n}`;
}
