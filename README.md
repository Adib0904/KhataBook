# Credit Ledger — Customer Credit & Repayments (Khatabook-style)

A mobile-first web app for a business owner to track goods given to customers on
credit and record repayments over time (partial payments & EMIs). Admins see the
outstanding balance per order, an interactive dashboard, full CRUD for users and
customers, and can send a **free WhatsApp reminder** to any customer.

- **Backend:** Django + Django REST Framework, **PostgreSQL** via `psycopg2`
  (SQLite fallback for quick local dev). Models are 100% database-agnostic — the
  DB is chosen by environment variables only, **no code changes**. Served in
  production by **gunicorn** with **whitenoise** for static files.
- **Frontend:** React (Vite), mobile-first, installable as a PWA.
- **Auth:** DRF token auth with multiple users and roles (ADMIN / STAFF).

```
Hoistech/
├── backend/     Django project (core) + app (ledger)
└── frontend/    React + Vite app
```

---

## Data model

| Model | Fields | Notes |
|-------|--------|-------|
| **User** | username, email, password, `role` (ADMIN/STAFF), is_active | Extends Django's user. ADMIN manages users; STAFF manages customers/orders/payments. |
| **Customer** | name, phone (intl. format e.g. `919876543210`), notes, created_at | Phone is validated as 8–15 digits (WhatsApp-ready). |
| **Order** | customer (FK), description, total_amount, order_date, created_at | `amount_received`, `balance`, `status` are **computed** (never stored). |
| **Payment** | order (FK), amount, payment_date, note, created_at | EMIs / partial payments are simply multiple Payment rows. |

`balance = total_amount − SUM(payments.amount)`, `status = PAID if balance ≤ 0
else PENDING`. Computed via ORM annotations (`Sum`/`Subquery`), so there are no
N+1 queries and the ledger can never drift out of sync.

## Roles

| Capability | ADMIN | STAFF |
|---|:---:|:---:|
| Customers / Orders / Payments CRUD | ✅ | ✅ |
| Dashboard | ✅ | ✅ |
| Send WhatsApp reminders | ✅ | ✅ |
| User management (`/api/users/…`) | ✅ | ❌ (403) |

The Users page is hidden from STAFF in the UI **and** enforced on the backend.

## API endpoints (all under `/api/`, all authenticated except login)

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login/` | `{username, password}` → `{token, user}` |
| POST | `/auth/logout/` | Invalidate the token |
| GET | `/auth/me/` | Current user |
| — | `/users/` (+ `/{id}/`, `/{id}/activate/`, `/{id}/deactivate/`) | User CRUD (**ADMIN only**) |
| — | `/customers/` (+ `/{id}/`) | Customer CRUD; `?search=` by name/phone. Each row carries `total_billed`, `total_paid`, `balance`. |
| — | `/orders/` (+ `/{id}/`) | Order CRUD; filters `?customer=<id>` and `?status=PENDING|PAID`. Detail includes the payments timeline. |
| — | `/payments/` (+ `/{id}/`) | Payments: list (`?order=<id>`), create, delete. |
| GET | `/dashboard/` | Totals, payments time series, top debtors, recent activity. Filters: `?customer=`, `?date_from=`, `?date_to=`, `?group=day|month`. |

---

## 1. Backend setup

### Prerequisites
- Python 3.10+
- PostgreSQL for production (SQLite works out of the box for local dev — no
  driver or server needed).

### Install & run (SQLite — zero config, fastest way to try it)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env            # with no DATABASE_URL / DB_HOST set, uses SQLite

python manage.py migrate
python manage.py seed_demo      # demo users + customers + orders + payments
python manage.py runserver 8000
```

The API is now at `http://127.0.0.1:8000/api/`.

> Demo logins after `seed_demo`: **admin / admin123** (ADMIN) and
> **staff / staff123** (STAFF).

### Create the first admin (without demo data)

```bash
python manage.py createadmin           # reads ADMIN_* from .env
# or:
python manage.py createadmin --username boss --email boss@co.com --password s3cret123
```

---

## 2. PostgreSQL setup

No ODBC driver is required. The database is resolved from env vars in this
priority order (see `core/settings.py`):

1. **`DATABASE_URL`** — a single connection string (what Render/Railway/Supabase/
   Neon give you). Parsed by `dj-database-url`.
2. **Individual vars** — `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`.
3. **SQLite** — used automatically when neither of the above is set (local dev).

### Local PostgreSQL with Docker

```bash
docker run --name khatabook-pg -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=khatabook -p 5432:5432 -d postgres:16
```

Then point Django at it via **either** style in `backend/.env`:

```ini
# Option A — single connection string
DATABASE_URL=postgres://postgres:postgres@localhost:5432/khatabook

# Option B — individual vars
DB_NAME=khatabook
DB_USER=postgres
DB_PASSWORD=postgres
DB_HOST=localhost
DB_PORT=5432
```

Connection string format: `postgres://USER:PASSWORD@HOST:PORT/DBNAME`.

Then migrate, seed and run:

```bash
python manage.py migrate
python manage.py seed_demo
python manage.py runserver 8000
```

---

