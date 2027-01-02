import { colors, spacing } from "@sadaksetu/tokens";
import { StatusBar } from "expo-status-bar";
import type { ReactNode } from "react";
import {
  KeyboardAvoidingView,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QueueBanner } from "../offline/QueueBanner";

interface Props {
  header: ReactNode;
  footer?: ReactNode;
  // For a screen that fills the space itself, such as one with a map.
  isFixed?: boolean;
  isRefreshing?: boolean;
  onRefresh?: () => void;
  children: ReactNode;
}

export function Screen({
  header,
  footer,
  isFixed = false,
  isRefreshing = false,
  onRefresh,
  children,
}: Props) {
  const { top, bottom } = useSafeAreaInsets();
  // A footer leaves room for the phone's own buttons itself.
  const room = { paddingBottom: spacing.md + (footer ? 0 : bottom) };
  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: top }]}
      behavior="padding"
    >
      <StatusBar style="dark" />
      {header}
      <QueueBanner />
      {isFixed ? (
        <View style={[styles.fixed, room]}>{children}</View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, room]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh && (
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={onRefresh}
                colors={[colors.primary]}
                tintColor={colors.primary}
              />
            )
          }
        >
          {children}
        </ScrollView>
      )}
      {footer}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  scroll: { flex: 1 },
  content: { flexGrow: 1, paddingTop: spacing.md },
  fixed: { flex: 1, paddingTop: spacing.md },
});
