# Resource Projection Logic

How the calculator turns a user's resources and planned banners into the numbers
on each row. Read this before touching the maths.

One engine, the ledger engine, entered at `hooks/useBannerResources.ts` (the
per-banner rows) and `hooks/useAverageMonthlyIncome.ts` (the "Income & Resources"
tiles). Both read the same ledger, so the rows and the tiles above them cannot
disagree — a user sees both at once, and that agreement is now structural rather
than a rule to remember.

A legacy windowed walk shipped alongside it behind `USE_INCOME_ENGINE_V2` until
2026-08-18, when it was deleted along with the flag and the per-window occurrence
helpers in `utils/incomeCalculationUtils.ts`. The section below is why.

---

## The model

> Build one flat, dated timeline of every reward. Then, for each banner, ask that
> timeline for the **total income from today up to that banner's end date** (or the
> date its row says to count to), and subtract what the banners resolving earlier
> already spent.

The model came from the source spreadsheet, and matching it was why the rewrite
happened.

### Why the walk was replaced

The legacy engine stepped a cursor banner to banner, accruing income into chained
half-open `(prevEnd, thisEnd]` windows. Every income source needed its own
occurrence counter, and every counter had to **tile** — `(a,b] + (b,c] === (a,c]`
— or totals drifted with how many banners the user happened to plan.

Tiling is a property you have to prove separately for each counter and can lose
silently. Losing it was the root cause of a long run of drift bugs against the
sheet: the Daily Carat Pack losing a day per window, misc earnings sawtoothing
0..+1,800, the throughout-carat model wandering between +1,164 and +9,643. Each
was found and fixed individually.

A closed form measured from a fixed anchor has nothing to lose. **Income is now a
pure function of one date per row** (the banner's end, unless the row's "Count to"
names an earlier one). Nothing about the rest of the plan reaches the calculation.

### The consequence worth internalising

Banner order no longer affects income at all. It only decides **who has already
spent** by the time a given banner is reached. So the sheet's "self-join over the
other banner rows" is still implementable as a single forward pass carrying a
running spend total — it just stops carrying income.

---

## Where each piece lives

| Module | Responsibility |
|---|---|
| `backend/calculatorapi/ledger.py` | Builds the flat dated timeline; served as `income_ledger` |
| `utils/utcDates.ts` | `DATEDIF` / `EOMONTH` / `WEEKDAY` / `CEILING` equivalents, in UTC |
| `utils/cumulativeIncome.ts` | One closed form per income source |
| `utils/incomeLedger.ts` | Queries over the ledger (event payouts, race counts) |
| `hooks/useProjectionLedger.ts`, `utils/raceResults.ts` | The ledger the projection reads: skipped races out, logged CM Runs results in (see "Logged Champions Meeting results") |
| `utils/incomeProjection.ts` | `incomeTo(end)`, the campaign credits, the walk order and the date each row is counted to (`countedAt`), shared by the rows and the forecast chart |
| `hooks/useBannerResources.ts` | The engine: income − spend, per banner |
| `utils/projectionAnchor.ts` | Where the projection starts: the clock, or the date the balances are from (see "The date the balances are from") |
| `utils/caratForecast.ts` | The forecast chart's lines: the same `incomeTo` per day, anchored to each row (see "The carat forecast") |
| `utils/uncapCrystals.ts` | Uncap crystals and shards by a date, for the Uncap Crystals panel and the forecast's SR chart |
| `utils/incomeWindows.ts` | Income between two dates, as the difference of two of the engine's answers (the Lab's Ledger, the day view) |
| `utils/dayRewards.ts` | What one UTC day pays, line by line, for the forecast's day view |
| `utils/bannerHelpers.ts` | `applyPullStrategy`, `applyStepUpStrategy`, `allocateReservedCopies` |
| `utils/stepUpLadder.ts` | The step-up cost ladder and its odds, in closed form |
| `utils/paidBanner.ts` | What differs between the three paid banners, and a scout's cost |
| `utils/stampBanner.ts` | A Stamp Banner's cost, and the chance and average cost of finishing it |
| `utils/rateUpRates.ts` | Each rate-up card's per-pull rate on an ordinary banner |
| `utils/probabilityCalculations.ts` | The copy-count distribution both kinds of row show |
| `utils/simulateRow.ts` | One made-up run of any planned row (`rowRun`, `simulateRow`), on the strip's own rates (see "The pull simulator") |
| `utils/pullSimulator.ts` | What one pull can give on an ordinary banner, the rolls, and how a run ends |
| `utils/planRun.ts` | One made-up run of the whole plan, and the table of every way a row can end (see "Simulating the whole plan") |
| `utils/planLuck.ts` | How lucky that run was: its exact place among all the plan's runs |
| `utils/backgroundDailyPulls.ts` | Which banners outside the plan get the daily pull |
| `utils/rowOptions.ts` | `rowSpendSettings`, one row's overrides of the projection settings |
| `utils/selectorTickets.ts` | Which cards a selector ticket can take |
| `utils/hintBooks.ts` | Hint books: every payout ahead, which the panel adds up to a banner's end and the forecast's Hint Books view to each day; and how many can be spent now |
| `utils/incomeWorking.ts` | The working behind each part, for a row's breakdown |

Many of these functions name the spreadsheet cell they came from, and say where ours
knowingly differs. That is history: nothing is checked against the sheet any more.

---

## The pass

```
now   = the live instant      // or the date the balances are from — filters reward instants
today = its midnight UTC      // measures spans

sort banners by (start day, display position)
merge in the background banners (below), after the rows on a shared start day
spent = { free, paid, umaTickets, supportTickets, ssrCrystals } = 0

for each background banner B:                      // only with its switch on
    paid  = max(0, startingPaid + income(B.end).paid - spent.paid)
    spent.paid += min(B.days, floor(paid / 50)) * 50
for each banner:
    E        = the date it is counted to           // its end date, unless count_to says otherwise
    income   = cumulativeIncome(today, now, E)     // absolute, order-independent
    free     = startingFree + income.free - spent.free
    paid     = max(0, startingPaid + income.paid - spent.paid)
    strategy = applyPullStrategy(...)              // OR applyStepUpStrategy on a step-up row
    reserved = allocateReservedCopies(...)         // on a step-up: copies of its step 5 pick
    results[displayIndex] = snapshot(...)
    if B was over before now, or is left out: next // isCharged
    spent += (pre-spend balance − post-spend balance)
```

**The two anchors are not interchangeable.** `today` measures spans, so every
estimate on a given calendar day is identical no matter when the page is opened.
`now` filters reward instants: an event that already opened today has paid out,
and its carats are in the balance the user typed in — counting them again would
double them.

### The date the balances are from

`balances_at` on the stats block ("Balances as of" in Current Resources) moves both anchors to
an instant in the past. `utils/projectionAnchor.ts` is the only reader: `projectionAnchor(stats,
clock)` answers `now`, `today` and `racesFrom`, and `createIncomeProjection`,
`averageMonthlyIncome`, the uncap and hint book panels and the selector planner all ask it. Empty means the
clock, which is everyone until they set one. A date still ahead reads as empty, and one before
2025-06-25 as the end of that day, so nothing that was saved can break the page.

10,000 carats typed on Dec 7, a banner ending Jan 28, the daily login only:

| Opened on | No date | "Balances as of" Dec 7 |
|---|---|---|
| Dec 7 | 15,170 | 15,170 |
| Dec 14 | 14,340 | 15,170 |
| Dec 21 | 13,670 | 15,170 |

- **It is an instant.** "Use now" stores the moment. A picked day stores the END of that day on
  the player's clock, so that day's gifts count as already held.
- **Anything drawn beside the rows takes the rows' own instant**, `BannerProjection.now`, instead
  of reading the clock again: the chart, the row breakdown, the trace, "Passed", the share
  picture's date. Asking `projectionAnchor` again with it gives the same answer.
- **Races have their own lower bound, `racesFrom`.** With no date it is `today`: a CM paid at
  15:00 still counts for a balance typed at 18:00, and the next day puts that right. A set date
  never moves on, so there it is the exact instant.
