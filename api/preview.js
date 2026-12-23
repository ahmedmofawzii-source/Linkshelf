const { fetchLinkPreview } = require("./_lib");

/**
 * Extracts thumbnail, favicon, title, and platform metadata for a given URL.
 */
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawUrl = req.method === "GET" ? req.query.url : (req.body && req.body.url);
  if (!rawUrl || typeof rawUrl !== "string") {
    return res.status(400).json({ error: "Missing url parameter" });
  }

  try {
    const preview = await fetchLinkPreview(rawUrl);
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.status(200).json(preview);
  } catch (err) {
    return res.status(400).json({ error: err.message || "Invalid URL" });
  }
};
