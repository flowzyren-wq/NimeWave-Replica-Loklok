import { useCallback, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { useLocalSearchParams, router } from "expo-router";
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import * as Haptics from "expo-haptics";
import {
  getAnimePage,
  isAniListRateLimitError,
  sanitizeMediaFormat,
  sanitizeMediaSortList,
  sanitizeMediaStatus,
} from "@/lib/anilist";
import { searchCommitDelayMs } from "@/lib/search-input";
import { nsfwFilterParam, useNsfwPreference } from "@/lib/nsfw-preference";
import {
  EMPTY_FILTERS,
  coerceFilters,
  countActiveFilters,
  filterSignature,
  hasActiveFilters,
  type SearchFilters,
} from "@/lib/search-filters";
import { animeTitle, type Anime } from "@/lib/types";
import { POSTER_W, getOptimizedImageUri } from "@/lib/image-optimization";
import { ErrorState, LoadingState, EmptyState } from "@/components/async-state";
import { AppIcon } from "@/components/app-icon";
import { DotLabel, nothing } from "@/components/nothing-ui";
import { NativeScreen } from "@/components/screen";
import { SearchFilterSheet } from "@/components/search-filter-sheet";
import {
  fetchHomeFilmCatalog,
  searchUnifiedFilms,
  type FilmPost,
} from "@/lib/nimewave-providers";

type HistoryEntry = { term: string; timestamp: number };
const STORAGE_KEY = "aniraku.search.recent";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const GENRE_DATA = [
  "Action",
  "Romance",
  "Comedy",
  "Fantasy",
  "Sci-Fi",
  "Horror",
  "Slice of Life",
  "Sports",
  "Mystery",
  "Adventure",
  "Supernatural",
  "Music",
] as const;

function relativeTime(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return "Baru saja";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m lalu`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}j lalu`;
  return `${Math.floor(diff / 86_400_000)}h lalu`;
}

function pruneOldEntries(entries: HistoryEntry[]): HistoryEntry[] {
  const cutoff = Date.now() - MAX_AGE_MS;
  return entries.filter((e) => e.timestamp > cutoff);
}

function upgradeLegacyEntries(raw: unknown): HistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (typeof item === "string") return { term: item, timestamp: Date.now() };
      if (item && typeof item === "object" && "term" in item && "timestamp" in item) {
        return item as HistoryEntry;
      }
      return null;
    })
    .filter((e): e is HistoryEntry => e !== null);
}

type UnifiedSearchItem =
  | { kind: "anime"; key: string; anime: Anime }
  | { kind: "film"; key: string; film: FilmPost };

type SearchTabKey = "all" | "anime" | "film" | "movie";

const SEARCH_TABS: Array<{ key: SearchTabKey; label: string }> = [
  { key: "all", label: "Semua" },
  { key: "anime", label: "Anime" },
  { key: "film", label: "Film/Series" },
  { key: "movie", label: "Movie" },
];

