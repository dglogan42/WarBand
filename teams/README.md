# Microsoft Teams app package (Warband)

Sideload Warband into Teams as a personal/team tab that opens the web app.

## Package contents

| File | Purpose |
|------|---------|
| `manifest.json` | Teams app manifest v1.17 |
| `icons/color.png` | 192×192 full-color icon |
| `icons/outline.png` | 32×32 outline icon |

## Build the zip

```bash
cd teams
cp icons/color.png color.png
cp icons/outline.png outline.png
zip -r ../warband-teams.zip manifest.json color.png outline.png
rm color.png outline.png
```

Or from repo root:

```bash
npm run teams:package
```

## Sideload (dev)

1. Host Warband over **HTTPS** (Teams requires it). Locally, use [ngrok](https://ngrok.com/) or similar:
   ```bash
   ngrok http 5174
   ```
2. Update `manifest.json`:
   - `contentUrl` / `websiteUrl` / `configurationUrl` → your HTTPS URL  
   - `validDomains` → your host  
   - `id` and `webApplicationInfo.id` → a real GUID (`uuidgen`)  
3. Rebuild the zip.  
4. In Teams: **Apps → Manage your apps → Upload an app → Upload a custom app**.  
5. Open the **Warband** personal tab.

## Production notes

- Register an Entra ID app for SSO if you want Teams identity → Warband JWT exchange.  
- Replace demo `contentUrl` with your production SPA.  
- Publish via Partner Center for org-wide distribution.

## Calendar in Teams

Users can also import/subscribe to:

```
GET /api/warbands/{warbandId}/calendar.ics
```

into Outlook / Teams calendar without the tab.
