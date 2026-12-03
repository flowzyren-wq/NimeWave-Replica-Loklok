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

// providers/4khdhub/meta.ts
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

// providers/4khdhub/meta.ts
var getMeta = /* @__PURE__ */ __name(function(_0) {
  return __async(this, arguments, function* ({
    link,
    providerContext
  }) {
    try {
      const { axios, cheerio } = providerContext;
      const baseUrl = yield getBaseUrl("4khdhub");
      const url = new URL(link, `${baseUrl}/`).href;
      const res = yield axios.get(url);
      const data = res.data;
      const $ = cheerio.load(data);
      const type = $(".season-content").length > 0 ? "series" : "movie";
      const imdbId = "";
      const title = $(".page-title").text() || "";
      const image = $(".poster-image").find("img").attr("src") || "";
      const synopsis = $(".content-section").find("p").first().text().trim() || "";
      const links = [];
      if (type === "series") {
        $(".season-item").map((i, element) => {
          const title2 = $(element).find(".episode-title").text();
          let directLinks = [];
          $(element).find(".episode-download-item").map((i2, element2) => {
            const title3 = $(element2).find(".episode-file-info").text().trim().replace("\n", " ");
            const link2 = $(element2).find(".episode-links").find("a:contains('HubCloud')").attr("href");
            if (title3 && link2) {
              directLinks.push({ title: title3, link: link2 });
            }
          });
          if (title2 && directLinks.length > 0) {
            links.push({
              title: title2,
              directLinks
            });
          }
        });
      } else {
        $(".download-item").map((i, element) => {
          const title2 = $(element).find(".flex-1.text-left.font-semibold").text().trim();
          const link2 = $(element).find(".grid.grid-cols-2.gap-2").find("a:contains('HubCloud')").attr("href");
          if (title2 && link2) {
            links.push({ title: title2, directLinks: [{ title: title2, link: link2 }] });
          }
        });
      }
      return {
        title,
        synopsis,
        image,
        imdbId,
        type,
        linkList: links,
        webUrl: url
      };
    } catch (err) {
      throwProviderError("4KHDHub", "metadata", err);
    }
  });
}, "getMeta");
exports.getMeta = getMeta;
// Annotate the CommonJS export names for ESM import in node:

