import express from "express";
import { createClient } from "@supabase/supabase-js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.get("/healthz", (_req,res)=>res.json({ok:true,app:"IRU AI 5.0"}));

const providers = {
  openai: { key:"OPENAI_API_KEY", url:"https://api.openai.com/v1/chat/completions", model:"gpt-4o-mini" },
  anthropic: { key:"ANTHROPIC_API_KEY", url:"https://api.anthropic.com/v1/messages", model:"claude-3-5-haiku-latest" },
  gemini: { key:"GEMINI_API_KEY", url:null, model:"gemini-2.5-flash" },
  groq: { key:"GROQ_API_KEY", url:"https://api.groq.com/openai/v1/chat/completions", model:"llama-3.3-70b-versatile" },
  deepseek: { key:"DEEPSEEK_API_KEY", url:"https://api.deepseek.com/chat/completions", model:"deepseek-chat" },
  mistral: { key:"MISTRAL_API_KEY", url:"https://api.mistral.ai/v1/chat/completions", model:"mistral-small-latest" }
};

async function askProvider(provider, messages) {
  const p = providers[provider];
  if (!p) throw new Error("지원하지 않는 AI 엔진입니다.");
  const key = process.env[p.key];
  if (!key) throw new Error(provider + " API 키가 서버에 등록되지 않았습니다. 운영자 환경변수에 " + p.key + "를 설정해 주세요.");
  let url = p.url, headers = { "content-type":"application/json" }, body;
  if (provider === "anthropic") {
    headers = {...headers, "x-api-key":key, "anthropic-version":"2023-06-01"};
    body = {model:p.model, max_tokens:2048, messages:messages.filter(m=>m.role!=="system"), system:messages.find(m=>m.role==="system")?.content};
  } else if (provider === "gemini") {
    url = "https://generativelanguage.googleapis.com/v1beta/models/" + p.model + ":generateContent?key=" + encodeURIComponent(key);
    body = {contents:messages.filter(m=>m.role!=="system").map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]})), systemInstruction:{parts:[{text:messages.find(m=>m.role==="system")?.content || "You are IRU AI."}]}};
  } else {
    headers.authorization = "Bearer " + key;
    body = {model:p.model, messages:[{role:"system",content:"You are IRU AI 5.0, a helpful Korean-first AI assistant."},...messages.filter(m=>m.role!=="system")], temperature:0.7};
  }
  const response = await fetch(url,{method:"POST",headers,body:JSON.stringify(body)});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error?.message || data.message || ("AI provider error " + response.status));
  const answer = provider==="anthropic" ? data.content?.filter(x=>x.type==="text").map(x=>x.text).join("\n")
    : provider==="gemini" ? data.candidates?.[0]?.content?.parts?.map(x=>x.text).join("\n")
    : data.choices?.[0]?.message?.content;
  if (!answer) throw new Error("AI 응답을 받지 못했습니다.");
  return answer;
}

app.post("/api/chat", async (req,res) => {
  try {
    const {provider="openai", messages=[]} = req.body || {};
    if (!Array.isArray(messages) || messages.length===0 || messages.length>30) return res.status(400).json({error:"대화 내용이 올바르지 않습니다."});
    const clean = messages.map(m=>({role:["user","assistant","system"].includes(m.role)?m.role:"user",content:String(m.content||"").slice(0,12000)}));
    const answer = await askProvider(provider,clean);
    res.json({answer,provider});
  } catch(e) { res.status(400).json({error:e.message || "요청 처리 실패"}); }
});

const port = process.env.PORT || 3000;
app.listen(port,"0.0.0.0",()=>console.log("IRU AI 5.0 listening on "+port));