# Changelog

Every version that shipped a migration, an environment change, or a change in the
HTTP or MCP surface. The format follows Keep a Changelog; the versions are the
`package.json` version, which is also what `/healthz` reports and what the image
is tagged with (D-42).

## Unreleased — tags belong to the board

No new environment variable. One schema migration
(`20261129090000_board_tags`), data-preserving.

### Changed

- **A tag is a board entity.** `tags(board_id, name, color)` holds the
  vocabulary; cards reference it through `card_tags(card_id, tag_id, position)`.
  Renaming or recolouring a tag reaches every card in the same response, and a
  card write may create a missing tag but never recolours an existing one. The
  per-card colour override and the `tag-colors` routes are gone (D-61).
- `GET/POST /api/v1/boards/:id/tags` and `PATCH/DELETE /api/v1/tags/:id` are new;
  cards serialise `tags: [{id, name, color}]`.
- The MCP surface grows to 25 tools: `list_tags`, `create_tag`, `update_tag`,
  `delete_tag`.
- The migration folds `card_tags.color` and `board_tag_colors` into `tags.color`
  (most frequent card colour, else the board default, else none) and rebuilds
  `card_tags` without losing a row.
- The board's settings menu carries a Tags panel: one row per tag, rename,
  colour, delete with the card count, and creation; the card editor picks from
  that vocabulary instead of typing a word that may already exist.
- **A board list states its facts and its favourites.** `GET /api/v1/boards` items
  carry `card_count`, `member_count` and `favorite`, starred first. `PUT
  /api/v1/boards/:id/favorite` `{favorite}` writes the star on the caller's own
  membership row (`board_members.favorite`, migration
  `20261129193000_board_member_favorite`), so one member's star never reorders
  another member's list. No MCP tool: a star is a reader's preference.
- `members` and a card's `assignee` now carry `display_name`, so a client shows
  the person's name and falls back to the handle.
- A filter reports itself as a count inside the Filter button. The removable
  chip strip that sat between the header and the columns is gone, and a filter
  is switched off in the panel that set it.

## Unreleased — app shell, board chrome and the members-write rule

No schema migration; no new environment variable. One behaviour change on the
HTTP surface, described first.

### Changed

- **A board is written by its members.** A share link is read-only and nobody
  writes without an account.
  - `POST /api/v1/boards/:id/cards` and `PATCH /api/v1/cards/:id` now answer
    `403 forbidden` for a `link` actor, whatever `link_role` says, and for an
    anonymous visitor (`klui_anon`), whatever `anon_write` says — comments
    included. Reads are unchanged: a link or public board is still readable
    without an account.
  - `PATCH /api/v1/boards/:id` refuses `anon_write: "open" | "moderated"` with
    `400 validation_failed` and the message
    `anonymous writes are no longer available`, and `link_role: "edit"` with
    `400 validation_failed` and `a share link is read-only`. `anon_write: "off"`
    and `link_role: "read" | "none"` are still accepted, and existing rows keep
    their stored value.
  - The moderation queue keeps working for rows already in it; nothing can add
    a new one.
- The share dialog offers no link role and no anonymous-write control; it states
  that a link lets anyone read the board.
- The app adopts the landing page's design language: warm graphite and warm
  paper palettes, Inter / Newsreader / JetBrains Mono self-hosted, the editorial
  type scale, 8 px surfaces, pills for controls.

### Fixed

- The header no longer shows four controls for one identity: a circular
  identicon avatar opens account settings, theme, language and sign out.
- Language switching is real: the choice persists under `klui-locale`,
  `<html lang>` follows it, the tree re-renders without a reload and dates use
  the UI language.
- The board chrome is one settings menu: copy link, share, members, activity,
  data, moderation, delete. The `owner/slug` string is gone and the board name
  renames in place.
- The board rail's horizontal scrollbar sits at the bottom of the content area
  instead of under the columns.
- Drag and drop shows a card-shaped preview, an insertion line, a highlighted
  column and a settle animation; under `prefers-reduced-motion` only the line
  appears.
- Deleting a board asks for its name to be typed, and lands on `/boards`.
- The card create modal sets tags, a deadline and an assignee.
- A taken username and a reserved one answer the same sentence.

## 2.0.1 — 2026-11-27

Security and authorization bug-fix release. No schema migrations; no new
environment variables.

### Fixed

- **`/mcp` credential kinds (D1)**: `POST /mcp` now serves `user` and `agent`
  actors only. Unauthenticated requests, anonymous visitor cookies
  (`klui_anon`) and write-link cookies (`klui_link`) are refused in `preParsing`
  before the body is read with HTTP `401`, `WWW-Authenticate: Bearer` and
  JSON-RPC `-32001`, regardless of the method or tool. This closes the bypass
  where an anonymous cookie on `/mcp` skipped `guardAnonWrite` (IP bans, Cap
  captcha threshold, per-IP and per-board hourly caps).
