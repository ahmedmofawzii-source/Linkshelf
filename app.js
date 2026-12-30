(function () {
  "use strict";

  var LS_KEY = "raf-links-v2";
  var LS_LEGACY = "raf-links-v1";
  var LS_THEME = "raf-theme";
  var DEFAULT_COLORS = [
    "#FACC15",
    "#3B82F6",
    "#FB923C",
    "#C084FC",
    "#EF4444",
    "#34D399",
    "#EC4899",
    "#06B6D4",
    "#1E293B",
    "#94A3B8"
  ];
  var QUICK_EMOJIS = ["📁", "🎬", "🎨", "🛠️", "💡", "📚", "🍔", "⚽", "🎧", "🚀", "🛒", "✨"];

  var ICON = {
    check: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
    ext: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7M10 14 21 3M18 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6"/></svg>',
    trash: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>',
    dots: '<svg class="i" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    back: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
    home: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>',
    edit: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    sort: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h13M3 12h9M3 18h5"/><path d="m17 14 3 3 3-3M20 7v10"/></svg>',
    image: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 15-4.5-4.5L7 20"/></svg>',
    sparkle: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3L12 3Z"/></svg>'
  };

  var state = {
    folders: [],
    links: [],
    view: "folders", // "folders" | "folder"
    activeFolderId: null,
    filterSeen: "all",
    sortOrder: "newest", // "newest" | "oldest"
    reorderMode: false,
    q: "",
    homeQ: "",
    config: { configured: false, supabaseUrl: "", supabaseAnonKey: "", shortcutUrl: "" },
    user: null,
    shareToken: "",
    supabase: null,
    realtimeChannel: null,
    syncing: false
  };

  var deferredInstall = null;
  var toastTimer = null;
  var pendingCloudLinks = [];
  var activeQuickSave = null;
  var retriedThumbs = {};
  var summarizingIds = {};
  var expandedSummaries = {};

  function $(id) {
    return document.getElementById(id);
  }

  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    var a = attrs || {};
    Object.keys(a).forEach(function (k) {
      var v = a[k];
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else if (k === "html") node.innerHTML = v;
      else if (k.indexOf("on") === 0) node.addEventListener(k.slice(2), v);
      else if (v === true) node.setAttribute(k, "");
      else if (v !== false && v != null) node.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var kid = arguments[i];
      if (kid == null) continue;
      node.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return node;
  }

  function safeHref(url) {
    try {
      var u = new URL(url);
      return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : "#";
    } catch (_) {
      return "#";
    }
  }

  function normalizeUrlKey(url) {
    return String(url || "").trim().toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
  }

  function extractLinks(text) {
    var found = String(text || "").match(/https?:\/\/[^\s<>"']+/g) || [];
    var out = [];
    found.forEach(function (u) {
      var clean = u.replace(/[)\]\.,،؛!؟]+$/, "");
      try {
        var parsed = new URL(clean);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") out.push(parsed.toString());
      } catch (_) {}
    });
    return out;
  }

  function detectPlatform(url) {
    var host = "";
    try {
      host = new URL(url).hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
    } catch (_) {}
    if (/(^|\.)tiktok\.com$/.test(host)) return { k: "tiktok", n: "تيك توك", bg: "linear-gradient(135deg,#087f8c,#0aa9b8)" };
    if (/(^|\.)instagram\.com$/.test(host)) return { k: "insta", n: "إنستجرام", bg: "linear-gradient(135deg,#b02558,#e1306c)" };
    if (/(^|\.)youtube\.com$/.test(host) || host === "youtu.be") return { k: "yt", n: "يوتيوب", bg: "linear-gradient(135deg,#b71c1c,#e03131)" };
    if (/(^|\.)facebook\.com$/.test(host) || host === "fb.watch" || host === "fb.com") return { k: "fb", n: "فيسبوك", bg: "linear-gradient(135deg,#2b44b8,#3b5bdb)" };
    if (host === "x.com" || host === "twitter.com" || host === "t.co") return { k: "x", n: "إكس", bg: "linear-gradient(135deg,#1e2229,#495057)" };
    return { k: "web", n: host || "موقع", bg: "linear-gradient(135deg,#3b4254,#5c647a)" };
  }

  function shortUrl(url) {
    try {
      var u = new URL(url);
      var s = u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
      return s.length > 44 ? s.slice(0, 43) + "…" : s;
    } catch (_) {
      return String(url || "").slice(0, 44);
    }
  }

  function cleanClientTitle(raw, url) {
    var s = String(raw || "");
    if (!s) return "";
    // Decode basic numeric/named HTML entities if any slipped through
    s = s
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
        var cp = parseInt(hex, 16);
        try { return isFinite(cp) ? String.fromCodePoint(cp) : ""; } catch (_) { return ""; }
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        var cp = parseInt(dec, 10);
        try { return isFinite(cp) ? String.fromCodePoint(cp) : ""; } catch (_) { return ""; }
      })
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&nbsp;/gi, " ");

    s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\uFFFD]/g, " ");
    s = s.replace(/https?:\/\/\S+/gi, " ");
    s = s.replace(/(^|\s)#[^\s#]+/g, " ");
    s = s
      .replace(/\s*[-|–—•·:]\s*(YouTube|TikTok|Instagram|Facebook|X|Twitter|Threads|LinkedIn|Reddit|Pinterest|يوتيوب|تيك توك|إنستجرام|فيسبوك)\s*$/i, "")
      .replace(/\s+on\s+(TikTok|Instagram|X|Twitter|Facebook|YouTube)\s*$/i, "")
      .replace(/^[^:]{1,40}\s+on\s+(Instagram|TikTok|X|Facebook):\s*/i, "");

    s = s.split(/\r?\n/)[0].trim();
    try {
      s = s.replace(/[^\p{L}\p{N}\s.,،؟?!'"\-–—()]/gu, " ");
    } catch (_) {
      s = s.replace(/[^\w\u0600-\u06FF\s.,،؟?!'"\-()]/g, " ");
    }
    s = s.replace(/([.,،؟?!\-–—])\1{1,}/g, "$1");
    s = s.replace(/^[\s.,،؟?!'"\-–—()]+|[\s.,،؟?!'"\-–—()]+$/g, "");
    s = s.replace(/\s+/g, " ").trim();

    var letterCount = 0;
    try {
      letterCount = (s.match(/[\p{L}\p{N}]/gu) || []).length;
    } catch (_) {
      letterCount = (s.match(/[A-Za-z0-9\u0600-\u06FF]/g) || []).length;
    }
    if (letterCount < 2) {
      return url ? shortUrl(url) : "";
    }

    var words = s.split(" ");
    if (words.length > 9) s = words.slice(0, 9).join(" ");
    if (s.length > 68) s = s.slice(0, 68).replace(/\s+\S*$/, "").trim();
    return s;
  }

  function escapeSvgText(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildSvgFallbackThumb(url, title) {
    var plat = detectPlatform(url || "");
    var gradMap = {
      tiktok: ["#087f8c", "#0aa9b8"],
      insta: ["#b02558", "#e1306c"],
      yt: ["#b71c1c", "#e03131"],
      fb: ["#2b44b8", "#3b5bdb"],
      x: ["#1e2229", "#495057"],
      web: ["#d95121", "#ec622e"]
    };
    var colors = gradMap[plat.k] || gradMap.web;
    var host = "";
    try { host = new URL(url).hostname.replace(/^www\./, ""); } catch (_) { host = "linky"; }
    var headline = escapeSvgText((title || plat.n || host).slice(0, 34));
    var sub = escapeSvgText(host.slice(0, 36));
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="' + colors[0] + '"/>' +
      '<stop offset="100%" stop-color="' + colors[1] + '"/>' +
      '</linearGradient></defs>' +
      '<rect width="640" height="360" fill="url(#g)"/>' +
      '<circle cx="550" cy="70" r="120" fill="rgba(255,255,255,0.12)"/>' +
      '<circle cx="95" cy="310" r="145" fill="rgba(0,0,0,0.12)"/>' +
      '<rect x="44" y="42" rx="18" width="136" height="36" fill="rgba(255,255,255,0.2)"/>' +
      '<text x="112" y="66" fill="#ffffff" font-family="sans-serif" font-size="18" font-weight="700" text-anchor="middle">' + escapeSvgText(plat.n) + '</text>' +
      '<text x="320" y="192" fill="#ffffff" font-family="sans-serif" font-size="30" font-weight="700" text-anchor="middle">' + headline + '</text>' +
      '<text x="320" y="236" fill="rgba(255,255,255,0.85)" font-family="sans-serif" font-size="19" text-anchor="middle">' + sub + '</text>' +
      '</svg>';
    return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
  }

  function getThumbDisplaySrc(thumbUrl) {
    if (!thumbUrl) return "";
    if (thumbUrl.indexOf("data:image/") === 0 || thumbUrl.indexOf("/") === 0) return thumbUrl;
    if (!/^https?:$/i.test(location.protocol)) return thumbUrl;
    try {
      var u = new URL(thumbUrl);
      var h = u.hostname.toLowerCase();
      // YouTube thumbnails are public and never hotlink-blocked on mobile Safari
      if (h === "i.ytimg.com" || h === "img.youtube.com") return thumbUrl;
      return "/api/thumb?url=" + encodeURIComponent(thumbUrl);
    } catch (_) {
      return thumbUrl;
    }
  }

  function compressUploadedImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf("image/") !== 0) {
        reject(new Error("not image"));
        return;
      }
      var reader = new FileReader();
      reader.onerror = reject;
      reader.onload = function () {
        var img = new Image();
        img.onerror = reject;
        img.onload = function () {
          var maxW = 640;
          var scale = img.width > maxW ? maxW / img.width : 1;
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          try {
            var out = canvas.toDataURL("image/jpeg", 0.78);
            resolve(out);
          } catch (err) {
            reject(err);
          }
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  }

  function getContrastPalette(hex) {
    var clean = String(hex || "#FACC15").replace("#", "");
    if (clean.length === 3) {
      clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
    }
    var r = parseInt(clean.slice(0, 2), 16) || 0;
    var g = parseInt(clean.slice(2, 4), 16) || 0;
    var b = parseInt(clean.slice(4, 6), 16) || 0;
    var luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (luminance > 0.56) {
      return {
        ink: "#161822",
        muted: "rgba(22, 24, 34, 0.72)",
        badgeBg: "rgba(255, 255, 255, 0.52)"
      };
    }
    return {
      ink: "#FFFFFF",
      muted: "rgba(255, 255, 255, 0.82)",
      badgeBg: "rgba(255, 255, 255, 0.22)"
    };
  }

  function formatCountArabic(n, singular, dual, plural) {
    if (n === 0) return "لسه فاضي";
    if (n === 1) return "1 " + singular;
    if (n === 2) return dual;
    if (n <= 10) return n + " " + plural;
    return n + " " + singular;
  }

  /* Local Storage & Legacy Migration */
  function saveLocal() {
    try {
      localStorage.setItem(
        LS_KEY,
        JSON.stringify({ folders: state.folders, links: state.links })
      );
    } catch (_) {}
  }

  function seedDefaultFolders() {
    return [
      { id: uuid(), name: "تعلّم", color: "#FACC15", emoji: "📚", position: 0 },
      { id: uuid(), name: "أفكار", color: "#3B82F6", emoji: "💡", position: 1 },
      { id: uuid(), name: "أدوات", color: "#34D399", emoji: "🛠️", position: 2 },
      { id: uuid(), name: "تصميم", color: "#C084FC", emoji: "🎨", position: 3 },
      { id: uuid(), name: "فيديوهات", color: "#EF4444", emoji: "🎬", position: 4 },
      { id: uuid(), name: "عام", color: "#FB923C", emoji: "📌", position: 5 }
    ];
  }

  function loadLocal() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.folders) && Array.isArray(parsed.links)) {
          state.folders = parsed.folders;
          state.links = parsed.links;
          return;
        }
      }
      var legacyRaw = localStorage.getItem(LS_LEGACY);
      if (legacyRaw) {
        var leg = JSON.parse(legacyRaw);
        if (leg && Array.isArray(leg.cats) && Array.isArray(leg.links)) {
          var colorIdx = 0;
          var catMap = {};
          state.folders = leg.cats.map(function (c, i) {
            var id = uuid();
            catMap[c] = id;
            return {
              id: id,
              name: c,
              color: DEFAULT_COLORS[colorIdx++ % DEFAULT_COLORS.length],
              emoji: QUICK_EMOJIS[i % QUICK_EMOJIS.length],
              position: i
            };
          });
          state.links = leg.links.map(function (l) {
            return {
              id: uuid(),
              folder_id: catMap[l.cat] || (state.folders[0] && state.folders[0].id) || null,
              url: l.url,
              url_key: normalizeUrlKey(l.url),
              title: l.title || "",
              note: l.note || "",
              thumbnail_url: "",
              favicon_url: "",
              platform: detectPlatform(l.url).k,
              seen: !!l.seen,
              created_at: l.added ? new Date(l.added).toISOString() : new Date().toISOString()
            };
          });
          saveLocal();
          return;
        }
      }
    } catch (_) {}

    state.folders = seedDefaultFolders();
    state.links = [];
    saveLocal();
  }

  /* Toast & Modal Sheet */
  function toast(text, actionLabel, action) {
    $("toastTxt").textContent = text;
    var b = $("toastBtn");
    if (actionLabel) {
      b.hidden = false;
      b.textContent = actionLabel;
      b.onclick = function () {
        action();
        hideToast();
      };
    } else {
      b.hidden = true;
      b.onclick = null;
    }
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, actionLabel ? 5500 : 3200);
  }

  function hideToast() {
    $("toast").hidden = true;
  }

  function openSheet(builder, opts) {
    var s = $("sheet");
    s.className = "sheet" + (opts && opts.className ? " " + opts.className : "");
    s.replaceChildren();
    builder(s);
    $("overlay").hidden = false;
    if (!opts || !opts.noAutoFocus) {
      var first = s.querySelector("input, textarea, select, button");
      if (first) first.focus();
    }
  }

  function closeSheet() {
    activeQuickSave = null;
    $("overlay").hidden = true;
    var s = $("sheet");
    s.className = "sheet";
    s.replaceChildren();
  }

  $("overlay").addEventListener("click", function (e) {
    if (e.target === $("overlay")) closeSheet();
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !$("overlay").hidden) closeSheet();
  });

  /* Theme */
  function applyTheme(t) {
    if (t === "dark" || t === "light") {
      document.documentElement.setAttribute("data-theme", t);
      localStorage.setItem(LS_THEME, t);
    } else {
      document.documentElement.removeAttribute("data-theme");
      localStorage.removeItem(LS_THEME);
    }
    var isDark =
      t === "dark" ||
      (!t && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    $("btnTheme").textContent = isDark ? "☀️" : "🌙";
  }

  $("btnTheme").addEventListener("click", function () {
    var current = document.documentElement.getAttribute("data-theme");
    var prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var next = current ? (current === "dark" ? "light" : "dark") : prefersDark ? "light" : "dark";
    applyTheme(next);
  });

  /* Cloud Sync (Supabase) */
  function updateSyncStatus() {
    var badge = $("syncBadge");
    var dot = $("syncDot");
    var txt = $("syncText");
    var loginBtn = $("btnGoogleLogin");
    var avatar = $("avatarDot");

    if (state.user) {
      dot.classList.remove("local");
      txt.textContent = state.syncing ? "جاري المزامنة..." : "متزامن سحابيًا";
      loginBtn.hidden = true;
      var pic = state.user.user_metadata && state.user.user_metadata.avatar_url;
      var name =
        (state.user.user_metadata && state.user.user_metadata.full_name) ||
        state.user.email ||
        "ح";
      if (pic) {
        avatar.replaceChildren(
          el("img", { src: pic, alt: name, style: "width:100%;height:100%;border-radius:50%;object-fit:cover" })
        );
      } else {
        avatar.textContent = name.charAt(0);
      }
      badge.hidden = false;
    } else {
      dot.classList.add("local");
      txt.textContent = state.config.configured ? "غير مسجل (محلي)" : "حفظ محلي";
      loginBtn.hidden = false;
      avatar.textContent = "د";
    }
  }

  async function ensureShareToken() {
    if (!state.supabase || !state.user) return "";
    if (state.shareToken) return state.shareToken;
    var res = await state.supabase
      .from("user_tokens")
      .select("share_token")
      .eq("user_id", state.user.id)
      .maybeSingle();

    if (res.data && res.data.share_token) {
      state.shareToken = res.data.share_token;
      return state.shareToken;
    }
    var newTok = "raf_" + uuid().replace(/-/g, "");
    var ins = await state.supabase
      .from("user_tokens")
      .upsert({ user_id: state.user.id, share_token: newTok })
      .select("share_token")
      .single();
    if (ins.data && ins.data.share_token) {
      state.shareToken = ins.data.share_token;
    }
    return state.shareToken;
  }

  async function syncFromCloud() {
    if (!state.supabase || !state.user) return;
    state.syncing = true;
    updateSyncStatus();

    try {
      var fRes = await state.supabase
        .from("folders")
        .select("*")
        .eq("user_id", state.user.id)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });

      var lRes = await state.supabase
        .from("links")
        .select("*")
        .eq("user_id", state.user.id)
        .order("created_at", { ascending: false });

      if (fRes.error) throw fRes.error;
      if (lRes.error) throw lRes.error;

      var cloudFolders = fRes.data || [];
      var cloudLinks = lRes.data || [];

      // First-time cloud setup: seed defaults or migrate local items
      if (!cloudFolders.length && !cloudLinks.length) {
        var localFolders = state.folders.length ? state.folders : seedDefaultFolders();
        var folderPayload = localFolders.map(function (f, i) {
          return {
            id: f.id,
            user_id: state.user.id,
            name: f.name,
            color: f.color,
            emoji: f.emoji || "📁",
            position: i
          };
        });
        var insFolders = await state.supabase.from("folders").insert(folderPayload).select("*");
        cloudFolders = insFolders.data || folderPayload;

        if (state.links.length) {
          var linkPayload = state.links.map(function (l) {
            return {
              id: l.id,
              user_id: state.user.id,
              folder_id: l.folder_id,
              url: l.url,
              url_key: l.url_key || normalizeUrlKey(l.url),
              title: l.title || "",
              note: l.note || "",
              thumbnail_url: l.thumbnail_url || "",
              favicon_url: l.favicon_url || "",
              platform: l.platform || detectPlatform(l.url).k,
              seen: !!l.seen
            };
          });
          var insLinks = await state.supabase.from("links").insert(linkPayload).select("*");
          cloudLinks = insLinks.data || linkPayload;
        }
      }

      if (pendingCloudLinks.length) {
        var existingKeys = {};
        cloudLinks.forEach(function (cl) {
          existingKeys[cl.url_key || normalizeUrlKey(cl.url)] = true;
        });
        var toFlush = pendingCloudLinks.filter(function (p) {
          return !existingKeys[p.item.url_key || normalizeUrlKey(p.item.url)];
        });
        pendingCloudLinks = [];
        if (toFlush.length) {
          var flushPayload = toFlush.map(function (p) {
            var resolvedFolderId = p.item.folder_id;
            var matchById = cloudFolders.find(function (f) { return f.id === resolvedFolderId; });
            if (!matchById && p.folderName) {
              var matchByName = cloudFolders.find(function (f) { return f.name === p.folderName; });
              resolvedFolderId = matchByName ? matchByName.id : (cloudFolders[0] && cloudFolders[0].id) || null;
            }
            p.item.folder_id = resolvedFolderId;
            return {
              id: p.item.id,
              user_id: state.user.id,
              folder_id: resolvedFolderId,
              url: p.item.url,
              url_key: p.item.url_key || normalizeUrlKey(p.item.url),
              title: p.item.title || "",
              note: p.item.note || "",
              thumbnail_url: p.item.thumbnail_url || "",
              favicon_url: p.item.favicon_url || "",
              platform: p.item.platform || detectPlatform(p.item.url).k,
              seen: !!p.item.seen
            };
          });
          var insPending = await state.supabase.from("links").insert(flushPayload).select("*");
          var savedPending = insPending.data || flushPayload;
          cloudLinks = savedPending.concat(cloudLinks);
        }
      }

      state.folders = cloudFolders;
      state.links = cloudLinks;
      saveLocal();
      await ensureShareToken();
    } catch (err) {
      toast("تعذر التحديث من السحابة حاليًا");
    } finally {
      state.syncing = false;
      updateSyncStatus();
      render();
      if (activeQuickSave && !$("overlay").hidden) {
        openQuickSaveSheet(activeQuickSave.urls, activeQuickSave.title);
      }
    }
  }

  function subscribeRealtime() {
    if (!state.supabase || !state.user || state.realtimeChannel) return;
    state.realtimeChannel = state.supabase
      .channel("linky-sync")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "links", filter: "user_id=eq." + state.user.id },
        function () {
          syncFromCloud();
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "folders", filter: "user_id=eq." + state.user.id },
        function () {
          syncFromCloud();
        }
      )
      .subscribe();
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function initCloud() {
    try {
      var r = await fetch("/api/config");
      if (r.ok) state.config = await r.json();
    } catch (_) {}

    updateSyncStatus();
    if (!state.config.configured) return;

    try {
      if (!window.supabase) {
        await loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js");
      }
      state.supabase = window.supabase.createClient(
        state.config.supabaseUrl,
        state.config.supabaseAnonKey
      );
      var sess = await state.supabase.auth.getSession();
      state.user = sess.data && sess.data.session ? sess.data.session.user : null;
      updateSyncStatus();
      if (state.user) {
        await syncFromCloud();
        subscribeRealtime();
      }
      state.supabase.auth.onAuthStateChange(async function (_event, session) {
        var nextUser = session ? session.user : null;
        var changed = (nextUser && nextUser.id) !== (state.user && state.user.id);
        state.user = nextUser;
        updateSyncStatus();
        if (state.user && changed) {
          await syncFromCloud();
          subscribeRealtime();
        }
      });
    } catch (_) {}
  }

  async function signInWithGoogle() {
    if (!state.config.configured || !state.supabase) {
      openSheet(function (s) {
        s.append(
          el("h3", { text: "تسجيل الدخول بجوجل" }),
          el("p", {
            text: "الربط السحابي هيتفعّل فور ما نضيف مفاتيح سوبابيز في إعدادات الاستضافة. حاليًا كل شغلك ومجلداتك محفوظة بأمان على جهازك."
          }),
          el("button", { class: "primary", type: "button", text: "تمام", onclick: closeSheet })
        );
      });
      return;
    }
    var redirectTo = location.origin + location.pathname;
    await state.supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: redirectTo }
    });
  }

  /* Preview / Thumbnail Enrichment */
  async function enrichLink(link, forceRefresh) {
    try {
      var res = await fetch("/api/preview?url=" + encodeURIComponent(link.url));
      if (!res.ok) return;
      var data = await res.json();
      var changed = false;
      var hasCustomThumb = link.thumbnail_url && link.thumbnail_url.indexOf("data:image/jpeg") === 0;
      var hasFallbackSvg = link.thumbnail_url && link.thumbnail_url.indexOf("data:image/svg+xml") === 0;
      if (data.thumbnail_url && (!link.thumbnail_url || hasFallbackSvg || (forceRefresh && !hasCustomThumb))) {
        link.thumbnail_url = data.thumbnail_url;
        changed = true;
      }
      if (data.favicon_url && !link.favicon_url) {
        link.favicon_url = data.favicon_url;
        changed = true;
      }
      if (data.title && !link.title) {
        var cleaned = cleanClientTitle(data.title, link.url);
        if (cleaned) {
          link.title = cleaned;
          changed = true;
        }
      }
      if (data.platform && link.platform !== data.platform) {
        link.platform = data.platform;
        changed = true;
      }
      if (!link.thumbnail_url) {
        link.thumbnail_url = buildSvgFallbackThumb(link.url, link.title);
        changed = true;
      }
      if (changed) {
        saveLocal();
        render();
        if (state.supabase && state.user) {
          await state.supabase
            .from("links")
            .update({
              title: link.title,
              thumbnail_url: link.thumbnail_url,
              favicon_url: link.favicon_url,
              platform: link.platform
            })
            .eq("id", link.id)
            .eq("user_id", state.user.id);
        }
      }
    } catch (_) {}
  }

  /* Folder & Link CRUD */
  async function upsertFolder(folder, isNew) {
    if (isNew) {
      state.folders.push(folder);
    } else {
      var idx = state.folders.findIndex(function (f) { return f.id === folder.id; });
      if (idx !== -1) state.folders[idx] = folder;
    }
    saveLocal();
    render();

    if (state.supabase && state.user) {
      var payload = {
        id: folder.id,
        user_id: state.user.id,
        name: folder.name,
        color: folder.color,
        emoji: folder.emoji,
        position: folder.position || 0
      };
      if (isNew) await state.supabase.from("folders").insert(payload);
      else await state.supabase.from("folders").update(payload).eq("id", folder.id).eq("user_id", state.user.id);
    }
  }

  async function persistFolderOrder() {
    state.folders.forEach(function (f, i) {
      f.position = i;
    });
    saveLocal();
    if (state.supabase && state.user) {
      await Promise.all(
        state.folders.map(function (f, i) {
          return state.supabase
            .from("folders")
            .update({ position: i })
            .eq("id", f.id)
            .eq("user_id", state.user.id);
        })
      );
    }
  }

  async function updateLinkItem(link, patch) {
    if (patch.title !== undefined) link.title = patch.title;
    if (patch.thumbnail_url !== undefined) link.thumbnail_url = patch.thumbnail_url;
    if (patch.folder_id !== undefined) link.folder_id = patch.folder_id;
    if (patch.note !== undefined) link.note = patch.note;
    saveLocal();
    render();
    if (state.supabase && state.user) {
      await state.supabase
        .from("links")
        .update({
          title: link.title,
          thumbnail_url: link.thumbnail_url,
          folder_id: link.folder_id,
          note: link.note
        })
        .eq("id", link.id)
        .eq("user_id", state.user.id);
    }
  }

  async function summarizeLink(link, forceRefresh) {
    if (!link || summarizingIds[link.id]) return;
    if (link.note && !forceRefresh) {
      expandedSummaries[link.id] = !expandedSummaries[link.id];
      render();
      return;
    }

    summarizingIds[link.id] = true;
    expandedSummaries[link.id] = true;
    render();

    try {
      var res = await fetch("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: link.url,
          title: link.title || ""
        })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok || !data.summary) {
        toast(data.error || "تعذر تلخيص اللينك حالياً");
        return;
      }
      await updateLinkItem(link, { note: data.summary });
      toast("تم تلخيص اللينك وحفظه");
    } catch (_) {
      toast("تعذر الاتصال بخدمة التلخيص");
    } finally {
      delete summarizingIds[link.id];
      render();
    }
  }

  async function deleteFolder(folder) {
    var idx = state.folders.findIndex(function (f) { return f.id === folder.id; });
    if (idx === -1) return;
    state.folders.splice(idx, 1);
    state.links.forEach(function (l) {
      if (l.folder_id === folder.id) l.folder_id = null;
    });
    if (state.activeFolderId === folder.id) {
      state.activeFolderId = null;
      state.view = "folders";
    }
    saveLocal();
    render();
    if (state.supabase && state.user) {
      await state.supabase.from("folders").delete().eq("id", folder.id).eq("user_id", state.user.id);
    }
    toast("اتمسح المجلد");
  }

  async function addLinks(urls, folderId, customTitle, customThumb) {
    var have = {};
    state.links.forEach(function (l) {
      have[l.url_key || normalizeUrlKey(l.url)] = true;
    });
    var added = 0;
    var dup = 0;
    var newItems = [];

    urls.forEach(function (u) {
      var k = normalizeUrlKey(u);
      if (have[k]) {
        dup++;
        return;
      }
      have[k] = true;
      var itemTitle = urls.length === 1 ? (customTitle || "") : "";
      var itemThumb = (urls.length === 1 && customThumb) ? customThumb : buildSvgFallbackThumb(u, itemTitle);
      var item = {
        id: uuid(),
        folder_id: folderId || null,
        url: u,
        url_key: k,
        title: itemTitle,
        note: "",
        thumbnail_url: itemThumb,
        favicon_url: "",
        platform: detectPlatform(u).k,
        seen: false,
        created_at: new Date().toISOString()
      };
      state.links.unshift(item);
      newItems.push(item);
      added++;
    });

    saveLocal();
    render();

    if (state.supabase && state.user && newItems.length) {
      var rows = newItems.map(function (l) {
        return {
          id: l.id,
          user_id: state.user.id,
          folder_id: l.folder_id,
          url: l.url,
          url_key: l.url_key,
          title: l.title,
          note: l.note,
          thumbnail_url: l.thumbnail_url,
          favicon_url: l.favicon_url,
          platform: l.platform,
          seen: l.seen
        };
      });
      await state.supabase.from("links").insert(rows);
    } else if (newItems.length) {
      var chosenFolder = state.folders.find(function (f) { return f.id === folderId; });
      var chosenFolderName = chosenFolder ? chosenFolder.name : "";
      newItems.forEach(function (item) {
        pendingCloudLinks.push({ item: item, folderName: chosenFolderName });
      });
    }

    newItems.forEach(function (item) {
      var needsEnrich = !item.title || !item.thumbnail_url || item.thumbnail_url.indexOf("data:image/svg+xml") === 0;
      if (needsEnrich) enrichLink(item, false);
    });

    return { added: added, dup: dup };
  }

  async function toggleSeen(link) {
    link.seen = !link.seen;
    saveLocal();
    render();
    if (state.supabase && state.user) {
      await state.supabase
        .from("links")
        .update({ seen: link.seen })
        .eq("id", link.id)
        .eq("user_id", state.user.id);
    }
  }

  async function removeLink(link) {
    var idx = state.links.indexOf(link);
    if (idx === -1) return;
    state.links.splice(idx, 1);
    saveLocal();
    render();
    if (state.supabase && state.user) {
      await state.supabase.from("links").delete().eq("id", link.id).eq("user_id", state.user.id);
    }
    toast("اتحذف اللينك", "تراجع", async function () {
      state.links.splice(Math.min(idx, state.links.length), 0, link);
      saveLocal();
      render();
      if (state.supabase && state.user) {
        await state.supabase.from("links").insert({
          id: link.id,
          user_id: state.user.id,
          folder_id: link.folder_id,
          url: link.url,
          url_key: link.url_key || normalizeUrlKey(link.url),
          title: link.title,
          note: link.note,
          thumbnail_url: link.thumbnail_url,
          favicon_url: link.favicon_url,
          platform: link.platform,
          seen: link.seen
        });
      }
    });
  }

  /* UI Modals */
  function openFolderEditor(existing) {
    var isNew = !existing;
    var nameVal = existing ? existing.name : "";
    var colorVal = existing ? existing.color : DEFAULT_COLORS[state.folders.length % DEFAULT_COLORS.length];
    var emojiVal = existing ? existing.emoji || "📁" : QUICK_EMOJIS[state.folders.length % QUICK_EMOJIS.length];

    openSheet(function (s) {
      s.append(el("h3", { text: isNew ? "مجلد جديد" : "تعديل المجلد" }));

      var nameIn = el("input", {
        class: "field",
        type: "text",
        placeholder: "اسم المجلد (مثلاً: أفكار، شغل، تصميم)",
        value: nameVal
      });

      var emojiIn = el("input", {
        class: "field emoji-input",
        type: "text",
        maxlength: "8",
        value: emojiVal,
        "aria-label": "إيموجي المجلد"
      });

      var row1 = el("div", { class: "sheet-row" }, el("div", { class: "grow" }, nameIn), emojiIn);
      s.append(row1);

      var emojiQuick = el("div", { class: "emoji-quick" });
      QUICK_EMOJIS.forEach(function (em) {
        emojiQuick.append(
          el("button", {
            type: "button",
            text: em,
            onclick: function () {
              emojiIn.value = em;
            }
          })
        );
      });
      s.append(el("p", { text: "اختار إيموجي سريع أو اكتب أي إيموجي من الكيبورد:" }), emojiQuick);

      var swatches = el("div", { class: "color-swatches" });
      var colorPicker = el("input", {
        class: "color-picker-input",
        type: "color",
        value: colorVal,
        title: "لون مخصص"
      });

      function setSelectedColor(c) {
        colorVal = c;
        colorPicker.value = c;
        swatches.querySelectorAll(".swatch").forEach(function (b) {
          b.setAttribute("aria-checked", b.dataset.c === c ? "true" : "false");
        });
      }

      DEFAULT_COLORS.forEach(function (c) {
        var btn = el("button", {
          type: "button",
          class: "swatch",
          "data-c": c,
          "aria-checked": c.toLowerCase() === colorVal.toLowerCase() ? "true" : "false",
          style: "background:" + c,
          onclick: function () {
            setSelectedColor(c);
          }
        });
        swatches.append(btn);
      });

      colorPicker.addEventListener("input", function () {
        setSelectedColor(colorPicker.value);
      });
      swatches.append(colorPicker);
      s.append(el("p", { text: "لون المجلد:" }), swatches);

      var msg = el("div", { class: "msg" });
      s.append(msg);

      var saveBtn = el("button", {
        class: "primary",
        type: "button",
        text: isNew ? "إنشاء المجلد" : "حفظ التعديلات",
        onclick: async function () {
          var n = nameIn.value.trim();
          if (!n) {
            msg.className = "msg err";
            msg.textContent = "اكتب اسم المجلد الأول";
            nameIn.focus();
            return;
          }
          var folderObj = {
            id: existing ? existing.id : uuid(),
            name: n,
            color: colorVal,
            emoji: emojiIn.value.trim() || "📁",
            position: existing ? existing.position : state.folders.length
          };
          closeSheet();
          await upsertFolder(folderObj, isNew);
          toast(isNew ? "اتعمل المجلد" : "اتحدّث المجلد");
        }
      });

      var actions = el("div", { class: "sheet-row" }, saveBtn);
      if (!isNew) {
        actions.append(
          el("button", {
            class: "ghost",
            type: "button",
            style: "color:var(--danger)",
            text: "حذف المجلد",
            onclick: async function () {
              closeSheet();
              await deleteFolder(existing);
            }
          })
        );
      }
      actions.append(el("button", { class: "ghost", type: "button", text: "إلغاء", onclick: closeSheet }));
      s.append(actions);
    });
  }

  function openAddLinkModal(defaultFolderId, prefillUrls, prefillTitle) {
    openSheet(function (s) {
      s.append(el("h3", { text: "إضافة لينك جديد" }));

      var ta = el("textarea", {
        class: "field",
        placeholder: "الصق لينك أو كذا لينك، كل لينك في سطر",
        value: prefillUrls ? prefillUrls.join("\n") : ""
      });
      if (prefillUrls) ta.value = prefillUrls.join("\n");

      var pasteBtn = el("button", {
        class: "ghost",
        type: "button",
        text: "الصق من الحافظة",
        onclick: function () {
          if (!navigator.clipboard || !navigator.clipboard.readText) {
            toast("الصق يدويًا في الخانة");
            return;
          }
          navigator.clipboard.readText().then(
            function (t) {
              if (!t || !t.trim()) return toast("الحافظة فاضية");
              ta.value = ta.value ? ta.value.trim() + "\n" + t.trim() : t.trim();
            },
            function () {
              toast("الصق يدويًا في الخانة");
            }
          );
        }
      });

      var titleIn = el("input", {
        class: "field",
        type: "text",
        placeholder: "عنوان مخصص (اختياري)"
      });
      if (prefillTitle) titleIn.value = prefillTitle;

      var sel = el("select", { class: "field" });
      if (!state.folders.length) {
        sel.append(el("option", { value: "", text: "عام" }));
      } else {
        state.folders.forEach(function (f) {
          sel.append(el("option", { value: f.id, text: (f.emoji || "📁") + " " + f.name }));
        });
      }
      if (defaultFolderId) sel.value = defaultFolderId;

      var msg = el("div", { class: "msg" });

      var submitBtn = el("button", {
        class: "primary",
        type: "button",
        text: "حفظ وجلب الصورة",
        onclick: async function () {
          var urls = extractLinks(ta.value);
          if (!urls.length) {
            msg.className = "msg err";
            msg.textContent = "الصق رابط صحيح بيبدأ بـ https";
            return;
          }
          var fId = sel.value || (state.folders[0] && state.folders[0].id) || null;
          closeSheet();
          var r = await addLinks(urls, fId, titleIn.value.trim());
          toast(r.added ? "اتحفظ وجاري سحب الصورة..." : "اللينك ده موجود قبل كده");
        }
      });

      s.append(
        el("div", { class: "sheet-row" }, pasteBtn),
        ta,
        titleIn,
        sel,
        msg,
        el("div", { class: "sheet-row" }, submitBtn, el("button", { class: "ghost", type: "button", text: "إلغاء", onclick: closeSheet }))
      );
    });
  }

  function openQuickSaveSheet(urls, prefillTitle) {
    var initialUrls = Array.isArray(urls) ? urls.filter(Boolean) : [];
    activeQuickSave = { urls: initialUrls.slice(), title: prefillTitle || "" };

    var draft = {
      urls: initialUrls.slice(),
      title: prefillTitle ? cleanClientTitle(prefillTitle, initialUrls[0]) : "",
      userEditedTitle: false,
      thumbUrl: initialUrls[0] ? buildSvgFallbackThumb(initialUrls[0], prefillTitle || "") : "",
      userUploadedThumb: false,
      loadingPreview: false,
      editOpen: false
    };

    var fetchToken = 0;

    openSheet(function (s) {
      s.append(el("h3", { text: "حفظ سريع" }));

      // Top 1-line URL bar (16px font so zero iOS zoom)
      var urlInput = el("input", {
        class: "field",
        type: "url",
        inputmode: "url",
        placeholder: "الصق اللينك هنا...",
        value: draft.urls.join(" ")
      });

      var pasteMiniBtn = el("button", {
        class: "qs-paste-mini",
        type: "button",
        text: "لصق",
        onclick: async function () {
          if (navigator.clipboard && navigator.clipboard.readText) {
            try {
              var txt = await navigator.clipboard.readText();
              var found = extractLinks(txt);
              if (found.length) {
                urlInput.value = found.join(" ");
                setUrls(found);
                return;
              }
            } catch (_) {}
          }
          urlInput.focus();
          toast("اضغط جوّه الخانة واعمل لصق");
        }
      });

      s.append(el("div", { class: "qs-url-bar" }, urlInput, pasteMiniBtn));

      // Split layout (RTL: first child = Right column = Folders; second child = Left column = Card Preview + Edit)
      var split = el("div", { class: "qs-split" });

      // RIGHT COLUMN: Colored Categories / Folders
      var foldersCol = el("div", { class: "qs-folders-col" });
      foldersCol.append(el("div", { class: "quick-save-label", text: "اختار المجلد" }));
      var foldersListEl = el("div", { class: "qs-folders-list" });
      var foldersList = state.folders.length ? state.folders : seedDefaultFolders();

      foldersList.forEach(function (f) {
        var isCurrent = state.view === "folder" && state.activeFolderId === f.id;
        var chip = el(
          "button",
          {
            class: "quick-folder-chip" + (isCurrent ? " active-hint" : ""),
            type: "button",
            style: "--chip-color:" + (f.color || "#EC622E"),
            onclick: async function () {
              var parsed = extractLinks(urlInput.value);
              var targetUrls = parsed.length ? parsed : draft.urls;
              if (!targetUrls.length) {
                toast("الصق رابط صحيح الأول");
                urlInput.focus();
                return;
              }
              var finalTitle = draft.title.trim() || cleanClientTitle("", targetUrls[0]);
              var finalThumb = draft.thumbUrl || buildSvgFallbackThumb(targetUrls[0], finalTitle);
              closeSheet();
              var r = await addLinks(targetUrls, f.id, finalTitle, finalThumb);
              if (r.added) {
                toast("اتحفظ في " + (f.emoji || "📁") + " " + f.name);
              } else {
                toast("اللينك ده محفوظ عندك قبل كده");
              }
            }
          },
          el("span", { class: "chip-emoji", text: f.emoji || "📁" }),
          el("span", { class: "chip-name", text: f.name })
        );
        foldersListEl.append(chip);
      });

      foldersListEl.append(
        el(
          "button",
          {
            class: "quick-folder-chip add-chip",
            type: "button",
            onclick: function () {
              var savedUrls = draft.urls.slice();
              var savedTitle = draft.title;
              openFolderEditor(null);
              var prevLen = state.folders.length;
              var checkTimer = setInterval(function () {
                if (state.folders.length > prevLen) {
                  clearInterval(checkTimer);
                  openQuickSaveSheet(savedUrls, savedTitle);
                } else if ($("overlay").hidden) {
                  clearInterval(checkTimer);
                }
              }, 250);
            }
          },
          el("span", { text: "+ مجلد جديد" })
        )
      );

      foldersCol.append(foldersListEl);

      // LEFT COLUMN: Live Card Preview + Mandatory Thumbnail + Edit Button underneath
      var previewCol = el("div", { class: "qs-preview-col" });
      previewCol.append(el("div", { class: "quick-save-label", text: "معاينة الكرت" }));

      var cardPreview = el("div", { class: "qs-card-preview" });
      var thumbWrap = el("div", { class: "qs-card-thumb" });
      var thumbImg = el("img", { alt: "معاينة الصورة المصغرة", referrerpolicy: "no-referrer" });
      var loadingOverlay = el("div", { class: "qs-card-loading", text: "جاري سحب الصورة..." });
      loadingOverlay.hidden = true;
      var platBadge = el("span", { class: "thumb-plat" });
      thumbWrap.append(thumbImg, loadingOverlay, platBadge);

      var cardTitleEl = el("h4", { class: "qs-card-title" });
      var cardDomainEl = el("div", { class: "qs-card-domain" });
      cardPreview.append(
        thumbWrap,
        el("div", { class: "qs-card-body" }, cardTitleEl, cardDomainEl)
      );

      var editBtn = el("button", {
        class: "qs-edit-btn",
        type: "button",
        "aria-expanded": "false",
        html: ICON.edit + "تعديل",
        onclick: function () {
          draft.editOpen = !draft.editOpen;
          editPanel.hidden = !draft.editOpen;
          editBtn.setAttribute("aria-expanded", draft.editOpen ? "true" : "false");
          if (draft.editOpen) titleEditIn.value = draft.title;
        }
      });

      previewCol.append(cardPreview, editBtn);
      split.append(foldersCol, previewCol);
      s.append(split);

      // Inline Edit Panel (title rename + custom thumbnail upload from device)
      var editPanel = el("div", { class: "qs-edit-panel", hidden: true });
      var titleEditIn = el("input", {
        class: "field",
        type: "text",
        placeholder: "اكتب عنوان مخصص للينك...",
        value: draft.title
      });
      titleEditIn.addEventListener("input", function () {
        draft.title = titleEditIn.value;
        draft.userEditedTitle = true;
        refreshPreviewUI();
      });

      var thumbFileIn = el("input", { type: "file", accept: "image/*", hidden: true });
      thumbFileIn.addEventListener("change", async function () {
        var file = thumbFileIn.files && thumbFileIn.files[0];
        if (!file) return;
        try {
          var dataUrl = await compressUploadedImage(file);
          draft.thumbUrl = dataUrl;
          draft.userUploadedThumb = true;
          refreshPreviewUI();
          toast("تم تحديث الصورة المصغرة");
        } catch (_) {
          toast("تعذر قراءة الصورة، جرّب صورة تانية");
        }
        thumbFileIn.value = "";
      });

      var uploadThumbBtn = el("button", {
        class: "qs-upload-btn",
        type: "button",
        html: ICON.image + "تغيير الصورة المصغرة من جهازي",
        onclick: function () {
          thumbFileIn.click();
        }
      });

      editPanel.append(
        el("div", { class: "quick-save-label", text: "تعديل العنوان أو الصورة" }),
        titleEditIn,
        uploadThumbBtn,
        thumbFileIn
      );
      s.append(editPanel);

      s.append(
        el(
          "div",
          { class: "quick-save-footer" },
          el("button", { class: "ghost", type: "button", text: "إغلاق", onclick: closeSheet })
        )
      );

      function refreshPreviewUI() {
        var u = draft.urls[0] || "";
        var plat = detectPlatform(u);
        var fallbackSvg = buildSvgFallbackThumb(u || "https://linkshelf-pi.vercel.app", draft.title || (u ? plat.n : "لينكي"));
        var displaySrc = draft.thumbUrl ? getThumbDisplaySrc(draft.thumbUrl) : fallbackSvg;

        thumbImg.onerror = function () {
          if (draft.thumbUrl && thumbImg.src !== draft.thumbUrl && draft.thumbUrl.indexOf("http") === 0) {
            thumbImg.onerror = function () {
              thumbImg.onerror = null;
              thumbImg.src = fallbackSvg;
            };
            thumbImg.src = draft.thumbUrl;
          } else {
            thumbImg.onerror = null;
            thumbImg.src = fallbackSvg;
          }
        };
        thumbImg.src = displaySrc;
        loadingOverlay.hidden = !draft.loadingPreview;

        platBadge.replaceChildren(
          el("span", { class: "dot", style: "background:var(--p-" + plat.k + ")" }),
          document.createTextNode(u ? plat.n : "لينكي")
        );

        cardTitleEl.textContent = draft.title.trim() || (u ? shortUrl(u) : "الصق رابط عشان تشوف المعاينة");
        cardDomainEl.textContent = u ? shortUrl(u) : "بانتظار الرابط...";
      }

      async function fetchLivePreview(targetUrl) {
        if (!targetUrl) return;
        var myTok = ++fetchToken;
        draft.loadingPreview = true;
        refreshPreviewUI();
        try {
          var res = await fetch("/api/preview?url=" + encodeURIComponent(targetUrl));
          if (myTok !== fetchToken) return;
          if (res.ok) {
            var data = await res.json();
            if (myTok !== fetchToken) return;
            if (!draft.userEditedTitle && data.title) {
              var cleaned = cleanClientTitle(data.title, targetUrl);
              if (cleaned) {
                draft.title = cleaned;
                titleEditIn.value = cleaned;
              }
            }
            if (!draft.userUploadedThumb && data.thumbnail_url) {
              draft.thumbUrl = data.thumbnail_url;
            }
          }
        } catch (_) {}
        if (myTok !== fetchToken) return;
        if (!draft.thumbUrl) {
          draft.thumbUrl = buildSvgFallbackThumb(targetUrl, draft.title);
        }
        draft.loadingPreview = false;
        refreshPreviewUI();
      }

      function setUrls(nextUrls) {
        draft.urls = nextUrls.slice();
        activeQuickSave = { urls: nextUrls.slice(), title: draft.title };
        if (!draft.userUploadedThumb && nextUrls[0]) {
          draft.thumbUrl = buildSvgFallbackThumb(nextUrls[0], draft.title);
        }
        refreshPreviewUI();
        if (nextUrls[0]) fetchLivePreview(nextUrls[0]);
      }

      urlInput.addEventListener("input", function () {
        var found = extractLinks(urlInput.value);
        if (found.length && found[0] !== draft.urls[0]) {
          setUrls(found);
        } else if (!found.length) {
          draft.urls = [];
          refreshPreviewUI();
        }
      });

      urlInput.addEventListener("paste", function () {
        setTimeout(function () {
          var found = extractLinks(urlInput.value);
          if (found.length) setUrls(found);
        }, 20);
      });

      refreshPreviewUI();
      if (draft.urls[0]) {
        fetchLivePreview(draft.urls[0]);
      }
    }, { className: "qs-sheet", noAutoFocus: true });
  }

  function openLinkEditor(link) {
    var draftThumb = link.thumbnail_url || buildSvgFallbackThumb(link.url, link.title);
    openSheet(function (s) {
      s.append(el("h3", { text: "تعديل اللينك" }));

      var thumbBox = el("div", { class: "qs-card-thumb", style: "border-radius:14px;" });
      var previewImg = el("img", {
        src: getThumbDisplaySrc(draftThumb),
        alt: link.title || "معاينة",
        referrerpolicy: "no-referrer"
      });
      previewImg.onerror = function () {
        previewImg.onerror = null;
        previewImg.src = buildSvgFallbackThumb(link.url, link.title);
      };
      thumbBox.append(previewImg);

      var titleIn = el("input", {
        class: "field",
        type: "text",
        placeholder: "عنوان اللينك",
        value: link.title || ""
      });

      var folderSel = el("select", { class: "field" });
      state.folders.forEach(function (f) {
        folderSel.append(el("option", { value: f.id, text: (f.emoji || "📁") + " " + f.name }));
      });
      if (link.folder_id) folderSel.value = link.folder_id;

      var fileIn = el("input", { type: "file", accept: "image/*", hidden: true });
      fileIn.addEventListener("change", async function () {
        var f = fileIn.files && fileIn.files[0];
        if (!f) return;
        try {
          draftThumb = await compressUploadedImage(f);
          previewImg.src = draftThumb;
          toast("جاهز للحفظ بالصورة الجديدة");
        } catch (_) {
          toast("تعذر قراءة الصورة");
        }
        fileIn.value = "";
      });

      var uploadBtn = el("button", {
        class: "qs-upload-btn",
        type: "button",
        html: ICON.image + "تغيير الصورة المصغرة من جهازي",
        onclick: function () { fileIn.click(); }
      });

      var saveBtn = el("button", {
        class: "primary",
        type: "button",
        text: "حفظ التعديلات",
        onclick: async function () {
          var nextTitle = titleIn.value.trim();
          var nextThumb = draftThumb || buildSvgFallbackThumb(link.url, nextTitle);
          var nextFolder = folderSel.value || link.folder_id;
          closeSheet();
          await updateLinkItem(link, {
            title: nextTitle,
            thumbnail_url: nextThumb,
            folder_id: nextFolder
          });
          toast("تم تحديث اللينك");
        }
      });

      s.append(
        thumbBox,
        uploadBtn,
        fileIn,
        titleIn,
        folderSel,
        el("div", { class: "sheet-row" }, saveBtn, el("button", { class: "ghost", type: "button", text: "إلغاء", onclick: closeSheet }))
      );
    }, { noAutoFocus: true });
  }

  function handleNavAdd() {
    openQuickSaveSheet([], "");
    if (navigator.permissions && navigator.permissions.query && navigator.clipboard && navigator.clipboard.readText) {
      navigator.permissions.query({ name: "clipboard-read" }).then(function (perm) {
        if (!perm || perm.state !== "granted") return;
        return navigator.clipboard.readText().then(function (clip) {
          var urls = extractLinks(clip);
          if (!urls.length) return;
          var input = document.querySelector(".qs-url-bar input");
          if (input && !input.value.trim()) {
            input.value = urls.join(" ");
            input.dispatchEvent(new Event("input", { bubbles: true }));
          }
        });
      }).catch(function () {});
    }
  }

  function isIOS() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }

  function isStandalone() {
    return (
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true
    );
  }

  function openAddToScreenGuide() {
    if (deferredInstall) {
      deferredInstall.prompt();
      deferredInstall.userChoice.then(
        function () {
          deferredInstall = null;
          renderQuickStrip();
        },
        function () {}
      );
      return;
    }
    openSheet(function (s) {
      s.append(el("h3", { text: "أضف Linky للشاشة الرئيسية" }));
      if (isIOS()) {
        s.append(
          el("p", { text: "بسبب نظام سفاري على الآيفون، التثبيت بيتم في خطوتين بس:" }),
          el(
            "ol",
            { class: "guide-steps" },
            el("li", { text: "اضغط على أيقونة المشاركة في شريط سفاري تحت (المربع اللي طالع منه سهم لفوق)." }),
            el("li", { text: "انزل تحت واختار \"إضافة إلى الشاشة الرئيسية\" ثم اضغط إضافة." })
          )
        );
      } else {
        s.append(
          el("p", { text: "لتثبيت التطبيق على جهازك:" }),
          el(
            "ol",
            { class: "guide-steps" },
            el("li", { text: "افتح قايمة المتصفح من فوق." }),
            el("li", { text: "اختار \"تثبيت التطبيق\" أو \"إضافة إلى الشاشة الرئيسية\"." })
          )
        );
      }
      s.append(el("button", { class: "primary", type: "button", text: "تمام", onclick: closeSheet }));
    }, { noAutoFocus: true });
  }

  async function openShortcutModal() {
    if (state.user && !state.shareToken) {
      await ensureShareToken();
    }
    var quickBase = location.origin + location.pathname.replace(/index\.html$/, "");
    if (!quickBase.endsWith("/")) quickBase += "/";
    var quickSavePrefix = quickBase + "?save=";
    var endpoint = location.origin + "/api/share";
    var foldersEndpoint = location.origin + "/api/shortcut-folders";
    var tok = state.shareToken || "سجّل دخول بجوجل الأول لتوليد مفتاحك";

    openSheet(function (s) {
      s.append(
        el("h3", { text: "اختصار الآيفون السريع" }),
        el("p", { text: "خطوتين بس في تطبيق الاختصارات بدون أي مفاتيح سرية." })
      );

      s.append(
        el("div", { class: "token-box", text: quickSavePrefix }),
        el(
          "div",
          { class: "sheet-row" },
          el("button", {
            class: "primary",
            type: "button",
            text: "نسخ الرابط السريع",
            onclick: function () {
              if (navigator.clipboard) navigator.clipboard.writeText(quickSavePrefix);
              toast("اتنسخ الرابط السريع");
            }
          }),
          el("button", {
            class: "ghost",
            type: "button",
            text: "جرّب الحفظ السريع دلوقتي",
            onclick: function () {
              openQuickSaveSheet(["https://www.youtube.com/watch?v=dQw4w9WgXcQ"], "تجربة الحفظ السريع");
            }
          })
        ),
        el(
          "ol",
          { class: "guide-steps" },
          el("li", { text: "افتح تطبيق Shortcuts واضغط + لعمل اختصار جديد." }),
          el("li", { text: "اضغط علامة المعلومات تحت وفعّل Show in Share Sheet." }),
          el("li", { text: "أضف خطوة URL والصق الرابط اللي فوق وجنبه مباشرة Shortcut Input." }),
          el("li", { text: "أضف تحتها خطوة Open URLs واضغط Done." })
        )
      );

      var adv = el(
        "details",
        { class: "shortcut-advanced" },
        el("summary", { text: "إعدادات متقدمة للحفظ في الخلفية بالمفتاح" }),
        el(
          "div",
          { class: "shortcut-advanced-body" },
          el("div", { class: "token-box", text: tok }),
          el("div", { class: "token-box", text: foldersEndpoint + "\n" + endpoint }),
          state.user
            ? el("button", {
                class: "ghost",
                type: "button",
                text: "نسخ المفتاح السري",
                onclick: function () {
                  if (navigator.clipboard) navigator.clipboard.writeText(tok);
                  toast("اتنسخ المفتاح");
                }
              })
            : null
        )
      );

      s.append(
        adv,
        el("button", { class: "ghost", type: "button", text: "إغلاق", onclick: closeSheet })
      );
    }, { noAutoFocus: true });
  }

  function openAccountSheet() {
    openSheet(function (s) {
      s.append(el("h3", { text: "الحساب والنسخ الاحتياطي" }));
      if (state.user) {
        s.append(
          el("p", { text: "مسجل بحساب: " + (state.user.email || "") }),
          el("button", {
            class: "ghost",
            type: "button",
            text: "مزامنة الآن",
            onclick: async function () {
              closeSheet();
              await syncFromCloud();
              toast("تم التحديث");
            }
          }),
          el("button", {
            class: "ghost",
            type: "button",
            style: "color:var(--danger)",
            text: "تسجيل الخروج",
            onclick: async function () {
              if (state.supabase) await state.supabase.auth.signOut();
              state.user = null;
              state.shareToken = "";
              closeSheet();
              updateSyncStatus();
              render();
            }
          })
        );
      } else {
        s.append(
          el("button", {
            class: "primary",
            type: "button",
            text: "دخول بحساب جوجل والمزامنة",
            onclick: function () {
              closeSheet();
              signInWithGoogle();
            }
          })
        );
      }

      s.append(
        el("div", { class: "sheet-row" },
          el("button", {
            class: "ghost",
            type: "button",
            text: "تحميل نسخة احتياطية",
            onclick: downloadBackup
          }),
          el("button", {
            class: "ghost",
            type: "button",
            text: "استيراد ملف نسخة",
            onclick: function () {
              $("fileIn").click();
            }
          })
        ),
        el("button", { class: "ghost", type: "button", text: "إغلاق", onclick: closeSheet })
      );
    });
  }

  function downloadBackup() {
    var payload = JSON.stringify({ app: "raf-links", version: 2, folders: state.folders, links: state.links });
    var blob = new Blob([payload], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "linky-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    toast("اتحملت النسخة الاحتياطية");
  }

  $("fileIn").addEventListener("change", function () {
    var f = $("fileIn").files && $("fileIn").files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = async function () {
      try {
        var d = JSON.parse(String(reader.result || ""));
        if (!d || !Array.isArray(d.links)) throw new Error("bad");
        var defaultFolder = state.folders[0] ? state.folders[0].id : null;
        var urls = d.links.map(function (l) { return l.url; }).filter(Boolean);
        await addLinks(urls, defaultFolder, "");
        closeSheet();
        toast("تم استيراد اللينكات");
      } catch (_) {
        toast("الملف ده مش نسخة احتياطية صحيحة");
      }
    };
    reader.readAsText(f);
    $("fileIn").value = "";
  });

  /* Rendering */
  function buildProgressCard(seenCount, totalCount, isOverall) {
    var pct = totalCount ? Math.round((seenCount / totalCount) * 100) : 0;
    var label = isOverall ? "تقدّمك في كل المجلدات" : "تقدّمك في المجلد";
    var subText = totalCount
      ? "شفت " + seenCount + " من " + totalCount + " لينك"
      : "لسه مفيش لينكات محفوظة";

    return el(
      "section",
      { class: "progress-card" + (isOverall ? " overall" : "") },
      el(
        "div",
        { class: "progress-head" },
        el(
          "div",
          null,
          el("div", { class: "progress-label", text: label }),
          el("div", { class: "progress-sub", text: subText })
        ),
        el("span", { class: "progress-pct", text: pct + "%" })
      ),
      el(
        "div",
        {
          class: "progress-track",
          role: "progressbar",
          "aria-valuenow": String(pct),
          "aria-valuemin": "0",
          "aria-valuemax": "100"
        },
        el("div", { class: "progress-fill", style: "width:" + pct + "%" })
      )
    );
  }

  function renderQuickStrip() {
    var isHome = state.view === "folders";
    if ($("homeControls")) $("homeControls").hidden = !isHome;
    if ($("btnAddToScreen")) $("btnAddToScreen").hidden = isStandalone();
    if (isHome && $("homeProgressWrap")) {
      var totalAll = state.links.length;
      var seenAll = state.links.filter(function (l) { return !!l.seen; }).length;
      $("homeProgressWrap").replaceChildren(buildProgressCard(seenAll, totalAll, true));
    }
    updateSyncStatus();
  }

  function buildPeekCard(link, posIndex) {
    var plat = detectPlatform(link.url);
    var card = el("div", { class: "peek-card pos-" + posIndex });
    var fallbackSvg = buildSvgFallbackThumb(link.url, link.title);
    var rawThumb = link.thumbnail_url || fallbackSvg;
    var displaySrc = getThumbDisplaySrc(rawThumb);
    var img = el("img", {
      src: displaySrc,
      alt: link.title || plat.n,
      loading: "lazy",
      referrerpolicy: "no-referrer"
    });
    img.addEventListener("error", function () {
      if (rawThumb && img.src !== rawThumb && rawThumb.indexOf("http") === 0) {
        img.addEventListener("error", function () {
          img.src = fallbackSvg;
        }, { once: true });
        img.src = rawThumb;
      } else {
        img.src = fallbackSvg;
      }
    }, { once: true });
    card.append(img);
    return card;
  }

  function animateFlipSwap(grid, beforeRects) {
    var cards = grid.querySelectorAll(".folder-card");
    cards.forEach(function (node) {
      var id = node.getAttribute("data-folder-id");
      var prev = beforeRects[id];
      if (!prev) return;
      var next = node.getBoundingClientRect();
      var dx = prev.left - next.left;
      var dy = prev.top - next.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      node.style.transition = "none";
      node.style.transform = "translate(" + dx + "px, " + dy + "px)";
      requestAnimationFrame(function () {
        node.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
        node.style.transform = "";
        setTimeout(function () {
          node.style.transition = "";
        }, 230);
      });
    });
  }

  function attachFolderReorderHandlers(card, folder, grid) {
    var holdTimer = null;
    var dragging = false;
    var ghost = null;
    var startX = 0;
    var startY = 0;
    var offsetX = 0;
    var offsetY = 0;
    var activePointerId = null;

    function startDrag(clientX, clientY) {
      if (dragging) return;
      dragging = true;
      var rect = card.getBoundingClientRect();
      offsetX = clientX - rect.left;
      offsetY = clientY - rect.top;

      ghost = card.cloneNode(true);
      ghost.classList.add("folder-drag-ghost");
      ghost.style.width = rect.width + "px";
      ghost.style.height = rect.height + "px";
      ghost.style.left = rect.left + "px";
      ghost.style.top = rect.top + "px";
      document.body.appendChild(ghost);
      card.classList.add("dragging-source");
    }

    function moveDrag(clientX, clientY) {
      if (!dragging || !ghost) return;
      ghost.style.left = (clientX - offsetX) + "px";
      ghost.style.top = (clientY - offsetY) + "px";

      var siblings = Array.prototype.slice.call(grid.querySelectorAll(".folder-card"));
      var targetCard = null;
      for (var i = 0; i < siblings.length; i++) {
        var sib = siblings[i];
        if (sib === card) continue;
        var r = sib.getBoundingClientRect();
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          targetCard = sib;
          break;
        }
      }
      if (!targetCard) return;

      var fromId = card.getAttribute("data-folder-id");
      var toId = targetCard.getAttribute("data-folder-id");
      var fromIdx = state.folders.findIndex(function (x) { return x.id === fromId; });
      var toIdx = state.folders.findIndex(function (x) { return x.id === toId; });
      if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;

      // Capture rects for smooth FLIP animation
      var beforeRects = {};
      siblings.forEach(function (n) {
        beforeRects[n.getAttribute("data-folder-id")] = n.getBoundingClientRect();
      });

      var moved = state.folders.splice(fromIdx, 1)[0];
      state.folders.splice(toIdx, 0, moved);

      if (fromIdx < toIdx) {
        grid.insertBefore(card, targetCard.nextSibling);
      } else {
        grid.insertBefore(card, targetCard);
      }

      animateFlipSwap(grid, beforeRects);
    }

    function endDrag() {
      clearTimeout(holdTimer);
      holdTimer = null;
      if (dragging) {
        dragging = false;
        card.classList.remove("dragging-source");
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
        persistFolderOrder();
      }
      activePointerId = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    }

    function onMove(e) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      var dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!dragging) {
        if (state.reorderMode && dist > 6) {
          e.preventDefault();
          startDrag(e.clientX, e.clientY);
          moveDrag(e.clientX, e.clientY);
        } else if (!state.reorderMode && dist > 10) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        return;
      }
      e.preventDefault();
      moveDrag(e.clientX, e.clientY);
    }

    function onUp(e) {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      endDrag();
    }

    card.addEventListener("pointerdown", function (e) {
      if (e.button && e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest(".folder-edit-btn")) return;

      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;

      window.addEventListener("pointermove", onMove, { passive: false });
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);

      if (state.reorderMode) {
        return;
      }

      clearTimeout(holdTimer);
      holdTimer = setTimeout(function () {
        state.reorderMode = true;
        if (navigator.vibrate) {
          try { navigator.vibrate(18); } catch (_) {}
        }
        grid.classList.add("reordering");
        if (!$("reorderBanner")) {
          var banner = buildReorderBanner();
          grid.parentNode.insertBefore(banner, grid);
        }
        startDrag(startX, startY);
      }, 420);
    });

    card.addEventListener("contextmenu", function (e) {
      if (state.reorderMode || dragging) e.preventDefault();
    });
  }

  function buildReorderBanner() {
    return el(
      "div",
      { class: "reorder-banner", id: "reorderBanner" },
      el("span", { text: "اسحب المجلدات عشان ترتبها براحتك" }),
      el("button", {
        class: "reorder-done-btn",
        type: "button",
        text: "تم",
        onclick: function () {
          state.reorderMode = false;
          persistFolderOrder();
          render();
        }
      })
    );
  }

  function renderFoldersHome(container) {
    var folderMap = {};
    state.folders.forEach(function (f) { folderMap[f.id] = f; });

    // If user typed in the Home search bar, show live matching link cards
    var hq = state.homeQ.trim().toLowerCase();
    if (hq) {
      var hits = state.links.filter(function (l) {
        var hay = ((l.title || "") + " " + (l.note || "") + " " + l.url).toLowerCase();
        return hay.indexOf(hq) !== -1;
      });
      var searchGrid = el("section", { class: "links-grid" });
      if (!hits.length) {
        searchGrid.append(
          el("div", { class: "empty-box" },
            el("span", { text: "مفيش لينكات مطابقة للبحث ده." })
          )
        );
      } else {
        hits.forEach(function (l) {
          searchGrid.append(buildLinkCard(l, folderMap));
        });
      }
      container.append(searchGrid);
      return;
    }

    if (state.reorderMode) {
      container.append(buildReorderBanner());
    }

    var grid = el("section", { class: "folders-grid" + (state.reorderMode ? " reordering" : "") });
    if (!state.folders.length) {
      grid.append(
        el("div", { class: "empty-box" },
          el("span", { text: "لسه مفيش مجلدات. اعمل أول مجلد بأي لون وإيموجي تحبه!" }),
          el("button", { class: "primary", type: "button", text: "+ مجلد جديد", onclick: function () { openFolderEditor(null); } })
        )
      );
      container.append(grid);
      return;
    }

    state.folders.forEach(function (f) {
      var fLinks = state.links.filter(function (l) { return l.folder_id === f.id; });
      var latestThree = fLinks.slice(0, 3);
      var pal = getContrastPalette(f.color);

      var card = el("article", {
        class: "folder-card",
        "data-folder-id": f.id,
        style:
          "--folder-color:" + f.color +
          ";--folder-ink:" + pal.ink +
          ";--folder-muted:" + pal.muted +
          ";--folder-badge-bg:" + pal.badgeBg
      });

      card.addEventListener("click", function () {
        if (state.reorderMode) return;
        state.activeFolderId = f.id;
        state.filterSeen = "all";
        state.q = "";
        state.view = "folder";
        render();
      });

      var back = el("div", { class: "folder-back" }, el("div", { class: "folder-tab" }));
      var peek = el("div", { class: "folder-peek" });
      if (!latestThree.length) {
        peek.append(el("div", { class: "peek-empty" }));
      } else {
        latestThree.forEach(function (lnk, idx) {
          peek.append(buildPeekCard(lnk, idx));
        });
      }

      var editBtn = el("button", {
        class: "folder-edit-btn",
        type: "button",
        "aria-label": "تعديل المجلد",
        html: ICON.dots,
        onclick: function (e) {
          e.stopPropagation();
          openFolderEditor(f);
        }
      });

      var info = el("div", { class: "folder-info" },
        el("h2", { class: "folder-name", text: f.name }),
        el("span", { class: "folder-count", text: formatCountArabic(fLinks.length, "لينك", "لينكين", "لينكات") })
      );

      var emojiBadge = el("div", { class: "folder-emoji", text: f.emoji || "📁" });
      var front = el("div", { class: "folder-front" }, editBtn, info, emojiBadge);

      card.append(back, peek, front);
      attachFolderReorderHandlers(card, f, grid);
      grid.append(card);
    });

    container.append(grid);
  }

  function openLinkTarget(url) {
    var href = safeHref(url);
    if (href && href !== "#") {
      window.open(href, "_blank", "noopener,noreferrer");
    }
  }

  function buildLinkCard(l, folderMap) {
    var plat = detectPlatform(l.url);
    var card = el("article", { class: "link-card" + (l.seen ? " seen" : ""), id: "l-" + l.id });
    var displayTitle = l.title ? cleanClientTitle(l.title, l.url) || l.title : shortUrl(l.url);
    var fallbackSvg = buildSvgFallbackThumb(l.url, displayTitle);

    var thumbBox = el("div", {
      class: "thumb-box",
      role: "link",
      tabindex: "0",
      "aria-label": "فتح " + displayTitle,
      onclick: function () { openLinkTarget(l.url); }
    });
    thumbBox.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openLinkTarget(l.url);
      }
    });

    var rawThumb = l.thumbnail_url || fallbackSvg;
    var thumbSrc = getThumbDisplaySrc(rawThumb);
    var img = el("img", {
      class: "thumb-img",
      src: thumbSrc,
      alt: displayTitle || plat.n,
      loading: "lazy",
      referrerpolicy: "no-referrer"
    });
    img.addEventListener("error", function () {
      if (rawThumb && img.src !== rawThumb && rawThumb.indexOf("http") === 0) {
        img.addEventListener("error", function () {
          img.src = fallbackSvg;
          if (!retriedThumbs[l.id]) {
            retriedThumbs[l.id] = true;
            enrichLink(l, true);
          }
        }, { once: true });
        img.src = rawThumb;
      } else {
        img.src = fallbackSvg;
      }
    }, { once: true });
    thumbBox.append(img);

    thumbBox.append(
      el("span", { class: "thumb-plat" },
        el("span", { class: "dot", style: "background:var(--p-" + plat.k + ")" }),
        plat.n
      )
    );

    var titleEl = el("h3", {
      class: "link-title",
      text: displayTitle,
      onclick: function () { openLinkTarget(l.url); }
    });

    var folder = folderMap[l.folder_id];
    var showFolderPill = state.view !== "folder" && folder;
    var isSummarizing = !!summarizingIds[l.id];
    var hasSummary = !!(l.note && l.note.trim());
    var showSummaryBox = hasSummary && !!expandedSummaries[l.id];

    var summaryBox = null;
    if (showSummaryBox) {
      summaryBox = el(
        "div",
        { class: "ai-summary-box" },
        el(
          "div",
          { class: "ai-summary-head" },
          el("span", { class: "ai-summary-head-title", html: ICON.sparkle + "ملخص ذكي" }),
          el("button", {
            class: "ai-summary-refresh",
            type: "button",
            text: isSummarizing ? "جاري التحديث..." : "تحديث",
            disabled: isSummarizing,
            onclick: function (e) {
              e.stopPropagation();
              summarizeLink(l, true);
            }
          })
        ),
        el("p", { class: "ai-summary-text", text: l.note })
      );
    }

    var sumLabel = isSummarizing
      ? "جاري التلخيص..."
      : hasSummary
        ? (showSummaryBox ? "إخفاء الملخص" : "الملخص")
        : "تلخيص";

    var body = el("div", { class: "link-body" },
      titleEl,
      el("div", { class: "link-url", text: shortUrl(l.url), title: l.url }),
      summaryBox,
      showFolderPill ? el("div", { class: "link-tags" }, el("span", { class: "cat-pill", text: (folder.emoji || "📁") + " " + folder.name })) : null,
      el("div", { class: "link-acts" },
        el("a", { class: "open", href: safeHref(l.url), target: "_blank", rel: "noopener noreferrer", html: ICON.ext + "فتح" }),
        el("button", {
          class: "sum-btn",
          type: "button",
          disabled: isSummarizing,
          html: ICON.sparkle + sumLabel,
          onclick: function (e) {
            e.stopPropagation();
            summarizeLink(l, false);
          }
        }),
        el("button", {
          class: "seenbtn",
          type: "button",
          "aria-pressed": l.seen ? "true" : "false",
          html: ICON.check + (l.seen ? "اتشاف" : "علّم اتشاف"),
          onclick: function (e) { e.stopPropagation(); toggleSeen(l); }
        }),
        el("button", {
          type: "button",
          "aria-label": "تعديل",
          html: ICON.edit,
          onclick: function (e) { e.stopPropagation(); openLinkEditor(l); }
        }),
        el("button", {
          class: "del",
          type: "button",
          "aria-label": "حذف",
          html: ICON.trash,
          onclick: function (e) { e.stopPropagation(); removeLink(l); }
        })
      )
    );

    card.append(thumbBox, body);
    return card;
  }

  function renderLinksView(container) {
    var folderMap = {};
    state.folders.forEach(function (f) { folderMap[f.id] = f; });

    var activeFolder = folderMap[state.activeFolderId];
    if (!activeFolder) {
      state.view = "folders";
      render();
      return;
    }

    var folderLinks = state.links.filter(function (l) { return l.folder_id === activeFolder.id; });
    var folderSeen = folderLinks.filter(function (l) { return !!l.seen; }).length;
    var pal = getContrastPalette(activeFolder.color);

    // 1. Top Row: Rounded-square Home button on right + wide Search bar on left
    var homeBtn = el("button", {
      class: "home-back-btn",
      type: "button",
      html: ICON.home + "<span>الرئيسية</span>",
      onclick: function () {
        state.view = "folders";
        state.q = "";
        render();
      }
    });

    var searchInput = el("input", {
      class: "field folder-search-input",
      type: "search",
      placeholder: "ابحث جوّه المجلد...",
      value: state.q,
      autocomplete: "off"
    });
    searchInput.addEventListener("input", function () {
      state.q = searchInput.value;
      renderLinkGridOnly();
    });

    var searchWrap = el(
      "div",
      { class: "search-box-wrap" },
      el("span", {
        class: "search-box-icon",
        html: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>'
      }),
      searchInput
    );

    container.append(el("div", { class: "folder-nav-row" }, homeBtn, searchWrap));

    // 2. Folder Orange Progress Bar
    container.append(buildProgressCard(folderSeen, folderLinks.length, false));

    // 3. Folder Identity Bar (colored folder name + icon + edit folder button)
    var identityBar = el(
      "section",
      {
        class: "folder-identity-bar",
        style: "--f-color:" + activeFolder.color
      },
      el(
        "div",
        { class: "folder-identity-main" },
        el("div", {
          class: "folder-identity-badge",
          style: "background:" + activeFolder.color + ";color:" + pal.ink,
          text: activeFolder.emoji || "📁"
        }),
        el(
          "div",
          { class: "folder-identity-text" },
          el("h2", { text: activeFolder.name }),
          el("span", { text: formatCountArabic(folderLinks.length, "لينك", "لينكين", "لينكات") })
        )
      ),
      el("button", {
        class: "folder-edit-pill",
        type: "button",
        html: ICON.edit + "تعديل",
        onclick: function () { openFolderEditor(activeFolder); }
      })
    );
    container.append(identityBar);

    // 4. Filter Bar: All / Unseen / Seen + Newest / Oldest Sort Toggle
    var seg = el("div", { class: "seg" });
    [
      { k: "all", label: "الكل" },
      { k: "unseen", label: "لسه" },
      { k: "seen", label: "اتشاف" }
    ].forEach(function (opt) {
      seg.append(
        el("button", {
          type: "button",
          "aria-pressed": state.filterSeen === opt.k ? "true" : "false",
          text: opt.label,
          onclick: function () {
            state.filterSeen = opt.k;
            render();
          }
        })
      );
    });

    var sortBtn = el("button", {
      class: "sort-btn",
      type: "button",
      html: ICON.sort + (state.sortOrder === "newest" ? "الأحدث أولاً" : "الأقدم أولاً"),
      onclick: function () {
        state.sortOrder = state.sortOrder === "newest" ? "oldest" : "newest";
        render();
      }
    });

    container.append(el("div", { class: "folder-filter-bar" }, seg, sortBtn));

    // 5. Links Grid
    var grid = el("section", { class: "links-grid", id: "linksGridNode" });
    container.append(grid);
    renderLinkGridOnly();

    function renderLinkGridOnly() {
      var target = $("linksGridNode");
      if (!target) return;
      target.replaceChildren();
      var q = state.q.trim().toLowerCase();
      var filtered = folderLinks.filter(function (l) {
        if (state.filterSeen === "seen" && !l.seen) return false;
        if (state.filterSeen === "unseen" && l.seen) return false;
        if (q) {
          var hay = ((l.title || "") + " " + (l.note || "") + " " + l.url).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      filtered.sort(function (a, b) {
        var ta = a.created_at ? Date.parse(a.created_at) || 0 : 0;
        var tb = b.created_at ? Date.parse(b.created_at) || 0 : 0;
        return state.sortOrder === "oldest" ? ta - tb : tb - ta;
      });

      if (!filtered.length) {
        target.append(
          el("div", { class: "empty-box" },
            el("span", { text: q ? "مفيش لينكات مطابقة للبحث ده." : "المجلد ده لسه فاضي، اضغط على زر الزائد تحت عشان تضيف أول لينك!" }),
            !q
              ? el("button", { class: "primary", type: "button", text: "+ حفظ سريع", onclick: handleNavAdd })
              : null
          )
        );
        return;
      }

      filtered.forEach(function (l) {
        target.append(buildLinkCard(l, folderMap));
      });
    }
  }

  function render() {
    var main = $("mainView");
    main.replaceChildren();
    renderQuickStrip();
    if (state.view === "folders") renderFoldersHome(main);
    else renderLinksView(main);
  }

  /* Incoming Web Share (?save=... or ?url=...) */
  function handleIncomingShare() {
    var rawSearch = location.search || "";
    var p;
    try {
      p = new URLSearchParams(rawSearch);
    } catch (_) {
      return;
    }

    var saveRaw = "";
    if (rawSearch.indexOf("?save=") === 0) {
      saveRaw = rawSearch.slice(6);
      try {
        saveRaw = decodeURIComponent(saveRaw);
      } catch (_) {}
    } else {
      saveRaw = p.get("save") || "";
    }

    var url = p.get("url") || "";
    var text = p.get("text") || "";
    var title = p.get("title") || "";
    if (!saveRaw && !url && !text && !title) return;

    var combined = [saveRaw, url, text, title].filter(Boolean).join(" ");
    var urls = extractLinks(combined);
    try {
      history.replaceState(null, "", location.pathname);
    } catch (_) {}
    if (!urls.length) return;
    var hint =
      title.replace(/https?:\/\/[^\s]+/g, "").trim() ||
      text.replace(/https?:\/\/[^\s]+/g, "").trim() ||
      saveRaw.replace(/https?:\/\/[^\s]+/g, "").trim();
    openQuickSaveSheet(urls, hint.slice(0, 120));
  }

  /* Wire Up Events */
  if ($("brandHomeBtn")) {
    $("brandHomeBtn").addEventListener("click", function () {
      state.view = "folders";
      state.q = "";
      state.reorderMode = false;
      render();
    });
  }
  if ($("homeSearchInput")) {
    $("homeSearchInput").addEventListener("input", function () {
      state.homeQ = $("homeSearchInput").value;
      var main = $("mainView");
      main.replaceChildren();
      renderFoldersHome(main);
    });
  }
  $("btnNewFolder").addEventListener("click", function () { openFolderEditor(null); });
  $("btnGoogleLogin").addEventListener("click", signInWithGoogle);
  $("btnAddToScreen").addEventListener("click", openAddToScreenGuide);
  $("btnShortcutSetup").addEventListener("click", openShortcutModal);
  $("navAdd").addEventListener("click", handleNavAdd);
  $("navAccount").addEventListener("click", openAccountSheet);

  document.addEventListener("paste", function (e) {
    if (!$("overlay").hidden) return;
    var tag = document.activeElement && document.activeElement.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || (document.activeElement && document.activeElement.isContentEditable)) return;
    var pasted = (e.clipboardData && e.clipboardData.getData("text")) || "";
    var urls = extractLinks(pasted);
    if (!urls.length) return;
    e.preventDefault();
    var cleanTitle = pasted.replace(/https?:\/\/[^\s]+/g, "").trim().slice(0, 120);
    openQuickSaveSheet(urls, cleanTitle);
  });

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredInstall = e;
    renderQuickStrip();
  });

  window.addEventListener("appinstalled", function () {
    deferredInstall = null;
    renderQuickStrip();
    toast("اتثبت التطبيق بنجاح");
  });

  /* Boot */
  applyTheme(localStorage.getItem(LS_THEME));
  loadLocal();
  render();
  handleIncomingShare();
  initCloud();

  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    });
  }
})();
