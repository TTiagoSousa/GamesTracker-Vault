# 06 · API — endpoints

No global prefix: routes live at the root. Base in development:
`http://localhost:3200`; in production nginx serves them at `/api/…` and strips the
prefix before forwarding.

**Authentication**: `access_token` cookie (httpOnly, `sameSite: strict`, 7 days). Every
frontend request carries `withCredentials: true` (`GET /ai/conversations/:id/stream`,
which is read as a stream with `fetch`, carries `credentials: 'include'`). The *Guard* column says what
protects each route.

**API tokens**: `JwtAuthGuard` is `AuthGuard(['jwt', 'api-token'])` — the cookie or an
`Authorization: Bearer gtv_…` header (`ApiTokenStrategy`, `passport-http-bearer`; only the
header, `?access_token=` is refused). Both put the same `JwtPayload` in `req.user`, with
`authMethod: 'session' | 'token'`, so every "JWT" route below also accepts a token, with
the owner's current role. A read-only token only passes `GET`/`HEAD`/`OPTIONS` (403
"Este token só permite leitura."); an expired one is 401 "Token expirado"; an unknown one
401 "Token inválido". `SessionOnlyGuard` (after `JwtAuthGuard`) refuses tokens — used on
`/tokens`. The user-facing reference, with examples, is [API.md](../API.md).

The mirror of these paths in the frontend is in `src/Service/endPoints.ts` — when adding
a route, add it there too.

The API's error messages are in Portuguese (see the end of this doc); they are quoted
here in English translation.

---

## Root

