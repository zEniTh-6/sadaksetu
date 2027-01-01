import { colors } from "@sadaksetu/tokens";
import { Tabs } from "expo-router/js-tabs";
import { BottomNav, type NavItem } from "../../../components";
import { useUnread, useUnreadRefresh } from "../../../inbox/unread";

export const unstable_settings = { anchor: "todays-visits" };

type NavKey = "todays-visits" | "officer-inbox" | "officer-profile";

const NAV_ITEMS: NavItem<NavKey>[] = [
  { key: "todays-visits", label: "Visits", icon: "pinDrop" },
  { key: "officer-inbox", label: "Inbox", icon: "inbox" },
  { key: "officer-profile", label: "Profile", icon: "accountCircle" },
];

export default function TabsLayout() {
  const unread = useUnread();
  useUnreadRefresh();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.page },
      }}
      tabBar={({ state, navigateToTab }) => (
        <BottomNav
          items={NAV_ITEMS.map((item) =>
            item.key === "officer-inbox" ? { ...item, unread } : item,
          )}
          selected={state.routes[state.index].name as NavKey}
          onSelect={(key) =>
            navigateToTab(state.routes.find(({ name }) => name === key)!.key)
          }
        />
      )}
    >
      <Tabs.Screen name="todays-visits" />
      <Tabs.Screen name="officer-inbox" />
      <Tabs.Screen name="officer-profile" />
    </Tabs>
  );
}
