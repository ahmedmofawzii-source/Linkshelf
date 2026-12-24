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
    back: '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>'
  };

  var state = {
    folders: [],
    links: [],
    view: "folders", // "folders" | "folder" | "unseen" | "search"
    activeFolderId: null,
    filterSeen: "all",
    q: "",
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

  function openSheet(builder) {
    var s = $("sheet");
    s.replaceChildren();
    builder(s);
    $("overlay").hidden = false;
    var first = s.querySelector("input, textarea, select, button");
    if (first) first.focus();
  }

  function closeSheet() {
    activeQuickSave = null;
    $("overlay").hidden = true;
    $("sheet").replaceChildren();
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
  async function enrichLink(link) {
    try {
      var res = await fetch("/api/preview?url=" + encodeURIComponent(link.url));
      if (!res.ok) return;
      var data = await res.json();
      var changed = false;
      if (data.thumbnail_url && !link.thumbnail_url) {
        link.thumbnail_url = data.thumbnail_url;
        changed = true;
      }
      if (data.favicon_url && !link.favicon_url) {
        link.favicon_url = data.favicon_url;
        changed = true;
      }
      if (data.title && !link.title) {
        link.title = data.title;
        changed = true;
      }
      if (data.platform && link.platform !== data.platform) {
        link.platform = data.platform;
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

  async function addLinks(urls, folderId, customTitle) {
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
      var item = {
        id: uuid(),
        folder_id: folderId || null,
        url: u,
        url_key: k,
        title: urls.length === 1 ? customTitle || "" : "",
        note: "",
        thumbnail_url: "",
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
      enrichLink(item);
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
    if (!urls || !urls.length) return;
    activeQuickSave = { urls: urls.slice(), title: prefillTitle || "" };
    var firstUrl = urls[0];
    var plat = detectPlatform(firstUrl);

    openSheet(function (s) {
      s.append(el("h3", { text: urls.length > 1 ? "حفظ سريع (" + urls.length + " لينكات)" : "حفظ سريع بلمسة واحدة" }));

      var displayUrl = firstUrl.replace(/^https?:\/\/(www\.)?/i, "");
      var previewTitleText =
        prefillTitle ||
        (urls.length > 1 ? urls.length + " روابط جاهزة للحفظ" : "رابط من " + plat.n);
      var previewCard = el(
        "div",
        { class: "quick-save-preview" },
        el("span", { class: "quick-save-badge", style: "background:" + plat.bg, text: plat.n }),
        el(
          "div",
          { class: "quick-save-meta" },
          el("div", {
            class: "quick-save-title",
            text: previewTitleText
          }),
          el("div", { class: "quick-save-url", text: displayUrl })
        )
      );
      s.append(previewCard);

      s.append(el("div", { class: "quick-save-label", text: "اختار المجلد وهيتحفظ فوراً:" }));

      var grid = el("div", { class: "quick-folder-grid" });
      var foldersList = state.folders.length ? state.folders : seedDefaultFolders();
      foldersList.forEach(function (f) {
        var chip = el(
          "button",
          {
            class: "quick-folder-chip",
            type: "button",
            style: "--chip-color:" + (f.color || "#EC622E"),
            onclick: async function () {
              closeSheet();
              var r = await addLinks(urls, f.id, prefillTitle || "");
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
        grid.append(chip);
      });

      grid.append(
        el(
          "button",
          {
            class: "quick-folder-chip add-chip",
            type: "button",
            onclick: function () {
              var savedUrls = urls.slice();
              var savedTitle = prefillTitle || "";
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

      s.append(grid);

      s.append(
        el(
          "div",
          { class: "quick-save-footer" },
          el("button", {
            class: "ghost",
            type: "button",
            text: "تعديل العنوان أو إضافة تفاصيل",
            onclick: function () {
              openAddLinkModal(state.activeFolderId, urls, prefillTitle || "");
            }
          }),
          el("button", {
            class: "ghost",
            type: "button",
            text: "إلغاء",
            onclick: closeSheet
          })
        )
      );
    });
  }

  function openQuickPasteFallback(hintMsg) {
    openSheet(function (s) {
      s.append(
        el("h3", { text: "لصق وحفظ سريع" }),
        el("p", { text: hintMsg || "الصق اللينك هنا وهتظهرلك المجلدات فوراً بلمسة واحدة." })
      );

      var input = el("input", {
        class: "field quick-paste-input",
        type: "url",
        inputmode: "url",
        placeholder: "اضغط هنا واعمل لصق للينك..."
      });
      var msg = el("div", { class: "msg" });

      function tryAdvance() {
        var urls = extractLinks(input.value);
        if (urls.length) {
          openQuickSaveSheet(urls, "");
          return true;
        }
        return false;
      }

      input.addEventListener("input", function () {
        tryAdvance();
      });

      input.addEventListener("paste", function () {
        setTimeout(tryAdvance, 20);
      });

      s.append(
        input,
        msg,
        el(
          "div",
          { class: "sheet-row" },
          el("button", {
            class: "primary",
            type: "button",
            text: "متابعة للمجلدات",
            onclick: function () {
              if (!tryAdvance()) {
                msg.className = "msg err";
                msg.textContent = "الصق رابط صحيح بيبدأ بـ https";
              }
            }
          }),
          el("button", { class: "ghost", type: "button", text: "إلغاء", onclick: closeSheet })
        )
      );
    });
  }

  async function handleQuickPaste() {
    if (navigator.clipboard && navigator.clipboard.readText) {
      try {
        var clip = await navigator.clipboard.readText();
        var urls = extractLinks(clip);
        if (urls.length) {
          var cleanTitle = String(clip || "").replace(/https?:\/\/[^\s]+/g, "").trim().slice(0, 120);
          openQuickSaveSheet(urls, cleanTitle);
          return;
        }
        if (clip && clip.trim()) {
          openQuickPasteFallback("اللي في الحافظة مش لينك، الصق رابط هنا للحفظ الفوري.");
          return;
        }
        openQuickPasteFallback("الحافظة فاضية، انسخ لينك والصقه هنا.");
        return;
      } catch (_) {}
    }
    openQuickPasteFallback("اضغط جوّه الخانة واعمل لصق وهنفتحلك المجلدات فوراً.");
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
    });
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
        el("h3", { text: "اختصار الآيفون السريع بدون مفتاح" }),
        el("p", { text: "خطوة واحدة بس في تطبيق الاختصارات، من غير أي مفاتيح أو إعدادات معقدة. هتعمل شير من تيك توك أو إنستجرام وهيفتحلك شاشة اختيار المجلد بلمسة واحدة." })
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
              openQuickSaveSheet(["https://www.youtube.com/watch?v=dQw4w9WgXcQ"], "تجربة الحفظ السريع بلمسة واحدة");
            }
          })
        ),
        el(
          "ol",
          { class: "guide-steps" },
          el("li", { text: "افتح تطبيق الاختصارات على الآيفون واضغط إضافة اختصار جديد، وسمّيه حفظ في لينكي." }),
          el("li", { text: "اضغط على اسم الاختصار فوق ثم تفاصيل، وفعّل العرض في ورقة المشاركة لاستقبال الروابط والنصوص." }),
          el("li", { text: "أضف خطوة واحدة بس اسمها فتح الروابط، والصق الرابط اللي فوق وحط جنبه مباشرة إدخال الاختصار." })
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
    });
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
  function renderQuickStrip() {
    $("btnAddToScreen").hidden = isStandalone();
    updateSyncStatus();
  }

  function buildPeekCard(link, posIndex) {
    var plat = detectPlatform(link.url);
    var card = el("div", { class: "peek-card pos-" + posIndex });
    if (link.thumbnail_url) {
      var img = el("img", { src: link.thumbnail_url, alt: link.title || plat.n, loading: "lazy" });
      img.addEventListener("error", function () {
        card.className = "peek-card fallback pos-" + posIndex;
        card.replaceChildren(
          el("span", { class: "plat-dot", style: "background:var(--p-" + plat.k + ")" }),
          el("span", { text: plat.n })
        );
      });
      card.append(img);
    } else if (link.favicon_url) {
      card.className = "peek-card fallback pos-" + posIndex;
      var fav = el("img", { src: link.favicon_url, alt: plat.n, style: "width:26px;height:26px;border-radius:6px;object-fit:contain" });
      card.append(fav, el("span", { text: plat.n }));
    } else {
      card.className = "peek-card fallback pos-" + posIndex;
      card.append(
        el("span", { class: "plat-dot", style: "background:var(--p-" + plat.k + ")" }),
        el("span", { text: plat.n })
      );
    }
    return card;
  }

  function renderFoldersHome(container) {
    if ($("brandLogo")) $("brandLogo").hidden = false;
    $("pageTitle").hidden = true;
    $("pageTitle").textContent = "Linky";
    $("pageSubCount").textContent = "";
    $("pageSubCount").hidden = true;

    var grid = el("section", { class: "folders-grid" });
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
        style:
          "--folder-color:" + f.color +
          ";--folder-ink:" + pal.ink +
          ";--folder-muted:" + pal.muted +
          ";--folder-badge-bg:" + pal.badgeBg
      });

      card.addEventListener("click", function () {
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
      grid.append(card);
    });

    container.append(grid);
  }

  function buildLinkCard(l, folderMap) {
    var plat = detectPlatform(l.url);
    var card = el("article", { class: "link-card" + (l.seen ? " seen" : ""), id: "l-" + l.id });

    var thumbBox = el("div", { class: "thumb-box" });
    function buildFallback() {
      var fb = el("div", { class: "thumb-fallback", style: "background:" + plat.bg });
      if (l.favicon_url) {
        var fav = el("img", { class: "favicon-lg", src: l.favicon_url, alt: plat.n });
        fav.addEventListener("error", function () { fav.remove(); });
        fb.append(fav);
      }
      fb.append(el("span", { text: plat.n }));
      return fb;
    }

    if (l.thumbnail_url) {
      var img = el("img", { class: "thumb-img", src: l.thumbnail_url, alt: l.title || plat.n, loading: "lazy" });
      img.addEventListener("error", function () {
        img.replaceWith(buildFallback());
      });
      thumbBox.append(img);
    } else {
      thumbBox.append(buildFallback());
    }

    thumbBox.append(
      el("span", { class: "thumb-plat" },
        el("span", { class: "dot", style: "background:var(--p-" + plat.k + ")" }),
        plat.n
      )
    );

    var folder = folderMap[l.folder_id];
    var body = el("div", { class: "link-body" },
      el("h3", { class: "link-title", text: l.title || shortUrl(l.url) }),
      l.title ? el("div", { class: "link-url", text: shortUrl(l.url), title: l.url }) : null,
      l.note ? el("p", { class: "link-note", text: l.note }) : null,
      folder ? el("div", { class: "link-tags" }, el("span", { class: "cat-pill", text: (folder.emoji || "📁") + " " + folder.name })) : null,
      el("div", { class: "link-acts" },
        el("a", { class: "open", href: safeHref(l.url), target: "_blank", rel: "noopener noreferrer", html: ICON.ext + "فتح" }),
        el("button", {
          class: "seenbtn",
          type: "button",
          "aria-pressed": l.seen ? "true" : "false",
          html: ICON.check + (l.seen ? "اتشاف" : "علّم اتشاف"),
          onclick: function () { toggleSeen(l); }
        }),
        el("button", {
          class: "del",
          type: "button",
          "aria-label": "حذف",
          html: ICON.trash,
          onclick: function () { removeLink(l); }
        })
      )
    );

    card.append(thumbBox, body);
    return card;
  }

  function renderLinksView(container, mode) {
    var folderMap = {};
    state.folders.forEach(function (f) { folderMap[f.id] = f; });

    var activeFolder = mode === "folder" ? folderMap[state.activeFolderId] : null;
    if (mode === "folder" && !activeFolder) {
      state.view = "folders";
      renderFoldersHome(container);
      return;
    }

    if (mode === "folder") {
      if ($("brandLogo")) $("brandLogo").hidden = true;
      $("pageTitle").hidden = false;
      $("pageTitle").textContent = activeFolder.name;
      $("pageSubCount").hidden = false;
      $("pageSubCount").textContent = activeFolder.emoji || "📁";

      var pal = getContrastPalette(activeFolder.color);
      var header = el("section", { class: "detail-header" },
        el("div", { class: "detail-top" },
          el("button", {
            class: "back-btn",
            type: "button",
            html: ICON.back + "كل المجلدات",
            onclick: function () {
              state.view = "folders";
              render();
            }
          }),
          el("div", {
            class: "detail-badge",
            style: "background:" + activeFolder.color + ";color:" + pal.ink,
            text: activeFolder.emoji || "📁"
          }),
          el("div", { class: "detail-title-wrap" },
            el("h2", { text: activeFolder.name }),
            el("p", { text: formatCountArabic(state.links.filter(function (l) { return l.folder_id === activeFolder.id; }).length, "لينك", "لينكين", "لينكات") })
          ),
          el("button", {
            class: "ghost",
            type: "button",
            text: "تعديل المجلد",
            onclick: function () { openFolderEditor(activeFolder); }
          }),
          el("button", {
            class: "primary",
            type: "button",
            text: "+ لينك هنا",
            onclick: function () { openAddLinkModal(activeFolder.id); }
          })
        )
      );
      container.append(header);
    } else if (mode === "unseen") {
      if ($("brandLogo")) $("brandLogo").hidden = true;
      $("pageTitle").hidden = false;
      $("pageTitle").textContent = "لسه ماشوفتوش";
      var unseenAll = state.links.filter(function (l) { return !l.seen; });
      $("pageSubCount").hidden = false;
      $("pageSubCount").textContent = formatCountArabic(unseenAll.length, "لينك", "لينكين", "لينكات");

      var hero = el("section", { class: "hero-bar" },
        el("div", { class: "hero-num" },
          el("strong", { text: String(unseenAll.length) }),
          el("span", { text: "لينك مستنيين تشوفهم" })
        ),
        el("button", {
          class: "primary",
          type: "button",
          disabled: unseenAll.length === 0,
          text: "اختار لي واحد عشوائي",
          onclick: function () {
            if (!unseenAll.length) return;
            var pick = unseenAll[Math.floor(Math.random() * unseenAll.length)];
            var node = $("l-" + pick.id);
            if (node) {
              node.scrollIntoView({ behavior: "smooth", block: "center" });
              node.classList.add("ping");
              setTimeout(function () { node.classList.remove("ping"); }, 1800);
            }
          }
        })
      );
      container.append(hero);
    } else {
      if ($("brandLogo")) $("brandLogo").hidden = true;
      $("pageTitle").hidden = false;
      $("pageTitle").textContent = "بحث في الكل";
      $("pageSubCount").hidden = false;
      $("pageSubCount").textContent = formatCountArabic(state.links.length, "لينك", "لينكين", "لينكات");
    }

    var searchInput = el("input", {
      class: "field search-input",
      type: "search",
      placeholder: "دوّر في العناوين والروابط...",
      value: state.q
    });
    searchInput.addEventListener("input", function () {
      state.q = searchInput.value;
      renderLinkGridOnly();
    });

    var tools = el("div", { class: "tools" });
    if (mode !== "unseen") {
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
      tools.append(seg);
    }
    tools.append(searchInput);
    container.append(tools);

    var grid = el("section", { class: "links-grid", id: "linksGridNode" });
    container.append(grid);
    renderLinkGridOnly();

    function renderLinkGridOnly() {
      var target = $("linksGridNode");
      if (!target) return;
      target.replaceChildren();
      var q = state.q.trim().toLowerCase();
      var filtered = state.links.filter(function (l) {
        if (mode === "folder" && l.folder_id !== activeFolder.id) return false;
        if (mode === "unseen" && l.seen) return false;
        if (mode !== "unseen") {
          if (state.filterSeen === "seen" && !l.seen) return false;
          if (state.filterSeen === "unseen" && l.seen) return false;
        }
        if (q) {
          var hay = ((l.title || "") + " " + (l.note || "") + " " + l.url).toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });

      if (!filtered.length) {
        target.append(
          el("div", { class: "empty-box" },
            el("span", { text: mode === "folder" ? "المجلد ده لسه فاضي، ضيف فيه أول لينك!" : "مفيش لينكات مطابقة للبحث ده." }),
            mode === "folder"
              ? el("button", { class: "primary", type: "button", text: "+ إضافة لينك", onclick: function () { openAddLinkModal(activeFolder.id); } })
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

  function updateNavHighlight() {
    var isHome = state.view === "folders";
    $("navFolders").hidden = isHome;
    $("navFolders").setAttribute("aria-current", state.view === "folders" || state.view === "folder" ? "page" : "false");
    $("navUnseen").setAttribute("aria-current", state.view === "unseen" ? "page" : "false");
    $("navSearch").setAttribute("aria-current", state.view === "search" ? "page" : "false");
    var unseenN = state.links.filter(function (l) { return !l.seen; }).length;
    $("unseenBadge").textContent = String(unseenN);
  }

  function render() {
    var main = $("mainView");
    main.replaceChildren();
    if (state.view === "folders") renderFoldersHome(main);
    else renderLinksView(main, state.view);
    updateNavHighlight();
    renderQuickStrip();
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
  if ($("btnQuickPaste")) $("btnQuickPaste").addEventListener("click", handleQuickPaste);
  $("btnNewFolder").addEventListener("click", function () { openFolderEditor(null); });
  $("btnGoogleLogin").addEventListener("click", signInWithGoogle);
  $("btnAddToScreen").addEventListener("click", openAddToScreenGuide);
  $("btnShortcutSetup").addEventListener("click", openShortcutModal);
  $("navFolders").addEventListener("click", function () { state.view = "folders"; render(); });
  $("navUnseen").addEventListener("click", function () { state.view = "unseen"; state.q = ""; render(); });
  $("navSearch").addEventListener("click", function () { state.view = "search"; state.filterSeen = "all"; render(); });
  $("navAdd").addEventListener("click", function () { openAddLinkModal(state.activeFolderId); });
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
