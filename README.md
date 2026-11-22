# Replayd

Replayd is a place to rate, review and share music, like Letterboxd for albums and songs. Find any album
or song (powered by the iTunes Search API), play 30-second previews, rate and review it, pick your Top 4,
follow people and add friends, and see what your friends are rating and listening to (in Replayd, or from
Last.fm).

It's a React client and a FastAPI server. The server handles each request completely before it
responds: when a request needs work from several services, the service handling it calls the others
directly, and all of the work commits in one database transaction (PostgreSQL in production, SQLite
locally).

Replayd started as a CS 5319 (Software Architecture) project that compared a Client-Server and an
Event-Driven design. This repo continues the Client-Server version; the class project, with both
builds, is in [Replayd-CS5319](https://github.com/Antonio1115/Replayd-CS5319).

## Platform

| Tool    | Version used | Download                              |
| ------- | ------------ | ------------------------------------- |
| Python  | 3.15         | https://www.python.org/downloads/     |
| Node.js | 22 (20+ ok)  | https://nodejs.org/en/download        |

Backend: FastAPI, Uvicorn, httpx, PostgreSQL (psycopg) in deployment or SQLite (bundled with Python) locally. Frontend: React 18, React Router, Vite, Tailwind CSS 4, shadcn/ui (Radix), lucide-react icons.

## Build and run

From the repo root:

```bash
cd frontend
npm install
npm run build
```

```bash
cd ../backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python run.py
```

On macOS/Linux use `.venv/bin/python` instead of `.venv/Scripts/python`.

Open http://127.0.0.1:8000. The backend serves both the built frontend and the API. Interactive API docs
are at http://127.0.0.1:8000/docs.

For frontend development with hot reload, keep the backend running and run `npm run dev` in `frontend/`,
then open http://localhost:5173 (API calls are proxied to port 8000).

### Mobile app (`mobile/`)

The iPhone and Android app is built with React Native and Expo, against the same API as the website.

1. Install **Expo Go** on your phone (App Store / Google Play).
2. Start the server so your phone can reach it, from `backend/`: `HOST=0.0.0.0 python run.py`
   (PowerShell: `$env:HOST="0.0.0.0"; python run.py`). Windows may ask to allow Python on private networks.
3. In `mobile/`, copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to your computer's address on the
   Wi-Fi network (e.g. `http://192.168.1.20:8000`; find it with `ipconfig`).
4. `npm install`, then `npx expo start`, and scan the QR code with your phone's camera (iPhone) or Expo Go
   (Android). Phone and computer need to be on the same Wi-Fi.

`npm run web` runs the same app in a browser (then also set `REPLAYD_CORS_ORIGINS=http://localhost:8081` for
the server). The app sends `X-Replayd-Client: app` when it logs in: those logins last while the app is used
at least every 60 days, keep their token in the phone's secure storage instead of a cookie, and show the
phone's name under Settings → Where you're logged in.

The app's Settings (gear on the Profile tab) has the same account controls as the website: edit name and
bio, privacy switches, blocked accounts, change password, two-factor, email, where you're logged in,
download your data, and **delete account**, which the App Store requires apps with sign-up to offer.
Profile pictures, Top 4 editing and Last.fm are still website-only for now.

Building the app for real phones, TestFlight and the stores (EAS), the store listing text and the privacy
answers are in [`mobile/STORE.md`](mobile/STORE.md).

#### Push notifications

New follows, friend requests, accepted requests and likes are also sent as push notifications to the
recipient's phones. The server queues each notification and sends it about 2 seconds later through
Expo's push service (`app/push.py`), and only if it still exists then, so an undo sends nothing. Tokens
Expo reports as dead are forgotten, and logging out of the app unregisters the phone.
`REPLAYD_PUSH_NOTIFICATIONS=0` turns sending off.

The app registers for pushes after login once it belongs to an Expo project: run `npx eas init` in
`mobile/` (free Expo account), which adds the project ID to `app.json`. Real pushes then work in builds
made with EAS (iOS also needs the Apple Developer account for push credentials). Expo Go on Android
doesn't support pushes, so until then the app simply skips registering.

### Tests

```bash
cd backend
.venv/Scripts/python -m pytest
```

To run the same suite against PostgreSQL, point `REPLAYD_TEST_DATABASE_URL` at a database the tests may
write to (each test gets its own schema, dropped afterwards):

```powershell
$env:REPLAYD_TEST_DATABASE_URL = "postgresql://user:password@localhost:5432/replayd_test"
python -m pytest
```

The tests cover the full request flows (sign-up, reviews, follows, the home feed, profiles and the Top 4),
the fact that every effect of a request is visible as soon as it returns, the rollback when one step of a
review fails, profile pictures, album tracklists with previews, friends and the friend activity feed, Last.fm sign-in and listening (with a fake Last.fm), admin accounts and the Server Monitor,
login security (cookie sessions, logout, rate limits, password rules and hash upgrades, security headers),
privacy settings, data export and account deletion, and the catalog preload and Home shelves (works offline, trending and genre charts, top rated). They
don't need network access.

### Configuration

| Variable                 | Default                 | Purpose                                              |
| ------------------------ | ----------------------- | ---------------------------------------------------- |
| `DATABASE_URL`           | empty                   | PostgreSQL URL; when set, used instead of SQLite     |
| `REPLAYD_DB`             | `backend/replayd_cs.db` | SQLite database file (when `DATABASE_URL` is empty)  |
| `REPLAYD_SECRET`         | generated on first run  | Key that signs login sessions (set it when deployed) |
| `REPLAYD_ADMIN_USERNAME` | empty                   | Admin account to create (or promote) on startup      |
| `REPLAYD_ADMIN_PASSWORD` | empty                   | Its password, used only when creating it             |
| `REPLAYD_PRELOAD_CHARTS` | `1`                     | Fetch Apple Music top charts on startup (`0` = off)  |
| `PORT`                   | `8000`                  | Server port                                          |
| `LASTFM_API_KEY`         | empty                   | Last.fm API key, for listening activity (optional)   |
| `LASTFM_SHARED_SECRET`   | empty                   | Last.fm shared secret (optional, keep private)       |

To reset local data, stop the server and delete `backend/replayd_cs.db`.

### Database migrations

Changes to the database's structure are numbered migrations in `backend/app/migrations.py`. On startup the
server applies the ones a database hasn't had yet, in order, each in its own transaction, and records them
in `schema_migrations`. So every database (your local file, the Neon dev branch, production) ends up the
same, and each change runs exactly once. On Postgres an advisory lock makes sure that only one server
instance migrates at a time.

Migration 0001 is the baseline: the tables each service's `init_schema()` created when migrations were
introduced. Those methods are frozen now, so to change the schema, add a migration at the end of the list
(the file explains how). See what has run with `python -m app.manage migrations`.

### Database: SQLite locally, PostgreSQL when deployed

With no `DATABASE_URL`, the server uses a SQLite file, so there's nothing to install for local work. Set
`DATABASE_URL` to a PostgreSQL connection string and the same code runs on Postgres instead. For
deployment we use a managed Postgres such as **Neon** (free tier), which encrypts the data at rest,
requires TLS for every connection (`?sslmode=require`), and keeps automatic backups.

1. Create a project at https://neon.tech and copy its connection string.
2. Put it in `backend/.env`: `DATABASE_URL=postgresql://...neon.tech/neondb?sslmode=require`
3. Start the server. Tables are created on first start.

`app/db.py` gives both databases the same small interface. Services write ordinary SQL with `?` and
`:name` placeholders and `ON CONFLICT` / `RETURNING` clauses, which both understand; the Postgres backend
converts the placeholders for psycopg and uses a connection pool. Usernames are compared with `lower()`
and kept unique with an index on `lower(username)`, which behaves the same on both databases.

Any of these settings can also go in `backend/.env` (one `NAME=value` per line, see
`backend/.env.example`). The file is git-ignored and read on startup; values set in the terminal win.

### Listening to music

Album pages list every song right under the header, each with a
30-second iTunes preview: click a row to play from that song, or press **Play Preview**. Cards and genre
song lists have play buttons too, and a player bar keeps playing while you move between pages.
**Open in Spotify** and **Apple Music** links open the full music in those apps.

The previews stream straight from Apple to the browser. The Music Catalog only stores the preview links
(`GET /api/catalog/items/<id>/tracks`, cached for a week). Fetching a tracklist saves the album and its
songs as catalog items in the same transaction, so every song can be opened and reviewed.

### Friends and activity

Friends are mutual, separate from follows. On someone's profile, **Add Friend** sends a request; they
accept or decline it on the **Friends** page (or on your profile). If two people send each other a
request, they become friends right away. Either person can unfriend at any time. Profiles show a friend
count.

The **Friends** page has three tabs:

- **Activity**: what your friends did, newest first. That includes their reviews and ratings, albums they
  added to their Top 4, and song previews they played. Only friends see this activity.
- **Friends**: everyone you're friends with.
- **Requests**: requests you've received (Accept / Decline) and sent (Cancel).

How it works in this architecture:

- The **Friend** service owns `friendships`, one row per pair of users (smaller id first, so a pair is
  stored once), either `pending` or `accepted`. Declining, cancelling and unfriending delete the row.
- The **Activity** service owns `activity`, which holds Top 4 additions and played previews. The Profile
  service calls `ActivityService.record` directly when a profile save adds a new Top 4 album, inside the
  same transaction. The player calls `POST /api/activity/listens` when a logged-in user starts a preview,
  and replays of the same song within 30 minutes are skipped.
- The activity feed (`GET /api/friends/activity`) is one query: friends' rows from `reviews` plus their
  rows from `activity`, newest first. Nothing is copied, so a new review or listen shows up on a friend's
  next request, and unfriending hides it right away.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/friends` | Your friends |
| `GET /api/friends/requests` | Requests received and sent |
| `GET /api/friends/activity` | Your friends' activity feed |
| `POST /api/friends/{username}` | Send a request (accepts theirs if they already sent one) |
| `POST /api/friends/{username}/accept` | Accept a request |
| `DELETE /api/friends/{username}` | Unfriend, cancel, or decline |
| `POST /api/activity/listens` | Record a played preview |

### Listening activity from Last.fm

Users can connect a Last.fm account in **Settings**. Last.fm records ("scrobbles") what they play in
other apps, including Spotify once they turn on Spotify scrobbling in Last.fm's settings. Replayd then
shows:

- a **Listening** card on their profile: what's playing right now and recent plays,
- a **Listening now** strip and "via Last.fm" plays in their friends' **Friends → Activity** feed.

Only the user and their friends can see it, and **Share my listening with friends** turns it off without
disconnecting. Last.fm plays link to a Replayd search for the song, so friends can open and rate it.

Why Last.fm and not Spotify directly: Spotify's API now limits development apps to 5 allowlisted users
whose owner has Premium. Last.fm's API is free, has no user cap, and receives Spotify plays through its
own partnership with Spotify.

#### Turning it on

1. Create a free API account at https://www.last.fm/api/account/create. Use
   `http://127.0.0.1:8000/api/lastfm/callback` as the callback URL.
2. Copy `backend/.env.example` to `backend/.env` and fill in the key and secret:

   ```
   LASTFM_API_KEY=your api key
   LASTFM_SHARED_SECRET=your shared secret
   ```

   The server reads `backend/.env` on startup. The file is git-ignored, so the secret never gets
   committed. (Setting the same variables in the terminal also works, and takes priority over the file.)
   Restart the server after changing it.

3. In Replayd, open **Settings → Last.fm → Connect Last.fm** and approve access on Last.fm.

Without the keys, everything else works and the Settings card says Last.fm isn't set up.

#### How it works

- **Sign-in** uses Last.fm's web authentication. Replayd sends the user to `last.fm/api/auth` with a
  signed `state` that identifies them. Last.fm sends them back to `/api/lastfm/callback` with a one-time
  token, and the server exchanges it for a session with `auth.getSession`, signed with the shared secret
  (which never leaves the server). Connecting this way proves the Last.fm account belongs to the user.
- The **Last.fm service** owns `lastfm_links` (user, Last.fm username, sharing switch). Listening isn't
  stored. It's fetched from Last.fm's `user.getRecentTracks` when a request needs it and cached in memory
  for a minute per account, which keeps Replayd well within Last.fm's rate guidance.
- The **Friend service** calls `LastfmService.listening_for` directly while it builds the activity feed,
  and merges friends' plays (up to 10 each, plus anything playing now) with reviews, Top 4 additions and
  previews by time.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/lastfm/status` | Whether Last.fm is set up and connected |
| `POST /api/lastfm/connect` | Start sign-in (returns the Last.fm URL) |
| `GET /api/lastfm/callback` | Where Last.fm sends the user back |
| `PUT /api/lastfm/me` | Turn sharing on or off |
| `DELETE /api/lastfm` | Disconnect |
| `GET /api/lastfm/listening/{username}` | Now playing and recent plays (the user and friends only) |

### Admin accounts and the Server Monitor

The **Monitor** page (`/monitor`) is for admins. A small middleware times every `/api` request and keeps
the most recent 500 in memory: the route, which service handled it, the status, the user, and the time
taken. The page shows per-endpoint counts, average, 95th-percentile and maximum times, and the latest
requests (`GET /api/monitor/stats`, `GET /api/monitor/requests`). Everyone else gets `403 Forbidden`.
Because each request does all of its work before responding, these timings show the full cost of an
action. For example, `POST /api/reviews` includes saving the review and updating the album's stats.

There is **no built-in admin account and no default password**. To create one, set
`REPLAYD_ADMIN_USERNAME` and `REPLAYD_ADMIN_PASSWORD` (in `backend/.env` locally, or in the host's
settings when deployed). On startup the server creates that account with a profile, or makes an existing
account with that name an admin without touching its password. You can also manage admins from `backend/`
with the venv active:

```bash
python -m app.manage make-admin <username>
python -m app.manage remove-admin <username>
python -m app.manage list-admins
python -m app.manage migrations
```

Admin access is stored on each account (the `is_admin` column in `users`) and checked on every request,
so a change takes effect immediately.

### Security

- **Passwords** are hashed with PBKDF2-SHA256 at 600,000 rounds (OWASP's current recommendation), with a
  random salt. The round count is stored with each hash, so older, weaker hashes are re-hashed the next
  time that user logs in. New passwords need at least 8 characters and can't match the username.
- **Breached passwords are refused** at sign-up and when changing a password, using Have I Been Pwned's
  Pwned Passwords range API (`app/passwords.py`). Only the first 5 characters of the password's SHA-1 are
  sent, and if the service is down the check is skipped. Turn it off with
  `REPLAYD_CHECK_LEAKED_PASSWORDS=0` (the tests never call it).
- **Change password** (Settings → Password, `PUT /api/auth/password`) needs the current password and
  logs out every other device.
- **Email and password reset** (Settings → Email, and "Forgot password?" on the login page). An email is
  optional and only used for this. Adding one sends a confirmation link (24 h); only a confirmed address can
  get a reset link (1 h). Links are single-use random tokens stored as hashes. "Forgot password" answers the
  same whether or not the address exists, and a reset ends every session. Mail is sent through Resend when
  `RESEND_API_KEY` is set (`REPLAYD_EMAIL_FROM` for the sender, `REPLAYD_PUBLIC_URL` for links); without
  it, emails are written to the server log, which is fine for local work.
- **Two-factor login** (Settings → Two-factor login): codes from an authenticator app (TOTP, RFC 6238,
  in `app/totp.py`), confirmed with a code before it's switched on, plus 10 one-time recovery codes (stored
  as hashes). With it on, `POST /api/auth/login` returns a 5-minute challenge instead of a session, and
  `POST /api/auth/login/2fa` finishes with a code. Codes can't be reused, and 5 wrong codes per 15 minutes
  lock the second step. The authenticator secret is encrypted at rest with a key derived from
  `REPLAYD_SECRET`, so **changing `REPLAYD_SECRET` turns two-factor off in practice** (users would need
  recovery codes); keep it stable.
- **Where you're logged in** (Settings, `GET /api/auth/sessions`) lists each session with a device label
  ("Chrome on Windows", made from the user agent; the user agent itself isn't stored), when it logged in and
  when it was last active (refreshed at most every 10 minutes). Any other session can be logged out on its own.
- **Sessions are stored on the server.** Logging in creates a row in `sessions` that holds only a SHA-256
  hash of a random session id, so a leaked database can't be used to log in. The browser gets an
  `HttpOnly`, `SameSite=Lax` cookie (and `Secure` over HTTPS) holding a signed token that names the
  session, so page scripts can never read it. **Log out** deletes the session, and **Log out on all
  devices** deletes all of them; the token stops working at once. Sessions last 7 days.
- **Forged requests** (CSRF): requests that change data and authenticate with the cookie must also send
  `X-Requested-With: replayd`, which other websites can't add to a request. API clients may send
  `Authorization: Bearer <token>` instead.
- **Rate limits**: 5 failed logins per username and computer, and 20 per computer, every 15 minutes; 10 new
  accounts per computer per hour. Each account may post 20 reviews per 10 minutes and, per hour, send 30
  friend requests, follow 60 people, send 20 reports, change their profile or privacy 30 times, change
  their picture 10 times and record 120 plays. Each visitor may search 30 times a minute. Limited
  requests get `429` with `Retry-After`. The counters are kept in memory, so run one server process, or
  move them to a shared store such as Redis when scaling out.
- **iTunes budget**: Apple allows about 20 Search API calls a minute per server, so all visitors share a
  budget of 18. Searches are cached in the database for a day (`search_cache`), so repeat searches
  don't use it. If the budget is spent, or Apple answers 403/429 (then Replayd stops asking for a
  minute), a search gets an older cached result if there is one, otherwise `503` with `Retry-After`.
  The home page charts use a different Apple feed and don't count.
- **Security headers** on every response: a Content Security Policy that only runs Replayd's own scripts
  (images and audio may come from Apple and Last.fm over HTTPS), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff`, a strict referrer policy, and `Strict-Transport-Security` over HTTPS.
- **Secrets** (`REPLAYD_SECRET`, `DATABASE_URL`, Last.fm keys, the admin password) come from the
  environment or the git-ignored `backend/.env`, never from the code.

### Privacy

- **Privacy settings** (Settings → Privacy): a **private profile** shows reviews, Top 4, bio and follower
  lists only to friends (everyone else sees the name, picture and friend count); **Share what I play**
  controls whether in-app previews are recorded and shown to friends; **Show me in people search** hides
  the account from search. The rules live in one place, `app/services/privacy.py`, and are applied in the
  SQL of every list that shows reviews or activity. Ratings from private profiles still count anonymously
  toward album averages.
- **Download my data** (`GET /api/account/export`) returns a JSON file with the account, profile, picture,
  privacy settings, reviews, follows, friends, activity and Last.fm connection. Password and session
  hashes are never included.
- **Delete account** (`DELETE /api/account`, asks for the password again) takes the user's ratings out of
  album averages, then deletes the user row in the same transaction. Every table that references a user
  uses `ON DELETE CASCADE`, so the profile, picture, reviews, follows, friendships, activity, Last.fm link
  and sessions go with it.
- The **Terms of Service** page (`/terms`) covers the 13+ age requirement, content ownership, the
  community rules, moderation, and where the music data comes from. Signing up needs the "I'm 13 or older
  and agree to the Terms and Privacy Policy" box (`accept_terms`, recorded as `users.terms_accepted_at`).
  A footer on every page links both, and credits Apple Music and Last.fm; the player labels previews as
  coming from Apple Music. Have both pages reviewed before a public launch.
- The **Privacy Policy** page (`/privacy`) explains all of this in plain language and is linked from
  sign-up and Settings. Have it reviewed before a public launch.

### Listen later

"Listen later" on any album or song page saves it to your list (`/listen-later`, also linked from your
profile). The list is private, and reviewing something takes it off. The Library service owns
`listen_later`; the Review service calls it directly when you post a review. It's part of the data export.

### Likes

The heart under a review likes it (not your own, and only reviews you can see). Review responses include
`like_count` and `liked_by_me`. Album pages can sort their reviews by **Popular** (most liked first) as
well as Recent (`GET /api/reviews/item/{id}?sort=popular`). Likes live in `review_likes`, owned by the
Review service; deleting a review or an account removes its likes.

### Notifications

The bell in the top bar shows unread notifications (checked every minute and when you come back to the
tab); `/notifications` lists them and marks them read. You're notified when someone follows you, sends or
accepts a friend request, or likes your review. The Notification service owns `notifications`; the
Profile, Friend and Review services call `notify` / `unnotify` directly inside the same transaction as the
follow, request or like, so undoing one (unfollow, unlike, cancelled request) removes its notification.
Nothing is shown between people who have blocked each other. Read notifications older than 90 days are
cleaned up.

### Blocking

From the "…" menu on a profile, **Block** hides two people from each other completely: neither sees the
other's profile, reviews (on album pages, Recent, the feed) or activity, they don't find each other in
search, and neither can follow or friend the other. Blocking also ends any follows and friendship between
them, in the same transaction. The blocked person isn't told: the blocker's profile just looks like it
doesn't exist. Unblock from the profile or from Settings → Blocked accounts. Admins can still see blocked
accounts for moderation. The rule lives in `privacy.py` (`not_blocked_sql`), next to the privacy rules.

### Moderation

- **Reporting**: the "…" menu on any review or profile has **Report**, with a reason (spam, harassment,
  hate, sexual content, violence, impersonation, other) and an optional note. Reporting the same thing
  twice keeps one open report; you can't report yourself.
- **Moderation page** (`/moderation`, admins only) shows open reports grouped by what they're about,
  most-reported first, with a preview and reporters' notes. From there, or from the "…" menu, an admin can:
  - **Hide a review**: it disappears for everyone except its author (who sees it marked as hidden) and
    stops counting toward the album's rating. Can be undone.
  - **Suspend an account**: logs them out everywhere and blocks login; their profile, reviews and
    activity disappear and their ratings stop counting. Can be undone. Admins can't be suspended.
  - **Reset a profile**: clears the display name, bio and picture.
  - **Dismiss** the reports if nothing's wrong.
- Every action is recorded in the **moderation log** (who, what, when, why), and the **Hidden &
  suspended** tab lists everything that can be undone.
- Hiding and suspending go through `catalog.recompute_rating`, which rebuilds an album's average from the
  reviews that still count, in the same transaction as the action. Account deletion uses it too.

### Docker

The `Dockerfile` builds the frontend, then packages it with the server into one image (Python 3.15 slim,
running as a non-root user, with a health check on `/api/health`). The image sets `REPLAYD_ENV=production`,
`HOST=0.0.0.0` and `FORWARDED_ALLOW_IPS=*`, so it must be reached only through the host's HTTPS proxy, and
it needs `DATABASE_URL` and `REPLAYD_SECRET` to start.

```bash
docker build -t replayd .
docker run -p 8000:8000 -e DATABASE_URL=postgresql://... -e REPLAYD_SECRET=... replayd
```

Secrets, `.env`, local databases and `node_modules` are kept out of the image by `.dockerignore`. Install
the test tools locally with `requirements-dev.txt`; the image only installs `requirements.txt`.

### Deployment checklist

1. `REPLAYD_ENV=production`. The server then refuses to start without the next three settings, always marks
   the login cookie HTTPS-only, and turns off the interactive API docs (`REPLAYD_API_DOCS=1` brings them back).
2. A managed Postgres (`DATABASE_URL` with `sslmode=require`).
3. `REPLAYD_PUBLIC_URL`, the site's `https://` address. Links in emails and the Last.fm callback are built
   from it, never from the request's `Host` header (which a visitor could fake to send password-reset links
   to their own site).