- **A banner that was over before the date costs nothing** (`isCharged`, `endedBefore`): its pulls
  are already out of the balance. Its row reads "Passed" by the same test, and it is not on the
  chart. The banner's own end decides, never its "Count to" date. 200 pulls on a banner that
  ended Dec 10, seen Dec 22:

  | Balances as of | That row | Later rows |
  |---|---|---|
  | no date, or Dec 14 | "Passed" | untouched |
  | Dec 7 | an ordinary row | 30,000 lower |

  So the banner menus (a row's, a new row's, the uncap and hint book estimates') offer what had not ended by the
  date: that Dec 10 banner can be picked with Dec 7 set, and not without a date.

- **Balances, "Pulled so far" and "Free pulls left" have to be from one day.** Changing any of
  them under a set date shows a "Set to today" button (`BalanceDate.tsx`), with the date written
  beside it except in Current Resources, whose own box is right above; nothing
  moves by itself. "Update to today" counts from the set date and names it.
- **The clock still answers what is about the world**: which banners are running, the Timeline
  and its "Taking part" switch, a picture's file name.
- **It is private to its owner.** Community posts never carry it and a copy to someone else drops
  it, so a posted income (`PostedIncome`) and the Lab's sample project from now.

`balancesAt.test.ts` holds the worked numbers.

**Ordering.** Keyed on the banner's start day, which is the sheet's `AH44`. The
sheet implements the tiebreak by nudging duplicate start dates forward a day
each; sorting by `(start day, display position)` is the same ordering without the
artifact that a nudged banner can collide with one genuinely starting the next
day.

**Results are written to each banner's display slot**, so `bannerResources[i]`
always belongs to `userPlannedBannerData[i]` regardless of pass order.

### Daily pulls on banners outside the plan

Two projection-settings switches (`carat-calculator/ProjectionSettings.tsx`, the last row of
the Income & Resources panel), both **off** by default: `daily_pulls_other_uma_banners`
and `daily_pulls_other_support_banners` (owner, 2026-10-19). They are for a whale
who takes the 50-paid-carat daily pull on every banner, wanted or not.
`utils/backgroundDailyPulls.ts` picks the **background banners**; the pass charges them.

- **Which banners:** every catalogue banner of a switched-on kind with no
  *counted* row on it. An excluded row does not count, so its banner gets the
  background pull (it no longer spends through Discounted Paid Pulls). A counted
  row's own daily pull stays with Discounted Paid Pulls and the row's options, so
  the two never overlap. Every banner has its own daily pull, so two uma banners
  running at once are two pulls a day. Step-ups have none.
- **How many days:** from **today** (not the banner's start, unlike a planned row:
  the paid balance typed in already reflects the days gone) to the end of the
  plan's farthest counted banner, clipped to the banner's own window.
- **How much:** `min(days, paid available / 50)`, paid carats only. A background
  banner never makes a debt; it takes fewer pulls when paid carats run low.
- **Order:** by start day with the rows; on a shared start day the plan's rows
  are charged first.
- **On the chart:** `useBannerProjection` returns them as `backgroundSpends`, each
  with an `at`: its end, or the end of the first row charged after it if that is
  earlier. The chart drops the paid layer there. Drawing it later would count it
  twice, because that row's dot already has it taken off.

Worked example (1,000 paid carats, no paid income, one planned uma banner X on
days 20 to 30, uma switch on):

| Days | Banner | Pulls | Paid left |
|---|---|---|---|
| 0 to 9 | uma A (no row) | 10 | 500 |
| 10 to 19 | uma C (no row) | 10 | 0 |
| 20 to 30 | X (planned) | its discount pulls find 0 | 0 |
| 31+ | uma F | past the horizon | 0 |

---

## Income sources

Each is a closed form from `today` to the banner's end date `E`.

| Source | Rule | Sheet |
|---|---|---|
| Daily quests + weekly login | `CEILING(days × (base + weekly/7), 10)` — a **blended** rate | `AN42` |
| Team Trials | Complete weeks since the Monday of the current week | `AO42` |
| Club Rank | Complete months since the 1st of the current month | `AP42` |
| Training Pass | Complete months since today or the launch, whichever is later; carats either/or, tickets base + bonus, SSR shard paid-tier only | `AQ42`/`BA42`/`BH42` (the shard is ours — the sheet has no cell for it) |
| Daily Carat Pack | Daily drip (free) + a lump per cycle (paid) | `AR42`/`AZ42` |
| Champions Meeting / LoH | Each payout day inside the window, at the user's rank and the event's number (see "The ledger") | `AS42`/`AT42` |
| 50-day login + Valentine's + White Day | Completed cycles, plus each gift the window reaches | `AU42` |
| Misc earnings | Daily drip after a ramp-in; **monthly** figure ÷ 30, rounded down (the player's own `custom_misc_earnings_monthly` when set, else the constant; `miscEarningsMonthly`). None of it is careers | `AV42` |
| Careers | Each daily reset (15:00 UTC) × what a day of that kind comes to; can be negative; only with the switch on (see "Careers") | none, ours |
| Monthly shop tickets | Complete months since this month's restock day (the 2nd) × the tickets bought a month; only with the switch on | `BG42` |
| Event rewards | Each event payout with `now ≤ instant ≤ E`; tickets and shards at the event's start | `AL42`/`AL43` (ours pays by the day; see "Event payouts") |
| Campaign purchases | Paid carats (plus free carats for the webstore bonus), credited at the product's `opens_at` (the campaign's **main part** unless an editor says otherwise) | `AM42`/`AY42` |

**The daily rate is blended, not day-by-day.** The legacy engine walked each day
and added the bonus on specific weekdays, phased off `today`. Same long-run rate,
but a different figure for any given banner — and it made every estimate depend
on which weekday the user opened the page.

**Complete months, not month boundaries crossed.** `DATEDIF(a, b, "M")` only
completes a month when the day-of-month comes round again: Jan 31 → Feb 28 is
**0**. Measuring from the 1st is what makes that agree with the old
boundary-crossing count.

**Everything is UTC.** The legacy engine mixed local (`startOfDay`,
`eachDayOfInterval`) with UTC (the throughout curve only). The sheet is UTC
throughout — its anchor cell is literally labelled "Today's Date UTC" — and a
local reading makes estimates depend on the viewer's timezone.

### Careers

What a player's daily training runs spend on TP refills and win in races:
`utils/careerExpenses.ts`, whose header works one day out line by line. The settings are the
player's (`careers_per_day`, `races_per_career`, `rerolls_per_day`, `reroll_pack`, and the
`daily_carat` switch), the prices and odds are constants, and `career_periods` in the payload says when
a career costs half the TP (or a third), when races pay more, and what changes for good. The TP that comes back by itself, 144 a day, is used up before any carat is spent.
"Races per career" is the total the game shows at the end of a career, so the debut, which never pays,
is taken off it.

A banner ending Feb 10, from balances typed on Dec 27 at 18:00 UTC, for a player with 8 careers
a day, 12 races each and 8 rerolls:

| Resets | Days | Kind of day | A day | Carats |
|---|---|---|---|---|
| Dec 28 to Jan 6 | 10 | half TP, double rewards | -28 | -280 |
| Jan 7 to Jan 18 | 12 | ordinary | -90 | -1,080 |
| Jan 19 to Feb 7 | 20 | half TP | -50 | -1,000 |
| Feb 8 to Feb 10 | 3 | ordinary | -90 | -270 |
| **The row** | **45** | | | **-2,630** |

Two changes start on a predicted day and never end (`end: null`): the Reroll Pack, and the Daily Carat
Pack's extra step on race carats. A banner ending Mar 20, 2028, from balances typed on Dec 10, 2027, for a player with 8 careers, 12 races, 8 rerolls and both packs:

| Resets | Days | Kind of day | A day | Carats |
|---|---|---|---|---|
| Dec 11 to Dec 17 | 7 | ordinary | -90 | -630 |
| Dec 18 to Mar 11 | 85 | the Reroll Pack: rerolls are free | -10 | -850 |
| Mar 12 to Mar 20 | 9 | and race carats doubled | +12 | +108 |
| **The row** | **101** | | | **-1,372** |

- **A change counts from its day, never before.**
- **Rerolls are typed per day**, and one per career is the most that counts. `careerSettings()` caps
  them where they are read and the saved number stays, so careers lowered and raised again find it.
  12 careers with 5 rerolls spend 122 carats on an ordinary day; with none, 72.
- **Settings kept on a device from when the box asked per career** (a guest's plan, the Lab's sample)
  are read through `storedRerollsPerDay()`: 1 or more per career is one in every career, the same price.
- **It is the one source that can lower a balance as the date moves on.** The answer still depends
  on the date alone. Free carats only: a balance below zero is already a deficit the pull rules know.
- **`careerSettings()` is the one test for "does this player count careers"**: the switch on and at
  least one a day.
- **Each kind of day is rounded once**, on all its days together (`wholeCarats`), here and in Admin
  mode's working.
- **Open to everyone, guests included.** Every reader passes `careerPeriods` on as the provider hands
  it out; `careerSettings()` answers "none" for a null, which means the stats are somebody else's.
- **A post's income leaves it out** (`PostedIncome` passes null): the reader's own careers would land
  in the author's figures.
- **Its days are the game's, so it can count one more than "Daily carats" beside it.** Daily carats,
  like every recurring source from the sheet, counts UTC calendar dates: opened on Dec 27, a banner
  ending Jan 20 at 21:59 is 24 days away at any hour. Careers counts resets: opened at 07:28, before
  today's reset at 15:00, there are 25 of them left (Dec 27 to Jan 20); opened at 15:01, 24. So the
  two agree after the reset and differ by one before it.

---

## The ledger

A flat, date-sorted row per reward instant, built server-side from the event rows
(`StoryEvent` with `in_income` on), `ChampionsMeeting` and `LeagueOfHeroes`. See
`backend/docs/api-reference.md` (`IncomeLedgerRow`) for the field-by-field contract. These
things matter here:

- **An event row may pay over several days.** `day_carats[i]` lands at `payouts[i]`, and
  `eventCaratsInWindow` counts the days with `now <= instant <= E`, so a banner ending two
  days into a four-day story event gets two days. Tickets and shards come at `date`. The
  Uncap Crystals panel reads its event shards from the same ledger rows
  (`utils/uncapCrystals.ts`), so it can't disagree with the banner rows. See "Event payouts" below.
- **The projection looks events up, it doesn't add them up again.** `eventRewardsByDate` puts every
  event payment in date order with a running total, once per projection, because the chart asks for up
  to 400 dates on each key press. `cumulativeEventRewards` is the same rule as a plain walk (the
  average tiles use it), and `eventRewardsByDate.test.ts` holds the two equal on every date.

- **`date` is when the reward lands** — an event's start; a race event's **end,
  less that kind's lead time**. A Champions Meeting or League of Heroes pays out at the
  daily reset a day before its window closes (22:00:00, the end less 23:59:59), so its row
  is a day ahead of the end date the Timeline shows (LoH since 2026-10-29).
  The offset lives server-side (`RACE_REWARD_LEAD_TIME`) so nothing on the client
  re-derives it. The client gate is `today <= instant <= E` on each payout, the same instant
  comparison every row kind gets; the sheet's `< E + 1 day` is deliberately NOT
  ported, because the sheet dates race rows at their listed end and that extra day
  is its stand-in for the lead time. With both applied, a CM ending the day after a
  banner was credited to that banner a minute before its rewards existed.
- **Race rows carry no amounts.** They are indicators; what a placement pays
  depends on the user's rank, which only the client knows, and on the event's
  number: the game raised payouts at CM 30 and LoH 6, and LoH 1 paid Platinum 2-4
  less. Each CM / LoH rank carries `rewards` ("from event #N on, pays X"), and
  `raceRewardAmount` (`utils/incomeLedger.ts`) pays the row with the largest
  `from_event_number` at or below the row's `event_number`, else the rank's own
  `income_amount`. Carats only; tickets and shards are per rank. The rank picker's
  badge shows the range over the events still ahead (`upcomingRaceRewardRange`).
  This replaced `RACE_RANK_CAPS` (2026-10-21). → backend
  `docs/income-calculation.md` ("Rewards that change with the event number")
- **A race event pays day by day** (2026-10-22). Each race row carries `payouts` (5 instants
  for a CM, 8 for an LoH, the last equal to `date`), and `raceDayAmounts` splits the event's
  carats across them: the era row's `day_amounts`, else the rank's split scaled to the era's
  total (rounded to tens, the remainder on the last day), else everything on the last day.
  `cumulativeRaceRewards` sums the days inside the window, so a banner ending mid-LoH gets the
  days already paid. Tickets and shards come at the row's `tickets_at` / `shards_at` (a CM's
  with the finals, an LoH's shards on day 3 and tickets on day 4), the last day when absent.
  → backend `docs/income-calculation.md` ("Rewards paid day by day")
