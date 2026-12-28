const { validatePublicUrl } = require("./_lib");

const PROXY_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).end("Method not allowed");
  }

  const rawUrl = String((req.query && req.query.url) || "").trim();
  if (!rawUrl) {
    return res.status(400).end("Missing url");
  }

  let parsed;
  try {
    parsed = validatePublicUrl(rawUrl);
  } catch (_) {
    return res.status(400).end("Invalid url");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    let upstream = await fetch(parsed.toString(), {
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": PROXY_UA,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Referer: parsed.origin + "/"
      }
    });

    if (!upstream.ok) {
      upstream = await fetch(parsed.toString(), {
        redirect: "follow",
        signal: controller.signal,
        headers: {
          "User-Agent": PROXY_UA,
          Accept: "image/*"
        }
      });
    }

    if (!upstream.ok) {
      return res.status(502).end("Upstream image unavailable");
    }

    const ct = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!ct.startsWith("image/")) {
      return res.status(415).end("Not an image");
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (!buf.length || buf.length > MAX_IMAGE_BYTES) {
      return res.status(413).end("Image too large or empty");
    }

    res.setHeader("Content-Type", ct);
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400");
    return res.status(200).send(buf);
  } catch (_) {
    return res.status(502).end("Proxy fetch error");
  } finally {
    clearTimeout(timer);
  }
};