4. A long random `REPLAYD_SECRET`, at least 32 characters (for example
   `python -c "import secrets; print(secrets.token_hex(32))"`). It must stay the same across deploys, or
   everyone gets logged out.
5. `REPLAYD_ADMIN_USERNAME` / `REPLAYD_ADMIN_PASSWORD` for the first admin (a strong password).
6. `HOST=0.0.0.0` so the host's proxy can reach the server, HTTPS in front of it (most hosts provide it),
   and `FORWARDED_ALLOW_IPS` set to the proxy's address (or `*` when the app can only be reached through
   the proxy). `run.py` trusts `X-Forwarded-For` / `X-Forwarded-Proto` from those addresses, so rate limits
   see visitors' real addresses and HTTPS requests are recognized.
7. Optional: Last.fm keys, and the Last.fm callback URL updated to the deployed address.
8. Run the test suite against a Postgres test database before each release.

`GET /api/health` answers `{"status": "ok"}` for the host's health checks and reveals nothing else.

### Errors and dependencies

- **Error tracking:** set `SENTRY_DSN` (a free Sentry project) and server errors are sent there, with no
  personal data (no cookies, request bodies, IPs or usernames). Crashes in the web app are posted to
  `POST /api/client-errors`, logged, and forwarded to Sentry too (a few per visitor per hour). A crashed page
  shows "Something went wrong" with Try again / Go home instead of a blank screen, and unknown links get a
  404 page.