- **A skipped race event is removed from the ledger, once, upstream of every
  consumer.** The player turns "Taking part" off on the Timeline card; that writes
  `skipped_race_events` on the stats block (`{champions_meeting: [ids],
  league_of_heroes: [ids]}`), and `CalculatorProvider` exposes `incomeLedger` with
  those rows already gone (`withoutSkippedRaces`, `utils/raceParticipation.ts`).
  The planner rows, the income tiles and the uncap panel therefore can't disagree
  about a skip, and no engine function knows skips exist. `fullIncomeLedger` keeps
  every row as served, for the Timeline switch (it must find a skipped event to offer
  it back) and for someone else's income (`PostedIncome`); never project the player's own from it. The switch is drawn only while the row's date is
  `>= today` by the clock (`racePayoutAhead`), the projection's own bound unless a balance date
  is set.
- **No row is filtered by "today" server-side.** The ledger is a set of dated
  facts; the projection applies its window client-side (`now ≤ instant ≤ E` for event
  payouts, `racesFrom ≤ instant ≤ E` for race payouts) so the whole calculation shares one anchor.

### Logged Champions Meeting results

A player who logs a meeting in CM Runs has its real carats counted in place of the finish they picked
(`utils/raceResults.ts`, 2026-12-27). **A logged result changes the amount of a payout the ledger
already lists. It never adds one, and never changes which payouts count.** Each payout is dated at the
reset that opens its day, before that day's tickets can be raced, so a day is either in the typed
balance or after it, never both. Balances from Dec 19, 12:00 UTC, "Champion" picked:

| Payout | Pays at | Typical | Logged | Counts |
|---|---|---|---|---|
| Day 1 | Dec 18, 22:00 | 130 | 120 | 0, it's in the balance |
| Day 2 | Dec 19, 22:00 | 130 | 120 | 120 |
| Day 3 | Dec 20, 22:00 | 270 | 295 | 295 |
| Day 4 | Dec 21, 22:00 | 270 | one ticket missing | 270 |
| Finals | Dec 23, 22:00 | 2,500, 5 + 5 tickets | 1,800, 4 + 4 tickets | 1,800, 4 + 4 tickets |
| Total | | 3,170 | | 2,485 (685 and no tickets with the Finals missed) |

- **One place**: `hooks/useProjectionLedger.ts`, which `CalculatorProvider` calls once, puts
  `logged_carats` and `logged_tickets` on the row after the skips are taken out. `incomeLedger` is that
  ledger, so the rows, tiles, chart, breakdown and the Timeline's panel all follow. They are read by
  `racePayoutCarats` and `raceTickets` in `utils/incomeLedger.ts` alone.
- **null is "not known"** and counts the typical amount; 0 is an amount. With no finish picked, a
  logged payout still counts and the rest are 0.
- **Whose**: the signed-in player's, on their main resources. Not on a plan with separate resources
  (another game account), an event they skip, or a meeting that hasn't started.
- **"Your max" on a shared or posted plan counts the reader's own** (`PlanRows` reads `incomeLedger`),
  so it is what the row says once copied, and the page makes no request the calculator wouldn't. The
  author's never reach the page: nothing served carries them.
- **Never in someone else's income**: `PostedIncome` reads `fullIncomeLedger`, the ledger as served, at
  the finish the author posted. So does the Lab's sample.
- **Asked for only when it matters**: while a started meeting still pays after the balance date, which
  is no request on most days. Until the answer comes, and if it fails, typical amounts count. A save in
  CM Runs is written into the cached answer (`updateHistory`), with no request of its own.
- With no balance date, only a missed Finals and a day just opened can move a figure: every other
  logged day is already behind today.
- Any test that renders `CalculatorProvider` needs `TestQueryProvider`.

### Event payouts

Each event pays on the days the game pays it, and the backend dates every payout
(`reward_schedule.py`), so the client only counts. The full rule and its worked table are
in `notes/carat-data-sheet-plan.md` ("The income rule"); in short:

- Day 1, at the event's start, pays `first_day_carats` plus the first share of the rest,
  and every ticket and shard.
- Days 2 to `payout_days` pay one share each, at the start's time of day or at the 15:00
  UTC reset (`later_days_at`). Shares are whole numbers that add up exactly (2,160 over 4
  days is 540 a day).
- A Legend Race event pays each race's carats and shards at that race's start.
- A payout counts toward a banner when `now <= instant <= E`. Only the banner's end is
  read, so income stays a pure function of `E`, and a banner that overlaps an event is
  credited the days already paid by its end.

Worked example: a story event paying 540 a day for 4 days, starting Monday 22:00. A banner
ending Wednesday 21:59 gets Monday's and Tuesday's 540 (1,080); one ending Saturday gets all
2,160; a banner that ended before Monday gets none.

> This replaced the "throughout" curve on 2026-12-02: `GameEvent` held one carat pool per
> banner window, front-loaded by an exponential-plus-linear decay curve evaluated once from
> today. Its four constants and `game_event_end_buffer_days` went with it.

---

## Constants

Every tunable number comes from `GET /calculator-data`'s `calculation_constants`
key, editable in Django admin under **Configuration → Calculation constants**.
The engine takes them **as a parameter** — importing them at module scope would
freeze them at build time, defeating the point.

`DEFAULT_CONSTANTS` in `constants/gameConstants.ts` is the fallback when the key
is absent (fresh database, older API, a deploy where the two sides are briefly
out of step). The provider overlays server values on top of it, so a constant the
API doesn't know about yet keeps its default rather than arriving `undefined` and
turning every downstream total into `NaN`.

Two shape differences between the wire format and the legacy constants, handled
at the boundary: months are **1-indexed** (as a human editing the admin page
expects, not `Date.getMonth()`'s 0-indexed), and misc earnings is a **monthly**
figure dripped as `floor(monthly / 30)`.

---

## Invariants

- **A banner's income depends on one date**: its end, or the date the row is counted to.
  Never its position, or how many other banners are planned. This replaces the legacy engine's "banner count
  invariance" and is strictly stronger.
- **Free and paid carats are tracked separately.** Paid is floored at 0; free
  absorbs any shortfall and goes negative, which is what the row's red state
  reads. Only paid carats fund discounted pulls.
- **Overplanning is reported, not clamped** — the debt cascades to later banners.
- **Uma tickets only offset uma pulls; support tickets only support pulls.** No
  cross-substitution.
- **`spend_tickets_on_banners` off means tickets fund nothing.** `applyPullStrategy`
  zeroes the matching tickets once, so the spend, `maxPossiblePulls` and the
  breakdown all agree; the balances still accrue and show on every row. The hook
  reads it as `!== false`, so an API without the field behaves as "on".
- **Row options override the projection settings for one row, through `rowSpendSettings`**
  (`utils/rowOptions.ts`, the only reader). `tickets_to_use` is a ceiling passed as
  `ticketLimit`: it caps the spend AND `maxPossiblePulls`, and a number on the row
  wins over `spend_tickets_on_banners` (owner's call, 2026-10-16), so 0 holds every
  ticket back on that row and 5 spends up to 5 with the switch off. `paid_carat_use`
  replaces both paid toggles (`none` / `discount` / `all`). `daily_pulls_to_use` caps
  the daily paid pulls the same way: the engine passes `min(days in the window, limit)`
  as `discountDays`, and a number wins over the global Discounted Paid Pulls switch, but
  not over the row's own `none`. `free_pulls_left` lowers the banner's free pulls to what
  the player still has, through `countedFreePulls` (`min(left, the banner's own)`, less on a row
  counted to its start, below), which both the engine and `bannerRowFigures` read. For both, null is "all" and 0 is "none". **Neither
  ever recounts itself.** "Update to today" on a live banner sets both to what is left at
  the moment it is pressed (or at the balance date, when one is set), today's counted as used (`utils/freePulls.ts`: 20 or more free
  pulls come 10 a day, fewer come 1 a day; the first batch with the banner, the rest at
  each 15:00 UTC reset). It leaves the daily number alone on a row that uses no daily paid
  pulls, since a number there would switch them on, and never raises a limit the player
  typed. A row with
  `excluded_from_projection` still gets its result computed (it shows what it would
  cost), but the walk `continue`s before banking its spend, so later rows see the
  balances as if it were not planned. `pulls_already_made` never reaches the spend:
  it only moves the 200-pull counter, through `pityExchanges(pulls, priorPulls)`, so
  the odds strip, the two-card pot and `getPullCountStatus` all count the banner's
  whole counter. An exchange earned before the plan is still pending and counts (350
  made, 250 to go is three exchanges); someone who has used one leaves out its 200. The
  field reads "Pulled so far", and changing it moves `number_of_pulls` the other way in the
  same update, so made + planned stands: 350 + 250 becomes 380 + 220 (`withPulledSoFar`).
  The total is held from when the player enters the field, because a half-typed 3800 leaves
  0 planned and nothing to work it out from. The box's pad goes through the same held total, so
  taps past it and back are one visit to the field. Past the total, planned is 0 and the total
  grows. Changing # Pulls moves nothing else, and switching the row to another banner sets
  the made pulls back to 0 with # Pulls as typed. A row left out of the projection follows
  the same rule; a step-up has no such field. The "Set pulls" shortcuts (`pullsToNextExchange`, `pullsForChance`)
  are built from the same odds the strip shows, so they cannot disagree with it.
- **"Count to" picks the date a row's balances are read on** (`count_to`: null is the
  banner's end, `start`, or `free_pulls`, the last hand-out of its free pulls by
  `lastFreePullsAt`). `plannedCountDate` turns the choice into a date; a step-up, or a
  banner with no free pulls, asked for `free_pulls` reads as its end. The walk entry then
  carries two dates (`WalkEntry.counted`), read only through their helpers:
  - `countedAt(entry)`, where balances are measured: the row's `incomeTo`, the chart's dot
    and drop, the row breakdown and its trace, and the back-pass that dates a background
    banner's spend. It is held to `now` at the earliest, so a live banner counted to its
    start shows what the player holds now, or held on the balance date.
  - `dailyPullsUntil(entry)`, the chosen date itself, which ends the automatic daily paid
    pulls: one if the start has passed. A number in `daily_pulls_to_use` wins over the
    date, capped by the banner's whole window as ever.

  **Counted to its start, a row counts only the free pulls out by then** (`countedFreePulls`,
  2026-12-28): what is left on the row, less what is still to come at the instant its balances
  are measured at. The end and `free_pulls` count every one that is left.

  | 120 free, 10 a day, counted to Start | Left | Still to come | Counted |
  |---|---|---|---|
  | Not open yet | 120 | 110 | 10 |
  | Day 5, nothing used | 120 | 70 | 50 |
  | Day 5, today's not used yet | 80 | 70 | 10 |
  | Day 5, today's used | 70 | 70 | 0 |

  So 200 pulls planned for day one are 190 to pay for. Every reader takes this one number: the
  max, the spend, the tickets, the ten-pulls the odds read, the first box, the chart. The
  "Free pulls left" box shows and saves what the player has left, whatever the row counts to.

  **The date moves what a row HAS and which free pulls it counts, never when it is charged.** The
  sort, the background banners' horizon, `bannerHasEnded` and the paid sources keep the banner's
  real dates. So switching a row to its start lowers that row and leaves the later rows' income
  alone; a later row moves only by what the switched row pays for: the free pulls it no longer
  counts, less the daily paid pulls it no longer makes. "Update
  to today" fills the daily paid pulls with the days left up to the chosen date.
  `countTo.test.ts` and `startFreePulls.test.ts` hold the worked numbers.
