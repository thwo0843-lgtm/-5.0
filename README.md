# IRU AI 5.0
Public Korean-first multi-provider AI chat application.

## Included
- Supabase email/password registration and login.
- Per-user chat history in Postgres with Row Level Security.
- Node.js / Express backend with server-side provider API keys.
- OpenAI, Anthropic Claude, Google Gemini, Groq, DeepSeek and Mistral adapters.

## Render deployment
Create a Web Service from this repository. Runtime Node, build command `npm install`, start command `npm start`, health check `/healthz`, region Singapore.

Set environment variables:
- `SUPABASE_URL=https://tymjxmukcemqndcjaskh.supabase.co`
- `SUPABASE_PUBLISHABLE_KEY` (project publishable key)
- One or more of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`.

AI provider keys are billed separately and must remain server-side. Configure email confirmation, production redirect URLs, rate limits, quotas, privacy policy and terms before public promotion.