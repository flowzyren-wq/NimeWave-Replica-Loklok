import AsyncStorage from "@react-native-async-storage/async-storage";
import axios from "axios";
import { Buffer as NodeBuffer } from "buffer";
import * as cheerio from "cheerio/slim";
import {
  PROVIDER_COMMON_HEADERS,
  PROVIDER_MANIFEST,
  PROVIDER_REGISTRY,
  type ProviderCatalogEntry,
  type ProviderManifestItem,
  type ProviderModuleBundle,
} from "@/lib/nimewave-providers-registry";

if (typeof (globalThis as any).Buffer === "undefined") {
  (globalThis as any).Buffer = NodeBuffer;
}

export const DEFAULT_FILM_PROVIDER = "nimewave";
export const FALLBACK_FILM_PROVIDERS = [
  "movieBoxWeb",
  "drive",
  "movies4u",
  "uhd",
  "hdhub4u",
  "mod",
  "topmovies",
  "Joya9tv",
  "torrentio",
  "nimewave",
] as const;
const SEARCH_FILM_PROVIDERS = ["movieBoxWeb", "drive", "movies4u", "Joya9tv", "nimewave"] as const;
const ACTIVE_PROVIDER_STORAGE_KEY = "nimewave.film.active_provider";
const PROVIDER_REQUEST_TIMEOUT_MS = 12_000;

function isWebBrowser(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof document !== "undefined" &&
    typeof window.location?.hostname === "string" &&
    window.location.hostname.length > 0
  );
}

function getFilmProxyBaseUrl(): string | null {
  if (!isWebBrowser()) return null;
  const configured = process.env.EXPO_PUBLIC_FILM_API_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const hostname = window.location.hostname;
  const protocol = window.location.protocol === "https:" ? "https:" : "http:";
  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(hostname)
  ) {
    return `${protocol}//${hostname}:3000/api/film-providers`;
  }
  return `${window.location.origin}/api/film-providers`;
}

