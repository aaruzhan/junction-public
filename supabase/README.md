# Database (Supabase)

Run the files in `migrations/` **in order** in the Supabase SQL editor (SQL Editor → New query → paste → Run).
Each file is safe to run more than once.

| File | What it does |
|---|---|
| `001_schema.sql` | Tables, row-level security, review window, rate limit, auto-hide after reports |
| `002_realtime_and_bans.sql` | Instant marks over Supabase Realtime, admin bans, review window 0 |
| `003_harden.sql` | Visitors can only delete their own marks; banned visitors can't report or edit their profile |
| `004_scale_and_privacy.sql` | Cached public snapshot, "removed since…" reads, profiles no longer linked to IDs, participant count, `delete_my_data()` |

Then: Authentication → Providers → enable **Anonymous sign-ins** (and CAPTCHA, see `SECURITY.md`).

To make yourself an admin, open the site, copy "Your anonymous ID" from About & privacy → Your data, and run:

```sql
insert into admins values ('<your-id>');
```

Settings you can change at any time live in the `app_config` table:
`delay_seconds` (review window), `auto_hide_reports`, `max_strokes_per_10min`.

## Testing the rules

`tests/rules.sql` signs in as different visitors and checks what each may do (draw, delete, report,
moderate, bans, rate limit). It runs on plain Postgres, with `tests/supabase-stub.sql` standing in for
the parts of Supabase the migrations use. CI runs it on every push; locally:

```sh
createdb junction_test
for f in tests/supabase-stub.sql migrations/*.sql tests/rules.sql; do psql -d junction_test -v ON_ERROR_STOP=1 -f "$f"; done
```
