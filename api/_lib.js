const { URL } = require("url");

const BROWSER_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function normalizeUrlKey(url) {
  return String(url || "")
    .trim()
    .toLowerCase()
    .replace(/#.*$/, "")
    .replace(/\/+$/, "");
}

function extractFirstUrl(text) {
  const matches = String(text || "").match(/https?:\/\/[^\s<>"']+/g) || [];
  for (const raw of matches) {
    const clean = raw.replace(/[)\]\.,،؛!؟]+$/, "");
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.toString();
      }
    } catch (_) {}
  }
  return "";
}

function isPrivateHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (!h || h === "localhost" || h.endsWith(".local") || h === "::1") return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m = h.match(/^172\.(\d+)\./);
  if (m && Number(m[1]) >= 16 && Number(m[1]) <= 31) return true;
  if (/^fc00:|^fd|^fe80:/i.test(h)) return true;
  return false;
}

function validatePublicUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch (_) {
    throw new Error("Invalid URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Unsupported protocol");
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new Error("Private host not allowed");
  }
  return parsed;
}

function detectPlatform(url) {
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  } catch (_) {}
  if (/(^|\.)tiktok\.com$/.test(host)) return "tiktok";
  if (/(^|\.)instagram\.com$/.test(host)) return "insta";
  if (/(^|\.)youtube\.com$/.test(host) || host === "youtu.be") return "yt";
  if (/(^|\.)facebook\.com$/.test(host) || host === "fb.watch" || host === "fb.com") return "fb";
  if (host === "x.com" || host === "twitter.com" || host === "t.co") return "x";
  return "web";
}

function extractYouTubeId(parsed) {
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  if (host === "youtu.be") {
    return parsed.pathname.split("/").filter(Boolean)[0] || "";
  }
  if (host.endsWith("youtube.com")) {
    if (parsed.searchParams.get("v")) return parsed.searchParams.get("v");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") {
      return parts[1] || "";
    }
  }
  return "";
}

function decodeHtml(str) {
  return String(str || "")
    .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
      var cp = parseInt(hex, 16);
      try { return Number.isFinite(cp) ? String.fromCodePoint(cp) : ""; } catch (_) { return ""; }
    })
    .replace(/&#(\d+);/g, function (_, dec) {
      var cp = parseInt(dec, 10);
      try { return Number.isFinite(cp) ? String.fromCodePoint(cp) : ""; } catch (_) { return ""; }
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&mdash;|&ndash;/gi, "-")
    .replace(/&hellip;/gi, "...")
    .replace(/&laquo;|&raquo;/gi, "")
    .trim();
}

