# Uma Carat Calculator (Web)

**Live at [umacaratcalculator.com](https://umacaratcalculator.com)**, a planner and PvP companion for
Uma Musume Pretty Derby players, with **150,000 visitors in November 2026**. Since its September
2026 launch: over a million visits, 22,000 accounts (93% of them actively planning) holding
26,900 saved plans, and 159 Patreon supporters.

[![CI](https://github.com/charlesmerriman/uma-carat-calculator-web/actions/workflows/ci.yml/badge.svg)](https://github.com/charlesmerriman/uma-carat-calculator-web/actions/workflows/ci.yml)

![The planner in the default Tracen theme: ranks, purchases and current resources at the top, average monthly income, then planned banners with carat estimates, max pulls and the odds of each copy](docs/images/planner.webp)

This is the React frontend. The Django API behind it is
[uma-carat-calculator-api](https://github.com/charlesmerriman/uma-carat-calculator-api).

## What it does

Uma Musume is a gacha game: players save a premium currency (carats) and tickets, then spend
them on limited-time banners. This site tells a player what they will be holding on the day
each banner ends, before they spend rather than after. It has since grown into a companion for
the rest of the game: PvP guides and team tools, an encyclopedia, and a record of what each
player owns and how their races went.

### Plan your pulls

- **The planner.** Enter what you hold and which income applies to your account (ranks, passes,
  events). Pick the banners you want and how many pulls each, and every row shows the carats and
  tickets available by that banner's end, with the odds of getting the card.
- **A forecast chart** of carats and pulls over time, with optional layers.
- **Step-up banners, selector tickets and campaign packs**, each with its own rules, and odds for
  one card or for two at once.
- **Several plans per account.** Keep a plan private, share it by link or as a picture, or post it
  to the **Pull Plan Library**, where other players can vote on it, comment and copy it. A link
  unfurls in Discord and on X with a server-drawn preview of the plan's totals.
- **A timeline** of banners, story events, campaigns, races and Legend Races, with dates predicted
  from the Japanese server's schedule until the global ones are announced.

<table>
<tr>
<td width="50%" align="center" valign="top">
<b>Odds, options and the carat forecast</b><br><br>
<img src="docs/images/planner-forecast.webp" alt="Planned banners with one row open, showing two-card odds for Duramente and Satono Diamond and a note, above the carat forecast chart" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>The Pull Plan Library</b><br><br>
<img src="docs/images/plan-library.webp" alt="The Pull Plan Library: this week's top posted plans, each with its votes, banners, total pulls, views and copies, beside filters for strategy, yearly spend and more" width="100%">
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<b>The timeline</b><br><br>
<img src="docs/images/timeline.webp" alt="The Timeline for December 2026 and January 2027: a running banner with its story event and rewards, the next banner, and a Champions Meeting, with the featured umas and support cards" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>Campaigns, scenarios and race events</b><br><br>
<img src="docs/images/timeline-campaigns.webp" alt="The Timeline in April 2027: a Champions Meeting with its course and carat rewards, the 2.5th Anniversary campaign and the new Project Arc scenario" width="100%">
</td>
</tr>
</table>

### Prepare for PvP

- **Guides** for Champions Meeting and League of Heroes events, written by staff in an on-site
  editor. Players can read and write community guides beside them.
- **A course map** that draws each race's track and shows where a skill can fire on it.
- **My Team**, a team and deck builder beside the guide's picks, and a **Gallery** of posted teams
  with votes, comments and moderation.
- **CM Runs**, a race-by-race log that works out win rates per uma and per day, the carats you earned, and who beat you.
  League of Heroes has its own. Runs are entered by hand, or read from replay files for players who
  already use umadump, a community tool.

<table>
<tr>
<td width="50%" align="center" valign="top">
<b>A PvP guide</b><br><br>
<img src="docs/images/pvp-guide.webp" alt="A League of Heroes guide: the style ranking, recommended stats and team comps, then tiered skills and recommended umas" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>The course map</b><br><br>
<img src="docs/images/pvp-course-map.webp" alt="The course map for League of Heroes 1, Tokyo turf 2,400m, with two skills lit where they fire on the track and the strip, beside the list of skills for the course" width="100%">
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<b>The team planner</b><br><br>
<img src="docs/images/pvp-team.webp" alt="A Champions Meeting team of three umas with their support decks, between the guide's picks and its recommended skills" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>CM Runs</b><br><br>
<img src="docs/images/pvp-runs.webp" alt="CM Runs for the Aquarius Cup: one ticket's five races logged by place, beside the event's win rate by uma, by day and who won the losses" width="100%">
</td>
</tr>
<tr>
<td colspan="2" align="center" valign="top">
<b>The gallery</b><br><br>
<img src="docs/images/pvp-gallery.webp" alt="The team gallery for the Pisces Cup, with one posted team open to show its decks, strategy and comments" width="100%">
</td>
</tr>
</table>

### Run your Team Trials

- **The board** lays out all fifteen runners the way the game does, with the Team Rank and the
  distance to the next one.
- **Match averages**, read from the same tool's match files, give each runner an average score,
  usual finishing place and how often each skill fired.
- **Score check, Train next and a goal lineup** find the weak slots and what to work on, and a
  **weekly log** keeps the scores.

<table>
<tr>
<td width="50%" align="center" valign="top">
<b>The lineup</b><br><br>
<img src="docs/images/team-trials.webp" alt="The Team Trials planner: fifteen umas across Sprint, Mile, Medium, Long and Dirt, with the Team Rank and each runner's match average" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>One race, from its matches</b><br><br>
<img src="docs/images/team-trials-matches.webp" alt="The Team Trials page for the Medium race: each runner's base score, figures from 16 matches and how often each skill fired" width="100%">
</td>
</tr>
</table>

### Look things up

- **An Encyclopedia** with a page for every uma, support card and skill, built from the game's own
  data.
- **The Collection**: the umas, support cards and trained veterans a player owns, typed in or
  imported, and used by the team and run tools.
- **Rankings** of what players plan to pull, what they build for PvP and Team Trials, and what the
  guides recommend.
- **Daily Legend Races**: when each batch of umas joins them.

<table>
<tr>
<td width="50%" align="center" valign="top">
<b>An uma in the Encyclopedia</b><br><br>
<img src="docs/images/encyclopedia-uma.webp" alt="The Encyclopedia page for Kitasan Black (New Year): release dates, aptitudes, stats and her unique, innate, awakening and evolved skills" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>Skills</b><br><br>
<img src="docs/images/encyclopedia-skills.webp" alt="The Encyclopedia's Skills list, filtered to skills on Global, with filters for color and type" width="100%">
</td>
</tr>
<tr>
<td width="50%" align="center" valign="top">
<b>The Collection</b><br><br>
<img src="docs/images/collection.webp" alt="The Collection: trained veterans with their stats and ranks, and one open to show her aptitudes and skills" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>Rankings</b><br><br>
<img src="docs/images/rankings.webp" alt="Rankings for the Pisces Cup: the most built uma, the umas on players' teams and the support cards in their decks" width="100%">
</td>
</tr>
</table>

### Everywhere

- **Fourteen themes**, light and dark, and a colorblind mode. Tracen, the light theme in most of
  these screenshots, is the default for visitors whose device is in light mode.
- **Every page works on a phone**, with its own layout and navigation.
- **Site-wide search** (Ctrl+K), a **notification bell** for comments, confirmed dates and banners
  about to end, and public profile cards.
- **No account needed for the planner.** A guest's plan is kept on their device, and signing in with
  Google, Discord or Patreon moves it to the account.

<table>
<tr>
<td width="50%" align="center" valign="top">
<b>Four of the fourteen themes</b><br><br>
<img src="docs/images/themes.webp" alt="The same planner page in four themes: Dark, Winning Live, Red and Teal" width="100%">
</td>
<td width="50%" align="center" valign="top">
<b>On a phone</b><br><br>
<img src="docs/images/phones.webp" alt="The planner, the Timeline and Team Trials on a phone" width="100%">
</td>
</tr>
</table>

Players, teams, posts and rankings in these screenshots are made up.

## Engineering highlights

- **Prerendered, then hydrated.** Every public route is rendered to its own HTML document at build
  time ([`scripts/prerender.mjs`](scripts/prerender.mjs),
  [`src/entry-server.ts`](src/entry-server.ts)), so search engines and link previews see real
  content from a static host. That includes about 3,000 Encyclopedia pages, each built from the
  API's own data. Render-time code is kept free of `window` and `localStorage` so hydration
  matches.
- **One projection engine.** The API sends every reward as one dated income ledger; the browser
  computes the forecast. Income is a pure function of a banner's end date, all date maths runs in
  UTC ([`utils/utcDates.ts`](src/utils/utcDates.ts)), and the per-banner rows and the summary
  tiles read the same engine ([`useBannerResources`](src/hooks/useBannerResources.ts),
  [`useAverageMonthlyIncome`](src/hooks/useAverageMonthlyIncome.ts)), so two numbers on screen
  can't disagree.
- **Guest-first state.** One provider
  ([`CalculatorProvider`](src/services/CalculatorProvider.tsx)) loads the planner's data in a
  single request. A tab decides once, at load, whether it saves to the device
  ([`guestPlanStore`](src/services/guestPlanStore.ts)) or the server, so a sign-in in another tab
  can never send device data to an account or the other way round.
- **Heavy features load on demand.** The chart library, the guide editor (with drag and drop)
  the gallery and Team Trials are separate chunks a visitor only downloads when they open them.
- **Tested and checked on every push.** About 3,600 Vitest tests across hooks, maths and
  components. CI runs the type check, ESLint, the tests and a production build on every push to
  `develop` and `master`; `npm run check` runs the first three plus [knip](https://knip.dev)
  (dead code) locally.

## Architecture

One site, two repositories, both deployed by DigitalOcean App Platform on every push to
`master`:

- **Web** (this repo): React 19 + TypeScript, built by Vite and served as a static site.
- **API** ([uma-carat-calculator-api](https://github.com/charlesmerriman/uma-carat-calculator-api)): Django 6 and Django REST Framework, on the same domain under `/api`.
- **Data**: managed PostgreSQL, with images on DigitalOcean Spaces behind its CDN.
- **Accounts**: Google, Discord or Patreon OAuth, exchanged for a token. Accounts keep nothing from the provider's profile: no email, name or picture.
- **Content**: banners, events and rewards are entered by hand, in the Django admin or in an Admin Mode on the site itself. The Encyclopedia comes from imported game data.

## Tech stack

| Tool | Used for |
|---|---|
| React 19 + TypeScript | UI and type safety |
| Vite 7 | Dev server, production bundle and the server build used for prerendering |
| Tailwind CSS 4 | Styling |
| TanStack Query | Server state outside the planner: the gallery and Library, the Encyclopedia, the Collection, runs, notifications |
| Recharts | The forecast chart |
| dnd-kit | Drag and drop in the guide editor and team planner |
| Framer Motion | Animation |
| react-router-dom 7 | Routing |
| react-markdown | Guide and admin-written page content |
| Vitest + React Testing Library | Tests (jsdom) |
| ESLint, knip | Linting and dead-code checks |

## Quick start

Requires Node 24 (pinned under `engines` in `package.json`).

```bash
npm install
npm run dev        # http://localhost:5173 against a local API on :8000
npm run check      # type check + lint + knip + tests
```

The API's own setup is in [its README](https://github.com/charlesmerriman/uma-carat-calculator-api#quick-start).
Running against the live API, why the port is pinned, every command, the route list and how
site content reaches the build are in [docs/development.md](docs/development.md).

## Documentation

- [development.md](docs/development.md): local setup, commands, routes and the build
- [resource-projection-logic.md](docs/resource-projection-logic.md): how the forecast is computed, from the income ledger to step-ups, selector tickets and campaign purchases
- [state-and-guest-mode.md](docs/state-and-guest-mode.md): the provider, auto-save, guest mode, plans and the core types
- [ui-conventions.md](docs/ui-conventions.md): dates, styling and themes, prerendering, and how each page is laid out
- [timeline.md](docs/timeline.md): how the Timeline page is built, what changes at which width, and the checks that guard its layout

The data model, endpoints, auth design and income schedule are documented in the
[API repo](https://github.com/charlesmerriman/uma-carat-calculator-api/tree/HEAD/docs).

## About this project

In continuous development since December 2025 and live since September 2026. The resource
model began as [Henry's resource spreadsheet](https://docs.google.com/spreadsheets/d/100t3hnYl5Qm2UR8RtPlH-8Xd9KQbBlxEdXUOIR4d394/),
the community reference built by Daptrius that this site grew out of. The application is my
own work: the projection engine, authentication, admin and deployment.

Visitor figures come from the site's own analytics, not from Google Analytics: bots are filtered
out and each browser session counts once, as of December 21, 2026.

## License

[MIT](LICENSE)
