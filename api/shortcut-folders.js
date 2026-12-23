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
