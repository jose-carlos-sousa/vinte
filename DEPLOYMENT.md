# Vinte: Deployment and Google OAuth

## Production

- App URL: https://vinte.2409jmsousa.workers.dev
- Health check: https://vinte.2409jmsousa.workers.dev/api/health
- Cloudflare Worker: `vinte`
- D1 database: `vinte`
- D1 database ID: `705073c9-aa63-40fb-a264-7b308d37efff`
- APP_ORIGIN: `https://vinte.2409jmsousa.workers.dev`

## Google OAuth

Application type: Web application

Authorized JavaScript origins:

```text
https://vinte.2409jmsousa.workers.dev
http://localhost:5173
```

Authorized redirect URIs:

```text
https://vinte.2409jmsousa.workers.dev/api/auth/google/callback
http://localhost:5173/api/auth/google/callback
```

OAuth consent screen:

- User type: External
- App name: Vinte
- Scopes: `openid`, `email`, `profile`
- Add your Google email as a test user while the app is in Testing
- Publish the app before opening login to everyone

## Cloudflare secrets

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npm run deploy
```

Check Google login is enabled:

```bash
curl -s https://vinte.2409jmsousa.workers.dev/api/auth/config
```

Expected:

```json
{"googleEnabled":true}
```

## Local development with Google login

Create `.dev.vars` in the project root:

```text
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
APP_ORIGIN=http://localhost:5173
```

Then run:

```bash
npm run dev
```

## Redeploy and database commands

```bash
npm run deploy
npm run db:migrate:remote
npm run db:seed:remote
```

## Notes

- Email and password login works without Google OAuth.
- No R2 bucket is used. Figures are served from static assets under `/assets/content/`.
- Old identifiers from the previous name were renamed to Vinte, including cookies, IndexedDB, service worker caches, D1 and Worker names.
