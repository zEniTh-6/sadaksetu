# Mobile app

Expo app for citizens, contractors and officers. Citizens can report a pothole, follow their reports, and see public reports on Home and on the map. Contractors see their jobs, start work, and send progress and repair photos. Officers see the repairs to check, take site photos and save what they found. Admins see a placeholder.

```powershell
npm ci
npm start
```

Scan the QR code with Expo Go. The phone and the laptop must be on the same Wi-Fi.

## Reach the API from the phone

Start the API on the laptop first, see the [main README](../README.md). The app uses port 3000 on the computer that Expo runs on. Windows has to let the phone in, once, from PowerShell as administrator:

```powershell
New-NetFirewallRule -DisplayName "SadakSetu API" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
```

To check it, open `http://<laptop address>:3000/health` in the phone's browser. The laptop address is the one that `npm start` shows after `exp://`.

To use another API or other map tiles, copy `.env.example` to `.env` and change it. `npx expo start --tunnel` carries only the app, not the API, so it needs an `API_URL` that the phone can reach.

## Notes

`npm start` builds with one worker, because more of them can run a laptop out of memory. The first build is slower for it.

Checks: `npm test`, `npm run typecheck` and `npm run lint`. Screens use the tokens and components in [docs/design-system.md](../docs/design-system.md) only.

The map is Leaflet in a WebView. `src/map/leafletFiles.ts` holds a copy of it, made with `node scripts/copyLeaflet.mjs`.
