import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getAnimePage, getHomeAnime, getHomeRailAnime } from "@/lib/anilist";
import { BANNER_W, POSTER_W, getOptimizedImageUri } from "@/lib/image-optimization";
import { nsfwFilterParam, useNsfwPreference } from "@/lib/nsfw-preference";
import { fetchHomeFilmCatalog, type FilmPost } from "@/lib/nimewave-providers";
import { animeTitle } from "@/lib/types";
import { hapticLight } from "@/lib/haptics";
import { usePrefetchAnime } from "@/lib/prefetch";
import { LOKLOK } from "@/constants/loklok-theme";
import { AnimeRail } from "@/components/anime-rail";
import { ErrorState } from "@/components/async-state";
import { SkeletonRail, SkeletonHero } from "@/components/skeleton";
import { NotificationSheet } from "@/components/notification-sheet";
import { AppIcon } from "@/components/app-icon";
import { InAppEpisodeAlertMonitor } from "@/hooks/use-in-app-episode-alerts";
import { useWatchHistory } from "@/hooks/use-watch-history";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useNotifications } from "@/hooks/use-notifications";
import { useAnirakuAuth } from "@/providers/auth-provider";
import { useExp } from "@/providers/exp-toast-provider";
import { EXP_RULES, getLevelProgressInfo } from "@/lib/user-level";
import { getDefaultUserAvatarColor, resolveUserAvatarUrl } from "@/lib/aniraku-avatars";
import { BorderAvatar } from "@/components/border-avatar";
import { getEquippedBorderId, subscribeEquippedBorder } from "@/lib/avatar-borders";
import { HomeTopLeaderboard } from "@/components/home-top-leaderboard";
import { HomePublicDiscussionBar } from "@/components/home-public-discussion-bar";
import { NimeWaveTokenIcon } from "@/components/token-icon";
import { TierEmblem } from "@/components/tier-emblem";
import { LevelProgressModal, getTierForLevel } from "@/components/level-progress-modal";
import { getTokenBalance, subscribeBalanceUpdates } from "@/lib/token-service";
import { getCrystalBalance } from "@/lib/topup-service";

export const SERIES_GENRES = [
  { id: "Action", label: "Action" },
  { id: "Game", label: "Game" },
  { id: "Fantasy", label: "Fantasy" },
  { id: "Sci-Fi", label: "Sci-Fi" },
  { id: "Adventure", label: "Adventure" },
  { id: "Comedy", label: "Comedy" },
  { id: "Romance", label: "Romance" },
  { id: "Mystery", label: "Mystery" },
  { id: "Supernatural", label: "Supernatural" },
  { id: "Sports", label: "Sports" },
  { id: "Slice of Life", label: "Slice of Life" },
  { id: "Drama", label: "Drama" },
  { id: "Mecha", label: "Mecha" },
  { id: "Music", label: "Music" },
  { id: "Psychological", label: "Psychological" },
  { id: "Horror", label: "Horror" },
] as const;

type HomeCategoryTab = "all" | "anime" | "film" | "movie" | "schedule";

const HOME_CATEGORY_TABS: Array<{ key: HomeCategoryTab; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "anime", label: "Anime" },
  { key: "film", label: "Film & Series" },
  { key: "movie", label: "Movie" },
  { key: "schedule", label: "Jadwal" },
];

let memoryCachedHome: { trending: any[]; popular: any[]; upcoming: any[] } | null = null;

