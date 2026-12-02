# Food Surplus Network

Hyperlocal food-rescue platform: kitchens post surplus, volunteers/NGOs claim and collect it,
citizens reserve portions, everything else (escalation, last call, expiry, disposal) is automatic.

- **Server** — Node 20 + Express 4 + MongoDB (Mongoose). JWT auth, 6 roles, geospatial search,
  lifecycle scheduler, disposal hierarchy (animal feed → biogas → compost → recycle → landfill),
  monthly stats + CSV, notifications, offline-capable assistant ("Annapurna", en/hi/kn).
- **Client** — React 18 + Vite, Leaflet maps, Leaflet-free charts, i18n (English / हिन्दी / ಕನ್ನಡ),
  installable-feeling SPA with 26 screens.

## Quick start

```bash
npm run setup          # installs server + client deps, writes server/.env with a random JWT_SECRET
# start MongoDB (local mongod, Docker or Atlas) and point MONGO_URI at it
npm run seed           # 37 users, ~40 listings, needs, disposal records, tasks
npm run dev            # API on :5000 + Vite on :5173  →  open http://localhost:5173
```

Demo logins (password `password123`): `admin@`, `provider@`, `ngo@`, `volunteer@`,
`recipient@`, `citizen@` `foodsurplus.in`.

Production build: `npm run build` (client → `client/dist`) then `npm start`; the API serves
`client/dist` on port 5000 with SPA fallback.

## First run gives "Missing required setting(s) in server/.env"?

That is the setup step, not a bug — the repository never ships `server/.env`
(no secrets in source). Run **`npm run setup`** once from the project root (the
folder holding `package.json`, `server\`, `client\`):

```powershell
cd C:\Users\<you>\OneDrive\Desktop\food-surplus-network\food-surplus-network
npm run setup          # writes server/.env + client/.env with a random JWT_SECRET
npm install            # also runs `npm run setup` automatically (postinstall)
npm run seed           # demo data (MongoDB must be running)
npm run dev
```

The error text `Missing required setting(s) in server/.env: MONGO_URI, JWT_SECRET`
means only that step was skipped. `npm run setup` never overwrites an existing
`.env`, so it is always safe to run again.

## Windows quick start (PowerShell)

Open PowerShell **in the folder that contains `package.json` and `server/`, `client/`**
(not inside `server`, not inside the extra nested folder):

```powershell
cd C:\Users\<you>\Desktop\food-surplus-network\food-surplus-network
npm run setup        # 1. creates server/.env + client/.env (once)
npm install          # 2. installs ALL dependencies (server + client workspaces)
npm run seed         # 3. optional: demo users, listings, needs, disposals
npm run dev          # 4. API on :5000 and UI on :5173  ->  http://localhost:5173
```

`npm install` must run once at the project root — the root `package.json` declares
`workspaces: ["server", "client"]`, so a single install covers both. Running
`npm run dev` inside `server/` before that install fails with
`ERR_MODULE_NOT_FOUND: Cannot find package 'dotenv'`.

MongoDB is required. Either:

- install MongoDB Community Server and it runs as a Windows service on `127.0.0.1:27017`, or
- use Docker: `docker run -d -p 27017:27017 --name fsn-mongo mongo:7`, or
- put an Atlas connection string in `server/.env` as `MONGO_URI=mongodb+srv://...`

Useful single commands when debugging:

```powershell
npm run dev:server   # only the API (node --watch)
npm run dev:client   # only Vite
npm start            # API in plain mode (no watcher); serves client/dist if you built it
npm run build        # build the client for production
npm test             # server unit tests
```

## Tests

```bash
npm test                 # server unit tests (25)
npm run test:integration # 42 API flow checks + 22 scheduler/lifecycle checks
node scripts/syntax-check.js
node tests/e2e/smoke.js  # browser click-through, needs playwright + chromium
```

Integration tests assume the API is running with `LIFECYCLE_INTERVAL_MS=5000`.

## Configuration

Everything lives in `server/.env` (see `server/.env.example`): Mongo URI, JWT secret,
allowed client origins, alert radius/last-call/claim timers, stats time zone, optional AI keys
(Gemini/Groq/OpenAI/Anthropic — with no key the assistant runs in offline rule-based mode),
and `FRAME_ANCESTORS` for embedding the UI in a preview iframe.

## Layout

```
server/  src/{app,index}.js routes/ models/ services/ middleware/ utils/  seed/  tests/  scripts/
client/  src/pages (26) components/ api/ context/ i18n/ styles/  public/images/food/
tests/   e2e/smoke.js
```