- **Monthly shop tickets have a default and a cap, and they are two constants.**
  `monthly_shop_*_tickets` (4) is what an untouched account is assumed to buy;
  `monthly_shop_*_tickets_max` (9) only caps a player's own count
  (`shop_*_tickets_bought`, null = the default). Both hooks pass the counts to
  `cumulativeMonthlyShopTickets`, which resolves and clamps them at the read.
- **A campaign's paid carats credit when the product goes on sale, not at its opening.** An
  anniversary spends its Part 1 announcing itself with login rewards; the packs
  go on sale with the anniversary proper, which is Part 2 and about ten days
  later. `main_start_date` on the wire carries that instant, and `start_date` /
  `end_date` remain the campaign's whole window. Only `anniversary` campaigns
  have a run-up — for every other kind the backend resolves the two to the same
  instant. One product can open later still (an anniversary's 1500 Carat Pack, with
  Part 3), so the engine reads the product's `opens_at` first, then
  `main_start_date ?? start_date`.
- **The webstore bonus is FREE carats, not paid.** A pack's own carats are paid —
  they were bought. The extra the webstore adds on top (`webstore_multiplier`,
  1.1x or 1.2x) is granted as free currency, so it never enlarges the paid
  balance a step-up or a discounted pull may spend. Both the Selectors totals and
  the projection go through `purchaseCarats()` in
  `utils/campaignPurchases.ts`; never re-multiply at a call site.
- **Selector tickets are banked up front**, outside the pass, and never fund a
  pull. A selector isn't spent at a banner — it takes a card from the back
  catalogue, which stays available after its banner ends. What constrains it is
  its **cutoff**, which is calendar-independent. They are a bucketed pool
  (`{ jpCutoff, targetCardId, count }[]`), not a scalar: two tickets with
  different cutoffs, or different picks, are different resources. Spending takes
  picked tickets first, then the *weakest qualifying* cutoff within each group.
- **A purchase stops counting at the instant its carats arrive** (`purchaseCreditAt`, `purchaseStillPays`, `utils/campaignPurchases.ts`): from
  then on they are in the balance the player typed. The Selectors page reads those two functions for its "Carats not counted" on a
  ticked line (`PlannedProduct.isPaidOut`), so the page and the rows change at one instant. An anniversary's packs stop one by one, the
  1500 pack last. The line's selector ticket still counts. `purchasePaidOut.test.tsx` holds the two together.
- **A purchased selector pays only for the card picked for it.** The pick is
  `UserPlannedPurchase.target_uma` / `target_support`, set on the Selectors page,
  and rides on the bucket as `targetCardId`. Such a ticket funds a reserved copy
  only on a banner whose selectable featured cards include that id, and the
  cutoff is re-checked against that card's own `first_jp_date` at spend time (an
  admin can edit a cutoff or a release date after the pick was saved). When the
  card is on several planned banners, the earliest one that reserves a copy takes
  the ticket, which is just the date-order pass. A purchased selector with **no
  pick funds nothing** and never enters the pool; the engine reports it per row
  as `unpickedSelectorTickets` so `BannerRow` can explain the red field. Tickets
  the account already **owns** (`uma_selector_ticket` / `support_selector_ticket`)
  have no pick anywhere and keep `targetCardId: null`, the rule below. A pick
  does NOT reserve a copy by itself: `reserved_copies` stays a plan choice typed
  on the row, the pick stays an account fact.
- **An unpicked (owned) selector only has to reach ONE card on a banner.** The
  engine derives `oldestFeaturedJpDate`; gating on the newest let a single
  recent unit make a whole multi-uma banner read as unfundable.
- **Barred umas are filtered out BEFORE that date is taken.** An uma flagged
  `is_time_limited`, or not `is_three_star`, can never be taken by a selector at
  any cutoff, so it must not set the bar for one — otherwise a banner whose only
  old featured unit is time-limited reads as fundable off a card no selector can
  grant. Filtering rather than blocking keeps the ONE-card rule intact: barred
  units sit alongside ordinary ones and the siblings still qualify the banner.
  Go through `isCardSelectable` (`utils/selectorTickets.ts`), which mirrors the
  backend's `eligibility.is_intrinsically_selectable`. The same check keeps SR and R
  support cards out (`rarity` below 3).
- **`selectorsBarred` is a separate input to `allocateReservedCopies`, and has
  to be.** `oldestFeaturedJpDate` cannot carry "nothing here is takeable":
  an unrestricted (`null`-cutoff) ticket short-circuits `isCardEligible` before
  it reads the date, so a `null` date still funds. Null there means "no dated
  card", which an unrestricted ticket is right to ignore; `selectorsBarred`
  means "no card a selector could take at all", which it must not. A banner with
  an EMPTY featured list is not barred — that is a data gap, and unknowns here
  neither qualify a banner nor block one.
- **A step-up spends paid carats and nothing else** — never free carats, never
  tickets, never free pulls. Its deficit stays on the paid balance (floored at 0
  for display on the next row, the sheet's `MAX(0, N43)`) rather than becoming a
  free-carat debt, because there is no free-carat route to pay it.
- **A step-up's step count clamps at `banner_count * 5` for both cost and odds.**
  Affordability does not clamp it — see the asymmetry above.
- **Reserved copies change the odds, not the pull maths.** Selectors first, then
  SSR crystals; uma banners can only use selectors (no ★3 crystal in this data
  model). Over-reserving is reported via `reservedFunding.unfunded`.

## Odds on an ordinary banner

The six-cell strip (None … MLB, or 1x … 5x for umas) is a binomial over the planned
pulls at the chased card's rate, with one guaranteed copy per 200 pulls (the pity
exchange, counting pulls already made: `floor((made + planned) / 200)`), any funded
reserved copies and any copies already owned stacked on top (`shiftDistribution`). The
strip's hover title names all three (`oddsIncludes`).

**The rate is per card, not a flat 0.75%.** `utils/rateUpRates.ts` applies the game's
rule, read off the global client's own gacha table:

```
rate = min(rate_up_rate_N, rate_up_pool_N / rate-up cards of rarity N on the banner)
```

| Banner | Rate per card |
|---|---|
| 1 or 2 ★3/SSR rate-ups (almost every banner) | 0.75% |
| 9 ★3 rate-ups (the launch uma banner) | 0.333% (3% ÷ 9) |
| 20 SSR rate-ups (Launch Support) | 0.15% (3% ÷ 20) |
| A ★2 rate-up | 2.25%, against the ★2 pool, beside any ★3's 0.75% |
| "10 Select 2" | 0.75% for each of the 2 picks (`rate_up_picks` splits the SSR pool by picks) |
| SR and R support cards | their own pair, `support_rate_up_*`: 1 SR 2.25%, 2 SRs 1.5% each, 4 SRs 0.75%; 1 R 3.75%, 3 Rs 1.67% each |

An editor's `rate_overrides` entry wins over the rule (the 2025-07-16 anime-collab doubles
were 0.5% each). All the numbers are `calculation_constants`, passed in like every other
constant; `calculateCopyDistribution(pulls, rate)` takes the rate as a parameter for the
same reason. Which card the strip is about is `primaryRateUpCard`: the first card of the
banner's highest rarity, so a ★3 + ★2 banner shows the ★3.
A support banner's cards for the odds are `allRateUps(banner)` (`utils/bannerHelpers.ts`):
its SSRs (`support_cards`) and its SR and R rate-ups (`other_rate_ups`), whatever the
Timeline does with them. The ★2 and ★1 SUPPORT cards read `support_rate_up_*`, never the uma
pair (a ★1 uma is 10%, an R card 3.75%). The row's picker lists them under SSR, SR and R
headings.
Background, sources and the admin side: `backend/docs/data-model.md` ("Rate-up rates").

### A ten-pull's last pull

The 10th pull of a ten-pull is ★2 / SR or better, so it has its own chances
(`RateUpCard.lastPullRate`): an SSR keeps its 0.75%, an R gets nothing, and a featured SR
takes its usual share of the other 97%:

```
2.25% ÷ 18% (every SR together, total_rate_2) × 97% = 12.125%
```

Worked out from that ratio. No SR was featured on 2026-12-27, so it has not been read off
the game's own rates screen. ★2 umas follow the same rule (three coming banners feature only
a ★2, so their strip is about one).

**Only a ten-pull paid with carats has one** (the team, 2026-12-27), so the engine counts them
from what pays for the row's pulls (`applyPullStrategy`, `BannerResources.tenPulls`):

| Pulls | Ten-pulls |
|---|---|
| On carats at full price | every whole ten. Assumed: a row doesn't say how it is pulled |
| Tickets | none, ten used at once included |
| The daily paid pull | none |
| Free | none: nobody has checked whether the free ten a day has the guarantee |

Example: 100 pulls, 13 on tickets, are 87 on carats: eight ten-pulls and 20 other pulls, an 18.7%
chance of a featured SR's MLB where ten ten-pulls give 22.2%.

