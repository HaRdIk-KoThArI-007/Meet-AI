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

## AI (xAI Grok)

- Summaries and post-meeting chat use Grok through the OpenAI-compatible REST API (`XAI_CHAT_MODEL`).
- The live agent uses the Grok realtime voice API (`XAI_REALTIME_MODEL`). While a call is open, the participant's browser joins it as the agent and connects to xAI with a short-lived token, so `XAI_API_KEY` stays on the server.
- The xAI API is billed by usage, and live calls are billed per minute. See the [xAI pricing](https://docs.x.ai/developers/pricing).

## Deployment

After deploying, point these at the production URL:

- `NEXT_PUBLIC_APP_URL` and `BETTER_AUTH_URL`
- the GitHub and Google OAuth callbacks: `/api/auth/callback/github` and `/api/auth/callback/google`
- the Stream webhook: `/api/webhook`
- the Inngest app: `/api/inngest`
