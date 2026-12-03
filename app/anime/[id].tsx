import { useEffect, useMemo, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useLocalSearchParams, router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getAnimeById, getRecommendations } from "@/lib/anilist";
import { BANNER_W, POSTER_W, getOptimizedImageUri } from "@/lib/image-optimization";
import { parseRouteId } from "@/lib/route-params";
import { getEpisodes } from "@/lib/aniraku-api";
import { enrichEpisodesWithTmdb } from "@/lib/tmdb-episodes";
import { groupAnimeRelations } from "@/lib/anime-relations";
import { animeTitle, type Anime, type Episode } from "@/lib/types";
import {
  DEFAULT_FILM_PROVIDER,
  fetchFilmEpisodes,
  fetchFilmMetaWithFallback,
} from "@/lib/nimewave-providers";
import { chooseResumeEpisode } from "@/lib/watch-progress";
import { episodePageCount, episodePageSlice, isConfirmedFutureRelease } from "@/lib/watch-engine";
import { isWideLayout } from "@/lib/up-next";
import { useAnirakuAuth } from "@/providers/auth-provider";
import { useBookmarks } from "@/hooks/use-bookmarks";
import { useEpisodeRatings } from "@/hooks/use-episode-ratings";
import { useNotifyMe } from "@/hooks/use-notify-me";
import { useWatchHistory } from "@/hooks/use-watch-history";
import { AnimeComments } from "@/components/anime-comments";
import { ErrorState, LoadingState } from "@/components/async-state";
import { AppIcon } from "@/components/app-icon";
import { AiringSchedule } from "@/components/airing-schedule";
import { hapticLight, hapticSuccess } from "@/lib/haptics";

