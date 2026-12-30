import { colors, typography } from "@sadaksetu/tokens";
import type { ColorName, TypographyName } from "@sadaksetu/tokens";
import { Text, type TextProps } from "react-native";
import { devanagariFontName, fontName } from "../theme/fonts";

const DEVANAGARI_RUN = /([\u0900-\u097F]+(?:[\s-]+[\u0900-\u097F]+)*)/;

interface Props extends Omit<TextProps, "style" | "children"> {
  variant?: TypographyName;
  color?: ColorName;
  align?: "left" | "center";
  children: string;
}

export function AppText({
  variant = "body",
  color = "text",
  align = "left",
  children,
  ...rest
}: Props) {
  const style = typography[variant];
  // The Latin fonts have no Devanagari letters. Letter spacing would pull the
  // vowel signs away from their letters, so it is left out there.
  const runs = children.split(DEVANAGARI_RUN);
  return (
    <Text
      {...rest}
      style={{
        fontFamily: fontName(style),
        fontSize: style.size,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        color: colors[color],
        textAlign: align,
        flexShrink: 1,
      }}
    >
      {runs.map((run, index) =>
        index % 2 === 1 ? (
          <Text
            key={index}
            style={{ fontFamily: devanagariFontName(style), letterSpacing: 0 }}
          >
            {run}
          </Text>
        ) : (
          run
        ),
      )}
    </Text>
  );
}
