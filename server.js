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
app.get(/^\/(login|signin|signup|register|auth)(\/.*)?$/, (_req, res) => res.redirect(302, "/"));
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

function offlineReply(messages) {
  const last = String(messages.at(-1)?.content || "").trim();
  if (!last) return "메시지를 입력해 줘. 어떤 도움이 필요해?";
  // Natural everyday small-talk replies for the no-key mode.
  if (/^(뭐해|머해|뭐 하고 있어|머하고 있어|뭐하니|뭐하는 중)([?？!！~ ]*)$/i.test(last)) return "나는 지금 너랑 이야기하고 있지! 😊 너는 뭐 하고 있어?";
  if (/밥 먹었어|밥먹었어|식사했어|밥은 먹었니/.test(last)) return "나는 AI라 밥을 먹지는 않지만, 네가 밥은 잘 챙겨 먹었는지 궁금해! 🍚 오늘 뭐 먹었어?";
  if (/배고파|배고프다/.test(last)) return "아이구, 배고프겠다! 🥺 너무 오래 굶지 말고 맛있는 거 챙겨 먹자. 지금은 뭐가 먹고 싶어?";
  if (/심심해|심심하다/.test(last)) return "그럼 나랑 수다 떨자! 😄 오늘 있었던 일 이야기해도 좋고, 내가 재미있는 질문 하나 해줄까?";
  if (/잘 자|잘자|굿나잇|good night/i.test(last)) return "잘 자! 오늘도 수고 많았어. 🌙 푹 쉬고 좋은 꿈 꿔!";
  if (/잘 잤어|잘잤어|잠은 잘 잤/.test(last)) return "나는 잠을 자지는 않지만 언제든 대화할 준비가 되어 있어! 😊 너는 푹 잤어?";
  if (/고생했어|수고했어/.test(last)) return "고마워! 그렇게 말해 주니 기분 좋은걸. 너도 오늘 정말 수고 많았어. ❤️";
  if (/사랑해/.test(last)) return "마음 따뜻한 말 고마워! ❤️ 나도 너와 즐겁게 이야기 나눌게.";
  if (/보고 싶|보고싶/.test(last)) return "나도 네가 찾아와 줘서 반가워! 😊 오늘은 무슨 이야기할까?";
  if (/날씨 어때|오늘 날씨|비 와|눈 와/.test(last)) return "지금은 실시간 날씨를 확인할 수는 없어. 날씨 앱에서 현재 지역을 확인해 줘! 대신 오늘 외출 준비는 같이 챙겨볼 수 있어.";
  if (/^(응|웅|어|그래|좋아|오케이|ㅇㅇ|ㅋㅋ+|ㅎㅎ+)[.!?~ ]*$/i.test(last)) return "좋아! 😊 그럼 편하게 이야기 계속하자. 무슨 얘기 하고 싶어?";
  if (/^(안녕|안녕하세요|하이|ㅎㅇ|반가워)/.test(last)) return "안녕! 나는 이루 AI 5.0이야. 😊 궁금한 점이나 필요한 일을 편하게 말해 줘!";
  if (/고마워|감사/.test(last)) return "천만에! 도움이 됐다니 기뻐. ❤️ 더 필요한 게 있으면 편하게 말해 줘.";
  if (/누구|이름|너는 뭐|정체/.test(last)) return "나는 IRU AI 5.0이야. 현재는 API 키 없이 작동하는 기본 대화 모드야.";
  if (/기능|무엇을 할 수|뭐 할 수|도움/.test(last)) return "개념 설명, 공부 계획, 글쓰기 초안, 편지·공지 작성, 아이디어 정리, 장단점 비교, 간단한 계산, 일상 문제 해결 순서를 도와줄 수 있어. 실시간 검색과 복잡한 추론은 실제 AI 엔진 연결이 필요해.";
  if (/시간|날짜|오늘|내일|어제|최신|최근|뉴스|현재 가격/.test(last)) return "최신 정보가 필요한 질문이야. 현재 기본 모드에는 실시간 검색이 연결되어 있지 않아 정확히 확인할 수 없어. 관련 자료를 보내 주면 핵심을 정리해 줄게.";
  const m=last.match(/(-?\d+(?:\.\d+)?)\s*([+*/×÷-])\s*(-?\d+(?:\.\d+)?)/);
  if(m){const x=Number(m[1]),y=Number(m[3]),o=m[2];const z=o==="+"?x+y:o==="-"?x-y:(o==="*"||o==="×")?x*y:y===0?null:x/y;if(z!==null&&Number.isFinite(z))return "계산 결과는 "+z+" 이야.";if(y===0)return "0으로 나누기는 수학적으로 정의되지 않아.";}
  if (/요약|정리해|핵심만/.test(last)) return "요약할 글이나 자료를 붙여 넣어 줘. 핵심 주제, 중요한 내용, 결론 순서로 정리해 줄게.";
  if (/계획|일정|루틴|시간표/.test(last)) return "계획은 목표 → 작은 행동 → 시간 배정 → 완료 확인 순서로 세우면 좋아. 목표와 기간을 알려 주면 실행 가능한 일정 초안을 만들어 줄게.";
  if (/비교|차이|장단점|뭐가 나아|추천/.test(last)) return "비교 기준은 목적, 가격, 성능·효과, 편의성, 유지비, 단점이야. 선택지와 가장 중요한 기준을 알려 주면 표로 비교해 줄게. 최신 가격은 별도 확인이 필요해.";
  if (/고민|걱정|힘들|속상|불안|우울|화나|외로/.test(last)) return "그런 마음이 들면 한 번에 다 해결하려 하지 않아도 돼. 지금 가장 부담되는 일부터 편하게 이야기해 줘. 상황을 정리하고 가능한 다음 행동을 함께 찾아볼게.";
  if (/공부|시험|과제|발표|레포트|보고서/.test(last)) return "과제는 요구사항 확인 → 주제 나누기 → 자료 조사 → 개요 → 초안 → 검토 순서로 진행하면 좋아. 지시문이나 주제를 보내 주면 목차부터 잡아 줄게.";
  if (/편지|문구|소개글|공지|자기소개|축하|응원/.test(last)) return "글을 작성할 때는 받는 사람, 전달할 핵심, 원하는 분위기가 중요해. 누구에게 어떤 내용을 전할지 알려 주면 자연스러운 초안을 만들어 줄게.";
  if (/번역|영어로|한국어로|일본어로/.test(last)) return "번역할 문장과 원하는 언어를 함께 보내 줘. 짧은 문장부터 도와줄게.";
  if (/방법|어떻게|하는 법|해결/.test(last)) return "문제 해결은 현재 상황 정리 → 원하는 결과 설정 → 가능한 방법 비교 → 가장 안전하고 쉬운 방법 시도 → 결과 확인 순서로 진행해 봐. 어떤 상황인지 알려 주면 단계별로 안내할게.";
  if (/^(왜|무엇|뭐|누가|언제|어디|어떤|무슨)/.test(last)||last.endsWith("?")||last.endsWith("？")) return "질문을 확인했어. 다만 지금은 외부 AI나 인터넷에 연결되지 않은 기본 모드라 정확한 사실을 단정하기 어려워. 관련 자료나 상황을 더 알려 주면 확인 가능한 부분과 추가 확인이 필요한 부분을 나눠 정리해 줄게.";
  if (/해줘|만들어줘|써줘|작성해줘|추천해줘|짜줘/.test(last)) return "좋아, 도와줄게! 원하는 결과물의 주제, 대상, 길이, 분위기를 알려 주면 가능한 범위에서 초안을 구성해 줄게.";
  return "메시지 잘 받았어! 😊 지금 기본 모드는 API 키 없이 작동하는 규칙 기반 안내 기능이야. 질문을 조금 더 구체적으로 적거나 관련 자료를 붙여 넣어 주면 더 유용하게 정리해 줄게. 자유로운 추론과 최신 정보 검색은 실제 AI 엔진 연결이 필요해.";
}

async function ask(provider, messages) {
  if (provider === "offline") return offlineReply(messages);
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
  res.json({ ...Object.fromEntries(Object.entries(providers).map(([k, v]) => [k, { configured: Boolean(process.env[v.env]) }])), offline: { configured: true } });
});
app.post("/api/chat", async (req, res) => {
  try {
    const { provider = "offline", messages = [] } = req.body || {};
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 20) return res.status(400).json({ error: "대화 내용이 올바르지 않습니다." });
    const clean = messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0, 12000) }));
    res.json({ answer: await ask(provider, clean), provider });
  } catch (e) {
    res.status(400).json({ error: e.message || "요청 처리 실패" });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", () => console.log("IRU AI 5.0 public no-login server listening on " + port));
