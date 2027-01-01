import { colors } from "@sadaksetu/tokens";
import { Tabs } from "expo-router/js-tabs";
import { BottomNav, type NavItem } from "../../../components";
import { useUnread, useUnreadRefresh } from "../../../inbox/unread";

export const unstable_settings = { anchor: "my-jobs" };

type NavKey = "my-jobs" | "job-messages" | "account";

const NAV_ITEMS: NavItem<NavKey>[] = [
  { key: "my-jobs", label: "My jobs", icon: "assignment" },
  { key: "job-messages", label: "Inbox", icon: "inbox" },
  { key: "account", label: "Profile", icon: "accountCircle" },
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
            item.key === "job-messages" ? { ...item, unread } : item,
          )}
          selected={state.routes[state.index].name as NavKey}
          onSelect={(key) =>
            navigateToTab(state.routes.find(({ name }) => name === key)!.key)
          }
        />
      )}
    >
      <Tabs.Screen name="my-jobs" />
      <Tabs.Screen name="job-messages" />
      <Tabs.Screen name="account" />
    </Tabs>
  );
}