| Method | Route | Guard | Response |
|---|---|---|---|
| GET | `/` | — | `"GamesTracker Vault API"` — the installer uses it to wait for startup |
| GET | `/health` | — | `{ app: "gametracker-vault", ok: true, version }` — the Android app uses it to confirm that the typed address is a GamesTracker Vault (through the CT's nginx: `/api/health`); `version` is the installed tag (or the one the branch is based on), `null` without git |

## Authentication · `/auth`

| Method | Route | Guard | Body | Response |
|---|---|---|---|---|
| POST | `/auth/register` | — | `{ username, password }` | user without password; **403** if there are already users |
| POST | `/auth/login` | Local | `{ username, password }` | `{ message }` + **Set-Cookie** |
| POST | `/auth/logout` | JWT | — | `{ message }` + clears the cookie |
| GET | `/auth/me` | JWT | — | `{ id, username, role, authMethod, isAdmin }` — read from the database by `JwtStrategy`/`ApiTokenStrategy` (the JWT only gives the id) |

`register`: minimum 3 characters for the username, 8 for the password. Only works while
there are no users (`registerFirstUser`): creates the first one, who becomes `ADMIN`.
From then on it returns 403 and new accounts are created via `POST /user`. `login`,
`logout` and `register` return 200, not 201.

## Users · `/user`

| Method | Route | Guard | Body | Response |
|---|---|---|---|---|
| GET | `/user/me` | JWT | — | `{ id, username, role, createdAt, updatedAt }` |
| PATCH | `/user/me` | JWT | `{ username }` | the updated user (same shape); **409** "That name is already in use." |
| PUT | `/user/me/password` | JWT | `{ currentPassword, newPassword }` | **200** `{ message: "Password alterada" }`; **400** "The current password is wrong." |
| GET | `/user` | JWT + **ADMIN** | — | list with the same shape, by `createdAt` asc |
| POST | `/user` | JWT + **ADMIN** | `{ username, password, role? }` | created user, without password; 409 if the username exists |
| PATCH | `/user/:id` | JWT + **ADMIN** | `{ username?, password?, role? }` | the updated user; 404 if it doesn't exist; 409 duplicate name; **400** "There must be at least one administrator." when removing the role from the last ADMIN |
| DELETE | `/user/:id` | JWT + **ADMIN** | — | `{ message: "Utilizador apagado" }`; **400** "You can't delete your own account." or "There must be at least one administrator."; 404 if it doesn't exist |

`:id` is a uuid (`ParseUUIDPipe`, 400 if it isn't). Name (`PATCH`): 3–32 characters,
only letters, digits, `.`, `-` and `_`, trimmed; unique in the installation. New
passwords: 8–128 characters. In `PATCH /user/:id` every field is optional and only
changes if it comes in different; a blank password isn't sent. Deleting an account
deletes its shelf and assistant key, and that account's session stops being valid on the
next request (401).

## System · `/system` (ADMIN only)

All accept `?lang=pt-PT|en|es` where there are notes (any other value gives English).

| Method | Route | Body | Notes |
|---|---|---|---|
| GET | `/system/version?lang=` | — | `{ updatesEnabled, installed, latest, updateAvailable, newerCount, offline, update }`; `installed = { version, baseVersion, commit, date, branch }` — `version` is the tag when the installed code is a release |
| GET | `/system/releases?refresh=1&lang=` | — | `{ updatesEnabled, installed, offline, releases[] }` — from the newest backwards, each `{ version, date, title, notes: { features, fixes, improvements, other }, installed, newer }`; `refresh=1` forces `git fetch --tags` (otherwise at most every 5 min) |
| POST | `/system/update` | `{ version: "vX.Y.Z" }` | **202** `UpdateStatus`; 400 if the format is invalid, if it doesn't exist or isn't newer; 409 if one is already in progress; 503 without `SYSTEM_UPDATES_DIR` (development) |
| GET | `/system/update/status` | — | `{ state: idle·queued·running·success·failed, target, from, step, message, startedAt, finishedAt, log[] }` (last 40 lines of `update.log`) |

`step` follows the steps of `update.sh`: `fetch`, `build`, `migrate`, `publish`,
`configure`, `restart` (and `rollback` if something fails).

There are no routes to go back to a previous version: database migrations aren't undone.

## Games · `/games`

The IGDB catalogue. Guard **JWT** (any user with a session). All three routes fail with
503 until an admin configures IGDB at `/integrations/igdb`.

| Method | Route | Query | Response |
|---|---|---|---|
| GET | `/games/search` | `SearchGamesDto` (below) | `{ items: GameSummary[], total, page, pageSize }` |
| GET | `/games/filters` | — | `{ platforms, genres, themes, modes, perspectives, types }`, each `{ id, name }[]` in alphabetical order; 24 h cache in the backend |
| GET | `/games/:id` | — | `GameDetail` (below); 10 min cache in the backend. **400** if `:id` isn't an integer (`ParseIntPipe`, Nest's message in English); **404** "Game not found on IGDB." |

`GameSummary` = `{ id, name, slug, coverUrl, year, platforms: string[], genres: string[],
rating, ratingCount, type }` — `coverUrl` points to the IGDB CDN (`t_cover_big`) or is
`null`; `rating` is the rounded `total_rating` (0–100) or `null`; `year`, `slug` and
`type` can be `null`.

**`GET /games/search` parameters** (all optional):

| Parameter | Validation | Notes |
|---|---|---|
| `q` | string, ≤ 100 characters | with text, ordered by relevance and `sort` is ignored |
| `platforms`, `genres`, `themes`, `modes`, `perspectives`, `types` | comma-separated list of integers (`6,48,130`) | ids from `/games/filters`; "any of" within a list, "and" between lists |
| `yearFrom`, `yearTo` | integer 1950–2100 | inclusive range of release years |
| `minRating` | integer 0–100 | `total_rating >= N` |
| `sort` | `relevance`·`popular`·`rating`·`newest`·`oldest`·`name` | only without text; default `popular`. `popular` requires ≥ 1 rating, `rating` ≥ 25, `newest` excludes unreleased games |
| `page` | integer 1–500 | default 1 |
| `pageSize` | integer 1–50 | default 24 |

Parameters outside the DTO are discarded (`whitelist`). Errors: **400** if a parameter
doesn't validate; **503** IGDB unconfigured, Twitch unreachable or rejecting the
credentials, IGDB rate-limiting (429); **502** another IGDB error. Messages in
[05](./05-backend-modules.md#igdbclient).

**`GameDetail`** (response of `GET /games/:id`; how it's built in
[05](./05-backend-modules.md#game-record-getgamedetail)):

```ts
{
  id, name, slug, igdbUrl, type,        // slug, igdbUrl and type can be null
  coverUrl,                             // t_cover_big_2x, or null
  releaseDate,                          // "YYYY-MM-DD" or null
  year,                                 // or null
  summary, storyline,                   // or null
  platforms, genres, themes, modes, perspectives,
  developers, publishers, series, franchises,   // string[] (series = collections)
  ratings: {
    total, totalCount,                  // total_rating (0–100, rounded) or null; count 0 without data
    critics, criticsCount,              // aggregated_rating
    users, usersCount,                  // rating
  },
  timeToBeat: {                         // or null without IGDB data
    main, mainExtras, completionist,    // hours with 1 decimal place, or null
    count,                              // players in the average
  } | null,
  screenshots: string[],                // up to 12, t_screenshot_big
  videos: { youtubeId, name }[],        // up to 4
  parentGame: GameRef | null,           // the base game of a DLC/expansion
  dlcs: GameRef[],
  expansions: GameRef[],                // expansions + standalone
  otherVersions: GameRef[],             // remakes + remasters
  sameSeries: GameRef[],                // main games of the same series, by release
}
```

`GameRef` = `{ id, name, coverUrl (t_cover_big or null), year }`. `dlcs`, `expansions`
and `otherVersions` come by year and name; `sameSeries` by release date.

## Shelf · `/library`

The signed-in user's shelf. Guard **JWT**; each user only sees their own (the `userId`
comes from the cookie, never from the request). `:gameId` is the IGDB id, validated by
`ParseIntPipe` (400 if it isn't an integer).

`LibraryEntry` =

```ts
{
  gameId, status,                       // status: LibraryStatus
  hoursPlayed, rating, notes, platform, // or null
  startedAt, finishedAt,                // "YYYY-MM-DD" or null
  createdAt, updatedAt,                 // ISO
  game: { id, name, coverUrl, year, platforms },   // the minimal copy from the Game table
}
```

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/library?shelf=&status=` | — | `{ items: LibraryEntry[], counts, total }` — `items` by `updatedAt` desc; `counts` has **all seven** statuses (`{ PLAYING: n, PAUSED: n, … }`, 0 for empty ones). Optional filters (`ListLibraryQueryDto`): `shelf` = `playing`·`finished`·`planned`·`dropped` (the Home groups, `SHELVES`), `status` = comma-separated statuses; both narrow `items` only — `counts` and `total` stay the whole shelf |
| GET | `/library/stats` | — | `LibraryStats` (below). Before answering it refreshes from IGDB the genres and average times that are missing or older than 7 days; if IGDB fails it doesn't error — `factsComplete: false` |
| GET | `/library/discover` | — | `GameSummary` of a well-rated IGDB game (main, released, with a cover, rating ≥ 75 with ≥ 40 ratings) that is **not** on the shelf; **404** "There are no games to suggest."; IGDB 503/502 |
| GET | `/library/:gameId` | — | `{ entry: LibraryEntry \| null }` — `null` if the game isn't on the shelf (not a 404) |
| PUT | `/library/:gameId` | `SaveLibraryEntryDto` (below) | `{ entry: LibraryEntry }` — creates or **replaces** the entry |
| DELETE | `/library/:gameId` | — | `{ entry: null }`; **404** "This game isn't on your shelf." if it wasn't |

**`PUT` body** — replaces the whole entry: whatever isn't sent (or is sent as `null`)
ends up empty.

| Field | Validation |
|---|---|
| `status` | required: `PLAYING`·`PAUSED`·`PLAN_TO_PLAY`·`FINISHED_MAIN`·`FINISHED_EXTRAS`·`COMPLETED_100`·`DROPPED` |
| `hoursPlayed` | number ≥ 0 and ≤ 100,000, up to 2 decimal places |
| `startedAt`, `finishedAt` | `YYYY-MM-DD` ("startedAt must be YYYY-MM-DD" / "finishedAt must be YYYY-MM-DD") |
| `rating` | integer 1–10 |
| `notes` | string ≤ 2000 characters; trimmed, and empty becomes `null` |
| `platform` | string ≤ 60 characters, where the game was played (the app suggests the game's platforms); trimmed, and empty becomes `null` |

`PUT` errors: **400** if the DTO doesn't validate, or "The date you finished can't be
earlier than the date you started."; **404** "Game not found on IGDB." (an id that
doesn't exist on IGDB); IGDB **503**/**502** when the game copy has to be fetched (it
doesn't exist or is older than 7 days).

**`LibraryStats`** (response of `GET /library/stats`; rules in
[05](./05-backend-modules.md#stats-getlibrarystats)):

```ts
{
  total, finished,                      // finished = FINISHED_MAIN + FINISHED_EXTRAS + COMPLETED_100
  counts,                               // the seven statuses, 0 for empty ones
  completionRate,                       // % finished / (finished + dropped), or null
  hours: {
    total, logged, estimated,           // hours, 1 decimal; estimated = IGDB averages
    loggedGames, estimatedGames, missingGames,
  },
  backlog: { games, hours, missingGames },        // PLAN_TO_PLAY, by the main story average
  rating: { average, rated, distribution },       // distribution: 10 counts (ratings 1–10)
  finishedPerYear: { year, count }[],             // by ascending year
  timeline: { month, finished, started, added }[],  // "2026-11"; only months with data, ascending
  genres: { name, count }[],                      // the 8 most frequent
  topRated:   (StatsGame & { rating })[],         // up to 5
  mostPlayed: (StatsGame & { hours, estimated })[],   // up to 5
  factsComplete,                        // false if IGDB failed during the refresh
}
```

`StatsGame` = `{ gameId, name, coverUrl, status }`.

## Assistant · `/ai`

Each user's assistant (Claude). Guard **JWT**; each one has their own key and model.
The key is never returned — only `keyHint`, the last 4 characters.

`AiSettings` = `{ provider: 'ANTHROPIC', configured, keyHint, model, updatedAt }` (with
no stored key: `configured: false`, `keyHint` and `updatedAt` `null`, `model` =
`claude-sonnet-5-5`).

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/ai/settings` | — | `AiSettings` |
| PUT | `/ai/settings` | `{ apiKey?, model }` | `AiSettings` after saving. With `apiKey`, tests it against Anthropic **before** saving (a rejected key never replaces the stored one); without it only changes the model (400 "The API key is missing." if there's no key) |
| DELETE | `/ai/settings` | — | `AiSettings` (already `configured: false`); doesn't fail if there's nothing |
| POST | `/ai/models` | `{ apiKey? }` | **200** `{ id, name, createdAt }[]` — the models the key has access to (the given one or, without it, the stored one). POST so the key doesn't end up in the URL |
| POST | `/ai/chat` | `{ conversationId?, content, language? }` | **201** `{ conversation, question, answer }` — saves the question, starts the answer on the server and returns right away (below) |
| GET | `/ai/conversations` | — | `{ id, title, updatedAt, running }[]`, by `updatedAt` desc, up to 100 |
| GET | `/ai/conversations/:id` | — | `{ id, title, updatedAt, running, messages: Message[] }`; 404 if it isn't the user's |
| GET | `/ai/conversations/:id/stream` | — | **200** streamed, `application/x-ndjson` (below); 404 if it isn't the user's |
| POST | `/ai/conversations/:id/stop` | — | **200** `{ message }` — aborts the answer being written; doesn't fail if there's none |
| DELETE | `/ai/conversations/:id` | — | `{ message }`; aborts a running answer first; 404 if it doesn't exist |
| POST | `/ai/conversations/delete` | `{ ids }` | **200** `{ deleted }` — how many of the given ids were this user's; aborts their running answers first. `ids` 1–100 uuids (400 "Choose at least one conversation." / "Invalid conversation."). POST because proxies often drop a DELETE body |

`Message` = `{ id, role: 'user' | 'assistant', content, tools: { name, query }[], error,
pending }` — `error` is the server's message or the code `stopped` / `interrupted`;
`pending` is `true` while the answer is being written (its `content` is then the text so
far). `:id` must be a uuid (400 otherwise, `ParseUUIDPipe`).

Validation: `apiKey` 20–400 characters ("The API key looks incomplete."); `model` up to
100, `/^[a-z0-9][a-z0-9.\-_@]*$/i` ("Invalid model name."); `content` up to 12,000
characters with at least one that isn't blank ("Write a question."), stored trimmed;
`conversationId` a uuid ("Invalid conversation."); `language` `pt-PT`·`en`·`es` (default
`pt-PT`) — the language of the answer.

**`POST /ai/chat`.** Without `conversationId` a new conversation is created, titled with
the question (up to 80 characters). The question and an empty `pending` answer are saved
and the answer is written on the server, in the background — it doesn't depend on any
connection staying open. The last 40 messages with text and no error go to the model as
history. Errors here are normal HTTP responses (`{ statusCode, message }`): 400 without
a key ("You haven't added your Claude key yet. Go to Settings → Assistant."), 404
unknown conversation, 409 if the conversation is already being answered.

**`GET /ai/conversations/:id/stream`.** Follows the answer; one JSON line per event, sent
as it arrives:

| Event | When |
|---|---|
| `{ "type": "snapshot", "content": "…", "tools": […], "error": … }` | always first: what is written so far or, if nothing is running, the last saved answer |
| `{ "type": "text", "text": "…" }` | a chunk of the answer (Markdown) |
| `{ "type": "tool", "name": "search_games" \| "get_game", "query": "…" }` | Claude is searching IGDB (`query` = searched text or the id) |
| `{ "type": "error", "message": "…" }` | the answer failed or was stopped (`stopped` when there was no text yet) |
| `{ "type": "ping" }` | every 20 s, so proxies keep the connection open |
| `{ "type": "done" }` | end; the server closes the response |

Closing the stream only stops following — the answer keeps going and is saved when it
ends; `POST …/stop` is what aborts it. Errors from Anthropic during the answer (rejected
key, nonexistent model or no credit; 429 rate-limiting; 503 unavailable; 502 other
error, messages in [05](./05-backend-modules.md#ai)) arrive as an `error` line with that
message and are saved on the answer. An answer cut by a server restart is saved with
`error: 'interrupted'`.

In answers, games with a known id come as Markdown links `[Name](game:<IGDB id>)`, which
the frontend turns into links to `/Vault/Game/<id>`.

## Integrations · `/integrations` (ADMIN only)

The installation's IGDB credentials. Guard **JWT + ADMIN** on the class. The Client
Secret is never returned — only `secretHint`, its last 4 characters.

`IgdbStatus` = `{ configured, clientId, secretHint, updatedAt }` (the last three `null`
when it isn't configured).

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/integrations/igdb` | — | `IgdbStatus` |
| PUT | `/integrations/igdb` | `{ clientId, clientSecret? }` | `IgdbStatus` after saving. Validates the credentials with Twitch **before** saving. A blank/omitted `clientSecret` keeps the stored one |
| POST | `/integrations/igdb/test` | — | **200** `{ ok: true }` or `{ ok: false, reason: 'not-configured' \| 'rejected' \| 'unreachable' }` — never an HTTP error for bad credentials |
| DELETE | `/integrations/igdb` | — | `IgdbStatus` (already `configured: false`); doesn't fail if there's nothing |

`clientId` and `clientSecret` follow `/^[a-z0-9]{20,64}$/` (messages "The Client ID
doesn't have Twitch's format" / "The Client Secret doesn't have Twitch's format"). `PUT`
errors (400): "The Client Secret is missing." (blank secret with none stored), "Couldn't
reach Twitch to validate the credentials.", "Twitch rejected the credentials — check the
Client ID and the Client Secret." Without a valid `TOKEN_ENCRYPTION_KEY`, `GET` (with
stored credentials) and `PUT` give 500.

---

## API tokens · `/tokens` (browser session only)

The signed-in user's tokens. Guard **JWT + `SessionOnlyGuard`**: with a token it is 403
"Esta operação só está disponível com sessão iniciada no browser.".

`ApiToken` = `{ id, name, prefix, readOnly, expiresAt, expired, lastUsedAt, createdAt }` —
never the hash.

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/tokens` | — | `{ tokens: ApiToken[] }`, newest first |
| POST | `/tokens` | `{ name, readOnly?, expiresInDays? }` | **201** `ApiToken & { token }` — the only time the token comes back |
| DELETE | `/tokens/:id` | — | `{ message: "Token revogado" }`; **404** "Token não encontrado." (someone else's token is a 404 too) |

`name` 1–60 characters (trimmed); `expiresInDays` integer 1–3650, absent = never. The
token is `gtv_` + 40 base64url characters (240 random bits); the table keeps its SHA-256
(`tokenHash`, unique) and the first 10 characters (`prefix`). `lastUsedAt` is written by
`ApiTokenStrategy` at most once a minute.

## Backups · `/backups` (ADMIN only)

Database dumps made by the backend (`BackupsService`): `pg_dump --clean --if-exists`
with the connection from `DATABASE_URL` in `PG*` variables, gzip, written as `.tmp` and
renamed. Guard **JWT + ADMIN** on the class.

| Method | Route | Body | Response |
|---|---|---|---|
| GET | `/backups` | — | `{ available, tool, directory, defaultDirectory, settings, nextAutomatic, running, lastRun, totalSize, backups[] }` — `backups` = `{ name, size, createdAt }[]` newest first; `lastRun` = `{ at, ok, error, file }` or `null` |
| POST | `/backups` | — | **201** `{ backup, removed[] }` after the file is written and old ones pruned; **409** "Já há um backup em curso."; **503** "Os backups precisam do pg_dump (PostgreSQL) no servidor." |
| GET | `/backups/settings` | — | `{ automatic, time, keepDays, directory }` |
| PUT | `/backups/settings` | `UpdateBackupSettingsDto` (all optional) | the saved settings |
| GET | `/backups/:name/download` | — | `StreamableFile`, `application/gzip`, `Content-Disposition: attachment`; `:name` = file name or `latest` |
| DELETE | `/backups/:name` | — | `{ message: "Backup apagado", name }` |

Only names matching `BACKUP_FILE` (`gametracker-YYYYMMDD-HHMM[SS].sql.gz`) are listed,
served or deleted — anything else (including `../`) is 404 "Backup não encontrado.".
`time` `/^([01]d|2[0-3]):[0-5]d$/`; `keepDays` 0–3650 (0 = keep all); `directory` absolute
(400 otherwise), created and tested with a write before saving (400 "Não é possível
escrever em …"), `null`/`""` = `BACKUP_DIR`. Changing `time` clears `lastAutoDate`, so
today's backup can still run at the new time.

The schedule: a 60 s `setInterval` (only when `pg_dump --version` answered at startup)
runs `isBackupDue` — on, time of day reached, `lastAutoDate` ≠ today. `lastAutoDate` is
written **before** the backup, so a failing one is tried once a day, not every minute.
Without `pg_dump` (development on Windows) `available` is `false` and nothing is
scheduled.

## Error codes

| Code | When |
|---|---|
| 400 | Invalid DTO; non-integer id in `/games/:id` or `/library/:gameId`, or non-uuid in `/user/:id`; finish date earlier than start date on the shelf; requested version nonexistent or not newer; IGDB credentials rejected by Twitch or Twitch unreachable when saving; wrong current password; deleting your own account or leaving no administrator; assistant without a key, key or model rejected by Anthropic, account without credit |
| 401 | no cookie, expired cookie, invalid credentials; "Invalid session" if the token's account no longer exists |
| 403 | `RolesGuard` — authenticated but without the required role; `POST /auth/register` after the first user; a read-only token on a non-`GET` request; a token on `/tokens` |
| 404 | `PATCH`/`DELETE /user/:id` of an account that doesn't exist; `GET /games/:id` or `PUT /library/:gameId` with an id IGDB doesn't have; `DELETE /library/:gameId` of a game that isn't on the shelf; `GET /library/discover` with no games to suggest |
| 409 | duplicate username (create, change your own name, edit by the admin); update or backup already in progress |
| 429 | `/ai/*` — Anthropic is rate-limiting the key's requests |
| 502 | `/games/*`, `GET /library/discover` and `PUT /library/:gameId` (when it fetches the game copy) — IGDB responded with an error; `/ai/*` — Anthropic responded with another error |
| 503 | `POST /backups` without `pg_dump`; `POST /system/update` without `SYSTEM_UPDATES_DIR`; `/games/*`, `GET /library/discover` and `PUT /library/:gameId` (same) with IGDB unconfigured, Twitch unreachable or rejecting the credentials, or IGDB rate-limiting; `/ai/*` with Anthropic unreachable, overloaded or down |

The API's error messages are in Portuguese (Nest's `{ statusCode, message }`); the
frontend shows the `message`
as it comes.
