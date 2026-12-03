import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import * as ScreenOrientation from "expo-screen-orientation";
import type { VideoRef } from "react-native-video";
import { AppIcon } from "@/components/app-icon";
import { NimeWaveTokenIcon } from "@/components/token-icon";
import { SubtitleRenderer } from "@/components/subtitle-renderer";
import { UniversalVideo } from "@/components/universal-video";
import { LOKLOK } from "@/constants/loklok-theme";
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
const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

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
  useKeepAwake();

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
  const resumeKey = `nimewave.film.progress.${targetLink || title}`;

  const videoRef = useRef<VideoRef>(null);
  const triedProvidersRef = useRef<Set<string>>(new Set());
  const playbackConfirmedRef = useRef(false);
  const rotatingRef = useRef(false);
  const subtitleCuesRef = useRef<SubtitleCue[]>([]);
  const restoredResumeRef = useRef(false);
  const lastSavedProgressRef = useRef(0);
  const seekBarWidthRef = useRef(0);

  const [streams, setStreams] = useState<FilmStream[]>([]);
  const [activeProvider, setActiveProvider] = useState(initialProvider);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [subPrefs, setSubPrefs] = useState(() => getSubtitlePreferencesSync());
  const [activeSubtitles, setActiveSubtitles] = useState<SubtitleCue[]>([]);
  const [selectedSubIndex, setSelectedSubIndex] = useState<number | null>(0);
  const [subtitleEnabled, setSubtitleEnabled] = useState(true);

  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [resizeMode, setResizeMode] = useState<"contain" | "cover">("contain");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [showLockHint, setShowLockHint] = useState(false);
  const [speedMenuOpen, setSpeedMenuOpen] = useState(false);
  const [subMenuOpen, setSubMenuOpen] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(false);

  const awarded5MinToken = useRef(false);
  const awardedCompleteToken = useRef(false);
  const [tokenToast, setTokenToast] = useState<string | null>(null);

  // Restore orientation cleanly on exit
  useEffect(() => {
    return () => {
      if (Platform.OS !== "web") {
        void ScreenOrientation.unlockAsync().catch(() => {});
      }
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    hapticLight();
    const next = !isFullscreen;
    setIsFullscreen(next);
    if (Platform.OS !== "web") {
      try {
        if (next) {
          await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE);
        } else {
          await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
        }
      } catch {
        /* ignore orientation lock error on unsupported devices */
      }
    }
  }, [isFullscreen]);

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
    restoredResumeRef.current = false;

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
      setActiveProvider(resolved.providerUsed || initialProvider);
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

  // Load subtitle preferences once
  useEffect(() => {
    void loadSubtitlePreferences().then(setSubPrefs).catch(() => {});
  }, []);

  // Automatically pick Indonesian subtitle index when stream changes
  useEffect(() => {
    if (!activeStream?.subtitles?.length) {
      setSelectedSubIndex(null);
      return;
    }
    const mapped = activeStream.subtitles.map((sub) => ({
      url: sub.uri,
      lang: sub.language,
      label: sub.title,
    }));
    const indoTrack = findIndonesianSubtitleTrack(mapped);
    if (indoTrack?.url) {
      const idx = activeStream.subtitles.findIndex((s) => s.uri === indoTrack.url);
      setSelectedSubIndex(idx >= 0 ? idx : 0);
    } else {
      setSelectedSubIndex(0);
    }
  }, [activeStream]);

  // Fetch and parse active subtitle track
  useEffect(() => {
    subtitleCuesRef.current = [];
    setActiveSubtitles([]);
    if (
      !subtitleEnabled ||
      !activeStream?.subtitles?.length ||
      selectedSubIndex === null
    ) {
      return;
    }
    const pickedSub = activeStream.subtitles[selectedSubIndex];
    if (!pickedSub?.uri) return;

    let cancelled = false;
    void fetchFilmSubtitleText(pickedSub.uri, activeStream.headers)
      .then((text) => {
        if (cancelled || !text.trim()) return;
        const fmt = detectSubtitleFormat(pickedSub.uri) ?? detectSubtitleFormatFromContent(text);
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
  }, [activeStream, selectedSubIndex, subtitleEnabled]);

  // Keep subtitle cues synchronized with current video timestamp
  useEffect(() => {
    if (!subtitleEnabled || !subtitleCuesRef.current.length) {
      if (activeSubtitles.length > 0) setActiveSubtitles([]);
      return;
    }
    setActiveSubtitles(findActiveCues(subtitleCuesRef.current, currentTime));
  }, [activeSubtitles.length, currentTime, subtitleEnabled]);

  // Automatic or manual fallback when current stream fails or user swaps provider
  const advanceOrFallbackStream = useCallback(
    async (forceNextProvider = false) => {
      if (rotatingRef.current) return;
      rotatingRef.current = true;
      playbackConfirmedRef.current = false;

      try {
        if (!forceNextProvider && selectedIndex + 1 < streams.length) {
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
            setActiveProvider(nextResolved.providerUsed || initialProvider);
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
    },
    [initialProvider, selectedIndex, streamType, streams.length, title],
  );

  // Startup watchdog: rotate automatically if stream fails to load within 6s
  useEffect(() => {
    if (loading || !activeStream) return;
    playbackConfirmedRef.current = false;
    const timer = setTimeout(() => {
      if (!playbackConfirmedRef.current) {
        void advanceOrFallbackStream(false);
      }
    }, STREAM_STARTUP_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [activeStream, advanceOrFallbackStream, loading]);

  // Persist watch progress locally so reopening continues where user stopped
  useEffect(() => {
    if (!activeStream || currentTime < 5) return;
    if (Math.abs(currentTime - lastSavedProgressRef.current) < 8) return;
    lastSavedProgressRef.current = currentTime;
    void AsyncStorage.setItem(resumeKey, String(Math.floor(currentTime))).catch(() => {});
  }, [activeStream, currentTime, resumeKey]);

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

  const handleSeekPress = useCallback(
    (e: GestureResponderEvent) => {
      if (isLocked || duration <= 0 || seekBarWidthRef.current <= 0) return;
      const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / seekBarWidthRef.current));
      const targetSec = ratio * duration;
      hapticLight();
      setCurrentTime(targetSec);
      videoRef.current?.seek(targetSec);
    },
    [duration, isLocked],
  );

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const isHlsStream =
    activeStream?.type === "m3u8" ||
    activeStream?.type === "hls" ||
    Boolean(activeStream?.link.includes(".m3u8"));

  return (
    <SafeAreaView
      edges={isFullscreen ? [] : ["top", "left", "right"]}
      style={[styles.container, isFullscreen && styles.containerFullscreen]}
    >
      {/* Top Bar */}
      {!isFullscreen ? (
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
            <AppIcon name="chevron-left" size={22} color={LOKLOK.text} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.headerSub} numberOfLines={1}>
              {episodeTitle || `${activeStream?.server || activeProvider} · ${activeStream?.quality || "HD"}`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Picture in Picture"
            onPress={() => {
              hapticLight();
              (videoRef.current as any)?.enterPictureInPicture?.();
            }}
            style={styles.backBtn}
          >
            <AppIcon name="picture-in-picture-bottom-right" size={18} color={LOKLOK.text} />
          </Pressable>
        </View>
      ) : null}

      {/* Player Area */}
      <Pressable
        onPress={() => {
          if (isLocked) setShowLockHint((v) => !v);
        }}
        style={[styles.playerBox, isFullscreen && styles.playerBoxFullscreen]}
      >
        {loading ? (
          <View style={styles.playerCenter}>
            <ActivityIndicator size="large" color={LOKLOK.accent} />
            <Text style={styles.playerStatus}>Menyiapkan pemutaran video...</Text>
          </View>
        ) : errorMsg || !activeStream ? (
          <View style={styles.playerCenter}>
            <AppIcon name="alert-circle" size={32} color={LOKLOK.danger} />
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
                type: isHlsStream ? (Platform.OS === "web" ? "hls" : "m3u8") : undefined,
              }}
              paused={paused}
              muted={muted}
              rate={playbackRate}
              resizeMode={resizeMode}
              style={styles.video}
              onLoad={(data: any) => {
                playbackConfirmedRef.current = true;
                const dur = typeof data?.duration === "number" ? data.duration : 0;
                if (dur > 0) setDuration(dur);
                if (!restoredResumeRef.current) {
                  restoredResumeRef.current = true;
                  void AsyncStorage.getItem(resumeKey)
                    .then((raw) => {
                      const saved = Number(raw);
                      if (Number.isFinite(saved) && saved > 8 && (dur <= 0 || saved < dur * 0.94)) {
                        videoRef.current?.seek(saved);
                        setCurrentTime(saved);
                      }
                    })
                    .catch(() => {});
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
                void advanceOrFallbackStream(false);
              }}
            />
            {subtitleEnabled ? (
              <SubtitleRenderer cues={activeSubtitles} preferences={subPrefs} />
            ) : null}
            {buffering ? (
              <View style={styles.bufferOverlay} pointerEvents="none">
                <ActivityIndicator size="small" color={LOKLOK.accent} />
              </View>
            ) : null}

            {/* Lock & Fullscreen floating overlay pills inside video frame */}
            {!isLocked || showLockHint ? (
              <View style={styles.playerOverlayRight}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={isLocked ? "Buka kunci layar" : "Kunci layar"}
                  onPress={() => {
                    hapticLight();
                    setIsLocked((prev) => !prev);
                    setShowLockHint(false);
                  }}
                  style={[styles.overlayChip, isLocked && styles.overlayChipActive]}
                >
                  <AppIcon
                    name={isLocked ? "lock" : "lock-open-variant"}
                    size={16}
                    color={LOKLOK.text}
                  />
                </Pressable>
                {!isLocked ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={isFullscreen ? "Keluar layar penuh" : "Layar penuh"}
                    onPress={() => void toggleFullscreen()}
                    style={styles.overlayChip}
                  >
                    <AppIcon
                      name={isFullscreen ? "fullscreen-exit" : "fullscreen"}
                      size={17}
                      color={LOKLOK.text}
                    />
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </Pressable>

      {/* Interactive Controls Bar */}
      {activeStream && !isLocked ? (
        <View style={styles.controlsCard}>
          <Pressable
            accessibilityRole="adjustable"
            accessibilityLabel="Geser progres video"
            onLayout={(e) => {
              seekBarWidthRef.current = e.nativeEvent.layout.width;
            }}
            onPress={handleSeekPress}
            hitSlop={8}
            style={styles.progressTouchWrap}
          >
            <View style={styles.progressTrack}>
              <View
                style={[styles.progressFill, { width: `${progressRatio * 100}%` }]}
              />
            </View>
          </Pressable>

          <View style={styles.controlsRow}>
            <View style={styles.controlsLeft}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={paused ? "Putar" : "Jeda"}
                onPress={() => {
                  hapticLight();
                  setPaused((p) => !p);
                }}
                style={styles.controlBtn}
              >
                <AppIcon
                  name={paused ? "play" : "pause"}
                  size={18}
                  color={LOKLOK.text}
                />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Mundur 10 detik"
                onPress={() => {
                  hapticLight();
                  const nextSec = Math.max(0, currentTime - 10);
                  setCurrentTime(nextSec);
                  videoRef.current?.seek(nextSec);
                }}
                style={styles.controlBtn}
              >
                <AppIcon name="rewind-10" size={18} color={LOKLOK.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Maju 10 detik"
                onPress={() => {
                  hapticLight();
                  const nextSec = duration > 0 ? Math.min(duration, currentTime + 10) : currentTime + 10;
                  setCurrentTime(nextSec);
                  videoRef.current?.seek(nextSec);
                }}
                style={styles.controlBtn}
              >
                <AppIcon name="fast-forward-10" size={18} color={LOKLOK.text} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={muted ? "Aktifkan suara" : "Bisukan"}
                onPress={() => {
                  hapticLight();
                  setMuted((m) => !m);
                }}
                style={styles.controlBtn}
              >
                <AppIcon
                  name={muted ? "volume-off" : "volume-high"}
                  size={18}
                  color={LOKLOK.text}
                />
              </Pressable>
            </View>

            <View style={styles.controlsRight}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setSpeedMenuOpen((v) => !v);
                  setSubMenuOpen(false);
                }}
                style={[styles.controlPillBtn, playbackRate !== 1 && styles.controlPillActive]}
              >
                <Text style={styles.controlPillText}>{playbackRate}x</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticLight();
                  setResizeMode((m) => (m === "contain" ? "cover" : "contain"));
                }}
                style={styles.controlPillBtn}
              >
                <Text style={styles.controlPillText}>
                  {resizeMode === "cover" ? "Penuh" : "Fit"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticLight();
                  if ((activeStream.subtitles?.length ?? 0) > 0) {
                    setSubMenuOpen((v) => !v);
                    setSpeedMenuOpen(false);
                  } else {
                    setSubtitleEnabled((v) => !v);
                  }
                }}
                style={[styles.controlPillBtn, subtitleEnabled && styles.controlPillActive]}
              >
                <Text style={styles.controlPillText}>Sub</Text>
              </Pressable>

              <Text style={styles.timeText}>
                {formatClock(currentTime)}/{formatClock(duration)}
              </Text>
            </View>
          </View>

          {/* Inline Speed Drawer */}
          {speedMenuOpen ? (
            <View style={styles.inlineOptionRow}>
              {PLAYBACK_RATES.map((rate) => {
                const active = playbackRate === rate;
                return (
                  <Pressable
                    key={rate}
                    onPress={() => {
                      hapticLight();
                      setPlaybackRate(rate);
                      setSpeedMenuOpen(false);
                    }}
                    style={[styles.optionChip, active && styles.optionChipActive]}
                  >
                    <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                      {rate}x
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Inline Subtitle Track Drawer */}
          {subMenuOpen ? (
            <View style={styles.inlineOptionRow}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setSubtitleEnabled(false);
                  setSubMenuOpen(false);
                }}
                style={[styles.optionChip, !subtitleEnabled && styles.optionChipActive]}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    !subtitleEnabled && styles.optionChipTextActive,
                  ]}
                >
                  Nonaktif
                </Text>
              </Pressable>
              {(activeStream.subtitles ?? []).map((sub, idx) => {
                const active = subtitleEnabled && selectedSubIndex === idx;
                return (
                  <Pressable
                    key={`${sub.uri}-${idx}`}
                    onPress={() => {
                      hapticLight();
                      setSubtitleEnabled(true);
                      setSelectedSubIndex(idx);
                      setSubMenuOpen(false);
                    }}
                    style={[styles.optionChip, active && styles.optionChipActive]}
                  >
                    <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
                      {sub.title || sub.language || `Sub ${idx + 1}`}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {!isFullscreen ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.body}
          showsVerticalScrollIndicator={false}
        >
          {/* Server / Source Switcher */}
          {streams.length > 0 ? (
            <View style={styles.serverSection}>
              <View style={styles.serverHeaderRow}>
                <Text style={styles.serverSectionTitle}>
                  Sumber Video ({activeProvider})
                </Text>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    void advanceOrFallbackStream(true);
                  }}
                  style={styles.rotateProviderBtn}
                >
                  <AppIcon name="refresh" size={13} color={LOKLOK.accentBright} />
                  <Text style={styles.rotateProviderText}>Cari Server Lain</Text>
                </Pressable>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.serverPillsRow}
              >
                {streams.map((stream, idx) => {
                  const active = idx === selectedIndex;
                  return (
                    <Pressable
                      key={`${stream.link}-${idx}`}
                      onPress={() => {
                        hapticLight();
                        playbackConfirmedRef.current = false;
                        setSelectedIndex(idx);
                      }}
                      style={[styles.serverPill, active && styles.serverPillActive]}
                    >
                      <Text style={[styles.serverPillText, active && styles.serverPillTextActive]}>
                        {stream.server}
                        {stream.quality ? ` · ${stream.quality}` : ""}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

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
              <AppIcon name="open-in-new" size={16} color={LOKLOK.accent} />
              <Text style={styles.externalActionText}>
                Buka di Pemutar Eksternal
              </Text>
            </Pressable>
          ) : null}
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LOKLOK.bg,
  },
  containerFullscreen: {
    backgroundColor: "#000000",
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
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    color: LOKLOK.text,
    fontSize: 15,
    fontWeight: "800",
  },
  headerSub: {
    color: LOKLOK.accentBright,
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
    position: "relative",
  },
  playerBoxFullscreen: {
    flex: 1,
    aspectRatio: undefined,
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
  playerOverlayRight: {
    position: "absolute",
    top: 10,
    right: 10,
    flexDirection: "row",
    gap: 8,
  },
  overlayChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(11, 12, 16, 0.72)",
    borderWidth: 1,
    borderColor: LOKLOK.borderStrong,
    alignItems: "center",
    justifyContent: "center",
  },
  overlayChipActive: {
    backgroundColor: LOKLOK.accent,
    borderColor: LOKLOK.accentBright,
  },
  playerCenter: {
    paddingHorizontal: 24,
    alignItems: "center",
    gap: 8,
  },
  playerStatus: {
    color: LOKLOK.textSecondary,
    fontSize: 12.5,
  },
  playerError: {
    color: LOKLOK.text,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  retryBtn: {
    marginTop: 6,
    backgroundColor: LOKLOK.accent,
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
    backgroundColor: LOKLOK.surface,
    borderBottomWidth: 1,
    borderColor: LOKLOK.border,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 8,
  },
  progressTouchWrap: {
    paddingVertical: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    backgroundColor: LOKLOK.accent,
    borderRadius: 2,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  controlsLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  controlsRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  controlBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: LOKLOK.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  controlPillBtn: {
    paddingHorizontal: 9,
    height: 28,
    borderRadius: 14,
    backgroundColor: LOKLOK.surfaceSoft,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    alignItems: "center",
    justifyContent: "center",
  },
  controlPillActive: {
    backgroundColor: LOKLOK.accentSoft,
    borderColor: LOKLOK.accentBorder,
  },
  controlPillText: {
    color: LOKLOK.text,
    fontSize: 11,
    fontWeight: "800",
  },
  timeText: {
    color: LOKLOK.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  inlineOptionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingTop: 2,
  },
  optionChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: LOKLOK.surfaceSoft,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  optionChipActive: {
    backgroundColor: LOKLOK.accent,
    borderColor: LOKLOK.accentBright,
  },
  optionChipText: {
    color: LOKLOK.textSecondary,
    fontSize: 11.5,
    fontWeight: "700",
  },
  optionChipTextActive: {
    color: "#FFFFFF",
  },
  body: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 32,
    gap: 12,
  },
  serverSection: {
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.border,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  serverHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  serverSectionTitle: {
    color: LOKLOK.text,
    fontSize: 13,
    fontWeight: "800",
  },
  rotateProviderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: LOKLOK.accentSoft,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
  },
  rotateProviderText: {
    color: LOKLOK.accentBright,
    fontSize: 11,
    fontWeight: "800",
  },
  serverPillsRow: {
    flexDirection: "row",
    gap: 8,
  },
  serverPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: LOKLOK.surfaceSoft,
    borderWidth: 1,
    borderColor: LOKLOK.border,
  },
  serverPillActive: {
    backgroundColor: LOKLOK.accent,
    borderColor: LOKLOK.accentBright,
  },
  serverPillText: {
    color: LOKLOK.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },
  serverPillTextActive: {
    color: "#FFFFFF",
  },
  tokenBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  tokenTitle: {
    color: LOKLOK.text,
    fontSize: 12.5,
    fontWeight: "800",
  },
  tokenSub: {
    color: LOKLOK.textSecondary,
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
    backgroundColor: LOKLOK.surface,
    borderWidth: 1,
    borderColor: LOKLOK.accentBorder,
    paddingVertical: 12,
  },
  externalActionText: {
    color: LOKLOK.accentBright,
    fontSize: 13,
    fontWeight: "800",
  },
});
