const { supabaseAdmin } = require("./_lib");

/**
 * Returns the user's folder names so an Apple Shortcut can present a live folder menu.
 */
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const authHeader = req.headers.authorization || "";
  const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = String(bearer || (req.query && req.query.token) || (req.body && req.body.token) || "").trim();

  if (!token) {
    return res.status(401).json({ error: "Missing token" });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const baseUrl = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
    const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    if (!baseUrl || !anonKey) {
      return res.status(500).json({ error: "Supabase is not configured" });
    }
    try {
      const upstream = await fetch(`${baseUrl}/functions/v1/linkshelf-share?action=folders`, {
        method: "GET",
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${token}`
        }
      });
      const data = await upstream.json();
      return res.status(upstream.status).json(data);
    } catch (err) {
      return res.status(502).json({ error: err.message || "Upstream error" });
    }
  }

  try {
    const admin = supabaseAdmin();
    const tokenRows = await admin.select("user_tokens", {
      select: "user_id",
      filters: `share_token=eq.${encodeURIComponent(token)}&limit=1`
    });
    if (!tokenRows.length) {
      return res.status(401).json({ error: "Invalid token" });
    }

    const folders = await admin.select("folders", {
      select: "id,name,emoji",
      filters: `user_id=eq.${encodeURIComponent(tokenRows[0].user_id)}&order=position.asc,created_at.asc`
    });

    const names = folders.map((f) => `${f.emoji || "📁"} ${f.name}`);
    return res.status(200).json({ ok: true, folders: names, items: folders });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Server error" });
  }
};
