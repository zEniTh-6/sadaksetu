import { colors, icons, iconViewBox, sizes } from "@sadaksetu/tokens";
import type { ColorName, IconName } from "@sadaksetu/tokens";
import Svg, { Path } from "react-native-svg";

interface Props {
  name: IconName;
  size?: number;
  color?: ColorName;
}

export function Icon({ name, size = sizes.icon, color = "textDark" }: Props) {
  return (
    <Svg width={size} height={size} viewBox={iconViewBox}>
      <Path d={icons[name]} fill={colors[color]} />
    </Svg>
  );
}