- **Dependabot** (`.github/dependabot.yml`) opens weekly grouped pull requests for Python and npm updates,
  monthly ones for GitHub Actions and the Docker base images, and security fixes as soon as they're published.
  CI tests each one.

### Speed

- Home, Browse, the genre pages and `/featured` each read everything they need in **one transaction**
  (one query for all the featured lists), instead of one per shelf. On a remote database like Neon each
  transaction is a network round trip, so Home went from 25 round trips to 1.
- Those pages are also kept in memory for a minute. New charts and any rating change clear them, so a new
  rating shows up on the next load.
- Responses over 1 KB are gzipped. Built files under `/assets/` have a content hash in their name and are
  cached by browsers for a year; the page itself (`index.html`) is checked on every visit.
- The frontend loads Home with the app and every other page on first use (`React.lazy`), and the QR-code
  library only when someone sets up two-factor login.

### Preloaded music and the Home page

The Music Catalog loads the bundled classics from
`backend/app/data/seed_catalog.json` on startup, then fetches Apple Music's current top charts and per-genre
charts in the background, with retries. The Home page shelves come from `GET /api/catalog/home`, and
Search shows genre tiles from `GET /api/catalog/genres`.

## Architecture

### Components

All components run in one server process and share one database (PostgreSQL when deployed, SQLite
locally), with foreign keys between tables.

