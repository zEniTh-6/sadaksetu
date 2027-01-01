import { colors } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { BottomNav, type NavItem } from "../../../components";
import { useUnread, useUnreadRefresh } from "../../../inbox/unread";

type NavKey = "index" | "map" | "report" | "inbox" | "profile";

const NAV_ITEMS: NavItem<NavKey>[] = [
  { key: "index", label: "Home", icon: "home" },
  { key: "map", label: "Map", icon: "explore" },
  {
    key: "report",
    label: "Report a road defect",
    icon: "addPhoto",
    isMain: true,
  },
  { key: "inbox", label: "Inbox", icon: "inbox" },
  { key: "profile", label: "Profile", icon: "accountCircle" },
];

export default function TabsLayout() {
  const unread = useUnread();
  useUnreadRefresh();
  const router = useRouter();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.page },
      }}
      tabBar={({ state, navigateToTab }) => (
        <BottomNav
          items={NAV_ITEMS.map((item) =>
            item.key === "inbox" ? { ...item, unread } : item,
          )}
          selected={state.routes[state.index].name as NavKey}
          onSelect={(key) => {
            const tab = state.routes.find(({ name }) => name === key);
            if (tab) {
              navigateToTab(tab.key);
            } else {
              router.push("/report");
            }
          }}
        />
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="map" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
