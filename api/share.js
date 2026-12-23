const {
  normalizeUrlKey,
  extractFirstUrl,
  fetchLinkPreview,
  supabaseAdmin
} = require("./_lib");

/**
 * Saves a shared link in the background using a user's personal share_token.
 * Uses Supabase service key directly if present, otherwise proxies to the linkshelf-share Edge Function.
 */
module.exports = async function handler(req, res) {
  if (req.method !== "POST" && req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = req.method === "POST" ? (req.body || {}) : (req.query || {});
  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = String(bearer || body.token || "").trim();

  if (!token) {
    return res.status(401).json({ ok: false, error: "مفتاح الحفظ مطلوب" });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const baseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
    const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    if (!baseUrl || !anonKey) {
      return res.status(500).json({ ok: false, error: "Supabase is not configured" });
    }
    try {
      const upstream = await fetch(`${baseUrl}/functions/v1/linkshelf-share`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          token,
          url: body.url || "",
          text: body.text || "",
          title: body.title || "",
          note: body.note || "",
          folder: body.folder || ""
        })
      });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({ ok: false, error: err.message || "Upstream error" });
    }
  }

  const rawInput = [body.url, body.text].filter(Boolean).join(" ").trim();
  const url = extractFirstUrl(rawInput);
  if (!url) {
    return res.status(400).json({ ok: false, error: "مفيش رابط صحيح في المشاركة" });
  }

  try {
    const admin = supabaseAdmin();
    const tokenRows = await admin.select("user_tokens", {
      select: "user_id",
      filters: `share_token=eq.${encodeURIComponent(token)}&limit=1`
    });
    if (!tokenRows.length) {
      return res.status(401).json({ ok: false, error: "مفتاح الحفظ غير صحيح" });
    }
    const userId = tokenRows[0].user_id;

    const urlKey = normalizeUrlKey(url);
    const existing = await admin.select("links", {
      select: "id,title",
      filters: `user_id=eq.${encodeURIComponent(userId)}&url_key=eq.${encodeURIComponent(urlKey)}&limit=1`
    });
    if (existing.length) {
      return res.status(200).json({
        ok: true,
        status: "duplicate",
        message: "اللينك ده محفوظ عندك بالفعل",
        title: existing[0].title || ""
      });
    }

    const folders = await admin.select("folders", {
      select: "id,name,emoji",
      filters: `user_id=eq.${encodeURIComponent(userId)}&order=position.asc,created_at.asc`
    });

    const requestedFolderRaw = String(body.folder || "").trim();
    const requestedFolder = requestedFolderRaw.replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, "").trim();

    let targetFolder = null;
    if (requestedFolder) {
      targetFolder = folders.find(
        (f) => f.name.trim().toLowerCase() === requestedFolder.toLowerCase()
      );
      if (!targetFolder) {
        const created = await admin.insert("folders", {
          user_id: userId,
          name: requestedFolder,
          color: "#60A5FA",
          emoji: "📁",
          position: folders.length
        });
        targetFolder = created[0];
      }
    } else if (folders.length) {
      targetFolder = folders.find((f) => f.name === "عام" || f.name === "غير مصنف") || folders[0];
    } else {
      const created = await admin.insert("folders", {
        user_id: userId,
        name: "عام",
        color: "#FACC15",
        emoji: "📌",
        position: 0
      });
      targetFolder = created[0];
    }

    let preview = { title: "", thumbnail_url: "", favicon_url: "", platform: "web" };
    try {
      preview = await fetchLinkPreview(url);
    } catch (_) {}

    const title = String(body.title || "").trim() || preview.title || "";
    const note = String(body.note || "").trim();

    const inserted = await admin.insert("links", {
      user_id: userId,
      folder_id: targetFolder ? targetFolder.id : null,
      url,
      url_key: urlKey,
      title,
      note,
      thumbnail_url: preview.thumbnail_url || "",
      favicon_url: preview.favicon_url || "",
      platform: preview.platform || "web",
      seen: false
    });

    return res.status(201).json({
      ok: true,
      status: "saved",
      message: `اتحفظ في ${targetFolder ? targetFolder.name : "الرف"}`,
      link: inserted[0],
      folder: targetFolder ? targetFolder.name : ""
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message || "حصل خطأ أثناء الحفظ" });
  }
};
