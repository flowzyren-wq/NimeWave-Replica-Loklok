import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import type { VideoRef } from "react-native-video";
import { AppIcon } from "@/components/app-icon";
import { NimeWaveTokenIcon } from "@/components/token-icon";
import { SubtitleRenderer } from "@/components/subtitle-renderer";
import { UniversalVideo } from "@/components/universal-video";
import { useAnirakuAuth } from "@/providers/auth-provider";
import { hapticLight } from "@/lib/haptics";
import {
  DEFAULT_FILM_PROVIDER,
  fetchFilmStreamsWithFallback,
  fetchFilmSubtitleText,
  type FilmStream,
} from "@/lib/nimewave-providers";
import {
  detectSubtitleFormat,
  detectSubtitleFormatFromContent,
  findActiveCues,
  findIndonesianSubtitleTrack,
  parseSubtitle,
  type SubtitleCue,
} from "@/lib/subtitle-parser";
import { getSubtitlePreferencesSync, loadSubtitlePreferences } from "@/lib/subtitle-preferences";
import { grantWatchTokens, TOKEN_WATCH_RULES } from "@/lib/token-service";

const STREAM_STARTUP_WATCHDOG_MS = 6_000;

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function ProviderWatchScreen() {
  const router = useRouter();
  const auth = useAnirakuAuth();
  const params = useLocalSearchParams<{
    provider?: string;
    link?: string;
    type?: string;
    title?: string;
    episodeTitle?: string;
  }>();

  const initialProvider =
    typeof params.provider === "string" && params.provider.trim()
      ? params.provider.trim()
      : DEFAULT_FILM_PROVIDER;
  const targetLink = typeof params.link === "string" ? params.link : "";
  const streamType = typeof params.type === "string" ? params.type : "movie";
  const title = typeof params.title === "string" ? params.title : "Pemutar NimeWave";
  const episodeTitle =
    typeof params.episodeTitle === "string" ? params.episodeTitle : "";

  const videoRef = useRef<VideoRef>(null);
  const triedProvidersRef = useRef<Set<string>>(new Set());
  const playbackConfirmedRef = useRef(false);
  const rotatingRef = useRef(false);
  const subtitleCuesRef = useRef<SubtitleCue[]>([]);

  const [streams, setStreams] = useState<FilmStream[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subPrefs, setSubPrefs] = useState(() => getSubtitlePreferencesSync());
  const [activeSubtitles, setActiveSubtitles] = useState<SubtitleCue[]>([]);

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(false);

  const awarded5MinToken = useRef(false);
  const awardedCompleteToken = useRef(false);
  const [tokenToast, setTokenToast] = useState<string | null>(null);

  const loadInitialStreams = useCallback(async () => {
    if (!targetLink && !title) {
      setErrorMsg("Tautan video tidak valid.");
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    triedProvidersRef.current = new Set();
    playbackConfirmedRef.current = false;
    rotatingRef.current = false;

    setLoading(true);
    setErrorMsg(null);
    setStreams([]);
    setSelectedIndex(0);

    try {
      const resolved = await fetchFilmStreamsWithFallback({
        providerValue: initialProvider,
        link: targetLink,
        title,
        type: streamType,
        signal: controller.signal,
      });
      triedProvidersRef.current.add(initialProvider);
      triedProvidersRef.current.add(resolved.providerUsed);
      setStreams(resolved.streams);
      setSelectedIndex(0);
    } catch {
      setErrorMsg("Video sedang tidak dapat diputar. Silakan coba lagi.");
    } finally {
      setLoading(false);
    }
  }, [initialProvider, streamType, targetLink, title]);

  useEffect(() => {
    awarded5MinToken.current = false;
    awardedCompleteToken.current = false;
    void loadInitialStreams();
  }, [loadInitialStreams]);

  const activeStream = useMemo(
    () => streams[selectedIndex] ?? null,
    [selectedIndex, streams],
  );

  // Load subtitle preferences once (locked to automatic Sub Indo)
  useEffect(() => {
    void loadSubtitlePreferences().then(setSubPrefs).catch(() => {});
  }, []);

  // Automatically fetch and parse authentic Indonesian subtitle track for active film stream
  useEffect(() => {
    subtitleCuesRef.current = [];
    setActiveSubtitles([]);
    if (!activeStream?.subtitles?.length) return;

    const mapped = activeStream.subtitles.map((sub) => ({
      url: sub.uri,
      lang: sub.language,
      label: sub.title,
    }));
    const indoTrack = findIndonesianSubtitleTrack(mapped);
    if (!indoTrack?.url) return;

    let cancelled = false;
    void fetchFilmSubtitleText(indoTrack.url, activeStream.headers)
      .then((text) => {
        if (cancelled || !text.trim()) return;
        const fmt = detectSubtitleFormat(indoTrack.url) ?? detectSubtitleFormatFromContent(text);
        const parsed = parseSubtitle(text, fmt);
        if (cancelled) return;
        subtitleCuesRef.current = parsed.cues;
        setActiveSubtitles(findActiveCues(parsed.cues, currentTime));
      })
      .catch(() => {
        if (!cancelled) {
          subtitleCuesRef.current = [];
          setActiveSubtitles([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeStream]);

  // Keep subtitle cues synchronized with current video timestamp
  useEffect(() => {
    if (!subtitleCuesRef.current.length) return;
    setActiveSubtitles(findActiveCues(subtitleCuesRef.current, currentTime));
  }, [currentTime]);

  // Automatic silent fallback when current stream fails or stalls before starting
  const advanceOrFallbackStream = useCallback(async () => {
    if (rotatingRef.current) return;
    rotatingRef.current = true;
    playbackConfirmedRef.current = false;

    try {
      if (selectedIndex + 1 < streams.length) {
        setSelectedIndex((prev) => prev + 1);
        return;
      }

      if (title) {
        setLoading(true);
        const exclude = Array.from(triedProvidersRef.current);
        const nextResolved = await fetchFilmStreamsWithFallback({
          providerValue: initialProvider,
          link: "",
          title,
          type: streamType,
          excludeProviders: exclude,
        });
        triedProvidersRef.current.add(nextResolved.providerUsed);
        if (nextResolved.streams.length > 0) {
          setStreams(nextResolved.streams);
          setSelectedIndex(0);
          setErrorMsg(null);
          return;
        }
      }

      setErrorMsg("Tidak ada sumber video yang dapat diputar saat ini.");
    } catch {
      setErrorMsg("Semua sumber video sedang sibuk atau tidak tersedia.");
    } finally {
      setLoading(false);
      rotatingRef.current = false;
    }
  }, [initialProvider, selectedIndex, streamType, streams.length, title]);

  // Startup watchdog: rotate automatically if stream fails to load within 6s
  useEffect(() => {
    if (loading || !activeStream) return;
    playbackConfirmedRef.current = false;
    const timer = setTimeout(() => {
      if (!playbackConfirmedRef.current) {
        void advanceOrFallbackStream();
      }
    }, STREAM_STARTUP_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [activeStream, advanceOrFallbackStream, loading]);

  // Token reward after 5 minutes
  useEffect(() => {
    if (!activeStream || currentTime < 300 || awarded5MinToken.current) return;
    awarded5MinToken.current = true;
    const targetId = `film:${targetLink || title}`;
    void grantWatchTokens({
      userId: auth.user?.id,
      activityType: TOKEN_WATCH_RULES.WATCH_5MIN.type,
      targetId,
      tokens: TOKEN_WATCH_RULES.WATCH_5MIN.tokens,
      description: `${TOKEN_WATCH_RULES.WATCH_5MIN.label} (${title})`,
      metadata: { link: targetLink },
    }).then((res) => {
      if (res.success && res.tokensAwarded > 0) {
        setTokenToast(`+${res.tokensAwarded} Token NimeWave · Menonton 5 menit`);
      }
    });
  }, [activeStream, auth.user?.id, currentTime, targetLink, title]);

  // Token reward on completion (>= 90%)
  useEffect(() => {
    if (
      !activeStream ||
      duration <= 0 ||
      currentTime <= 0 ||
      awardedCompleteToken.current
    ) {
      return;
    }
    if (currentTime / duration < 0.9) return;
    awardedCompleteToken.current = true;
    const isMovie = streamType.toLowerCase() !== "series";
    const rule = isMovie
      ? TOKEN_WATCH_RULES.COMPLETE_MOVIE
      : TOKEN_WATCH_RULES.COMPLETE_EPISODE;
    const targetId = `film:${targetLink || title}`;
    void grantWatchTokens({
      userId: auth.user?.id,
      activityType: rule.type,
      targetId,
      tokens: rule.tokens,
      description: `${rule.label} (${title}${episodeTitle ? ` · ${episodeTitle}` : ""})`,
      metadata: { link: targetLink, type: streamType },
    }).then((res) => {
      if (res.success && res.tokensAwarded > 0) {
        setTokenToast(`+${res.tokensAwarded} Token NimeWave · ${rule.label}`);
      }
    });
  }, [
    activeStream,
    auth.user?.id,
    currentTime,
    duration,
    episodeTitle,
    streamType,
    targetLink,
    title,
  ]);

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.container}>
      {/* Top Bar */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Kembali"
          onPress={() => {
            hapticLight();
            router.back();
          }}
          style={styles.backBtn}
        >
          <AppIcon name="chevron-left" size={22} color="#F4F4F6" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          {episodeTitle ? (
            <Text style={styles.headerSub} numberOfLines={1}>
              {episodeTitle}
            </Text>
          ) : null}
        </View>
      </View>

      {/* Player Area */}
      <View style={styles.playerBox}>
        {loading ? (
          <View style={styles.playerCenter}>
            <ActivityIndicator size="large" color="#6C5CE7" />
            <Text style={styles.playerStatus}>Menyiapkan pemutaran video...</Text>
          </View>
        ) : errorMsg || !activeStream ? (
          <View style={styles.playerCenter}>
            <AppIcon name="alert-circle" size={32} color="#F87171" />
            <Text style={styles.playerError}>
              {errorMsg || "Video tidak tersedia."}
            </Text>
            <Pressable onPress={() => void loadInitialStreams()} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Coba Lagi</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <UniversalVideo
              key={`${activeStream.link}-${selectedIndex}`}
              ref={videoRef}
              source={{
                uri: activeStream.link,
                headers: activeStream.headers,
                type:
                  activeStream.type === "m3u8" ||
                  activeStream.link.includes(".m3u8")
                    ? "m3u8"
                    : undefined,
              }}
              paused={paused}
              muted={muted}
              resizeMode="contain"
              style={styles.video}
              onLoad={(data: any) => {
                playbackConfirmedRef.current = true;
                if (typeof data?.duration === "number") {
                  setDuration(data.duration);
                }
              }}
              onProgress={(data: any) => {
                if (typeof data?.currentTime === "number") {
                  if (data.currentTime > 0) playbackConfirmedRef.current = true;
                  setCurrentTime(data.currentTime);
                }
              }}
              onBuffer={(data: any) => setBuffering(Boolean(data?.isBuffering))}
              onError={() => {
                void advanceOrFallbackStream();
              }}
            />
            <SubtitleRenderer cues={activeSubtitles} preferences={subPrefs} />
            {buffering ? (
              <View style={styles.bufferOverlay} pointerEvents="none">
                <ActivityIndicator size="small" color="#6C5CE7" />
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Controls Bar */}
      {activeStream ? (
        <View style={styles.controlsCard}>
          <View style={styles.progressTrack}>
            <View
              style={[styles.progressFill, { width: `${progressRatio * 100}%` }]}
            />
          </View>
          <View style={styles.controlsRow}>
            <View style={styles.controlsLeft}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setPaused((p) => !p);
                }}
                style={styles.controlBtn}
              >
                <AppIcon
                  name={paused ? "play" : "pause"}
                  size={18}
                  color="#F4F4F6"
                />
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  videoRef.current?.seek(Math.max(0, currentTime - 10));
                }}
                style={styles.controlBtn}
              >
                <AppIcon name="rewind-10" size={18} color="#F4F4F6" />
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  videoRef.current?.seek(currentTime + 10);
                }}
                style={styles.controlBtn}
              >
                <AppIcon name="fast-forward-10" size={18} color="#F4F4F6" />
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setMuted((m) => !m);
                }}
                style={styles.controlBtn}
              >
                <AppIcon
                  name={muted ? "volume-off" : "volume-high"}
                  size={18}
                  color="#F4F4F6"
                />
              </Pressable>
            </View>

            <Text style={styles.timeText}>
              {formatClock(currentTime)} / {formatClock(duration)}
            </Text>
          </View>
        </View>
      ) : null}

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {/* Token Reward Info */}
        <View style={styles.tokenBanner}>
          <NimeWaveTokenIcon size={20} />
          <View style={{ flex: 1 }}>
            <Text style={styles.tokenTitle}>
              {tokenToast || "Dapatkan Token NimeWave Saat Menonton"}
            </Text>
            <Text style={styles.tokenSub}>
              Tonton 5 menit (+{TOKEN_WATCH_RULES.WATCH_5MIN.tokens} Token) ·
              Selesai (+
              {streamType === "series"
                ? TOKEN_WATCH_RULES.COMPLETE_EPISODE.tokens
                : TOKEN_WATCH_RULES.COMPLETE_MOVIE.tokens}{" "}
              Token)
            </Text>
          </View>
        </View>

        {activeStream ? (
          <Pressable
            onPress={() => void Linking.openURL(activeStream.link)}
            style={styles.externalActionBtn}
          >
            <AppIcon name="open-in-new" size={16} color="#6C5CE7" />
            <Text style={styles.externalActionText}>
              Buka di Pemutar Eksternal
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0B0C10",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#151822",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    color: "#F4F4F6",
    fontSize: 15,
    fontWeight: "800",
  },
  headerSub: {
    color: "#6C5CE7",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 1,
  },
  playerBox: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#050203",
    justifyContent: "center",
    alignItems: "center",
  },
  video: {
    width: "100%",
    height: "100%",
  },
  bufferOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  playerCenter: {
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 8,
  },
  playerStatus: {
    color: "#A1A1AA",
    fontSize: 12.5,
  },
  playerError: {
    color: "#F4F4F6",
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 6,
    backgroundColor: "#6C5CE7",
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
  },
  retryBtnText: {
    color: "#FFFFFF",
    fontSize: 12.5,
    fontWeight: "800",
  },
  controlsCard: {
    backgroundColor: "#151822",
    borderBottomWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
  },
  progressTrack: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.10)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: "#6C5CE7",
    borderRadius: 2,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  controlsLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  controlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#1B1F2B",
    alignItems: "center",
    justifyContent: "center",
  },
  timeText: {
    color: "#A1A1AA",
    fontSize: 12,
    fontWeight: "700",
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 12,
  },
  tokenBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#151822",
    borderWidth: 1,
    borderColor: "rgba(108, 92, 231,0.28)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tokenTitle: {
    color: "#F4F4F6",
    fontSize: 12.5,
    fontWeight: "800",
  },
  tokenSub: {
    color: "#A1A1AA",
    fontSize: 11,
    marginTop: 1,
  },
  externalActionBtn: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    backgroundColor: "#151822",
    borderWidth: 1,
    borderColor: "rgba(108, 92, 231,0.35)",
    paddingVertical: 12,
  },
  externalActionText: {
    color: "#6C5CE7",
    fontSize: 13,
    fontWeight: "800",
  },
});
