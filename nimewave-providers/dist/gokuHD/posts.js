"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

// providers/gokuHD/posts.ts
var posts_exports = {};
__export(posts_exports, {
  getPosts: () => getPosts,
  getSearchPosts: () => getSearchPosts
});


// providers/getBaseUrl.ts
var urlsEndpoint = "https://raw.githubusercontent.com/d0x-dev/airflix-providers/refs/heads/main/urls.json";
var cacheTtl = 60 * 60 * 1e3;
function getCache() {
  var _a, _b, _c;
  const state = typeof providerGlobal !== "undefined" && providerGlobal ? providerGlobal : globalThis;
  (_b = state.__nimeWaveProviderBaseUrlCache__) != null ? _b : state.__nimeWaveProviderBaseUrlCache__ = (_a = state.__airflixProviderBaseUrlCache__) != null ? _a : { expiresAt: 0 };
  (_c = state.__airflixProviderBaseUrlCache__) != null ? _c : state.__airflixProviderBaseUrlCache__ = state.__nimeWaveProviderBaseUrlCache__;
  return state.__nimeWaveProviderBaseUrlCache__;
}
__name(getCache, "getCache");
function fetchProviderUrls() {
  return __async(this, null, function* () {
    const cache = getCache();
    if (cache.data && Date.now() < cache.expiresAt) {
      return cache.data;
    }
    if (cache.request) {
      return cache.request;
    }
    const request = fetch(urlsEndpoint).then((response) => __async(null, null, function* () {
      if (!response.ok) {
        throw new Error(`URL configuration request failed: ${response.status}`);
      }
      const data = yield response.json();
      console.log("Fetched provider URL configuration");
      cache.data = data;
      cache.expiresAt = Date.now() + cacheTtl;
      return data;
    })).catch((error) => {
      if (cache.data) {
        console.warn("Using stale provider URL configuration", error);
        return cache.data;
      }
      throw error;
    }).finally(() => {
      cache.request = void 0;
    });
    Object.defineProperty(cache, "request", {
      configurable: true,
      enumerable: false,
      value: request,
      writable: true
    });
    return request;
  });
}
__name(fetchProviderUrls, "fetchProviderUrls");
var getBaseUrl = /* @__PURE__ */ __name((providerValue2) => __async(null, null, function* () {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  try {
    const providerUrls = yield fetchProviderUrls();
    if (providerValue2 === "nimewave") {
      return (_f = (_e = (_c = (_a = providerUrls["nimewave"]) == null ? void 0 : _a.url) != null ? _c : (_b = providerUrls["valorafilm"]) == null ? void 0 : _b.url) != null ? _e : (_d = providerUrls["airflix"]) == null ? void 0 : _d.url) != null ? _f : "https://vegamovies.catering";
    }
    return (_h = (_g = providerUrls[providerValue2]) == null ? void 0 : _g.url) != null ? _h : "";
  } catch (error) {
    console.error(`Error fetching baseUrl: ${providerValue2}`, error);
    if (providerValue2 === "nimewave" || providerValue2 === "airflix") {
      return "https://vegamovies.catering";
    }
    throw error;
  }
}), "getBaseUrl");

// providers/gokuHD/posts.ts
var providerValue = "gokuHD";
function normalizeLink(baseUrl, link) {
  const url = new URL(link, `${baseUrl}/`);
  return `${url.pathname}${url.search}${url.hash}`;
}
__name(normalizeLink, "normalizeLink");
function parsePosts(url, baseUrl, signal, providerContext) {
  return __async(this, null, function* () {
    const response = yield fetch(url, { signal });
    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status} ${response.statusText} | URL ${url}`
      );
    }
    const $ = providerContext.cheerio.load(yield response.text());
    const posts = [];
    $("article.col_item").each((_, element) => {
      const card = $(element);
      const anchor = card.find("h2 a, h3 a, a[href]").first();
      const href = anchor.attr("href") || "";
      const title = card.find("h2, h3").first().text().replace(/\s+/g, " ").trim();
      const image = card.find("img").first().attr("data-lazy-src") || card.find("img").first().attr("data-src") || card.find("img").first().attr("src") || "";
      if (!href || !title || !image) return;
      posts.push({ title, link: normalizeLink(baseUrl, href), image });
    });
    return posts;
  });
}
__name(parsePosts, "parsePosts");
var getPosts = /* @__PURE__ */ __name(function(_0) {
  return __async(this, arguments, function* ({
    filter,
    page,
    signal,
    providerContext
  }) {
    const baseUrl = yield getBaseUrl(providerValue);
    const path = filter ? `/${filter}/page/${page}/` : `/page/${page}/`;
    return parsePosts(
      new URL(path, `${baseUrl}/`).href,
      baseUrl,
      signal,
      providerContext
    );
  });
}, "getPosts");
var getSearchPosts = /* @__PURE__ */ __name(function(_0) {
  return __async(this, arguments, function* ({
    searchQuery,
    page,
    signal
  }) {
    if (!searchQuery.trim()) return [];
    const baseUrl = yield getBaseUrl(providerValue);
    const params = new URLSearchParams({
      search: searchQuery.trim(),
      per_page: "20",
      page: String(page),
      _embed: "1"
    });
    const url = new URL(`/wp-json/wp/v2/posts?${params}`, `${baseUrl}/`).href;
    const response = yield fetch(url, {
      signal,
      headers: { Accept: "application/json" }
    });
    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status} ${response.statusText} | URL ${url}`
      );
    }
    const posts = yield response.json();
    return posts.map((post) => {
      var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
      return {
        title: String(((_a = post == null ? void 0 : post.title) == null ? void 0 : _a.rendered) || "").replace(/<[^>]+>/g, "").replace(/&#8211;/g, "-").replace(/&#8217;/g, "'").replace(/&amp;/g, "&").trim(),
        link: normalizeLink(baseUrl, (post == null ? void 0 : post.link) || ""),
        image: ((_d = (_c = (_b = post == null ? void 0 : post._embedded) == null ? void 0 : _b["wp:featuredmedia"]) == null ? void 0 : _c[0]) == null ? void 0 : _d.source_url) || ((_j = (_i = (_h = (_g = (_f = (_e = post == null ? void 0 : post._embedded) == null ? void 0 : _e["wp:featuredmedia"]) == null ? void 0 : _f[0]) == null ? void 0 : _g.media_details) == null ? void 0 : _h.sizes) == null ? void 0 : _i.medium) == null ? void 0 : _j.source_url) || ""
      };
    });
  });
}, "getSearchPosts");
exports.getPosts = getPosts;
exports.getSearchPosts = getSearchPosts;
// Annotate the CommonJS export names for ESM import in node:

