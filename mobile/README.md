# Mobile app

Expo app for citizens, contractors and officers. Only the citizen Home screen exists, with sample data.

```powershell
npm ci
npm start
```

Scan the QR code with Expo Go. The phone and the laptop must be on the same Wi-Fi. If the network blocks it, use `npx expo start --tunnel`.

`npm start` builds with one worker, because more of them can run a laptop out of memory. The first build is slower for it.

Checks: `npm run typecheck` and `npm run lint`. Screens use the tokens and components in [docs/design-system.md](../docs/design-system.md) only.
