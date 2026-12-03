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

// providers/gokuHD/meta.ts
var meta_exports = {};
__export(meta_exports, {
  getMeta: () => getMeta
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

// providers/gokuHD/meta.ts
var providerValue = "gokuHD";
function sourceHeading($, anchor) {
  const container = anchor.closest("center, p");
  let heading = container.prevAll("h4").first();
  if (!heading.length) heading = anchor.prevAll("h4").first();
  return heading.text().replace(/\s+/g, " ").trim();
}
__name(sourceHeading, "sourceHeading");
var getMeta = /* @__PURE__ */ __name(function(_0) {
  return __async(this, arguments, function* ({
    link,
    providerContext
  }) {
    var _a, _b, _c, _d;
    const baseUrl = yield getBaseUrl(providerValue);
    const pageUrl = new URL(link, `${baseUrl}/`).href;
    const response = yield fetch(pageUrl);
    if (!response.ok) throw new Error(`GokuHD returned ${response.status}`);
    const $ = providerContext.cheerio.load(yield response.text());
    const content = $(
      "article.post-inner, .entry-content, .post-content"
    ).first();
    const title = $("h1").first().text().replace(/\s+/g, " ").trim();
    const pageText = content.text().replace(/\s+/g, " ");
    const type = /anime series|episodes?:|season\s*:/i.test(pageText) ? "series" : "movie";
    const image = content.find("img").first().attr("data-lazy-src") || content.find("img").first().attr("src") || "";
    const imdbId = ((_b = (_a = $('a[href*="imdb.com"]').attr("href")) == null ? void 0 : _a.match(/tt\d+/)) == null ? void 0 : _b[0]) || "";
    const rating = ((_c = pageText.match(/IMDb Rating:\s*([\d.]+)/i)) == null ? void 0 : _c[1]) || "";
    const genres = ((_d = pageText.match(/Genres?:\s*([^|]+?)\s+Language:/i)) == null ? void 0 : _d[1]) || "";
    const synopsis = content.find(".post-meta + p").first().text().trim() || content.find("p").first().text().trim();
    const links = [];
    content.find("a.wp-btn-2[href]").each((_, element) => {
      var _a2;
      const anchor = $(element);
      const href = anchor.attr("href") || "";
      if (!href) return;
      const heading = sourceHeading($, anchor);
      const quality = ((_a2 = heading.match(/\d{3,4}p/i)) == null ? void 0 : _a2[0]) || "";
      links.push({
        title: heading || `Source 2 ${links.length + 1}`,
        quality,
        episodesLink: type === "series" ? href : void 0,
        directLinks: type === "movie" ? [{ title: heading || "Movie", link: href, type: "movie" }] : []
      });
    });
    return {
      title,
      image,
      synopsis,
      imdbId,
      type,
      tags: genres.split(",").map((tag) => tag.trim()).filter(Boolean),
      rating,
      linkList: links,
      webUrl: pageUrl
    };
  });
}, "getMeta");
exports.getMeta = getMeta;
// Annotate the CommonJS export names for ESM import in node:

