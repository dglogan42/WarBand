# Slack Bolt bot (Warband)

Optional Slack integration using [@slack/bolt](https://slack.dev/bolt-js).

## Slash commands

| Command | Description |
|---------|-------------|
| `/warband help` | List commands |
| `/warband next` | Next upcoming session (with Teams button if linked) |
| `/warband sessions` | Upcoming sessions list |
| `/warband tables` | List warbands |
| `/warband post <channel> <message>` | Post into a Warband chat channel |

Also responds to **@Warband** app mentions with the next session.

## Setup

1. Create a Slack app at https://api.slack.com/apps  
2. **OAuth & Permissions** → Bot Token Scopes:
   - `commands`
   - `chat:write`
   - `app_mentions:read`
3. **Slash Commands** → Create `/warband`  
   - Request URL: `https://YOUR_HOST/slack/events` (HTTP mode) **or** use Socket Mode  
4. **Event Subscriptions** → Subscribe to `app_mention`  
5. **Socket Mode** (recommended for local dev):
   - Enable Socket Mode  
   - Generate **App-Level Token** (`connections:write`) → `SLACK_APP_TOKEN`  
6. Install app to workspace → copy **Bot User OAuth Token** → `SLACK_BOT_TOKEN`  
7. **Basic Information** → Signing Secret → `SLACK_SIGNING_SECRET`

## Environment

```bash
export SLACK_BOT_TOKEN=xoxb-...
export SLACK_SIGNING_SECRET=...
export SLACK_APP_TOKEN=xapp-...   # Socket Mode
npm run dev
```

Without these variables the API still runs; the bot stays idle.

## HTTP mode (no Socket Mode)

Omit `SLACK_APP_TOKEN`. Bolt listens on `SLACK_PORT` (default **4001**). Point Slack Request URLs at that port (via ngrok).
