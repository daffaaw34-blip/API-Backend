const express = require("express");
const app = express();

const PORT = process.env.PORT || 3000;
const API_KEY = process.env.API_KEY || ""; // Kosongkan jika belum pakai API key

const SUPPORTED_HOSTS = [
  "tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "instagr.am"
];

// Izinkan akses dari panel/client
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,x-api-key");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Cek API key jika di-set di environment
app.use((req, res, next) => {
  if (!API_KEY) return next();
  const key = req.header("x-api-key");
  if (key !== API_KEY) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
});

function isSupportedUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    return SUPPORTED_HOSTS.some((h) => host === h || host.endsWith("." + h));
  } catch {
    return false;
  }
}

function detectPlatform(rawUrl) {
  const host = new URL(rawUrl).hostname.toLowerCase();
  if (host.includes("tiktok")) return "tiktok";
  if (host.includes("youtube") || host.includes("youtu.be")) return "youtube";
  if (host.includes("instagram") || host.includes("instagr.am")) return "instagram";
  return "unknown";
}

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sambungkan ke provider/API/extractor milikmu sendiri via env MEDIA_PROVIDER_URL.
 * Format respons yang diharapkan DownloadManager.java:
 * { platform, preview_video, mp3, mp4, mp4_hd, photo, live_photo }
 */
async function resolveMedia(targetUrl, platform) {
  const providerBase = process.env.MEDIA_PROVIDER_URL;

  if (providerBase) {
    const sep = providerBase.includes("?") ? "&" : "?";
    const res = await fetchWithTimeout(
      `${providerBase}${sep}url=${encodeURIComponent(targetUrl)}`
    );
    if (!res.ok) {
      throw new Error(`Provider error: ${res.status}`);
    }
    const data = await res.json();
    const mp4 = data.mp4 || "";
    const preview = data.preview_video || mp4 || "";

    return {
      platform,
      preview_video: preview,
      mp3: data.mp3 || "",
      mp4,
      mp4_hd: data.mp4_hd || mp4,
      photo: data.photo || "",
      live_photo: data.live_photo || ""
    };
  }

  return {
    platform,
    preview_video: "",
    mp3: "",
    mp4: "",
    mp4_hd: "",
    photo: "",
    live_photo: ""
  };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.get("/resolve", async (req, res) => {
  const targetUrl = String(req.query.url || "").trim();

  if (!targetUrl || !isSupportedUrl(targetUrl)) {
    return res.status(400).json({
      error: "URL tidak valid. Hanya mendukung TikTok, YouTube, dan Instagram."
    });
  }

  try {
    const platform = detectPlatform(targetUrl);
    const payload = await resolveMedia(targetUrl, platform);
    return res.json(payload);
  } catch (err) {
    return res.status(502).json({
      error: "Gagal memproses link",
      detail: err.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`ClipDrop API running on http://localhost:${PORT}`);
});