## 3. Frontend setup

### Prerequisites
- Node.js 18+

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

The dev server **proxies `/api` to `http://127.0.0.1:8000`** by default (see
`vite.config.js`). If your backend runs on a different port, set it:

```bash
# Windows PowerShell
$env:VITE_API_TARGET="http://127.0.0.1:8080"; npm run dev
# macOS/Linux
VITE_API_TARGET=http://127.0.0.1:8080 npm run dev
```

Production build:

```bash
npm run build      # outputs to dist/
npm run preview     # preview the production build locally
```

For a deployed build, point the app at the backend's public URL with
`VITE_API_BASE_URL` (the `/api` path is appended automatically):

```bash
VITE_API_BASE_URL=https://your-backend.example.com npm run build
```

### Preview the UI with dummy data (no backend)

The whole frontend can run on a self-contained in-memory dataset — handy for
testing the UI, demos, or working on the frontend before the backend is up.

- Toggle it with one env var (`frontend/.env.local`):
  ```ini
  VITE_USE_MOCK=true    # dummy JSON (src/api/mockData.json), no backend calls
  VITE_USE_MOCK=false   # real Django REST API (default)
  ```
- The dummy data lives in [`frontend/src/api/mockData.json`](frontend/src/api/mockData.json)
  (raw users/customers/orders/payments — edit freely). Balances, statuses and
  all dashboard aggregates are derived at runtime by
  [`frontend/src/api/mock.js`](frontend/src/api/mock.js), using the exact same
  rules as the DRF serializers, so it behaves like the real API (create/edit/
  delete work in-session; a reload resets to the seed).
- Demo logins in mock mode: **admin / admin123** (ADMIN) and
  **staff / staff123** (STAFF).
- **Switching to your database is just `VITE_USE_MOCK=false`** (or delete the
  line) and restart `npm run dev` — no code changes.

---

## 4. WhatsApp reminders (free, no paid API)

Reminders use the free **click-to-chat** link `https://wa.me/<phone>?text=<msg>`.
Clicking a "Send WhatsApp reminder" button opens WhatsApp (the app on mobile, web
on desktop) with the message pre-filled — the admin just taps *send*.

- The message **template lives in one place**:
  [`frontend/src/utils/whatsapp.js`](frontend/src/utils/whatsapp.js). Edit the
  wording there and it changes everywhere.
- Order-level and customer-level (summary of all pending orders) reminders are
  both supported.
- **Upgrading to a paid API later:** `whatsapp.js` has a clearly-commented `TODO`
  showing where to swap `openWhatsapp()` for a WhatsApp Business Cloud API /
  Twilio backend call. The template builders are reused unchanged — only the
  delivery mechanism changes.

---

## 5. PWA (installable)

`frontend/public/manifest.webmanifest` + `public/sw.js` make the app installable
to a phone home screen. On a production build the service worker precaches the
shell (network-first for navigations so new deploys appear; the API is never
cached). "Add to Home Screen" from the browser menu installs it. Share the
deployed URL to distribute it.

---

## 6. Deployment (all free tier)

### Database
- Create a free **PostgreSQL** instance on **Render** (or Railway / Supabase /
  Neon).
- Copy its connection string (on Render: the **Internal Database URL** for
  same-platform backends, or the **External Database URL** otherwise) and use it
  as the backend's **`DATABASE_URL`** env var.

### Backend (Django)
- Deploy to **Render / Railway** as a **Web Service** from the GitHub repo.
- **Build command:**
  ```bash
  pip install -r requirements.txt && python manage.py migrate && python manage.py collectstatic --noinput
  ```
- **Start command:**
  ```bash
  gunicorn core.wsgi
  ```
- **Env vars:** `SECRET_KEY`, `DEBUG=False`, `DATABASE_URL`, `ALLOWED_HOSTS`
  (your backend domain), `CORS_ALLOWED_ORIGINS` (your frontend Vercel URL).
- Keep the database on the **same platform** as the backend so they talk over
  the internal network (faster, and no egress limits).
- After the first deploy, create the first ADMIN user with a one-off command /
  shell:
  ```bash
  python manage.py createadmin        # reads ADMIN_* env vars
  ```
- **Free-tier caveat:** the service may spin down when idle, so the first
  request after inactivity can take ~30–60s to wake.

### Frontend (React)
- Deploy to **Vercel / Netlify / Cloudflare Pages** from the GitHub repo.
- Build command `npm run build`, output dir `dist`.
- Set **`VITE_API_BASE_URL`** to the backend's public URL
  (e.g. `https://your-backend.onrender.com`).
- Add a SPA rewrite (all paths → `/index.html`) so client-side routes work.

### Glue / gotchas
- **`CORS_ALLOWED_ORIGINS` must contain the exact Vercel URL** (scheme + host, no
  trailing slash) or the browser will block every API call.
- Nothing is hardcoded — all URLs and secrets come from env vars.
- The database is hosted **centrally**, so all users share the same data.

---

## Environment variables

See [`backend/.env.example`](backend/.env.example) for the full annotated list
(`SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, all DB settings,
and the `ADMIN_*` bootstrap values).
