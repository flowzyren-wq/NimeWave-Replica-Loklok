import { useEffect, useState } from "react";
import { Tabs } from "expo-router";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { type BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Image } from "expo-image";
import { AppIcon } from "@/components/app-icon";
import { LOKLOK } from "@/constants/loklok-theme";
import { hapticLight } from "@/lib/haptics";
import { useAnirakuAuth } from "@/providers/auth-provider";
import {
  getDefaultUserAvatarColor,
  resolveUserAvatarUrl,
} from "@/lib/aniraku-avatars";

const TAB_CONFIG: Record<string, { label: string; icon: string }> = {
  index: { label: "Beranda", icon: "home" },
  catalog: { label: "Jelajah", icon: "compass-outline" },
  schedule: { label: "Jadwal", icon: "calendar" },
  library: { label: "Daftar Saya", icon: "bookmark-outline" },
  profile: { label: "Saya", icon: "account" },
};

const VISIBLE_TAB_ORDER = ["index", "catalog", "schedule", "library", "profile"] as const;

function CinemaTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === "web" ? 8 : Math.max(insets.bottom, 8);
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  const auth = useAnirakuAuth();

  const username =
    auth.profile?.display_name ||
    auth.profile?.username ||
    auth.user?.user_metadata?.name ||
    auth.user?.email?.split("@")[0] ||
    "User";
  const avatarSrc = resolveUserAvatarUrl(auth.user, auth.profile);
  const avatarFallbackColor = getDefaultUserAvatarColor(auth.user?.id || username);
  const avatarFallbackInitial = username.trim().charAt(0).toUpperCase() || "U";

  useEffect(() => {
    setAvatarLoadError(false);
  }, [avatarSrc, auth.user?.id]);

  const activeRouteName = state.routes[state.index]?.name;
  const visibleRoutes = VISIBLE_TAB_ORDER.map((name) =>
    state.routes.find((r) => r.name === name)
  ).filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <View style={[styles.barWrap, { paddingBottom: bottomPad }]}>
      <View style={styles.barInner}>
        {visibleRoutes.map((route) => {
          const config = TAB_CONFIG[route.name] || {
            label: route.name,
            icon: "circle-outline",
          };
          const isFocused = activeRouteName === route.name;
          const isProfile = route.name === "profile";

          const onPress = () => {
            hapticLight();
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              style={({ pressed }) => [styles.tabBtn, pressed && styles.tabPressed]}
              hitSlop={4}
            >
              <View style={[styles.iconPill, isFocused && styles.iconPillActive]}>
                {isProfile && avatarSrc && !avatarLoadError ? (
                  <View
                    style={[
                      styles.avatarWrap,
                      isFocused && styles.avatarWrapActive,
                    ]}
                  >
                    <Image
                      source={{ uri: avatarSrc }}
                      onError={() => setAvatarLoadError(true)}
                      style={styles.avatarImg}
                      contentFit="cover"
                    />
                  </View>
                ) : isProfile && auth.user ? (
                  <View
                    style={[
                      styles.avatarWrap,
                      { backgroundColor: avatarFallbackColor },
                      isFocused && styles.avatarWrapActive,
                    ]}
                  >
                    <Text style={styles.avatarInitial}>{avatarFallbackInitial}</Text>
                  </View>
                ) : (
                  <AppIcon
                    name={config.icon}
                    size={21}
                    color={isFocused ? LOKLOK.accentBright : LOKLOK.textMuted}
                  />
                )}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  isFocused ? styles.tabLabelActive : styles.tabLabelInactive,
                ]}
                numberOfLines={1}
              >
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <CinemaTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Beranda" }} />
      <Tabs.Screen name="catalog" options={{ title: "Jelajah" }} />
      <Tabs.Screen name="schedule" options={{ title: "Jadwal" }} />
      <Tabs.Screen name="library" options={{ title: "Daftar Saya" }} />
      <Tabs.Screen name="profile" options={{ title: "Saya" }} />
      <Tabs.Screen name="history" options={{ href: null }} />
      <Tabs.Screen name="random" options={{ href: null }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  barWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: LOKLOK.tabBarBg,
    borderTopWidth: 1,
    borderTopColor: LOKLOK.border,
    paddingTop: 6,
    paddingHorizontal: 8,
    zIndex: 9999,
    ...(Platform.OS === "web"
      ? ({
          backdropFilter: "blur(18px)",
          WebkitBackdropFilter: "blur(18px)",
        } as any)
      : {}),
  },
  barInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    maxWidth: 640,
    width: "100%",
    alignSelf: "center",
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 2,
  },
  tabPressed: {
    opacity: 0.78,
  },
  iconPill: {
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  iconPillActive: {
    backgroundColor: LOKLOK.accentSoft,
  },
  tabLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 10.5,
  },
  tabLabelActive: {
    color: LOKLOK.text,
    fontFamily: "Nunito-ExtraBold",
  },
  tabLabelInactive: {
    color: LOKLOK.textMuted,
  },
  avatarWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: LOKLOK.borderStrong,
  },
  avatarWrapActive: {
    borderWidth: 1.5,
    borderColor: LOKLOK.accentBright,
  },
  avatarImg: {
    width: "100%",
    height: "100%",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontSize: 10.5,
    fontFamily: "Nunito-ExtraBold",
  },
});