| Component             | Owns tables                                       | Calls directly                                              |
| --------------------- | ------------------------------------------------- | ----------------------------------------------------------- |
| Authentication        | `users` (including `is_admin`, `suspended_at`), `sessions` | Profile (`create_profile`)                                  |
| User Profile          | `profiles`, `follows`, `profile_avatars`          | Activity (`record`, for new Top 4 albums)                   |
| Rating & Review       | `reviews`                                         | Catalog (`ensure_item`, `record_rating`), Profile (`touch_activity`, `avatar_urls`) |
| Music Catalog         | `catalog_items`, `catalog_featured`, `catalog_tracks`, `search_cache` | iTunes Search API, Apple Music charts                       |
| Social Feed           | — (reads `reviews` and `follows`)                 | Profile (`avatar_urls`)                                     |
| Friends               | `friendships`                                     | Profile (`user_id`, `avatar_urls`), Last.fm (`listening_for`); reads `reviews`, `activity` |
| Last.fm               | `lastfm_links`                                    | Last.fm API (sign-in, recent tracks); reads `friendships`   |
| Activity              | `activity`                                        | Catalog (`ensure_item`)                                     |
| Moderation            | `reports`, `moderation_actions`                   | Review (`get`, `set_hidden`), Auth (`set_suspended`), Profile (`reset_content`), Catalog (`recompute_rating`) |

