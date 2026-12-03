"use strict";
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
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

// providers/1cinevood/meta.ts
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
var getBaseUrl = /* @__PURE__ */ __name((providerValue) => __async(null, null, function* () {
  var _a, _b, _c, _d, _e, _f, _g, _h;
  try {
    const providerUrls = yield fetchProviderUrls();
    if (providerValue === "nimewave") {
      return (_f = (_e = (_c = (_a = providerUrls["nimewave"]) == null ? void 0 : _a.url) != null ? _c : (_b = providerUrls["valorafilm"]) == null ? void 0 : _b.url) != null ? _e : (_d = providerUrls["airflix"]) == null ? void 0 : _d.url) != null ? _f : "https://vegamovies.catering";
    }
    return (_h = (_g = providerUrls[providerValue]) == null ? void 0 : _g.url) != null ? _h : "";
  } catch (error) {
    console.error(`Error fetching baseUrl: ${providerValue}`, error);
    if (providerValue === "nimewave" || providerValue === "airflix") {
      return "https://vegamovies.catering";
    }
    throw error;
  }
}), "getBaseUrl");

// providers/providerErrors.ts
function getErrorMessage(error) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error);
  } catch (e) {
    return String(error);
  }
}
__name(getErrorMessage, "getErrorMessage");
function throwProviderError(provider, operation, error) {
  var _a, _b;
  const response = error == null ? void 0 : error.response;
  const status = response == null ? void 0 : response.status;
  const statusText = response == null ? void 0 : response.statusText;
  const url = ((_a = response == null ? void 0 : response.config) == null ? void 0 : _a.url) || ((_b = error == null ? void 0 : error.config) == null ? void 0 : _b.url);
  const details = [
    status ? `HTTP ${status}${statusText ? ` ${statusText}` : ""}` : "",
    url ? `URL ${url}` : "",
    getErrorMessage(error)
  ].filter(Boolean);
  throw new Error(`${provider} ${operation} failed: ${details.join(" | ")}`);
}
__name(throwProviderError, "throwProviderError");

// providers/getCinemetaMeta.ts
var CINEMETA_BASE_URL = "https://v3-cinemeta.strem.io/meta";
var CONTEXT_KEY = "cinemetaMeta";
function isCinemetaPromise(value) {
  return typeof value.then === "function";
}
__name(isCinemetaPromise, "isCinemetaPromise");
function getCache2() {
  const state = typeof providerGlobal !== "undefined" && providerGlobal ? providerGlobal : globalThis;
  if (!state.__vegaCinemetaCache__ || typeof state.__vegaCinemetaCache__ !== "object") {
    state.__vegaCinemetaCache__ = /* @__PURE__ */ Object.create(null);
  }
  return state.__vegaCinemetaCache__;
}
__name(getCache2, "getCache");
function getCinemetaMeta(imdbId, type, providerContext) {
  if (!/^tt\d+$/.test(imdbId)) {
    return Promise.reject(new Error(`Invalid IMDb ID: ${imdbId}`));
  }
  const cache = getCache2();
  const cached = cache[imdbId];
  if (cached) {
    if (isCinemetaPromise(cached)) {
      return cached;
    }
    if (cached.name && cached.imdb_id === imdbId) {
      return Promise.resolve(cached);
    }
    delete cache[imdbId];
  }
  const mediaType = type === "series" ? "series" : "movie";
  const url = `${CINEMETA_BASE_URL}/${mediaType}/${imdbId}.json`;
  const request = providerContext.axios.get(url).then((response) => {
    var _a;
    const meta = (_a = response.data) == null ? void 0 : _a.meta;
    if (!(meta == null ? void 0 : meta.name) || meta.imdb_id !== imdbId) {
      throw new Error(`Cinemeta returned invalid metadata for ${imdbId}`);
    }
    cache[imdbId] = meta;
    return meta;
  }).catch((error) => {
    delete cache[imdbId];
    throw error;
  });
  cache[imdbId] = request;
  return request;
}
__name(getCinemetaMeta, "getCinemetaMeta");
function applyCinemetaMeta(info, meta) {
  var _a;
  return __spreadProps(__spreadValues({}, info), {
    title: meta.name || info.title,
    image: meta.background || meta.poster || info.image,
    poster: meta.poster || info.poster,
    logo: meta.logo || void 0,
    synopsis: meta.description || info.synopsis,
    imdbId: "",
    tmdbId: ((_a = meta.moviedb_id) == null ? void 0 : _a.toString()) || void 0,
    type: meta.type || info.type,
    tags: meta.genres || meta.genre || void 0,
    cast: meta.cast || void 0,
    rating: meta.imdbRating || void 0
  });
}
__name(applyCinemetaMeta, "applyCinemetaMeta");
function getCinemetaSeason(value) {
  if (/\bseason\s*:?\s*\d{1,2}\s*[-–&/]\s*(?:season\s*:?\s*)?\d{1,2}\b/i.test(
    value
  )) {
    return void 0;
  }
  const matches = [
    ...value.matchAll(/\bseason\s*:?\s*(\d{1,2})\b/gi),
    ...value.matchAll(/\bs(\d{1,2})(?=\s*e\d|\b)/gi)
  ].map((match) => Number(match[1]));
  const seasons = [...new Set(matches.filter((season) => season > 0))];
  return seasons.length === 1 ? seasons[0] : void 0;
}
__name(getCinemetaSeason, "getCinemetaSeason");
function addCinemetaContext(url, imdbId, season) {
  const parsedUrl = new URL(url);
  parsedUrl.hash = `${CONTEXT_KEY}=${encodeURIComponent(
    JSON.stringify({ imdbId, season })
  )}`;
  return parsedUrl.href;
}
__name(addCinemetaContext, "addCinemetaContext");

