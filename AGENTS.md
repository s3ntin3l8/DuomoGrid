# AGENTS.md — DuomoGrid

Self-hosted Fastify service for buy and rent listings the user chooses to save.
The browser extension reads only the exposé already open on ImmoScout24 or Immowelt,
or one building plot open on baupilot.com (or, on a press, all available plots of the open development-area page), and POSTs to `/listings`. The desk in `web/` is a Vite app, built into `web/dist` and served
on `/` outside of tests. Analysis (purchase costs, financing, energy, rent-versus-buy)
runs on the server. SQLite lives in a Docker volume. Code and docs are English; the interface is English or German from the catalog (`web/src/i18n/`), and the extension popup is in German in a German browser.
City names and listing text stay as published.

The repo was created from `node-backend-template` (Fastify + TypeScript, SQLite via Drizzle,
encryption-at-rest, security middleware) and is wired to the centralized CI/CD in
[`s3ntin3l8/.github`](https://github.com/s3ntin3l8/.github). The example `/users` route is unused
by the product and can be removed once nothing in CI depends on it.

<!-- mullion:briefing:start -->
This repo's correctness invariants live in `.claude/skills/duomogrid/SKILL.md`. They cover the ingest guard scoping, the extension↔server payload aliases, buy-versus-rent scoring, price history in `observations`, null-not-zero analysis math, the hand-mirrored desk types, and the migration and DB-singleton footguns. Read it before changing `src/`, `web/`, `extension/` or `drizzle/`. To review a diff against it, delegate to the `duomogrid-reviewer` agent (`.claude/agents/duomogrid-reviewer.md`), which reads that skill first and applies it as its checklist.

## Workflow Conventions

- Never commit directly to the default branch. Always branch and open a PR.
- Branch off the latest remote default branch, never off your local one: `git fetch origin && git checkout -b <branch> origin/<default>`. A local default branch is routinely stale, which is what makes a PR show up as "out-of-date with the base branch" the moment it's opened.
- Work in a dedicated worktree per branch, under `.wt/<name>` (the branch name with `/` replaced by `-`, so the directory stays flat), off the latest remote default branch: `git fetch origin && git worktree add .wt/<name> -b <branch> origin/<default>`. A fresh worktree does not inherit installed dependencies — reinstall them there before testing or building.
- Commit and PR titles need a Conventional Commits prefix (`feat:`, `fix:`, `chore:`, ...).
- Squash-merge PRs — the PR title becomes the commit message on the default branch.
- Require green CI before merging.
- Run a self-review pass on your own diff before declaring done.

  Request an automated/bot review through the review relay (`mullion review`, or the `request_review` tool) — once after opening the pull request, and again per head commit after pushing fixes for a changes-requested review, then wait for it. A review comment that mentions the review bot is for humans, not agents; if no relay is set up, tell the human instead. One review per pull request at a time: a review that is already running is not re-requested — the request is refused with its run id, and that refusal is the answer, not an error to retry: wait for it, or stop it with stop_review. A review takes 10-30 minutes; check review_status once instead of asking again. After pushing fixes for a changes-requested review, ask again only when no review is in flight. Once the review bot has approved, apply its remaining suggestions and push without requesting another review, even though the head moved: small targeted fixes do not change the verdict, and re-reviewing them only breeds more nits. Never re-trigger a review with an @mention of the review bot: that path is for humans, and it queues another round behind the running one.
- Fixing the code is not enough to address review feedback — reply to each inline comment via the GitHub API, then resolve the thread via the GraphQL `resolveReviewThread` mutation, rather than pushing a silent fix. Reply with `gh api repos/{owner}/{repo}/pulls/<pr>/comments/<comment_id>/replies -f body="…"`; resolve with `gh api graphql -f query='mutation { resolveReviewThread(input: {threadId: "<thread_id>"}) { thread { isResolved } } }'`, taking the thread id from a `reviewThreads` query on the pull request, not from the REST comment id.
- File a tracked issue for anything a plan defers, blocks, or descopes, and link it from the PR (using the repository's issue template if it has one) — a footnote in a plan doc is not a durable record. Write each one as a spec an agent can implement on its own (scope, acceptance criteria), not as a note. Title it the way this repo titles commits and PRs, reusing its existing scope names rather than coining new ones; attach it as a sub-issue to the matching open epic when one exists; and set GitHub's `blocked_by` dependency where one issue cannot start before another closes.
- After a merge, delete the local and remote branch and remove any associated worktree.
- Before pushing, run the full lint/typecheck/test/format gate.
<!-- mullion:briefing:end -->

## Repo specifics

- **Pre-push gate:** `make lint && make typecheck && make test`. There is no format target. `.prettierrc` exists, but no script, hook or CI step runs Prettier. `make typecheck` checks both the server (`tsconfig.json`) and the desk (`web/tsconfig.json`).
- **File size:** no tracked source file (`.ts`, `.js`, `.kt`, `.swift`, `.sql`, ...; tests included) may exceed 1200 code lines (blank and comment-only lines excluded). The shared [`filelength`](https://github.com/s3ntin3l8/filelength) tool enforces it as a ratchet: files already over are recorded in `.filelength-baseline.json` at their current size and may only shrink, so **new code goes in a sibling file** (a new test file per feature rather than another `describe` in `test/routes/listings.test.ts`). A baseline entry is never raised; after a split run `filelength -update` (`go run github.com/s3ntin3l8/filelength/cmd/filelength@v0.4.0 -update`) to lower or drop it. It runs as the pre-commit hook `filelength` and as the `File length` CI job. `drizzle/` is not measured.
- **Hooks:** `make install-hooks` needs `pre-commit` on PATH. pre-commit runs detect-secrets, whitespace/YAML/JSON checks and ESLint. pre-push runs typecheck and the tests.
- **Fresh worktree:** `make install` (`npm ci`), then `make build`. The build compiles the server to `dist/` and the desk to `web/dist/`.
- **Local UI work:** run `make dev` (API on :3000) and `npm run dev:web` (desk on :5173, which proxies `/listings`, `/assumptions`, `/events`, `/rent-indexes`, `/auth`, `/ai`, `/mcp`, `/people` and `/places`). Locally the desk pastes `INGEST_TOKEN` and sends `Authorization: Bearer`. A deployed desk omits that header when `TRUSTED_AUTH_HEADER` is set and `TRUST_PROXY` is an address list; the proxy's identity header is then enough. Without `INGEST_TOKEN` set, those routes return 503 either way.
- **npm-only scripts:** `npm run db:generate` (after `src/db/schema.ts` edits), `npm run db:seed`, `npm run dev:web`, `npm run mcp` (local stdio MCP server), `npm run backup` (needs `npm run build`; it runs `dist/backup.js` so it works in the production image).
- **Releases:** Release Please cuts versions and `CHANGELOG.md` from Conventional Commit titles on `main`. Don't hand-edit `CHANGELOG.md` or `.release-please-manifest.json`.
- **CI:** `ci-cd.yml` runs `ci-node` (`npm ci`, lint, `test:coverage` with `strict-checks`, Codecov upload) and then `build-docker`, which publishes `s3ntin3l8/duomogrid`. `build-docker` is skipped on release-please pull requests. `ci-cd.yml`, `android.yml`, `ios.yml` and `compose.yml` cancel a pull request's outdated run. Other runs are never cancelled, except that `ios.yml` keeps only the newest waiting run on `main` (the running one finishes), so an older waiting push is dropped. `hermes.yml` is the AI PR reviewer, running on a self-hosted runner. When `release-please.yml` creates a release, its `android-apk` job attaches a signed APK to it (secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`).
- **detect-secrets** runs on changed files only. It matches a known secret by filename, hash and type, but the hook rewrites the baseline's line numbers and fails until the baseline is refreshed. A change that shifts lines in a baselined file therefore needs `.secrets.baseline` regenerated in the same change (`detect-secrets scan > .secrets.baseline`, after vetting new detections).
- **Docker:** the image installs with `npm ci --ignore-scripts` on `node:26-slim` (no Python/node-gyp), so native dependencies must ship prebuilds. `docker-compose.yml` is a generic blueprint (pulls `ghcr.io/s3ntin3l8/duomogrid`) and refuses to start without `INGEST_TOKEN`. Host-specific setup (Traefik, Authentik) goes in a gitignored `docker-compose.override.yml`, which Compose auto-merges. There is no template for it; don't put host details in the tracked file.
- **Repository setup** (coverage floor, test sharding, Hermes and Codecov secrets) is in `CONTRIBUTING.md`. Read it only when changing CI coverage or sharding, or when review/coverage uploads are silently skipped.

**The #1 thing to get right:** a caller job that invokes a reusable workflow needing
write scopes **must declare a `permissions:` block** — the default `GITHUB_TOKEN` is
read-only and the run otherwise fails at startup with zero jobs. The caller's grant
must cover **every** scope the reusable workflow's jobs declare, or the run fails at
startup. `build-docker` needs `contents: read` + `packages: write` +
`id-token: write` (the last for keyless image signing); `codeql` needs
`security-events: write`; `release-please` needs `contents: write` +
`pull-requests: write`; `hermes.yml` needs only `contents: read`. See the `s3ntin3l8/.github` README for the full table.

## Commands (Makefile)

| Command | Does |
|---------|------|
| `make install` | Install dependencies (`npm ci`). |
| `make install-hooks` | Install pre-commit + pre-push hooks. |
| `make dev` | Start the API with reload (`tsx watch`). The desk has its own `npm run dev:web`. |
| `make test` | Run the Vitest suite. |
| `make test-coverage` | Run tests with coverage (`vitest run --coverage`). |
| `make lint` | Run ESLint. |
| `make typecheck` | Type-check the server and the desk (`tsc --noEmit`). |
| `make build` | Production build: server to `dist/`, desk to `web/dist/`. |
| `make clean` | Remove `node_modules`, `dist`, and caches. |
| `make android-sync` | Copy `extension/extract.js` into the Android app's assets. |
| `make ios-sync` | Copy `extension/extract.js` into `ios/Resources/` (and build Safari's `Preprocess.js`). |
| `make icons` | Write the icon PNGs and the favicon from the drawings in `design/icon/` (the output is committed). |
| `make demo` | Build, then run a seeded throwaway desk on 127.0.0.1 (token `demo-token`, `DEMO_PORT` picks the port). |
| `make visual-check ROUTES=<scene names or paths>` | Render the desk on the merge base and the working tree and report the differences under `visual/.out/` (needs Docker). |

Look at every desk change with `make visual-check` before calling it done: the scenes are in `visual/scenes.json`, each at
phone (390), medium (880) and desktop (1360) width. A pull request or issue that can change the desk names the scenes it
should change in a `## Visual expectations` section (with visual-kit's `<!-- visual-expect: shortlist,map -->` marker,
which also narrows the CI check to those scenes plus its smoke set). A new screen or state adds its scenes. The scenes
render four at a time against one demo server, so a new scene that saves something needs `serial: true`. The data is
synthetic (`scripts/demo/`), the demo has no outgoing requests and only ever opens its own temporary database, and
`DEMO_NOW` pins the server's "today" (read only in `src/services/clock.ts`). `.github/workflows/visual.yml` runs the
check on pull requests and pushes to `main`; it is advisory and never blocks a merge. `visual-report-deploy.yml` then puts the
reports on <https://s3ntin3l8.github.io/DuomoGrid/> (`pr-<n>/`, and `main/` for the latest push).
A push to `main` is compared with the last rendered commit: a red `drift` job means a screen changed that no merged pull
request showed or named in its marker.

## Architecture / Layout

- **App factory**: `src/app.ts` exports `buildApp()`, which registers plugins then
  routes and returns the Fastify instance. `src/server.ts` calls it and handles
  listen + graceful shutdown (`SIGINT`/`SIGTERM`).
- **Plugins** (`src/plugins/`, all wrapped in `fastify-plugin`): `env` (validated
  config on `app.config`), `logging`, `security` (helmet, rate-limit, CORS), `db`
  (runs migrations, decorates `app.db` and `app.encryption`, closes the DB on
  shutdown), `images` (decorates `app.images`, stops downloads before the DB closes; `IMAGE_DIR`,
  by default `images` next to the SQLite file), `attachments` (decorates `app.attachments` and removes unfinished uploads;
  `ATTACHMENT_DIR`, by default `attachments` next to the SQLite file), `backup` (decorates `app.backup`, null unless `BACKUP_DIR` is set;
  stops a running backup before the DB closes), `notify` (decorates `app.notify`; drops waiting and running notifications before the DB closes).
- **Routes** (`src/routes/`): each exports an `async (app) => {}` plugin. `health`
  has `/health` (liveness) and `/ready` (DB ping). `users` is the example CRUD
  demonstrating `app.db` + `app.encryption` + JSON-schema validation.
  Product routes: `listings` (ingest/upsert, list, the CSV and JSON export at `GET /listings/export`, detail, image copies, PATCH notes/status/offer/pass reason/renovation budget/heating in the condo fee/planned living area/units/offline, `POST /listings/offline` for a client's report that the portal no longer has it), `events` (viewings and deadlines:
  `/listings/:id/events`, `GET /events`, and the calendar feed's address at `/events/feed`), `calendar` (the
  iCalendar feed at `/calendar/<secret>.ics`), `checklist` (the viewing checklist under `/listings/:id/checklist`, with a batch `PATCH` of several answers), `attachments` (the household's own files under
  `/listings/:id/attachments`), `financing-offers` (the banks' offers for a purchase under `/listings/:id/financing-offers`), `assumptions`
  (GET/PUT financing assumptions, and named sets of them under `/assumptions/sets`), `ai` (GET/PUT AI provider settings, provider test, LLM extraction,
  Makler inquiry generation, and in-desk chat, which saves each exchange), `conversations` (each person's saved
  conversations: `GET /ai/conversations`, `GET` and `DELETE /ai/conversations/:id`), `mcp` (Streamable HTTP Model Context Protocol endpoint), and `rent-indexes`
  (GET/PUT/DELETE the owner's Mietspiegel tables), `duplicates` (PUT `/listings/:id/duplicate` and its `/dismiss`, the same home saved twice), `reactions` (each person's rating under `/listings/:id/reaction`, comments under `/listings/:id/comments`), `people`
  (the household's names and each person's notification switch and test; `src/auth/person.ts` says who a request counts as, which attributes and never authorizes; `src/services/opinion-revision.ts` is the revision their writes raise),
  `auth` (`GET /auth/session` for the mode, `POST /auth/pair` for the token, and the one-time code that connects a phone:
  `POST /auth/pair-code` and the unguarded `POST /auth/claim`, over `src/auth/pair-code.ts`),
  and `places` (GET/PUT the household's important places as one list, kept in `settings.key = "places"`).
  All of these but `calendar` are guarded by `src/auth/guard.ts` (in `auth`, not the session probe or the claim); `calendar` is opened by the secret in its address. `root` serves the built desk.
- **Domain** (`src/domain/`): `ingest` (normalizes extension payloads), `merge` (the re-save rules:
  upsert identity, carried extras, point precedence, price observations), `corrections` (which facts the user corrected and what a re-save keeps of them), `point` (comparing stored points), `events` (viewing and
  deadline input, also as the Berlin date and time an agent sends, order and when one is over), `ical` (the calendar feed as iCalendar text), `viewing-checklist` (the questions for a viewing and how answers merge with them), `offer` (offer and pass-reason input and view), `renovation` (the owner's renovation budget input), `financing-offer` (a bank's offer: validation and the annuity worked out from it), `heating-in-fee` (the owner's word that the condo fee includes heating), `units` (the units of a multi-family house: validation, what an extraction may write, and the rent they add up to), `listing-facts` (the correctable facts of a listing and their checks), `build-project` (plot plus house on the owner's building figures, and the planned living area input), `analyze` (costs, financing,
  energy, flags, score), `compare` (cohort medians, rent-versus-buy), `messages` (the sentences of flags, score notes and verdicts in English and German), `reference` (states, postal
  codes, city benchmarks), `bodenrichtwert` (the Bavarian land value WMS), `land-services` and `land-parsers` (the land value
  services of the other states), `describe` (regex + LLM description extraction and missing-field merge),
  `ai` (OpenAI-compatible and Anthropic adapters), `inquiry` (due-diligence & German Makler drafts),
  `amenities` (the categories of places nearby, the Overpass query and the reading of its answer), `distance` (haversine),
  `duplicates` (which saved rows may be the same home), `export` (the CSV of the shortlist, its formula prefix and quoting), `places` (the household's places and each listing's straight-line distance to them),
  `travel-times` (the openrouteservice matrix request and its parser),
  `flood` (the BfG flood map request and its parser),
  `broadband` (the Breitbandatlas requests and the reading of its map colours, the PNG decoder is `src/services/png.ts`),
  `heritage` (the Bavarian heritage map request and its parser),
  `read-capped` (an outside service's answer, read up to 5 MB),
  `market-rates` (Bundesbank interest rates), `genesis` (the Destatis GENESIS client), `energy-prices` (Destatis household energy prices),
  `construction-index` (Destatis construction price index),
  `heating-oil` (European Commission Weekly Oil Bulletin), `zip` (archive entry reading),
  `attachments` (file types, name and
  download headers), `suggestions` (what the desk offers and what a refresh may move), `assumptions`, `types`,
  `valuation/` (pure income, comparison and cost value estimates, the cost tables in `tables`, the owner's figures in `inputs`, the census rent lookup in `census-rent`, the Mietspiegel format and calculation in `rent-index`, and `valuationOf` in `index`, which the detail response calls).
- **MCP** (`src/mcp/`): `tools` (shared deterministic tool definitions and executors), `server`
  (JSON-RPC 2.0 MCP handler), `stdio` (`npm run mcp` local stdio runner), `event-tools` (`list_events`, `add_event`,
  `update_event` and the chat-only `propose_event`), `checklist-tools` (`get_checklist`, `update_checklist` and the
  chat-only `propose_checklist`).
- **Listing view and changes** (`src/services/`): `listing-view` is the presenter (`createListingPresenter`) and the row
  helpers the routes and the MCP tools share; `listing-patch` checks and applies a change for `PATCH /listings/:id` and
  `update_listing`, whose schema is `src/mcp/listing-changes.ts`. `event-store` reads and writes viewings and deadlines
  for the routes and the MCP tools; `event-proposal` collects the chat's proposed ones.
  `financing-offer-store` reads a listing's offers. `checklist-store` reads the merged viewing checklist and writes a batch for both; `checklist-proposal` collects the
  chat's proposed answers.
- **Conversations** (`src/services/conversation-store.ts`): the tables `ai_conversations` and `ai_messages`. The rules
  are in the skill.
- **Image copies** (`src/services/image-store.ts`): after a save the server downloads each listing image once from
  `IMAGE_HOSTS` (never a portal page), 5 MB per image and 60 MB per listing. The rules are in the skill.
- **Places nearby** (`src/services/nearby.ts`): the Overpass lookup behind `GET /listings/:id` and its cache in
  `listings.nearby_json`. The rules are in the skill.
- **Travel times** (`src/services/travel-times.ts`): the openrouteservice lookup behind `GET /listings/:id` and its cache in
  the `travel_times` table. The rules are in the skill.
- **Flood zones** (`src/services/flood.ts`): the BfG lookup behind `GET /listings/:id` and its cache in the
  `listings.flood_*` columns, off with `FLOOD_LOOKUP=off`. The desk line is `listing/Flood.tsx` (`useFlood.ts`). The rules are in the skill.
- **Broadband** (`src/services/broadband.ts`): the Breitbandatlas lookup behind `GET /listings/:id` for an exact point and
  its cache in the `listings.broadband_*` columns, off with `BROADBAND_LOOKUP=off`, on `src/services/point-lookup.ts`. The
  desk block is `listing/Broadband.tsx` (`useBroadband.ts`). The rules are in the skill.
- **Heritage protection** (`src/services/heritage.ts`): the BLfD lookup behind `GET /listings/:id` for Bavarian
  listings and its cache in the `listings.heritage_*` columns, off with `HERITAGE_LOOKUP=off`. It and the flood lookup run
  on `src/services/point-lookup.ts`. The desk block is `listing/Heritage.tsx` (`useHeritage.ts`, `usePointLookup.ts`). The
  rules are in the skill.
- **Notifications** (`src/services/notify.ts`): publishes to each person's ntfy topic when `NTFY_URL` is set. The rules are in the skill.
- **Attachments** (`src/services/attachment-store.ts`): the household's own photos and PDFs. The rules are in the skill.
- **Backup** (`src/services/backup.ts`): a daily online copy of the database plus the files named in
  `userFileDirs()` (`src/services/user-files.ts`; a new directory of user files goes in that list, and its files
  must never change once written). `src/backup.ts` is `npm run backup`. Only files a backup manifest names are ever
  deleted.
- **Reference data** (`reference/`): published tables the server reads once, on first use, through a loader in `src/services/`
  (`ak-oga` district sale bands; `zensus-2022` census rents, built by hand with `scripts/build-census-rents.mjs`). Each
  directory has its own `COPY` in the `Dockerfile`.
- **Clock** (`src/services/clock.ts`): the server's "today" for stored dates and the analysis. Use it, not `new Date()`, so
  the demo stays repeatable.
- **DB** (`src/db/`): Drizzle schema/client/seed; SQL migrations in `drizzle/`.
  `getDb()`/`ensureDb()`/`closeDb()` manage a singleton connection.
- **Desk** (`web/`): React + Vite. `web/src/api.ts` mirrors the server response types by hand.
  Inside the Android or iOS app the desk talks to a listener named `duomoApp` (`window.duomoApp`, or the WebKit message
  handler), through `web/src/nativeApp.ts`. Each message is one JSON string: `{"type":"ready"}` (the desk is on screen,
  past every sign-in card), `{"type":"gate"}` (a card of `Gate.tsx` is on screen) or `{"type":"changeConnection"}`. The
  app answers each `ready`, and reports again when its outbox changes, with a `duomo:app` event on `window`, only on the
  paired origin, whose `detail` is `{platform: "android" | "ios", version, server, waiting}`. The token is in no message.
  With the listener, Settings shows the "This phone" card (`ThisPhone.tsx`) and no button to forget the token.
  A home from no portal is typed into `web/src/AddListing.tsx` (checks and the `POST /listings` body in `addModel.ts`), opened from the shortlist's bar and the empty state; `handMade.ts` says which listings the portal wording does not apply to.
  Inside the apps a first start shows `web/src/Introduction.tsx` (`intro.css`): who uses this phone, then how a listing
  is saved, once per phone (`duomo.introduced`), and again from the "This phone" card.
  Search, filters and the order of the shortlist are `web/src/filters.ts` (pure, kept in `duomo.filters`) and
  `web/src/FilterBar.tsx`; the list, the map and the tab counts use the same filtered rows. A row with `offlineSince` that
  is not passed is listed apart at the end (`splitOffline`, `OfflineRow.tsx`); the listing page says so in
  `listing/OfflineBanner.tsx` and its header menu sets or clears it.
  The banks' offers are `listing/FinancingOffers.tsx` on a purchase's Costs tab (under the calculator's financing figures
  when there is a calculator, where **Try this offer** sets the trial), written through `offerActions.ts`.
  What a status holds (the offer, the reason for passing, the pointer to the viewings) is `listing/StatusDetails.tsx`, under the status buttons; `web/src/whatIf.ts` works out the monthly cost at another price, and the calculator's trial figures (`listing/CostsTab.tsx`, a purchase that is no plot or multi-family house; `KindCosts.tsx` holds the blocks of a rental, a plot and a multi-family house, `Units.tsx` the latter's table of units, which sends the whole list on each change, and `Costs.tsx` the plain tables of a purchase until the detail response is there; `listingKind` in `listing/parts.tsx` picks the variant, also for the verdict card; the monthly lines of a purchase are built in `listing/running.ts`, shared with the printed summary `listing/PrintSummary.tsx`, which is in the document only for printing, opened from the header menu), with `analyze()` from `src/domain/`, so anything that module imports has to type-check without Node. A detail response carries what the server gave `analyze()` as `analysisInputs`.
  The row of named sets on the Assumptions page is `assumptions/Sets.tsx`.
  The "Phone and browser" card (`PhoneAndBrowser.tsx`) opens `ConnectPhone.tsx`, the QR code a phone scans, drawn as an
  inline SVG with `uqr`, which is loaded with the dialog.
  Settings and Assumptions share the list beside the cards from 1100 px (`SectionCards.tsx`; the assumptions' sections
  are listed in `assumptions/Layout.tsx`, and below that width they are collapsible `ui/Disclosure.tsx`s).
  The comparison (`web/src/Compare.tsx`) takes two to four picks; its verdict sentence and ranking are pure functions in `web/src/compareModel.ts`, and its trial uses the calculator's controls (`web/src/TrialControls.tsx`).
  What stands before the desk (checking, token, session over, no token on the server) is `Gate.tsx`; every request reports to `reachability.ts`, which drives the banner `Unreachable.tsx`; the loading placeholders are `Skeleton.tsx`, built on `ui/Skeleton.tsx`, and every screen and self-loading part goes through `ui/LoadState.tsx` (placeholders after 150 ms, a failed card with Try again). A button that waits is `disabled` with `aria-busy`, which `ui.css` draws as a spinner. The map is loaded through `LazyMap.tsx`.
  The assistant is `Chat.tsx` (the full page at `#/ask`, and the conversation, which `App.tsx` holds) and `AskPanel.tsx`
  (over any screen but `#/ask` and its list, from a listing's or Compare's button or, from 760 px, the navigation's ask entry: non-modal from 1200 px, modal below, a sheet on a phone; `ask.css`). `POST /ai/chat`
  takes `listingId` or up to four `listingIds` as context. The page and the panel write questions through one `Composer.tsx` (the growing field, the scope, the suggestions, send and stop).
  The field measures its current placeholder. Both views use `useChatFollow.ts` to follow new messages, failures and the
  opening keyboard, and to follow layout changes if the reader was already at the end.
  An answer is shown by `markdown.tsx`, which builds React elements only, so the model's text never becomes HTML or a link. It changes nothing but the saved conversation: the answer's `proposals` are changes the user applies (`src/services/listing-proposal.ts`, the chat-only tool `propose_listing_update`), its `eventProposals` are viewings and deadlines (`propose_event`) and its `checklistProposals` are answers to the viewing checklist (`propose_checklist`). The desk sends
  `conversationId` (`useConversation`), so the server saves the exchange for the current person.
  The earlier conversations are `History.tsx` at `#/ask/history`, opened by the clock button (`HistoryLink.tsx`) of the
  page and the panel. Choosing one makes it the desk's conversation (`reopen`), about the listings it had that are still
  saved, and with a line in place of the proposals that came with an answer.
  The desk shows each as a card (`ChatProposal.tsx` with `proposalModel.ts`, `ChatEventProposal.tsx` with `eventProposalModel.ts`, `ChatChecklistProposal.tsx`, which writes through `applyBatch` in `checklist.ts`; their shared state and frame are `proposalCards.tsx`; the cards are part of `useConversation`).
  The estimated value is on the Value tab (`Valuation.tsx`, with `ValuationForm.tsx` and `ValuationSteps.tsx`; its pure parts, such as the share, floor area, level and points helpers, are `valuationModel.ts`, which reads typed figures through the React-free `numbers.ts`).
  The Mietspiegel is loaded on a Settings card (`RentIndexSettings.tsx`) and a home's features are chosen under the income value (`RentIndexPanel.tsx`); their pure parts are `rentIndexModel.ts`. The desk shows the server's figures and calculates no rent.
  Suggestions and links between listings of the same home are `listing/Duplicates.tsx`, above the tabs.
  Ratings (`listing/Rating.tsx`, at the top of the verdict card), comments (`listing/Comments.tsx`, below the tabs) and the row's marks (`OpinionMarks.tsx`) read one context, `opinions.ts`, and `opinionRevisions.ts` orders the answers by the server's revision; `returnReload.ts` reads the list again when the page becomes visible.
  The questions for the agent (`listing/Questions.tsx`; the address `#/listing/<id>/questions` opens the Visit tab at them), the viewing checklist (`listing/Checklist.tsx`, state in `checklist.ts`) and the household's files are on the Visit tab (`listing/Files.tsx`); their upload queue is `uploads.ts`. The land value is on the Location tab (`listing/LandValue.tsx`). A listing is `web/src/listing/`: `ListingPage.tsx` (header, cover, verdict card, tabs) and one file per tab, with the tab in the address. The portal's photos and floor plans open full screen in `listing/Viewer.tsx`. Every screen has a hash address (`web/src/route.ts`, one table, no router library; `?photo=<n>` and `?ask=1` after it name the viewer and the assistant panel). Back closes the top overlay: `ui/backToClose.ts` keeps one history entry per open overlay (`ui/Dialog.tsx` and the assistant panel use it, popovers and menus do not, except the filter panel), and `navigate` leaves the overlays before it changes the screen. `web/src/Shell.tsx` is the
  navigation around them (`#/upcoming`, `web/src/Upcoming.tsx`, is reached from the shortlist's bar; viewings and deadlines are written in `web/src/listing/Events.tsx`, and event times are Berlin time through `web/src/berlin.ts`) (styled in `shell.css`: bottom bar under 760 px, rail to 1199 px, top bar from 1200 px). Colours, type, radii,
  spacing and the one shadow are custom properties in `web/src/tokens.css` (`test/web/tokens.test.ts` checks the
  contrast in both themes); no colour value is written anywhere else. `web/src/theme.ts` sets `data-theme` (System,
  Light or Dark, kept in `duomo.theme`); an inline script in `web/index.html` does the same before the first paint, and
  `src/plugins/security.ts` allows it by its hash. The shared primitives are in `web/src/ui/` (styled
  in `ui.css`; tabs, dialog and popover wrap Radix). Motion is only the `--motion-*` properties of `tokens.css`, all
  `none` under reduced motion (`test/web/motion-tokens.test.ts`); an overlay leaves through its `data-state="closed"`
  animation, so keep it mounted and pass `open={false}` instead of removing it, and it is `inert` while it leaves. Content
  that must stay mounted across a tab switch (the shortlist's list, the viewer) fades through `ui/CrossFade.tsx`, which
  fades out an inert copy of the old DOM. The fonts are in `web/public/fonts/`, and `src/app.ts` serves them
  at `/fonts/`. Every write reports through
  one toast (`ui/Toast.tsx`, mounted in the shell); controls that save by themselves use `ui/useAutoSave.ts`. Every visible text is in
  the catalog `web/src/i18n/` (`en.ts`, `de.ts`; the estimated value and rent index texts are in `valuation.en.ts` and `valuation.de.ts`, those of the assistant's panel and the earlier conversations in `conversations.en.ts` and
`conversations.de.ts`, spread into them), shown with `t()`.
- **Extension** (`extension/`): MV3, loaded unpacked. `extract.js` parses the open exposé (or a baupilot.com area page) and `popup.js` POSTs it; a listing ImmoScout24 says is gone is reported to `/listings/offline` instead, by the worker or the popup (both apps' share screens do the same); `area.js` lists an area's plots in the popup, `states.js` draws the popup's states and `server.js` holds its requests (`popup.css` copies the tokens of `docs/design/DESIGN.md`). Its texts are in `_locales/{en,de}/messages.json`, read through `chrome.i18n` (`i18n.js`).
- **Android app** (`android/`): Kotlin, sideloaded, its own Gradle build (wrapper committed). `MainActivity` shows the desk
  from the paired server in a WebView and hands it the token (`EncryptedSharedPreferences`) as `duomo.token`, on that
  origin only. Without a pairing, and behind the bar's **Connection** button and the desk's `changeConnection`, it shows the setup screens (welcome, address,
  token): `Setup` holds the steps and drops late answers, `ServerCheck` asks `GET /auth/session` and `POST /auth/pair`
  without following redirects (both free of Android types), and `SetupScreens` draws `res/layout/activity_{welcome,server,token}.xml`.
  The server step also scans the desk's "Connect a phone" QR code (`CodeScanner`, Google's code scanner, QR only, no
  `CAMERA` permission; the manifest removes the library's `ACCESS_NETWORK_STATE` and its reporting backend). `PairLink`
  (free of Android types) parses `duomogrid://pair`; there is no intent filter for the scheme. A scan only fills the
  step; "Continue" contacts the server, and with a one-time code `ServerCheck.claim` trades it at `POST /auth/claim`.
  `Setup` drops the code when the address is edited.
  Nothing is stored before a check passes, neither the token nor a scanned code is ever in the saved state, and web storage and cookies are
  deleted only for another origin. When paired with an empty token behind a sign-in proxy, `MainActivity` runs `DeskPair` on the paired
  origin after sign-in and receives the token over a `duomoPair` `WebMessageListener` (`PairResult`). The desk's file inputs go
  through `FileChooser` (`onShowFileChooser`: system picker plus camera app, no `CAMERA` permission, paired origin only,
  every callback answered), and `web/src/nativeFiles.ts` posts a PDF's attachment path to the `duomoPdf` listener, which
  `PdfOpener`/`PdfDownload` check, fetch with the token (no redirects) and open from the cache through a `FileProvider`
  (`SharedCache`, pruned after a day at start). The shortlist export goes the same way: the two
  `/listings/export?format=…` addresses come to the `duomoExport` listener, and `ExportSharer`/`ExportDownload` check,
  fetch and hand the file to the share sheet. `MainActivity` follows the phone's light or dark setting (`Theme.DuomoGrid`), so the desk's System
  choice does too, and colours its status and navigation bar areas from the desk's `theme-color` while the page has a
  `data-theme` (`DeskTheme` posts it to the `duomoTheme` listener, paired origin only; `ThemeColor` picks the icons).
  The app side of the desk's `duomoApp` bridge is `DeskApp` (messages and the `duomo:app` answer, with the version and
  `Outbox.count()`, sent again when `Outbox.watch` reports a change); the bar with **Connection** above the desk follows
  `DeskBar` (both free of Android types), and a main-frame load or certificate error shows `activity_unreachable.xml`
  in place of the desk.
  `ShareActivity`
  takes the shared link, loads it in a visible WebView, runs the unchanged `extension/extract.js` and POSTs `/listings`
  through `ListingSink`/`ServerSink`, with an `Outbox` file for failed saves (refusing to send or queue while the token
  is empty). On a shared baupilot.com area page it runs `duomoExtractArea` and, only on **Save N plots**, sends the plots
  one by one, all queued in the `Outbox` first (`Outbox.submitAll`). A sheet over that screen (`SheetState`, `ShareSheet`, `res/layout/activity_share.xml`) shows the result,
  with the token values of `docs/design/DESIGN.md` in `values/` and `values-night/`; its limit figure is read from
  `GET /assumptions`, and "Open the listing" hands the id to `MainActivity` (`DeskLink`). The app's texts are in
  `values/` and `values-de/` (lint fails on a missing translation); classes without a `Context` return a `UiText`, and
  `Extracted.REASONS` maps the English refusals of `extract.js` to resources (`RefusalTest` fails when one changes).
  `app/src/main/assets/extract.js` is a gitignored copy made by the Gradle `copyExtract` task (before `preBuild`) and by `make android-sync`. `.github/workflows/android.yml` runs `./gradlew lint testDebugUnitTest
  assembleDebug assembleDebugAndroidTest`, fails when the APK's packaged `assets/extract.js` differs from
  `extension/extract.js`, and uploads the debug APK. Releases carry a signed APK (`duomogrid-android-<version>.apk` and
  its `.sha256`, installable with Obtainium) built by the `android-apk` job in `release-please.yml`, which takes the
  version from the tag and signs with the `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`
  and `ANDROID_KEY_PASSWORD` secrets; `assembleRelease` never falls back to the debug key. The instrumented WebView
  fixture test is compiled in CI but needs a device to run, so it is run by hand (`android/README.md`). ESLint, Vitest,
  detect-secrets and Docker ignore `android/`.
- **iOS app** (`ios/`): SwiftUI, iOS 17+, installed from Xcode. `project.yml` is an XcodeGen spec; `DuomoGrid.xcodeproj`
  is generated and gitignored. Without a pairing, and behind the desk's `changeConnection` and the **Connection** button, `DuomoGrid/` shows the setup screens
  (`SetupView`, `WelcomeScreen`, `ServerScreen`, `TokenScreen`): `Setup` (in `Shared/`) holds the steps and drops late
  answers, and `ServerCheck` asks `GET /auth/session` and `POST /auth/pair` without following redirects. Nothing is
  stored before a check passes, and web data is deleted only for another origin. The server step also scans the desk's
  "Connect a phone" QR code (`CodeScannerScreen`, VisionKit's `DataScannerViewController`, QR only, left out where
  unsupported), and the app opens on that step for a `duomogrid://pair` link (`onOpenURL`, so the Camera app works
  too). `PairLink` (in `Shared/`) parses it. A scan or a link only fills the step; "Continue" contacts the server, and
  with a one-time code `ServerCheck.claim` trades it at `POST /auth/claim`. `Setup` drops the code when the address is
  edited. `make icons` also writes the welcome screen's `AppMark` image. When paired, the desk is shown in a
  `WKWebView`, which sets `duomo.token` with a
  document-start script that acts only on the paired origin. The app side of the desk's `duomoApp` bridge is `DeskApp`
  (in `Shared/`: the messages, their handler and the `duomo:app` answer, with the version and `Outbox.count()`, sent again
  on `Outbox.didChange` and on coming to the front). The desk has the full height: the bar with **Connection** follows
  `DeskBar` (in `Shared/`, the rules of the Android app), and a page that does not load is replaced by `DeskUnreachable`.
  The bar and the status bar follow `WKWebView.themeColor`, on the paired origin only (`DeskTheme` in `Shared/`;
  `StatusBar.swift` sets the status bar's style from a child view controller, so the web view's scheme stays). A PDF's attachment path comes from
  `web/src/nativeFiles.ts` to the `duomoPdf` message handler, which `PdfRequest`/`PdfDownload` (in `Shared/`) check and
  fetch with the token (no redirects); Quick Look shows it, and the temporary file goes when the preview closes and at
  start. The export's `duomoExport` handler (`ShortlistExport.swift` in `Shared/`) works alike and opens the share
  sheet; `TemporaryFiles` deletes both kinds of copy. `Info.plist` carries the camera text for the file field's "Take Photo" and the scanner.
  `ShareExtension/` takes Safari's preprocessing result, a URL or the portal link in shared text (the last two load in a visible web view) and saves through `ListingSink`/
  `ServerSink` with an `Outbox` in the App Group container. A sheet (`ShareState`, `ShareView`) shows the result, with
  the colours and shapes of `docs/design/DESIGN.md` defined once in `Shared/` (`Theme`, `Colors.xcassets`); its limit
  figure is read from `GET /assumptions`, and "Open the listing" opens the app at `duomogrid://listing/<id>`
  (`DeskLink`). The app and the sheet follow the phone's language (English or German): one String Catalog,
  `Shared/Localizable.xcstrings`, is bundled by both targets, so a new text needs its German there, and a new refusal
  sentence of `extract.js` also an entry in `Refusal`. `DuomoGridUITests` launches the app in German. On a baupilot.com
  area page both paths run
  `duomoExtractArea` and, only on **Save N plots**, send the plots one by one, all queued in the `Outbox` first
  (`Outbox.submitAll`). `Shared/` is the Swift package both use; the pairing is one
  Keychain item in the App Group. `Resources/` holds a gitignored copy of `extension/extract.js` (and `Preprocess.js`,
  that file plus `ShareExtension/preprocess-wrapper.js`), written by `make ios-sync` and by every Xcode build.
  `.github/workflows/ios.yml` builds and runs the XCTest suite on a Simulator and fails when the `extract.js` or
  `Preprocess.js` bundled in the built extension differs from `extension/extract.js`. The tests read
  `test/extension/fixtures/`, so a fixture change runs them too. ESLint, Vitest and Docker ignore `ios/`.
- `Dockerfile` — multi-stage build → non-root runtime (built/pushed by CI).
- `.github/workflows/` — thin callers of the reusable workflows in `s3ntin3l8/.github`, except `android.yml` and `ios.yml`, which build the two apps themselves, and the `extension-zip` and `android-apk` jobs in `release-please.yml`, which build the release assets.
- `.claude/` — `settings.json` + `hooks/session-start.sh`: a SessionStart hook that
  installs deps and tooling so
  [Claude Code on the web](https://code.claude.com/docs/en/claude-code-on-the-web)
  sessions can build, test, and lint. Runs only in the remote env.

## Key invariants

The full list, with reasons, is in `.claude/skills/duomogrid/SKILL.md`. Read it before changing
`src/`, `web/`, `extension/` or `drizzle/`. The ones most often broken:

- Each route plugin that serves user data calls `installIngestGuard(app, prefix)` itself. The hook is encapsulated, and an empty token means 503.
- `POST /assumptions/refresh` is covered by the existing `/assumptions` guard: the prefix match is `url.startsWith(prefix)`. It needs no new route plugin and no new vite proxy entry.
- Each market-ish assumption carries a provenance (`user`, `market`, `builtin`). A refresh moves only a `market` value; a `user` or `builtin` value never moves.
- The heating rates live in `assumptions.energyRates`, one per fuel with its own provenance: `electric`, `gas`, `district`, `oil`, `biomass`, and `unknown` for a home whose heating is not named. The eight fuels the analysis knows collapse into the first five, because a heat pump, an electric heater and night storage all burn electricity, and biogas is sold as gas. Only electricity, gas and heating oil have a published price to accept.
- Rentals are never scored. For `offer: "rent"`, `priceEur` is the cold rent.
- A listing's price is its newest `observations` row. `listings` has no price column.
- Unknown amounts stay `null` in analysis. They are never coerced to `0`.
- Extension field aliases (`listingKind`, `hausgeldEur`, `provisionPercent`, `rentedOut`) stay accepted by `parseIngest`.
- `web/src/api.ts` must be updated by hand whenever the `present()`/`Analysis` shape changes. Typecheck won't catch drift.
- Existing migrations are never edited or renamed (note the two `0003_*` files at idx 2 and 3).

## Conventions

- **ESM throughout** (`"type": "module"`); imports use `.js` specifiers even for `.ts`
  sources (Node16 resolution). Prefer `import type` for type-only imports (enforced by
  ESLint).
- Tests live in `test/`, mirroring `src/`. Route tests use `app.inject()`; domain tests call
  the pure functions directly. `test/setup.ts` gives each test file an isolated temp SQLite DB.
- Config is read from `app.config` (typed via the `declare module "fastify"`
  augmentation in `src/plugins/env.ts`) — not `process.env` directly.
- After changing `src/db/schema.ts`, run `npm run db:generate` and commit the
  generated migration.
- **Secrets:** never commit real credentials; `detect-secrets` runs in pre-commit and
  CI against `.secrets.baseline` (regenerate with
  `detect-secrets scan > .secrets.baseline` after vetting new detections).

## Documentation map

- `CLAUDE.md` — a deliberate shim: the title plus the `@AGENTS.md` import that Claude Code needs. Don't delete it or add content to it.
- `README.md` — run instructions, the extension, and what is not built yet.
- `AGENTS.md` (this file) — the live contract for how the repo is wired: layout, invariants,
  CI/CD conventions. Keep it in sync with the code, not with what the code used to do.
- `.claude/skills/duomogrid/SKILL.md` — correctness invariants; `.claude/agents/duomogrid-reviewer.md` applies them in review.
- `.agents/skills/duomogrid/` — a byte-identical copy of the skill for agent CLIs that read `.agents/` instead of `.claude/`. Edit both together; `npm run lint` (`check:skill-mirror`) fails when they differ.
  The reviewer pair (`.claude/agents/duomogrid-reviewer.md` and `.agents/skills/duomogrid-reviewer/SKILL.md`) has the same body under different front matter, and nothing checks it: edit both together.
- `docs/design/DESIGN.md` — the agreed design of the desk, the extension popup and the apps' share screens, with one static HTML mockup per screen in `docs/design/mockups/`. Read it before changing `web/`, `extension/popup.*` or a native share screen.
- `CONTRIBUTING.md` — one-time repository setup (coverage floor, sharding, review and Codecov secrets).