export default function SearchScreen() {
  const { width: windowWidth } = useWindowDimensions();
  const params = useLocalSearchParams<{
    q?: string;
    genre?: string;
    sort?: string | string[];
    status?: string;
    format?: string;
    title?: string;
  }>();
  const initialQueryParam = typeof params.q === "string" ? params.q.trim() : "";
  const genreFilter =
    typeof params.genre === "string" && params.genre.trim()
      ? params.genre.trim().slice(0, 40)
      : null;
  const sortFilter = sanitizeMediaSortList(params.sort ?? null);
  const statusFilter = sanitizeMediaStatus(params.status);
  const formatFilter = sanitizeMediaFormat(params.format);
  const categoryTitle = params.title || null;
  const nsfw = useNsfwPreference();
  const isAdultParam = nsfwFilterParam(nsfw.enabled);
  const [input, setInput] = useState(initialQueryParam);
  const normalizedInput = input.trim().replace(/\s+/g, " ");
  const [query, setQuery] = useState(initialQueryParam);
  const [activeTab, setActiveTab] = useState<SearchTabKey>(
    formatFilter === "MOVIE" ? "movie" : "all"
  );
  const [showAllFeatured, setShowAllFeatured] = useState(false);
  const [retryAt, setRetryAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [recent, setRecent] = useState<HistoryEntry[]>([]);
  const [filters, setFilters] = useState<SearchFilters>(() =>
    coerceFilters({
      sort: sortFilter?.[0],
      status: statusFilter,
      format: formatFilter,
    })
  );
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          const entries = upgradeLegacyEntries(parsed);
          const pruned = pruneOldEntries(entries);
          setRecent(pruned);
          if (pruned.length !== entries.length) {
            void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(pruned)).catch(() => {});
          }
        } catch {
          /* ignore malformed */
        }
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const delay = searchCommitDelayMs(normalizedInput);
    const timer = setTimeout(() => setQuery(normalizedInput), delay);
    return () => clearTimeout(timer);
  }, [normalizedInput]);

  const waitingForInput = normalizedInput.length > 1 && query !== normalizedInput;
  const hasCategory = Boolean(genreFilter || sortFilter || statusFilter || formatFilter);
  const isCategoryMode = hasCategory;
  const categoryLabel = categoryTitle || genreFilter || "JELAJAHI";
  const hasQuery = query.length > 1;
  const hasLocalFilters = hasActiveFilters(filters);
  const includeAnime = isCategoryMode || hasQuery || hasLocalFilters;
  const includeFilm = hasQuery || (isCategoryMode && Boolean(genreFilter));

  const results = useInfiniteQuery({
    queryKey: [
      "search",
      query,
      genreFilter,
      sortFilter?.join(","),
      statusFilter,
      formatFilter,
      isAdultParam,
      filterSignature(filters),
    ],
    queryFn: ({ pageParam }) =>
      getAnimePage({
        search: hasQuery ? query : undefined,
        page: pageParam,
        perPage: 20,
        genre: genreFilter || undefined,
        sort: [filters.sort ?? sortFilter?.[0] ?? (hasQuery ? "SEARCH_MATCH" : "POPULARITY_DESC")],
        status: filters.status ?? statusFilter ?? undefined,
        format: filters.format ?? formatFilter ?? undefined,
        season: filters.season ?? undefined,
        seasonYear: filters.year ? Number(filters.year) : undefined,
        isAdult: isAdultParam,
      }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) =>
      lastPage?.pageInfo?.hasNextPage ? (lastPage.pageInfo.currentPage ?? 1) + 1 : undefined,
    enabled: includeAnime,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnMount: false,
    retry: (failureCount, error) => !isAniListRateLimitError(error) && failureCount < 1,
    retryDelay: 1_200,
  });

  const filmQueryTerm = hasQuery ? query : genreFilter || "";
  const filmResults = useQuery({
    queryKey: ["search-unified-films", filmQueryTerm],
    queryFn: ({ signal }) => searchUnifiedFilms({ searchQuery: filmQueryTerm, page: 1, signal }),
    enabled: includeFilm && Boolean(filmQueryTerm),
    staleTime: 5 * 60_000,
    retry: 1,
  });

  const isIdle = !isCategoryMode && normalizedInput.length <= 1 && !hasLocalFilters;

  const trendingAnime = useQuery({
    queryKey: ["search-idle-trending", isAdultParam],
    queryFn: () =>
      getAnimePage({
        sort: ["TRENDING_DESC", "POPULARITY_DESC"],
        perPage: 10,
        isAdult: isAdultParam,
      }).then((res) => res.media),
    enabled: isIdle,
    staleTime: 10 * 60_000,
  });

  const trendingFilms = useQuery({
    queryKey: ["search-idle-films"],
    queryFn: ({ signal }) => fetchHomeFilmCatalog(signal),
    enabled: isIdle,
    staleTime: 10 * 60_000,
    retry: 1,
  });

  const canGoBack = router.canGoBack();

  const media = useMemo(() => {
    const seen = new Set<number>();
    const merged: Anime[] = [];
    for (const page of results.data?.pages ?? []) {
      for (const item of page?.media ?? []) {
        if (!item || seen.has(item.id)) continue;
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [results.data]);

  const films = useMemo(() => {
    if (!includeFilm) return [];
    return filmResults.data ?? [];
  }, [filmResults.data, includeFilm]);

  const unifiedItems = useMemo<UnifiedSearchItem[]>(() => {
    const out: UnifiedSearchItem[] = [];
    const maxLen = Math.max(media.length, films.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (i < media.length) {
        out.push({ kind: "anime", key: `anime:${media[i].id}`, anime: media[i] });
      }
      if (i < films.length) {
        out.push({ kind: "film", key: `film:${films[i].link}:${i}`, film: films[i] });
      }
    }
    return out;
  }, [films, media]);

  const filteredItems = useMemo<UnifiedSearchItem[]>(() => {
    if (activeTab === "all") return unifiedItems;
    if (activeTab === "anime") {
      return unifiedItems.filter((item) => item.kind === "anime");
    }
    if (activeTab === "film") {
      return unifiedItems.filter((item) => item.kind === "film");
    }
    // movie tab: anime MOVIE + standalone film/movie entries
    return unifiedItems.filter(
      (item) =>
        (item.kind === "anime" && item.anime.format === "MOVIE") ||
        (item.kind === "film" &&
          !/\b(season|musim|series|episode|ep\s*\d+)\b/i.test(item.film.title))
    );
  }, [activeTab, unifiedItems]);

  useEffect(() => {
    setShowAllFeatured(false);
  }, [query, activeTab, genreFilter, formatFilter]);

  const cardWidth = Math.floor((Math.min(windowWidth, 640) - 32 - 12) / 2);
  const featuredItems = useMemo(() => {
    if (showAllFeatured) return filteredItems;
    return filteredItems.slice(0, 2);
  }, [filteredItems, showAllFeatured]);
  const relatedItems = useMemo(() => {
    if (showAllFeatured) return [];
    return filteredItems.slice(2);
  }, [filteredItems, showAllFeatured]);

  const rateLimitError = isAniListRateLimitError(results.error) ? results.error : null;
  const retryAfterMs = rateLimitError?.retryAfterMs ?? null;

  useEffect(() => {
    if (retryAfterMs === null) {
      setRetryAt(null);
      return;
    }
    setRetryAt((current) =>
      current && current > Date.now() ? current : Date.now() + retryAfterMs
    );
  }, [retryAfterMs]);

  useEffect(() => {
    if (!retryAt || retryAt <= Date.now()) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= retryAt) clearInterval(timer);
    }, 500);
    return () => clearInterval(timer);
  }, [retryAt]);

  const retryIsBlocked = Boolean(retryAt && now < retryAt);
  const retrySeconds = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;
  const retrySearch = () => {
    if (retryIsBlocked) return;
    setRetryAt(null);
    if (includeAnime) void results.refetch();
    if (includeFilm) void filmResults.refetch();
  };

  useEffect(() => {
    if ((!results.isSuccess && !filmResults.isSuccess) || query.length < 2) return;
    setRecent((current) => {
      const nowTs = Date.now();
      const filtered = current.filter((item) => item.term.toLowerCase() !== query.toLowerCase());
      const next = [{ term: query, timestamp: nowTs }, ...filtered].slice(0, 8);
      const pruned = pruneOldEntries(next);
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(pruned)).catch(() => {});
      return pruned;
    });
  }, [query, results.isSuccess, filmResults.isSuccess]);

  const removeRecent = useCallback((term: string) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRecent((current) => {
      const next = current.filter((e) => e.term.toLowerCase() !== term.toLowerCase());
      void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const clearAllRecent = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setRecent([]);
    void AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  const activeFilterCount = countActiveFilters(filters);

  const openAnime = useCallback((id: number) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(`/anime/${id}` as never);
  }, []);

  const playAnime = useCallback((anime: Anime) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push({
      pathname: "/watch/[id]",
      params: {
        id: String(anime.id),
        episode: "1",
        title: animeTitle(anime),
        image: anime.coverImage?.extraLarge || anime.coverImage?.large || "",
      },
    } as never);
  }, []);

  const openFilm = useCallback((film: FilmPost) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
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

  const renderRelatedRow = useCallback(
    ({ item }: { item: UnifiedSearchItem }) => {
      if (item.kind === "anime") {
        const a = item.anime;
        const poster = a.coverImage?.extraLarge || a.coverImage?.large || "";
        const title = animeTitle(a);
        const genresText = a.genres?.slice(0, 2).join(" · ");
        const meta = [
          a.seasonYear ? String(a.seasonYear) : null,
          a.format || "Anime",
          genresText || (a.episodes ? `${a.episodes} Eps` : null),
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={title}
            onPress={() => openAnime(a.id)}
            style={({ pressed }) => [styles.relatedRow, pressed && styles.btnPressed]}
          >
            <View style={styles.relatedPosterWrap}>
              {poster ? (
                <Image
                  source={{ uri: getOptimizedImageUri(poster, POSTER_W) }}
                  style={StyleSheet.absoluteFillObject}
                  contentFit="cover"
                  transition={180}
                  cachePolicy="memory-disk"
                />
              ) : null}
            </View>
            <View style={styles.relatedBody}>
              <Text style={styles.relatedTitle} numberOfLines={2}>
                {title}
              </Text>
              <Text style={styles.relatedMeta} numberOfLines={1}>
                {meta || "Anime · Sub Indo"}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Putar ${title}`}
              onPress={(e) => {
                e.stopPropagation();
                playAnime(a);
              }}
              style={({ pressed }) => [styles.playPillBtn, pressed && styles.btnPressed]}
              hitSlop={6}
            >
              <Text style={styles.playPillText}>Putar</Text>
            </Pressable>
          </Pressable>
        );
      }

      const f = item.film;
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={f.title}
          onPress={() => openFilm(f)}
          style={({ pressed }) => [styles.relatedRow, pressed && styles.btnPressed]}
        >
          <View style={styles.relatedPosterWrap}>
            {f.image ? (
              <Image
                source={{ uri: f.image }}
                style={StyleSheet.absoluteFillObject}
                contentFit="cover"
                transition={180}
                cachePolicy="memory-disk"
              />
            ) : null}
          </View>
          <View style={styles.relatedBody}>
            <Text style={styles.relatedTitle} numberOfLines={2}>
              {f.title}
            </Text>
            <Text style={styles.relatedMeta} numberOfLines={1}>
              Film &amp; Series · Multi Server
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Putar ${f.title}`}
            onPress={(e) => {
              e.stopPropagation();
              openFilm(f);
            }}
            style={({ pressed }) => [styles.playPillBtn, pressed && styles.btnPressed]}
            hitSlop={6}
          >
            <Text style={styles.playPillText}>Putar</Text>
          </Pressable>
        </Pressable>
      );
    },
    [openAnime, openFilm, playAnime]
  );

  const refetchResults = results.refetch;
  const refetchFilms = filmResults.refetch;
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    const tasks: Promise<unknown>[] = [];
    if (includeAnime) tasks.push(refetchResults());
    if (includeFilm) tasks.push(refetchFilms());
    void Promise.all(tasks).finally(() => setRefreshing(false));
  }, [includeAnime, includeFilm, refetchFilms, refetchResults]);

  const loadMore = useCallback(() => {
    if (!results.hasNextPage || results.isFetchingNextPage || retryIsBlocked) return;
    void results.fetchNextPage().catch(() => {});
  }, [results.hasNextPage, results.isFetchingNextPage, results.fetchNextPage, retryIsBlocked]);

  return (
    <NativeScreen scroll={false} style={styles.fill}>
      {/* ── Top Header Bar ── */}
      <View style={styles.header}>
        {canGoBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Kembali"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backBtn, pressed && styles.btnPressed]}
          >
            <AppIcon name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
        ) : null}

        <View style={styles.searchInputWrap}>
          <AppIcon name="magnify" size={18} color="#F61E4D" />
          <TextInput
            accessibilityRole="search"
            accessibilityLabel="Cari anime atau film"
            autoFocus={canGoBack && !isCategoryMode}
            value={input}
            onChangeText={setInput}
            onSubmitEditing={() => setQuery(normalizedInput)}
            placeholder={
              hasCategory
                ? `Cari dalam ${categoryLabel}...`
                : "Cari anime, film, atau series..."
            }
            placeholderTextColor="#64748B"
            style={styles.input}
            returnKeyType="search"
          />
          {input.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Hapus ketikan"
              onPress={() => {
                setInput("");
                setQuery("");
              }}
              hitSlop={8}
              style={styles.clearInputIconBtn}
            >
              <AppIcon name="close-circle" size={16} color="#94A3B8" />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            activeFilterCount
              ? `Filter, ${activeFilterCount} aktif`
              : "Buka filter pencarian"
          }
          onPress={() => setFiltersVisible(true)}
          style={({ pressed }) => [
            styles.filterBtn,
            activeFilterCount > 0 && styles.filterBtnActive,
            pressed && styles.btnPressed,
          ]}
        >
          <AppIcon
            name="tune-variant"
            size={18}
            color={activeFilterCount ? "#F61E4D" : "#94A3B8"}
          />
          {activeFilterCount ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* ── Category Tabs Strip (Reference-inspired, NimeWave identity) ── */}
      {!isIdle ? (
        <View style={styles.tabsBar}>
          {SEARCH_TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`Tab ${tab.label}`}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setActiveTab(tab.key);
                }}
                style={styles.tabItem}
              >
                <Text style={[styles.tabText, isActive && styles.tabTextActive]}>
                  {tab.label}
                </Text>
                {isActive ? <View style={styles.tabUnderline} /> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* ── Content Body ── */}
      {isIdle ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.idleScrollContent}
        >
          {/* 1. Recent Searches Section */}
          {recent.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Pencarian Terakhir</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Hapus semua riwayat"
                  onPress={clearAllRecent}
                  style={styles.clearAllBtn}
                >
                  <AppIcon name="trash-can-outline" size={13} color="#F61E4D" />
                  <Text style={styles.clearAllText}>Hapus Semua</Text>
                </Pressable>
              </View>

              <View style={styles.recentGrid}>
                {recent.map((entry) => (
                  <View key={entry.term} style={styles.recentItemCard}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Cari ${entry.term}`}
                      onPress={() => {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setInput(entry.term);
                      }}
                      style={styles.recentItemClickable}
                    >
                      <AppIcon name="clock-outline" size={14} color="#64748B" />
                      <Text numberOfLines={1} style={styles.recentTermText}>
                        {entry.term}
                      </Text>
                      <Text style={styles.recentTimeText}>
                        {relativeTime(entry.timestamp)}
                      </Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Hapus ${entry.term}`}
                      onPress={() => removeRecent(entry.term)}
                      hitSlop={8}
                      style={styles.recentRemoveBtn}
                    >
                      <AppIcon name="close" size={13} color="#64748B" />
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* 2. Browse by Genre Section */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Jelajahi Genre Populer</Text>
            </View>

            <View style={styles.genrePillsWrap}>
              {GENRE_DATA.map((genre) => (
                <Pressable
                  key={genre}
                  accessibilityRole="button"
                  accessibilityLabel={`Genre ${genre}`}
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setInput(genre);
                  }}
                  style={({ pressed }) => [
                    styles.genrePill,
                    pressed && styles.genrePillPressed,
                  ]}
                >
                  <Text style={styles.genrePillText}>{genre}</Text>
                </Pressable>
              ))}
            </View>
          </View>

          {/* 3. Trending Anime Discovery Section */}
          {trendingAnime.data?.length ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Trending Sekarang</Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.trendingRailContent}
              >
                {trendingAnime.data.map((item) => {
                  const poster =
                    item.coverImage?.extraLarge || item.coverImage?.large || "";
                  const tStr = animeTitle(item);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={tStr}
                      onPress={() => openAnime(item.id)}
                      style={({ pressed }) => [
                        styles.trendingCard,
                        pressed && styles.btnPressed,
                      ]}
                    >
                      <View style={styles.trendingPoster}>
                        {poster ? (
                          <Image
                            source={{
                              uri: getOptimizedImageUri(poster, POSTER_W),
                            }}
                            style={StyleSheet.absoluteFillObject}
                            contentFit="cover"
                            transition={150}
                            cachePolicy="memory-disk"
                          />
                        ) : null}
                        {item.averageScore ? (
                          <View style={styles.trendingScoreBadge}>
                            <AppIcon name="star" size={9} color="#F5C518" />
                            <Text style={styles.trendingScoreText}>
                              {(item.averageScore / 10).toFixed(1)}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text numberOfLines={2} style={styles.trendingCardTitle}>
                        {tStr}
                      </Text>
                      <Text style={styles.trendingCardMeta}>
                        {[
                          item.format,
                          item.episodes ? `${item.episodes} Ep` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* 4. Film & Series Discovery Section */}
          {trendingFilms.data?.posts?.length ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>{"Film & Series Populer"}</Text>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.trendingRailContent}
              >
                {trendingFilms.data.posts.slice(0, 12).map((film, idx) => (
                  <Pressable
                    key={`${film.provider}-${film.link}-${idx}`}
                    accessibilityRole="button"
                    accessibilityLabel={film.title}
                    onPress={() => openFilm(film)}
                    style={({ pressed }) => [
                      styles.trendingCard,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <View style={styles.trendingPoster}>
                      {film.image ? (
                        <Image
                          source={{ uri: film.image }}
                          style={StyleSheet.absoluteFillObject}
                          contentFit="cover"
                          transition={150}
                          cachePolicy="memory-disk"
                        />
                      ) : null}
                      <View style={styles.trendingScoreBadge}>
                        <Text style={styles.trendingScoreText}>HD</Text>
                      </View>
                    </View>
                    <Text numberOfLines={2} style={styles.trendingCardTitle}>
                      {film.title}
                    </Text>
                    <Text style={styles.trendingCardMeta} numberOfLines={1}>
                      {"Film & Series"}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          <View style={{ height: 70 }} />
        </ScrollView>
      ) : waitingForInput ||
        (unifiedItems.length === 0 &&
          ((includeAnime && results.isPending) || (includeFilm && filmResults.isPending))) ? (
        <LoadingState
          label={
            isCategoryMode
              ? `Memuat ${categoryLabel}...`
              : hasQuery
              ? `Mencari "${normalizedInput}"...`
              : "Memuat hasil..."
          }
        />
      ) : (results.isError || filmResults.isError) && unifiedItems.length === 0 ? (
        <ErrorState
          message={
            results.error?.message ||
            (filmResults.error as Error | undefined)?.message ||
            "Pencarian tidak tersedia."
          }
          onRetry={retrySearch}
          retryDisabled={retryIsBlocked}
          retryLabel={
            retryIsBlocked ? `COBA LAGI DALAM ${retrySeconds}D` : "COBA LAGI"
          }
        />
      ) : filteredItems.length === 0 ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.emptyWrap}
        >
          <EmptyState
            label={
              activeTab !== "all" && unifiedItems.length > 0
                ? `Tidak ada hasil pada kategori ${SEARCH_TABS.find((t) => t.key === activeTab)?.label ?? "ini"}.`
                : isCategoryMode
                ? `Tidak ditemukan tayangan ${categoryLabel}.`
                : hasQuery
                ? `Tidak ada anime atau film untuk "${query}".`
                : "Tidak ada judul yang sesuai filter ini."
            }
            action={
              activeTab !== "all" && unifiedItems.length > 0
                ? {
                    label: "LIHAT SEMUA KATEGORI",
                    onPress: () => setActiveTab("all"),
                  }
                : activeFilterCount
                ? {
                    label: "RESET FILTER",
                    onPress: () => setFilters({ ...EMPTY_FILTERS }),
                  }
                : !retryIsBlocked
                ? { label: "Coba Lagi", onPress: retrySearch }
                : undefined
            }
          />
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Coba Genre Lain</Text>
            </View>
            <View style={styles.genrePillsWrap}>
              {GENRE_DATA.map((genre) => (
                <Pressable
                  key={genre}
                  accessibilityRole="button"
                  accessibilityLabel={`Genre ${genre}`}
                  onPress={() => setInput(genre)}
                  style={({ pressed }) => [
                    styles.genrePill,
                    pressed && styles.genrePillPressed,
                  ]}
                >
                  <Text style={styles.genrePillText}>{genre}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </ScrollView>
      ) : (
        <View style={styles.resultsWrap}>
          <FlatList
            data={relatedItems}
            keyExtractor={(item) => item.key}
            renderItem={renderRelatedRow}
            contentContainerStyle={styles.resultsList}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#F61E4D"
                colors={["#F61E4D"]}
              />
            }
            onEndReached={includeAnime ? loadMore : undefined}
            onEndReachedThreshold={0.6}
            ListHeaderComponent={
              <View style={styles.resultsHeaderBlock}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryText}>
                    Kami menemukan{" "}
                    <Text style={styles.summaryCount}>{filteredItems.length}</Text>{" "}
                    judul yang berkaitan dengan{" "}
                    {hasQuery
                      ? `"${query}"`
                      : isCategoryMode
                      ? categoryLabel
                      : "pilihan filter"}
                    .
                  </Text>
                  {isCategoryMode ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Bersihkan kategori ${categoryLabel}`}
                      onPress={() => router.replace("/search" as never)}
                      style={styles.activeCategoryPill}
                    >
                      <Text style={styles.activeCategoryText} numberOfLines={1}>
                        {categoryLabel.toUpperCase()}
                      </Text>
                      <AppIcon name="close" size={12} color="#F61E4D" />
                    </Pressable>
                  ) : null}
                </View>

                <View style={styles.featuredGrid}>
                  {featuredItems.map((item) => {
                    const isAnime = item.kind === "anime";
                    const title = isAnime ? animeTitle(item.anime) : item.film.title;
                    const posterUri = isAnime
                      ? getOptimizedImageUri(
                          item.anime.coverImage?.extraLarge || item.anime.coverImage?.large || "",
                          POSTER_W
                        )
                      : item.film.image;
                    const badgeLabel = isAnime
                      ? item.anime.format === "MOVIE"
                        ? "MOVIE"
                        : "ANIME"
                      : "FILM";
                    return (
                      <Pressable
                        key={item.key}
                        accessibilityRole="button"
                        accessibilityLabel={title}
                        onPress={() =>
                          isAnime ? openAnime(item.anime.id) : openFilm(item.film)
                        }
                        style={({ pressed }) => [
                          styles.featuredCard,
                          { width: cardWidth },
                          pressed && styles.btnPressed,
                        ]}
                      >
                        <View style={styles.featuredPoster}>
                          {posterUri ? (
                            <Image
                              source={{ uri: posterUri }}
                              style={StyleSheet.absoluteFillObject}
                              contentFit="cover"
                              transition={200}
                              cachePolicy="memory-disk"
                            />
                          ) : null}
                          <View
                            style={[
                              styles.featuredTypeBadge,
                              !isAnime && styles.featuredTypeBadgeFilm,
                            ]}
                          >
                            <Text style={styles.featuredTypeText}>{badgeLabel}</Text>
                          </View>
                        </View>
                        <Text style={styles.featuredTitle} numberOfLines={2}>
                          {title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {filteredItems.length > 2 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      showAllFeatured ? "Tampilkan ringkas" : "Lihat semua hasil"
                    }
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setShowAllFeatured((prev) => !prev);
                    }}
                    style={({ pressed }) => [
                      styles.seeAllBtn,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <Text style={styles.seeAllText}>
                      {showAllFeatured
                        ? "Tampilkan ringkas"
                        : `Lihat semua (${filteredItems.length})`}
                    </Text>
                  </Pressable>
                ) : null}

                {relatedItems.length > 0 ? (
                  <View style={styles.relatedSectionHeader}>
                    <Text style={styles.relatedSectionTitle}>
                      Anime &amp; Film Terkait
                    </Text>
                  </View>
                ) : null}
              </View>
            }
            ListFooterComponent={
              includeAnime && results.hasNextPage ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Muat lebih banyak hasil"
                  onPress={loadMore}
                  style={({ pressed }) => [
                    styles.loadMore,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Text style={styles.loadMoreText}>
                    {results.isFetchingNextPage
                      ? "MEMUAT LEBIH BANYAK…"
                      : "MUAT LEBIH BANYAK"}
                  </Text>
                </Pressable>
              ) : null
            }
          />
        </View>
      )}

      <SearchFilterSheet
        visible={filtersVisible}
        filters={filters}
        onClose={() => setFiltersVisible(false)}
        onApply={setFilters}
      />
    </NativeScreen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: "#0A0B0F",
  },
  header: {
    minHeight: 64,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === "android" ? 12 : 8,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#0A0B0F",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
  },
  backBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  searchInputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: "rgba(255, 255, 255, 0.055)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    overflow: "hidden",
  },
  input: {
    flex: 1,
    minHeight: 44,
    color: "#FFFFFF",
    fontSize: 14,
    fontFamily: "Nunito-SemiBold",
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : {}),
  },
  clearInputIconBtn: {
    padding: 3,
  },
  activeCategoryPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(246, 30, 77, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(246, 30, 77, 0.38)",
  },
  activeCategoryText: {
    color: "#FF4D73",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  filterBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  filterBtnActive: {
    backgroundColor: "rgba(246, 30, 77, 0.16)",
    borderColor: "rgba(246, 30, 77, 0.42)",
  },
  filterBadge: {
    position: "absolute",
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: "#F61E4D",
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadgeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "900",
  },

  // ─── IDLE VIEW ───
  idleScrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 24,
    paddingBottom: 48,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sectionTitleGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontFamily: "Nunito-Bold",
    letterSpacing: -0.2,
  },
  clearAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 4,
  },
  clearAllText: {
    color: "#FF4D73",
    fontSize: 12,
    fontFamily: "Nunito-Bold",
  },

  // Recent searches list (clean, no heavy card background)
  recentGrid: {
    gap: 0,
  },
  recentItemCard: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    gap: 10,
  },
  recentItemClickable: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  recentTermText: {
    flex: 1,
    color: "#F1F5F9",
    fontSize: 13.5,
    fontFamily: "Nunito-Bold",
  },
  recentTimeText: {
    color: "#64748B",
    fontSize: 11,
    fontFamily: "Nunito-SemiBold",
  },
  recentRemoveBtn: {
    padding: 4,
    borderRadius: 6,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
  },

  // Genre pills
  genrePillsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  genrePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.045)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  genrePillPressed: {
    backgroundColor: "rgba(246, 30, 77, 0.16)",
    borderColor: "rgba(246, 30, 77, 0.42)",
    transform: [{ scale: 0.98 }],
  },
  genrePillText: {
    color: "#E2E8F0",
    fontSize: 12.5,
    fontFamily: "Nunito-Bold",
  },

  // Trending rail
  trendingRailContent: {
    gap: 12,
    paddingVertical: 2,
  },
  trendingCard: {
    width: 112,
    gap: 6,
  },
  trendingPoster: {
    width: 112,
    height: 156,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#131620",
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  trendingScoreBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(9, 9, 11, 0.85)",
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  trendingScoreText: {
    color: "#F5C518",
    fontSize: 10,
    fontFamily: "Nunito-Bold",
  },
  trendingCardTitle: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: "Nunito-Bold",
    lineHeight: 16,
  },
  trendingCardMeta: {
    color: "#64748B",
    fontSize: 11,
    fontFamily: "Nunito-SemiBold",
  },

  // ─── RESULTS VIEW ───
  tabsBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    gap: 20,
    backgroundColor: "#0A0B0F",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.06)",
  },
  tabItem: {
    paddingTop: 12,
    paddingBottom: 10,
    position: "relative",
    alignItems: "center",
  },
  tabText: {
    color: "#94A3B8",
    fontSize: 13,
    fontFamily: "Nunito-Bold",
  },
  tabTextActive: {
    color: "#FFFFFF",
    fontFamily: "Nunito-ExtraBold",
  },
  tabUnderline: {
    position: "absolute",
    bottom: 0,
    left: 2,
    right: 2,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#F61E4D",
  },
  resultsWrap: {
    flex: 1,
    backgroundColor: "#0A0B0F",
  },
  resultsList: {
    paddingHorizontal: 16,
    paddingBottom: 112,
  },
  resultsHeaderBlock: {
    paddingTop: 14,
    paddingBottom: 4,
    gap: 14,
  },
  summaryRow: {
    gap: 8,
  },
  summaryText: {
    color: "#A1A1AA",
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Nunito-SemiBold",
  },
  summaryCount: {
    color: "#FF4D73",
    fontFamily: "Nunito-ExtraBold",
  },
  featuredGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  featuredCard: {
    gap: 8,
  },
  featuredPoster: {
    width: "100%",
    aspectRatio: 0.72,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#131620",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  featuredTypeBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "rgba(246, 30, 77, 0.92)",
  },
  featuredTypeBadgeFilm: {
    backgroundColor: "rgba(21, 24, 34, 0.90)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
  },
  featuredTypeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontFamily: "Nunito-ExtraBold",
    letterSpacing: 0.5,
  },
  featuredTitle: {
    color: "#F5F7FA",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Nunito-Bold",
  },
  seeAllBtn: {
    minHeight: 42,
    borderRadius: 21,
    backgroundColor: "#1B1F2D",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  seeAllText: {
    color: "#F5F7FA",
    fontSize: 13,
    fontFamily: "Nunito-ExtraBold",
  },
  relatedSectionHeader: {
    paddingTop: 6,
    paddingBottom: 2,
  },
  relatedSectionTitle: {
    color: "#A3AAB8",
    fontSize: 14,
    fontFamily: "Nunito-Bold",
  },
  relatedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
  },
  relatedPosterWrap: {
    width: 78,
    height: 108,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#131620",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  relatedBody: {
    flex: 1,
    gap: 6,
    justifyContent: "center",
  },
  relatedTitle: {
    color: "#F5F7FA",
    fontSize: 14,
    lineHeight: 19,
    fontFamily: "Nunito-ExtraBold",
  },
  relatedMeta: {
    color: "#94A3B8",
    fontSize: 12,
    fontFamily: "Nunito-SemiBold",
  },
  playPillBtn: {
    paddingHorizontal: 18,
    minHeight: 34,
    borderRadius: 17,
    backgroundColor: "#1B1F2D",
    borderWidth: 1,
    borderColor: "rgba(246, 30, 77, 0.50)",
    alignItems: "center",
    justifyContent: "center",
  },
  playPillText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontFamily: "Nunito-ExtraBold",
  },

  emptyWrap: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 96,
    gap: 24,
  },
  loadMore: {
    minHeight: 46,
    marginTop: 12,
    marginBottom: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    alignItems: "center",
    justifyContent: "center",
  },
  loadMoreText: {
    color: "#94A3B8",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.6,
  },

  btnPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
});