| One featured SR, all on carats | 10 pulls | 50 | 100 | 200 |
|---|---|---|---|---|
| At least one copy | 28.4% | 81.2% | 96.5% | 100% |
| MLB | 0.0% | 2.1% | 22.2% | 89.4% |
| MLB if every pull were 2.25% | 0.0% | 0.5% | 7.6% | 66.1% |

`pullGroups` splits the pulls into the two chances, the way a step-up's are split. An SSR's
last pull is no different, so its odds stay one plain binomial (`lastPull.test.ts` pins them to
the last digit). "2.25%" beside a card's name is the chance on an ordinary pull.

### Copies already owned

Every rate-up card has a stepper in the odds panel ("Own 1LB", in the strip's own words):
the copies the player already has, 0 to MLB. On a banner with one rate-up card it is the
panel's only control. `hooks/useOwnedCopies.ts` answers for all rows, called once by
`CaratCalculator`.

- **A support card starts at its Collection row**: `limit_break + 1 + spare_copies`, at most
  5 (`cardCopies`). Guests, umas (the Collection holds no copy count for one) and plans with
  separate resources (another game account) start at 0.
- **A change lasts until a reload and is never saved** (`services/ownedCopiesStore.ts`): the
  Collection is the one place that says what an account owns. The change is per card, so a
  rerun further down the plan reads it too, and it gives way when the Collection's own
  number changes.
- **The Collection is fetched only when a row needs it**: signed in, a plan on the account's
  own resources, and at least one support banner with rate-up cards.
- Step-up rows don't count owned copies: they reach theirs through the ladder.

350 pulls made and 250 to go at 0.75%, chance of MLB: 56.0% owning none, 84.8% owning one,
100% owning two.

### Two-card odds

On a banner with more than one rate-up card, the strip's top line names the card it is
about ("Odds for Kitasan Black") and opens a picker under the row: which card the odds are
for, and a checkbox to **also show** a second card. Both choices are plan choices saved on
the row (`primary_card`, `second_card`; card ids, resolved by `oddsCards()`, which ignores
an id the banner no longer features).

With a second card on, the strip answers the question a double rate-up raises: *if I get
A, how many of B do I get?* Each cell is the **joint** chance of A at its target and B at
that level (`twoCardDistribution`), so the six cells add up to A's own chance of reaching
the target, not 100%. The cells are labelled with A's target in front ("MLB & 1LB",
"1x & 2x").

The target is the row's `primary_target` when set, chosen from a five-segment toggle in
the picker, greyed out until "also show" is ticked: one copy up to all five, in the
strip's own words (1x..5x on an uma banner, 0LB..MLB on a support banner). Unset,
`oddsTarget()` defaults it to **MLB for a support card and 1x for an uma**, since an uma's
extra copies are worth far less than a support's limit breaks. `oddsTargetChoices()` is
the list the toggle offers. Four things set the maths apart from two one-card strips:

- **The cards share pulls.** A pull gives A, or B, or neither, so the counts are a
  three-way split: `P(i, j) = Binomial(n, i; pA) × Binomial(n - i, j; pB / (1 - pA))`.
- **Free copies are one pot, spent A first.** One exchange per 200 pulls, made or planned,
  plus the row's funded reserved copies: a selector or a crystal buys a copy of whichever card needs it,
  the same as an exchange. The pot goes to A until A reaches its target and the rest to B,
  which is why the cells always sum to the one-card strip's cells from the target up (a
  test pins it, for both targets). A reserved copy A turned out not to need is a copy of
  B, not a wasted one. Exchanges A cannot use go to B, which is why this cannot reuse
  `getGuaranteedCopies` (it caps at MLB).
- **An owned copy belongs to its card.** `ownedA` and `ownedB` are a head start for one card
  each and never join the pot: a spare copy of A is no use to B. The cells still sum to the
  one-card strip's, with A's owned copies in both.
- **A past the target still counts.** Extra copies of A are luck, so with a one-copy
  target the rows where the pulls gave two or three of A are in, with every free copy
  going to B.

Known simplification: a purchased selector is picked for one card on the Selectors page,
and that card may be B. The pot treats every funded reserved copy as spendable on either
card, which is right when the pick is A and a little generous when it is B.

Worked example, 600 pulls on Kitasan Black + Satono Diamond (both 0.75%, three
exchanges). A to 1x: the pot alone guarantees one copy, so every exchange goes to B and
the strip reads 0.0 / 0.0 / 0.0 / 1.1 / 5.0 / 93.8. A to 5x: A reaches it 94.0% of the
time; the strip reads 0.1 / 0.7 / 2.3 / 5.2 / 9.4 / 76.2, so both at 5x is 76.2%. The
reference values in the tests come from a separate brute-force model that walks every
(A, B) outcome.

With copies owned: 350 made, 250 to go, A (one owned) to MLB and B (two owned) reads
0.0 / 0.0 / 4.4 / 12.4 / 18.2 / 49.9, which sums to the 84.8% above.

### "Half by pull N"

An uma row's odds panel says by which pull at least half the players have a first copy
(`halfByPull` in `utils/rowOptions.ts`): 93 at 0.75%, where the strip's None box first reads
50% or less, and never past the exchange at 200. It counts from the banner's first pull,
so it is left off once pulls have been made there or a copy is owned or reserved. It is left
off a two-card row too, whose odds are about the pair, for a ★2 or ★1 card (whose answer would
depend on what pays for the pulls: "A ten-pull's last pull"), and off support rows, where the card is
chased to MLB.

### The pull simulator

**Simulate**, at the right of the drawer's Odds title and in the phone card's row options,
opens one made-up run of the row's planned pulls beside the same strip. It is offered when the
row has pulls planned and a rate-up card. A phone's odds can be hidden, so nothing there holds the
button but the options. A paid banner has it too: in the same place on a phone, and at the right of the
drawer's "This banner" title ("On a paid banner", below).

**One entry point for every kind of row, `utils/simulateRow.ts`.** `rowRun(input)` turns a planned row
into plain data: `pulls`, its pulls in order, each as its list of outcomes; `first`, `second` and
`cards`, the cards it can name; and `rules`, what the free copies come from. It is null for a row with
nothing to roll. `simulateRow(run, random)` then gives `{ pulls, finish }`: one result a pull, in order, and
the copies and the strip's box. It has no kind in it, so a whole plan can be run through it row by row.
To stop early, roll part of `run.pulls` with `rollPulls` and end it with `endRun`, which counts the
exchanges from the pulls made.

- **It rolls the banner's full pool**, from the game's own files: `GET /gacha-pools/<uma|support>/<banner id>`
  (`services/gachaPoolQueries.ts`, about 10 KB), asked for when the window opens and never on page load. Every
  pull is then a card with its name and art, and SRs and Rs are counted too. The buttons wait for the answer, so
  a run is never half of each kind. An SSR or ★3 in the ten boxes has the game's glow behind it (`SsrGlow`, the step-up picks' too).
- **It has no odds of its own for a featured card** (`utils/pullSimulator.ts`). A named card's chance is its
  `RateUpCard.rate` (`lastPullRate` on a ten-pull's last pull; the run makes the row's ten-pulls
  first), the exchanges are `pityExchanges`, and the strip in the window is the
  row's own six numbers. `pullSimulator.test.ts` (and `simulateRow.test.ts` for a step-up) pins both halves: every chance equals the
  strip's, and 50,000 seeded runs land in the strip's boxes as often as it says. Change the
  strip's maths and that test is where the simulator has to follow.
- **Everything else is the pool's** (`poolOutcomes`, `gachaPool.test.ts`): each rarity has the pool's own chance,
  and the cards that aren't featured share what is left of it evenly, as in the game's file. Nine uma banners
  give a ★3 on 4.5% of pulls, so more of the other ★3s turn up there; the featured one is still 0.75%. On a
  ten-pull's last pull no R comes and the SRs take the Rs' share in proportion.
- **The strip's rates and the file's agree**: compared on 389 banners and their 724 featured cards on 2026-12-27, to
  1 in 1,000,000.
- **No pool, an older API or a failed request** rolls the featured cards alone (`pullOutcomes`): any other SSR is "Other ★3"
  or "Other SSR", and nothing is said about SRs and Rs.
- **A select banner lists ten and rates up two**, so only the row's own cards are named at the rate-up rate
  (`namedCards`). A row that names one pick leaves the other as "Other pick": a real 0.75%, but only the player
  knows which card it is.
- **Free copies are handed out when the last planned pull is made**, by the strip's own rules
  (`finishRun`). A two-card run whose first card falls short of its target lands in no box,
  because the strip has none for it.
- **Nothing is stored or sent.** The run is component state, gone when the window closes. It
  never enters the plan or the pull history, and the title says "Simulated".
- **Its buttons never move**: they are `GalleryModal`'s `footer`, which makes the window its full height from the
  start and keeps the scrollbar's room free. The whole plan's window is the same.
- The window is a file of its own (`loadPullSimulator`), fetched on the press. How it plays is "The simulators' show", below.

**On a paid banner** the run is of the steps or scouts the row is charged for (`chargeableSteps`), and nothing is
fetched: `GET /gacha-pools` has ordinary banners only. All nine step-ups and all 194 scouts in JP's own file give an
SSR or ★3 on 3% of pulls and an SR or ★2 on 18% (2026-12-28), which are the constants `rate_up_pool_3` and `total_rate_2`.

| Pull of a step | Steps 1, 2 | Steps 3, 4 | Step 5 | A scout |
|---|---|---|---|---|
| 1 to 9 | the pool | the pool | the pool | the pool |
| 10 | the pool, SR or better | one of the ten, 1 in 10 each | that climb's pick | a ★3 or SSR |

- **A step-up's SSRs are the player's ten and no others**, `step_up_target_rate` each: the game's file lists only those ten
  places. A place not filled yet is "Other pick", at the rate it would have. An untouched step-up runs with the ten newest
  (`effectiveSelections`), like the picture on its row.
- **The run is about the strip's card**: the picture chosen, else the first climb's pick. With no step 5 pick at all
  the strip counts every step 5 as the chased card, so the run gives the first of the ten there. Reserved copies count
  only while that card is the first pick, copies owned don't count, and there is no 200-pull exchange.
- **A scout has no strip and no card's name.** Its window shows "3 guaranteed SSR" there, and each result by its rarity.
  Each scout in the game has a pool of its own, but a row says how many of a batch are bought and never which.
- **A kind the simulator has no rules for gets no button** (`simulatedKind` in `utils/paidBanner.ts`, by name): a new paid
  kind adds its name there and its own function in `rowRun`.

