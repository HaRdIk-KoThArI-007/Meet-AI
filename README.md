This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Demo Video

[![Watch the Demo](https://img.youtube.com/vi/_8-Hq6UcXGg/maxresdefault.jpg)](https://youtu.be/_8-Hq6UcXGg)

Click the image above to watch the tutorial video.

## Getting Started

1. Copy `.env.example` to `.env` and fill in the values.
2. Install dependencies and push the schema to your Neon database:

```bash
npm install
npm run db:push
```

3. Run the app, the Inngest dev server and the webhook tunnel in separate terminals:

```bash
npm run dev
npx inngest-cli@latest dev
npm run dev:webhook
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## AI (Google Gemini)

- Summaries and post-meeting chat use Gemini through its OpenAI-compatible REST API (`GEMINI_CHAT_MODEL`).
- The live agent uses the Gemini Live API (`GEMINI_LIVE_MODEL`). While a call is open, the participant's browser joins it as the agent and connects to Gemini with a single-use token, so `GEMINI_API_KEY` stays on the server. The agent can stay in a call for about 60 minutes.
- Both default models have a [free tier](https://ai.google.dev/gemini-api/docs/pricing) with [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits). To stay on it, create the key in a Google project without billing.
- On the free tier Google may use and review the conversations, so do not use it for confidential meetings. It also may not be used to serve users in the EEA, the UK or Switzerland, or anyone under 18. See the [terms](https://ai.google.dev/gemini-api/terms).

## Deployment

After deploying, point these at the production URL:

- `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL`
- the GitHub and Google OAuth callbacks: `/api/auth/callback/github` and `/api/auth/callback/google`
- the Stream webhook: `/api/webhook`
- the Inngest app: `/api/inngest`
