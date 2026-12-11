# Replayd

**Rate, review and share the music you love.** Replayd is like Letterboxd for albums and songs: find any
album or song, play 30-second previews, rate and review it, pick your Top 4, follow people, add friends,
and see what your friends are rating and listening to.

It has a website (React), an iPhone and Android app (React Native with Expo), and a FastAPI server that
both talk to.

> **Project status:** this is a finished personal project and is no longer being developed. It isn't
> hosted anywhere, but everything runs locally with a few commands (below), and the repo includes what's
> needed to deploy it or build the mobile app yourself.

## Features

**Music**
- Search any album or song (iTunes Search API), with genre pages and Home shelves built from Apple Music's
  top charts, trending and top-rated lists. A bundled catalog means it works offline too.
- Album pages with the full tracklist and 30-second previews. The player keeps going while you browse, and
  in the app it keeps playing with the screen off.
- Links out to Spotify and Apple Music for the full songs.

**Reviews and profiles**
- Rate (1–5 stars) and review albums and songs; edit or delete your reviews; like other people's reviews
  and sort an album's reviews by most liked.
- Profiles with a picture, bio, your Top 4 and your reviews. Follow people.
- A private **Listen Later** list.

**Friends**
- Mutual friends (separate from follows) with requests.
- A friends activity feed: their reviews, Top 4 picks, previews they play in Replayd, and what they play
  in other apps through an optional **Last.fm** connection (including Spotify plays).
- Notifications for follows, friend requests and likes, in the app and as phone push notifications.

**Accounts, privacy and safety**
- Private profiles, a switch to stop sharing what you play, and hiding from people search.
- Block and report people and reviews; an admin moderation page to hide reviews, suspend accounts and
  review a moderation log; an admin Server Monitor with request timings.
- Two-factor login with an authenticator app, optional email for password resets, a list of where you're
  logged in, download your data, and delete your account.

## Tech stack

| Part        | Built with                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------- |
| Server      | Python 3.15, FastAPI, Uvicorn, httpx; SQLite locally, PostgreSQL (psycopg) when deployed      |
| Website     | React 19, React Router, Vite, Tailwind CSS 4, shadcn/ui (Radix), lucide-react icons            |
| Mobile app  | Expo SDK 58, React Native, expo-router, TypeScript; expo-audio, expo-notifications, SecureStore |
| Ops         | Docker, GitHub Actions CI (tests on SQLite and Postgres), Dependabot, optional Sentry          |

## Running it locally

You need **Python 3.15** and **Node.js 22** (20+ ok).

**Website and server:**

```bash
cd frontend
npm install
npm run build

cd ../backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt   # macOS/Linux: .venv/bin/python
.venv/Scripts/python run.py
```

