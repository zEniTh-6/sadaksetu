import { colors } from "@sadaksetu/tokens";
import { Tabs } from "expo-router/js-tabs";
import { BottomNav, type NavItem } from "../../../components";

export const unstable_settings = { anchor: "my-jobs" };

type NavKey = "my-jobs" | "account";

const NAV_ITEMS: NavItem<NavKey>[] = [
  { key: "my-jobs", label: "My jobs", icon: "assignment" },
  { key: "account", label: "Profile", icon: "accountCircle" },
];

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.page },
      }}
      tabBar={({ state, navigateToTab }) => (
        <BottomNav
          items={NAV_ITEMS}
          selected={state.routes[state.index].name as NavKey}
          onSelect={(key) =>
            navigateToTab(state.routes.find(({ name }) => name === key)!.key)
          }
        />
      )}
    >
      <Tabs.Screen name="my-jobs" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