function cleanSynopsisText(raw?: string | null): string {
  if (!raw) return "Tidak ada sinopsis tersedia.";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function formatAiringDate(airingAt?: number | null): string {
  if (!airingAt) return "Segera Tayang";
  const date = new Date(airingAt * 1000);
  const now = new Date();
  const diffHours = (date.getTime() - now.getTime()) / (1000 * 60 * 60);

  if (diffHours > 0 && diffHours < 24) {
    return "Tayang Hari Ini";
  } else if (diffHours >= 24 && diffHours < 48) {
    return "Tayang Besok";
  }
  return `Tayang ${date.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}`;
}

type FilmPlayableItem = {
  number: number;
  title: string;
  link: string;
  type: string;
  thumbnail?: string;
};

export default function AnimeDetailScreen() {
  const params = useLocalSearchParams<{
    id?: string | string[];
    provider?: string;
    link?: string;
    title?: string;
    image?: string;
  }>();
  const rawRouteId = Array.isArray(params.id) ? params.id[0] : params.id;
  const mediaProvider =
    typeof params.provider === "string" && params.provider.trim()
      ? params.provider.trim()
      : DEFAULT_FILM_PROVIDER;
  const mediaLink = typeof params.link === "string" ? params.link : "";
  const mediaTitle = typeof params.title === "string" ? params.title : "";
  const mediaImage = typeof params.image === "string" ? params.image : "";
  const isFilmMode = rawRouteId === "film" || Boolean(mediaLink.trim());
  const id = isFilmMode ? -1 : (parseRouteId(params.id) ?? -1);
  const invalidId = !isFilmMode && id <= 0;
  const auth = useAnirakuAuth();

  const anime = useQuery({
    queryKey: ["anime", id],
    queryFn: () => getAnimeById(id),
    enabled: !isFilmMode && !invalidId,
    staleTime: 15 * 60_000,
  });
  const episodes = useQuery({
    queryKey: ["episodes", id],
    queryFn: () => getEpisodes(id),
    enabled: !isFilmMode && !invalidId,
    staleTime: 10 * 60_000,
  });
  const filmDetail = useQuery({
    queryKey: ["film-detail", mediaProvider, mediaLink, mediaTitle],
    queryFn: async () => {
      const resolved = await fetchFilmMetaWithFallback({
        providerValue: mediaProvider,
        link: mediaLink,
        title: mediaTitle,
      });
      const list: FilmPlayableItem[] = [];
      const fallbackPoster =
        resolved.meta.poster || resolved.meta.image || mediaImage || undefined;
      const primaryGroup = resolved.meta.linkList[0];
      if (primaryGroup?.episodesLink) {
        try {
          const eps = await fetchFilmEpisodes({
            providerValue: resolved.providerUsed,
            url: primaryGroup.episodesLink,
          });
          eps.forEach((ep, i) => {
            list.push({
              number: i + 1,
              title: ep.title || `Episode ${i + 1}`,
              link: ep.link,
              type: resolved.meta.type || "series",
              thumbnail: ep.image || fallbackPoster,
            });
          });
        } catch {}
      }
      if (list.length === 0) {
        resolved.meta.linkList.forEach((group) => {
          (group.directLinks ?? []).forEach((dl) => {
            list.push({
              number: list.length + 1,
              title: dl.title || group.title || resolved.meta.title,
              link: dl.link,
              type: dl.type || resolved.meta.type || "movie",
              thumbnail: dl.image || fallbackPoster,
            });
          });
        });
      }
      return {
        meta: resolved.meta,
        providerUsed: resolved.providerUsed,
        playableEpisodes: list,
      };
    },
    enabled: isFilmMode,
    staleTime: 10 * 60_000,
  });
  const canonicalEpisodeRows = useMemo(() => episodes.data ?? [], [episodes.data]);
  const episodeSignature = useMemo(
    () =>
      canonicalEpisodeRows
        .map((item) => `${item.number}:${item.title ?? ""}:${item.thumbnail ?? ""}`)
        .join("|"),
    [canonicalEpisodeRows]
  );
  const fallbackThumbnail =
    anime.data?.bannerImage ||
    anime.data?.coverImage?.extraLarge ||
    anime.data?.coverImage?.large ||
    "";
  const fallbackTitle = anime.data ? animeTitle(anime.data) : "";
  const tmdbEpisodes = useQuery({
    queryKey: [
      "tmdb-episode-display",
      id,
      episodeSignature,
      fallbackThumbnail,
      fallbackTitle,
      anime.data?.format,
    ],
    queryFn: () =>
      enrichEpisodesWithTmdb(id, canonicalEpisodeRows, {
        fallbackThumbnail,
        fallbackTitle,
        isMovie: anime.data?.format === "MOVIE",
      }),
    enabled:
      !isFilmMode &&
      Number.isFinite(id) &&
      id > 0 &&
      episodes.isSuccess &&
      canonicalEpisodeRows.length > 0,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const history = useWatchHistory();
  const bookmarks = useBookmarks();
  const ratings = useEpisodeRatings(id);
  const notifyMe = useNotifyMe(id);
  const [episodePage, setEpisodePage] = useState(0);
  const [episodeSearch, setEpisodeSearch] = useState("");
  const [isSynopsisExpanded, setIsSynopsisExpanded] = useState(false);
  const [detailTab, setDetailTab] = useState<"episodes" | "related" | "comments">("episodes");
  const [episodeViewMode, setEpisodeViewMode] = useState<"grid" | "list">("grid");
  const { width } = useWindowDimensions();
  const recommendations = useQuery({
    queryKey: ["recommendations", id],
    queryFn: () => getRecommendations(id),
    enabled: !isFilmMode && Number.isFinite(id) && id > 0,
    staleTime: 10 * 60_000,
  });

  const twoPane = isWideLayout(width);

  const filmEpisodeRows = useMemo<Episode[]>(() => {
    if (!isFilmMode) return [];
    return (filmDetail.data?.playableEpisodes ?? []).map((item) => ({
      number: item.number,
      title: item.title,
      thumbnail: item.thumbnail,
      isFiller: false,
    }));
  }, [filmDetail.data?.playableEpisodes, isFilmMode]);

  const episodeRows = useMemo(() => {
    const base = isFilmMode
      ? filmEpisodeRows
      : (tmdbEpisodes.data ?? canonicalEpisodeRows);
    const term = episodeSearch.trim().toLowerCase();
    if (!term) return base;
    return base.filter(
      (ep) =>
        String(ep.number).includes(term) ||
        (ep.title || "").toLowerCase().includes(term)
    );
  }, [canonicalEpisodeRows, episodeSearch, filmEpisodeRows, isFilmMode, tmdbEpisodes.data]);

  const totalEpisodePages = episodePageCount(episodeRows.length);
  const safeEpisodePage = Math.min(episodePage, totalEpisodePages - 1);
  const pagedEpisodeRows = useMemo(
    () => episodePageSlice(episodeRows, safeEpisodePage),
    [episodeRows, safeEpisodePage]
  );
  const episodePageStart = episodeRows.length ? safeEpisodePage * 50 + 1 : 0;
  const episodePageEnd = Math.min(episodeRows.length, (safeEpisodePage + 1) * 50);
  const animeHistory = useMemo(
    () => history.history.data?.filter((entry) => entry.anime_id === id) ?? [],
    [history.history.data, id]
  );
  const resumeEpisode = useMemo(
    () => chooseResumeEpisode(animeHistory),
    [animeHistory]
  );
  const relationGroups = useMemo(
    () => groupAnimeRelations(anime.data?.relations?.edges),
    [anime.data?.relations?.edges]
  );

  // MUST be before early returns to avoid Rules of Hooks violation
  const cleanedSynopsis = useMemo(
    () =>
      cleanSynopsisText(
        isFilmMode ? filmDetail.data?.meta.synopsis : anime.data?.description,
      ),
    [anime.data?.description, filmDetail.data?.meta.synopsis, isFilmMode]
  );

  useEffect(() => {
    setEpisodePage((current) => Math.min(current, totalEpisodePages - 1));
  }, [totalEpisodePages]);

  useEffect(() => {
    setIsSynopsisExpanded(false);
  }, [id, mediaLink]);

  if (invalidId) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topNav}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
          >
            <AppIcon name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.navTitle}>Detail</Text>
          <View style={{ width: 40 }} />
        </View>
        <ErrorState
          message="Tautan tayangan ini tidak valid."
          onRetry={() => router.back()}
          retryLabel="KEMBALI"
        />
      </SafeAreaView>
    );
  }

  const isLoading = isFilmMode ? filmDetail.isPending : anime.isPending;
  const isErrored = isFilmMode
    ? filmDetail.isError || !filmDetail.data
    : anime.isError || !anime.data;

  if (isLoading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topNav}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
          >
            <AppIcon name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.navTitle}>{mediaTitle || "Memuat..."}</Text>
          <View style={{ width: 40 }} />
        </View>
        <LoadingState label="Memuat informasi tayangan..." />
      </SafeAreaView>
    );
  }

  if (isErrored) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topNav}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
          >
            <AppIcon name="arrow-left" size={20} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.navTitle}>{mediaTitle || "Detail"}</Text>
          <View style={{ width: 40 }} />
        </View>
        <ErrorState
          message={
            (isFilmMode
              ? (filmDetail.error as Error | undefined)?.message
              : anime.error?.message) ?? "Gagal memuat informasi tayangan ini."
          }
          onRetry={() => void (isFilmMode ? filmDetail.refetch() : anime.refetch())}
        />
      </SafeAreaView>
    );
  }

  const filmMeta = isFilmMode ? filmDetail.data!.meta : null;
  const parsedFilmScore = filmMeta?.rating ? parseFloat(filmMeta.rating) : NaN;
  const data: Anime = isFilmMode && filmMeta
    ? {
        id: -1,
        title: {
          romaji: filmMeta.title || mediaTitle || "Film",
          english: filmMeta.title || mediaTitle || "Film",
        },
        bannerImage: filmMeta.image || filmMeta.poster || mediaImage || undefined,
        coverImage: {
          extraLarge: filmMeta.poster || filmMeta.image || mediaImage || undefined,
          large: filmMeta.poster || filmMeta.image || mediaImage || undefined,
        },
        description: filmMeta.synopsis,
        format: filmMeta.type === "series" ? "SERIES" : "MOVIE",
        status: filmMeta.type === "series" ? "SERIES" : "FILM",
        averageScore: Number.isFinite(parsedFilmScore)
          ? Math.round(parsedFilmScore > 10 ? parsedFilmScore : parsedFilmScore * 10)
          : undefined,
        genres: filmMeta.tags ?? [],
        episodes: filmEpisodeRows.length || 1,
      }
    : anime.data!;

  const title = animeTitle(data);
  const isSynopsisLong = cleanedSynopsis.length > 200 || cleanedSynopsis.includes("\n\n");
  const openEpisode = (episodeNumber: number) => {
    if (isFilmMode) {
      const filmPlayable = filmDetail.data?.playableEpisodes ?? [];
      const picked =
        filmPlayable.find((item) => item.number === episodeNumber) ??
        filmPlayable[0];
      if (!picked?.link && !title) {
        Alert.alert("Sumber Belum Siap", "Tautan pemutaran belum tersedia saat ini.");
        return;
      }
      hapticLight();
      router.push({
        pathname: "/providers/watch",
        params: {
          provider: filmDetail.data?.providerUsed || mediaProvider,
          link: picked?.link || mediaLink,
          type: picked?.type || filmMeta?.type || "movie",
          title,
          episodeTitle: picked?.title || "",
          poster: data.coverImage?.extraLarge || data.coverImage?.large || "",
        },
      } as never);
      return;
    }

    const isFuture = isConfirmedFutureRelease({
      episodeNumber,
      episodes: canonicalEpisodeRows,
      status: data.status,
      nextAiringEpisode: data.nextAiringEpisode,
      hasConfirmedEpisodeList: episodes.isSuccess && canonicalEpisodeRows.length > 0,
    });

    if (isFuture) {
      hapticLight();
      let msg = `Episode ${episodeNumber} belum resmi ditayangkan.`;
      if (data.nextAiringEpisode?.episode === episodeNumber && data.nextAiringEpisode?.airingAt) {
        const dateStr = new Date(data.nextAiringEpisode.airingAt * 1000).toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
        msg = `Episode ${episodeNumber} dijadwalkan tayang pada ${dateStr} WIB. Silakan nantikan penayangannya ya!`;
      } else {
        msg = `Episode ${episodeNumber} belum resmi ditayangkan. Nantikan tanggal rilis resminya ya!`;
      }
      Alert.alert("Episode Belum Tayang", msg, [{ text: "Mengerti" }]);
      return;
    }

    hapticLight();
    router.push({
      pathname: "/watch/[id]",
      params: {
        id: String(id),
        episode: String(episodeNumber),
        title,
        image: data.coverImage?.extraLarge || data.coverImage?.large || "",
      },
    } as never);
  };
  const lastAvailableEpisode =
    episodeRows.at(-1)?.number ?? Math.max(data.episodes ?? 1, 1);
  const displayedResume = Math.min(resumeEpisode, lastAvailableEpisode);

  const isSaved = bookmarks.isBookmarked(id);
  const bannerUri = data.bannerImage
    ? getOptimizedImageUri(data.bannerImage, BANNER_W)
    : data.coverImage?.extraLarge
    ? getOptimizedImageUri(data.coverImage.extraLarge, BANNER_W)
    : data.coverImage?.large || "";
  const posterUri = data.coverImage?.extraLarge
    ? getOptimizedImageUri(data.coverImage.extraLarge, POSTER_W)
    : data.coverImage?.large || "";

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Full-bleed Top Backdrop + Floating Actions */}
        <View style={styles.backdropWrap}>
          {bannerUri ? (
            <Image
              source={{ uri: bannerUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              transition={200}
              cachePolicy="memory-disk"
            />
          ) : null}
          <LinearGradient
            colors={[
              "rgba(10,11,15,0.55)",
              "rgba(10,11,15,0.08)",
              "rgba(10,11,15,0.85)",
              "#0A0B0F",
            ]}
            locations={[0, 0.32, 0.74, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.floatingTopBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Kembali"
              onPress={() => {
                hapticLight();
                router.back();
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
            >
              <AppIcon name="arrow-left" size={20} color="#FFFFFF" />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bagikan"
              onPress={() => {
                hapticLight();
                const deepLink = `nimewave://anime/${id}`;
                Share.share({
                  title,
                  message: `Tonton ${title} di NimeWave\n${deepLink}`,
                  url: deepLink,
                }).catch(() => {});
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.btnPressed]}
            >
              <AppIcon name="share-variant" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>

        {/* Hero Section (Poster + Anime Metadata) */}
        <View style={styles.heroSection}>
          <View style={styles.posterContainer}>
            {posterUri ? (
              <Image
                source={{ uri: posterUri }}
                style={styles.posterImage}
                contentFit="cover"
                transition={200}
                cachePolicy="memory-disk"
              />
            ) : (
              <View style={[styles.posterImage, styles.posterFallback]}>
                <AppIcon name="image-outline" size={32} color="#64748B" />
              </View>
            )}
            {data.format ? (
              <View style={styles.posterFormatBadge}>
                <Text style={styles.posterFormatText}>{data.format}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.heroDetails}>
            {/* Status Pill */}
            <View style={styles.heroBadgeRow}>
              <View style={styles.statusPill}>
                <View
                  style={[
                    styles.statusDot,
                    data.status === "RELEASING"
                      ? styles.statusDotLive
                      : styles.statusDotDone,
                  ]}
                />
                <Text style={styles.statusText}>
                  {data.status === "RELEASING"
                    ? "TAYANG"
                    : data.status === "FINISHED"
                    ? "SELESAI"
                    : data.status || "ANIME"}
                </Text>
              </View>

              {data.averageScore ? (
                <View style={styles.scorePill}>
                  <AppIcon name="star" size={11} color="#F5C518" />
                  <Text style={styles.scoreText}>
                    {(data.averageScore / 10).toFixed(1)}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Anime Title */}
            <Text style={styles.animeTitle}>
              {title}
            </Text>

            {/* Badges Row Matching Image 2: [ 170 Eps ]  Sub Indo  [ HD ] */}
            <View style={styles.image2BadgeRow}>
              {data.episodes ? (
                <View style={styles.capsuleBadge}>
                  <Text style={styles.capsuleBadgeText}>{data.episodes} Eps</Text>
                </View>
              ) : null}
              <Text style={styles.subIndoText}>Sub Indo</Text>
              <View style={styles.hdBadge}>
                <Text style={styles.hdBadgeText}>HD</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Primary Play CTA + Compact Icon-Action Strip */}
        <View style={styles.detailActionBlock}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tonton Sekarang"
            onPress={() => openEpisode(displayedResume)}
            style={({ pressed }) => [
              styles.capsuleBtnPrimary,
              pressed && styles.btnPressed,
            ]}
          >
            <AppIcon name="play" size={17} color="#FFFFFF" />
            <Text style={styles.capsuleBtnPrimaryText} numberOfLines={1}>
              {animeHistory.length
                ? `Lanjut Ep ${displayedResume}`
                : "Putar Sekarang"}
            </Text>
          </Pressable>

          <View style={styles.quickActionGridRow}>
            {!isFilmMode ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isSaved ? "Tersimpan" : "Simpan"}
                onPress={() => {
                  if (!auth.user) {
                    router.push("/auth" as never);
                    return;
                  }
                  hapticSuccess();
                  bookmarks.toggle.mutate(data);
                }}
                style={({ pressed }) => [styles.quickActionColBtn, pressed && styles.btnPressed]}
              >
                <AppIcon
                  name={isSaved ? "bookmark" : "bookmark-outline"}
                  size={20}
                  color={isSaved ? "#F5C518" : "#F5F7FA"}
                />
                <Text style={[styles.quickActionLabel, isSaved && { color: "#F5C518" }]}>
                  {isSaved ? "Tersimpan" : "Daftar"}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Unduhan"
              onPress={() => {
                hapticLight();
                router.push("/downloads" as never);
              }}
              style={({ pressed }) => [styles.quickActionColBtn, pressed && styles.btnPressed]}
            >
              <AppIcon name="download-outline" size={20} color="#F5F7FA" />
              <Text style={styles.quickActionLabel}>Unduh</Text>
            </Pressable>

            {!isFilmMode ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Notifikasi"
                onPress={() => {
                  if (!auth.user) {
                    router.push("/auth" as never);
                    return;
                  }
                  hapticLight();
                  notifyMe.toggle();
                }}
                style={({ pressed }) => [styles.quickActionColBtn, pressed && styles.btnPressed]}
              >
                <AppIcon
                  name={notifyMe.enabled ? "bell" : "bell-outline"}
                  size={20}
                  color={notifyMe.enabled ? "#F61E4D" : "#F5F7FA"}
                />
                <Text style={[styles.quickActionLabel, notifyMe.enabled && { color: "#F61E4D" }]}>
                  {notifyMe.enabled ? "Aktif" : "Ingatkan"}
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Bagikan"
              onPress={() => {
                hapticLight();
                Share.share({
                  title,
                  message: `Tonton ${title} di NimeWave\nnimewave://anime/${id}`,
                }).catch(() => {});
              }}
              style={({ pressed }) => [styles.quickActionColBtn, pressed && styles.btnPressed]}
            >
              <AppIcon name="share-variant-outline" size={20} color="#F5F7FA" />
              <Text style={styles.quickActionLabel}>Bagikan</Text>
            </Pressable>
          </View>
        </View>

        {/* Airing Schedule countdown if ongoing */}
        <AiringSchedule
          nextAiringEpisode={data.nextAiringEpisode}
          totalEpisodes={data.episodes}
        />

        {/* Watch Progress Alert banner */}
        {animeHistory.length ? (
          <View style={styles.historyAlertCard}>
            <AppIcon name="history" size={16} color="#F61E4D" />
            <Text style={styles.historyAlertText}>
              Kamu terakhir menonton hingga Episode {displayedResume}.
            </Text>
          </View>
        ) : null}

        {/* Synopsis & Genres Card */}
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderIndicator} />
            <Text style={styles.cardSectionTitle}>Sinopsis</Text>
          </View>
          <Text
            style={styles.synopsisText}
            numberOfLines={isSynopsisExpanded || !isSynopsisLong ? undefined : 4}
            selectable
          >
            {cleanedSynopsis}
          </Text>

          {isSynopsisLong ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isSynopsisExpanded ? "Sembunyikan sinopsis" : "Lihat sinopsis selengkapnya"}
              onPress={() => {
                hapticLight();
                setIsSynopsisExpanded((prev) => !prev);
              }}
              style={({ pressed }) => [
                styles.synopsisToggleBtn,
                pressed && styles.btnPressed,
              ]}
            >
              <Text style={styles.synopsisToggleText}>
                {isSynopsisExpanded ? "Sembunyikan" : "Lihat selengkapnya"}
              </Text>
              <AppIcon
                name={isSynopsisExpanded ? "chevron-up" : "chevron-down"}
                size={16}
                color="#F61E4D"
              />
            </Pressable>
          ) : null}

          {data.genres?.length ? (
            <View style={styles.genreList}>
              {data.genres.map((genre) => (
                <Pressable
                  key={genre}
                  accessibilityRole="button"
                  accessibilityLabel={`Filter genre ${genre}`}
                  onPress={() => {
                    hapticLight();
                    router.push({
                      pathname: "/search",
                      params: { genre },
                    } as never);
                  }}
                  style={({ pressed }) => [
                    styles.genreChip,
                    pressed && styles.btnPressed,
                  ]}
                >
                  <Text style={styles.genreChipText}>{genre}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Detail Segmented Tabs (Episode | Terkait | Komentar) */}
        <View style={styles.detailTabsBar}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: detailTab === "episodes" }}
            onPress={() => {
              hapticLight();
              setDetailTab("episodes");
            }}
            style={styles.detailTabItem}
          >
            <Text style={[styles.detailTabText, detailTab === "episodes" && styles.detailTabTextActive]}>
              {`Episode (${episodeRows.length || 0})`}
            </Text>
            {detailTab === "episodes" ? <View style={styles.detailTabLine} /> : null}
          </Pressable>

          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: detailTab === "related" }}
            onPress={() => {
              hapticLight();
              setDetailTab("related");
            }}
            style={styles.detailTabItem}
          >
            <Text style={[styles.detailTabText, detailTab === "related" && styles.detailTabTextActive]}>
              {"Semesta & Terkait"}
            </Text>
            {detailTab === "related" ? <View style={styles.detailTabLine} /> : null}
          </Pressable>

          {!isFilmMode ? (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: detailTab === "comments" }}
              onPress={() => {
                hapticLight();
                setDetailTab("comments");
              }}
              style={styles.detailTabItem}
            >
              <Text style={[styles.detailTabText, detailTab === "comments" && styles.detailTabTextActive]}>
                Komentar
              </Text>
              {detailTab === "comments" ? <View style={styles.detailTabLine} /> : null}
            </Pressable>
          ) : null}
        </View>

        {/* Relationships / Semesta Terkait */}
        {detailTab === "related" && relationGroups.length ? (
          <View style={styles.sectionCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderIndicator} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardSectionTitle}>Hubungan Semesta</Text>
                <Text style={styles.cardSectionSubtitle}>
                  Jelajahi alur cerita & judul terkait
                </Text>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>
                  {String(
                    relationGroups.reduce(
                      (count, group) => count + group.relations.length,
                      0
                    )
                  ).padStart(2, "0")}
                </Text>
              </View>
            </View>

            {relationGroups.map((group) => (
              <View key={group.key} style={styles.relationGroupBlock}>
                <View style={styles.relationGroupHeader}>
                  <Text style={styles.relationGroupTitle}>{group.title}</Text>
                  <Text style={styles.relationGroupSubtitle}>{group.subtitle}</Text>
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.relationRailContent}
                >
                  {group.relations.map((relation) => {
                    const relationTitle = animeTitle(relation.anime);
                    const rawCover =
                      relation.anime.coverImage?.large ||
                      relation.anime.coverImage?.extraLarge ||
                      "";
                    const cover = rawCover
                      ? getOptimizedImageUri(rawCover, POSTER_W)
                      : "";
                    return (
                      <Pressable
                        key={relation.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Buka ${relation.label}: ${relationTitle}`}
                        onPress={() => {
                          hapticLight();
                          router.push({
                            pathname: "/anime/[id]",
                            params: { id: String(relation.id) },
                          } as never);
                        }}
                        style={({ pressed }) => [
                          styles.relationCard,
                          pressed && styles.btnPressed,
                        ]}
                      >
                        <View style={styles.relationPosterWrap}>
                          {cover ? (
                            <Image
                              source={{ uri: cover }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              transition={150}
                              cachePolicy="memory-disk"
                            />
                          ) : (
                            <Text style={styles.fallbackPosterLabel}>ANIME</Text>
                          )}
                          <View style={styles.relationBadgePill}>
                            <Text style={styles.relationBadgeText}>
                              {relation.label}
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.relationAnimeTitle} numberOfLines={2}>
                          {relationTitle}
                        </Text>
                        <Text style={styles.relationMetaText} numberOfLines={1}>
                          {[
                            relation.anime.format,
                            relation.anime.episodes
                              ? `${relation.anime.episodes} EP`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Detail"}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ))}
          </View>
        ) : null}

        {/* Recommendations / Rekomendasi Serupa */}
        {detailTab === "related" && recommendations.data?.length ? (
          <View style={styles.sectionCard}>
            <View style={styles.cardHeaderRow}>
              <View style={styles.cardHeaderIndicator} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardSectionTitle}>Rekomendasi Serupa</Text>
                <Text style={styles.cardSectionSubtitle}>
                  Penggemar anime ini juga menyukai
                </Text>
              </View>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>
                  {String(recommendations.data.length).padStart(2, "0")}
                </Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recommendationsRail}
            >
              {recommendations.data.map((rec) => {
                const recTitle = animeTitle(rec);
                const rawCover =
                  rec.coverImage?.extraLarge || rec.coverImage?.large || "";
                const cover = rawCover
                  ? getOptimizedImageUri(rawCover, POSTER_W)
                  : "";
                return (
                  <Pressable
                    key={rec.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Buka rekomendasi: ${recTitle}`}
                    onPress={() => {
                      hapticLight();
                      router.push({
                        pathname: "/anime/[id]",
                        params: { id: String(rec.id) },
                      } as never);
                    }}
                    style={({ pressed }) => [
                      styles.recCard,
                      pressed && styles.btnPressed,
                    ]}
                  >
                    <View style={styles.recPosterWrap}>
                      {cover ? (
                        <Image
                          source={{ uri: cover }}
                          style={StyleSheet.absoluteFill}
                          contentFit="cover"
                          transition={150}
                          cachePolicy="memory-disk"
                        />
                      ) : (
                        <Text style={styles.fallbackPosterLabel}>ANIME</Text>
                      )}
                      {rec.averageScore ? (
                        <View style={styles.recScoreBadge}>
                          <AppIcon name="star" size={10} color="#F5C518" />
                          <Text style={styles.recScoreText}>
                            {(rec.averageScore / 10).toFixed(1)}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.recCardTitle} numberOfLines={2}>
                      {recTitle}
                    </Text>
                    <Text style={styles.recMetaText} numberOfLines={1}>
                      {[
                        rec.format,
                        rec.episodes ? `${rec.episodes} Ep` : null,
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

        {/* Episodes Section */}
        {detailTab === "episodes" ? (
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderIndicator} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardSectionTitle}>Daftar Episode</Text>
              <Text style={styles.cardSectionSubtitle}>
                Pilih episode untuk diputar
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={episodeViewMode === "grid" ? "Ubah ke tampilan daftar" : "Ubah ke tampilan grid"}
              onPress={() => {
                hapticLight();
                setEpisodeViewMode((m) => (m === "grid" ? "list" : "grid"));
              }}
              style={({ pressed }) => [styles.epViewModeBtn, pressed && styles.btnPressed]}
            >
              <AppIcon
                name={episodeViewMode === "grid" ? "view-list-outline" : "view-grid-outline"}
                size={15}
                color="#F5F7FA"
              />
              <Text style={styles.epViewModeText}>
                {episodeViewMode === "grid" ? "Daftar" : "Grid"}
              </Text>
            </Pressable>
          </View>

          {/* Episode Search Bar */}
          <View style={styles.searchBarContainer}>
            <AppIcon name="magnify" size={18} color="#64748B" />
            <TextInput
              value={episodeSearch}
              onChangeText={setEpisodeSearch}
              placeholder="Cari nomor atau judul episode..."
              placeholderTextColor="#64748B"
              style={styles.searchBarInput}
              returnKeyType="done"
            />
            {episodeSearch ? (
              <Pressable
                onPress={() => setEpisodeSearch("")}
                style={styles.clearSearchBtn}
              >
                <AppIcon name="close-circle" size={16} color="#94A3B8" />
              </Pressable>
            ) : null}
          </View>

          {(isFilmMode ? filmDetail.isPending : episodes.isPending) ? (
            <LoadingState label="Menemukan episode yang tersedia..." />
          ) : (!isFilmMode && episodes.isError) ? (
            <ErrorState
              message={
                episodes.error?.message ||
                "Gagal memuat daftar episode saat ini."
              }
              onRetry={() => void episodes.refetch()}
            />
          ) : !episodeRows.length ? (
            <View style={styles.emptyEpisodesBox}>
              <AppIcon name="movie-open-off-outline" size={32} color="#64748B" />
              <Text style={styles.emptyEpisodesTitle}>
                Belum Ada Episode Tersedia
              </Text>
              <Text style={styles.emptyEpisodesDesc}>
                {episodeSearch
                  ? "Tidak ada episode yang cocok dengan pencarianmu."
                  : "Episode belum diunggah. Silakan cek kembali nanti."}
              </Text>
            </View>
          ) : (
            <>
              {/* Pagination controls if > 50 episodes */}
              {totalEpisodePages > 1 ? (
                <View style={styles.paginationBar}>
                  <Text style={styles.paginationText}>
                    {`Episode ${episodePageStart}–${episodePageEnd} · Halaman ${
                      safeEpisodePage + 1
                    }/${totalEpisodePages}`}
                  </Text>
                  <View style={styles.pagerButtonsRow}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Halaman sebelumnya"
                      disabled={safeEpisodePage === 0}
                      onPress={() => {
                        hapticLight();
                        setEpisodePage((v) => Math.max(0, v - 1));
                      }}
                      style={[
                        styles.pagerBtn,
                        safeEpisodePage === 0 && styles.pagerBtnDisabled,
                      ]}
                    >
                      <AppIcon
                        name="chevron-left"
                        size={16}
                        color={safeEpisodePage === 0 ? "#475569" : "#FFFFFF"}
                      />
                      <Text
                        style={[
                          styles.pagerBtnText,
                          safeEpisodePage === 0 && styles.pagerBtnTextDisabled,
                        ]}
                      >
                        Prev
                      </Text>
                    </Pressable>

                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Halaman berikutnya"
                      disabled={safeEpisodePage >= totalEpisodePages - 1}
                      onPress={() => {
                        hapticLight();
                        setEpisodePage((v) =>
                          Math.min(totalEpisodePages - 1, v + 1)
                        );
                      }}
                      style={[
                        styles.pagerBtn,
                        safeEpisodePage >= totalEpisodePages - 1 &&
                          styles.pagerBtnDisabled,
                      ]}
                    >
                      <Text
                        style={[
                          styles.pagerBtnText,
                          safeEpisodePage >= totalEpisodePages - 1 &&
                            styles.pagerBtnTextDisabled,
                        ]}
                      >
                        Next
                      </Text>
                      <AppIcon
                        name="chevron-right"
                        size={16}
                        color={
                          safeEpisodePage >= totalEpisodePages - 1
                            ? "#475569"
                            : "#FFFFFF"
                        }
                      />
                    </Pressable>
                  </View>
                </View>
              ) : null}

              {/* Numbered Grid Mode OR 16:9 Thumbnail List Mode */}
              {episodeViewMode === "grid" ? (
                <View style={styles.epNumberGrid}>
                  {pagedEpisodeRows.map((episode) => {
                    const seen = animeHistory.find(
                      (entry) => entry.episode_number === episode.number
                    );
                    const isResume = displayedResume === episode.number && animeHistory.length > 0;
                    const isFuture = !isFilmMode && isConfirmedFutureRelease({
                      episodeNumber: episode.number,
                      episodes: canonicalEpisodeRows,
                      status: data.status,
                      nextAiringEpisode: data.nextAiringEpisode,
                      hasConfirmedEpisodeList: episodes.isSuccess && canonicalEpisodeRows.length > 0,
                    });
                    return (
                      <Pressable
                        key={episode.number}
                        accessibilityRole="button"
                        accessibilityLabel={`Putar episode ${episode.number}`}
                        onPress={() => openEpisode(episode.number)}
                        style={({ pressed }) => [
                          styles.epNumCell,
                          isResume && styles.epNumCellActive,
                          seen && !isResume && styles.epNumCellSeen,
                          isFuture && { opacity: 0.55 },
                          pressed && styles.btnPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.epNumCellText,
                            isResume && styles.epNumCellTextActive,
                          ]}
                        >
                          {String(episode.number).padStart(2, "0")}
                        </Text>
                        {seen ? <View style={styles.epNumSeenDot} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
              <View
                style={[
                  styles.episodeCardList,
                  twoPane && styles.episodeCardListWide,
                ]}
              >
                {pagedEpisodeRows.map((episode) => {
                  const score = ratings.scoreFor(episode.number);
                  const seen = animeHistory.find(
                    (entry) => entry.episode_number === episode.number
                  );
                  const progress = seen
                    ? Math.min(
                        100,
                        Math.round(
                          (seen.progress / Math.max(seen.duration, 1)) * 100
                        )
                      )
                    : 0;

                  const isFuture = !isFilmMode && isConfirmedFutureRelease({
                    episodeNumber: episode.number,
                    episodes: canonicalEpisodeRows,
                    status: data.status,
                    nextAiringEpisode: data.nextAiringEpisode,
                    hasConfirmedEpisodeList: episodes.isSuccess && canonicalEpisodeRows.length > 0,
                  });

                  const airingLabel = isFuture
                    ? (data.nextAiringEpisode?.episode === episode.number && data.nextAiringEpisode?.airingAt
                        ? formatAiringDate(data.nextAiringEpisode.airingAt)
                        : "Segera Tayang")
                    : null;

                  return (
                    <View
                      key={episode.number}
                      style={[
                        styles.episodeItemRow,
                        twoPane && styles.episodeItemRowWide,
                      ]}
                    >
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Tonton episode ${episode.number}: ${
                          episode.title || "Episode " + episode.number
                        }`}
                        onPress={() => openEpisode(episode.number)}
                        style={({ pressed }) => [
                          styles.episodeItemPressable,
                          pressed && styles.btnPressed,
                        ]}
                      >
                        {/* 16:9 Thumbnail Box */}
                        <View style={[styles.episodeThumbnailWrap, isFuture && { opacity: 0.65 }]}>
                          {episode.thumbnail ? (
                            <Image
                              source={{ uri: episode.thumbnail }}
                              style={StyleSheet.absoluteFill}
                              contentFit="cover"
                              transition={150}
                              cachePolicy="memory-disk"
                            />
                          ) : (
                            <View
                              style={[
                                StyleSheet.absoluteFill,
                                styles.thumbnailFallback,
                              ]}
                            >
                              <AppIcon
                                name="movie-play-outline"
                                size={22}
                                color="#64748B"
                              />
                            </View>
                          )}
                          <View style={styles.episodeThumbnailOverlay} />
                          <View style={styles.episodeNumberBadge}>
                            <Text style={styles.episodeNumberText}>
                              {String(episode.number).padStart(2, "0")}
                            </Text>
                          </View>
                          <View style={[styles.thumbPlayIconWrap, isFuture && styles.thumbPlayIconWrapUpcoming]}>
                            <AppIcon name={isFuture ? "clock-outline" : "play"} size={13} color="#FFFFFF" />
                          </View>
                          {seen ? (
                            <View style={styles.thumbnailProgressTrack}>
                              <View
                                style={[
                                  styles.thumbnailProgressFill,
                                  { width: `${progress}%` },
                                ]}
                              />
                            </View>
                          ) : null}
                        </View>

                        {/* Title and metadata */}
                        <View style={styles.episodeInfoCol}>
                          <Text
                            style={styles.episodeTitleText}
                            numberOfLines={2}
                          >
                            {episode.title || `Episode ${episode.number}`}
                          </Text>

                          <View style={styles.episodeBadgeStatusRow}>
                            {isFuture ? (
                              <View style={styles.upcomingPill}>
                                <AppIcon name="clock-outline" size={10} color="#F61E4D" />
                                <Text style={styles.upcomingPillText}>
                                  {airingLabel}
                                </Text>
                              </View>
                            ) : seen ? (
                              <View style={styles.watchedPill}>
                                <Text style={styles.watchedPillText}>
                                  {progress}% Ditonton
                                </Text>
                              </View>
                            ) : (
                              <View style={styles.readyPill}>
                                <Text style={styles.readyPillText}>
                                  Siap Nonton
                                </Text>
                              </View>
                            )}

                            {episode.isFiller ? (
                              <View style={styles.fillerPill}>
                                <Text style={styles.fillerPillText}>
                                  FILLER
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                      </Pressable>

                      {/* Episode rating button */}
                      {!isFilmMode ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Beri nilai episode ${episode.number}`}
                          onPress={(event) => {
                            event.stopPropagation();
                            if (!auth.user) {
                              router.push("/auth" as never);
                              return;
                            }
                            hapticLight();
                            ratings.setRating.mutate({
                              episode: episode.number,
                              score: score ? (score % 10) + 1 : 8,
                            });
                          }}
                          style={({ pressed }) => [
                            styles.ratingPillBtn,
                            score ? styles.ratingPillBtnActive : null,
                            pressed && styles.btnPressed,
                          ]}
                        >
                          <AppIcon
                            name={score ? "star" : "star-outline"}
                            size={13}
                            color={score ? "#F5C518" : "#94A3B8"}
                          />
                          <Text
                            style={[
                              styles.ratingPillText,
                              score ? styles.ratingPillTextActive : null,
                            ]}
                          >
                            {score ? `${score}` : "Nilai"}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </View>
              )}
            </>
          )}
        </View>
        ) : null}

        {/* Community Comments */}
        {!isFilmMode && detailTab === "comments" ? <AnimeComments animeId={id} /> : null}

        {/* Space on bottom */}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0A0B0F",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 16,
  },
  btnPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },

  // ─── 1. FLOATING BACKDROP HEADER & FALLBACK NAV ───
  topNav: {
    height: 54,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#0A0B0F",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.05)",
    zIndex: 10,
  },
  navTitle: {
    flex: 1,
    marginHorizontal: 12,
    fontFamily: "Nunito-Bold",
    fontSize: 16,
    color: "#FFFFFF",
  },
  floatingTopBar: {
    position: "absolute",
    top: 12,
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 20,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(10, 11, 15, 0.65)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.14)",
    alignItems: "center",
    justifyContent: "center",
  },

  // ─── 2. BACKDROP HERO ───
  backdropWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    height: 320,
    overflow: "hidden",
  },
  backdropOverlay: {
    // Kept for reference — replaced by LinearGradient in JSX
    ...StyleSheet.absoluteFillObject,
  },

  // ─── 3. HERO CONTENT ROW ───
  heroSection: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 16,
    marginTop: 65,
  },
  posterContainer: {
    width: 122,
    height: 180,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
    backgroundColor: "#141923",
    elevation: 8,
    ...(Platform.OS === "web"
      ? ({
          boxShadow: "0 10px 25px rgba(0, 0, 0, 0.7)",
        } as any)
      : {}),
  },
  posterImage: {
    width: "100%",
    height: "100%",
  },
  posterFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  posterFormatBadge: {
    position: "absolute",
    top: 8,
    left: 8,
    backgroundColor: "rgba(9, 9, 11, 0.8)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
  },
  posterFormatText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#FFFFFF",
  },
  heroDetails: {
    flex: 1,
    gap: 8,
    paddingBottom: 4,
  },
  heroBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusDotLive: {
    backgroundColor: "#10B981",
  },
  statusDotDone: {
    backgroundColor: "#F61E4D",
  },
  statusText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  scorePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(245, 197, 24, 0.15)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(245, 197, 24, 0.3)",
  },
  scoreText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#F5C518",
  },
  animeTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 20,
    color: "#FFFFFF",
    lineHeight: 25,
    letterSpacing: -0.3,
  },

  // ─── 4. IMAGE 2 MATCHING BADGES ───
  image2BadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
    marginTop: 2,
  },
  capsuleBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.18)",
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 7,
  },
  capsuleBadgeText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#FFFFFF",
  },
  subIndoText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#CBD5E1",
  },
  hdBadge: {
    backgroundColor: "rgba(246, 30, 77, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(246, 30, 77, 0.45)",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  hdBadgeText: {
    fontFamily: "Nunito-Black",
    fontSize: 10,
    color: "#F61E4D",
    letterSpacing: 0.5,
  },

  // ─── 5. ACTION BLOCK & ICON STRIP ───
  detailActionBlock: {
    gap: 14,
    marginTop: 4,
  },
  capsuleBtnPrimary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F61E4D",
    height: 46,
    borderRadius: 23,
    paddingHorizontal: 20,
  },
  capsuleBtnPrimaryText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 14.5,
    color: "#FFFFFF",
  },
  quickActionGridRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingVertical: 4,
  },
  quickActionColBtn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minWidth: 64,
    paddingVertical: 4,
  },
  quickActionLabel: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 11,
    color: "#A3AAB8",
  },
  detailTabsBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 2,
  },
  detailTabItem: {
    paddingTop: 6,
    paddingBottom: 10,
    position: "relative",
    alignItems: "center",
  },
  detailTabText: {
    fontFamily: "Nunito-Bold",
    fontSize: 13.5,
    color: "#94A3B8",
  },
  detailTabTextActive: {
    fontFamily: "Nunito-ExtraBold",
    color: "#F5F7FA",
  },
  detailTabLine: {
    position: "absolute",
    bottom: 0,
    left: 2,
    right: 2,
    height: 3,
    borderRadius: 2,
    backgroundColor: "#F61E4D",
  },
  epViewModeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: "#1B1F2D",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.10)",
  },
  epViewModeText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#F5F7FA",
  },
  epNumberGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  epNumCell: {
    width: "18%",
    minWidth: 54,
    flexGrow: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: "#1B1F2D",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  epNumCellActive: {
    backgroundColor: "#F61E4D",
    borderColor: "#F61E4D",
  },
  epNumCellSeen: {
    backgroundColor: "rgba(246, 30, 77, 0.12)",
    borderColor: "rgba(246, 30, 77, 0.35)",
  },
  epNumCellText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 13,
    color: "#F5F7FA",
  },
  epNumCellTextActive: {
    color: "#FFFFFF",
  },
  epNumSeenDot: {
    position: "absolute",
    top: 5,
    right: 5,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: "#10B981",
  },

  // ─── 6. HISTORY ALERT BANNER ───
  historyAlertCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(246, 30, 77, 0.2)",
  },
  historyAlertText: {
    flex: 1,
    fontFamily: "Nunito-SemiBold",
    fontSize: 13,
    color: "#7DD3FC",
    lineHeight: 18,
  },

  // ─── 7. SECTION CARDS ───
  sectionCard: {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.07)",
    gap: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cardHeaderIndicator: {
    width: 4,
    height: 18,
    borderRadius: 2,
    backgroundColor: "#CBD5E1",
  },
  cardSectionTitle: {
    fontFamily: "Nunito-Black",
    fontSize: 17,
    color: "#FFFFFF",
    letterSpacing: -0.2,
  },
  cardSectionSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 11,
    color: "#64748B",
    marginTop: 1,
  },
  countBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
  },
  countBadgeText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#E2E8F0",
  },

  synopsisText: {
    fontFamily: "Nunito-Regular",
    fontSize: 14,
    color: "#94A3B8",
    lineHeight: 22,
  },
  synopsisToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    marginTop: 6,
    marginBottom: 4,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  synopsisToggleText: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#F61E4D",
  },
  genreList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  genreChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  genreChipText: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#E2E8F0",
  },

  // ─── 8. RELATIONSHIPS & RECOMMENDATIONS ───
  relationGroupBlock: {
    gap: 10,
    marginTop: 4,
  },
  relationGroupHeader: {
    gap: 2,
  },
  relationGroupTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 14,
    color: "#FFFFFF",
  },
  relationGroupSubtitle: {
    fontFamily: "Nunito-Regular",
    fontSize: 11,
    color: "#64748B",
  },
  relationRailContent: {
    gap: 12,
    paddingRight: 8,
  },
  relationCard: {
    width: 124,
    gap: 6,
  },
  relationPosterWrap: {
    width: "100%",
    height: 168,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#141923",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  relationBadgePill: {
    position: "absolute",
    top: 6,
    left: 6,
    backgroundColor: "rgba(9, 9, 11, 0.85)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  relationBadgeText: {
    fontFamily: "Nunito-ExtraBold",
    fontSize: 9,
    color: "#FFFFFF",
    textTransform: "uppercase",
  },
  relationAnimeTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#FFFFFF",
    lineHeight: 17,
  },
  relationMetaText: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 11,
    color: "#64748B",
  },

  recommendationsRail: {
    gap: 12,
    paddingRight: 8,
  },
  recCard: {
    width: 120,
    gap: 6,
  },
  recPosterWrap: {
    width: "100%",
    height: 168,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#141923",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  recScoreBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(9, 9, 11, 0.8)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(245, 197, 24, 0.3)",
  },
  recScoreText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#F5C518",
  },
  recCardTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#FFFFFF",
    lineHeight: 17,
  },
  recMetaText: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 11,
    color: "#64748B",
  },
  fallbackPosterLabel: {
    fontFamily: "Nunito-Bold",
    fontSize: 12,
    color: "#64748B",
    alignSelf: "center",
    marginTop: 70,
  },

  // ─── 9. EPISODE SECTION ───
  searchBarContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
    paddingHorizontal: 12,
    height: 42,
  },
  searchBarInput: {
    flex: 1,
    fontFamily: "Nunito-Regular",
    fontSize: 13,
    color: "#FFFFFF",
  },
  clearSearchBtn: {
    padding: 4,
  },
  emptyEpisodesBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 32,
    gap: 8,
  },
  emptyEpisodesTitle: {
    fontFamily: "Nunito-Bold",
    fontSize: 15,
    color: "#FFFFFF",
  },
  emptyEpisodesDesc: {
    fontFamily: "Nunito-Regular",
    fontSize: 13,
    color: "#64748B",
    textAlign: "center",
  },
  paginationBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  paginationText: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 11,
    color: "#64748B",
  },
  pagerButtonsRow: {
    flexDirection: "row",
    gap: 8,
  },
  pagerBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
  },
  pagerBtnDisabled: {
    opacity: 0.35,
  },
  pagerBtnText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#FFFFFF",
  },
  pagerBtnTextDisabled: {
    color: "#475569",
  },

  episodeCardList: {
    gap: 10,
  },
  episodeCardListWide: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  episodeItemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255, 255, 255, 0.03)",
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.06)",
    gap: 10,
  },
  episodeItemRowWide: {
    flexBasis: "48%",
    flexGrow: 1,
  },
  episodeItemPressable: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  episodeThumbnailWrap: {
    width: 106,
    height: 64,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "#141923",
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  thumbnailFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  episodeThumbnailOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.25)",
  },
  episodeNumberBadge: {
    position: "absolute",
    bottom: 6,
    left: 6,
    backgroundColor: "rgba(9, 9, 11, 0.85)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.15)",
  },
  episodeNumberText: {
    fontFamily: "Nunito-Black",
    fontSize: 11,
    color: "#FFFFFF",
  },
  thumbPlayIconWrap: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "rgba(255, 255, 255, 0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbnailProgressTrack: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
  },
  thumbnailProgressFill: {
    height: "100%",
    backgroundColor: "#F5C518",
  },

  episodeInfoCol: {
    flex: 1,
    gap: 6,
  },
  episodeTitleText: {
    fontFamily: "Nunito-Bold",
    fontSize: 13,
    color: "#FFFFFF",
    lineHeight: 18,
  },
  episodeBadgeStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  watchedPill: {
    backgroundColor: "rgba(245, 197, 24, 0.12)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(245, 197, 24, 0.3)",
  },
  watchedPillText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#F5C518",
  },
  readyPill: {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  readyPillText: {
    fontFamily: "Nunito-SemiBold",
    fontSize: 10,
    color: "#94A3B8",
  },
  upcomingPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(246, 30, 77, 0.12)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  upcomingPillText: {
    fontFamily: "Nunito-Bold",
    fontSize: 10,
    color: "#F61E4D",
  },
  thumbPlayIconWrapUpcoming: {
    backgroundColor: "rgba(15, 23, 42, 0.75)",
  },
  fillerPill: {
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  fillerPillText: {
    fontFamily: "Nunito-Bold",
    fontSize: 9,
    color: "#F87171",
  },

  ratingPillBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },
  ratingPillBtnActive: {
    backgroundColor: "rgba(245, 197, 24, 0.12)",
    borderColor: "rgba(245, 197, 24, 0.3)",
  },
  ratingPillText: {
    fontFamily: "Nunito-Bold",
    fontSize: 11,
    color: "#94A3B8",
  },
  ratingPillTextActive: {
    color: "#F5C518",
  },
});