### Simulating the whole plan

**Simulate** beside Share picture (`components/carat-calculator/plan-run/`) runs every counted row once, in the order the
projection charges them (`projectionWalkOrder`, `isCharged`), each through `rowRun`. Nothing of it is saved or sent.

- **An ordinary banner stops after the ten that reaches its goal**: the odds' own target (`oddsTarget`), but never less than the
  exchanges are sure to give, and always one copy more than is in hand. A step-up and scouts make every one planned.
- **The rows don't touch each other.** A saved carat buys nothing on a later row, so each keeps its strip's chances. "Carats left"
  is one more `projectBannerResources` over a COPY of the rows with the pulls that were made; the run never writes to the plan.
- **"Luckier than 61% of runs" is exact, not sampled.** `rowEndings` lists every way a row can end, with its chance, from the very
  outcomes the run rolls. A run scores the pulls it is ahead of average: a copy is worth the pulls one takes on average (133 at
  0.75%), less the pulls made, and a certain copy is worth nothing. `planOdds` adds the rows' tables up into the chance of every total.

  | Sakura Laurel, 100 pulls | Neo Universe, 200 pulls | Total | Runs that score lower |
  |---|---|---|---|
  | never came: -100 | pull 34, stopped at 40: 133 - 40 = +93 | -7 | 45.95% |
  | pull 8: 133 - 10 = +123 | pull 65: 133 - 70 = +63 | +186 | 87.28% |

- `planRun.test.ts` holds each kind of row's table to its odds strip, and `planLuck.test.ts` holds the percentage to thousands of played
  runs and to that example. Change the strip's maths, or what a row stops at, and those are where it shows.
- It is worked out once per opening (about 0.25 s for 60 rows, 1 s on a slow phone), a row at a time so the page keeps answering.
- **A Stamp Banner is left out of the run**, like any paid kind without rules in `simulateRow.ts`, and so out of every count the window
  shows: the banners, the pulls and the "planned" under them are the run's own rows, never the plan's totals. "Carats left" stays the
  whole plan's on both lines, and is no different for it: a Stamp Banner takes paid carats alone. A plan of nothing else has no button.

### The simulators' show

Both windows play their run on a stage (`components/carat-calculator/sim-show/`, since 2026-12-29), or, with **Simple** on, have
the result there at once. One choice for the two, remembered on the device (`simulatorView.ts`, a `choiceStore`).

**The run is made at the press and the show only decides when each part is seen.** Simple, a skip, a hidden tab and
Animations on None are all the same thing: everything in its final place now. `simulatorShow.test.tsx` holds a watched, a
skipped and a Simple run to the same figures.

| Press | On the stage | Over in about |
|---|---|---|
| Pull 10 | ten cards turn in one wave | 0.9 s |
| with an SSR or ★3 | she stays face down, lit, and the lights go down; then she turns | 1.7 s |
| with the row's own card | the same, then a moment of her own (`Ceremony`): the rosette, her name, confetti | 3.4 s |
| Pull all | every pull as a small tile, and the SSRs rise out of theirs (the haul) | 2.4 s, 4.2 s with the row's own card |
| the whole plan | its cards go by and turn, the line draws, then the result with weather of its own | 6.4 s, however long the plan |

- **The figures wait for the cards** in the show, so a tally never gives away a card that is still face down.
- **A click or a key anywhere ends it** (`useShow`), but for Tab, Escape and a press on a control. Pull while plain cards are still
  turning pulls on. Pull while an SSR is still face down turns her over first, and the next press pulls: a quick finger must
  not take the player past the card they came for.
- **`revealTimes.ts` and `turnTimes.ts` hold every length**, as pure functions with tests on the totals. CSS gets them as delays
  (`--at`, `--tell`), so React draws once at the press and once at the end. Keep `--sim-turn` coming from there.
- **What moves is `transform`, `opacity` and `scale`**, but for the plan's line, which a `clip-path` uncovers, and the labels'
  colour as the lights go down. Confetti and sparks are one canvas (`ShowCanvas`), which stops with its last
  piece, a hidden tab or the window. One flash a reveal and one a ceremony, more than a second apart.
- **Nothing in the show may call `Math.random`**: that is what rolls the pulls, and tests seed it. Particles use their own `scatter`.
- **A face waits at opacity 0.004, not hidden.** A browser doesn't decode a picture it can't see, and the card turned over blank.
- **Look at a change to a turning card in WebKit too.** It paints a card at 90 degrees as a thin line and doesn't keep to
  `backface-visibility` here, so each side is made clear while it is edge-on.
- **A resting card has no transform**: `SsrGlow` stands behind the whole row only while nothing between them has a layer of its own.
- The card back, the rosette and the tiles are drawn here, in the theme's colour. None of it is the game's art, and there is no sound.

## Step-up banners

