/* eslint-disable @typescript-eslint/no-require-imports */
export interface ProviderCatalogEntry {
  title: string;
  filter: string;
}

export interface ProviderManifestItem {
  display_name: string;
  value: string;
  version: string;
  icon: string;
  type: string;
  disabled?: boolean;
}

export interface ProviderModuleBundle {
  catalog: {
    catalog: ProviderCatalogEntry[];
    genres: ProviderCatalogEntry[];
  };
  posts: {
    getPosts: (args: any) => Promise<any[]>;
    getSearchPosts: (args: any) => Promise<any[]>;
  };
  meta: {
    getMeta: (args: any) => Promise<any>;
  };
  stream: {
    getStream: (args: any) => Promise<any[]>;
  };
  episodes?: {
    getEpisodes: (args: any) => Promise<any[]>;
  };
}

export const PROVIDER_MANIFEST: ProviderManifestItem[] = require("../nimewave-providers/manifest.json");
export const PROVIDER_COMMON_HEADERS: Record<string, string> =
  require("../nimewave-providers/dist/headers.js").headers ?? {};

/**
 * Registry statis agar Metro bundler (Android APK / iOS / Web)
 * dapat membundel seluruh provider aktif tanpa dynamic require.
 */
export const PROVIDER_REGISTRY: Record<string, ProviderModuleBundle> = {
  nimewave: {
    catalog: require("../nimewave-providers/dist/nimewave/catalog.js"),
    posts: require("../nimewave-providers/dist/nimewave/posts.js"),
    meta: require("../nimewave-providers/dist/nimewave/meta.js"),
    stream: require("../nimewave-providers/dist/nimewave/stream.js"),
    episodes: require("../nimewave-providers/dist/nimewave/episodes.js"),
  },
  drive: {
    catalog: require("../nimewave-providers/dist/drive/catalog.js"),
    posts: require("../nimewave-providers/dist/drive/posts.js"),
    meta: require("../nimewave-providers/dist/drive/meta.js"),
    stream: require("../nimewave-providers/dist/drive/stream.js"),
    episodes: require("../nimewave-providers/dist/drive/episodes.js"),
  },
  "4khdhub": {
    catalog: require("../nimewave-providers/dist/4khdhub/catalog.js"),
    posts: require("../nimewave-providers/dist/4khdhub/posts.js"),
    meta: require("../nimewave-providers/dist/4khdhub/meta.js"),
    stream: require("../nimewave-providers/dist/4khdhub/stream.js"),
  },
  "1cinevood": {
    catalog: require("../nimewave-providers/dist/1cinevood/catalog.js"),
    posts: require("../nimewave-providers/dist/1cinevood/posts.js"),
    meta: require("../nimewave-providers/dist/1cinevood/meta.js"),
    stream: require("../nimewave-providers/dist/1cinevood/stream.js"),
    episodes: require("../nimewave-providers/dist/1cinevood/episodes.js"),
  },
  world4u: {
    catalog: require("../nimewave-providers/dist/world4u/catalog.js"),
    posts: require("../nimewave-providers/dist/world4u/posts.js"),
    meta: require("../nimewave-providers/dist/world4u/meta.js"),
    stream: require("../nimewave-providers/dist/world4u/stream.js"),
    episodes: require("../nimewave-providers/dist/world4u/episodes.js"),
  },
  katmovies: {
    catalog: require("../nimewave-providers/dist/katmovies/catalog.js"),
    posts: require("../nimewave-providers/dist/katmovies/posts.js"),
    meta: require("../nimewave-providers/dist/katmovies/meta.js"),
    stream: require("../nimewave-providers/dist/katmovies/stream.js"),
    episodes: require("../nimewave-providers/dist/katmovies/episodes.js"),
  },
  mod: {
    catalog: require("../nimewave-providers/dist/mod/catalog.js"),
    posts: require("../nimewave-providers/dist/mod/posts.js"),
    meta: require("../nimewave-providers/dist/mod/meta.js"),
    stream: require("../nimewave-providers/dist/mod/stream.js"),
    episodes: require("../nimewave-providers/dist/mod/episodes.js"),
  },
  uhd: {
    catalog: require("../nimewave-providers/dist/uhd/catalog.js"),
    posts: require("../nimewave-providers/dist/uhd/posts.js"),
    meta: require("../nimewave-providers/dist/uhd/meta.js"),
    stream: require("../nimewave-providers/dist/uhd/stream.js"),
  },
  movieBoxWeb: {
    catalog: require("../nimewave-providers/dist/movieBoxWeb/catalog.js"),
    posts: require("../nimewave-providers/dist/movieBoxWeb/posts.js"),
    meta: require("../nimewave-providers/dist/movieBoxWeb/meta.js"),
    stream: require("../nimewave-providers/dist/movieBoxWeb/stream.js"),
    episodes: require("../nimewave-providers/dist/movieBoxWeb/episodes.js"),
  },
  gokuHD: {
    catalog: require("../nimewave-providers/dist/gokuHD/catalog.js"),
    posts: require("../nimewave-providers/dist/gokuHD/posts.js"),
    meta: require("../nimewave-providers/dist/gokuHD/meta.js"),
    stream: require("../nimewave-providers/dist/gokuHD/stream.js"),
    episodes: require("../nimewave-providers/dist/gokuHD/episodes.js"),
  },
  eonMovies: {
    catalog: require("../nimewave-providers/dist/eonMovies/catalog.js"),
    posts: require("../nimewave-providers/dist/eonMovies/posts.js"),
    meta: require("../nimewave-providers/dist/eonMovies/meta.js"),
    stream: require("../nimewave-providers/dist/eonMovies/stream.js"),
  },
  movies4u: {
    catalog: require("../nimewave-providers/dist/movies4u/catalog.js"),
    posts: require("../nimewave-providers/dist/movies4u/posts.js"),
    meta: require("../nimewave-providers/dist/movies4u/meta.js"),
    stream: require("../nimewave-providers/dist/movies4u/stream.js"),
  },
  kmMovies: {
    catalog: require("../nimewave-providers/dist/kmMovies/catalog.js"),
    posts: require("../nimewave-providers/dist/kmMovies/posts.js"),
    meta: require("../nimewave-providers/dist/kmMovies/meta.js"),
    stream: require("../nimewave-providers/dist/kmMovies/stream.js"),
    episodes: require("../nimewave-providers/dist/kmMovies/episodes.js"),
  },
  zeefliz: {
    catalog: require("../nimewave-providers/dist/zeefliz/catalog.js"),
    posts: require("../nimewave-providers/dist/zeefliz/posts.js"),
    meta: require("../nimewave-providers/dist/zeefliz/meta.js"),
    stream: require("../nimewave-providers/dist/zeefliz/stream.js"),
    episodes: require("../nimewave-providers/dist/zeefliz/episodes.js"),
  },
  hdhub4u: {
    catalog: require("../nimewave-providers/dist/hdhub4u/catalog.js"),
    posts: require("../nimewave-providers/dist/hdhub4u/posts.js"),
    meta: require("../nimewave-providers/dist/hdhub4u/meta.js"),
    stream: require("../nimewave-providers/dist/hdhub4u/stream.js"),
  },
  a111477: {
    catalog: require("../nimewave-providers/dist/a111477/catalog.js"),
    posts: require("../nimewave-providers/dist/a111477/posts.js"),
    meta: require("../nimewave-providers/dist/a111477/meta.js"),
    stream: require("../nimewave-providers/dist/a111477/stream.js"),
    episodes: require("../nimewave-providers/dist/a111477/episodes.js"),
  },
  moviezwap: {
    catalog: require("../nimewave-providers/dist/moviezwap/catalog.js"),
    posts: require("../nimewave-providers/dist/moviezwap/posts.js"),
    meta: require("../nimewave-providers/dist/moviezwap/meta.js"),
    stream: require("../nimewave-providers/dist/moviezwap/stream.js"),
    episodes: require("../nimewave-providers/dist/moviezwap/episodes.js"),
  },
  showbox: {
    catalog: require("../nimewave-providers/dist/showbox/catalog.js"),
    posts: require("../nimewave-providers/dist/showbox/posts.js"),
    meta: require("../nimewave-providers/dist/showbox/meta.js"),
    stream: require("../nimewave-providers/dist/showbox/stream.js"),
    episodes: require("../nimewave-providers/dist/showbox/episodes.js"),
  },
  luxMovies: {
    catalog: require("../nimewave-providers/dist/luxMovies/catalog.js"),
    posts: require("../nimewave-providers/dist/luxMovies/posts.js"),
    meta: require("../nimewave-providers/dist/luxMovies/meta.js"),
    stream: require("../nimewave-providers/dist/luxMovies/stream.js"),
    episodes: require("../nimewave-providers/dist/luxMovies/episodes.js"),
  },
  topmovies: {
    catalog: require("../nimewave-providers/dist/topmovies/catalog.js"),
    posts: require("../nimewave-providers/dist/topmovies/posts.js"),
    meta: require("../nimewave-providers/dist/topmovies/meta.js"),
    stream: require("../nimewave-providers/dist/topmovies/stream.js"),
    episodes: require("../nimewave-providers/dist/topmovies/episodes.js"),
  },
  Joya9tv: {
    catalog: require("../nimewave-providers/dist/Joya9tv/catalog.js"),
    posts: require("../nimewave-providers/dist/Joya9tv/posts.js"),
    meta: require("../nimewave-providers/dist/Joya9tv/meta.js"),
    stream: require("../nimewave-providers/dist/Joya9tv/stream.js"),
    episodes: require("../nimewave-providers/dist/Joya9tv/episodes.js"),
  },
  torrentio: {
    catalog: require("../nimewave-providers/dist/torrentio/catalog.js"),
    posts: require("../nimewave-providers/dist/torrentio/posts.js"),
    meta: require("../nimewave-providers/dist/torrentio/meta.js"),
    stream: require("../nimewave-providers/dist/torrentio/stream.js"),
  },
};