Connectors:
- **HTTP/JSON (request/response)**: React client → each service's REST routes. The response is sent
  only after all the work for the request is done.
- **Direct method calls**: service → service, inside the same request and transaction.
- **SQL**: services → the shared database. Services may join across tables they don't own when they
  only read, for example the feed joins `follows` with `reviews`.
- **HTTP**: Music Catalog → iTunes Search API and Apple Music top-charts feed.
- **Audio streams**: the browser plays previews directly from Apple. Audio never passes through the server.

### Request flow: submitting a review

1. The frontend sends `POST /api/reviews`.
2. In one transaction, the Review Service:
   - calls **Catalog** `ensure_item` so the reviewed item exists,
   - saves the review,
   - calls **Catalog** `record_rating`, which updates the item's average rating and review count,
   - calls **Profile** `touch_activity`, which updates the author's last-active time.
3. The transaction commits and the server responds with the saved review.

Nothing else needs updating. The author's review count and follower counts are counted from `reviews`
and `follows` when a profile is read. The home feed is a query over `follows` and `reviews`. Review cards
read the author's current name and picture through joins. So every follower sees the new review on their
next request.

If any step fails, the whole transaction rolls back and the request returns an error. No review is saved
without its stats.

### Request flow: changing a profile picture

1. The frontend crops the photo to a 256×256 JPEG and sends it to `PUT /api/profiles/me/avatar`.
2. The Profile Service checks the image type and size (max 512 KB) and stores it in `profile_avatars`.
3. Review and feed responses look up each author's picture through `ProfileService.avatar_urls`, so the
   new picture shows everywhere on the next request. There are no copies to update.