function cleanAutoTitle(raw, fallbackHost) {
  var s = decodeHtml(raw || "");
  if (!s) return "";

  // Remove zero-width, control, and replacement chars
  s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFFD]/g, " ");
  // Remove embedded URLs and hashtag walls
  s = s.replace(/https?:\/\/\S+/gi, " ");
  s = s.replace(/(^|\s)#[^\s#]+/g, " ");
  // Strip common platform suffixes
  s = s
    .replace(/\s*[-|–—•·:]\s*(YouTube|TikTok|Instagram|Facebook|X|Twitter|Threads|LinkedIn|Reddit|Pinterest|يوتيوب|تيك توك|إنستجرام|فيسبوك)\s*$/i, "")
    .replace(/\s+on\s+(TikTok|Instagram|X|Twitter|Facebook|YouTube)\s*$/i, "")
    .replace(/^[^:]{1,40}\s+on\s+(Instagram|TikTok|X|Facebook):\s*/i, "");

  // Take first clean line or primary clause before decorative separators
  s = s.split(/\r?\n/)[0].trim();
  // Remove repetitive decorative symbols while keeping Arabic/Latin/digits & basic punctuation
  s = s.replace(/[^\p{L}\p{N}\s.,،؟?!'"\-–—()]/gu, " ");
  s = s.replace(/([.,،؟?!\-–—])\1{1,}/g, "$1");
  s = s.replace(/^[\s.,،؟?!'"\-–—()]+|[\s.,،؟?!'"\-–—()]+$/g, "");
  s = s.replace(/\s+/g, " ").trim();

  // Require at least 2 real letters/numbers (reject garbled symbol-only strings)
  var letterCount = (s.match(/[\p{L}\p{N}]/gu) || []).length;
  if (letterCount < 2) {
    return fallbackHost || "";
  }

  // Keep concise: max 9 words or 68 chars
  var words = s.split(" ");
  if (words.length > 9) {
    s = words.slice(0, 9).join(" ");
  }
  if (s.length > 68) {
    s = s.slice(0, 68).replace(/\s+\S*$/, "").trim();
  }
  return s;
}

function parseMeta(html, baseUrl) {
  const result = { title: "", thumbnail_url: "", favicon_url: "" };
  const resolve = (val) => {
    if (!val) return "";
    try {
      return new URL(decodeHtml(val), baseUrl).toString();
    } catch (_) {
      return "";
    }
  };

  const metaTags = html.match(/<meta\s+[^>]*>/gi) || [];
  const metas = {};
  for (const tag of metaTags) {
    const attrMap = {};
    const attrRe = /([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let m;
    while ((m = attrRe.exec(tag))) {
      attrMap[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
    }
    const key = (attrMap.property || attrMap.name || "").toLowerCase();
    if (key && attrMap.content && !metas[key]) {
      metas[key] = decodeHtml(attrMap.content);
    }
  }

  result.title = metas["og:title"] || metas["twitter:title"] || "";
  if (!result.title) {
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) result.title = decodeHtml(titleMatch[1].replace(/\s+/g, " "));
  }

  result.thumbnail_url =
    resolve(metas["og:image:secure_url"]) ||
    resolve(metas["og:image"]) ||
    resolve(metas["twitter:image"]) ||
    resolve(metas["twitter:image:src"]) ||
    "";

  const linkTags = html.match(/<link\s+[^>]*>/gi) || [];
  for (const tag of linkTags) {
    const relM = tag.match(/rel\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const hrefM = tag.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    if (!relM || !hrefM) continue;
    const rel = (relM[1] || relM[2] || "").toLowerCase();
    const href = resolve(hrefM[1] || hrefM[2]);
    if (!href) continue;
    if (rel === "image_src" && !result.thumbnail_url) {
      result.thumbnail_url = href;
    }
    if (rel.includes("apple-touch-icon")) {
      result.favicon_url = href;
      continue;
    }
    if (rel.includes("icon") && !result.favicon_url) {
      result.favicon_url = href;
    }
  }

  if (!result.thumbnail_url) {
    const ldImg = html.match(/"image"\s*:\s*"(https?:\/\/[^"]+)"/i);
    if (ldImg && ldImg[1]) {
      result.thumbnail_url = resolve(ldImg[1]);
    }
  }

  return result;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLinkPreview(rawUrl) {
  const parsed = validatePublicUrl(rawUrl);
  const url = parsed.toString();
  const platform = detectPlatform(url);
  const cleanHost = parsed.hostname.replace(/^www\./, "");
  const fallbackFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(parsed.hostname)}&sz=128`;

  // 1. YouTube fast-path (guaranteed thumbnail + oEmbed title)
  if (platform === "yt") {
    const ytId = extractYouTubeId(parsed);
    let title = "";
    try {
      const r = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
        {},
        3500
      );
      if (r.ok) {
        const data = await r.json();
        title = cleanAutoTitle(data.title || "", cleanHost);
      }
    } catch (_) {}
    return {
      url,
      platform,
      title,
      thumbnail_url: ytId ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg` : "",
      favicon_url: fallbackFavicon
    };
  }

  // 2. TikTok official oEmbed fast-path
  if (platform === "tiktok") {
    try {
      const r = await fetchWithTimeout(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
        { headers: { "User-Agent": BROWSER_UA } },
        4500
      );
      if (r.ok) {
        const data = await r.json();
        return {
          url,
          platform,
          title: cleanAutoTitle(data.title || data.author_name || "", cleanHost),
          thumbnail_url: data.thumbnail_url || "",
          favicon_url: fallbackFavicon
        };
      }
    } catch (_) {}
  }

  // 3. Generic HTML OG / Meta / Favicon parser
  let title = "";
  let thumbnail_url = "";
  let favicon_url = fallbackFavicon;

  try {
    const res = await fetchWithTimeout(
      url,
      {
        redirect: "follow",
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "text/html,application/xhtml+xml"
        }
      },
      4500
    );
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && ct.includes("text/html")) {
      const text = await res.text();
      const headSlice = text.slice(0, 120000);
      const parsedMeta = parseMeta(headSlice, res.url || url);
      title = cleanAutoTitle(parsedMeta.title || "", cleanHost);
      thumbnail_url = parsedMeta.thumbnail_url || "";
      if (parsedMeta.favicon_url) favicon_url = parsedMeta.favicon_url;
    }
  } catch (_) {}

  return {
    url,
    platform,
    title,
    thumbnail_url,
    favicon_url
  };
}

function supabaseAdmin() {
  const baseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!baseUrl || !serviceKey) {
    throw new Error("Supabase server credentials are not configured");
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json"
  };

  return {
    async select(table, { select = "*", filters = "" } = {}) {
      const q = `select=${encodeURIComponent(select)}${filters ? `&${filters}` : ""}`;
      const r = await fetch(`${baseUrl}/rest/v1/${table}?${q}`, { headers });
      if (!r.ok) throw new Error(`Supabase select failed: ${r.status}`);
      return r.json();
    },
    async insert(table, payload) {
      const r = await fetch(`${baseUrl}/rest/v1/${table}`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify(payload)
      });
      if (!r.ok) throw new Error(`Supabase insert failed: ${r.status}`);
      return r.json();
    }
  };
}

module.exports = {
  normalizeUrlKey,
  extractFirstUrl,
  validatePublicUrl,
  detectPlatform,
  decodeHtml,
  cleanAutoTitle,
  fetchLinkPreview,
  supabaseAdmin
};
