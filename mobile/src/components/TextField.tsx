import { colors, radius, sizes, spacing, typography } from "@sadaksetu/tokens";
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { fontName } from "../theme/fonts";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props extends Omit<TextInputProps, "style" | "secureTextEntry"> {
  label: string;
  hint?: string;
  error?: string;
  prefix?: string;
  isPassword?: boolean;
}

export function TextField({
  label,
  hint,
  error,
  prefix,
  isPassword = false,
  multiline,
  ...input
}: Props) {
  const [isHidden, setHidden] = useState(isPassword);
  return (
    <View style={styles.field}>
      <AppText variant="labelStrong" color="textDark">
        {label}
      </AppText>
      <View
        style={[
          styles.box,
          multiline && styles.multiline,
          error !== undefined && styles.invalid,
        ]}
      >
        {prefix && (
          <AppText variant="input" color="textMuted">
            {prefix}
          </AppText>
        )}
        <TextInput
          {...input}
          multiline={multiline}
          secureTextEntry={isHidden}
          style={[styles.input, multiline && styles.multilineInput]}
          placeholderTextColor={colors.textMuted}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
        />
        {isPassword && (
          <Pressable
            style={styles.eye}
            onPress={() => setHidden(!isHidden)}
            accessibilityRole="button"
            accessibilityLabel={isHidden ? "Show password" : "Hide password"}
          >
            <Icon
              name={isHidden ? "visibility" : "visibilityOff"}
              size={22}
              color="textMuted"
            />
          </Pressable>
        )}
      </View>
      {(error ?? hint) && (
        <AppText
          variant="meta"
          color={error ? "danger" : "textMuted"}
          accessibilityLiveRegion={error ? "polite" : "none"}
        >
          {(error ?? hint)!}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  box: {
    minHeight: sizes.inputHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingLeft: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.sage,
    borderRadius: radius.lg,
  },
  multiline: { minHeight: 140, alignItems: "flex-start" },
  invalid: { borderColor: colors.danger },
  input: {
    flex: 1,
    minHeight: sizes.inputHeight,
    paddingVertical: 0,
    paddingRight: spacing.sm,
    fontFamily: fontName(typography.input),
    fontSize: typography.input.size,
    color: colors.text,
  },
  multilineInput: {
    minHeight: 140,
    paddingVertical: spacing.sm,
    textAlignVertical: "top",
  },
  eye: {
    width: sizes.touchTarget,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