export default function HomeScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const genreColWidth = Math.floor((Math.min(windowWidth, 600) - 32 - 24) / 4);
  const prefetch = usePrefetchAnime();
  const nsfw = useNsfwPreference();
  const auth = useAnirakuAuth();
  const bookmarks = useBookmarks();
  const watchHistory = useWatchHistory();
  const { grantXp } = useExp();
  const dailyLoginChecked = useRef(false);

  useEffect(() => {
    if (!auth.user || dailyLoginChecked.current) return;
    dailyLoginChecked.current = true;
    const today = new Date().toISOString().split("T")[0];
    void grantXp({
      activityType: EXP_RULES.DAILY_LOGIN.type,
      targetId: today,
      baseXp: EXP_RULES.DAILY_LOGIN.xp,
      description: EXP_RULES.DAILY_LOGIN.label,
      metadata: { date: today },
    });
  }, [auth.user, grantXp]);

  const isAdultParam = nsfwFilterParam(nsfw.enabled);
  const { notifications } = useNotifications();
  const unreadNotifCount = notifications.data?.filter((n) => !n.read).length || 0;
  const [notifSheetVisible, setNotifSheetVisible] = useState(false);
  const [tierModalVisible, setTierModalVisible] = useState(false);
  const [equippedBorderId, setEquippedBorderId] = useState<string | null>(null);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const [activeCategory, setActiveCategory] = useState<HomeCategoryTab>("all");
  const [selectedGenre, setSelectedGenre] = useState<string>("Action");
  const [tokenBalance, setTokenBalance] = useState<number>(0);
  const [crystalBalance, setCrystalBalance] = useState<number>(0);

  const syncEquippedBorder = useCallback(async () => {
    try {
      const bId = await getEquippedBorderId(auth.user?.id);
      setEquippedBorderId(bId);
    } catch {}
  }, [auth.user?.id]);

  const syncTokenBalance = useCallback(async () => {
    try {
      const [bal, cry] = await Promise.all([
        getTokenBalance(auth.user?.id),
        getCrystalBalance(auth.user?.id),
      ]);
      setTokenBalance(bal);
      setCrystalBalance(cry);
    } catch {}
  }, [auth.user?.id]);

  useEffect(() => {
    void syncTokenBalance();
    void syncEquippedBorder();
    const targetId = auth.user?.id?.trim() || "guest";
    const unsubBalances = subscribeBalanceUpdates((payload) => {
      if (payload.userId !== targetId) return;
      if (typeof payload.tokenBalance === "number") {
        setTokenBalance(payload.tokenBalance);
      }
      if (typeof payload.crystalBalance === "number") {
        setCrystalBalance(payload.crystalBalance);
      }
    });
    const unsubBorder = subscribeEquippedBorder((newBorderId, changedUserId) => {
      if (!changedUserId || changedUserId === auth.user?.id || changedUserId === targetId) {
        setEquippedBorderId(newBorderId);
      }
    });
    return () => {
      unsubBalances();
      unsubBorder();
    };
  }, [auth.user?.id, syncTokenBalance, syncEquippedBorder]);

  useFocusEffect(
    useCallback(() => {
      void syncTokenBalance();
      void syncEquippedBorder();
    }, [syncTokenBalance, syncEquippedBorder])
  );

  const [cachedHome, setCachedHome] = useState<{ trending: any[]; popular: any[]; upcoming: any[] } | null>(memoryCachedHome);

  useEffect(() => {
    void AsyncStorage.getItem(`nimewave.cache.home.${isAdultParam}`).then((raw) => {
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.trending) && parsed.trending.length > 0) {
            memoryCachedHome = parsed;
            setCachedHome(parsed);
          }
        } catch {}
      }
    });
  }, [isAdultParam]);

  const home = useQuery({
    queryKey: ["home-anime", isAdultParam],
    queryFn: () => getHomeAnime(isAdultParam),
    placeholderData: cachedHome ?? undefined,
    staleTime: 10 * 60_000,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
  });

  useEffect(() => {
    if (home.data && home.data.trending && home.data.trending.length > 0) {
      memoryCachedHome = home.data;
      void AsyncStorage.setItem(`nimewave.cache.home.${isAdultParam}`, JSON.stringify(home.data)).catch(() => {});
    }
  }, [home.data, isAdultParam]);

  const rails = useQuery({
    queryKey: ["home-rails", isAdultParam],
    queryFn: () => getHomeRailAnime(isAdultParam),
    enabled: Boolean(home.data),
    staleTime: 10 * 60_000,
    retry: 2,
    retryDelay: 1_500,
  });

  const homeFilms = useQuery({
    queryKey: ["home-film-catalog"],
    queryFn: ({ signal }) => fetchHomeFilmCatalog(signal),
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const genreAnime = useQuery({
    queryKey: ["home-genre-rail", selectedGenre, isAdultParam],
    queryFn: () =>
      getAnimePage({
        genre: selectedGenre,
        format: "TV",
        sort: ["POPULARITY_DESC"],
        perPage: 12,
        isAdult: isAdultParam,
      }).then((res) => res.media),
    enabled: Boolean(home.data),
    staleTime: 10 * 60_000,
  });

  const latestAnime = useQuery({
    queryKey: ["home-latest-anime", isAdultParam],
    queryFn: () =>
      getAnimePage({
        status: "RELEASING",
        sort: ["TRENDING_DESC", "POPULARITY_DESC"],
        perPage: 12,
        isAdult: isAdultParam,
      }).then((res) => res.media),
    enabled: Boolean(home.data),
    staleTime: 10 * 60_000,
  });

  const [refreshing, setRefreshing] = useState(false);

  const trendingList = home.data?.trending || [];
  const heroSourceList = useMemo(() => {
    if (activeCategory === "movie" && rails.data?.topMovies?.length) {
      return rails.data.topMovies.slice(0, 5);
    }
    return trendingList.slice(0, 5);
  }, [activeCategory, rails.data?.topMovies, trendingList]);

  const heroCount = heroSourceList.length;
  const touchStartX = useRef<number>(0);

  useEffect(() => {
    if (heroCount <= 1) return;
    const timer = setInterval(() => {
      setActiveBannerIndex((prev) => (prev + 1) % heroCount);
    }, 5500);
    return () => clearInterval(timer);
  }, [heroCount, activeBannerIndex]);

  const resumeRows = useMemo(() => {
    const seen = new Set<number>();
    const list: Array<{
      animeId: number;
      title: string;
      image: string;
      episode: number;
    }> = [];
    for (const row of watchHistory.displayRows ?? []) {
      const animeId = Number(row?.anime_id);
      if (!Number.isFinite(animeId) || animeId <= 0 || seen.has(animeId)) continue;
      seen.add(animeId);
      list.push({
        animeId,
        title: String(row?.anime_title || `Anime #${animeId}`),
        image: String(row?.anime_image || ""),
        episode: Math.max(1, Number(row?.episode_number) || 1),
      });
      if (list.length >= 10) break;
    }
    return list;
  }, [watchHistory.displayRows]);

  const openFilmItem = useCallback((film: FilmPost) => {
    hapticLight();
    router.push({
      pathname: "/anime/[id]",
      params: {
        id: "film",
        provider: film.provider,
        link: film.link,
        title: film.title,
        image: film.image,
      },
    } as never);
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      home.refetch(),
      rails.refetch(),
      latestAnime.refetch(),
      homeFilms.refetch(),
    ]);
    setRefreshing(false);
  };

  if (home.isPending) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <InAppEpisodeAlertMonitor />
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <SkeletonHero />
          <Text style={styles.skeletonRailLabel}>MEMUAT KATALOG LOKLOK...</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.skeletonRailRow}>
            {Array.from({ length: 6 }).map((_, i) => (
              <SkeletonRail key={i} />
            ))}
          </ScrollView>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (home.isError || !home.data) {
    return (
      <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
        <InAppEpisodeAlertMonitor />
        <ErrorState
          message={home.error?.message ?? "Gagal memuat tayangan saat ini."}
          onRetry={() => void home.refetch()}
        />
      </SafeAreaView>
    );
  }

  const currentHero = heroSourceList[activeBannerIndex % (heroSourceList.length || 1)] || trendingList[0];
  const top10Popular = trendingList.slice(0, 10);
  const filmList = homeFilms.data?.posts ?? [];
  const isHeroSaved = currentHero ? bookmarks.isBookmarked(currentHero.id) : false;

  const username =
    auth.profile?.username ||
    auth.user?.user_metadata?.username ||
    auth.user?.email?.split("@")[0] ||
    "NimeWave";

  const displayName =
    auth.profile?.display_name ||
    auth.user?.user_metadata?.full_name ||
    auth.user?.user_metadata?.name ||
    username;

  const resolvedAvatarUri = resolveUserAvatarUrl(auth.user, auth.profile);
  const userAvatarFallbackColor = getDefaultUserAvatarColor(auth.user?.id || username);

  const userExp = Math.max(0, Number(auth.profile?.exp || 0));
  const levelInfo = getLevelProgressInfo(userExp);
  const userLevel = auth.profile?.level ?? levelInfo.level;
  const activeTier = getTierForLevel(userLevel).currentTier;

  const showFilmSection = activeCategory === "all" || activeCategory === "film" || activeCategory === "movie";
  const showAnimeSection = activeCategory === "all" || activeCategory === "anime";
  const showMovieSection = activeCategory === "all" || activeCategory === "movie";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      <InAppEpisodeAlertMonitor />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={LOKLOK.accent}
            colors={[LOKLOK.accent]}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {/* ══════════════════════════════════════════════════════════════
            1. LOKLOK TOP HEADER (BRAND, WALLET/TIER, NOTIF, SEARCH, TABS)
            ══════════════════════════════════════════════════════════════ */}
        <View style={styles.topHeaderSection}>
          <View style={styles.topBrandRow}>
            <View style={styles.brandLeft}>
              <Text style={styles.brandTitle}>NimeWave</Text>
              <View style={styles.loklokEditionPill}>
                <Text style={styles.loklokEditionText}>LOKLOK</Text>
              </View>
            </View>

            <View style={styles.topRightActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Tier ${activeTier.name}, Level ${userLevel}`}
                onPress={() => {
                  hapticLight();
                  setTierModalVisible(true);
                }}
                style={({ pressed }) => [styles.compactLevelPill, pressed && styles.btnPressed]}
              >
                <TierEmblem tierId={activeTier.id} size={13} />
                <Text style={styles.compactLevelText}>Lv.{userLevel}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Saldo Token ${tokenBalance} dan Crystall ${crystalBalance}`}
                onPress={() => {
                  hapticLight();
                  router.push("/topup" as never);
                }}
                style={({ pressed }) => [styles.compactWalletPill, pressed && styles.btnPressed]}
              >
                <NimeWaveTokenIcon size={14} />
                <Text style={styles.compactWalletText}>{tokenBalance.toLocaleString("id-ID")}</Text>
                <View style={styles.walletDivider} />
                <Image
                  source={require("@/assets/images/topup/topup-crystal.png")}
                  style={styles.topCrystalImg}
                  contentFit="contain"
                />
                <Text style={styles.compactWalletText}>{crystalBalance.toLocaleString("id-ID")}</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Notifikasi dan Hadiah"
                onPress={() => {
                  hapticLight();
                  setNotifSheetVisible(true);
                }}
                style={({ pressed }) => [styles.iconCircleBtn, pressed && styles.btnPressed]}
                hitSlop={6}
              >
                <AppIcon name="bell" size={18} color={LOKLOK.text} />
                {unreadNotifCount > 0 ? <View style={styles.notifBadgeDot} /> : null}
              </Pressable>

              <BorderAvatar
                avatarUrl={resolvedAvatarUri}
                fallbackText={displayName || username}
                fallbackColor={userAvatarFallbackColor}
                borderId={equippedBorderId}
                avatarSize={34}
                onPress={() => {
                  hapticLight();
                  router.push("/(tabs)/profile" as never);
                }}
                accessibilityLabel="Buka Profil"
                style={styles.miniAvatarWrap}
              />
            </View>
          </View>

          {/* Search Pill + Chat Action */}
          <View style={styles.topSearchActionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cari anime, film, atau series"
              onPress={() => {
                hapticLight();
                router.push("/search" as never);
              }}
              style={({ pressed }) => [styles.topSearchInputBar, pressed && styles.btnPressed]}
            >
              <AppIcon name="magnify" size={18} color={LOKLOK.accentBright} />
              <Text style={styles.topSearchPlaceholder} numberOfLines={1}>
                Cari anime, film, drama...
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Buka Chat Global"
              onPress={() => {
                hapticLight();
                router.push("/chat-global" as never);
              }}
              style={({ pressed }) => [styles.topQuickActionBtn, pressed && styles.btnPressed]}
            >
              <AppIcon name="chat" size={16} color={LOKLOK.accentBright} />
              <Text style={styles.topQuickActionText}>Chat</Text>
            </Pressable>
          </View>

          {/* Loklok Horizontal Category Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryTabsRow}
          >
            {HOME_CATEGORY_TABS.map((tab) => {
              const isActive = activeCategory === tab.key;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isActive }}
                  onPress={() => {
                    hapticLight();
                    if (tab.key === "schedule") {
                      router.push("/(tabs)/schedule" as never);
                      return;
                    }
                    setActiveCategory(tab.key);
                    setActiveBannerIndex(0);
                  }}
                  style={styles.categoryTabBtn}
                >
                  <Text style={[styles.categoryTabText, isActive && styles.categoryTabTextActive]}>
                    {tab.label}
                  </Text>
                  {isActive ? <View style={styles.categoryTabLine} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* ══════════════════════════════════════════════════════════════
            2. LOKLOK IMMERSIVE HERO CAROUSEL
            ══════════════════════════════════════════════════════════════ */}
        {currentHero ? (
          <View
            style={styles.heroSection}
            onTouchStart={(e) => {
              touchStartX.current = e.nativeEvent.pageX;
            }}
            onTouchEnd={(e) => {
              if (heroCount <= 1) return;
              const dx = e.nativeEvent.pageX - touchStartX.current;
              if (dx > 45) {
                hapticLight();
                setActiveBannerIndex((prev) => (prev - 1 + heroCount) % heroCount);
              } else if (dx < -45) {
                hapticLight();
                setActiveBannerIndex((prev) => (prev + 1) % heroCount);
              }
            }}
          >
            <Pressable
              onPress={() => {
                hapticLight();
                prefetch(currentHero.id);
                router.push((`/anime/${currentHero.id}`) as never);
              }}
              style={({ pressed }) => [styles.heroCard, pressed && styles.btnPressed]}
            >
              <Image
                source={{
                  uri: currentHero.bannerImage
                    ? getOptimizedImageUri(currentHero.bannerImage, BANNER_W)
                    : currentHero.coverImage?.extraLarge
                      ? getOptimizedImageUri(currentHero.coverImage.extraLarge, BANNER_W)
                      : currentHero.coverImage?.large || "",
                }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                transition={350}
                cachePolicy="memory-disk"
              />
              <View style={styles.heroDarkMask} />

              <View style={styles.heroTopBadges}>
                <View style={styles.populerBadge}>
                  <Text style={styles.populerBadgeText}>
                    {activeCategory === "movie" ? "TOP MOVIE" : "PILIHAN UTAMA"}
                  </Text>
                </View>
                <View style={styles.scoreBadge}>
                  <Text style={styles.scoreStarText}>★</Text>
                  <Text style={styles.scoreValueText}>
                    {currentHero.averageScore
                      ? (currentHero.averageScore / 10).toFixed(1)
                      : "8.2"}
                  </Text>
                </View>
              </View>

              <View style={styles.heroBottomContent}>
                <Text style={styles.heroTitle} numberOfLines={2}>
                  {animeTitle(currentHero)}
                </Text>

                <View style={styles.heroMetaRow}>
                  <View style={styles.heroEpsBadge}>
                    <Text style={styles.heroEpsBadgeText}>
                      {currentHero.episodes ? `${currentHero.episodes} Eps` : "Ongoing"}
                    </Text>
                  </View>
                  <Text style={styles.heroSubText}>Sub Indo</Text>
                  <View style={styles.heroHdBadge}>
                    <Text style={styles.heroHdBadgeText}>HD</Text>
                  </View>
                </View>

                <View style={styles.heroActionsRow}>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      prefetch(currentHero.id);
                      router.push({
                        pathname: "/watch/[id]",
                        params: {
                          id: String(currentHero.id),
                          episode: "1",
                          title: animeTitle(currentHero),
                          image:
                            currentHero.coverImage?.extraLarge ||
                            currentHero.coverImage?.large ||
                            "",
                        },
                      } as never);
                    }}
                    style={({ pressed }) => [styles.heroTontonBtn, pressed && styles.btnPressed]}
                  >
                    <AppIcon name="play" size={14} color="#FFFFFF" />
                    <Text style={styles.heroTontonText}>Putar Sekarang</Text>
                  </Pressable>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      hapticLight();
                      bookmarks.toggleWithPicker(currentHero);
                    }}
                    style={({ pressed }) => [
                      styles.heroDetailBtn,
                      isHeroSaved && styles.heroSavedBtn,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <AppIcon
                      name={isHeroSaved ? "check" : "plus"}
                      size={15}
                      color={isHeroSaved ? LOKLOK.accentBright : LOKLOK.text}
                    />
                    <Text style={styles.heroDetailText}>
                      {isHeroSaved ? "Tersimpan" : "Daftar Saya"}
                    </Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>

            <View style={styles.heroDotsRow}>
              {heroSourceList.map((_, idx) => {
                const isActive = idx === (activeBannerIndex % (heroSourceList.length || 1));
                return (
                  <Pressable
                    key={idx}
                    onPress={() => {
                      hapticLight();
                      setActiveBannerIndex(idx);
                    }}
                    hitSlop={10}
                    style={[
                      styles.heroDot,
                      isActive ? styles.heroDotActive : styles.heroDotInactive,
                    ]}
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* ══════════════════════════════════════════════════════════════
            3. LANJUTKAN MENONTON (CONTINUE WATCHING)
            ══════════════════════════════════════════════════════════════ */}
        {resumeRows.length > 0 ? (
          <View style={styles.sectionWrap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.verticalBar} />
                <Text style={styles.sectionTitleText}>Lanjutkan Menonton</Text>
              </View>
              <Pressable onPress={() => router.push("/(tabs)/history" as never)}>
                <Text style={styles.rankingLinkText}>Riwayat &gt;</Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalRailContent}
            >
              {resumeRows.map((entry) => (
                <Pressable
                  key={entry.animeId}
                  onPress={() => {
                    hapticLight();
                    prefetch(entry.animeId);
                    router.push({
                      pathname: "/watch/[id]",
                      params: {
                        id: String(entry.animeId),
                        episode: String(entry.episode),
                        title: entry.title,
                        image: entry.image,
                      },
                    } as never);
                  }}
                  style={({ pressed }) => [styles.animeCardWrap, pressed && styles.btnPressed]}
                >
                  <View style={styles.animePosterWrap}>
                    {entry.image ? (
                      <Image
                        source={{ uri: getOptimizedImageUri(entry.image, POSTER_W) }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                        cachePolicy="memory-disk"
                      />
                    ) : null}
                    <View style={styles.resumeEpPill}>
                      <AppIcon name="play-circle" size={11} color="#FFFFFF" />
                      <Text style={styles.resumeEpText}>Ep {entry.episode}</Text>
                    </View>
                  </View>
                  <Text style={styles.animeCardTitle} numberOfLines={2}>
                    {entry.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* ══════════════════════════════════════════════════════════════
            4. FILM & SERIES PILIHAN (UNIFIED NIMEWAVE PROVIDERS)
            ══════════════════════════════════════════════════════════════ */}
        {showFilmSection && filmList.length > 0 ? (
          <View style={styles.sectionWrap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.verticalBar} />
                <Text style={styles.sectionTitleText}>{"Film & Series Pilihan"}</Text>
              </View>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/search",
                    params: { q: "movie" },
                  } as never)
                }
              >
                <Text style={styles.rankingLinkText}>Jelajahi &gt;</Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalRailContent}
            >
              {filmList.slice(0, 14).map((film, idx) => (
                <Pressable
                  key={`${film.provider}-${film.link}-${idx}`}
                  onPress={() => openFilmItem(film)}
                  style={({ pressed }) => [styles.animeCardWrap, pressed && styles.btnPressed]}
                >
                  <View style={styles.animePosterWrap}>
                    {film.image ? (
                      <Image
                        source={{ uri: film.image }}
                        style={StyleSheet.absoluteFill}
                        contentFit="cover"
                        transition={150}
                        cachePolicy="memory-disk"
                      />
                    ) : null}
                    <View style={styles.filmCornerBadge}>
                      <Text style={styles.filmCornerText}>HD</Text>
                    </View>
                  </View>
                  <Text style={styles.animeCardTitle} numberOfLines={2}>
                    {film.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* ══════════════════════════════════════════════════════════════
            5. ANIME TERBARU & TOP 10 POPULER
            ══════════════════════════════════════════════════════════════ */}
        {showAnimeSection && (latestAnime.data?.length || rails.data?.ongoing?.length) ? (
          <AnimeRail
            title="Anime Terbaru"
            items={latestAnime.data?.length ? latestAnime.data : (rails.data?.ongoing ?? [])}
            seeAllParams={{ status: "RELEASING", sort: "TRENDING_DESC", title: "Anime Terbaru" }}
          />
        ) : null}

        {showAnimeSection ? (
          <View style={styles.sectionWrap}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.verticalBar} />
                <Text style={styles.sectionTitleText}>Top 10 Populer</Text>
              </View>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/search",
                    params: { sort: "POPULARITY_DESC", title: "Top 10 Anime" },
                  } as never)
                }
              >
                <Text style={styles.rankingLinkText}>Ranking &gt;</Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalRailContent}
            >
              {top10Popular.map((item, idx) => (
                <Pressable
                  key={item.id}
                  onPress={() => {
                    hapticLight();
                    prefetch(item.id);
                    router.push((`/anime/${item.id}`) as never);
                  }}
                  style={({ pressed }) => [styles.animeCardWrap, pressed && styles.btnPressed]}
                >
                  <View style={styles.animePosterWrap}>
                    <Image
                      source={{
                        uri: getOptimizedImageUri(
                          item.coverImage?.extraLarge || item.coverImage?.large || "",
                          POSTER_W
                        ),
                      }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={150}
                      cachePolicy="memory-disk"
                    />
                    <View style={styles.rankBadge}>
                      <Text style={styles.rankBadgeText}>#{idx + 1}</Text>
                    </View>
                    <View style={styles.cardScoreBadge}>
                      <Text style={styles.cardScoreStar}>★</Text>
                      <Text style={styles.cardScoreValue}>
                        {item.averageScore ? (item.averageScore / 10).toFixed(1) : "8.5"}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.animeCardTitle} numberOfLines={2}>
                    {animeTitle(item)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* ══════════════════════════════════════════════════════════════
            6. RAILS LAINNYA (TRENDING, ONGOING, POPULAR, TOP MOVIES)
            ══════════════════════════════════════════════════════════════ */}
        {showAnimeSection && home.data.trending?.length ? (
          <AnimeRail
            title="Sedang Trending"
            items={home.data.trending}
            seeAllParams={{ sort: "TRENDING_DESC", title: "Sedang Trending" }}
          />
        ) : null}

        {showAnimeSection && rails.data?.ongoing?.length ? (
          <AnimeRail
            title="Tayang Musim Ini"
            items={rails.data.ongoing}
            seeAllParams={{ status: "RELEASING", sort: "POPULARITY_DESC", title: "Tayang Musim Ini" }}
          />
        ) : null}

        {showAnimeSection && home.data.popular?.length ? (
          <AnimeRail
            title="Populer Sepanjang Masa"
            items={home.data.popular}
            seeAllParams={{ sort: "POPULARITY_DESC", title: "Populer Sepanjang Masa" }}
          />
        ) : null}

        {showMovieSection && rails.data?.topMovies?.length ? (
          <AnimeRail
            title="Top Movies"
            items={rails.data.topMovies}
            seeAllParams={{ format: "MOVIE", sort: "SCORE_DESC", title: "Top Movies" }}
          />
        ) : null}

        {/* ══════════════════════════════════════════════════════════════
            7. KOMUNITAS NIMEWAVE (CHAT GLOBAL & LEADERBOARD)
            ══════════════════════════════════════════════════════════════ */}
        <HomePublicDiscussionBar />
        <HomeTopLeaderboard />

        {/* ══════════════════════════════════════════════════════════════
            8. GENRE EXPLORER
            ══════════════════════════════════════════════════════════════ */}
        <View style={styles.genreSectionWrap}>
          <View style={styles.genreSectionHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.genreSectionBadgeRow}>
                <View style={styles.genreBadgePill}>
                  <Text style={styles.genreBadgeText}>GENRE</Text>
                </View>
                <Text style={styles.genreSectionTitle}>Jelajah Kategori</Text>
              </View>
              <Text style={styles.genreSectionSubtitle}>
                Pilih genre favorit untuk rekomendasi instan
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Lihat semua series genre ${selectedGenre}`}
              onPress={() => {
                hapticLight();
                router.push(
                  `/search?genre=${selectedGenre}&format=TV&title=${encodeURIComponent(
                    selectedGenre + " Series"
                  )}` as never
                );
              }}
              style={({ pressed }) => [styles.seeAllGenreBtn, pressed && styles.btnPressed]}
            >
              <Text style={styles.seeAllGenreText}>Lihat Semua</Text>
              <AppIcon name="chevron-right" size={14} color={LOKLOK.accentBright} />
            </Pressable>
          </View>

          <View style={styles.genreGrid}>
            {SERIES_GENRES.map((g) => {
              const active = g.id === selectedGenre;
              return (
                <Pressable
                  key={g.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Pilih genre ${g.label}`}
                  onPress={() => {
                    hapticLight();
                    if (selectedGenre === g.id) {
                      router.push(
                        `/search?genre=${g.id}&format=TV&title=${encodeURIComponent(
                          g.label + " Series"
                        )}` as never
                      );
                    } else {
                      setSelectedGenre(g.id);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.genreBtn,
                    { width: genreColWidth },
                    active && styles.genreBtnActive,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Text
                    style={[styles.genreBtnText, active && styles.genreBtnTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {g.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {genreAnime.isLoading ? (
            <View style={{ marginTop: 8 }}>
              <SkeletonRail />
            </View>
          ) : genreAnime.data?.length ? (
            <View style={{ marginTop: 4 }}>
              <AnimeRail
                title={`Top ${selectedGenre} Series`}
                items={genreAnime.data}
                seeAllParams={{
                  genre: selectedGenre,
                  format: "TV",
                  sort: "POPULARITY_DESC",
                  title: `${selectedGenre} Series`,
                }}
              />
            </View>
          ) : null}
        </View>

        <View style={{ height: 92 }} />
      </ScrollView>

      <NotificationSheet
        visible={notifSheetVisible}
        onClose={() => setNotifSheetVisible(false)}
      />
      <LevelProgressModal
        visible={tierModalVisible}
        onClose={() => setTierModalVisible(false)}
        userLevel={userLevel}
        totalXP={userExp}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LOKLOK.bg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    gap: 16,
  },
  btnPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },

  // ─── 1. LOKLOK TOP HEADER ───
  topHeaderSection: {
    width: "100%",
    gap: 10,
    paddingTop: 2,
  },
  topBrandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  brandLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  brandTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 20,
    color: LOKLOK.text,
    letterSpacing: -0.4,
  },
  loklokEditionPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: LOKLOK.accentSoft,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
  },
  loklokEditionText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 9,
    color: LOKLOK.accentBright,
    letterSpacing: 0.8,
  },
  topRightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  compactLevelPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  compactLevelText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 10.5,
    color: LOKLOK.textSecondary,
  },
  compactWalletPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  compactWalletText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 11,
    color: LOKLOK.text,
  },
  walletDivider: {
    width: 1,
    height: 11,
    backgroundColor: LOKLOK.borderStrong,
    marginHorizontal: 1,
  },
  topCrystalImg: {
    width: 13,
    height: 13,
  },
  iconCircleBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    alignItems: "center",
    justifyContent: "center",
  },
  miniAvatarWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  notifBadgeDot: {
    position: "absolute",
    top: 7,
    right: 7,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: LOKLOK.accent,
    borderWidth: 1.5,
    borderColor: LOKLOK.surface,
  },
  topSearchActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  topSearchInputBar: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 14,
  },
  topSearchPlaceholder: {
    flex: 1,
    fontFamily: "Nunito-SemiBold",
    fontSize: 13,
    color: LOKLOK.textMuted,
  },
  topQuickActionBtn: {
    height: 42,
    paddingHorizontal: 13,
    borderRadius: 21,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  topQuickActionText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: LOKLOK.text,
  },
  categoryTabsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 20,
    paddingHorizontal: 2,
    borderBottomWidth: 1,
    borderBottomColor: LOKLOK.border,
  },
  categoryTabBtn: {
    paddingTop: 4,
    paddingBottom: 9,
    alignItems: "center",
    position: "relative",
  },
  categoryTabText: {
    fontFamily: "Nunito-Bold",
    fontSize: 13.5,
    color: LOKLOK.textSecondary,
  },
  categoryTabTextActive: {
    fontFamily: "Nunito-ExtraBold",
    color: LOKLOK.text,
  },
  categoryTabLine: {
    position: "absolute",
    bottom: 0,
    left: 2,
    right: 2,
    height: 3,
    borderRadius: 2,
    backgroundColor: LOKLOK.accent,
  },

  // ─── 2. HERO BANNER ───
  heroSection: {
    width: "100%",
    gap: 10,
  },
  heroCard: {
    width: "100%",
    height: 232,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  heroDarkMask: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(11, 12, 16, 0.36)",
    ...(Platform.OS === "web"
      ? ({
          backgroundImage:
            "linear-gradient(180deg, rgba(11,12,16,0.05) 0%, rgba(11,12,16,0.35) 38%, rgba(11,12,16,0.86) 76%, rgba(11,12,16,0.98) 100%)",
        } as any)
      : {}),
  },
  heroTopBadges: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  populerBadge: {
    backgroundColor: LOKLOK.accent,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  populerBadgeText: {
    fontFamily: "Nunito-Black",
    color: "#FFFFFF",
    fontSize: 10,
    letterSpacing: 0.5,
  },
  scoreBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(11, 12, 16, 0.72)",
    borderWidth: 1,
    borderColor: LOKLOK.borderStrong,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  scoreStarText: {
    color: LOKLOK.ratingGold,
    fontSize: 11,
  },
  scoreValueText: {
    fontFamily: "Nunito-Bold",
    color: "#FFFFFF",
    fontSize: 11,
  },
  heroBottomContent: {
    position: "absolute",
    bottom: 14,
    left: 14,
    right: 14,
    gap: 4,
  },
  heroTitle: {
    fontFamily: "Nunito-Black",
    color: "#FFFFFF",
    fontSize: 19,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  heroEpsBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  heroEpsBadgeText: {
    fontFamily: "Nunito-Bold",
    color: LOKLOK.text,
    fontSize: 11,
  },
  heroSubText: {
    fontFamily: "Nunito-SemiBold",
    color: LOKLOK.textSecondary,
    fontSize: 11.5,
  },
  heroHdBadge: {
    backgroundColor: LOKLOK.accentSoft,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  heroHdBadgeText: {
    fontFamily: "Nunito-Black",
    color: LOKLOK.accentBright,
    fontSize: 9.5,
  },
  heroActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  heroTontonBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: LOKLOK.accent,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  heroTontonText: {
    fontFamily: "Nunito-ExtraBold",
    color: "#FFFFFF",
    fontSize: 12.5,
  },
  heroDetailBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(21, 24, 34, 0.85)",
    borderWidth: 1,
    borderColor: LOKLOK.borderStrong,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  heroSavedBtn: {
    borderColor: LOKLOK.accentBorder,
    backgroundColor: LOKLOK.accentSoft,
  },
  heroDetailText: {
    fontFamily: "Nunito-Bold",
    color: LOKLOK.text,
    fontSize: 12.5,
  },
  heroDotsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  heroDot: {
    borderRadius: 3,
  },
  heroDotActive: {
    width: 20,
    height: 4.5,
    backgroundColor: LOKLOK.accent,
  },
  heroDotInactive: {
    width: 5,
    height: 4.5,
    backgroundColor: LOKLOK.surfaceInteractive,
  },

  // ─── RAILS ───
  sectionWrap: {
    width: "100%",
    gap: 12,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  verticalBar: {
    width: 3.5,
    height: 16,
    borderRadius: 2,
    backgroundColor: LOKLOK.accent,
  },
  sectionTitleText: {
    fontFamily: "Nunito-ExtraBold",
    color: LOKLOK.text,
    fontSize: 16,
    letterSpacing: -0.2,
  },
  rankingLinkText: {
    fontFamily: "Nunito-Bold",
    color: LOKLOK.textSecondary,
    fontSize: 12,
  },
  horizontalRailContent: {
    gap: 12,
    paddingRight: 10,
  },
  animeCardWrap: {
    width: 124,
    gap: 6,
  },
  animePosterWrap: {
    width: 124,
    height: 172,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  rankBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: LOKLOK.accent,
  },
  rankBadgeText: {
    color: "#FFFFFF",
    fontFamily: "Nunito-Black",
    fontSize: 10,
  },
  resumeEpPill: {
    position: "absolute",
    bottom: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(108, 92, 231, 0.92)",
  },
  resumeEpText: {
    color: "#FFFFFF",
    fontFamily: "Nunito-ExtraBold",
    fontSize: 10,
  },
  filmCornerBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: "rgba(11, 12, 16, 0.82)",
    borderWidth: 1,
    borderColor: LOKLOK.borderStrong,
  },
  filmCornerText: {
    color: LOKLOK.accentBright,
    fontFamily: "Nunito-ExtraBold",
    fontSize: 9.5,
  },
  cardScoreBadge: {
    position: "absolute",
    bottom: 6,
    right: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(11, 12, 16, 0.78)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  cardScoreStar: {
    color: LOKLOK.ratingGold,
    fontSize: 9.5,
  },
  cardScoreValue: {
    fontFamily: "Nunito-Bold",
    color: "#FFFFFF",
    fontSize: 10,
  },
  animeCardTitle: {
    fontFamily: "Nunito-Bold",
    color: LOKLOK.text,
    fontSize: 12,
    lineHeight: 16,
  },

  skeletonRailLabel: {
    fontFamily: "Nunito-Bold",
    color: LOKLOK.textMuted,
    fontSize: 11,
    paddingHorizontal: 4,
  },
  skeletonRailRow: {
    gap: 10,
  },

  // ─── GENRE EXPLORER ───
  genreSectionWrap: {
    marginTop: 6,
    gap: 12,
  },
  genreSectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  genreSectionBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  genreBadgePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: LOKLOK.accentSoft,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
  },
  genreBadgeText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 9.5,
    color: LOKLOK.accentBright,
    letterSpacing: 0.6,
  },
  genreSectionTitle: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 17,
    color: LOKLOK.text,
    letterSpacing: -0.2,
  },
  genreSectionSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 12,
    color: LOKLOK.textMuted,
    marginTop: 2,
  },
  seeAllGenreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  seeAllGenreText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11.5,
    color: LOKLOK.text,
  },
  genreGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
  },
  genreBtn: {
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    alignItems: "center",
    justifyContent: "center",
  },
  genreBtnActive: {
    backgroundColor: LOKLOK.accent,
    borderColor: LOKLOK.accent,
  },
  genreBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: LOKLOK.textSecondary,
    textAlign: "center",
  },
  genreBtnTextActive: {
    fontFamily: "Nunito-Black",
    color: "#FFFFFF",
  },
});