Open http://127.0.0.1:8000 and create an account. The server serves the built website and the API
(interactive API docs at http://127.0.0.1:8000/docs). Data goes in a SQLite file, `backend/replayd_cs.db`;
delete it to start over. For frontend work with hot reload, keep the server running and use `npm run dev`
in `frontend/` (http://localhost:5173).

**Mobile app** (`mobile/`), on your own phone with **Expo Go**:

1. Start the server so the phone can reach it: from `backend/`, `HOST=0.0.0.0 python run.py`
   (PowerShell: `$env:HOST="0.0.0.0"; python run.py`).
2. In `mobile/`, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to your computer's address on
   the Wi-Fi network, e.g. `http://192.168.1.20:8000`.
3. `npm install`, then `npx expo start`, and scan the QR code with the phone (same Wi-Fi network).

`npm run web` in `mobile/` runs the app in a browser instead (set
`REPLAYD_CORS_ORIGINS=http://localhost:8081` on the server). Building real installable apps, TestFlight and
store releases with EAS, plus store listing text, is written up in [`mobile/STORE.md`](mobile/STORE.md).

**Tests:**

```bash
cd backend
.venv/Scripts/python -m pytest
```

The suite covers the full request flows end to end. Outside services (iTunes, Last.fm, Expo push, Have I
Been Pwned) are faked or switched off, so it needs no network. To run it on PostgreSQL, set
`REPLAYD_TEST_DATABASE_URL` to a database the tests may write to; each test gets its own schema.

## Optional features and configuration

Everything works with no configuration. These settings, from the environment or a git-ignored
`backend/.env` (see `backend/.env.example`), turn on the rest:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string; when set it's used instead of SQLite |
| `REPLAYD_DB` | SQLite file location (default `backend/replayd_cs.db`) |
| `REPLAYD_SECRET` | Key for signing sessions and encrypting two-factor secrets (generated locally; must be set and kept stable when deployed) |
| `REPLAYD_ENV` | `production` enables the deployment safety checks below |
| `REPLAYD_PUBLIC_URL` | The site's `https://` address, used in email links and the Last.fm callback |
| `REPLAYD_ADMIN_USERNAME`, `REPLAYD_ADMIN_PASSWORD` | Create (or promote) an admin account on startup. There is no default admin. |
| `LASTFM_API_KEY`, `LASTFM_SHARED_SECRET` | Last.fm listening activity ([API account](https://www.last.fm/api/account/create), callback `/api/lastfm/callback`) |
| `RESEND_API_KEY`, `REPLAYD_EMAIL_FROM` | Send verification and password-reset emails through Resend (otherwise they're written to the server log) |
| `SENTRY_DSN` | Send server and website errors to Sentry, without personal data |
| `REPLAYD_PUSH_NOTIFICATIONS` | `0` turns off phone push notifications |
| `REPLAYD_PRELOAD_CHARTS` | `0` skips fetching Apple Music charts on startup |
| `REPLAYD_CHECK_LEAKED_PASSWORDS` | `0` skips the breached-password check |
| `REPLAYD_CORS_ORIGINS` | Extra allowed browser origins (only needed for the app's web build) |
| `REPLAYD_API_DOCS` | `1` keeps `/docs` on in production |
| `HOST`, `PORT`, `FORWARDED_ALLOW_IPS` | Where the server listens, and which proxy to trust for client addresses |

Admins can also be managed from `backend/` with `python -m app.manage make-admin <username>`
(also `remove-admin`, `list-admins`, and `migrations` to see the database's schema history).

## Architecture

Replayd began as a CS 5319 (Software Architecture) project comparing a **Client-Server** and an
**Event-Driven** design of the same app; the class version with both builds is in
[Replayd-CS5319](https://github.com/Antonio1115/Replayd-CS5319). This repo continued the Client-Server
design.

The server is one process made of services, each owning its own tables. A request is handled completely
before the server responds: when it needs several services, the one handling it calls the others directly
and all the work commits in **one database transaction**. So every effect of a request is visible as soon
as it returns, and a failure partway rolls everything back.

| Service | Owns | Calls directly |
| --- | --- | --- |
| Authentication | `users`, `sessions`, `recovery_codes` | Profile (create a profile on sign-up) |
| Profile | `profiles`, `follows`, `profile_avatars` | Activity (new Top 4 albums), Notification |
| Rating & Review | `reviews`, `review_likes` | Catalog (item exists, update its rating), Library, Notification |
| Music Catalog | `catalog_items`, `catalog_tracks`, `catalog_featured`, `search_cache` | iTunes Search API, Apple Music charts |
| Feed | reads `follows` and `reviews` | Profile (pictures) |
| Friends | `friendships` | Last.fm (friends' listening), Notification |
| Activity | `activity` (Top 4 additions, played previews) | Catalog |
| Last.fm | `lastfm_links` | Last.fm API |
| Notification | `notifications`, `push_devices` | Expo push service |
| Library | `listen_later` | |
| Email | `user_emails`, `email_tokens` | Resend |
| Blocks, Moderation, Account | `blocks`; `reports`, `moderation_actions`; data export and deletion | Review, Auth, Profile, Catalog |

**Example: posting a review.** `POST /api/reviews` opens a transaction in which the Review service makes
sure the album exists in the catalog, saves the review, has the catalog update the album's average and
count, and takes the album off the author's Listen Later list. Then it commits and responds. Counts,
feeds and review cards are read with queries and joins rather than copied, so there's nothing else to keep
in sync: a new review, name or picture shows up everywhere on the next request.

A few other design points:

- **Privacy and blocking rules live in one place** (`app/services/privacy.py`) as SQL fragments that every
  list of reviews or activity applies, so a private profile or a block can't leak through one forgotten
  query.
- **Push notifications** are queued and sent about two seconds after the action, and only if the
  notification still exists, so a quick unfollow or unlike sends nothing.
- **Versioned migrations** (`app/migrations.py`) run on startup, each once and in its own transaction,
  with a Postgres advisory lock so only one server instance migrates. The same SQL runs on SQLite and
  PostgreSQL through a small adapter in `app/db.py`.
- **Speed:** Home and the genre pages read everything in one transaction (one round trip to a remote
  database instead of 25) and are cached for a minute; responses are gzipped and built assets are
  cached by browsers for a year.

## Security

- Passwords: PBKDF2-SHA256 at 600,000 rounds, upgraded automatically on login; passwords found in data
  breaches are refused using Have I Been Pwned's k-anonymity API (only 5 characters of a hash are sent).
- Sessions are stored server-side as hashes only. The website uses an `HttpOnly`, `SameSite=Lax` cookie
  plus a CSRF header check; the app keeps a long-lived token in the phone's Keychain/Keystore. Changing
  your password logs out every other device, and any session can be ended from Settings.
- Two-factor login (TOTP) with one-time recovery codes; the secret is encrypted at rest and codes can't
  be reused.
- Rate limits on logins, sign-ups, reviews, follows, friend requests, reports and searches, and a shared
  budget for Apple's Search API.
- A strict Content Security Policy and the usual security headers; email and callback links are built from
  the configured public URL, never from the request's `Host` header.
- Secrets only come from the environment, and in production the server refuses to start without them.

## Deploying it yourself

The `Dockerfile` builds the website and packages it with the server into one image that runs as a non-root
user with a health check on `/api/health`:

```bash
docker build -t replayd .
docker run -p 8000:8000 -e DATABASE_URL=postgresql://... -e REPLAYD_SECRET=... -e REPLAYD_PUBLIC_URL=https://... replayd
```

Put it behind an HTTPS proxy (most hosts provide one), use a managed Postgres with `sslmode=require`
(such as Neon), set a long random `REPLAYD_SECRET` (`python -c "import secrets; print(secrets.token_hex(32))"`)
and keep it the same across deploys, and add the optional settings above as needed. The Terms of Service
and Privacy Policy pages (`/terms`, `/privacy`) are written for this project; have them reviewed before
running a public service.

## Project layout

```
backend/
  run.py              entry point
  app/
    main.py           wires the database and services together
    config.py         settings
    db.py             SQLite / PostgreSQL access
    migrations.py     versioned schema changes
    security.py       password hashing, sessions, rate limiting
    totp.py, push.py  two-factor codes, Expo push sending
    services/         one module per service (auth, profile, review, catalog, friends, …)
    data/             bundled catalog loaded on startup
  tests/
frontend/src/
  pages/              Home, Search, Item (album/song), Profile, Edit Profile (settings), Friends, Moderation, …
  components/         review cards, player, settings cards, shadcn/ui components
mobile/
  app/                screens (expo-router): tabs, album, profile, notifications, settings
  components/, lib/   shared UI, API client, auth, player, push
  STORE.md            building with EAS and publishing to the stores
```

## Credits

Music data, artwork and previews come from Apple's iTunes Search API and Apple Music charts; listening
history from Last.fm. Replayd isn't affiliated with Apple, Spotify or Last.fm.

## License

[MIT](LICENSE). That covers the code; music data, artwork and previews belong to their owners and are
subject to Apple's and Last.fm's terms.
