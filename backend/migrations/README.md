# Migrations

Plain SQL files named `0001_create_users.sql`, `0002_create_issues.sql` and so on. `npm run migrate` checks that the database uses the character set `AL32UTF8`, applies the new ones in order and records them in `SCHEMA_MIGRATIONS`.

- End every statement with a semicolon at the end of a line. A semicolon at the end of a line always ends the statement, even inside a string.
- Put comments on their own lines, starting with `--`.
- No PL/SQL blocks.
- Prefer one DDL statement per file. Oracle commits each DDL statement immediately, so if a file fails halfway, the statements before the failure stay applied and have to be undone by hand before running it again.
- Never edit a file that has been applied. Add a new one.
- The SQL must run on Oracle 12c. XE 21c accepts newer syntax, so it will not catch that mistake. The tests do check that no name is longer than 30 characters.
