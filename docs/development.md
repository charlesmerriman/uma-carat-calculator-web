# Development

Local setup, commands, routes and the build. The [README](../README.md) has the overview.

## Local setup

Requires Node 24, the version `package.json` pins under `engines`. The production build and
CI both read that field.

```bash
npm install
npm run dev
```

`npm run dev` serves http://localhost:5173 against a local API on :8000, set up from the
[API repo](https://github.com/charlesmerriman/uma-carat-calculator-api/blob/HEAD/docs/development.md).
The committed `.env` holds only that public default; personal overrides go in `.env.local`,
which git ignores.

### Choosing a backend

```bash
npm run dev         # local Django on :8000
npm run dev:live    # the production API: real content and a real sign-in
```

`dev:live` is `vite --mode live`, which loads [.env.live](../.env.live) and points
`VITE_API_URL` at the live API for that run only. A "LIVE DATA · writes are real" badge sits in
the bottom-left corner so the two modes are never confused.

Use it for frontend work that needs real content, since a fresh local database starts empty
([why](https://github.com/charlesmerriman/uma-carat-calculator-api/blob/HEAD/docs/development.md#local-content)).
Sign-in works and is a real production sign-in, because the API allowlists
`http://localhost:5173/auth/callback` as an OAuth redirect. Signed in, saving a plan writes to
the live database under your own account.

### Why both modes pin port 5173

`http://localhost:5173` is an exact string in more than one place: the production CORS
allowlist, the OAuth redirect URI registered with the providers, and the redirect allowlist
that lets `dev:live` sign in. Vite's default is to slide to 5174 when 5173 is busy, which
looks fine until a request fails preflight or a sign-in returns to whatever else holds the
port. So both scripts run with `--strictPort`, and `scripts/dev-preflight.mjs` first reclaims
the port from a stale Vite belonging to this checkout. `npm run dev:stop` frees it by hand.
A `dev:live` server is the exception: it's usually a window someone is watching, signed in to
production, so all three scripts refuse to touch it and say why. `DEV_FORCE=1 npm run dev:stop`
is the deliberate override.

## Commands

```bash
npm run typecheck                        # tsc on both projects (app and vite config)
npm run lint
npm run knip                             # unused files, exports and dependencies
npx vitest run                           # tests (npm test starts watch mode)
npm run check                            # all four, at release
npm run coverage
npm run build                            # client build + server build + prerender, all into dist/
PRERENDER_CONTENT=snapshot npm run build # the same, prerendering from src/content/snapshot.json (no API needed)
npm run content:pull                     # refresh that snapshot, and the Encyclopedia sample beside it, from the live API
npm run preview                          # serve dist/ on :4173; curl /about to see a prerendered document
```

`npm run typecheck` passes `-p` for a reason: `tsconfig.json` is solution-style
(`files: []`), so a bare `npx tsc --noEmit` checks nothing. `npm run build` doesn't type-check
either. CI runs the type check, the linter, the tests and a snapshot build on every push to
`develop` and `master`. It does not run knip, so `npm run check` is where dead code shows up.

knip treats an export used only inside its own file as fine (`ignoreExportsUsedInFile` in
[knip.json](../knip.json)); anything exported and used nowhere fails the check.

## Routes

| Route | Page |
|---|---|
| `/` | Home |
| `/app` | The planner: current resources, pull plan, per-banner forecast |
| `/app/timeline` | Banner, event and campaign calendar |
| `/app/selectors` | Selector tickets, campaign packs and step-up card picks (in the Calculator screen's bar, not the navbar) |
| `/app/legend-races` | Daily legend races (in the Timeline screen's bar, not the navbar) |
| `/app/plans` | The Pull Plan Library: plans players have posted, to vote on, comment on and copy (in the Calculator screen's bar, not the navbar) |
| `/app/plans/<public_id>` | One plan from the Library, with its comments (`noindex`, not prerendered) |
| `/app/umas`, `/app/cards`, `/app/skills` | The Encyclopedia's three lists |
| `/app/umas/<game id>`, `/app/cards/<game id>`, `/app/skills/<game id>` | An Encyclopedia page. Prerendered from the API's index, not from `src/prerenderRoutes.ts` |
| `/app/compare` | Support cards side by side, the Encyclopedia's fourth tab |
| `/app/admin/*` | The Admin Panel (staff only, `noindex`, not prerendered) |
| `/app/pvp` | PvP guides (the site's and players' own), the team planner, CM and LoH Runs, and the gallery |
| `/app/rankings` | Rankings: pull plans, PvP builds, players and guide picks; everyone sees each list's top, supporters the rest (prerendered) |
| `/app/<public_id>` | A shared plan's landing page (not prerendered) |
| `/app/collection` | Your veterans (each one's card: stats, aptitudes, skills, sparks, lineage, deck, career), umas and support cards, CM history and pull history (account only, `noindex`, not prerendered) |
| `/app/posts` | Your Posts: the teams, plans and guides you posted, saved and upvoted (`?tab=saved`, `?tab=upvoted`; account only, `noindex`, not prerendered) |
| `/app/team-trials` | The Team Trials planner, the PvP place's second page: fifteen runners by race, from your veterans or umas you plan to train, with the Team Rank they add up to (open to everyone and prerendered; a guest's lineup is kept on their device) |
| `/faq` | Every income source, explained |
| `/changelog` | Patch notes |
| `/feedback` | Bug reports and suggestions |
| `/about` | Who makes the site and where its numbers come from |
| `/privacy-policy`, `/terms` | Legal |
| `/login` | Sign in with Google, Discord or Patreon (`noindex`) |
| `/account` | Display name, favorite umas, a link to Your Posts, a Collection summary, sign-in methods, supporter status, notification switches, sign out, a link to Delete Account (`noindex`) |
| `/account/delete` | Delete Account: type the word, then the button (`noindex`, not prerendered) |
| `/auth/callback` | OAuth return (`noindex`) |

The prerendered routes are listed in `src/prerenderRoutes.ts`, plus every Encyclopedia page. Any
other path is served the empty shell `dist/spa.html` and renders in the browser. One that matches
no route renders `NotFound`, routed at `*` in both `App.tsx` and the nested `/app/*` routes. A
static host can't answer with a real 404, so the page states it with `noindex` instead.

`/plan/<id>`, `/post/<id>`, `/guide/<ref>`, `/banner/<id>` and `/help/<slug>` are not routes here.
The API serves them with a link preview, then sends people on to the page. The dev server
redirects them all itself (`vite.config.ts`), asking the API where a post opens.

## Site content at build time

The About page, the FAQ and the intros of Legend Races and PvP Guides are not in this repo. They
are rows the team edits in the API's admin, served by `GET /site-content`. The prerender fetches
that endpoint from the API the bundle was built against (`VITE_API_URL`) and bakes the words into
each document, then embeds the rows a page used in a `<script id="site-content">` block so
hydration matches. A build that cannot reach the API fails on purpose.

`PRERENDER_CONTENT=snapshot` prerenders from the committed `src/content/snapshot.json` instead,
with one sample page of each Encyclopedia kind. CI's build step sets it, and so should most local
builds: without it `npm run build` reads the deployed API named in `.env.production`, which
outranks `.env` and `.env.local`. The snapshot also feeds the tests; `npm run content:pull`
refreshes it from the live API. Drift is harmless, since production never reads it.

A build against the live API also fetches every Encyclopedia page, about 3,080 requests,
which is past the API's per-visitor request limit (backend `calculatorapi/rate_limit.py`).
The deploy build sends `X-Build-Key` from the static site's build-time secret
`PRERENDER_API_KEY` (the API's `RATE_LIMIT_BUILD_KEY`) and goes through. A local build
against the live API needs the same variable in the shell, or `PRERENDER_CONTENT=snapshot`;
without either it would lock your own address out of the site for ten minutes once the
limit is enforced.

## Pages from an older release

The host's edge can keep a page for up to a day (`s-maxage=86400`), and a build's scripts and
stylesheets are named by their content, so an older copy of a page asks for files the new release
doesn't have. The host answers those with 200 and the empty shell, never a 404, and the browser
refuses them: the visitor gets the words with no styles and no code (reported by a visitor on
2026-12-30). Two things guard against it:

- **The build carries the last releases' files** (`scripts/carry-assets.mjs`, the last step of
  `scripts/prerender.mjs`). It asks the live site what it serves and copies what this build
  doesn't have into `dist/assets`, for 7 days after each file was replaced, 1,500 files at most
  (a release replaces about 110).
  The names come from `/asset-history.json`, which every build publishes; a live site without one
  is crawled from its home page. Each release carried adds about 5 MB to a `dist` of about 260 MB.
  It never fails the build: read its lines at the end of the build log.
  `PRERENDER_CONTENT=snapshot` skips it.
- **A page whose own stylesheet or code is gone reloads itself once** (the inline script in
  `index.html`, tested by `stalePageScript.test.ts`), with a throwaway `_fresh` query the edge has no
  copy for, and takes the query off the address before Analytics, the ads or the app read it.

A lazy chunk that fails in an open tab never reloads the page: something half typed could be lost
(see "The update notice" in [ui-conventions.md](ui-conventions.md)). Carrying the files covers those
tabs for the 7 days.
