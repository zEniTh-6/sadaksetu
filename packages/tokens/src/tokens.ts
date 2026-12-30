export const colors = {
  page: "#F7F5EE",
  surface: "#FFFFFF",
  surfaceSoft: "#F6F8F5",
  greenPale: "#E7F0E9",
  greenSoft: "#D5E9DC",
  greenSoftBorder: "#CEE9D8",
  greenPill: "#CEE9D8",
  greenPillBorder: "#B2CDBD",
  greenPaleBorder: "#DCE7E0",

  text: "#181C1B",
  textMuted: "#4B5350",
  textGreen: "#476154",
  textGreenDark: "#344C40",
  textDark: "#0E2A22",

  primary: "#0E2A22",
  primaryBorder: "#2B5447",
  primaryRaised: "#263F38",
  primaryRaisedBorder: "#3B524C",
  onPrimary: "#FFFFFF",
  onPrimaryMuted: "#B2CDBD",
  onPrimarySoft: "#D5E9DC",

  gold: "#FFDEAE",
  goldPale: "#FBEFDC",
  goldPaleBorder: "#FEE3BC",
  goldPill: "#FFEBCE",
  goldButton: "#FDE6C5",
  textOnGold: "#4D3300",

  border: "#E5E7EB",
  borderSoft: "#EAEEEC",
  divider: "#E1E3DC",
  dot: "#C4C9C6",

  danger: "#BA1A1A",
  dangerPale: "#FCEBE9",
  dangerBorder: "#F2C9C5",

  photoLabel: "#2E3230",
  photoLabelLight: "#F7F5F0",
  photoLabelDark: "#173F35",

  // Decoration only. Too light for text.
  sage: "#748F80",
  leafPale: "#ECF0E6",
  leaf: "#D5E2D4",
} as const;

export type ColorName = keyof typeof colors;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  full: 999,
} as const;

export const shadows = {
  card: "0px 4px 16px rgba(14, 42, 34, 0.05)",
  raised: "0px 8px 24px rgba(14, 42, 34, 0.18)",
  floating: "0px 4px 8px rgba(94, 66, 18, 0.2)",
} as const;

export const sizes = {
  touchTarget: 48,
  buttonHeight: 40,
  inputHeight: 48,
  iconSmall: 14,
  icon: 18,
  iconLarge: 24,
} as const;

export interface TextStyle {
  family: "serif" | "sans";
  weight: 400 | 500 | 600 | 700;
  size: number;
  lineHeight: number;
  letterSpacing: number;
}

function text(
  family: TextStyle["family"],
  weight: TextStyle["weight"],
  size: number,
  lineHeight: number,
  letterSpacing = 0,
): TextStyle {
  return { family, weight, size, lineHeight, letterSpacing };
}

export const typography = {
  display: text("serif", 700, 24, 32, -0.1),
  wordmark: text("serif", 600, 19, 24, -0.5),
  title: text("serif", 600, 18, 25),
  action: text("sans", 600, 15, 20, -0.4),
  input: text("sans", 500, 15, 20),
  bodyLarge: text("sans", 500, 13, 20),
  body: text("sans", 500, 12, 19, 0.15),
  meta: text("sans", 500, 12, 16, 0.2),
  label: text("sans", 500, 12, 16, 0.12),
  labelStrong: text("sans", 600, 12, 16, 0.08),
  heading: text("sans", 600, 11, 16, 0.25),
  overline: text("sans", 500, 11, 16, 1.95),
  pill: text("sans", 600, 11, 16, 0.12),
  caption: text("sans", 400, 11, 16, -0.1),
  captionStrong: text("sans", 600, 11, 16, -0.15),
  cityName: text("sans", 600, 13, 24),
  cityNote: text("sans", 600, 11, 24, 0.55),
  badge: text("sans", 700, 10, 14, 0.4),
} satisfies Record<string, TextStyle>;

export type TypographyName = keyof typeof typography;

export const fontFamilies = {
  serif: "Noto Serif",
  sans: "Plus Jakarta Sans",
  devanagari: "Noto Sans Devanagari",
} as const;
