const { validatePublicUrl, detectPlatform, decodeHtml, fetchLinkPreview } = require("./_lib");

const FETCH_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

const DEFAULT_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash"
];

async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function stripHtmlToText(html) {
  let s = String(html || "");
  // Prefer <article> or <main> if substantial
  const articleMatch = s.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = s.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (articleMatch && articleMatch[1].length > 400) {
    s = articleMatch[1];
  } else if (mainMatch && mainMatch[1].length > 400) {
    s = mainMatch[1];
  }

  s = s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<\/(p|div|h1|h2|h3|h4|li|br|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  s = decodeHtml(s)
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return s.slice(0, 7500);
}

function extractMetaDescription(html) {
  const m =
    html.match(/<meta[^>]+(?:name|property)=["'](?:og:description|twitter:description|description)["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:og:description|twitter:description|description)["']/i);
  return m ? decodeHtml(m[1]).trim() : "";
}

async function extractYouTubeContext(url) {
  const parts = [];
  try {
    const oRes = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`,
      {},
      4000
    );
    if (oRes.ok) {
      const o = await oRes.json();
      if (o.title) parts.push("عنوان الفيديو: " + o.title);
      if (o.author_name) parts.push("القناة: " + o.author_name);
    }
  } catch (_) {}

  try {
    const wRes = await fetchWithTimeout(
      url,
      {
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept-Language": "ar,en;q=0.9"
        }
      },
      6000
    );
    if (wRes.ok) {
      const html = await wRes.text();
      const descMatch = html.match(/"shortDescription":"((?:\\.|[^"\\])*)"/);
      if (descMatch && descMatch[1]) {
        try {
          const desc = JSON.parse('"' + descMatch[1] + '"');
          if (desc) parts.push("وصف الفيديو:\n" + desc.slice(0, 2200));
        } catch (_) {}
      }

      // Try grabbing first available caption track (Arabic or English)
      const capMatch = html.match(/"captionTracks":(\[[\s\S]*?\])/);
      if (capMatch && capMatch[1]) {
        try {
          const tracks = JSON.parse(capMatch[1]);
          const pick =
            tracks.find((t) => t.languageCode && t.languageCode.startsWith("ar")) ||
            tracks.find((t) => t.languageCode && t.languageCode.startsWith("en")) ||
            tracks[0];
          if (pick && pick.baseUrl) {
            const cRes = await fetchWithTimeout(pick.baseUrl, {}, 4000);
            if (cRes.ok) {
              const xml = await cRes.text();
              const transcript = decodeHtml(
                xml
                  .replace(/<[^>]+>/g, " ")
                  .replace(/\s+/g, " ")
                  .trim()
              );
              if (transcript.length > 40) {
                parts.push("نص ترجمة الفيديو:\n" + transcript.slice(0, 5500));
              }
            }
          }
        } catch (_) {}
      }
    }
  } catch (_) {}

  return parts.join("\n\n");
}

async function extractPageContext(url, knownTitle) {
  const platform = detectPlatform(url);
  if (platform === "yt") {
    const ytText = await extractYouTubeContext(url);
    if (ytText) return ytText;
  }

  const parts = [];
  if (knownTitle) parts.push("العنوان: " + knownTitle);

  if (platform === "tiktok") {
    try {
      const r = await fetchWithTimeout(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
        { headers: { "User-Agent": FETCH_UA } },
        4500
      );
      if (r.ok) {
        const d = await r.json();
        if (d.title) parts.push("وصف فيديو تيك توك: " + d.title);
        if (d.author_name) parts.push("الحساب: " + d.author_name);
        return parts.join("\n");
      }
    } catch (_) {}
  }

  try {
    const res = await fetchWithTimeout(
      url,
      {
        redirect: "follow",
        headers: {
          "User-Agent": FETCH_UA,
          Accept: "text/html,application/xhtml+xml,text/plain",
          "Accept-Language": "ar,en;q=0.9"
        }
      },
      6000
    );
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (res.ok && (ct.includes("text/html") || ct.includes("text/plain"))) {
      const raw = (await res.text()).slice(0, 180000);
      const metaDesc = extractMetaDescription(raw);
      if (metaDesc) parts.push("الوصف المختصر: " + metaDesc);
      const bodyText = ct.includes("text/plain") ? raw.slice(0, 7500) : stripHtmlToText(raw);
      if (bodyText && bodyText.length > 60) {
        parts.push("محتوى الصفحة:\n" + bodyText);
      }
    }
  } catch (_) {}

  if (parts.length <= 1) {
    try {
      const preview = await fetchLinkPreview(url);
      if (preview.title) parts.push("العنوان المستخرج: " + preview.title);
    } catch (_) {}
  }

  return parts.join("\n\n").slice(0, 9000);
}

async function callGemini(apiKey, prompt) {
  const models = [process.env.GEMINI_MODEL, ...DEFAULT_MODELS].filter(
    (m, i, arr) => Boolean(m) && arr.indexOf(m) === i
  );

  let lastError = "تعذر الاتصال بخدمة جيميناي حالياً";
  let lastStatus = 502;

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 450
            }
          })
        },
        14000
      );

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const text =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          Array.isArray(data.candidates[0].content.parts)
            ? data.candidates[0].content.parts
                .map((p) => p.text || "")
                .join("")
                .trim()
            : "";

        if (text) {
          return { summary: text, model };
        }
      }

      const apiMsg = (data && data.error && data.error.message) || "";
      lastStatus = res.status;
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        lastError = "مفتاح جيميناي غير صحيح أو غير مفعّل";
        break;
      }
      if (res.status === 429) {
        lastError = "وصلت للحد المجاني المؤقت، جرّب بعد دقيقة";
        continue;
      }
      if (res.status === 404 || res.status === 503) {
        lastError = apiMsg || lastError;
        continue;
      }
      lastError = apiMsg || lastError;
    } catch (_) {
      lastError = "انتهت مهلة الاتصال بخدمة التلخيص، جرّب تاني";
    }
  }

  const err = new Error(lastError);
  err.status = lastStatus;
  throw err;
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return res.status(503).json({
      ok: false,
      code: "MISSING_GEMINI_KEY",
      error: "مفتاح جيميناي لسا مش مضاف في إعدادات فيرسل"
    });
  }

  const body = req.body || {};
  const rawUrl = String(body.url || "").trim();
  const knownTitle = String(body.title || "").trim();

  let parsed;
  try {
    parsed = validatePublicUrl(rawUrl);
  } catch (_) {
    return res.status(400).json({ ok: false, error: "الرابط غير صالح للتلخيص" });
  }

  const cleanUrl = parsed.toString();
  const context = await extractPageContext(cleanUrl, knownTitle);
  const hasRichContent = context.length > 90;

  const prompt = [
    "أنت مساعد ذكي داخل تطبيق لحفظ الروابط اسمه لينكي.",
    "المطلوب: لخّص محتوى الرابط التالي باللغة العربية الواضحة والبسيطة في ٣ إلى ٤ نقط مختصرة ومفيدة جداً (كل نقطة في سطر تبدأ بـ •).",
    "قواعد مهمة:",
    "- اكتب الملخص مباشرة بدون مقدمات مثل (بالتأكيد) أو (إليك الملخص).",
    "- لا تستخدم نجوم ماركداون أو عناوين ضخمة.",
    "- لو المحتوى المتاح قصير جداً أو مجرد عنوان/وصف قصير لفيديو (مثل ريل أو تيك توك)، لخّص الموجود بأمانة ووضّح في آخر سطر باختصار إن المنصة لم تتح نص الفيديو الكامل.",
    "",
    "الرابط: " + cleanUrl,
    hasRichContent ? "المحتوى المستخرج:\n" + context : "العنوان المتاح فقط: " + (knownTitle || parsed.hostname)
  ].join("\n");

  try {
    const result = await callGemini(apiKey, prompt);
    const cleaned = result.summary
      .replace(/\*\*/g, "")
      .replace(/^#+\s*/gm, "")
      .trim();

    return res.status(200).json({
      ok: true,
      summary: cleaned,
      model: result.model
    });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || "تعذر تلخيص الرابط حالياً"
    });
  }
};
