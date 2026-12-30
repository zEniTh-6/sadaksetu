import {
  colors,
  icons,
  iconViewBox,
  sizes,
  type ColorName,
  type IconName,
} from "@sadaksetu/tokens";

interface Props {
  name: IconName;
  size?: number;
  color?: ColorName;
}

export function Icon({ name, size = sizes.icon, color }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={iconViewBox}
      fill={color ? colors[color] : "currentColor"}
      aria-hidden
      style={{ flexShrink: 0 }}
    >
      <path d={icons[name]} />
    </svg>
  );
}
