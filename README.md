# WarBand

**Teams/Slack-style hub for tabletop groups** — channels, calendar sync, messaging, video, **JWT auth**, **SQLite**, optional **Teams app package** and **Slack Bolt bot**.

![React](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=white)
![Node](https://img.shields.io/badge/Node-Express-339933?logo=nodedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-persistent-003B57?logo=sqlite&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-green)

Built for tabletop RPG and board-game groups that live in Teams or Slack workflows: one place for the warband, session calendar, chat, and the virtual table.

---

## Quick start

```bash
git clone https://github.com/dglogan42/WarBand.git
cd WarBand
npm install
npm install --prefix client
npm run dev
```

| Service | URL |
|---------|-----|
| **Web app** | http://localhost:5174 |
| **API + WebSocket** | http://localhost:4000 |

### Demo login

| Email | Password |
|-------|----------|
| `demo@warband.local` | `warband` |
| `gm@warband.local` | `warband` |

Or register a new account from the gate screen.

---

## Features

| Area | Details |
|------|---------|
| **Auth** | Register / login, bcrypt passwords, JWT (Bearer + Socket.IO handshake) |
| **Persistent DB** | SQLite (`data/warband.sqlite`) — users, warbands, channels, messages, events, video rooms |
| **Team groups** | Warbands, members, channels |
| **Messaging** | Real-time Socket.IO chat + typing indicators |
| **Calendar sync** | ICS export for Outlook / Google / Apple / Teams |
| **Video** | Jitsi Meet rooms + Teams meeting links on events |
| **Teams app** | Sideloadable manifest package (`teams/`) |
| **Slack bot** | Optional Bolt slash commands (`slack/`) |

### Demo seed tables

- **Shadows of Thornwall** — D&D 5e weekly  
- **Starfall Compact** — Stars Without Number  

---

## Persistent DB + auth

- **Engine:** better-sqlite3  
- **Path:** `WARBAND_DB` or `./data/warband.sqlite` (gitignored)  
- **Seed:** First run creates demo users, warbands, messages, and sessions  
- **JWT:** `WARBAND_JWT_SECRET` (see `.env.example`)

```http
POST /api/auth/register  { "email", "password", "name" }
POST /api/auth/login     { "email", "password" }
GET  /api/auth/me        Authorization: Bearer <token>
```

All domain routes require auth except health and ICS calendar feeds.

---

## Microsoft Teams app manifest

See **[teams/README.md](teams/README.md)**.

```bash
npm run teams:package   # → warband-teams.zip
```

Sideload in Teams after pointing `manifest.json` URLs at an HTTPS host (e.g. ngrok).

---

## Slack Bolt bot

See **[slack/README.md](slack/README.md)**.

```bash
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_SIGNING_SECRET=...
export SLACK_APP_TOKEN=xapp-...   # Socket Mode
npm run dev
```

| Command | Action |
|---------|--------|
| `/warband next` | Next session (+ Teams button if linked) |
| `/warband sessions` | Upcoming sessions |
| `/warband tables` | List warbands |
| `/warband post general Hello` | Post into a WarBand channel |

Without Slack env vars the bot stays idle.

---

## Environment

Copy `.env.example` and set values as needed:

| Variable | Purpose |
|----------|---------|
| `PORT` | API port (default 4000) |
| `WARBAND_JWT_SECRET` | JWT signing key |
| `WARBAND_DB` | SQLite file path |
| `WARBAND_WEB_ORIGIN` | Extra CORS origin |
| `SLACK_*` | Optional Bolt bot |

Never commit real secrets.

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | API + Vite client |
| `npm run dev:server` | API only |
| `npm run dev:client` | Client only (`:5174`, proxies `/api`) |
| `npm run build` | Production client build |
| `npm start` | API production start |
| `npm run teams:package` | Build Teams sideload zip |

---

## Project layout

```
WarBand/
├── server/src/
│   ├── index.ts       # Express + Socket.IO
│   ├── db.ts          # SQLite schema, seed, queries
│   ├── auth.ts        # JWT helpers + middleware
│   ├── slackBot.ts    # Optional Slack Bolt
│   └── types.ts
├── client/            # React SPA (Vite)
├── teams/             # Microsoft Teams manifest + icons
├── slack/             # Slack setup guide
├── data/              # SQLite (runtime, gitignored)
├── .env.example
├── LICENSE
└── README.md
```

---

## Requirements

- Node.js 20+ (22 recommended)
- npm 10+

---

## License

This project is licensed under the [MIT License](LICENSE).

---

## Contributing

1. Fork and create a feature branch.  
2. Keep secrets out of the repo (use `.env.example` only).  
3. Run `npm run build` before opening a PR.  
4. Do not commit real player PHI or production credentials.
