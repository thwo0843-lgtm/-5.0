import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "100kb" }));

// Always serve the new public chat directly; never route visitors to an account screen.
app.get("/", (_req, res) => {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.set("Pragma", "no-cache");
  res.set("Expires", "0");
  res.sendFile(path.join(root, "public", "index.html"));
});
app.get(["/login", "/signin", "/signup", "/register", "/auth", "/auth/*"], (_req, res) => res.redirect(302, "/"));
app.use(express.static(path.join(root, "public"), { etag: false, maxAge: 0, setHeaders(res) {
  res.set("Cache-Control", "no-store, no-cache, must-revalidate");
}}));
app.get("/healthz", (_req, res) => res.json({ ok: true, app: "IRU AI 5.0", mode: "public-no-login" }));

const hits = new Map();
app.use("/api", (req, res, next) => {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  let entry = hits.get(ip);
  if (!entry || now - entry.start > 60000) {
    entry = { start: now, count: 0 };
    hits.set(ip, entry);
  }
  entry.count++;
  if (entry.count > 20) return res.status(429).json({ error: "요청이 너무 많아요. 1분 뒤 다시 시도해 주세요." });
  next();
});

const providers = {
  openai: { env: "OPENAI_API_KEY", url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" },
  anthropic: { env: "ANTHROPIC_API_KEY", url: "https://api.anthropic.com/v1/messages", model: "claude-3-5-haiku-latest" },
  gemini: { env: "GEMINI_API_KEY", model: "gemini-2.5-flash" },
  groq: { env: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile" },
  deepseek: { env: "DEEPSEEK_API_KEY", url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" },
  mistral: { env: "MISTRAL_API_KEY", url: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest" }
};

async function ask(provider, messages) {
  const p = providers[provider];
  if (!p) throw new Error("지원하지 않는 AI 엔진입니다.");
  const key = process.env[p.env];
  if (!key) throw new Error(provider + " API 키가 서버에 등록되지 않았습니다. 운영자가 Render 환경변수 " + p.env + "를 등록해야 합니다.");
  const system = "You are IRU AI 5.0, a helpful Korean-first assistant.";
  let url = p.url;
  let headers = { "content-type": "application/json" };
  let body;
  if (provider === "anthropic") {
    headers = { ...headers, "x-api-key": key, "anthropic-version": "2023-06-01" };
    body = { model: p.model, max_tokens: 2048, system, messages };
  } else if (provider === "gemini") {
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + p.model + ":generateContent?key=" + encodeURIComponent(key);
    body = { systemInstruction: { parts: [{ text: system }] }, contents: messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })) };
  } else {
    headers.authorization = "Bearer " + key;
    body = { model: p.model, messages: [{ role: "system", content: system }, ...messages], temperature: 0.7 };
  }
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || data.message || ("AI 제공업체 오류 " + response.status));
  const answer = provider === "anthropic"
    ? data.content?.filter(x => x.type === "text").map(x => x.text).join("\n")
    : provider === "gemini"
      ? data.candidates?.[0]?.content?.parts?.map(x => x.text).join("\n")
      : data.choices?.[0]?.message?.content;
  if (!answer) throw new Error("AI 응답이 비어 있습니다.");
  return answer;
}

app.get("/api/providers", (_req, res) => {
  res.set("Cache-Control", "no-store");
  res.json(Object.fromEntries(Object.entries(providers).map(([k, v]) => [k, { configured: Boolean(process.env[v.env]) }])));
});
app.post("/api/chat", async (req, res) => {
  try {
    const { provider = "openai", messages = [] } = req.body || {};
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 20) return res.status(400).json({ error: "대화 내용이 올바르지 않습니다." });
    const clean = messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 12000) }));
    res.json({ answer: await ask(provider, clean), provider });
  } catch (e) {
    res.status(400).json({ error: e.message || "요청 처리 실패" });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log("IRU AI 5.0 public no-login server listening on " + port));