async function fetchFilmProxyJson<T>(
  endpoint: string,
  query: Record<string, string | number | undefined>,
  signal?: AbortSignal,
): Promise<T | null> {
  const base = getFilmProxyBaseUrl();
  if (!base) return null;

  const qs = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null) qs.set(k, String(v));
  });
  const url = `${base}/${endpoint}?${qs.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_REQUEST_TIMEOUT_MS);

  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      if (payload?.error) throw new Error(payload.error);
      return null;
    }
    return (await res.json()) as T;
  } catch (err: any) {
    if (signal?.aborted) throw err;
    if (err?.message && !String(err.message).includes("Failed to fetch")) {
      throw err;
    }
    return null;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

function withTimeout<T>(promise: Promise<T>, ms = PROVIDER_REQUEST_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Request ke provider terlalu lama.")), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export interface FilmPost {
  title: string;
  link: string;
  image: string;
  provider: string;
}

export interface FilmDirectLink {
  title: string;
  link: string;
  type?: "movie" | "series";
  description?: string;
  image?: string;
}

export interface FilmLinkGroup {
  title: string;
  quality?: string;
  episodesLink?: string;
  directLinks?: FilmDirectLink[];
}

export interface FilmMeta {
  title: string;
  image: string;
  poster?: string;
  logo?: string;
  synopsis: string;
  imdbId: string;
  tmdbId?: string;
  type: string;
  tags?: string[];
  cast?: string[];
  rating?: string;
  linkList: FilmLinkGroup[];
  webUrl?: string;
}

export interface FilmEpisodeLink {
  title: string;
  link: string;
  description?: string;
  image?: string;
}

export interface FilmTextTrack {
  title: string;
  language: string;
  type: "application/x-subrip" | "application/ttml+xml" | "text/vtt";
  uri: string;
}

export interface FilmStream {
  server: string;
  link: string;
  type: string;
  quality?: string;
  subtitles?: FilmTextTrack[];
  headers?: Record<string, string>;
}

let cachedContext: any = null;

/**
 * Membuat ProviderContext yang aman untuk React Native (Android/iOS) dan Web.
 * Menggunakan `cheerio/slim` agar bebas modul internal Node.js.
 */
export function getFilmProviderContext() {
  if (cachedContext) return cachedContext;
  cachedContext = {
    axios,
    Aes: null,
    commonHeaders: PROVIDER_COMMON_HEADERS,
    cheerio,
    openWebView: async (url: string) => {
      throw new Error(
        `Server meminta verifikasi browser untuk mengakses sumber (${url}). Silakan pilih provider NimeWave lainnya.`,
      );
    },
  };
  return cachedContext;
}

export function getEnabledFilmProviders(): ProviderManifestItem[] {
  const enabled = PROVIDER_MANIFEST.filter(
    (item) => !item.disabled && Boolean(PROVIDER_REGISTRY[item.value]),
  );
  return enabled.sort((a, b) => {
    if (a.value === DEFAULT_FILM_PROVIDER) return -1;
    if (b.value === DEFAULT_FILM_PROVIDER) return 1;
    return 0;
  });
}

export function getFilmProviderMeta(providerValue?: string): ProviderManifestItem {
  const target = providerValue?.trim() || DEFAULT_FILM_PROVIDER;
  return (
    getEnabledFilmProviders().find((item) => item.value === target) ??
    getEnabledFilmProviders()[0] ?? {
      display_name: "NimeWave",
      value: DEFAULT_FILM_PROVIDER,
      version: "2.27",
      icon: "",
      type: "global",
      disabled: false,
    }
  );
}

function getProviderBundle(providerValue?: string): {
  value: string;
  bundle: ProviderModuleBundle;
} {
  const meta = getFilmProviderMeta(providerValue);
  const bundle = PROVIDER_REGISTRY[meta.value] ?? PROVIDER_REGISTRY[DEFAULT_FILM_PROVIDER];
  if (!bundle) {
    throw new Error(`Provider film "${meta.value}" tidak tersedia.`);
  }
  return { value: meta.value, bundle };
}

export async function getActiveFilmProvider(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(ACTIVE_PROVIDER_STORAGE_KEY);
    if (saved && PROVIDER_REGISTRY[saved]) {
      return saved;
    }
  } catch {}
  return DEFAULT_FILM_PROVIDER;
}

export async function setActiveFilmProvider(providerValue: string): Promise<string> {
  const meta = getFilmProviderMeta(providerValue);
  try {
    await AsyncStorage.setItem(ACTIVE_PROVIDER_STORAGE_KEY, meta.value);
  } catch {}
  return meta.value;
}

export function getFilmProviderCatalog(providerValue?: string): {
  catalog: ProviderCatalogEntry[];
  genres: ProviderCatalogEntry[];
} {
  const { bundle } = getProviderBundle(providerValue);
  return {
    catalog: Array.isArray(bundle.catalog?.catalog) ? bundle.catalog.catalog : [],
    genres: Array.isArray(bundle.catalog?.genres) ? bundle.catalog.genres : [],
  };
}

export async function fetchFilmPosts(params: {
  providerValue?: string;
  filter?: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<FilmPost[]> {
  const { value, bundle } = getProviderBundle(params.providerValue);
  const proxyData = await fetchFilmProxyJson<{ posts?: FilmPost[] }>(
    "posts",
    { provider: value, filter: params.filter ?? "", page: params.page ?? 1 },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.posts)) {
    return proxyData.posts;
  }

  const controller = new AbortController();
  const rows = await withTimeout(
    bundle.posts.getPosts({
      filter: params.filter ?? "",
      page: params.page ?? 1,
      providerValue: value,
      signal: params.signal ?? controller.signal,
      providerContext: getFilmProviderContext(),
    }),
  );
  return Array.isArray(rows)
    ? rows
        .filter((item) => item && item.link)
        .map((item) => ({
          title: cleanFilmTitle(item.title),
          link: String(item.link),
          image: String(item.image || ""),
          provider: String(item.provider || value),
        }))
    : [];
}

export async function fetchFilmPostsWithFallback(params: {
  providerValue?: string;
  filter?: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<{ posts: FilmPost[]; providerUsed: string }> {
  const requested = params.providerValue?.trim() || DEFAULT_FILM_PROVIDER;
  const proxyData = await fetchFilmProxyJson<{ posts?: FilmPost[]; providerUsed?: string }>(
    "posts",
    {
      provider: requested,
      filter: params.filter ?? "",
      page: params.page ?? 1,
      fallback: "1",
    },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.posts) && proxyData.posts.length > 0) {
    return {
      posts: proxyData.posts,
      providerUsed: proxyData.providerUsed || requested,
    };
  }

  const candidates = [requested, ...FALLBACK_FILM_PROVIDERS.filter((p) => p !== requested)];
  let lastError: unknown = null;

  for (const candidate of candidates) {
    if (params.signal?.aborted) break;
    try {
      const cat = getFilmProviderCatalog(candidate);
      const candidateFilter = candidate === requested ? (params.filter ?? "") : (cat.catalog[0]?.filter ?? "");
      const posts = await fetchFilmPosts({
        providerValue: candidate,
        filter: candidateFilter,
        page: params.page ?? 1,
        signal: params.signal,
      });
      if (posts.length > 0) {
        return { posts, providerUsed: candidate };
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (lastError) throw lastError;
  return { posts: [], providerUsed: requested };
}

export async function fetchHomeFilmCatalog(
  signal?: AbortSignal,
): Promise<{ posts: FilmPost[]; providerUsed: string }> {
  return fetchFilmPostsWithFallback({
    providerValue: DEFAULT_FILM_PROVIDER,
    filter: "",
    page: 1,
    signal,
  });
}

export async function searchFilmPosts(params: {
  providerValue?: string;
  searchQuery: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<FilmPost[]> {
  const { value, bundle } = getProviderBundle(params.providerValue);
  const proxyData = await fetchFilmProxyJson<{ posts?: FilmPost[] }>(
    "search",
    { provider: value, q: params.searchQuery, page: params.page ?? 1 },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.posts)) {
    return proxyData.posts;
  }

  const controller = new AbortController();
  const rows = await withTimeout(
    bundle.posts.getSearchPosts({
      searchQuery: params.searchQuery,
      page: params.page ?? 1,
      providerValue: value,
      signal: params.signal ?? controller.signal,
      providerContext: getFilmProviderContext(),
    }),
  );
  return Array.isArray(rows)
    ? rows
        .filter((item) => item && item.link)
        .map((item) => ({
          title: cleanFilmTitle(item.title),
          link: String(item.link),
          image: String(item.image || ""),
          provider: String(item.provider || value),
        }))
    : [];
}

export async function fetchFilmMeta(params: {
  providerValue?: string;
  link: string;
}): Promise<FilmMeta> {
  const { value, bundle } = getProviderBundle(params.providerValue);
  const proxyData = await fetchFilmProxyJson<{ meta?: FilmMeta }>(
    "meta",
    { provider: value, link: params.link },
  );
  if (proxyData?.meta) {
    return proxyData.meta;
  }

  const raw = await withTimeout(
    bundle.meta.getMeta({
      link: params.link,
      provider: value,
      providerContext: getFilmProviderContext(),
    }),
  );
  return {
    title: cleanFilmTitle(raw?.title || "Judul Tidak Diketahui"),
    image: String(raw?.image || raw?.poster || ""),
    poster: raw?.poster ? String(raw.poster) : undefined,
    logo: raw?.logo ? String(raw.logo) : undefined,
    synopsis: stripHtmlTags(raw?.synopsis || "Sinopsis belum tersedia."),
    imdbId: String(raw?.imdbId || ""),
    tmdbId: raw?.tmdbId ? String(raw.tmdbId) : undefined,
    type: String(raw?.type || "movie"),
    tags: Array.isArray(raw?.tags) ? raw.tags.map(String) : undefined,
    cast: Array.isArray(raw?.cast) ? raw.cast.map(String) : undefined,
    rating: raw?.rating ? String(raw.rating) : undefined,
    linkList: Array.isArray(raw?.linkList) ? raw.linkList : [],
    webUrl: raw?.webUrl ? String(raw.webUrl) : undefined,
  };
}

export async function fetchFilmEpisodes(params: {
  providerValue?: string;
  url: string;
}): Promise<FilmEpisodeLink[]> {
  const { value, bundle } = getProviderBundle(params.providerValue);
  const proxyData = await fetchFilmProxyJson<{ episodes?: FilmEpisodeLink[] }>(
    "episodes",
    { provider: value, url: params.url },
  );
  if (proxyData && Array.isArray(proxyData.episodes)) {
    return proxyData.episodes;
  }

  if (!bundle.episodes?.getEpisodes) {
    return [];
  }
  const rows = await withTimeout(
    bundle.episodes.getEpisodes({
      url: params.url,
      providerContext: getFilmProviderContext(),
    }),
  );
  return Array.isArray(rows)
    ? rows.filter((ep) => ep && ep.link).map((ep) => ({
        title: String(ep.title || "Episode"),
        link: String(ep.link),
        description: ep.description ? stripHtmlTags(ep.description) : undefined,
        image: ep.image ? String(ep.image) : undefined,
      }))
    : [];
}

function hasIndonesianStreamSubtitle(subtitles?: FilmTextTrack[]): boolean {
  if (!Array.isArray(subtitles)) return false;
  return subtitles.some((s) => {
    const raw = `${s?.language ?? ""} ${s?.title ?? ""}`.toLowerCase();
    return /\b(id|in|in_id|in-id|ind|indo|indonesia|indonesian)\b|indones/.test(raw);
  });
}

function prioritizeIndonesianStreams(streams: FilmStream[]): FilmStream[] {
  return [...streams].sort(
    (a, b) => Number(hasIndonesianStreamSubtitle(b.subtitles)) - Number(hasIndonesianStreamSubtitle(a.subtitles)),
  );
}

export async function fetchFilmSubtitleText(
  uri: string,
  headers?: Record<string, string>,
): Promise<string> {
  const base = getFilmProxyBaseUrl();
  if (base) {
    const qs = new URLSearchParams({ url: uri });
    if (headers?.Referer) qs.set("referer", headers.Referer);
    const proxyRes = await fetch(`${base}/subtitle?${qs.toString()}`);
    if (proxyRes.ok) {
      return await proxyRes.text();
    }
  }
  const directRes = await fetch(uri, headers ? { headers } : undefined);
  if (!directRes.ok) {
    throw new Error(`HTTP ${directRes.status}`);
  }
  return await directRes.text();
}

export async function fetchFilmStreams(params: {
  providerValue?: string;
  link: string;
  type?: string;
  signal?: AbortSignal;
}): Promise<FilmStream[]> {
  const { value, bundle } = getProviderBundle(params.providerValue);
  const proxyData = await fetchFilmProxyJson<{ streams?: FilmStream[] }>(
    "stream",
    { provider: value, link: params.link, type: params.type || "movie" },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.streams)) {
    return prioritizeIndonesianStreams(proxyData.streams);
  }

  const controller = new AbortController();
  const rows = await withTimeout(
    bundle.stream.getStream({
      link: params.link,
      type: params.type || "movie",
      signal: params.signal ?? controller.signal,
      providerContext: getFilmProviderContext(),
    }),
  );
  return Array.isArray(rows)
    ? prioritizeIndonesianStreams(
        rows.filter((s) => s && s.link).map((s) => ({
          server: String(s.server || "Server Utama"),
          link: String(s.link),
          type: String(s.type || "mp4"),
          quality: s.quality ? String(s.quality) : undefined,
          subtitles: Array.isArray(s.subtitles) ? s.subtitles : undefined,
          headers: s.headers && typeof s.headers === "object" ? s.headers : undefined,
        })),
      )
    : [];
}

export async function fetchFilmStreamsWithFallback(params: {
  providerValue?: string;
  link: string;
  title?: string;
  type?: string;
  excludeProviders?: string[];
  signal?: AbortSignal;
}): Promise<{ streams: FilmStream[]; providerUsed: string }> {
  const requested = params.providerValue?.trim() || DEFAULT_FILM_PROVIDER;
  const exclude = (params.excludeProviders ?? []).filter(Boolean);

  const proxyData = await fetchFilmProxyJson<{ streams?: FilmStream[]; providerUsed?: string }>(
    "resolve-streams",
    {
      provider: requested,
      link: params.link,
      title: params.title ?? "",
      type: params.type || "movie",
      exclude: exclude.join(","),
    },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.streams) && proxyData.streams.length > 0) {
    return {
      streams: proxyData.streams,
      providerUsed: proxyData.providerUsed || requested,
    };
  }

  const excludedSet = new Set(exclude);
  if (params.link && !excludedSet.has(requested)) {
    try {
      const primary = await fetchFilmStreams({
        providerValue: requested,
        link: params.link,
        type: params.type,
        signal: params.signal,
      });
      if (primary.length > 0) {
        return { streams: primary, providerUsed: requested };
      }
    } catch {}
  }

  const cleanTitleQuery = normalizeFilmTitleKey(params.title || "");
  if (cleanTitleQuery) {
    const queryWords = cleanTitleQuery.split(" ").slice(0, 4).join(" ");
    for (const candidate of FALLBACK_FILM_PROVIDERS) {
      if (params.signal?.aborted) break;
      if (candidate === requested || excludedSet.has(candidate)) continue;
      try {
        const hits = await searchFilmPosts({
          providerValue: candidate,
          searchQuery: queryWords,
          page: 1,
          signal: params.signal,
        });
        if (!hits.length) continue;
        const bestHit =
          hits.find((h) => normalizeFilmTitleKey(h.title).includes(cleanTitleQuery.slice(0, 12))) ??
          hits[0];
        const meta = await fetchFilmMeta({ providerValue: candidate, link: bestHit.link });
        const firstDirect = meta.linkList.find(
          (g) => Array.isArray(g.directLinks) && g.directLinks.length > 0,
        )?.directLinks?.[0];
        if (!firstDirect?.link) continue;
        const streams = await fetchFilmStreams({
          providerValue: candidate,
          link: firstDirect.link,
          type: firstDirect.type || meta.type || params.type || "movie",
          signal: params.signal,
        });
        if (streams.length > 0) {
          return { streams, providerUsed: candidate };
        }
      } catch {}
    }
  }

  throw new Error("Semua sumber video sedang tidak tersedia. Coba beberapa saat lagi.");
}

export async function searchUnifiedFilms(params: {
  searchQuery: string;
  page?: number;
  signal?: AbortSignal;
}): Promise<FilmPost[]> {
  const q = params.searchQuery.trim();
  if (!q) return [];

  const proxyData = await fetchFilmProxyJson<{ posts?: FilmPost[] }>(
    "search-all",
    { q, page: params.page ?? 1 },
    params.signal,
  );
  if (proxyData && Array.isArray(proxyData.posts)) {
    return proxyData.posts;
  }

  const settled = await Promise.allSettled(
    SEARCH_FILM_PROVIDERS.map((providerValue) =>
      searchFilmPosts({
        providerValue,
        searchQuery: q,
        page: params.page ?? 1,
        signal: params.signal,
      }),
    ),
  );
  const seen = new Set<string>();
  const combined: FilmPost[] = [];
  for (const res of settled) {
    if (res.status !== "fulfilled") continue;
    for (const post of res.value) {
      const key = normalizeFilmTitleKey(post.title) || post.link;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      combined.push(post);
    }
  }
  return combined;
}

export async function fetchFilmMetaWithFallback(params: {
  providerValue?: string;
  link: string;
  title?: string;
}): Promise<{ meta: FilmMeta; providerUsed: string }> {
  const requested = params.providerValue?.trim() || DEFAULT_FILM_PROVIDER;
  const proxyData = await fetchFilmProxyJson<{ meta?: FilmMeta; providerUsed?: string }>(
    "meta",
    {
      provider: requested,
      link: params.link,
      title: params.title ?? "",
      fallback: "1",
    },
  );
  if (proxyData?.meta) {
    return { meta: proxyData.meta, providerUsed: proxyData.providerUsed || requested };
  }

  try {
    const meta = await fetchFilmMeta({ providerValue: requested, link: params.link });
    if (meta.linkList.length > 0 || !params.title) {
      return { meta, providerUsed: requested };
    }
  } catch (err) {
    if (!params.title) throw err;
  }

  const cleanTitleQuery = normalizeFilmTitleKey(params.title || "");
  if (cleanTitleQuery) {
    const queryWords = cleanTitleQuery.split(" ").slice(0, 4).join(" ");
    for (const candidate of FALLBACK_FILM_PROVIDERS) {
      if (candidate === requested) continue;
      try {
        const hits = await searchFilmPosts({
          providerValue: candidate,
          searchQuery: queryWords,
          page: 1,
        });
        if (!hits.length) continue;
        const bestHit =
          hits.find((h) => normalizeFilmTitleKey(h.title).includes(cleanTitleQuery.slice(0, 12))) ??
          hits[0];
        const meta = await fetchFilmMeta({ providerValue: candidate, link: bestHit.link });
        if (meta.linkList.length > 0) {
          return { meta, providerUsed: candidate };
        }
      } catch {}
    }
  }

  throw new Error("Detail tayangan belum tersedia saat ini.");
}

export function normalizeFilmTitleKey(title: string): string {
  return cleanFilmTitle(title)
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(
      /\b(dual audio|multi audio|hindi|english|indonesian|dubbed|org|complete|full movie|web-dl|webdl|webrip|bluray|hdrip|hdtc|hevc|10bit|x264|x265|480p|720p|1080p|2160p|4k)\b/g,
      " ",
    )
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function cleanFilmTitle(title: string): string {
  return String(title || "")
    .replace(/\s+/g, " ")
    .replace(/^Download\s+/i, "")
    .trim();
}

export function stripHtmlTags(input: string): string {
  return String(input || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
