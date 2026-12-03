import type { Express, Request, Response } from "express";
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
} from "../lib/nimewave-providers-registry";

if (typeof (globalThis as any).Buffer === "undefined") {
  (globalThis as any).Buffer = NodeBuffer;
}

const DEFAULT_PROVIDER = "movieBoxWeb";
const FALLBACK_PROVIDERS = [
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
const SEARCH_PROVIDERS = ["movieBoxWeb", "drive", "movies4u", "Joya9tv", "nimewave"] as const;
const PROVIDER_TIMEOUT_MS = 12_000;

let cachedServerContext: any = null;

function getServerProviderContext() {
  if (cachedServerContext) return cachedServerContext;
  cachedServerContext = {
    axios,
    Aes: null,
    commonHeaders: PROVIDER_COMMON_HEADERS,
    cheerio,
    openWebView: async (url: string) => {
      throw new Error(`Sumber membutuhkan verifikasi tambahan (${url}).`);
    },
  };
  return cachedServerContext;
}

function getEnabledProviders(): ProviderManifestItem[] {
  return PROVIDER_MANIFEST.filter(
    (item) => !item.disabled && Boolean(PROVIDER_REGISTRY[item.value]),
  ).sort((a, b) => {
    if (a.value === DEFAULT_PROVIDER) return -1;
    if (b.value === DEFAULT_PROVIDER) return 1;
    return 0;
  });
}

function resolveBundle(providerValue?: string): { value: string; bundle: ProviderModuleBundle } {
  const target = providerValue?.trim() || DEFAULT_PROVIDER;
  const bundle = PROVIDER_REGISTRY[target] ?? PROVIDER_REGISTRY[DEFAULT_PROVIDER];
  if (!bundle) {
    throw new Error(`Provider "${target}" tidak ditemukan.`);
  }
  return {
    value: PROVIDER_REGISTRY[target] ? target : DEFAULT_PROVIDER,
    bundle,
  };
}

function withTimeout<T>(promise: Promise<T>, ms = PROVIDER_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Request ke sumber timeout.")), ms);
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

function cleanTitle(title: string): string {
  return String(title || "")
    .replace(/\s+/g, " ")
    .replace(/^Download\s+/i, "")
    .trim();
}

function normalizeTitleKey(title: string): string {
  return cleanTitle(title)
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripTags(input: string): string {
  return String(input || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizePosts(rows: any[], providerValue: string) {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((item) => item && item.link)
    .map((item) => ({
      title: cleanTitle(item.title),
      link: String(item.link),
      image: String(item.image || ""),
      provider: String(item.provider || providerValue),
    }));
}

async function fetchPostsSingle(providerValue: string, filter: string, page: number) {
  const { value, bundle } = resolveBundle(providerValue);
  const controller = new AbortController();
  const rows = await withTimeout(
    bundle.posts.getPosts({
      filter,
      page,
      providerValue: value,
      signal: controller.signal,
      providerContext: getServerProviderContext(),
    }),
  );
  return { posts: normalizePosts(rows, value), providerUsed: value };
}

function normalizeMetaPayload(raw: any) {
  return {
    title: cleanTitle(raw?.title || "Judul Tidak Diketahui"),
    image: String(raw?.image || raw?.poster || ""),
    poster: raw?.poster ? String(raw.poster) : undefined,
    logo: raw?.logo ? String(raw.logo) : undefined,
    synopsis: stripTags(raw?.synopsis || "Sinopsis belum tersedia."),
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

function hasIndonesianSubtitleTrack(subtitles: any): boolean {
  if (!Array.isArray(subtitles)) return false;
  return subtitles.some((s) => {
    const raw = `${s?.language ?? ""} ${s?.lang ?? ""} ${s?.title ?? ""} ${s?.label ?? ""}`.toLowerCase();
    return /\b(id|in|in_id|in-id|ind|indo|indonesia|indonesian)\b|indones/.test(raw);
  });
}

function normalizeStreamsPayload(rows: any[]) {
  if (!Array.isArray(rows)) return [];
  const mapped = rows
    .filter((s) => s && s.link)
    .map((s) => ({
      server: String(s.server || "Server Utama"),
      link: String(s.link),
      type: String(s.type || "mp4"),
      quality: s.quality ? String(s.quality) : undefined,
      subtitles: Array.isArray(s.subtitles) ? s.subtitles : undefined,
      headers: s.headers && typeof s.headers === "object" ? s.headers : undefined,
    }));
  return mapped.sort((a, b) => Number(hasIndonesianSubtitleTrack(b.subtitles)) - Number(hasIndonesianSubtitleTrack(a.subtitles)));
}

async function findFallbackMetaLink(providerValue: string, title: string): Promise<string | null> {
  const cleanQuery = normalizeTitleKey(title);
  if (!cleanQuery) return null;
  const { value, bundle } = resolveBundle(providerValue);
  const controller = new AbortController();
  const rows = await withTimeout(
    bundle.posts.getSearchPosts({
      searchQuery: cleanQuery.split(" ").slice(0, 4).join(" "),
      page: 1,
      providerValue: value,
      signal: controller.signal,
      providerContext: getServerProviderContext(),
    }),
    8_000,
  );
  const normalized = normalizePosts(rows, value);
  if (normalized.length === 0) return null;
  const exact = normalized.find((r) => normalizeTitleKey(r.title).includes(cleanQuery.slice(0, 12)));
  return (exact ?? normalized[0]).link;
}

export function registerFilmProviderRoutes(app: Express) {
  app.get("/api/film-providers/list", (_req: Request, res: Response) => {
    const providers = getEnabledProviders().map((item) => {
      const cat = PROVIDER_REGISTRY[item.value]?.catalog;
      return {
        ...item,
        catalog: (Array.isArray(cat?.catalog) ? cat.catalog : []) as ProviderCatalogEntry[],
        genres: (Array.isArray(cat?.genres) ? cat.genres : []) as ProviderCatalogEntry[],
      };
    });
    res.json({ defaultProvider: DEFAULT_PROVIDER, providers });
  });

  app.get("/api/film-providers/posts", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const filter = typeof req.query.filter === "string" ? req.query.filter : "";
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    const allowFallback = req.query.fallback === "1";

    if (!allowFallback) {
      try {
        const result = await fetchPostsSingle(requested, filter, page);
        res.json(result);
      } catch (err: any) {
        res.status(502).json({ error: err?.message || "Gagal memuat katalog film." });
      }
      return;
    }

    const candidates = [requested, ...FALLBACK_PROVIDERS.filter((p) => p !== requested)];
    let lastErr: any = null;
    for (const candidate of candidates) {
      try {
        const cat = PROVIDER_REGISTRY[candidate]?.catalog?.catalog;
        const candidateFilter = candidate === requested ? filter : (cat?.[0]?.filter ?? "");
        const result = await fetchPostsSingle(candidate, candidateFilter, page);
        if (result.posts.length > 0) {
          res.json(result);
          return;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    res.status(502).json({
      error: lastErr?.message || "Seluruh sumber film sedang tidak merespons.",
    });
  });

  app.get("/api/film-providers/search", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    if (!q) {
      res.json({ posts: [], providerUsed: requested });
      return;
    }
    try {
      const { value, bundle } = resolveBundle(requested);
      const controller = new AbortController();
      const rows = await withTimeout(
        bundle.posts.getSearchPosts({
          searchQuery: q,
          page,
          providerValue: value,
          signal: controller.signal,
          providerContext: getServerProviderContext(),
        }),
      );
      res.json({ posts: normalizePosts(rows, value), providerUsed: value });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || "Pencarian film gagal." });
    }
  });

  // Pencarian terpadu lintas-provider secara paralel (sumber tersembunyi di belakang layar)
  app.get("/api/film-providers/search-all", async (req: Request, res: Response) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const page = Math.max(1, Number(req.query.page || 1) || 1);
    if (!q) {
      res.json({ posts: [] });
      return;
    }
    const settled = await Promise.allSettled(
      SEARCH_PROVIDERS.map(async (providerValue) => {
        const { bundle } = resolveBundle(providerValue);
        const controller = new AbortController();
        const rows = await withTimeout(
          bundle.posts.getSearchPosts({
            searchQuery: q,
            page,
            providerValue,
            signal: controller.signal,
            providerContext: getServerProviderContext(),
          }),
          9_000,
        );
        return normalizePosts(rows, providerValue);
      }),
    );

    const seen = new Set<string>();
    const combined: any[] = [];
    for (const item of settled) {
      if (item.status !== "fulfilled") continue;
      for (const post of item.value) {
        const key = normalizeTitleKey(post.title) || post.link;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        combined.push(post);
      }
    }
    res.json({ posts: combined });
  });

  app.get("/api/film-providers/meta", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const link = typeof req.query.link === "string" ? req.query.link.trim() : "";
    const titleHint = typeof req.query.title === "string" ? req.query.title.trim() : "";
    const allowFallback = req.query.fallback === "1";

    if (!link) {
      res.status(400).json({ error: "Parameter link wajib diisi." });
      return;
    }

    const tryProviderMeta = async (prov: string, targetLink: string) => {
      const { value, bundle } = resolveBundle(prov);
      const raw = await withTimeout(
        bundle.meta.getMeta({
          link: targetLink,
          provider: value,
          providerContext: getServerProviderContext(),
        }),
      );
      const normalized = normalizeMetaPayload(raw);
      return { meta: normalized, providerUsed: value };
    };

    try {
      const primary = await tryProviderMeta(requested, link);
      if (primary.meta.linkList.length > 0 || !allowFallback || !titleHint) {
        res.json(primary);
        return;
      }
    } catch (err: any) {
      if (!allowFallback || !titleHint) {
        res.status(502).json({ error: err?.message || "Gagal memuat detail tayangan." });
        return;
      }
    }

    // Automatic fallback across providers when primary metadata is empty or failed
    for (const candidate of FALLBACK_PROVIDERS) {
      if (candidate === requested) continue;
      try {
        const fallbackLink = await findFallbackMetaLink(candidate, titleHint);
        if (!fallbackLink) continue;
        const resolved = await tryProviderMeta(candidate, fallbackLink);
        if (resolved.meta.linkList.length > 0) {
          res.json(resolved);
          return;
        }
      } catch {}
    }

    res.status(502).json({ error: "Detail tayangan tidak tersedia saat ini." });
  });

  app.get("/api/film-providers/episodes", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const url = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!url) {
      res.status(400).json({ error: "Parameter url wajib diisi." });
      return;
    }
    try {
      const { bundle } = resolveBundle(requested);
      if (!bundle.episodes?.getEpisodes) {
        res.json({ episodes: [] });
        return;
      }
      const rows = await withTimeout(
        bundle.episodes.getEpisodes({
          url,
          providerContext: getServerProviderContext(),
        }),
      );
      const episodes = Array.isArray(rows)
        ? rows
            .filter((ep) => ep && ep.link)
            .map((ep) => ({
              title: String(ep.title || "Episode"),
              link: String(ep.link),
              description: ep.description ? stripTags(ep.description) : undefined,
              image: ep.image ? String(ep.image) : undefined,
            }))
        : [];
      res.json({ episodes });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || "Gagal memuat daftar episode." });
    }
  });

  app.get("/api/film-providers/stream", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const link = typeof req.query.link === "string" ? req.query.link.trim() : "";
    const type = typeof req.query.type === "string" ? req.query.type.trim() : "movie";
    if (!link) {
      res.status(400).json({ error: "Parameter link wajib diisi." });
      return;
    }
    try {
      const { bundle } = resolveBundle(requested);
      const controller = new AbortController();
      const rows = await withTimeout(
        bundle.stream.getStream({
          link,
          type: type || "movie",
          signal: controller.signal,
          providerContext: getServerProviderContext(),
        }),
      );
      res.json({ streams: normalizeStreamsPayload(rows) });
    } catch (err: any) {
      res.status(502).json({ error: err?.message || "Gagal mengambil tautan stream." });
    }
  });

  // Auto-resolve stream dengan rotasi provider otomatis di belakang layar
  app.get("/api/film-providers/resolve-streams", async (req: Request, res: Response) => {
    const requested = typeof req.query.provider === "string" ? req.query.provider.trim() : DEFAULT_PROVIDER;
    const link = typeof req.query.link === "string" ? req.query.link.trim() : "";
    const title = typeof req.query.title === "string" ? req.query.title.trim() : "";
    const type = typeof req.query.type === "string" ? req.query.type.trim() : "movie";
    const excludeRaw = typeof req.query.exclude === "string" ? req.query.exclude : "";
    const excluded = new Set(
      excludeRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );

    if (link && !excluded.has(requested)) {
      try {
        const { value, bundle } = resolveBundle(requested);
        const controller = new AbortController();
        const rows = await withTimeout(
          bundle.stream.getStream({
            link,
            type: type || "movie",
            signal: controller.signal,
            providerContext: getServerProviderContext(),
          }),
        );
        const streams = normalizeStreamsPayload(rows);
        if (streams.length > 0) {
          res.json({ streams, providerUsed: value });
          return;
        }
      } catch {}
    }

    if (title) {
      for (const candidate of FALLBACK_PROVIDERS) {
        if (candidate === requested || excluded.has(candidate)) continue;
        try {
          const fallbackPostLink = await findFallbackMetaLink(candidate, title);
          if (!fallbackPostLink) continue;
          const { bundle } = resolveBundle(candidate);
          const rawMeta = await withTimeout(
            bundle.meta.getMeta({
              link: fallbackPostLink,
              provider: candidate,
              providerContext: getServerProviderContext(),
            }),
            9_000,
          );
          const meta = normalizeMetaPayload(rawMeta);
          const firstDirect = meta.linkList.find((g: any) => Array.isArray(g.directLinks) && g.directLinks.length > 0)?.directLinks?.[0];
          if (!firstDirect?.link) continue;
          const controller = new AbortController();
          const rows = await withTimeout(
            bundle.stream.getStream({
              link: firstDirect.link,
              type: firstDirect.type || meta.type || type || "movie",
              signal: controller.signal,
              providerContext: getServerProviderContext(),
            }),
            10_000,
          );
          const streams = normalizeStreamsPayload(rows);
          if (streams.length > 0) {
            res.json({ streams, providerUsed: candidate });
            return;
          }
        } catch {}
      }
    }

    res.status(502).json({ error: "Tidak ada sumber video yang tersedia untuk judul ini." });
  });

  app.get("/api/film-providers/subtitle", async (req: Request, res: Response) => {
    const targetUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    const referer = typeof req.query.referer === "string" ? req.query.referer.trim() : "";
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      res.status(400).json({ error: "URL subtitle tidak valid." });
      return;
    }
    try {
      const headers: Record<string, string> = {
        Accept: "text/vtt, application/x-subrip, text/plain, */*",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      };
      if (referer) headers.Referer = referer;
      const upstream = await withTimeout(fetch(targetUrl, { headers }), 10_000);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `HTTP ${upstream.status}` });
        return;
      }
      const text = await upstream.text();
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.send(text);
    } catch (err: any) {
      res.status(502).json({ error: err?.message || "Gagal mengunduh subtitle." });
    }
  });
}
