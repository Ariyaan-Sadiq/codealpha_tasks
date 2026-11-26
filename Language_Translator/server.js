// Zero-dependency translation proxy + static file server (Node 18+).
// Keeps API keys on the server. Pick a provider with environment variables:
//   GOOGLE_API_KEY                         -> Google Cloud Translation (v2)
//   AZURE_TRANSLATOR_KEY (+ _REGION)       -> Microsoft Translator (v3)
//   (nothing set)                          -> MyMemory free API (no key, ~500 chars/request)
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const MAX_CHARS = 5000;

const GOOGLE_KEY = process.env.GOOGLE_API_KEY;
const AZURE_KEY = process.env.AZURE_TRANSLATOR_KEY;
const AZURE_REGION = process.env.AZURE_TRANSLATOR_REGION || "global";
const AZURE_ENDPOINT = process.env.AZURE_TRANSLATOR_ENDPOINT || "https://api.cognitive.microsofttranslator.com";

const provider = GOOGLE_KEY ? "google" : AZURE_KEY ? "azure" : "mymemory";
const LANG_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

// ---- simple in-memory rate limit (per IP) so a public URL can't drain your API quota ----
const RATE_LIMIT = Number(process.env.RATE_LIMIT_PER_MIN) || 20;
const hits = new Map();
setInterval(() => hits.clear(), 60 * 1000).unref();
function limited(req) {
  // Behind Render's proxy the real client IP is the first X-Forwarded-For entry
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress;
  const n = (hits.get(ip) || 0) + 1;
  hits.set(ip, n);
  return n > RATE_LIMIT;
}

// ---- providers: each returns { translatedText, detectedSource? } ----
async function viaGoogle(text, source, target) {
  const body = { q: text, target, format: "text" };
  if (source !== "auto") body.source = source;
  const r = await fetch(
    "https://translation.googleapis.com/language/translate/v2?key=" + encodeURIComponent(GOOGLE_KEY),
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  );
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || "Google API error " + r.status);
  const t = j.data.translations[0];
  return { translatedText: t.translatedText, detectedSource: t.detectedSourceLanguage };
}

// Microsoft uses zh-Hans / zh-Hant instead of zh-CN / zh-TW
const azureCode = (c) => ({ "zh-CN": "zh-Hans", "zh-TW": "zh-Hant" }[c] || c);

async function viaAzure(text, source, target) {
  const u = new URL("/translate", AZURE_ENDPOINT);
  u.searchParams.set("api-version", "3.0");
  u.searchParams.set("to", azureCode(target));
  if (source !== "auto") u.searchParams.set("from", azureCode(source));
  const r = await fetch(u, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Ocp-Apim-Subscription-Key": AZURE_KEY,
      "Ocp-Apim-Subscription-Region": AZURE_REGION,
    },
    body: JSON.stringify([{ Text: text }]),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error?.message || "Microsoft API error " + r.status);
  return { translatedText: j[0].translations[0].text, detectedSource: j[0].detectedLanguage?.language };
}

async function viaMyMemory(text, source, target) {
  if (text.length > 500) throw new Error("The free MyMemory provider accepts up to 500 characters. Set GOOGLE_API_KEY or AZURE_TRANSLATOR_KEY for longer text.");
  const u = new URL("https://api.mymemory.translated.net/get");
  u.searchParams.set("q", text);
  u.searchParams.set("langpair", (source === "auto" ? "Autodetect" : source) + "|" + target);
  const r = await fetch(u);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.responseStatus >= 400) throw new Error(j.responseDetails || "MyMemory error " + r.status);
  return { translatedText: j.responseData.translatedText };
}

const providers = { google: viaGoogle, azure: viaAzure, mymemory: viaMyMemory };

// ---- http plumbing ----
const send = (res, code, obj) => {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
};

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0, chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error("Request too large"), { status: 413 })); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml" };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");

    if (req.method === "GET" && url.pathname === "/api/info") return send(res, 200, { provider });

    if (req.method === "POST" && url.pathname === "/api/translate") {
      if (limited(req)) return send(res, 429, { error: "Too many requests. Please wait a minute and try again." });
      let data;
      try { data = JSON.parse(await readBody(req)); } catch (e) {
        if (e.status) return send(res, e.status, { error: e.message });
        return send(res, 400, { error: "Invalid JSON" });
      }
      const text = typeof data.text === "string" ? data.text.trim() : "";
      const source = data.source || "auto";
      const target = data.target;
      if (!text) return send(res, 400, { error: "Enter some text to translate." });
      if (text.length > MAX_CHARS) return send(res, 400, { error: `Text is limited to ${MAX_CHARS} characters.` });
      if (!target || !LANG_RE.test(target) || (source !== "auto" && !LANG_RE.test(source)))
        return send(res, 400, { error: "Invalid language code." });
      if (source === target) return send(res, 200, { translatedText: text, provider });
      try {
        const out = await providers[provider](text, source, target);
        return send(res, 200, { ...out, provider });
      } catch (e) {
        return send(res, 502, { error: e.message || "Translation service failed." });
      }
    }

    if (req.method === "GET") {
      const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
      const file = path.resolve(PUBLIC_DIR, rel);
      if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, { error: "Forbidden" });
      return fs.readFile(file, (err, buf) => {
        if (err) return send(res, 404, { error: "Not found" });
        res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
        res.end(buf);
      });
    }
    send(res, 405, { error: "Method not allowed" });
  } catch (e) {
    send(res, 500, { error: "Server error" });
  }
});

server.listen(PORT, () => console.log(`Translator running at http://localhost:${PORT}  (provider: ${provider})`));
