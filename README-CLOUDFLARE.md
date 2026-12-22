# Visual Assistant — Cloudflare deployment

The `cloudflare-migration` branch runs the existing React/Vite application and its API routes on one Cloudflare Worker. Firebase Authentication and Firestore remain in the existing Firebase project. Gemini requests are made server-side; the Gemini API key must never be added to frontend variables.

## Requirements

- Node.js 22 or newer
- A Cloudflare account with Workers access
- A Gemini API key from Google AI Studio
- The Firebase project used by `firebase-applet-config.json`

## Local development

```bash
npm install
npm run dev
```

The Cloudflare Vite plugin runs the Worker locally. Configure the Gemini key locally in `.dev.vars` (this file is ignored by Git). The Firebase project ID and model are already supplied by `wrangler.jsonc`:

```dotenv
GEMINI_API_KEY=your_gemini_api_key
```

## Deploy

1. Authenticate Wrangler:

   ```bash
   npx wrangler login
   ```

2. Add the Gemini API key as a Worker secret:

   ```bash
   npx wrangler secret put GEMINI_API_KEY
   ```

3. Build and deploy:

   ```bash
   npm run deploy
   ```

The Firebase project ID and model name are non-secret Worker variables in `wrangler.jsonc`. Firebase client configuration is intentionally public; Firebase security must be enforced by Authentication and Firestore Security Rules.

## API

- `GET /api/health`
- `POST /api/analyze` — requires a valid Firebase ID token from a verified-email account.
- `POST /api/chat` — requires a valid Firebase ID token from a verified-email account.

The Worker verifies Firebase ID tokens using Google's rotating public signing keys. It does not use Firebase Admin SDK or service-account credentials.

## Important operational notes

- The current in-memory rate limiter and analysis cache are isolate-local, best-effort optimizations. They are not globally consistent or durable across Worker instances/restarts. Add a Durable Object or another shared store before relying on them as hard global quotas.
- Gemini free-tier availability and quotas depend on the Google AI Studio project, model, region, and current Google terms. Cloudflare hosting does not make Gemini API usage unlimited or guarantee that all requests remain free.
- No screenshots are written by the Worker to Firestore. Existing client-side session persistence and Firestore rules remain in place.
