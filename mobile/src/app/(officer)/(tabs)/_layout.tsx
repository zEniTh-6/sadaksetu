import { colors } from "@sadaksetu/tokens";
import { Tabs } from "expo-router/js-tabs";
import { BottomNav, type NavItem } from "../../../components";

export const unstable_settings = { anchor: "todays-visits" };

type NavKey = "todays-visits" | "officer-profile";

const NAV_ITEMS: NavItem<NavKey>[] = [
  { key: "todays-visits", label: "Today's visits", icon: "pinDrop" },
  { key: "officer-profile", label: "Profile", icon: "accountCircle" },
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
      <Tabs.Screen name="todays-visits" />
      <Tabs.Screen name="officer-profile" />
    </Tabs>
  );
}
