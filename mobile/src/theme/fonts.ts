import {
  NotoSansDevanagari_400Regular,
  NotoSansDevanagari_500Medium,
  NotoSansDevanagari_600SemiBold,
  NotoSansDevanagari_700Bold,
} from "@expo-google-fonts/noto-sans-devanagari";
import {
  NotoSerif_600SemiBold,
  NotoSerif_700Bold,
} from "@expo-google-fonts/noto-serif";
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from "@expo-google-fonts/plus-jakarta-sans";
import type { TextStyle } from "@sadaksetu/tokens";

export const fontFiles = {
  "serif-600": NotoSerif_600SemiBold,
  "serif-700": NotoSerif_700Bold,
  "sans-400": PlusJakartaSans_400Regular,
  "sans-500": PlusJakartaSans_500Medium,
  "sans-600": PlusJakartaSans_600SemiBold,
  "sans-700": PlusJakartaSans_700Bold,
  "devanagari-400": NotoSansDevanagari_400Regular,
  "devanagari-500": NotoSansDevanagari_500Medium,
  "devanagari-600": NotoSansDevanagari_600SemiBold,
  "devanagari-700": NotoSansDevanagari_700Bold,
};

// Each weight is its own font family, because Android ignores fontWeight for
// fonts that are loaded by the app.
export function fontName({ family, weight }: TextStyle): string {
  return `${family}-${weight}`;
}

export function devanagariFontName({ weight }: TextStyle): string {
  return `devanagari-${weight}`;
}
