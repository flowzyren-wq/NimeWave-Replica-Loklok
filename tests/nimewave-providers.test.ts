import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { memoryStorage } = vi.hoisted(() => ({
  memoryStorage: new Map<string, string>(),
}));

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => memoryStorage.get(key) ?? null),
    setItem: vi.fn(async (key: string, val: string) => {
      memoryStorage.set(key, val);
    }),
    removeItem: vi.fn(async (key: string) => {
      memoryStorage.delete(key);
    }),
  },
}));

import {
  DEFAULT_FILM_PROVIDER,
  fetchFilmStreamsWithFallback,
  getActiveFilmProvider,
  getEnabledFilmProviders,
  getFilmProviderCatalog,
  getFilmProviderContext,
  getFilmProviderMeta,
  normalizeFilmTitleKey,
  searchUnifiedFilms,
  setActiveFilmProvider,
} from "../lib/nimewave-providers";
import { PROVIDER_REGISTRY } from "../lib/nimewave-providers-registry";

const ROOT = path.resolve(__dirname, "..");

describe("NimeWave Film Providers & Home Top Bar Cleanup", () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it("menghapus app icon (nimewave-logo.png) dari top navigation bar beranda", () => {
    const homeSource = fs.readFileSync(
      path.join(ROOT, "app/(tabs)/index.tsx"),
      "utf8",
    );
    expect(homeSource).not.toContain("nimewave-logo.png");
    expect(homeSource).not.toContain("brandLogoContainer");
    expect(homeSource).not.toContain("brandLogoImg");
    expect(homeSource).not.toContain('router.push("/providers" as never)');
    expect(homeSource).not.toContain("filmCatalog");
    expect(homeSource).not.toContain("Film &amp; Series");
    expect(homeSource).toContain('pathname: "/search"');
  });

  it("me-rename paket providers dari ValoraFilm menjadi NimeWave", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(ROOT, "nimewave-providers/package.json"), "utf8"),
    );
    expect(String(pkg.name).toLowerCase()).toContain("nimewave");

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, "nimewave-providers/manifest.json"), "utf8"),
    );
    const first = manifest[0];
    expect(first.display_name).toBe("NimeWave");
    expect(first.value).toBe("nimewave");
    expect(first.disabled).toBe(false);

    const manifestRaw = JSON.stringify(manifest);
    expect(manifestRaw.toLowerCase()).not.toContain("valorafilm");

    const urlsRaw = fs.readFileSync(
      path.join(ROOT, "nimewave-providers/urls.json"),
      "utf8",
    );
    const urls = JSON.parse(urlsRaw);
    expect(urls.nimewave).toBeTruthy();
    expect(urls.valorafilm).toBeUndefined();

    expect(
      fs.existsSync(path.join(ROOT, "nimewave-providers/providers/nimewave/posts.ts")),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(ROOT, "nimewave-providers/providers/valorafilm")),
    ).toBe(false);

    for (const file of ["catalog.js", "posts.js", "meta.js", "stream.js", "episodes.js"]) {
      const builtPath = path.join(ROOT, "nimewave-providers/dist/nimewave", file);
      expect(fs.existsSync(builtPath)).toBe(true);
    }
  });

  it("memuat seluruh 22 provider aktif dengan nimewave sebagai default & fungsi lengkap", async () => {
    const enabled = getEnabledFilmProviders();
    expect(enabled.length).toBe(22);
    expect(enabled[0].value).toBe(DEFAULT_FILM_PROVIDER);
    expect(enabled[0].display_name).toBe("NimeWave");

    for (const item of enabled) {
      const mod = PROVIDER_REGISTRY[item.value];
      expect(mod).toBeDefined();
      expect(typeof mod.posts.getPosts).toBe("function");
      expect(typeof mod.posts.getSearchPosts).toBe("function");
      expect(typeof mod.meta.getMeta).toBe("function");
      expect(typeof mod.stream.getStream).toBe("function");
      const normalizedCat = getFilmProviderCatalog(item.value);
      expect(Array.isArray(normalizedCat.catalog)).toBe(true);
      expect(Array.isArray(normalizedCat.genres)).toBe(true);
    }

    expect(typeof PROVIDER_REGISTRY.nimewave.episodes?.getEpisodes).toBe("function");

    const { catalog, genres } = getFilmProviderCatalog("nimewave");
    expect(catalog.length).toBeGreaterThan(0);
    expect(genres.length).toBeGreaterThan(0);

    expect(await getActiveFilmProvider()).toBe("nimewave");
    await setActiveFilmProvider("drive");
    expect(await getActiveFilmProvider()).toBe("drive");
    expect(getFilmProviderMeta("drive").value).toBe("drive");
  });

  it("menyediakan cheerio/slim bebas built-in Node di providerContext", () => {
    const ctx = getFilmProviderContext();
    expect(typeof ctx.axios).toBe("function");
    expect(typeof ctx.cheerio?.load).toBe("function");
    const $ = ctx.cheerio.load("<div class='post-title'>NimeWave Film</div>");
    expect($(".post-title").text()).toBe("NimeWave Film");
  });

  it("menyatukan pencarian anime + film, menyembunyikan pemilih provider & subtitle manual, dan memakai detail anime seragam", () => {
    expect(fs.existsSync(path.join(ROOT, "app/providers/index.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, "app/providers/detail.tsx"))).toBe(false);

    const layoutSource = fs.readFileSync(path.join(ROOT, "app/_layout.tsx"), "utf8");
    expect(layoutSource).not.toContain('name="providers/index"');
    expect(layoutSource).not.toContain('name="providers/detail"');
    expect(layoutSource).toContain('name="providers/watch"');

    const settingsSource = fs.readFileSync(path.join(ROOT, "app/settings.tsx"), "utf8");
    expect(settingsSource).not.toContain('router.push("/providers" as never)');
    expect(settingsSource).not.toContain("showSubLangModal");
    expect(settingsSource).not.toContain("Subtitle & Bahasa");

    const searchSource = fs.readFileSync(path.join(ROOT, "app/search.tsx"), "utf8");
    expect(searchSource).toContain("searchUnifiedFilms");
    expect(searchSource).toContain("getAnimePage");
    expect(searchSource).not.toContain("isFilmBrowseMode");

    const animeDetailSource = fs.readFileSync(path.join(ROOT, "app/anime/[id].tsx"), "utf8");
    expect(animeDetailSource).toContain("isFilmMode");
    expect(animeDetailSource).toContain("fetchFilmMetaWithFallback");

    const watchSource = fs.readFileSync(path.join(ROOT, "app/providers/watch.tsx"), "utf8");
    expect(watchSource).not.toContain("Pilih Server Stream");
    expect(watchSource).toContain("fetchFilmStreamsWithFallback");
    expect(watchSource).toContain("findIndonesianSubtitleTrack");
    expect(watchSource).toContain("<SubtitleRenderer");

    const watchAnimeSource = fs.readFileSync(path.join(ROOT, "app/watch/[id].tsx"), "utf8");
    expect(watchAnimeSource).not.toContain('activePanel === "subtitles"');
    expect(watchAnimeSource).toContain("findIndonesianSubtitleTrack");
  });

  it("melakukan rotasi otomatis ke provider cadangan saat provider utama gagal saat Play", async () => {
    const nimewaveMod = PROVIDER_REGISTRY.nimewave;
    const movieBoxWebMod = PROVIDER_REGISTRY.movieBoxWeb;
    const driveMod = PROVIDER_REGISTRY.drive;

    const origNimewaveStream = nimewaveMod.stream.getStream;
    const origMovieBoxSearch = movieBoxWebMod.posts.getSearchPosts;
    const origDriveSearch = driveMod.posts.getSearchPosts;
    const origDriveMeta = driveMod.meta.getMeta;
    const origDriveStream = driveMod.stream.getStream;

    nimewaveMod.stream.getStream = vi.fn(async () => {
      throw new Error("Primary provider down");
    });
    movieBoxWebMod.posts.getSearchPosts = vi.fn(async () => []);
    driveMod.posts.getSearchPosts = vi.fn(async () => [
      { title: "Dark (2017)", link: "/dark-drive", image: "https://img.example/dark.jpg" },
    ]);
    driveMod.meta.getMeta = vi.fn(async () => ({
      title: "Dark",
      image: "https://img.example/dark.jpg",
      synopsis: "Time travel mystery.",
      imdbId: "tt5753856",
      type: "series",
      linkList: [
        {
          title: "Season 1",
          directLinks: [{ title: "Play", link: "/play-dark-s1", type: "series" }],
        },
      ],
    }));
    driveMod.stream.getStream = vi.fn(async () => [
      { server: "Drive Fast", link: "https://cdn.example/dark-1080p.mp4", type: "mp4", quality: "1080" },
    ]);

    try {
      const result = await fetchFilmStreamsWithFallback({
        providerValue: "nimewave",
        link: "/broken-primary-link",
        title: "Dark",
        type: "series",
      });
      expect(result.providerUsed).toBe("drive");
      expect(result.streams).toHaveLength(1);
      expect(result.streams[0].link).toBe("https://cdn.example/dark-1080p.mp4");
    } finally {
      nimewaveMod.stream.getStream = origNimewaveStream;
      movieBoxWebMod.posts.getSearchPosts = origMovieBoxSearch;
      driveMod.posts.getSearchPosts = origDriveSearch;
      driveMod.meta.getMeta = origDriveMeta;
      driveMod.stream.getStream = origDriveStream;
    }
  });

  it("menggabungkan dan mendeduplikasi hasil searchUnifiedFilms lintas provider", async () => {
    const driveMod = PROVIDER_REGISTRY.drive;
    const movies4uMod = PROVIDER_REGISTRY.movies4u;
    const movieBoxWebMod = PROVIDER_REGISTRY.movieBoxWeb;
    const joyaMod = PROVIDER_REGISTRY.Joya9tv;
    const nimewaveMod = PROVIDER_REGISTRY.nimewave;

    const orig = {
      drive: driveMod.posts.getSearchPosts,
      movies4u: movies4uMod.posts.getSearchPosts,
      movieBoxWeb: movieBoxWebMod.posts.getSearchPosts,
      joya: joyaMod.posts.getSearchPosts,
      nimewave: nimewaveMod.posts.getSearchPosts,
    };

    driveMod.posts.getSearchPosts = vi.fn(async () => [
      { title: "Download Inception (2010)", link: "/d-inception", image: "https://img/1.jpg" },
    ]);
    movies4uMod.posts.getSearchPosts = vi.fn(async () => [
      { title: "Inception (2010) Dual Audio", link: "/m-inception", image: "https://img/2.jpg" },
      { title: "Interstellar (2014)", link: "/m-interstellar", image: "https://img/3.jpg" },
    ]);
    movieBoxWebMod.posts.getSearchPosts = vi.fn(async () => {
      throw new Error("timeout");
    });
    joyaMod.posts.getSearchPosts = vi.fn(async () => []);
    nimewaveMod.posts.getSearchPosts = vi.fn(async () => []);

    try {
      expect(normalizeFilmTitleKey("Download Inception (2010)")).toBe("inception");
      const results = await searchUnifiedFilms({ searchQuery: "Inception" });
      expect(results.map((r) => r.title)).toEqual([
        "Inception (2010)",
        "Interstellar (2014)",
      ]);
    } finally {
      driveMod.posts.getSearchPosts = orig.drive;
      movies4uMod.posts.getSearchPosts = orig.movies4u;
      movieBoxWebMod.posts.getSearchPosts = orig.movieBoxWeb;
      joyaMod.posts.getSearchPosts = orig.joya;
      nimewaveMod.posts.getSearchPosts = orig.nimewave;
    }
  });
});