// providers/1cinevood/meta.ts
function getWithWAF(url, axios, openWebView, headers) {
  return __async(this, null, function* () {
    var _a;
    const baseUrl = url.split("/").slice(0, 3).join("/");
    try {
      return yield axios.get(url, { headers: __spreadProps(__spreadValues({}, headers), { Referer: baseUrl }) });
    } catch (error) {
      if (((_a = error.response) == null ? void 0 : _a.status) === 403 && openWebView) {
        console.log(`WAF detected (403) for ${url}, using solver...`);
        const wafResult = yield openWebView(baseUrl, {
          title: "Solve the captcha below and click done",
          description: "Required to bypass anti-bot protection.",
          headers: __spreadProps(__spreadValues({}, headers), { Referer: baseUrl }),
          waitForCookie: "cf_clearance",
          force: true
        });
        return yield axios.get(url, {
          headers: __spreadProps(__spreadValues({}, headers), {
            Referer: baseUrl,
            "User-Agent": wafResult.userAgent || headers["User-Agent"],
            Cookie: wafResult.cookies || wafResult.cookie
          })
        });
      }
      throw error;
    }
  });
}
__name(getWithWAF, "getWithWAF");
var getMeta = /* @__PURE__ */ __name(function(_0) {
  return __async(this, arguments, function* ({
    link,
    providerContext
  }) {
    var _a, _b, _c;
    const { axios, cheerio, commonHeaders, openWebView } = providerContext;
    const baseUrl = yield getBaseUrl("1cinevood");
    const url = new URL(link, `${baseUrl}/`).href;
    try {
      const response = yield getWithWAF(url, axios, openWebView, commonHeaders);
      const $ = cheerio.load(response.data);
      const infoContainer = $(".entry-content, .post-inner").first();
      const cleanText = /* @__PURE__ */ __name((value) => value ? $("<div>").html(value).text().replace(/\s+/g, " ").trim() : "", "cleanText");
      const schemaNodes = [];
      $('script[type="application/ld+json"]').each((_, script) => {
        try {
          const schema = JSON.parse($(script).html() || "");
          const roots = Array.isArray(schema) ? schema : [schema];
          roots.forEach((root) => {
            schemaNodes.push(root);
            if (Array.isArray(root == null ? void 0 : root["@graph"])) {
              schemaNodes.push(...root["@graph"]);
            }
          });
        } catch (e) {
        }
      });
      const hasSchemaType = /* @__PURE__ */ __name((node, type) => {
        const types = Array.isArray(node == null ? void 0 : node["@type"]) ? node["@type"] : [node == null ? void 0 : node["@type"]];
        return types.some(
          (value) => typeof value === "string" && value.toLowerCase() === type
        );
      }, "hasSchemaType");
      const mediaSchema = schemaNodes.find((node) => hasSchemaType(node, "movie")) || schemaNodes.find((node) => hasSchemaType(node, "tvseries")) || schemaNodes.find((node) => hasSchemaType(node, "tvepisode"));
      const result = {
        title: "",
        synopsis: "",
        image: "",
        imdbId: "",
        type: "movie",
        linkList: []
      };
      result.title = cleanText($(".cv-movie-title").first().text()) || cleanText(mediaSchema == null ? void 0 : mediaSchema.name) || cleanText($("#movie_title a").first().text()) || cleanText($("meta[property='og:title']").attr("content")) || cleanText($("h1.entry-title, h1.single-title").first().text()) || cleanText($("title").first().text()) || "Unknown Title";
      const firstDownloadHeadingText = infoContainer.find("h5,h6").first().text();
      const isSeries = /\bS\d{1,2}(?:E\d{1,3})?\b/i.test(firstDownloadHeadingText) || /\bE\d{1,3}\b/i.test(firstDownloadHeadingText) || firstDownloadHeadingText.toLowerCase().includes("season") || hasSchemaType(mediaSchema, "tvseries") || hasSchemaType(mediaSchema, "tvepisode") || /\b(?:series|season)\b/i.test($(".cv-card-download-info").first().text());
      result.type = isSeries ? "series" : "movie";
      const imdbMatch = ((_a = $("a[href*='imdb.com/title/tt']").first().attr("href")) == null ? void 0 : _a.match(/tt\d+/)) || String((mediaSchema == null ? void 0 : mediaSchema.sameAs) || (mediaSchema == null ? void 0 : mediaSchema.url) || "").match(/tt\d+/);
      result.imdbId = imdbMatch ? imdbMatch[0] : "";
      const schemaImage = typeof (mediaSchema == null ? void 0 : mediaSchema.image) === "string" ? mediaSchema.image : ((_b = mediaSchema == null ? void 0 : mediaSchema.image) == null ? void 0 : _b.url) || ((_c = mediaSchema == null ? void 0 : mediaSchema.image) == null ? void 0 : _c.contentUrl);
      let image = $(".cv-movie-poster-img").first().attr("src") || schemaImage || $("meta[property='og:image']").attr("content") || infoContainer.find('img[decoding="async"]').first().attr("src") || "";
      if (image.startsWith("//")) image = "https:" + image;
      result.image = image;
      result.synopsis = cleanText(
        $(".cv-movie-overview-box").first().clone().children().remove().end().text()
      ) || cleanText(mediaSchema == null ? void 0 : mediaSchema.description) || cleanText(
        infoContainer.find("#summary b:contains('Summary:')").parent().text().replace("Summary:", "")
      ) || cleanText($("meta[property='og:description']").attr("content")) || cleanText($("meta[name='description']").attr("content"));
      const links = [];
      const qualityBlocks = infoContainer.find("h5,h6").filter((_, el) => {
        const text = $(el).text();
        return !text.includes("Watch Online") && /\b(?:\d{3,4}p|2160p|4k|S\d{1,2}|E\d{1,3})\b/i.test(text);
      });
      qualityBlocks.each((index, element) => {
        var _a2, _b2;
        const el = $(element);
        const fullTitle = el.text().trim();
        const qualityMatch = ((_a2 = fullTitle.match(/\d{3,4}p\b/)) == null ? void 0 : _a2[0]) || "";
        const fileSizeMatch = ((_b2 = fullTitle.match(/\[([^\]]+)\](?=[^\[]*$)/)) == null ? void 0 : _b2[1]) || "";
        const nextSiblings = el.nextUntil("h5, h6, hr");
        nextSiblings.find("a").add(nextSiblings.filter("a")).each((i, btn) => {
          const btnEl = $(btn);
          const link2 = btnEl.attr("href");
          if (!link2 || link2 === "#" || link2.startsWith("javascript:") || !/(?:oxxfile|hubcloud)/i.test(link2)) {
            return;
          }
          const seMatch = fullTitle.match(/(S\d{2}E\d{2}|S\d{2}|E\d{2})/);
          const seasonEpisode = seMatch ? `${seMatch[0]} | ` : "";
          links.push({
            // Final title for the link entry (e.g., S01 | 1080p | 11.78 GB)
            title: `${seasonEpisode}${qualityMatch}${fileSizeMatch ? " | " + fileSizeMatch : ""}`.trim().replace(/\|$/, "").trim(),
            quality: qualityMatch,
            episodesLink: result.type === "series" ? link2 : "",
            directLinks: result.type === "movie" ? [{ link: link2 || "", title: "Movie", type: "movie" }] : void 0
          });
        });
      });
      if (result.type === "movie" && links.length === 0) {
        infoContainer.find('a[href*="oxxfile"],a[href*="hubcloud"]').each((_, anchor) => {
          const link2 = $(anchor).attr("href");
          if (!link2) return;
          links.push({
            title: $(anchor).text().trim() || "Movie",
            directLinks: [{ link: link2, title: "Movie", type: "movie" }]
          });
        });
      }
      result.linkList = links;
      result.webUrl = url;
      const imdbId = result.imdbId;
      result.imdbId = "";
      if (!imdbId) return result;
      let cinemeta;
      try {
        cinemeta = yield getCinemetaMeta(imdbId, result.type, providerContext);
      } catch (error) {
        console.warn(
          `Cinemeta lookup failed for ${imdbId}; using scraped Cinewood metadata.`,
          error
        );
        return result;
      }
      if (result.type === "series" && cinemeta.type === "series") {
        result.linkList = result.linkList.map((item) => {
          if (!item.episodesLink) return item;
          const season = getCinemetaSeason(item.title);
          if (!season) return item;
          return __spreadProps(__spreadValues({}, item), {
            episodesLink: addCinemetaContext(
              new URL(item.episodesLink, url).href,
              imdbId,
              season
            )
          });
        });
      }
      return applyCinemetaMeta(result, cinemeta);
    } catch (err) {
      throwProviderError("1CineVood", "metadata", err);
    }
  });
}, "getMeta");
exports.getMeta = getMeta;
// Annotate the CommonJS export names for ESM import in node:

