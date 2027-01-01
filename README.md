# SadakSetu

Pothole reporting and repair tracking for Sangli-Miraj-Kupwad City Municipal Corporation.

| Folder      | Contents                                                                                |
| ----------- | --------------------------------------------------------------------------------------- |
| `backend/`  | Express API, worker, database access, migrations, tests                                 |
| `web/`      | Dashboard for Officers, and a page with alerts for Admins ([how to run](web/README.md)) |
| `mobile/`   | App for Citizens, Contractors and Officers ([how to run](mobile/README.md))             |
| `packages/` | Colours, text styles and icons shared by both apps                                      |
| `ai/`       | Service that checks photos and compares descriptions ([how to run](ai/README.md))       |
| `docs/`     | Plans, decisions, [API notes](docs/api.md)                                              |

## Set up the backend

You need Node.js 24 and Oracle XE running on your machine. The commands are for PowerShell.

1. Install the packages and create your settings file:

   ```powershell
   cd backend
   npm install
   Copy-Item .env.example .env
   notepad .env
   ```

   Choose a password for `DB_PASSWORD` and another for `DB_TEST_PASSWORD`. Do not use a double quote in them. Leave the other database values as they are for a normal XE install.

   For `JWT_SECRET`, paste the output of this command:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

   Choose the three `SEED_` passwords too. Each needs at least 8 characters with a letter and a digit.

2. Create the two database users. The first prompt is for your SYSTEM password. After that, enter the same names and passwords as in `.env`.

   ```powershell
   sqlplus system@//localhost:1521/XEPDB1 '@sql/setup-dev-user.sql'
   ```

   This is needed only once. If it stops halfway, connect as SYSTEM, remove whichever user was created with `DROP USER SADAKSETU CASCADE;` or `DROP USER SADAKSETU_TEST CASCADE;`, and run it again. Dropping a user deletes all its data.

3. Apply the migrations:

   ```powershell
   npm run migrate
   ```

4. Create the development accounts:

   ```powershell
   npm run seed
   ```

   This creates an admin (9000000001), an officer (9000000002) and three contractors (9000000003 to 9000000005) with the passwords from `.env`, and a few holidays. Running it again changes nothing.

5. Start the API:

   ```powershell
   npm run dev
   ```

   Then, in a second window:

   ```powershell
   Invoke-RestMethod http://localhost:3000/health
   ```

   It should show `ok` as `True` and `database` as `up`.

6. In another window, start the worker. It checks new reports and looks for late work in the background. Reports are accepted without it too.

   ```powershell
   npm run worker
   ```

   The worker needs the [AI service](ai/README.md) to check photos. Without `AI_URL` in `.env`, those checks wait and everything else works.

## Test

From `backend/`:

```powershell
npm test
npm run typecheck
npm run lint
```

`npm test -- e2e` runs only the walk through the whole first slice, from a new report to an accepted one.

The tests connect as `DB_TEST_USER` and never use the development data.

In `web/` and `mobile/`, run `npm test`, `npm run typecheck` and `npm run lint`.

[docs/backend-plan.md](docs/backend-plan.md) says what is built and what is not.

## Run a production build

The database must use the character set `AL32UTF8`. The migrations stop if it does not. There is no script yet to create the first Admin, so a production system cannot be used until that is added.

```powershell
npm run build
node dist/migrate.js
npm start
```

Start the worker as a second process with `node dist/worker.js`.

Set `NODE_ENV=production` so that error responses leave out internal details. If the API runs behind a reverse proxy such as IIS, set `TRUST_PROXY_HOPS=1`.