A **paid banner** is a third kind of planner row, alongside Uma and Support. There are three: the
Select Step-Up, described first, the guaranteed scout ("Guaranteed scouts, the other paid
banner") and the Stamp Banner ("Stamp Banners").

A **Select Step-Up** is not a banner you pull on: it is a five-step cost ladder you climb with
**paid carats only**, where the fifth step of each round hands over a card you
choose from the back catalogue.

### The ladder

Five costs that repeat forever:

| Step in round | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Cost | 500 | 700 | 1,000 | 1,300 | 1,500 |
| Cumulative | 500 | 1,200 | 2,200 | 3,500 | **5,000** |

So a full round is 50 pulls for 5,000 paid carats, against 7,500 at the standard
150-per-pull rate. The discount is the entire point of the format.

`utils/stepUpLadder.ts` implements this as a **closed form**, not the sheet's
36-row lookup table:

```
cumulativeStepCost(n) = floor(n / 5) * 5000 + partialCum[n % 5]
stepsAffordable(p)    = floor(p / 5000) * 5 + largest r in 0..4 with partialCum[r] <= p % 5000
```

The table was only ever the sheet's way of writing down a repeating cycle, and it
stopped at 35 steps because the rows ran out — not because the game does. The
costs come from `CalculationConstants`, so an admin edit moves them.

### The two clamps are asymmetric, deliberately

```
stepsInExistence = banner_count * 5              // no more banners to buy
maxPossibleSteps = min(stepsInExistence, stepsAffordable(paidCarats))
chargeableSteps  = min(plannedSteps, stepsInExistence)   // NOT clamped by affordability
```

Over-planning past your **budget** still charges in full and shows the optimistic
odds, because the resulting deficit is the message — the same way an over-planned
pull count already behaves. Over-planning past what **exists** is not
unaffordable, it is impossible, so it is clamped away instead of reported.

### Odds

Every step is a 10-pull, but steps 3, 4 and 5 each spend their last pull on a
guaranteed card. `stepUpPulls` sorts a step count into the three kinds of pull:

| Step in round | 1 | 2 | 3 | 4 | 5 | Round total |
|---|---|---|---|---|---|---|
| Pool pulls (0.3%) | 10 | 10 | 9 | 9 | 9 | **47** |
| Selection slot (1 in 10) | | | 1 | 1 | | **2** |
| Your pick (certain) | | | | | 1 | **1** |

A partial round counts only the steps it reached: 3 steps is 29 / 1 / 0, and the
three-banner ceiling of 15 steps is 141 / 6 / 3.

How that compares with a standard banner:

| | Standard banner | Step-up |
|---|---|---|
| Random attempts | the planned pull count at the rate-up card's rate (**0.75%** on a typical banner; see "Odds on an ordinary banner") | pool pulls at **0.3%** (the ~3% pool split across your 10 picks), plus selection slots at **1 in 10** |
| Guarantees | one per 200 pulls (pity) | one per completed 5-step round (the step 5 pick) |

**The certain copies are counted per card.** Each climb of a step-up sold more than once can take a
different card at step 5, so `stepUpCopyDistribution(steps, constants, certainCopies)` is told how
many of the certain ones are the card being asked about (`certainCopiesOf`). The pool pulls and the
slots are the same for every one of the ten. Two climbs (10 steps, 94 / 4 / 2):

| Picks | Card A | Card B |
|---|---|---|
| A, A | 2 certain, 50.5% for 3 or more | none certain, 50.5% for at least one |
| A, B | 1 certain, 50.5% for 2 or more | 1 certain, 50.5% for 2 or more |

A row with more than one step 5 card shows a picture of each, and the picture chosen (the row's
`primary_card`, first pick when unset) is the card the strip is about.

Reading a step-up's step count as a pull count would understate a plan tenfold.
`copyDistribution({ attempts, guaranteed })` in `utils/probabilityCalculations.ts`
is the shared core both go through. `attempts` is a list of `{ trials, rate }`
groups combined by convolution, so a standard banner passes one group and a
step-up passes two. With one group the result is bit-for-bit the old single
binomial.

The selection slot's 1 in 10 is `1 / SELECTION_SLOTS`, not an API constant. It
is the shape of the game (the selection is always ten cards), the same way
`STEPS_PER_ROUND` is always five. The 0.3% stays in `calculation_constants`
because it is a drop rate.

**This departs from the source sheet on purpose.** The sheet credits only the
step 5 pick and rolls all 50 pulls at 0.3%, ignoring the two 1-in-10 slots.
Those slots are worth more than 60 ordinary pulls per round, so the sheet's model
showed a three-banner plan's MLB chance as 7.5% when it is 27.3%. Fixed after a
player report in October 2026.

### Paid carats are contended

Step-ups and discounted pulls draw from the **same paid-carat pool**, and walk
order (banner start date) decides who drains it first. This is a real,
user-visible interaction with no equivalent anywhere else in the projection: a
step-up planned earlier in the timeline can leave a later banner unable to fund
its once-per-day discounted pulls.

### What a step-up does NOT touch

Free carats, uma tickets, support tickets, free pulls, SSR crystals, and the
daily discount allowance all pass through a step-up row's PULLS unchanged.

**Reserved copies work like any row's** (since 2026-10-21): they are copies of the
first climb's step 5 pick, so that one card stands in for a banner's featured list, and
they move the odds only while the strip is about that card. A selector pays if it can take the pick (the intrinsic gate
and its date), then, on a support step-up only, SSR crystals. An uma step-up takes no
crystals, as on an uma banner. The odds shift by the funded copies, the same
`shiftDistribution` an ordinary row uses. v1 zeroed them in the engine while the field
still took input, so a typed copy never reached the odds.

### Card selections change no rate

A step-up row can carry the ten cards the user intends to select
(`UserStepUpSelection`, edited on the campaign card in `/app/selectors`). **None of
it reaches the carats or a drop rate.** The target rate is `step_up_target_rate` = 3% ÷ 10 —
the pool rate split across the ten cards you named — and the selection slot is
1 ÷ 10. Both hold whichever ten they are, so a partial, empty or edited selection
moves no rate. The step 5 picks do decide which card each certain copy is of ("Odds" above).

The tempting mistake is deriving the rate from how many slots are filled (six
selections → 3% ÷ 6 = 0.5%). Don't: the game fixes the selection at ten, so a partial
selection is an unfinished plan, not a narrower pool, and floating the rate on it
would invent a number the game doesn't have.

A selection is also **not a reserved copy**. A reserved copy is one taken *instead of
pulling*, funded by a ticket or crystal; a selection is a candidate for pulls already
being paid for. What the selection does decide is WHICH card a reserved copy is of:
the step 5 pick, read through `effectiveSelections` (`stepUpReservedCards` in
`useBannerResources`), whose date gates the selectors that can pay for it.

The pick also supplies the planner row's thumbnail, resolving
guaranteed pick → `BannerStepUp.image` → the typographic `★3` / `SSR` chip.

Slot bookkeeping lives in `utils/stepUpSelection.ts`, deliberately free of React.

### A pick for each climb

The campaigns sell the same ladder up to three times (`banner_count`), and each climb's step 5 is its
own choice. `is_target` is the first climb's pick; `later_pick` (2 or 3) marks the card a later climb
takes. **A climb with no pick of its own repeats the one before it**, so a plan with a single pick reads
as it always did:

| Climbs 1, 2, 3 | Stored |
|---|---|
| A, A, A | A is the pick |
| A, B, B | A is the pick, B has 2 |
| A, A, B | A is the pick, B has 3 |
| A, B, A | A is the pick and has 3, B has 2 |
| A, B, C | A is the pick, B has 2, C has 3 |

`pickForClimb(selections, climb)` is the one reader and `setTarget(selections, slot, climb)` the one
writer; nothing else looks at the two columns. A `later_pick` past the `banner_count` is kept and
ignored, so an editor correcting a count loses nobody's choice. The code says "climb"; players read
"round".

### The default selection

A step-up the user has never touched shows the **ten most recently available cards**,
with the most recent marked as the step 5 pick, so an untouched planner is not empty (an
idea from the source sheet, whose ten came pre-filled). It is a *rule* rather than a
hand-curated list, because a hard-coded list silently rots as new banners land.

`useEligibleCardCatalogue` already sorts newest-first and filters to the campaign cutoff,
so "most recently available" is just the top of that list.

**The default is virtual.** It is never written until the user edits something, at which
point the edit lands on top of the ten and materialises all of them. That matters in both
directions: writing it eagerly would create eighty rows per account nobody asked for and
freeze "the ten newest" at whatever was newest the day the account first loaded the page,
whereas leaving it virtual lets an untouched default keep tracking new releases while a
touched selection stays exactly as its owner left it.

**No stored rows means untouched, not "deliberately empty."** The game gives you ten picks
and no way to decline them, so there is no plan a user could express by choosing nothing —
which is why clearing every slot returns you to the default rather than stranding you on
an empty one. Read it through `effectiveSelections()`; the picker, the campaign-card row
and the planner thumbnail all do, so the three can never disagree.

### Guaranteed scouts, the other paid banner

A scout is a 10-pull with one guaranteed ★3 or SSR for a flat `paid_scout_cost` (1,500 paid
carats), sold a fixed number of times. It is a `BannerStepUp` with `kind: "scout"` on a
`StepUp` row, because it shares what the row needs: dates, one pool, paid carats only, and a
planned number that isn't pulls. **`utils/paidBanner.ts` is the one place `kind` is read**;
everything else asks `paidKind()`, `hasLadder()` or `paidUnit()`. A missing `kind` is a
step-up. Never test "not a scout" when you mean a step-up.

| | Step-up | Scout |
|---|---|---|
| `number_of_pulls` | steps | scouts |
| Cost | the ladder | `n × paid_scout_cost` |
| Most that exist | `banner_count × 5` | `banner_count` |
| Odds strip | the ladder's odds | "3 guaranteed SSR", no odds |
| Reserved copies, ten picks | yes | none, a scout names no card |
| Counted to | the banner's end | the end, **at most 30 days from its start** |
| Boxes 1 and 4 | Step #, Max Steps | Cost, Max Scouts |

The two clamps are the step-up's. 3 of 10 scouts with 4,000 paid carats cost 4,500, leave
-500, and show 2 as the most possible (`applyScoutStrategy`). "Count to" the start
date is as on any row; everything else is the end, held to the 30 days (`plannedCountDate`).

**A paid banner's end is its own, and only the API knows how** (`predictions.paid_banner_dates`):
some stay open after the ordinary banner they opened with. The nested `banner_timeline.end_date` is
already this banner's, so nothing here asks which it was. In the game the November 2025 Stamp Banner ran
46 days beside a 9 day banner: it is counted to day 30, where it was counted to day 9. A step-up has no
such limit, so it is counted to its own end. Rows are charged in order of their start, which is always
the window's, so an end of its own never moves a row. Two banners with the same `banner_timeline.id` can
therefore have different ends: never look a paid banner's dates up by its window's id.

**The calculator has one button for all of them**, "New Paid Banner", and the row it stages asks
what it is for (`StagedBannerRow`, with `PaidBannerChoice`):

1. **Uma or support.** No list is offered until one is pressed. The answer is `initialPaidPool`,
   read through `plannedPaidPool`, where a picked banner's own `card_type` wins, so a row that
   arrives with its banner (Community plans' "Add to my plan") has answered. It is never saved: a
   row with no banner isn't either.
2. **Which type**, if they want: All, Step-Up, Paid Scouts, Stamp Banner. Only types the list holds
   (`paidKindsIn`), and nothing at all when it holds one. It narrows the list and changes nothing
   on the row. Under All, and in a planned row's list, each option names its type.

Changing the first answer goes through `choosePaidPool`: the banner goes, and the count with it,
since it was steps, scouts or pulls of that banner. The count can't be typed before there is a
banner, for the same reason. A planned row has neither control: its list is its banner's pool.

### Stamp Banners

A third `kind`, `"stamp"`. Pulls collect stamps, every ten stamps unlock a guaranteed 10-pull with
one SSR, and the banner closes after the third. The game's rules, with the live FAQ as the source:

- A **5-pull** costs 750 paid carats and rolls 1 to 5 stamps (`stamp_odds`: 45, 35, 15, 3 and 2%).
- A **guaranteed 10-pull** costs 1,500 and rolls stamps once too. So every pull costs 150
  (`stamp_pull_cost`), whichever kind it is.
- Stamps past ten count toward the next sheet.

| Pulls | Set aside | 1 SSR | 2 SSR | All 3 | Spent on average |
|---|---|---|---|---|---|
| 40 | 6,000 | 71.5% | – | – | 6,000 |
| 60 | 9,000 | certain | 13.4% | 0.0% | 9,000 |
| 100 | 15,000 | certain | 99.99% | 44.0% | 14,660 |
| 105 | 15,750 | certain | 99.99% | 63.0% | 15,080 |
| 115 | 17,250 | certain | certain | 90.1% | 15,510 |
| 130 | 19,500 | certain | certain | 99.66% | 15,630 |
| 170 | 25,500 | certain | certain | certain | 15,630 |

**The number on the row is PULLS**, in fives, so `number_of_pulls` means what it says and joins a
plan's pull total everywhere. The game sells no single pulls there, so the box only holds whole
fives: a typed 13 counts as 15 (`NumberField`'s `lot`). 170 is the most the banner can take (one stamp on every roll),
so the pad never offers it: its two buttons are 105 (the first number past half) and 130 (`stampGoals`).

**It is charged in full**, although a finished banner stops early: a later banner must not be
promised carats that bad luck would take. Box 1 reads "Max Cost", and the strip in the odds' place
(`StampChances`) gives the average beside the chances.

**The rule** (`utils/stampBanner.ts`), in units of five pulls: the k-th SSR costs `rolls + k + 1`
units, where `rolls` is how many it took to reach `10 × k` stamps. All three with 130 pulls: 26 units
less 4 leaves 22 rolls, and 22 rolls give 30 stamps 99.66% of the time. `stampBanner.test.tsx` checks
it against walking every path, for every number of 5-pulls.

Counted to 30 days at most, like a scout. No picks, no reserved copies, no odds for one card, and no
Simulate button (`simulatedKind` has no rules for it). The
SSRs an ordinary pull may give are not in the chances. The sheets' other rewards are listed on the
campaign card (`StampList`) and never counted as income.

### A hidden paid banner

`is_shown` off takes a banner out of `stepUpBannerData`, so out of every list of choices. The
payload still sends its record in `banner_step_up_hidden_data` (`hiddenStepUpBannerData` in the
provider), because a guest's row, a shared plan and a posted one hold only an id. Resolve an id
with `knownPaidBanners()`; build a list from `stepUpBannerData` alone. A row already on a hidden
banner keeps its name, dates and cost, and can be edited; once moved off it, it can't go back.

### `number_of_pulls` carries steps

A step-up row stores its step count in `number_of_pulls`, and a scout row its scouts (a Stamp
Banner's are pulls): one column, three meanings. Read it through `plannedSteps()` / `plannedPulls()` in
`utils/bannerHelpers.ts`, which return 0 for the kind of row they don't apply to.
Never read the field directly. A total of pulls adds the Stamp Banners by `paidUnit()`.

---

## The carat forecast

The chart beside the planner rows (`CaratForecastChart`, below them by default, data from
`utils/caratForecast.ts`) draws free carats from today (or the balance date) to 30 days past the last
planned banner (at least 60 days). It is a third reader of the same engine, so it cannot
add a model of its own:

- **Between banners** the line is `offset + incomeTo(day)`: the balance held
  today, plus `incomeTo` (the very function the rows use), minus what earlier
  banners took. Sampled daily, or every few days on a plan reaching years out
  (at most 400 samples).
- **A day is a whole UTC day, and its point is the day's last instant** (`endOfUtcDay`,
  2026-12-27). Rewards are paid at 15:00 and 22:00 UTC, so the point holds everything its date
  pays, and the rise from the day before is what the day paid. The Lab's "By day" uses the same
  days. It is UTC for every viewer, because daily carats, club rank and the passes are counted
  in UTC days. The points used to sit on midnights, which put every dated reward on the day after.
- **Zoomed in** (`view`), the plan is still walked from its start and only the points inside
  are returned, so a date has one number zoomed or not (`forecastZoom.test.ts`). The chart keeps
  its projection's answers (`rememberIncome`) for as long as it keeps the projection, never
  longer: rewards are filtered by the exact `now`.
- **A row's own parts** are one click away on its figures (`RowBreakdown.tsx`), for the date the
  row is counted to, and end on the row's number → `ui-conventions.md` ("Where this comes from").
- **The day view** ("Day by day") is the engine's answer for the end of a day minus its answer
  for the day before, part by part, from the projection the line is drawn with. So a day's lines
  come to its total, and its total is the rise on the chart (`dayRewards.test.ts`). A banner's
  row stops at 21:59:59 on its last day and most events pay at 22:00, so what pays after a row was
  counted is listed apart, under "After <banner> ends" ("is counted" for a row counted to another
  date). A third read of the engine, at that instant, splits the day; no figure changes:

  | A plan's Neo Universe row, ending 2027/1/20 | Carats | Held, to the ten |
  |---|---|---|
  | The end of 1/19 | | 45,420 |
  | 1/20 up to 21:59:59 (an event 150, daily carats 100, the daily pack 50) | 300 | **45,720, the row's Carat Est.** |
  | 1/20 at 22:00, under "After Neo Universe ends" | 540 | |
  | The day's total | 840 | |
- **At the date a banner is counted to** (its end, unless the row says otherwise) the line
  meets that row's `freeCarats` (its "Carat Est." box) and drops by `freeCaratsSpent`, which the engine now reports per row.
  A row left out of the projection is drawn hollow and drops by nothing.
- **Each dot shows its row's number.** The engine charges in START order, the axis
  runs in the order of the dates the rows are counted to. They agree unless one banner sits
  inside another's window (or an earlier-starting row is counted to a later date).
  There the engine charges the OUTER banner first, so the inner row already has the
  outer one's pulls taken off and no line can pass through both dots. The chart takes
  the outer banner's pulls off at the inner banner's date (the earliest one among the
  rows the engine charged after it, the rule `BackgroundSpend.at` follows), so the
  inner dot sits on the line. The outer dot floats above the line at its own date
  with its row's numbers and no drop of its own (`ForecastMarker.chargedEarly`), and
  its hover says why (owner, 2026-10-21; it used to dip, spike, and then run high by
  the inner banner's spend until the next dot). A dashed line joins the floating dot
  to the top of its drop (`chargedEarly.point`, owner 2026-11-16), so it reads as
  that drop's dot and not a misplaced one. Any other dot that disagrees with its
  row re-anchors the line to it, which in practice only a floored paid balance does.
  `caratForecast.test.ts` pins both: against the real engine, an ordinary plan meets
  every row with no step, and a nested pair meets the inner row and the next one.
- **A banner that was over** before the balances are from is not on the chart, dot or drop: the
  engine charges it nothing. With a balance date set before its end it is an ordinary banner,
  and the line starts back at that date.
- **Background daily pulls** (banners outside the plan, see above) drop the paid
  layer at their `at`, with no dot.

Free carats are the line, because that is the balance the rows go red on. Paid carats are an
optional layer (off by default), and the Pulls view reads the ticket balances too.

**The Shards view** (2026-12-27) draws SSR crystals the same way, and SR crystals under them. Neither is a new
count:

- **SSR walks with the carats.** It is a fifth balance of `buildCaratForecast`, so the order the rows are charged
  in, an early drop and a floating dot all come from the one walk. It is counted in shards, a crystal as its
  `shards_per_crystal`: 3 crystals and 17 shards are 77, drawn at 3.85. At a banner it is the row's own `ssrCrystals`
  and `ssrShards`, and it drops by `reservedFunding.crystals`. Only a banner that takes crystals has a dot
  (`ForecastMarker.crystals`). A banner that takes nothing else changes nothing in the Carats and Pulls views.
- **SR is the Uncap Crystals panel's count** (`createUncapCount`), asked for each day drawn. No row spends SR.
- **The panel's SSR and the rows' differ only by what the rows took.** Both pay a race's shards at `shards_at` (a League
  of Heroes' on day 3), as the game does, so in the Shards view its SSR and SR step on the same day.
- **What the panel says is left is the rows' number.** `ssrCrystalsLeft` (`hooks/useUncapCrystals.ts`) runs the engine on
  the plan with one more row on the picked banner, which pulls and reserves nothing, and reads that row's `ssrCrystals`.
  It stands just before the banner's own first row, so what the banner itself takes is not off, or where adding the
  banner would put it. "13 of 19 left" shows only when some are taken; a plan that reserves no copies never runs it.

  | Banner (2 crystals held at the start) | Its own copies | By its end | Taken by the others | Left |
  |---|---|---|---|---|
  | First, ends Jan 30 | 1 | 3 | 0 | 3 Crystals |
  | Second, ends Feb 19 | 1 | 3 | 1 | 2 of 3 left |
  | Not in the plan, ends Feb 25 | | 3 | 2 | 1 of 3 left |
  | Third, ends Apr 27 | 1 | 4 | 2 | 2 of 4 left |

- **Day by day** lists SSR from the engine and SR from the panel's count (`shardSource`), so each day's total is what the
  two lines rise by. `forecastShards.test.ts` pins all of this against the real engine and the panel's own hook.
→ `ui-conventions.md` ("Carat forecast chart")

## Hint books

The Hint Books panel (`HintBooksPanel.tsx`, sharing one place with Uncap Crystals behind the switch in
`EstimatePanel.tsx`) answers "how many books can I spend now
and still max an uma on that banner". It stands apart from the rest of the projection: books are in no row and no tile,
and only `utils/hintBooks.ts` counts them, for the panel and for the forecast's Hint Books view. The four kinds are counted in the order Book, Textbook, Rare Book, Rare
Textbook (`HINT_BOOKS`), shown the other way round, rarest first (`HINT_BOOKS_SHOWN`), and never added together, because the game swaps none for another.

**Coming** is counted from the projection's start (`projectionAnchor`) to the banner's end, from:

- **Events**: a ledger row's `hint_books`, all on its first day (`eventPaysInWindow`, the rule its tickets follow). A row can be
  in the ledger for its books alone; `eventRewardEntries` leaves that one out, so no breakdown lists an event that adds 0.
- **The monthly shops** the player says they clear (`HINT_BOOK_SHOPS`, one switch each in `HintBookShops.tsx`). The Friend Point
  one starts on; the three Cleat shops and the Club Point one start off, because their currency buys other things. The stock is
  not a constant: it grows on dates the prediction moves. So `shopPayoutDates` gives the days `shopMonths` counts, and each day looks up the step in force in `hint_book_stock_data`.
- **The Training Pass**, the same way over `trainingPassPayoutDates`. The free part always counts, and the paid part comes on
  top when the pass is on. A payout is the pass that ends that day, so it takes the step in force the day before.
- **Transfer requests**: the first ones the day transfers start, then new ones every Monday (`transferPayoutDates`, as many as
  `teamTrialsWeeks` says).
- **One-offs**, on their own day, for everybody: a limited transfer event, a limited Monies shop, the Uma Outings and the Daily
  Races' first clears. The Club Point shop's first lot goes with its switch.

The Friend Point shop to a banner ending 2027-05-20, seen on 2026-12-26 with the stock raised in mid-April:

| Restock | Books each time | Total |
|---|---|---|
| Jan 2, Feb 2, Mar 2, Apr 2 | 4 / 2 / 2 / 1 | 16 / 8 / 8 / 4 |
| May 2 | 16 / 8 / 8 / 4 | 16 / 8 / 8 / 4 |
| **All five** | | **32 / 16 / 16 / 8** |

**Needed** is the number of umas times the four `*_per_uma` constants. **Spend now** is what is held less what the coming books don't
cover (`hintBookGoal`): 35 held, 20 coming and 48 needed keeps 28 and frees 7. With 10 held, 10 coming and 24 needed it
reads "Short 4" instead.

**One list of payouts.** `hintBookPayouts` lists every payout with its day, its four counts and its source's name. The
panel's Coming is that list added up (`comingHintBooks`). The forecast's Hint Books view walks the same list once along the
days it draws (`buildHintBookSeries`), so each line is what is held plus what the panel would say for that day, and its
"Day by day" lists the payouts themselves (`bookSource`). Asking `comingHintBooks` for each day instead reads the whole
ledger every time: 57 ms against 0.4 on a three-year plan. A day's point is the end of its UTC day, so on a banner's last
day it also holds what pays at 22:00, after the banner ended; "Day by day" lists that apart. No row spends a book, so the
lines only rise. `forecastHintBooks.test.ts` checks every day drawn against the panel.

What is held is a balance on the stats block, so changing it under a set date asks the "Balances as of" question. The banner and
the number of umas are kept for the visit only (`useEstimateBanner`, shared with Uncap Crystals), and so is which half of the
switch is on.

---

## Adding a new income source

1. If it's event-driven, add it to `backend/calculatorapi/ledger.py` and the
   serializer; if it's a rate or schedule, add a field to `CalculationConstants`.
2. Add a closed form to `utils/cumulativeIncome.ts` (or a query to
   `utils/incomeLedger.ts`). Export a recurring source's count, so `utils/incomeWorking.ts`
   (Admin Mode's working) reads the same one.
3. Call it from `partsTo()` in `utils/incomeProjection.ts`, adding it to the totals **and** to
   `parts` (the rows, the forecast chart and Admin Mode's breakdown all read it;
   `incomeBreakdown.test.tsx` fails if the two disagree), **and** from
   `useAverageMonthlyIncome` — unless it is one-off rather than recurring
   (campaign purchases are the standing exception; averaging them would report a
   recurring income nobody earns).
4. Update `backend/docs/income-calculation.md`.

There is no longer a tiling requirement to satisfy — that was the old engine's
step 7 and the source of most of its bugs.

## No sheet parity

Since 2026-12-04 the site is its own source: the projection is no longer checked
against the Google Sheet it grew out of, and the parity harness, its fixture and
the snapshot fetcher are gone. A figure is debugged with the Lab and the planner's
row breakdown (`notes/data-lab-plan.md`).
