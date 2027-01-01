# Web dashboard

Next.js dashboard for Officers and Admins. Officers have the review queue, the page of a report with all review actions, a page to set priorities, a page to assign contractors and change deadlines, and a page to check the evidence of a repair. Admins decide about repairs and disputes, and have an overview, escalations, the audit log, staff accounts, contractors and the working calendar.

The backend has to be running first, and the worker too, or reports get no flags from the checks. See the [main README](../README.md).

```powershell
npm ci
Copy-Item .env.example .env
npm run dev
```

Open http://localhost:3001 and sign in with the Officer from `npm run seed`. All components are on http://localhost:3001/design-system.

Checks: `npm test`, `npm run typecheck`, `npm run lint` and `npm run build`. Pages use the tokens and components in [docs/design-system.md](../docs/design-system.md) only, and all text is in `messages/en.ts`.

## How it talks to the backend

- `/session/login`, `/session/refresh` and `/session/logout` keep the refresh token in a cookie that page scripts cannot read. The access token is only in the memory of the page.
- `/api/...` passes requests for `/issues`, `/officer`, `/me` and the `/admin` addresses that the pages use on to `API_URL`, with the access token and without cookies.

## Settings

| Variable                          | Meaning                                                           |
| --------------------------------- | ----------------------------------------------------------------- |
| `API_URL`                         | Address of the backend                                            |
| `SESSION_IDLE_MINUTES`            | Minutes without activity before staff are signed out, 30 if empty |
| `MAP_TILE_URL`, `MAP_ATTRIBUTION` | Map pictures, see `docs/backend-plan.md`                          |

In production (`npm run build`, `npm start`) the cookie is `Secure`, so the dashboard needs HTTPS. Only `localhost` works without it.
