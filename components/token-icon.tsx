import { Image } from "expo-image";
import type { ImageStyle, StyleProp } from "react-native";

const TOKEN_ICON_SOURCE = require("@/assets/images/nimewave-token.png");

type NimeWaveTokenIconProps = {
  size?: number;
  style?: StyleProp<ImageStyle>;
};

/**
 * Official NimeWave Token emblem icon.
 */
export function NimeWaveTokenIcon({ size = 20, style }: NimeWaveTokenIconProps) {
  return (
    <Image
      source={TOKEN_ICON_SOURCE}
      style={[{ width: size, height: size }, style]}
      contentFit="contain"
    />
  );
}