### Source layout

```
backend/
  run.py                    entry point (uvicorn)
  app/
    main.py                 wires the database and services together
    config.py               settings (from the environment or backend/.env)
    db.py                   database access: SQLite locally, PostgreSQL when DATABASE_URL is set
    security.py             password hashing, sessions, request authentication, rate limiting
    monitor.py              request timing middleware and /api/monitor routes (Server Monitor)
    manage.py               admin commands (make-admin, remove-admin, list-admins)
    services/
      base.py               Service base class
      auth_service.py
      profile_service.py
      review_service.py
      catalog_service.py
      itunes_client.py      iTunes Search API and top-charts client
      genres.py             genres used for Home shelves and Browse tiles
      feed_service.py
      friend_service.py     friend requests, friendships, and the friend activity feed
      activity_service.py   Top 4 additions and played previews, shown to friends
      account_service.py    download my data, delete my account
      moderation_service.py reports, hiding reviews, suspending accounts, moderation log
      privacy.py            who can see whose reviews and activity
      lastfm_client.py      Last.fm API client (sign-in, recent tracks)
      lastfm_service.py     Last.fm connections and friends' listening
    data/
      seed_catalog.json     bundled albums and songs loaded on startup
  tests/
frontend/
  src/
    api.js, auth.jsx        API client and login state
    index.css               Tailwind entry and shadcn theme (Replayd purple palette)
    components/ui/          shadcn/ui components (generated by the shadcn CLI)
    components/             app components built on shadcn (review card, stars, nav…)
    player.jsx              preview player shared by every page
    pages/                  Login, Home, Search, Genre, Item, Profile, Edit Profile, Friends, Moderation, Monitor, Privacy
```