- **Board creation with board-scoped agent keys (D2)**: added
  `canCreateBoard(actor)` in `server/src/lib/authz.ts` (D-58) and called it in
  `boards/service.ts` before the transaction. A `scope: 'board'` agent key now
  receives `403 forbidden` on `POST /api/v1/boards` and JSON-RPC `-32002`
  (`data.code: "forbidden"`) on MCP `create_board`; `scope: 'user'` keys and
  user sessions continue to create boards. Audited `list_boards` (filtered by
  `can(..., 'board.read', ...)`) and `search_cards` (board-scoped via
  `loadBoardFor(..., 'board.read')`), both of which already enforce key scope.

### Upgrade and rollback

Pull the `2.0.1` image and restart (`docker compose up -d --wait`). No
migrations run and rollback to `2.0.0` requires only changing the image tag.

## 2.0.0 — 2026-11-27

The first release. Everything below is in the image tagged `2.0.0` for
`linux/amd64` and `linux/arm64`.

### Added

- **MCP endpoint** at `POST /mcp`, 21 tools over the boards and cards API, the
  same permission decisions as REST (`docs/mcp.md`). Read and write calls are
  charged to separate buckets, 600 and 60 per minute per key.
- **Agent keys** (`/agent-keys`): board-scoped or user-scoped, shown once, hashed
  at rest, revocable, `POST /agent-keys/:id/test` performs a real `initialize`
  and `tools/call whoami` against the instance's own endpoint.
- **Anonymous writes** per board (`anon_write: off | moderated | open`), with a
  moderation queue (`/boards/:id/pending`) and single and bulk creates obeying
  the same policy.
- **Board links** with a role, revocable, no session required.
- **Close-out summary** and **Markdown/JSON export and import**.
- **Server-side digest** (K5-05): computed from the event log since the account's
  previous send, per-account hour and IANA timezone, delivered by webhook, email
  or RSS, with a one-click unsubscribe that works without signing in.
- **i18n** (K5-07): `en` and `fr` catalogues on both sides of the wire. The
  server's error envelope, validation hint, reset mail and unsubscribe page are
  translated from the request's `Accept-Language`.
- **Analytics gate** (K5-02): `KLUI_ANALYTICS_URL` injects one script tag at
  request time and adds its origin to the CSP; unset emits nothing.

### Changed

- `GET /api/v1/boards` answers one list computed once, by the same function the
  MCP `list_boards` tool uses: a board-scoped agent key lists exactly its bound
  board (it used to list every board its owner belonged to).
- The web renders the server's `{message, hint}` for any 4xx with a known code
  instead of "Something went wrong. Try again.", which is now only for a network
  failure or a 5xx.
- The event log carries what a reader prints: `card.completed` and
  `card.reopened` include `title`, `card.moved` includes `title` and
  `to_column_name`, `card.updated` includes `title`.
- The runtime image copies only what the server executes: 793 MB → 757 MB, and
  it now carries both architectures' Prisma engines (`linux/amd64` and
  `linux/arm64`), which is 98 MB of that.
- The sequencing document reflected what was actually verified instead of the
  wave that wrote it.

### Schema

Two migrations, additive, both safe to run against a live 0.1.0 database:

- `20261127150000_add_digest_delivery` — `digest_prefs.unsubscribe_hash`,
  `last_digest`, `failures`.
- `20261127160000_add_digest_updated_event` — `EventType.digest_updated`.

`prisma migrate deploy` runs at container start, before the server. A failed
migration stops the container; the API never starts against a schema it does not
understand.

### Environment

No variable was renamed or removed. Three that existed and were read by nothing
are now consumed: `KLUI_ANALYTICS_URL` (K5-02), `KLUI_DIGEST_LLM_URL` (still
unused, 2.1) and `KLUI_OPENAPI` (still unused). `KLUI_VERSION` names the compose
image tag and defaults to this version.

### Upgrade from 0.1.0

1. Dump the database.
2. `docker compose pull` (or build) and `docker compose up -d --wait`.
3. `curl -fsS localhost:8080/healthz` must report `"version":"2.0.0"`.
4. Sign in once; the digest settings are at `GET /api/v1/me/digest` (there is no
   settings screen for them in 2.0 — that is K5-08, planned for 2.1).

### Rollback

Reverting the image is enough: both migrations are additive, and 0.1.0 ignores
the new columns and the new enum value. No data is rewritten, so a rollback
needs no restore.

### Known gaps in 2.0.0

Named here rather than discovered later. Each is tracked in the project's
sequencing document, which ships with the organisation rather than this
repository.

- Branding (K5-01), Prometheus metrics (K5-03), in-app notifications (K5-04), the
  LLM digest layer (K5-06), the account settings UI (K5-08) and SSO (K5-09) are
  not in this release. They are scheduled for 2.1.
- The image is 757 MB, not the 300 MB the first plan named: 251 MB is the Node
  base, 176 MB is the Prisma toolchain `migrate deploy` runs and 98 MB is the
  second architecture's engines. The arithmetic is in `docs/deployment.md` §8.
- The `linux/arm64` image is built by CI and has never been executed: Prisma's
  schema parser fails under QEMU emulation (`get-dmmf wasm`, measured), so this
  workspace could not boot it. Real arm64 hardware was not available.
- The digest's email channel sends `text/plain` with no HTML part.
- `docs/api.md` §9 describes OpenAPI generation that is not built; §"Not yet
  served" lists every route that is documented and answered by nobody.
