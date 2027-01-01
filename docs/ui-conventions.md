# UI Conventions

Dates, styling, theming and the brand mark (the Timeline list has its own page,
[`timeline.md`](timeline.md)). These are the
frontend rules that are easy to break accidentally.

---

## Dates

**All user-facing dates go through `formatDate` in `utils/dateFormat.ts`**, which renders
`YYYY/M/D` (e.g. `2026/7/5`) — unpadded and locale-independent.

Do not hand-roll `toLocaleDateString` or date-fns `format` at a call site. Four such
copies previously drifted into two different locales and two different timezone bases.

**Times of day go through `formatTime`, and their zone through `localZoneName`**, in the
same file. Unlike dates they follow the viewer's locale ("3:00 PM" or "15:00"; owner,
2026-10-28), in the viewer's zone, seconds dropped (an end at 21:59:59 UTC reads "x:59").
A run of times names its zone ONCE, with the generic name (`PT`, `Japan Time`) so one
label holds across a daylight-saving switch. The Timeline cards draw theirs through
`DateTimeRange`, which keeps the dates as the element's own text and the times in child
spans (the Timeline tests find a card by its dates). The PvP schedule strip puts each time
under its date. Both read the zone where they run, so like `formatDate` they stay behind
the `/app` loading gate.

**The other formatters in `utils/dateFormat.ts` are for one job each**: `formatUtcDay` and
`formatMonth` read UTC (ledger days, the forecast), `formatMonthName` and `formatQuarterName`
are headings, and `formatSheetsDate` is only for the Lab's copy-out. `formatJpDay` is for a
record's `jp_start_date` and `jp_end_date`, in Admin Mode: they hold a JP calendar day, stored at
22:00, 21:59:59 or 00:00 UTC, so the day is the UTC date. `formatDate` reads them a day late in
Japan, or a day early in the US. It writes `YYYY-MM-DD`, as the team's sheet does.

**A feed read top to bottom may say how long ago instead**: `formatTimeAgo` in
`utils/relativeDate.ts` ("just now", "5 minutes ago", "2 days ago", then `formatDate` past
30 days), with the `formatDate` string in a `title`. It reads the clock, so only behind the
`/app` loading gate or on a page that is never prerendered. The gallery, the account
page's posts, the bell, players' guides and Rankings' "Updated" line use it.
(`formatRelativeDate` in the same file is the home page's Changelog tile's, by whole days.)

### `parseApiDate` — the two shapes, and why the distinction is load-bearing

DRF sends two different date shapes, and they must be parsed differently:

| Shape | Example | Handling |
|---|---|---|
| Date-only | `"2026-07-16"` (e.g. `ChangelogEntry.date`) | Split by hand into a **local**-midnight `Date` |
| Full instant | `"2025-06-26T22:00:00Z"` (every banner/event date) | `new Date()`, formatted as a local calendar day |

The date-only case matters because `new Date("2026-07-16")` is **UTC** midnight, which
renders as the *previous day* anywhere west of Greenwich.

> Banner instants encode JST service-day boundaries (`22:00:00Z` start, `21:59:59Z` end),
> so the local calendar day can differ by one from the day the game shows in far-eastern
> timezones. This predates the helper and is unchanged by it — the helper preserves the
> interpretation the Timeline and banner rows already used.

---

## Styling and themes

Tailwind CSS 4. Custom react-select styles live in `utils/reactSelectStyles.ts` (they read the
theme's CSS variables, so they follow every theme, and `PickerSelect` draws its touch button from them). The primary accent is `brand` (`#E6D28A`),
defined as a custom Tailwind theme color in `src/index.css`.

**Themes work by overriding the `@theme` CSS variables under `[data-theme="x"]` in
`src/index.css`.** The light theme *inverts* the gray ramp, so existing utilities keep
working unchanged. Read the comments there before adding a theme.

**The defaults (2026-11-18): Dark (`gold`) for dark, Tracen for light.** A first visit,
with no valid theme saved, follows the device's `prefers-color-scheme`: light mode gets
Tracen, anything else Dark. The pick is saved at once (`index.html`'s script, then
`settleStoredTheme` on mount), so a later change of device setting never moves it, and
a saved theme is never replaced. The server render and hydration use Dark
(`getServerTheme`); the pre-paint script is what shows the right one. A returning visitor
who never saved a theme looks like a first visit, so on a light-mode device they moved
from Dark to Tracen once when this shipped.

The picker is two columns split by the `mode` in `themeStore.ts`: every dark theme on the
left, every light one on the right, with a rule between. Each column leads with its
default as a larger button (`DEFAULT_DARK_THEME`, `DEFAULT_LIGHT_THEME`), then **More
themes** lists the rest of that mode, palette themes first. Every theme is a named row
with the same swatch: the theme's `canvas` (its card colour on a dark theme, its page
colour on a light one) as a disc with its accent `swatch` as a dot, so themes sharing a
gold accent still differ. Light (`light`) is the original warm palette; Blue
(`light-blue`), Green, Red, Purple and Pearl remain alternatives. Purple keeps its saved
`light-lilac` id.

`data-theme-mode="light"` supplies the shared light ramp, status colors, button
labels and surface tokens. Individual `data-theme` selectors override the palette,
including the original Light theme's glows and card shadow. Every light theme but
Tracen (dark ink on its lime) puts white labels on its solid brand buttons (Light had black
ones until 2026-10-18).
Pearl uses softer paper-white surfaces and a near-black charcoal accent. Red
and Green each move the pull status colour that matches their brand (over-budget
orange on Red, on-pity blue on Green). Gilded is the amber, brown-gray dark theme. Toasts use the same
mode metadata, and the pre-paint script in `index.html` sets both attributes.
When adding a theme, update that script's ids and light-mode list together with
the registry; `themeScript.test.ts` checks their agreement.

### The shared pieces

**Every page is built from these, and nothing else draws its own.** Each piece is a class in
`src/pieces.css` (its numbers and colours are the tokens at the top of that file), or a small
component where there is behaviour to share. They are in `@layer components`, so a utility at
the call site wins: `btn w-full`, `section-heading mt-8`. Never write a second copy of one with
utilities, and don't change a piece's font size, height or colours at the call site. (The one
place that does is a brand's own button: the sign-in page's providers.)

| Piece | Use it for | Example |
|---|---|---|
| `btn` | Any button, and a link that looks like one. 34px. Put the icon inside: it sizes itself | `<button type="button" className="btn"><Link2 aria-hidden="true" />Copy link</button>` |
| `btn btn-main` | The one main action of a form, a pop-up or a page | `<button type="submit" className="btn btn-main">Save</button>` |
| `btn btn-danger` | The step that can't be undone (the confirming one, not the button that asks) | `<button type="button" className="btn btn-danger">Delete</button>` |
| `btn btn-quiet btn-sm` | A small action that repeats down a list, with no box until it is pointed at: Reply and the votes under each comment, Copy deck under each uma | `<button type="button" className="btn btn-quiet btn-sm"><Reply aria-hidden="true" />Reply</button>` |
| `btn-sm`, `btn-icon` | Added to any of them. Small (28px): a row of several, on a tile or beside a question. Icon: a square with a picture and an `aria-label` | `<button type="button" aria-label="Remove" className="btn btn-sm btn-icon"><X aria-hidden="true" /></button>` |
| `btn-row` | Buttons side by side, wrapping. A `field` among them takes their height | `<div className="btn-row"><button type="button" className="btn">Open</button>…</div>` |
| `switch-tray` | Two to four choices with one always picked, on one line. The buttons inside need no class | `<div role="group" aria-label="Sort" className="switch-tray"><button type="button" aria-pressed={isTop}>Top</button>…</div>` |
| `<ToggleSwitch>`, `switch-track` | One thing on or off. A switch of another size wears `switch-track` on its track, and its knob moves by `translate` alone | `<ToggleSwitch checked={on} onChange={setOn} ariaLabel="Training Pass" />` |
| `press` | A key or tile built from utilities (with `transition`): pressed, it gives a pixel, as every piece in this table does | `<button type="button" className="press rounded-lg border p-2 transition">…</button>` |
| `<PageTabs>`, `<PageTabPanel>` (`components/PageTabs`) | Tabs inside a page: they swap what is under them. A tab may carry `icon` and `count` | `<PageTabs idBase="posts" label="Your Posts" tabs={TABS} open={tab} onOpen={setTab} />` then `<PageTabPanel idBase="posts" open={tab}>…</PageTabPanel>` |
| `page-title` | The page's `<h1>`, where `ScreenHeader` doesn't draw it. An icon goes inside, before the words | `<h1 className="page-title"><Files aria-hidden="true" />Your Posts</h1>` |
| `section-heading` | A section's name, on the page or at the top of a card that is its own section. It draws two slashes, so no icon | `<h2 className="section-heading">Sign-in methods</h2>` |
| `card-heading` | A name one step down: a card in a list, a part of a card that has a `section-heading` | `<h3 className="card-heading">Your benefits</h3>` |
| `tag` | A word about a thing, never pressed | `<span className="tag">More plans</span>` |
| `tag tag-tint` | A tag with a colour. Set the text colour, from a theme token: the ground is a light tint of it | `<span className="tag tag-tint text-brand">Live</span>` |
| `chip` | A filter's choice, any number picked: a button with `aria-pressed`, a link, or a label around an `sr-only` checkbox | `<button type="button" className="chip" aria-pressed={on}>Front</button>` |
| `field` | A line of text, a number box, a `<select>` (it draws the arrow), a `<textarea>`. 36px | `<select className="field" aria-label="Range">…</select>` |
| `field-search` | A search box: the icon, then the field | `<label className="field-search"><Search aria-hidden="true" /><input type="search" aria-label="Search umas" className="field" /></label>` |
| `field-label`, `field-row` | A field's name over it (also a filter group's name); fields and buttons on one line, all 36px | `<form className="field-row"><label className="field-label flex flex-1 flex-col gap-1">Name<input className="field" /></label><button className="btn btn-main">Save</button></form>` |
| `num-tile`, `num-label`, `num-value` | A number with its name over it, to the left. Leave `num-tile` off where the numbers already stand in a box | `<div className="num-tile"><span className="num-label">Total spend</span><span className="num-value">$40</span></div>` |
| `col-name` | A table's column name | `<th className="col-name">Pulls</th>` |
| `<EmptyBox>` (`components/EmptyBox`) | A list with nothing in it. One that failed to load says so and offers Retry instead | `<EmptyBox>No updates yet.</EmptyBox>` |
| `<GalleryModal>` (`pvp/gallery/GalleryModal`) | A pop-up: the box, its name, Close, Escape, focus and the darker page behind | `<GalleryModal title="Report" onClose={close}>…</GalleryModal>`. `footer` is for buttons pressed again and again while the content grows: full height from the start, the bar never moves |
| `popup-backdrop`, `popup`, `popup__head`, `popup__title` | The same look for a window that can't be a `<dialog>` (one that shows toasts over itself, as `OshiPicker` does) | see `account/OshiPicker.tsx` |
| `card-panel` | A card (`App.css`; "`.card-panel`" below) | `<section className="card-panel p-5">…</section>` |
| `max-w-page-wide`, `max-w-read` | The page widths: 1536px for a page, the top bar's own width, so its edges sit under the logo; 768px for a column of words. There is no third (a 1280px one went on 2026-12-30: its pages started further in than the logo). On a wide page, long text and art are capped where they are drawn. A rail beside a reading column adds its own width, as the FAQ's does | `<div className="mx-auto max-w-read px-4 py-8">` |

**A field is always a different tone from what it stands on, by itself.** `.field` paints
`--field-fill`. On the bare page that is the card's tone; `.card-panel`, `.popup`, every
`<dialog>` and `role="dialog"`, and the panels named in `pieces.css` section 7 turn it to the
page's tone. A new panel that looks like a card without wearing `card-panel` joins that list, or
its markup wears `fields-on-card`. A page-toned well inside a card wears `fields-on-page`.

**States come with the piece**: hover, pressed, the focus ring, and off (`disabled` or
`aria-disabled="true"`: a flat gray key with readable words, never `opacity-50`). A `btn` with
`aria-pressed="true"` or `aria-expanded="true"` shows it is on.

**Not these:** an on/off setting is `ToggleSwitch`; a long or pictured list is `PickerSelect`; a
screen's own places are `ScreenHeader`; `nav-control` and `tl-control` are the navbar's and the
Timeline bar's; Team Trials (`.tt-game`) wears the game's look; plan stickers, supporter badges,
rarities and skill colours keep their own marks.

The Encyclopedia's `.enc-chip` is `.chip` with a 12px word, from the same rule, and its
`EmptyNote` is `EmptyBox`. A page of admin markdown passes `<MarkdownContent pageHeadings>` to
get the headings above; other callers keep the plain ones.

**A theme restyles a piece through its tokens** (`--btn-*`, `--main-*`, `--danger-*`,
`--page-dim`), never with a rule on the class. The default family's come from the `--key-*` and
`--brand-*` roles below; Tracen and Winning Live set their own in `pieces.css`.

### The default family: one set of shapes for twelve themes

Every theme that is not Winning Live or Tracen (Dark, Gilded, Midnight, Pace, Violet, Teal,
Light, Blue, Green, Red, Purple, Pearl) shares one set of shapes (2026-11-24, owner). They are
the first section of `src/personalityThemes.css`, "The default family":

- **A control is a raised key**: a face one step above the card, a lit top edge, a seat.
- **The navbar's tabs sit in a well**, and the one you are on is solid brand.
- **A planner section's title sits on a quiet bar** (a pseudo-element behind the words).
- **The three add-banner buttons are filled in the theme's kind colours**, and the type
  tiles carry the same band.
- **Numbers sit in wells**, one step below the card. Carats are the one brand-coloured number.
- **The Timeline's "Stage banner" is a solid brand button**, and its controls and countdown
  pill are keys.
- **Radii are a step rounder**: 8 / 10 / 14px for `md` / `lg` / `xl`.

So the brand is spent in four places (the solid primary button, the tab you are on, carats,
links) and is no longer the outline of everything.

**How one set of rules draws twelve palettes: role tokens.** A family rule never names a
colour. It names a role (`--brand-ink`, `--key-face`, `--key-line`, `--key-lit`,
`--key-seat`, `--well-fill`, `--tabs-well`, `--bar-fill`, `--kind-*-band`, `--press-filter`),
and `index.css` ("The default family's roles") gives each role a value for dark themes and
one for light themes. Two blocks and not raw grays, because the light ramp is inverted and
not symmetrical: `gray-950` is LIGHTER than the page there, so "one step below the card"
is a different gray on each side.

- **A theme sets its own value for a role in its ordinary `[data-theme="x"]` block.** That
  works only because both role blocks are wrapped in `:where()`, which weighs nothing.
  Unwrapped, the family's selector would outweigh every theme block and a theme's own value
  would silently lose. Dark sets its brand ink, its well and its three kind bands this way.
- **The rules are scoped by exclusion**, `:root:not([data-theme="tracen"],
  [data-theme="winning-live"])`, written out on every rule. A new one-accent theme gets the
  shapes for free; a new palette theme adds its id to the exclusion (three places: the two
  role blocks and the rules). Never bare rules for the palette themes to override: Winning
  Live has no `.planner-section-title::before`, so a bare bar would leak into it.
- **Every repainted control restates its hover and its focus.** A rule there is unlayered,
  so it beats the element's own `hover:` and `focus:` utilities on any property it sets.
- `timelineCss.test.ts` fails if a family rule drops the scope or names a colour.

A change to these shapes is checked with the geometry check (`docs/timeline.md`): `--boxes`
on the themes it paints (paint may change, no box may move), and plain zero on Tracen and
Winning Live.

### The palette themes: Winning Live and Tracen

Twelve themes keep to one accent. These two (2026-11-17) use several colours, each with a job, and change shapes as well as colours. A theme is one of them when its `THEMES` entry
has a `palette` (the accent, then its Uma, Support and Step-Up colours): the picker lists
it ahead of the one-accent themes in its column (Tracen leads the light column as its
default), its swatch dot split between those colours.

| | Winning Live (dark) | Tracen (light) |
|---|---|---|
| Idea | the concert after the race | the game's own menus |
| Brand | yellow `#ffe45c` | deep green `#367500`; lime is paint only (below) |
| Uma / Support / Step-Up | cyan / lime / violet, bright fills with DARK ink | blue / **orange** / violet, tints with deep ink and a saturated band |
| Over budget | red-orange | hot pink, and pink is used for nothing else |
| A second colour | pink, only on the wordmark's "Carat" and the panel title | none |
| Type | Unbounded for `font-display` | Nunito for `font-display` and `font-sans`, weights a step heavier |
| Radius | `--radius-md` 12px, `-xl` 20px | 10px, 18px |

**Tracen Night, Tracen's dark pair, was removed on 2026-11-18** (the owner's call, after
a tester's verdict). A device with it saved moves to Winning Live and
saves that: `RETIRED_THEMES` in `themeStore.ts`, mirrored by `index.html`'s script and held
to it by `themeScript.test.ts`. **Removing any theme works this way**: delete its entry and
CSS, and add its id to that map with a replacement, for good. Without the entry its users
fall to the device default and their dead id stays stored. Tracen's colours that its shapes
read (key face and edge, tab tray and ink, stat-box face and edge, the numerals, the
shortfall pill) are still `--tracen-*` tokens in its `index.css` block, written for the pair.

**Their colours are tokens in `index.css` like any theme's; their shapes are in
`src/personalityThemes.css`**, imported last in `App.tsx`. That file's header carries its
three rules, which hold for any later theme of this kind:

1. **Paint only, never size.** An edge is a `box-shadow`, a strip is a background, and
   added padding is given back as a negative margin. The navbar's height, the pull field's
   44px and the banner table's tracks are all load-bearing.
2. **Hooks, never utilities.** The selectors name classes the components carry for this:
   `site-navbar`, `nav-tabs`, `nav-tab` / `nav-tab--active`, `nav-control`,
   `wordmark-second`, `planner-panel-title`, `planner-section-title`, `income-value` (with
   `data-income` on its tile), `add-banner-button--{uma,support,step-up}`, `hero-cta`,
   `forecast-shortfall`, plus the semantic classes `App.css` already had, and the
   Timeline's `tl-*` hooks (`docs/timeline.md`). The default family uses the same hooks. The one utility selector is the precedent
   `index.css` set, `.bg-brand.text-black` (the solid brand button).
3. **Read tokens for anything colorblind mode redraws**, so that mode keeps winning.

Four things a new palette theme has to get right, each learned on these two:

- **The brand token is text in hundreds of places.** Tracen's lime is 1.9:1 on white, so
  its `--color-brand` is the deep green and lime is painted on the solid brand button and
  the named hooks only, always with dark ink.
- **Kind and pull tokens go in the palette block, above the colorblind block**
  (`[data-colorblind-mode="true"]` has the same specificity, so a later block would beat
  it). What colorblind mode must also change for the theme goes in a two-attribute block
  after it: Winning Live gets its white ink back on the deep colorblind fills.
- **Bright kind fills flip the phone card's strip.** Its controls assume a deep fill under
  pale ink, so Winning Live gives the strip the light themes' `--tile-*` set and a dark
  stretch of the gray ramp, except under colorblind mode.
- **Tailwind's `rounded-*` and `font-*` utilities read `--radius-*` and
  `--font-weight-*`**, so a theme block can move them. Full pills stay on hooks: a pill
  radius on a textarea is a blob.

Tracen moves Support to orange (lime is the brand) and keeps on-pity green, which shares
a hue with its brand; the Green theme moved on-pity to blue for that, and blue is Uma
here. That one is the owner's to settle (`notes/theme-options.md`).

**A theme's page glow is a `--page-glow` value, never a page background.** One
`position: fixed` layer (`body::before`) paints it, and the page shells
(`#root > .bg-gray-900`) are transparent so it shows through. Admin Mode's own windows
(`[data-admin-chrome]`) are left out of that rule: the editor card is a `#root` child
with `bg-gray-900` too, and see-through it showed the page under its header. Both rules list the
glow themes explicitly. Dark (gold) and Pearl have no glow, so they get no layer:
any layer under the page costs text on the page background its subpixel
antialiasing on 1x screens in Chrome, a price only a theme with a glow should pay.
Never use
`background-attachment: fixed`: until 2026-10 every theme except the default painted
its glow that way, on `body` and on the shell, and scrolling repainted the viewport
twice per frame on the main thread (153 repaints in a 2,500px scroll on `/faq` at
phone size, against 2 for the default). That was the "other themes are laggy"
reports. The PAGE GLOW comment in `src/index.css` has the details.

**Surfaces are three tokens and one class (2026-10-18, the fill 2026-10-19).** A theme says
everything about its surfaces through `--color-edge` (a colour token, so it is the
`border-edge` utility), `--card-shadow` (a plain variable, because Tailwind writes shadow
utilities out literally and a theme could never override a `--shadow-*` token) and
`--card-fill` (a step above gray-800 on the dark themes, gray-800 itself on the light ones).
Use them by role:

| Surface | Classes |
|---|---|
| A card: any raised box on a page | `card-panel` (fill, edge, shadow, `rounded-xl`) |
| Anything painted to look like a card (a link tile, the gallery's SR/SSR edges) | `bg-(--card-fill)`, or `var(--card-fill)` in CSS |
| A card-shaped box that can't wear the class (the calculator's sheet frame paints gray-900) | `border border-edge shadow-(--card-shadow)` |
| A popover, dialog or drawer | `border border-edge` plus Tailwind's own `shadow-lg` / `shadow-2xl` |
| A quieter inset panel (a translucent `bg-gray-800/60`) | `border border-edge`, no shadow |

On Gilded, Midnight, Pace, Violet and Teal the edge is one shared low-alpha light with 5% of the
brand, about 1.5:1 against a card; Dark and Winning Live set a solid one of their own. A light
theme redraws it as solid tinted gray. `.card-panel` lives in `@layer components`, so a utility at
the call site beats it (`rounded-t-none` on a card welded to the strip above it, the scenario
card's `border-brand/40`, the delete-account card's red edge). Never re-skin surfaces by matching
utility classes in a theme block. Until 2026-10-18 every theme matched `.shadow-sm`, `.shadow-md`,
`.shadow-lg` and `.shadow-2xl` literally. So every toggle knob, segmented tab and dialog wore the
card shadow, a card without one of those utilities wore none, and the class sat unlayered, beating
every utility a caller put on it. The SURFACES comment in `src/index.css` has the values.

**One radius scale (2026-10-19): a control is `rounded-md`, a card is `rounded-xl`.** Both read
the theme's `--radius-*`: 8px and 14px on the default family, 10px and 18px on Tracen, 12px and
20px on Winning Live. Every button, input, select, textarea and button-shaped link is
`rounded-md`, the shared classes and strings included (`.btn`, `.field`, `NAV_BUTTON`,
`controlButtonClass`, `.input-currency`, `.pull-input`). Three things keep their own on purpose:
tiles (picker and team slots, link tiles) stay `rounded-lg`, a pill stays `rounded-full`, and
the navbar's profile trigger is `rounded-lg` so its edge is an even width around the avatar
inside it.

**A page's root never paints the page colour.** The shell already does, so a
`bg-gray-900` on a page's outer wrapper changes nothing on Dark and hides the glow on
every other theme. The calculator, Timeline and PvP roots carried one from 2026-08-06
until 2026-10, which is why those tabs showed no glow. Sticky bands and panels keep
their own backgrounds.

### Semantic status colors must be theme tokens, not palette classes

Tailwind's stock `green-400` / `red-500` are **not** theme-aware and measure ~1.35:1
contrast on the light theme. Any semantic status color that must survive a theme flip
belongs in `@theme` as its own token.

The `--color-pull-*` tokens (pull-count status, consumed by `.pull-input--*` in
`App.css`) are the worked example to copy. `--color-category-revival[-border]`
(`CategoryChip.tsx`, the Golden Week marker on a timeline section) follows the same
pattern: dark values in `@theme`, deepened counterparts under `[data-theme-mode="light"]`.
So do `--color-type-*` (the banner-row kinds), `--color-step-up` (every step-up marker,
including the Timeline strip's chip) and `--color-new-year` / `--color-campaign` (the
strip's text).

On light themes the pull-status fills are stronger than on dark (22% / 18% against 12%) and
the ok/over states get an inset ring, because a faint wash on a near-white field could not
be told apart from the neutral state.

A brand-derived tint would have been the obvious shortcut and is wrong here — the chip has
to read as "not the usual banner" against every theme's brand hue, and would vanish into
the card's existing brand-colored labels on all of them. Only the headline category
gets a hue; reruns and race-prep batches use the gray ramp so the one signal stays
meaningful.

### Gotcha: `@apply` in `App.css` cannot see custom `@theme` tokens

`App.css` opens with `@reference "tailwindcss"`, which loads only Tailwind's **stock**
theme. `@apply` there cannot resolve custom `@theme` tokens from `index.css`, and the
build fails with *"Cannot apply unknown utility class"*.

Reference such tokens as plain `var(--color-…)` instead.

(Stock names like `bg-gray-700` still work because the name exists upstream — the custom
value is substituted at runtime via the variable.)

The same limitation applies to the custom **variants** below: `@apply desktop-nav:…` in
`App.css` fails for exactly the same reason. Put those utilities in the JSX.

### Responsive: `desktop-nav:` / `app-shell:` for the chrome, `md:` only for cosmetics

Two custom variants are declared at the top of `index.css`. They exist because a
width-only breakpoint cannot tell a small laptop from **a phone in landscape
(~844×390) or a tablet in portrait (~820×1180)** — both clear `md:` (768px) while
being unable to hold either desktop layout.

| Variant | Condition | Governs |
|---|---|---|
| `desktop-nav:` | `min-width: 64rem` | mobile ⇄ desktop navbar |
| `app-shell:` | `min-width: 64rem` **and** `min-height: 32rem` | the fixed-height, internally-scrolling app shell in `ApplicationViews` |

The height half of `app-shell:` is the load-bearing part. Applied to a landscape phone,
the shell gives a ~330px scroll viewport *and* stops the document body from scrolling,
so the mobile browser's URL bar never auto-collapses — the cause of the "the calculator
won't scroll" reports. 32rem clears every phone in landscape (tallest ≈430px) while
staying below any real desktop or tablet window.

Plain `md:` is still fine for cosmetic tweaks (padding, font size, a 1-col → 2-col grid).
Use a named variant for anything that switches a whole layout.

The banner table is **not** on this list — see below.

### Three banner-row kinds, and where each is drawn

The planner has three kinds of row — Uma, Support and **Step Up** — and a row's kind is
carried on the `BannerRowType` tag, never inferred from which FK is set (see
`plannedBannerRowType`). Each kind's presentation lives in exactly one place:

| What | Where |
|---|---|
| Type badge + glyph (desktop) | `BannerTypeBadge` |
| Type glyph alone (mobile card) | `BannerTypeIcon`, same module |
| Small pill on the share picture | `BannerTypeChip`, same module |
| A staged paid row's uma/support and type buttons | `PaidBannerChoice`, `.paid-choice` in `App.css` |
| Fill + ink per kind (badge, chip AND mobile tile) | `--color-type-*` tokens in `index.css`, applied by `.banner-type-tab--*` / `.banner-type-chip--*` / `.banner-type-tile--*` in `App.css` |
| Mobile tile classes | `TYPE_STYLES` in `MobileBannerCard` |
| The "New … Banner" button | `ADD_BANNER_BUTTONS` in `CaratCalculator` |
| The options drawer's edge | `ROW_DRAWER_CLASS` in `BannerRow`, `.row-drawer--*` in `App.css` |
| Which catalogue the row's select offers | `bannersForRowType` in `bannerHelpers` |

Each kind has a fill and an ink token. Dark has deep fills of its own with pale ink, Winning
Live bright fills with dark ink, and the other dark themes the stock blue / green / purple-900
values with white ink; light themes swap in pastel fills with deep same-hue ink,
and colorblind mode redraws them blue / red in both modes. Everything drawn on the mobile
strip (the banner select, the note and delete buttons) reads `--tile-*` variables that
`.banner-type-tile` declares per mode, because white-on-dark alphas vanish on a pastel.

**A paid row's glyph is its banner's type**: a staircase, a ticket or a stamp. With no banner yet it
is none of them, so a staged one starts as a coin and becomes a horseshoe or a support card with a
solid diamond in it once uma or support is chosen (`unpicked` with `paidPool`). The diamond, not the
purple, is the difference: colorblind mode draws Support and paid rows in one red. The three buttons
wear the same glyphs, the coin on the paid one.

**The Uma and Support buttons are the larger ones**, since most rows are ordinary banners: 3 to 2 on
one line from `lg`, and below it the two share a line with a slimmer paid one under them.

Adding a fourth kind means touching each row of that table once. It used to mean finding
six hand-copied ternaries, any of which failed silently by rendering another kind's
treatment.

#### The derived-stats strip relabels per row

Two of the four stat boxes say something different on a step-up row:

| Box | Uma / Support | Step Up |
|---|---|---|
| 1 | Free/Tickets/Paid (see below) | **Step #** (`5x2-3`), or **Cost** on a guaranteed scout, or **Max Cost** on a Stamp Banner |
| 4 | Max Pulls | **Max Steps**, **Max Scouts**, or **Max Pulls** on a Stamp Banner |

The spreadsheet this grew from did it by swapping its column *headers*. Ours are global to the
table, so the swap lives in the per-row strip instead — where the meaning actually
changes. **Same four boxes at the same widths**: `--container-banner-table` does not move
for it, and must not.

**Box 1 names only the kinds of pull the plan uses.** Free is always there; Tickets and Paid
drop out of the label, the value and the tooltip together ("Free/Tickets" `120/30`, or "Free
Pulls" `120` alone). The answer is `pullSources` on the projection (`planPullSources` in
`useBannerResources.ts`), **one for the whole plan and never per row**, so the label reads the
same down the list; uma and support tickets count together for the same reason. A kind stays
when the settings (or any one row's option) spend it and the player holds some or has any
income of it, so a kind left out is 0 on every row.

The `# Pulls` input likewise keeps its column and changes what it counts, down to its
`aria-label` ("Number of steps") and its green threshold — every 5 rather than every 200,
because a step-up's unit of completion is a five-step round, not a pity counter. A guaranteed
scout is complete by itself, so any number you can afford is green. A Stamp Banner's pulls are green in fives
(`getPaidCountStatus`).

A step-up has no featured cards to thumbnail, so its images cell shows the **step 5 pick** (on
an untouched row the default, the most recent card), then the campaign's own art, and last a
typographic `★3` / `SSR` chip carrying the campaign's JP cutoff (`BannerArt`). With a different card
on a later climb it shows each of them, smaller, first pick first (`StepFivePictures`). Those are
buttons that choose the card the odds strip is about, so such a row has no picture link to the Timeline.
On a card narrower than `@xl` its select takes a line of its own under the pictures, from their left edge to the delete
button's right one (`MobileBannerCard`'s `nameBelow`): beside three pictures it had 44px for the name. A staged row
shows the campaign's art, else the chip with no cutoff. Phone cards spell the
cutoff out in the dates block, which has vertical room the `h-16` desktop track does not.

#### The Income & Resources panel on a phone

This panel is the first thing on the calculator page and it is a form, not a summary, so
on a phone (below 768px) it starts **collapsed**: the banner sheet below it is what most visits
are for. The exception is a player who has picked no rank yet (`incomeStartsOpenOnPhone`), and
a toggle is remembered until a reload. Its layout follows its own width, not the viewport's:
compact, then a middle layout from `@3xl` (48rem), then the desktop one from `@income-wide:`
(`--container-income-wide`, the banner table's token plus 2rem). Two consequences follow, and
both are load-bearing:

- **The header is the only thing a phone user sees**, so it has to look openable. A title
  with a chevron beside it reads as a title; the boxed chevron plus a `Show` / `Hide` word
  reads as a control. The word goes at `@income-wide:`: a desktop load has the panel already open,
  where a chevron beside a visible body is unambiguous.
- **The panel is square-cornered below `sm:`**, and its top corners are square at every width.
  The calculator's container carries the radius (`sm:rounded-b-xl`), and with only an 8px gutter
  either side on a phone the panel is all but full-bleed; a card's radius across a band that
  wide reads as a stray curve rather than a card.

Open, it used to run ~1690px on a 390px viewport: over four screens for four selects,
two toggles, eight fields and five figures. The rework took that to ~1070px (Monthly Shop
Tickets and Include Selector Purchases have joined it since), and the savings came from
the same idea applied four times: **a phone gets a denser arrangement of the same content,
never less of it.**

| Block | Phone | From `@income-wide:` |
|---|---|---|
| Competitive Progress | 2 lines per rank: icon, label, income badge; select below (ranks two by two from `@3xl`) | one 4-column grid row |
| Purchases | the two passes side by side, label over switch and badge | one line per pass once this column is 40rem wide (its own `@container`) |
| Current Resources | 2 columns, 24px icons, 11px labels, `w-14` fields (four across from `@3xl`) | 2 columns, full size, `w-20` fields |
| Average Monthly Income | a row list, label left / figure right | tiles, label over figure |

The rank rows are the subtle one. All four ranks live in **one** grid so their columns line
up on desktop, which means `order` (container-wide) cannot move a single rank's badge onto
its label's line. Each rank therefore owns a wrapper that is a `flex` row on a phone and
`@income-wide:contents` above it — `display: contents` dissolves the wrapper so its children join
the parent grid exactly as they did before. Reach for that pairing whenever a phone needs per-item
grouping that desktop needs flattened.

#### The banner select must read as a control, not a title

On the card, the banner select sits in the coloured header where the row's name belongs,
and it used to be styled to disappear into it — transparent fill, transparent border, a
lone chevron. A chosen banner then read as the card's title, which was the intent; an
**unchosen** one read as a title too, which was not. The empty state is exactly where the
control has to look clickable, and it was the least obvious of the two.

Two things fix it together, and neither works alone:

- **The control is a field.** Translucent black fill, a white-alpha border (light themes swap
  both, through `--tile-control-*`), and a real focus state. Alphas rather than theme tokens
  because this control has three different backgrounds to read against — the row's type colour,
  blue / green / purple (or blue / red in colorblind mode) from `TYPE_STYLES` — and no single
  token suits all three. The old style also set `boxShadow: "none"` unconditionally, which took
  the keyboard focus ring with it.
- **The placeholder is an action.** `Target Support Banner` is a noun phrase and reads as a
  heading; `Select a support banner…` reads as an empty field. Same string on the desktop
  select, which shares the call site.

The field's border and padding come out of the banner name, which is the first thing in
this header to ellipsis. That is why the gutters around it are as tight as they are
(`px-1`/`gap-0.5` on the thumbnail rail, `mr-1` on the delete button, 3px on the chevron):
they were retuned to hand the name back the ~14px the border cost it. Widen any of them
and the name starts truncating a word earlier.

#### Recommended banners in the select

A banner an editor has ticked as Recommended gets a filled gold star before its name, in
the open menu and on the chosen value alike (`RecommendedMark`), and its menu row gets a
gold wash with a gold bar down the left (`withRecommendedOption` in
`utils/reactSelectStyles.ts` — one helper for both rows, so the two selects can't drift).
The list stays in date order: the star is how a pick stands out, not its position.

- The wash is a background *image* over the option's existing gray, and the bar an inset
  box-shadow. The gray keeps following the theme and the hover state, and the bar takes
  no width, so a starred label never sits a few pixels right of its neighbours.
- The "(in calculator)" / "(staged)" greying wins: such an option keeps a muted star and
  gets no wash, because a banner already in the plan is no longer a suggestion.
- Read the flag through `isRecommendedBanner(banner, rowType)`, never
  `banner.is_recommended`. It narrows on the row kind (a step-up has no flag), and reads a
  missing field as `false` for the deploy window where the frontend runs ahead of the API.

#### The phone card is four bands, and each one owns its own padding

`MobileBannerCard` stacks four full-bleed bands: the coloured identity header, a
dates/pulls/reserved row, the derived-stats strip, and the odds. (On a wide card the stats move
up into the dates row: "The wide card", below.) Nothing is inset inside
anything else, and the `stats` and `summary` slots are handed to the caller **edge to edge**: the
card adds no gutter of its own. `BannerRow` fills them with the stats and the odds, two strips that
want to read as bands; `StagedBannerRow` has no stats and fills it with a confirm button that wants a gutter and adds
its own `p-3`. A thin "Hide odds" / "Show odds" bar above the odds folds them on every phone
card at once (`usePhoneOddsHidden`). A shared `p-3` in the card charged 24px of
height to every row to satisfy only one of them.

**A staged card is three bands, not four**: `StagedBannerRow` passes no odds, so the phone loses
the strip on a row that isn't in the calculator yet. Because the confirm button is then the card's
last band, it carries a full `p-3` rather than the `p-3 pb-0` it used while the odds strip
supplied the bottom gutter.

**The desktop table shows no stats or odds on staged rows either**, via
`.banner-grid--staged` (App.css): eight tracks where `.banner-grid` has nine. The
derived-stats width goes to the banner select, and the confirm button sits in the MLB
track. Every track from # Pulls rightward matches the calculator table's, so the staged
pulls and copies fields sit directly above the calculator's, and Add to calculator sits
above the odds. Both templates have the same fixed sum and the same one flexible track
(`minmax(14rem, 1fr)`) in the same place, so this holds at every width. Only the dates
column is offset, by the wider select. `min-width` is inherited unchanged, so the staged
table stays exactly as wide as the calculator table below it and the `@banner-table:`
switch point still governs both. The staging header row in `CaratCalculator` carries the
same modifier — both, or the header drifts out of alignment with the rows it labels.

The staged select track must stay a fixed size, never a `1fr`. A bare `1fr` is
`minmax(auto, 1fr)`, and the auto floor grows the track to the cell's min-content — which,
for react-select's `nowrap` label, is the whole banner name. When the select was the
flexible track, the 242-character Golden Week revival ran the staged row 2450px wide
inside a 1470px container and clipped the pulls field, the reserved field, the confirm
button and the discard button off the right edge. A definite size clamps that minimum
away, as it always has on the calculator table's `10.5rem` select. (If a select track ever
has to flex again, spell it `minmax(0, 1fr)`.)

The staged surfaces are tinted with `.staged-surface` / `.staged-surface-header`, a
`color-mix` of `--color-staging` into the live gray ramp. The tint is a **background**
rather than the more obvious border or inset: the staging `@container` element's width is
what the container query measures, so anything with horizontal cost would move the
card/table switch point.

Four rules keep the phone card short, and each replaced something that measurably didn't
fit at 390px:

- **The dates always stack**, at every card width. `Start:` / `End:` side by side want
  ~234px and the date column can only spare ~150 of a 390px viewport, so "End: …" used to
  slide underneath the pulls field and read as clipped. A range that runs down at one
  width and across at the next is also harder to scan than one that always runs down, and
  the desktop table stacks them too — it renders its own pair, not `dateDisplay`. There is
  no "Dates" caps label for the same width reason; `Start:` and `End:` label the column
  well enough alone.
- **The pull ceiling sits beside the pulls field, not in the strip.** "Max Pulls" (or
  "Max Steps") is the bound the field is judged against, and reading it three bands down
  meant looking away from the number you were editing. It is `MobileBannerCard`'s
  `maxCount` slot, built from `derivedStats[3]` so the step-up relabel keeps happening in
  one place, and it shows at every card width (only the desktop table keeps the four-box strip). A
  **staged** row passes no `maxCount` at all: it has no projection yet (`useBannerResources`
  hasn't run for it), so there is no ceiling to name, and its band has three tracks, not four.
  It has no stats either, so it keeps its phone layout at every card width.
- **The stats strip is three across in one row.** With the fourth box moved up beside the
  pulls field, the remaining three fit a single row instead of two. Their labels wrap
  rather than truncate — a ~320px card gives each box about 93px, which is exactly what
  "Free/Tickets/Paid" wants — so never put `truncate` on a stat label or value.
- **The odds strip is six across at every width** — on a sheet row, which is the only kind
  of card that shows it. Wrapping to 3x2 below `sm:` doubled its height for cells needing
  ~30px each; a 320px card still gives every one ~53px, which is more than the desktop
  table's own 14rem track manages.

Together those took a phone row from ~370px to ~225px — roughly four rows per screen
instead of two.

**The wide card.** From `@card-wide:` (`--container-card-wide`, 42rem) the three stats leave their
band and stand between the dates and Max Pulls, so a row on a tablet is one band shorter. The odds
stay behind their own bar.

- **It is a container query on the sheet's `@container`, the box `@banner-table:` measures too.**
  That is what makes a second layout safe here. An earlier one hung off the viewport's `sm:` while
  the card/table switch measured the container, so the two disagreed about which layout a row was
  in, and it was removed. Phone card, wide card and table are now three ranges of one width.
  Nothing inside the card may key off the viewport, only an `@` variant.
- **One node, moved by the grid.** The stats are the dates row's last grid child: full width on a
  row of their own, or column 2 of the first row. Never render a second copy for the wide card; a
  screen reader would read both.
- **Only the stats' track flexes.** The dates (9rem), Max Pulls and the two fields are fixed, so the
  boxes sit in the same place on every row of a list, whichever kind it is.
- **42rem is the width where the longest values fit** (the sum is beside the token in `index.css`),
  and a small tablet held upright gives the sheet only 678 to 702px, so there is no room to raise it.

**Only the layout on show is built** (`hooks/useSheetLayouts.ts`). The CSS still switches between card
and table; the hook reads which one it is showing off two empty marks in the sheet's `@container` and
hands `BannerRow` that one as `layouts`, so a row costs about half the elements. When the sheet
crosses the width, the other layout is **added** before the frame is painted and the first one stays
hidden, as both used to: an open list or a half-typed note is still there on the way back. Never take
a layout out once a player has been in it. With nothing to measure (tests) both are built.

The one width the phone card cannot simply absorb is ~320px, where the date line wants 3px
more than its column has. That is handled with a container-query variant on the date text
(`@max-[18rem]:text-[11px]`), not a media query: the question is how wide *this card* is,
and the card is already inside the `@container` that decides card-vs-table.

**The images cell is a link to the row's banner window on the Timeline** — on every row
kind including step-ups and staged rows, and inert only on a row with no banner picked
yet. See `timeline.md` ("Deep links from the sheet to the Timeline"). The `<Link>` carries the
cell's own flex box so it adds no width (`--container-banner-table` does not move for it), and it
is *inside* the `relative` cell, which is what keeps `ExtraCardsBadge`'s absolute positioning
resolving against the cell as before. On phone cards the href is passed to `MobileBannerCard`
rather than the caller wrapping `imagesSlot`, because the ordinary rows render their thumbnails
inside that component and never go through the slot.

### The banner table: one width token, and it must never scroll

`.banner-grid` in `App.css` owns every column width in the desktop banner table. Both
header rows (`CaratCalculator`) and both row bodies (`BannerRow`, `StagedBannerRow`)
apply it. **Never re-declare a width on a cell** — that is what this class replaced, and
four hand-copied sets of `w-*` utilities are how headers drift out of alignment with the
rows they label.

**The table is never horizontally scrollable.** The moment it doesn't fit, every row
falls back to `MobileBannerCard`. A row whose `# Pulls` input and delete button sit past
a scroll fold is the bug this design exists to prevent — those are the two controls the
page exists for.

That guarantee is enforced by a single token in `index.css`:

```css
--container-banner-table: 76.625rem;  /* 1002px of fixed tracks + the MLB column's 14rem floor */
```

Both sides of the switch read it, so they cannot disagree:

- `.banner-grid` sets `min-width: var(--container-banner-table)`
- Tailwind generates the `@banner-table:` **container-query** variant from it, because
  `--container-*` is the namespace container-query variants come from

A container query, not a media query, because the question is *"does the table's own box
fit the table"* — measured after the page's `max-width`, margins, borders and any
scrollbar have taken their cut. Deriving the equivalent viewport width by hand is easy to
get wrong (the gutters and borders add 66px to the token, and a classic scrollbar moves it
again). The wrapper carrying `@container` is in `CaratCalculator`,
one per section, around the header **and** its rows.

**Adding a column:** add the track to `.banner-grid`, add its width to
`--container-banner-table`, add one `<div>` to each header and one cell to each row body. Two
copies of the number follow by hand, because a container query can't read a variable:
`--container-income-wide` (the same amount) and the `@container (min-width: 76.625rem)` under
`.row-arrival` in `App.css`. The switch point then moves on its own — the table simply starts
yielding to cards a little sooner.

**There is a hard ceiling on that token**, and overshooting it does not degrade
gracefully — it makes the table *disappear*. Set it above what the shell can hand the
table and the container query never matches at any viewport width, so every row silently
falls back to `MobileBannerCard`.

The ceiling was **1214px (75.875rem)** while the calculator sat in `.page-container`'s
`lg:max-w-7xl` (1280px, minus `mx-4` = 32, the panel border = 2, and `mx-4` again = 32);
a 76rem value did exactly this, missing by 2px. The calculator has since moved to the wide
pages' `max-w-page-wide` canvas (1536px, `CaratCalculator.tsx`), whose own gutter is outside that
width, so today the ceiling is 1502px (93.875rem): 1536 less the border and the sheet's `mx-4`.

Raising the token is still the wrong lever even below the ceiling: it is the minimum
width at which cards become the spreadsheet, so every increase makes the table yield to
cards on more screens. The Reserved column stayed at `5rem` for exactly this reason when
it gained a funding hint beneath its input — the hint was abbreviated (`2s 1c`, full text
in its `title`) instead of the track being widened.

So prefer **reclaiming measured slack from existing tracks** over raising the token. When
the derived-stats strip grew to four boxes, most of its space came from the images track
(144px holding two `h-14` thumbnails that need 126) and the select track. Measure before
you trim — the type badge needs 72px for "SUPPORT" and the date cell needs 108px with its
compact gutter for `Start: 2026/12/31`.

**Don't fund a track from the MLB column's `14rem` floor.** Six cells of `100.0%` want
~305px, so 14rem is already a deliberate squeeze, and it is also the only track that
absorbs surplus width above the switch point.

A track can also run out of room **vertically**. Two of `BannerRow`'s cells break the row's
`py-2`. The MLB cell uses `py-1` when the odds strip carries its caption line. The Reserved cell:
its `h-11` input, a 2px gap and the 12.5px funding hint need 58.5px and `py-2` leaves only 48px
inside the `h-16` row, so it uses `py-0.5` for 60px. Don't normalise it back to match its
neighbours — the hint clips. `StagedBannerRow`'s copy renders no hint and correctly keeps `py-2`.

**The four bordered boxes across a planner row are the same height, and that is
deliberate.** `.pull-input` is `h-11` because 44px is what the derived-stats box measures
(12px of `py-1.5`, a 12.5px label, a 17.5px value, 2px of border), and the MLB strip is
within a pixel of it at 45px. It is the row's one horizontal rhythm, and it is easy to
break by eye: the field was `h-9` for a long time and read as sitting in a dip between its
neighbours. Re-measure the stats box before you move it.

### The bulk-adjust pad (`CountStepper`)

The `# Pulls` field (and the copies field, and the row options' count boxes) opens a pad of bulk-adjust buttons, so a count can go
to 600 without sixty presses of ↑. It is deliberately **not** a set of `+100/-100`
buttons in the column: that column is `5rem`, the table's width is capped
(`--container-banner-table`, above), and four buttons plus a field want ~11.5rem. A pad
that opens costs the grid nothing.

Four things about it are load-bearing:

- **It portals into the app's scroller (`[data-app-scroller]`) and positions itself from the
  anchor's rect.** The in-flow `relative`/`absolute` idiom the navbar's menus use cannot work
  here: the sheet sits inside an `overflow-hidden` panel (`CaratCalculator`), which clips the pad
  on the last row, and its rows are `motion.div`s carrying `layout` transforms, against which a
  `position: fixed` fallback would resolve instead of the viewport. In the scroller the pad is
  `absolute`, so it scrolls with its row on the compositor; a `fixed` one on `<body>`, which it
  was until 2026-10-27, caught up a frame late (still the fallback on a page with no scroller).
  It re-places on `scroll` (capture phase) and `resize` for its above/below flip. It opens below
  the field, left-aligned to it with a caret, and above it on the planner's last row
  (`preferAbove`).
- **Focus is the only trigger, and the pad adds no chrome to the row.** It opens when the
  field takes focus — which is what you were doing anyway to type in it, on touch as much
  as with a mouse — and closes on focus-out, Escape, or an outside pointerdown. It carried
  a chevron button under the field at first; that bought discoverability at the price of
  pushing the input out of line with the row's other bordered boxes on **every** row,
  permanently, to advertise something learned once. Don't reintroduce one.
- **Chips suppress `mousedown` at the panel, not per chip,** so focus never leaves the
  input. That is what lets you click four in a row and keep the arrow keys live
  afterwards — and the panel-level handler is what stops a press on the pad's own dead
  space blurring the field and closing it mid-use.
- **The quantities are per row kind.** `buildCountChips` in `utils/countChips.ts` is the
  one place this is decided:

  | Row | Pad | Why |
  |---|---|---|
  | Uma | `−100 −10 +10 +100 \| Last pity, Next pity` | one copy is the whole goal, so nobody plans past the first pity; half a pity is the useful coarse step |
  | Support | `−200 +200 \| Last pity, Next pity` | plans move in whole pities (`PULLS_PER_PITY_COPY`) |
  | Step Up | `−5 +5 \| Limit N \| Next round` | counts *steps*, bought a round at a time |
  | Copies field | `−1 +1` | the range is 0-5 (`buildCopyChips`) |
  | Row options: free pulls left | `−10 +10 \| Auto`, or `−1 +1 \| Auto` | one day's worth (`freePullsPerDay`: 20 or more come ten a day), up to the banner's own number |
  | Row options: pulled so far | `−200 −10 +10 +200` | a multi or a whole exchange, the same on uma and support rows |
  | Row options: tickets | `−10 −1 +1 +10` | singles, or a multi; the Auto button beside the box is the way back |
  | Row options: daily paid pulls | `−1 +1 \| Auto` | one a day, up to the banner's days |
  | Current Resources items | `−1 +1` | tickets, crystals and shards come one at a time (`ITEM_CHIPS`) |
  | Selectors, discounted packs | `−1 +1 \| Max N` | the pack has a purchase limit (`buildQuantityChips`) |

  The row options' boxes come from `boxSteps`, which builds a box's pad and its arrow keys
  together (`BoxSteps`). "Auto" is `CountStepper`'s own chip (`auto`), since a `CountChip` can
  only answer with a number and automatic is null.

  Both pity chips count the pulls made on the banner so far (`priorPulls`). "Next pity"
  always moves on; "Last pity" rounds down and greys out when the row is on an exchange
  already or has no lower one to stop on.

  Pull rows have **no Max chip**: the Max Pulls tile beside the field already shows the
  number. A step-up's **Limit** is what the banner *sells* (`max_steps`, i.e.
  `banner_count * 5`), never what is affordable, and is named differently from the
  affordable "Max Steps" tile on purpose. `NumberField`'s `mediumStep` / `largeStep` are
  the keyboard mirror (`coarsePullDelta` feeds both), advertised in the pad's title; a
  step-up gets no Ctrl shortcut at all.

**It needs no phone-specific wiring, but it does need one phone-specific
allowance.** The card and the desktop cell render the *same* `pullsInput` node, so the
pad, its chips and its per-kind quantities come to both for free — but:

- **`place()` re-runs on `visualViewport` `resize` and `scroll`, not just `window`'s.**
  Focus is what opens the pad, and on a phone that same focus raises the OS keypad — which
  animates in *after* the first placement, and which iOS does not report through
  `window.resize`. Without those listeners the pad is placed against the full-height
  viewport, decides it fits below, and is then covered by the keypad.

Chips are `h-7` on a phone too (`h-9` until 2026-09-04), so the pad is one row about 38px tall
and hides less of the rows it is adjusting. The one exception is the phone card's row options
(`roomy`): 44px chips, matching every other control in that panel.

There is no hover affordance to lose on touch, because there is no hover affordance at
all — tapping the field focuses it, and focus is the trigger.

No chip reads the affordable ceiling. **The deltas step straight past it**: over-planning is
surfaced as a red field, never rewritten, which is the same contract `handlePullCountChange`
keeps. A staged row has the same pads, but no projection yet, so its field never turns red and
it draws no odds strip.

**Column labels may be icons instead of text.** Reserved is the first one: it shows the
selector ticket (`/item_icon_00131.png`) and the SSR crystal (`/item_icon_00144.png`), the
two resources `allocateReservedCopies` can spend. Game-resource icons are served from
`public/` by root-absolute path with no import — the same convention `IncomeForm` uses for
its Current Resources rows — and each carries a meaningful `alt`.

An icon label must also keep a `sr-only` text label: a `title` on a `div` is not reliably
announced, so without the span the column has no accessible name at all.

Both come from `components/carat-calculator/ReservedColumnIcons.tsx`, which returns a
fragment so each call site owns its wrapper, and exports `RESERVED_COLUMN_TITLE` so the
tooltip wording stays one string. **A column label appears in three places** — the staging
header, the calculator header (both in `CaratCalculator`) and the mobile card's cell label
in `MobileBannerCard`. Changing only the headers leaves the phone showing the old text. Sizes
differ deliberately: `w-5` in the headers against `text-xs`, `w-4` on the card where the
neighbouring "Pulls" label is 10px.

### Staging is a scratch space, and has to look like one

The planner has two stacked sections: **Staging** (rows being filled in) and **Calculator**
(rows that actually count). Users repeatedly read the first as the second, planned a banner,
and never pressed the button that counted it. Five things carry the distinction, and they
are load-bearing together rather than individually:

- **Vocabulary.** The confirm button says **"Add to calculator"**, the section it lands in
  is labelled **CALCULATOR**, and the top buttons say **"New … Banner"**, not "Add". The
  old pairing — "Add Uma Banner" followed by a second "Add to sheet" — made the first click
  read as a completed action. "Sheet" is avoided in UI copy entirely now, because it also
  meant the Google Sheet the site grew from; in *code comments* it can mean either that or the
  calculator's own table.
- **Both headings are gated separately** (`showStagingLabel` / `showCalculatorLabel`). They
  used to share one flag requiring both sections to be populated, which hid the STAGING
  heading from the only people who needed it — a first-time user has an empty calculator,
  so their first staged banner rendered an unlabelled table. Never re-merge these.
- **The calculator section renders while empty** whenever something is staged, showing a
  placeholder that names the button. "This is staging, not the calculator" is unlearnable
  when the calculator isn't on screen to be compared against. With nothing staged *and*
  nothing planned, neither section draws; a "Your plan is empty" card stands there instead.
- **The amber wash** (`--color-staging`, `.staged-surface`) — the pre-attentive half. See
  the banner-table section above for why it is a background and not a border.
- **The hint line states the consequence**, not just the name: staged rows aren't counted,
  and are lost on reload. That sentence is what actually corrects the misunderstanding;
  everything else just gets it read.

**Staged rows are deliberately not persisted** — no localStorage, no sessionStorage, never
PATCHed. Confirmed rows persist (on the account, or on the device for a guest: see
`state-and-guest-mode.md`); a staged row is one being tried, and one that came back from a reload
would blur the line between "in my plan" and "thinking about it". The impermanence is stated in
the UI instead. `CalculatorProvider` carries this reasoning at the `stagedBanners` declaration.

### Section bands: scenarios and anniversaries between planner rows

`PlannerSectionBand` draws a full-width centred band between rows of the sheet, marking the
scenarios and anniversaries occurring between the first and last planned banner.
`utils/plannerSections.ts` builds the render list.

- **Scenario bands only — `SCENARIO_BANDS_ONLY`, a constant, not a setting.** There is no
  UI to turn anniversary bands on. A scenario launch changes how the game is played, which
  is the landmark a planner navigates by; anniversaries recur on a schedule the user
  already knows, and banding them doubles the number of interruptions in the sheet.
- **`buildPlannerRows` filters by kind BEFORE placement**, via its optional fourth argument
  (`PlannerBandVisibility`, a `Record` keyed on marker kind so a new kind can't be added
  without a decision). Filtering after placement would leave a scenario rendering as the
  second line of a band whose anniversary first line had been hidden. Told nothing, the
  builder builds everything; the call site states which kinds ship. That parameter and its
  tests are what make a future settings surface a matter of passing a different record
  rather than reworking placement.

- **The band is not `.banner-grid` and adds no track.** It spans the row stack as a plain
  `w-full` block, which is what keeps `--container-banner-table` (and its hard ceiling)
  out of it. That also means one component serves both display modes — the stack renders
  mobile cards below the container width and table rows above it.
- **`buildPlannerRows` carries each row's ORIGINAL index.** `bannerResources` is positional
  against `userPlannedBannerData`, so reading it by position in the *banded* list
  mis-attributes every row's resources the moment a band appears. There is a test on this.
- **Placement**: a scenario pins immediately above its own launch banner (its start date IS
  that banner's), whatever else shares that instant; everything else places before the
  first row starting on or after it. Markers landing at one point collapse into a single
  band, **scenarios above anniversaries** — they routinely launch together, and the
  scenario is the larger statement.
- **An anniversary bands at its `main_start_date`, not its `start_date`.** The campaign
  opens with a Part 1 of login rewards announcing the anniversary; the anniversary itself
  is Part 2, roughly ten days later, and the band marks the event rather than the run-up.
  The Timeline's campaign card (`EventMarkerCard`) places on the same date for the same
  reason, so the two surfaces agree — it just also states the campaign's full window,
  reading "<the anniversary opens> through <the campaign closes>". Read it as
  `main_start_date ?? start_date`; the two are the same instant for New Year campaigns and
  one-off promotions.
- **Each line links to the same landmark's card on the Timeline** (see "Deep links from the
  sheet to the Timeline" in `timeline.md`). The whole strip is the anchor, not the label — the row
  is otherwise empty, so a text-width target in a full-width band is needlessly hard to hit — and
  the affordance is a hover underline plus a faint wash, with **no arrow glyph**: the one thing
  distinguishing a scenario line from an anniversary one is having no icon.
- Bands are calculator-only; the staging area is a scratch space and gets none. A
  calculator of fewer than two rows gets none either — there is no "between".
- **A band of more than three lines folds** (`FOLD_ABOVE`) to its first line and a "Show N
  more" button; one opened stays open until a reload.
- Colour is the `--color-brand` token (`text-brand` / `bg-brand/10`), never a literal gold,
  so it survives the light-theme flip. The two kinds differ by **weight, hue and the
  anniversary's sparkle** — a scenario line carries no icon at all — see the note above on
  only the headline signal getting a colour.
- **Strip fills alternate per DATE, not per line.** A band collapses markers by insertion
  point, so it can hold two moments *or* two lines that are the same moment (a scenario
  launching the day an anniversary lands — the common case, since scenarios usually debut
  alongside one, and reachable again the moment anniversary bands are turned back on). One
  fill therefore means "one date" and a change of fill means "a different one". Grouped on
  the **UTC** calendar day, like everything else in the
  projection, so the striping can't vary by the viewer's timezone.

This is deliberately not `AnniversaryEventStrip`, whose `rounded-t-xl border-b-0` geometry
exists to weld onto the top of a timeline card and which is left-aligned.

### Marked umas between planner rows

The umas a player marked on Legend Races stand between the calculator's rows as thin lines, each on the day she has
her Star Pieces (`utils/legendLines.ts`, `hooks/useLegendLines.ts`, `carat-calculator/LegendLine.tsx`).

- **The days are the Legend Races page's own** (`useStarPieces` on the clock, `useNow`), never the projection's instant:
  "Balances as of" would give one uma two days. Ready already, no count typed or no date for her race: no line.
- **A step after `buildPlannerRows`, for the calculator's list alone** (`SheetRow`). The share picture and a posted or
  shared plan draw `PlannerRow`s, which can't hold a line. Banner rows go through by identity with their index, so no
  figure moves.
- A line stands before the first row that starts after her day, or below the last one. A plan with no banner has none.
- **Each line is a keyed row of its own, not one row for a group.** Deleting the banner between two groups makes them
  one: a row per group drew its umas twice for a moment and made them jump. So a line keeps its element wherever it goes.
  The key names the plan too: opening another plan, her line leaves with that plan's banners.
  Its Framer Motion `layout` is `"position"`: the last of a group gains an edge on a phone, and plain `layout` would
  draw it stretched.
- **More than three in one place fold** to the first and "Show N more umas", the bands' rule; one opened stays open
  until a reload (`useRememberedOpens`).
- On the table a line takes `.banner-grid`'s own columns. On a phone it is one line across, and the lines of a group touch.
- **The switch is the "Marked umas" tick over the rows**, there only for somebody with a line to show. It starts on and is
  remembered on the device (`services/legendLinesStore.ts`, `uma-planner-legend-lines`). It isn't in Projection Settings:
  those are account columns that change the numbers, and this changes none.

### Uma frames (`components/FramedUma.tsx`)

**Every uma the site draws is its borderless art inside the site's own frame. This is a
site-wide rule (owner, 2026-10-14): an exception exists only when the owner names one.**
Today that covers the calculator rows (desktop, staged, mobile, a step-up's step 5 pick),
the Timeline's featured tiles, the Daily Legend Races tab, the Selectors page and both its
pickers, the PvP guide's uma tiles, the guide picks panel, the team builder and the team window, the PvP card
picker, the PvP gallery (its posters' avatars included), a shared plan's landing page, the
favorites card and picker on the account page, the Collection, Rankings, the Encyclopedia and
its hover cards, Community plans, the course map, site search, the home page's supporter list
and Admin Mode's library.

**The owner's exceptions** (2026-10-14) draw the same borderless art with NO frame
(`FramedUma frame={false}`, `Avatar framed={false}`;
`.uma-frame--bare` in App.css):

- the navbar's profile menu (the trigger and the menu's own avatar);
- the account page, except the "Your favorite uma musume" card and the favorites picker
  it opens: the header avatar is bare. (Its posts list was too, until it became the Your
  posts page, which is framed like the rest of the site.)
- the Team Trials planner, everything under `.tt-game` (2026-12-11): the game's own round
  portrait (`RoundPortrait`) and the Aces' busts. The Rankings tab about Team Trials uses
  `FramedUma`.

(The Selectors page was an exception for a moment on 2026-10-14 and was taken back the same
day: it is framed.) The art is the API's `portrait` (borderless,
else bordered); never the bordered `image`, whose baked-in rarity border would sit inside
ours. A route that sends an uma sends `portrait` with it (`/calculator-data`, the PvP guide,
the PvP catalogue; `GET /umas` and the account's oshis send the portrait as `image`).

- **Two frames**, SVGs in `src/assets/`: `uma-frame.svg` (silver) for everyone and
  `uma-frame-oshi.svg` (the rainbow) for EVERY OUTFIT of each favorite their tier covers
  (`useOshiIds`, owner 2026-10-16: a favorite Oguri Cap frames Oguri Cap (Christmas) too,
  on every page). The server resolves the outfits (`account.oshi_uma_ids`, by
  `game_id // 100`); the client only tests membership. App.css ("Uma frames") lays the
  frame over the art, and **the art fills the frame's box at exactly its size. Never shrink
  or inset it.** The portraits are the game's cut, with rounded bottom corners baked into
  the picture as transparency; at full size the frame's 24-unit band hides them with about
  2 units to spare, and even at 99.5% they show. Web #379 drew the art at 96.85% and every
  uma that reaches her bottom corners got a dark gap in both, on every device (v2.17,
  2026-11-17). Only the grey square behind the art (a missing picture, the art's transparent
  background) sits 12 units inside the frame's outer edge, under the band: a flat colour has
  no corners to expose. A bare frame's square fills the box.
  `className` only sizes the square (`w-14`, `h-full`), and it MUST size it: the art is
  absolutely positioned, so it gives the frame no size of its own.
  **The art's outer 12 units are not painted** (`clip-path` on the `<img>`; the band covers
  that strip anyway). WebKit, so every browser on an iPhone, draws the frame (a CSS
  background) up to one device pixel short of the box on the right and bottom when the box
  isn't a whole number of device pixels wide, while the `<img>` fills it: a line of art
  showed past the frame on the fluid PvP and Encyclopedia tiles at the default zoom (team
  board "Issues with Uma SVG Alignment on iOS", 2026-11-17). Reproduced and fixed in a Linux
  WebKit at 402 px and 3x (2026-11-18): 29 tile widths, both frames, sizes down to 16 px and
  the share picture. Web #376 (the art's sizing) was not the cause. A frame change gets the
  same WebKit run before it ships (`npx playwright-core install webkit`; Chrome never shows
  this).
- **Layered art** (`layers`, the API's `portrait_layers`; notes/layered-uma-art-plan.md,
  2026-11-20). An uma with layered art is three layers: the art's base, the frame, then
  a foreground with whatever sticks out past the frame (ears, hair, hats), drawn OVER it.
  The foreground's canvas is the frame's box plus a sixth above and 16/360 each side
  (`.uma-frame__over`, App.css), and it sits outside the tile's box on purpose: layout never
  grows, so a caller that clips or packs rows tight leaves the room itself. The ones that do:
  the Timeline's featured tiles and the guide's uma tiles (a headroom strip, `aspect-[6/1]`),
  the selector pick tile and the step-up slots (no clip on an uma), My Team's spot header,
  Guide Picks' row gap, the team window, the share picture's columns, and the phone
  Encyclopedia hero (`:has(.uma-frame--layered)`). Without `layers`, or with the frame off,
  `FramedUma` draws `src` as before: the frameless places keep the borderless art (owner,
  2026-11-18). The base keeps the img clip above: it sits under the opaque band, so it
  hides nothing and keeps the WebKit fix. A route that sends `portrait` sends
  `portrait_layers` beside it; pass it wherever the `src` comes from (`layers={x.portrait_layers}`).
- **Small copies** (`utils/smallArt.ts`). The API sends a second, lighter file beside a heavy one:
  `portrait_layers_small` (192px, a third of the weight) for an uma's layered art, `image_small`
  (480px) for a race, campaign or scenario picture. Null until one is made, and then the full file
  is drawn as before. Pass it wherever the full one goes (`small={x.portrait_layers_small}`; a plain
  `<img>` spreads `smallCopy(...)`), and the browser takes it only where it has a pixel for each of
  the screen's: up to 64px wide on a phone (3x), 96px on a 2x laptop, 192px on a plain monitor. So a
  tile on a phone's list still loads the full art, on purpose: the copy would look soft there.
  The browser has to know how wide the picture is drawn. `FramedUma` reads it from a class
  like `w-14`; a width that comes from a stylesheet or the parent (`w-full`) needs `sizes`, and
  without it nothing small is ever loaded. Too small a `sizes` is a blurry picture, so round up.
  Pictures made to share always use the full file (`shareImage.ts` drops the `srcset`).
- **Support cards are not `FramedUma`**: in the PvP places they are `FramedCard` ("Card
  frames" below), elsewhere their own bordered picture. A list that can
  hold either pool decides per item from data, never from shape: a catalogue option's
  `portrait` is set only for umas (`EligibleCard`, `PvpCardPicker`'s items carry `card`
  for a support card), a step 5 pick carries `uma` (`SelectedCardArt`), a planner row
  narrows on `target.type`.
- **`useOshiIds` reads `AuthContext` directly**, so a row or picker rendered on its own (in
  a test) draws silver frames instead of throwing for want of an AuthProvider.
- **Whose favorite.** The rainbow frame means "one of YOUR favorites": `useOshiIds`
  everywhere, the team builder included (it adds its heart). The ONE exact-match place is
  the favorites picker (`useOshiPickIds`), where the rainbow says "you picked THIS card";
  an avatar is rainbow when it is yours (your own
  avatar, your own gallery posts and comments, your covered favorites on the account page)
  and silver on someone else's.
- **A state rings the frame, never replaces it.** The guide picks panel's open and
  on-the-team rings follow the frame's corner (`rounded-[10.75%]`); the old turning
  `.oshi-frame` and the gold rings are gone.
- **Not framed:** banner, campaign and event art, and support cards outside the places
  below. The link preview pictures are drawn by the API, with a PNG copy of the silver frame
  (`share_card.draw_uma`), never the rainbow: a public picture has no viewer with favorites.

### Card frames (`components/FramedCard.tsx`)

**A support card in the PvP guide's decks (every deck tile, the All tab, swap-ins, an "or"
card's hover), the team builder (its slots, the card picker, the guide picks panel, the
drag preview) and the Collection (the Support cards tab, a veteran's training deck) is
built from layers the way the game draws it** (owner, 2026-11-02; first places only,
`notes/support-card-art-plan.md`). **Since 2026-11-23 (board, "Pages still using old support
card styles") also the planner (sheet, phone card, staged rows, a step-up's step 5 pick), the
Timeline (banner tiles, story event cards), the Selectors page, the team window, the gallery's
decks, Rankings (`rankings/kit/CardArt`), shared plan rows and Community plans.** The
Encyclopedia and its hover cards, a skill's page, the Team Trials planner and Admin Mode's
library draw it too. Banner and
story event cards reach it through `utils/cardFrame.ts` from `/calculator-data`'s
`image_borderless` and `card_type` (api #311). The Selectors page's share picture draws
`FramedCard` too. Still the bordered `image`: search, and **the pull plan's share
picture** (`BannerArt`'s `large`), which inlines every image, the frame's SVG layers
included, until its iPhone export is settled (board, "Plan Images Export").

- **The layers**: the API's `image_borderless` (the game's own texture, no frame, no type
  icon) under the team's SVG overlays in `src/assets/card-overlays/`: the rarity frame
  (`frame-r|sr|ssr`), the type icon (`type-<card_type>`; the files' "Pal" is our `friend`) and, on
  an owned card, the limit-break diamonds (`lb-0` to `lb-4`, from `limitBreaks`). Frames and
  diamonds are those files untouched; the icons are theirs, shrunk to today's size with a darker
  outline (the owner's pick, canvas version 7).
- **The geometry is the overlays' own pipeline's** (App.css "Card frames"), except that the art tucks under the
  frame's line and is clipped along its middle, so no dark line shows inside the frame at small sizes; every overlay stretched over the whole 3:4 card
  (`preserveAspectRatio="none"` in the files). Each overlay is its own `<img>`, so the
  files' gradient ids never meet.
- **The diamonds mean two things by place**: on an owned Collection card, the card's own
  limit breaks; on a guide's deck card, the LEAST the guide recommends (`PvpDeckSlot.limit_break`,
  none when it doesn't say), which the editor sets per card ("LB: not said", 0 LB+ to
  MLB, under each slot in `DeckSection`). The sheet's "◆◆◆◇ +" notes became that field.
- **No texture, no frame**: a card whose `image_borderless` is null (a placeholder, or a new
  card before its texture is uploaded) draws its bordered `image` as it is, with the
  diamonds still on top. Never the bordered picture inside the frame.
- **States sit on or round the card**, never replace it: the Link badge, the borrow tab
  (behind the card, down to 12% of its height so it clears the corners at every size), the
  picker's owned badge, the guide picks panel's ring (`rounded-[6%/4.5%]`). The Collection's
  spare copies badge is top LEFT: the icon has the top right.

### Dropdowns: `PickerSelect`, a sheet on touch screens

The planner's banner lists (both banner rows, Uncap Crystals, Hint Books) are
`components/PickerSelect.tsx`, never react-select directly. With a mouse it is react-select,
given the props untouched. On a touch screen the same props draw a button that opens
`PickerSheet.tsx`: a native `<dialog>` along the bottom of the screen, full width on a phone.
react-select's fixed menu trailed its control by large jumps while an iPhone scrolled, and landed
off screen once the page was pinch-zoomed.

- **The switch is the primary pointer** (`useCoarsePointer`), not the width: an iPad runs
  the iPhone's browser, and a touch laptop with a trackpad keeps react-select.
- **Options are drawn once.** `formatOptionLabel`, `filterOption` and the style set's
  "Recommended" wash serve both forms. The sheet's row has room for more, which `sheetOption`
  adds round the label (`BannerSheetOption`: the art and the start date).
- **Only the pictures are lazy.** Every row is in the list from the start, so heights, the scroll
  position and a screen reader are right; `sheetOption`'s `near` says when to draw the art, whose
  space is always kept. Creating the pictures was nine tenths of a long list's opening time.
- **The sheet's box follows `visualViewport`**, since neither `position: fixed` nor `dvh` sees the
  iOS keyboard or a pinch-zoom.
- **A pick closes the sheet before `onChange` runs**, so a refusal's toast isn't drawn under it.
- A list of more than 12 gets a search box. It is not focused on opening, or the keyboard would
  cover the list.
- The props are limited to the ones both forms honour. `isDisabled`, `isClearable` and
  `isOptionDisabled` are type errors until the sheet learns them.

### Portaled `react-select` menus need `menuPosition="fixed"`

Every select using `menuPortalTarget={document.body}` also sets `menuPosition="fixed"`.
The portal attaches to `<body>`, but the control can live inside the app shell's vertical
scroller; with the default absolute positioning the menu is placed against the body and
visibly detaches from its control as soon as that container scrolls.

### Text fields and selects on iOS

iOS Safari zooms the page into any field under 16px, and nearly all of ours are 12 to 14px.
An inline script in `index.html` adds `maximum-scale=1` to the viewport tag **on iOS only**
(iOS still allows pinch-zoom; Android would lose it). A plain list on a touch screen is the
platform's own `<select>` (`useCoarsePointer`; the income panel's `RankSelect`; owner,
2026-11-04). Lists that need art or search (the banner pickers) open a sheet there
("Dropdowns: `PickerSelect`" above). Neither ever uses react-select's portaled menu.
Team Trials' fields and the PvP pickers' fields are also 16px below 768px wide (an unlayered
`@media (max-width: 767px)` rule in `teamTrials.css`, and `.pvp-field` in `pvp.css`).

### Animation

**The Animations setting** (the menu's row, `services/motionStore.ts`, 2026-12-30) is None, Normal or
Max, kept on the device like the theme, for guests too. `index.html`'s second script puts it on
`<html data-motion>` before first paint. **A pick beats the device's "reduce motion" both ways**;
with no pick, such a device gets None and every other `DEFAULT_MOTION`, Normal. A default is never saved.
It used to be None, Some and Full: a saved `some` or `full` is read as Normal, by the store and by the script.

| | None | Normal | Max |
|---|---|---|---|
| CSS transitions and keyframes | take no time (`index.css`) | play | play |
| framer-motion | finishes everything at once (`MotionGlobalConfig`, set by `applyMotion`) | plays | plays |
| what neither reaches | asks `useNoMotion()`, or `motionMode()` in a handler | plays | plays |
| anything built on `src/motion/` (`useMotionCode`) | not fetched | plays | plays |
| what is in `src/motion/max/` (`useMaxCode`) | not fetched | not fetched | plays |

So **nothing asks the device itself**: no `prefers-reduced-motion`, no `useReducedMotion`, no
`MotionConfig reducedMotion`, and `motion-safe:` / `motion-reduce:` read the setting. Smooth scrolling
passes `behavior: scrollBehavior()`, since an explicit `"smooth"` beats any stylesheet.
`motionSwitch.test.ts` reads the source for each of these, and lists every scripted animation.
A new library that animates on its own gets its switch wired to `useNoMotion()` and a line there.
What None can't stop: ads and embedded videos, which are other people's pages. One gap the other
way: Sonner's own stylesheet stills its messages on a device that asks for less motion, whatever is picked.

What was there before `src/motion/`: Framer Motion for drawers, the staging area and rows that change places
(`layout`), Recharts drawing its line, CSS for the rest.

**Adding an animation** (the list is the notes repo's `motion-plan.md`). It is Normal's if it passes the speed gate (5),
and Max's if it doesn't:

1. React draws the finished page once, as if there were no animation. The animation is laid over it
   and can be cut off at any moment with nothing left to put right. Nothing waits for one, and the
   next press cancels what plays.
2. Use a piece from `src/motion/`:
   - `roll.ts` for numbers: one roller for a page, never a component per figure. Mark the figure
     `data-figure` and draw it `{value}{null}` (the file says why), call `learn` when it comes on
     screen, `forget` when it leaves, and `play` from a layout effect.
     For a panel or a page of them, `<Figure>` (components/Figure.tsx) and one `useRollingFigures(root)` do all of that.
     A figure that stands against an edge says so (`--roll-at: start` or `end`), or it starts out of line when it grows.
   - `glide.ts` for a list that rearranges: `beforeGlide(pieces)` before the change, what it returns after.
     `reach` is how far off a piece that wasn't in the window sets off, straight up or down. Keep it small where
     the list would stand empty meanwhile: a quarter of a tile for the grids.
     When React renders the change late (`useDeferredValue`), wrap the list in `BeforeChange.tsx`: it looks at
     the page the moment before React changes it.
     When many pieces can move, pass `start: onceAnswered` (`timeline/onceAnswered.ts`): they wait in
     place for one frame, because an animation's layers, made in the frame that answers a press, hold it up.
     A long list whose pieces are in order down the page passes `near` to `beforeGlide`: only what is round the
     window is measured, and a piece whose whole way is out of sight stays put (a sort sends half of them there).
     Where to lay the page out is worth measuring (`filterGlide.ts` does both): as soon as the change is drawn there is
     time to spare before the frame at normal speed, but the browser then also looks up what is under the mouse in that
     frame, which costs a sort of the whole list more on a slow device.
   - `putBack.ts` for what React has taken away and should be seen leaving: it lies over the list where it was, and goes.
   - `fly.ts` for a thing that goes from one place to another: a copy flies, the real one is there already.
     `delay` spaces several out, `path` bends the way.
   - `ring.ts` for a ring that closes in round an answer (a count on pity, the box a simulated run ended in).
   - `copy.ts` for any copy with pictures in it: a copied `<img>` can come up empty for a few frames, so the copy goes
     on the page once its `ready` says so. `fly` does this itself.
   - Animate a copy with `clip-path`, never the thing itself: Safari leaves out what it is on for the frame it ends in.
   - `afterAnswer(start)` for whatever moves: **the frame that answers a press is the one a player
     feels**, and one layer handed to the browser in it makes the answer late. Start in the next.
     `max/uncover.ts` is the exception (its clip starts and ends at the whole box).
   - `components/Fold.tsx` for the part a small arrow opens, never a growing `height`, which lays the page out again in
     every frame. `<Fold isOpen>` is the whole of it, `fold-arrow` turns the arrow, `isKept` keeps a dear form on the page while
     shut, and `pressDetails` (`foldCode.ts`) does the same for a `<details>`.
   - `setOff(moves)` (`motion/setOff.ts`) for many things at once, each from a place of its own: held there by inline style until
     the answer is on the screen, then off. It hands back how to end it.
   - anything else is `element.animate` with `transform` and `opacity` only, so the browser moves it
     without the page's help. Read every position first, then start everything.
   - Ask the page nothing while React is changing it (a layout effect's cleanup): a box, a computed style and even
     `window.innerHeight` (so `inWindow` too) lay out the half-changed page, and then it is laid out again. Taking a
     focused link away does the same, for a whole list. The browser's `navigate` event comes before all of it:
     `tileFlight.ts` reads there, and `useLetGoOfFocus` lets go of the focus on every setting.
3. Fetch its code on demand: `const roll = useMotionCode(loadRoll)`, with `loadRoll` a module-scope
   `() => import("…")`. It is null under None and until it is here.
   Max's is `useMaxCode`, in a file of its own under `src/motion/max/`, so Normal never fetches it. CSS for a piece of the
   page itself starts with `:is([data-motion="normal"], [data-motion="max"])`, and for Max `[data-motion="max"]`.
   The planner's joins `fetchPlannerMotion` (`carat-calculator/plannerMotion.ts`), which fetches it while the loader is up:
   code that arrives after the rows are drawn has all of them drawn twice.
4. Move only what is on screen, with a cap on how many things move at once.
5. **Pass the speed gate** and put its numbers in the PR: `scripts/motion-gate.mjs` opens two builds
   (`--bases <develop>,<yours> --modes normal,normal`) or one build in two modes (`--modes normal,max`), repeats one press at normal speed and six times slower, and compares. An action file in
   `scripts/motion-gate/` says which page and which press; `planner.mjs` is the one to copy;
   `timeline.mjs` takes `--how search|search-compact|stage|open`, `library.mjs` `--how filter|sort|cards|skills`,
   `collection.mjs` `--how tap|import|filter|break|sort|favorites|veterans|open|sparks|pulls`, signed in to an account it makes up, `limitBreak.mjs` `--how card|compare|stars|training|columns`,
   `skill.mjs` `--how open|press` (a skill's page), `library-pages.mjs` `--how open|home|back|card|rise|duck`,
   `pvp.mjs` `--how ace|overtake|races|event|rank|log|laps|finals|team|drop|deck|pays|gallery|post|vote|parent|pick|skills`, `add.mjs` (a staged banner added to the plan),
   `favorites.mjs` `--how pick|front` (the Account page, with an account it makes up),
   `share.mjs` (Share picture on the planner), `forecastRun.mjs` (the forecast unfolded), `piecesReady.mjs` (Legend Races opened),
   `sheet.mjs` (a banner's list on a phone), `rail.mjs` (the Encyclopedia's letters),
   `marks.mjs` `--how tray|screen|page` (the mark of the open tab),
   `legend.mjs` `--how mark|order|goal` (Legend Races, eight umas marked),
   `forecastTurn.mjs` (the forecast asked for in Pulls or Carats),
   `pick.mjs` (a card chosen for a ticket),
   `planLibrary.mjs` `--how order|filter|add` (the Pull Plan Library),
   `plannerLands.mjs` `--how run|steps|copied` (a simulated run's line, a step-up's stairs, a copied plan),
   `figures.mjs` `--how income|odds|sim|selectors` (figures that roll, the chances that move along, the simulator's answer),
   `folds.mjs` `--how income|settings|forecast|row` (a foldout on the planner, open and shut in turn),
   `opens.mjs` `--how window|menu|side|card|filter` (what opens out of a button; the last two on the Timeline),
   `plans.mjs` (another plan opened, with a made-up account), `save.mjs` (a waiting save sent off),
   `bell.mjs` (the bell's ring), `home.mjs` (the home page opened, for the first time in a session), `landing.mjs` `--how card|row|jump` (the line round what a link or a jump went to),
   `oguri.mjs` `--how planner|guides` (the loader leaving).
   `--modes normal,normal` on one build first shows how much the machine itself wobbles.
   Its Chrome has room enough in memory not to clear up in the middle of a press, which is 20 to 100 ms on a slow device
   and lands on any press it likes.
   At a sixth of the speed one page load still answers up to 60 ms sooner or later than the next, the same build against
   itself, and ten presses are two loads: a late answer there is only real when several runs say so.
   A frame in which nothing on the screen changes counts as missed, so a wait in the middle of an animation fails it:
   let the next piece start before the last one has stopped.
   **Never `html:has(…)` or `:root:has(…)` in the stylesheet**: with one such rule the browser styles the whole page again
   whenever anything is added or taken away, 28 ms on a planner of 30 banners and in the very frame that answers the press.
   `useRootMark` (`hooks/`) puts an attribute on `<html>` instead, and `motionSwitch.test.ts` holds the line.
6. Test when it plays (on arrival, once a session, not on load), never the pixels.
7. Look at every frame from the press on, in Chrome with the cache off and in WebKit, on a page just loaded. A still held
   at a chosen moment shows none of the frames where something is missing.

**What plays on Normal and Max**

- A new theme spreads in a circle from the disc that was pressed (`motion/themeSpread.ts`): the browser's own view
  transition, at once where it has none. The new colours show about 11 ms later than without it, over the
  gate's limit: the owner took it, since a theme is changed now and then (2026-12-31).
- A foldout's part clears while what is below it slides down to make room, 240 ms. Shut, it is gone at once and what was below slides
  up in 120, unless that would hang out of the card they share: then the part clears away as the rest slides, and the card closes after
  (`motion/fold.ts`, `components/Fold.tsx`). Nothing moves when its own head would (the end of a page that gets shorter), when more
  than 40 things are below it in the window, or when one of them holds the course map. Left at once: a guide's course map
  fold, whose pinned line may not move, and the guide's deck groups.
- What opens out of a button grows from the middle of it (`utils/growFrom.ts`; the movement is `pieces.css`, section 12): a window
  in the middle of the screen from 96% of its size in 240 ms while the page behind it darkens in 150, a menu, a list of choices and a
  pop-up card from 92% in 130. All of them are gone at once. A new one takes `ref={growWindow}` or `ref={growMenu}`; a react-select
  list gets it from `growsFromControl` (`utils/reactSelectStyles.ts`). Opened from the keyboard's own shortcut it grows from its middle. The window over the
  page's own edge comes 24 px from that edge in 240 ms and leaves in 120 (`components/sideWindow.ts`): the team window, the umadump
  panel, the pinned Rankings, the team builder's Guide Picks and Recommended Skills, and Help. Left as they were: the pulls pad and a phone's filter sheet.
- The mark of the open tab slides to the one pressed, 240 ms, the same on every row: the navbar's key, a screen's tabs,
  tabs inside a page, every `.switch-tray`, Team Trials' `.g-seg` and the line over the open plan (`motion/marks.ts`).
  **A new row gets it for nothing** when it wears one of those classes and marks its open tab with an aria attribute:
  `useMarks` (App) hears each press, measures that row before it changes and waits for the attribute to move. So a row
  that changes without a press is there at once, and so is a mark that would go to another line of a row that wraps.
  The mark is a `<span>` in the row, so a rule that counts a row's tabs uses `:nth-of-type`, never `:nth-child`.
  The navbar (`placeKey.ts`, told by the address, since any link opens a place) and the plans (`planTab.ts`) call the
  same slide themselves.
- A press that goes somewhere on the page glides there (`scrollBehavior()` in `motionStore.ts`): the jump bars, a guide's Jump
  to, the event row in Rankings, a veteran on a phone. What a link opens is there at once. While it glides, the word that was
  pressed is the one lit, not every one the page passes. Once it is there a ring is drawn round the heading's words and goes again.
- What a link opened has its green edge drawn round it, from one corner both ways (`motion/landing.ts`, `hooks/useLanding.ts`):
  a Timeline card or row, and a batch on Legend Races. It waits until the page rests on it. The code is fetched ahead, and a page
  that was opened by the link itself, before the code was here, shows the edge as it always did. The line is a picture of its own over the
  page, under whatever is pinned, and the real edge takes its place when it is done.
- The Timeline opens from today: the first heading's line, then the cards of the first screen (docs/timeline.md, "What the
  animations move").
- The loader hops off when a page or a whole tab is ready, once a session for each place (`motion/oguriLeaves.ts`,
  `useOguriLeaves(place, ready)`). She is a copy over a page that already works. She has to have been up for 400 ms,
  or she stays put and the place keeps its hop for later. Never from a window, a panel or a row ("Loading indicator").
- A filter or a sort slides the Encyclopedia's and the Collection's tiles to their new places
  (`motion/library/GlidingList.tsx`, whose `on` says which changes do: never a typed search). So do the veterans, the
  Pulls tab's, and your posts on the Account page; a list of several headings says which elements move with `pieces`. The Rankings' lists
  (`RankedList`'s `asked`) do the same, and on Max the Gallery's teams; `of="rows"` is for lines across the page, which get
  the list's colour behind them while they pass each other, `of="cards"` for the teams. A list that waits for the server stays as it was until the answer
  is here (`useRankingsPayload`'s `keeps`), and `on` is what it is showing. A Team Trials list that is about to overtake doesn't slide.
- An import lands in the Collection: the counts on the tabs that changed roll one after another (`motion/library/countsLand.ts`,
  `useCountsLand`), and the veterans that are new come into the list one by one while the others make room (`veteransLand.ts`,
  `LandingVeterans`), eight at most: the rest of a first import are simply there.
- A veteran's card opened by a press has her grade stamped on it, once a session each, and the knock runs on through her stats
  (`motion/library/veteranStamp.ts`, `useVeteranStamp`). The score and the stats are there from the first frame. What falls is a copy over
  the page, since her card cuts off what leaves it. One a link opened, or the first of the list, is simply there.
  Normal has it on a phone, where her card takes the list's place. Beside the list it takes Max: with three hundred veterans drawn, a frame of it is 52 to
  55 ms at a sixth of the speed, where 50 are allowed.
- What joins the Collection turns from grey to colour, from the finger or, after an import, one after
  another (`motion/library/colourIn.ts`), and the owned counts roll (`useRollingFigure`).
- A limit break picked on a support card's page or in Compare rolls the numbers and slides
  the level's knob (`motion/library/limitBreak.ts`). Dragging the level plays nothing.
  An uma's star level, and Compare's scenario, facility level and mood, roll the same way (`useLimitBreak`); nothing is unlocked
  there, so nothing bounces. The Collection's totals and the Pulls tab's are `RollingCount`.
- A card copied or taken out of Compare: the columns beside it make room or close up (`motion/library/columnsMove.ts`,
  `useColumnsMove`). A column is a cell in every row, so each cell on screen moves, all by one measured way. One added
  from the picker is simply there: it is at the end, and nothing moves for it.
- A limit break or a star level set in a Collection tile's panel lands on the picture, the new marks one after another, and
  the last one sends a light across it (`motion/library/marksLand.ts`, `useMarksLand`). Only from that panel: an import's marks are there.
- A skill's How It Works boxes light in the order a race runs them (`motion/library/skillFires.ts`,
  `useSkillFires`): by itself on the first skill of a session, once the row is on screen, then only for a
  press on it. The light is pieces added to the boxes and taken away; a press on a button in them is not one.
- A favorite just picked on the Account page is there in the silver frame, and the rainbow is drawn round it once
  (`motion/library/favorites.ts`, `MovingFavorites`). Her real frame is the rainbow one all along: what goes is a silver
  one over it. One made the picture goes to the front and the ones before her move back a place. Never both for one change.
- A phone's banner list comes up from the bottom edge (`motion/planner/sheet.ts`), and pulled down by its head it closes
  (`hooks/useSheetPull.ts`). Following the finger is a control, so it is there on None too, where the sheet only doesn't travel by
  itself. What moves is the sheet inside the frame: the frame follows the phone's keyboard.
- The letters down the side of the Encyclopedia's lists mark where you are, on None too. The mark glides to the next
  one (`motion/library/rail.ts`, `useRail`).
- An Encyclopedia tile's picture flies into its page's header, and home to its tile again
  (`motion/library/tileFlight.ts`, `useEncyclopediaMotion`). It is the old page's own picture, lifted out as
  that page goes, and an uma's bar of colour grows into her header. A page that is slow, or a tile that isn't
  on screen, just opens.
- An uma comes up into her frame on her page, once a session each, when a link opened it and no tile flew
  there; a press makes her duck (`motion/library/heroRise.ts`). Her layers move in windows of their own over
  the real frame, so `.uma-frame`'s rules are untouched.
- A staged banner that is added flies to its row while the others make room (`motion/planner/rowsMove.ts`).
  The new row itself travels, by `translate`, from the staged card's place: no copy, so no picture to decode.
  Once it is here this file moves the planner's rows in the place of Framer Motion's `layout`, which goes off
  (two of them would fight over a row), and the staged card gives its room up at once and not when it has faded.
  A row past the window's edge is flown to the edge and no further.
- Another plan opened: a banner both plans have goes to its new place and its figures roll, the rest leave and arrive,
  and the line over the open tab slides (`motion/planner/planSwitch.ts`, `planTab.ts`). React has other rows by then,
  so the old ones are put back for the frame that answers, and their pictures lie over the new ones until those load.
- Hide or mark a row by an attribute on the row, never by a rule from its list (`[data-x] > *`): that one had the
  browser restyle all 4,300 elements of a plan of 30 rows, 16 ms in the frame that answers.
- A marked uma's picture flies from her tile to her place at the top of Legend Races (`motion/legend/markUma.ts`,
  `useMarkMotion`), and two marked umas trade places under the arrows while the parts of a day that changed turn over
  whole (`motion/legend/orderUmas.ts`, `dayTurn.ts`, `useOrderMotion`). Another goal moves the same
  bars, batch lines and days, hers first and then each uma behind her (`useGoalMotion`): "Legend Races page" below.
- The forecast bends after an edit (below).
- A card or uma picked in a window flies into the slot it was picked for, while the window goes at once (`motion/landPick.ts`,
  `useLandPick`). A tile whose picture hasn't loaded doesn't fly.
- The Pull Plan Library in another order: the plans change places, one that climbs passes over the others, one that left goes
  out to the left and a new one comes from the right. Another filter: what stays travels, a new one comes up under it
  (`motion/planner/libraryRows.ts`). On a phone the filters are over the
  list: on Max it waits for them to close and then moves, and on Normal it has changed by then.
- A banner added from a Library post flies to the staging area (`useStageFlight`, the Timeline's own flight).
- A simulated run draws its line across the forecast, grey once the next one starts (`motion/planner/runLines.ts`). A step-up's
  badge climbs its stairs when its steps change (`Stairs` in `BannerTypeBadge.tsx`).
- A plan copied out of the Library or a shared link is dealt onto the sheet, row after row, the one time it opens
  (`dealPlan` in `planSwitch.ts`). It starts after the page has gone to its top, or a phone reads the rows from the post's place.
- A copy in hand on a planner row moves its chances one box along, and what falls off the end runs into the last box
  (`motion/planner/oddsShift.ts`). It is read off the chances themselves, so any other change rolls them instead.
- A simulated run's ring closes round the box it ended in, and the card's own line lights once (`motion/planner/simAnswer.ts`).
- The income tiles, the crystals' counts, a selector's totals and Compare's figures roll by the one roller (`useRollingFigures`).
- What opens an uma, a card or a skill comes up 3px under the pointer, in the Encyclopedia and the Collection alike: one rule
  ("THE LIFT" in `encyclopedia.css`), only where there is a pointer. In the Collection the picture and the name lift and their
  place doesn't (`.tile-lift`), because the small panel hangs from it. What lifts under a button is named
  (`.tile-lift__under`): a rule that ends in `:focus-visible ~ *` has the whole page styled again whenever anything leaves
  `<body>`, a flying copy or a window (62 ms at a sixth of the speed, now 9).
- A message in the corner comes up in 240 ms and goes in 120, and an error shakes its mark once as it lands, while the
  tick of one that says it worked is drawn by `motion/tick.ts` (`MessageTick` in App.tsx; "MESSAGES" in `pieces.css`, over sonner's own times).
- A save that went well turns Oguri over in the navbar, and on her back is a tick that stands for 0.85 s (`motion/savedTick.ts`,
  `navbar/SaveButton.tsx`). `services/savedSignal.ts` is how the button hears of it: "no longer waiting" is also what a save
  that failed or was called off looks like. On None the tick is simply there for as long. The two sides change places by
  opacity when the coin is edge on: with `backface-visibility` WebKit showed both at once.
- The bell rings once for what is new (`navbar/useRing.ts`, CSS alone): when the count is higher than the last one this device
  rang for, which it keeps as a bare number. Another page or tab doesn't ring for the same ones again.
- The home page's How It Works draws itself once a session, the first time half of it is in view: a line runs from number to number,
  and where it arrives the number hops and its picture is drawn in green. On Max the headline's carat falls into its place first thing
  (`home.css`, `components/home/firstLook.ts`). The page is prerendered and drawn long before its code, so index.html names what
  hasn't played in `data-unplayed` on `<html>` before the first paint: nothing is shown, taken away and shown again.
- The Changelog's New tags come in one after another (`.new-tag` in `App.css`). Its entries are simply there.

**The planner's ripple** (`components/carat-calculator/planRipple.ts`) is the one to copy. A change
to the plan rolls every figure it moved, row after row down the window, and the pulls field answers
the press: a ring on arriving at a pity threshold, a shake on going past the budget, a nudge otherwise.
- `usePlanRipple` runs it in a layout effect on what the rows are drawn from. The rows know nothing
  of it: they carry `data-plan-row` on each layout, `data-figure` on each figure and `pull-count` on
  the field, and it compares what they say with what they said before.
- A layout, not the row around it, is what the `IntersectionObserver` watches, so the one the
  stylesheet hides is never on screen and never read.
- A new row, a switched plan (`planSwitch.ts` has that) and a page opened on a pity count play nothing here: only a change to
  something already on screen does.
- The answering frame only stands the old figure over the new one. The digits are built once the
  page's own redraw after it is over, three figures to a frame, because in the middle of the
  forecast's redraw they shared its longest task (`createRoller({ afterRedraw: true })`: the browser
  is idle, draws a frame and is idle again, or 450 ms have passed). On a slow phone the old figures
  stand that much longer. Safari can't say when it is idle, so there they don't wait.
- A figure that has rolled keeps its overlay, hidden, so showing it again costs no layout. A hidden
  overlay in every figure was tried: the browser looks over each box in each frame, and the answer
  came later for it.
- Under someone's typing, and for a press on the pad on Normal, the figures change at once, and only the field
  answers and the shakes play. Arrows, a paste and leaving the field roll. Holding the old figures
  costs the answering frame about 1.7 ms (13 slowed six times), and the pad didn't pass the gate
  reliably with it, so its roll is Max's.
- The ring closes in with `transform` and `opacity` alone. A line that draws itself round the field
  (`stroke-dashoffset`) is painted again by the page in every frame, and stood still through the forecast's
  redraw.
- Passing a Team Rank step fills the bar and turns the emblem over to the new one; the numbers roll with every change to
  the lineup (`motion/pvp/rankUp.ts`, `useRankUpMotion`). Going down only rolls.
- On My Team an arrow passes an uma over the one she trades places with, a guide's deck slides the cards she had to
  their new slots and deals only the new ones, and a dropped card goes in from under the pointer while the one
  that was there goes the other way (`motion/pvp/teamMoves.ts`, `useTeamMotion`). The real panels and cards move, no
  copies. Their pictures are set to `decoding="sync"` first: an `<img>` handed another file keeps showing the old one
  for a frame otherwise, and that one would travel.
- A card added from Guide Picks flies from its tile to its slot and settles there, its tile's tick pops and the rows
  under the closed action row come up; a dragged card the team can't take goes back to its tile and shakes
  (`motion/pvp/pickLands.ts`, through `useTeamMotion`). In the drawer nothing flies: the card settles when it closes.
- The skills a card or an uma brought get their ticks in Recommended Skills one after another, and the section's count
  rolls (`motion/pvp/skillTicks.ts`, `useSkillTicks`): beside the team once the card has landed, in the drawer once it has
  come in. New means since the panel was last looked at, this visit (`useSeenTicks`, held by `TeamBuilder`). **A tick that is
  drawn is `motion/tick.ts`**, for any that says something is done.
- Two that trade places share one time and one way, `GLIDE_MS` and `passing()` (`motion/glide.ts`): My Team, Make Ace, marked umas.
- Make Ace passes the two runners across to each other's column, and the ACE stamp lands on the new one
  (`motion/pvp/makeAce.ts`, `useMakeAceMotion`). On a phone, where one column shows, only the stamp plays.
- A win logged in Runs flies from its cell to the race's square, and every number the race changed rolls as she lands
  (`motion/pvp/logRace.ts`, `useLogRaceMotion`). With the square off screen, the cell's own "Won" pops. A number on
  that page is a `Figure` (`RunsView.tsx`), which is what the roll looks for. Which run changed is told by what it
  says: a save hands the page every run as a new object.
- A race that came in by itself, from the folder watch or another device, turns its square over from the number to the
  winner, and the figures follow (`motion/pvp/racesArrive.ts`). `tapped()` of `useLogRaceMotion` is what tells it from one the
  player logged. What came in while the tab was hidden turns when they are back, in the order it was run.
- The race that finishes a CM day pays it out: once the day's total is in view, each ticket's carats go up into it and it
  counts up (`motion/pvp/dayPays.ts`). Once a day per visit, and any press ends it.
- A vote makes its arrow jump the way it points and rolls the score, on a post and on a comment alike; taking one back
  is a small dip (`motion/pvp/voteHop.ts`, `useVoteHop`). Only a score that was voted on rolls, never one the server moved.
- Another parent rolls the affinity, and a better mark is stamped down over the old one (`motion/pvp/affinityStamp.ts`,
  `useAffinityStamp`). `AffinityFigure` plays it only where it is given a `pair`, the chosen parents' own line, and never
  for records that are still coming in.

**The forecast** (`src/motion/forecast/`, one file of its own, fetched beside the chart's).
Recharts always draws the finished chart. What plays is drawn over it, in elements React never writes
in, from a description of the chart in carats and dates (`shape.ts`, filled in by `ForecastPlot`), so
nothing on the page is measured. Hiding what it stands in for is an attribute on the chart's own SVG
(`data-bending`); taking the drawing and the attribute away is all there is to stopping.

- **The bend** (`bend.ts`): an edit takes the line from the shape it had to the new one, from the banner
  that was changed on to the right. It redraws one path a frame, the one thing `transform` can't do, so
  it plays only with the chart on screen, for a change of half a pixel or more, on the same dates and
  the same layers. A changed end date, a zoom or a layer lands at once. A second edit halfway sets off
  from what is showing. When the scale changes too, the gridlines and their numbers go with it.
- **The warning's line** keeps its place once it has left (`ShortfallLine`), until the chart is moved or
  the page left, so covering a plan never moves the chart under the pointer. None takes it away at once.
- **What a frame may cost**: the figure is written twenty times a second at most, into the same text node, and
  dots move by `cy`, since a `transform` on each makes each a layer. A day without a dot draws nothing at
  all: Recharts asks for one at every day of the line.
- It is set up once the line has drawn itself in and the browser is idle, so opening the chart costs nothing more.
- A Rankings list on PvP or Team Trials shows who moved, once a session per list: rows start in the places they held and
  the ones that rose pass over the others (`motion/pvp/overtake.ts`, `useOvertake`). On screen it plays at once; only a list
  wholly off screen waits in the old order, and one with less than a row showing is left in today's.
- The course map bends between Schematic and Real shape (`motion/pvp/lapMorph.ts`): an overlay of the
  same track, over a map that is already the new one and keeps its size. The pinned map changes at once.

**What plays on Max**, over all of Normal's (`src/motion/max/`). Each missed the gate when it was
built, or is a card nobody asked for. Max may cost a frame or two; it may not make a player wait or stand between
them and what they came to do.

- The player's first favorite (or the uma on their next banner) runs the forecast's line, once a session, with the carats
  counting beside her (`ForecastRunner.tsx`, `runner.ts`, `runPath.ts`); after that she stands on the day the readout is
  about. Her way is worked out before she sets off. Its code is fetched before the chart's first draw, so Recharts never
  draws the line in first.
- The forecast asked for in the other unit turns from the one line into the other (`forecastTurn.ts`): the marks slide to
  their new scale and the line parts into the two kinds of pulls, or closes into one. Drawn once a frame: 83% of frames on
  time at a sixth of the speed on a wide screen, where 85 are needed. On Normal the other view
  draws itself in the first time and is there at once after that.
- "Share picture" prints the paper out of a slot while the picture is made (`PicturePrint.tsx`).
- Next and Previous on PvP bring the event's name and course in from that side, and the schedule's dots land one after
  another (`eventTurn.ts`, `useEventTurn`).
- The Gallery's teams slide to their places in another order (`GlidingList`).
- On a phone a Gallery team opens from its card: her three umas travel to their places in the post, and home again on
  Back (`postFlight.ts`). They stand in the air while the server answers, for 0.7 s at most. On Normal, and beside the
  list on a computer, the post slides in.
- On a phone the mark of PvP's open View slides too (`data-mark-heavy` on the row, `motion/marks.ts`). Its press builds a whole
  view, and the mark waits for that before it sets off: 78 to 80% of frames on time at a sixth of the speed, where 85 are
  needed. On Normal it is there at once on a phone, and slides on a computer (86 to 89%).
- On a phone the Pull Plan Library's list waits under the filters and moves once they close. It is drawn then, a 60 ms frame at
  a sixth of the speed and 81% of frames on time. On Normal it has changed under them, and it moves on a computer.
- A compact Timeline row opens out of its line and folds back into it (`rowOpens.ts`, handed out by `useTimelineMotion`).
- The pad's presses roll the planner's figures (above).
- Under a mouse the letters beside the Encyclopedia's lists swell and push each other aside (`railSwell.ts`, `useRail`). Only
  the glyphs move: what a press hits stays where it is. A press on a swollen letter is answered 4 to 6 ms later than
  without them on a fast computer, where 4 are allowed; the gliding mark alone costs nothing.
- All Sparks unfolds from the count (`motion/max/allSparks.ts`, asked for by the switch itself, so every lineage on the site has it):
  the white sparks come out of the line that counted them, eight in turn and the rest with the last, whatever stands under them slides down, and a
  grandparent's blue spark goes from the end of her line to the front of her row. Shut, it all goes back in half the time.
  On a wide screen at a sixth of the speed the press was answered 20 to 28 ms later than without it, where 16 are allowed: a lineage is some
  forty sparks to find a place for.
- A foldout is uncovered from under its head, and the card or menu it sits in grows with it (`uncover.ts`).
- A Team Trials match that was just read adds up in Train Next's banner (`matchAddsUp.ts`, `useAddsUp`): each race's points
  jump into the total, Sprint to Dirt, then the Victory points. Once, and never for a match opened again (`isJustRead`).
  What counts is a second figure over the real total, so a press, a key or the wheel ends it by taking that away.
- A page that takes more than four seconds: its loader stops turning and has carrots, one after another, until it lands, and
  hops off with the one she is at (`oguriEats.ts`, in `OguriLoading`). It lies over her picture, which goes on turning
  unseen: her time on screen is read from that turn.
- **The Finals won**: a card for the player's own tap that makes their placement 1st (`FinalsWin.tsx`, `finalsWon.ts`).
- **A marked uma has her Star Pieces**: a card on the first visit to Legend Races after the day she is ready
  (`StarPiecesReady.tsx`). Not on a page a link opened at a batch, and not for somebody who pressed something before it was up.

**A card that comes up by itself** goes through `max/useCard.ts`, whatever it is for. A press anywhere, a key or a scroll ends
it and still does what it would have done; it takes no focus, covers nothing with a backdrop, waits for its pictures (and stays
away when they are late) and leaves by itself. `onceEver.ts` keeps what has had its card, on the device: the same win or the
same uma never gets a second one there.

---

### Loading indicator (`components/OguriLoading.tsx`)

Whatever is still on its way is Oguri's spinning head, through one component:

```tsx
if (!data) return <OguriLoading in="page" ref={oguri}>Loading the rankings</OguriLoading>
```

| `in` | For | What it draws |
|---|---|---|
| `page` | a page, or a whole tab under a header that is already there | 80px, in the middle of the visible screen under the bars, however far down the page the loader itself starts. The words are for a screen reader (`said` shows them under her) |
| `panel` | a window, a panel, a part of a page | 80px in the middle of it, at least 10rem tall. Give a `className` with the height of what replaces her, so nothing jumps |
| `row` | one line | 32px with its words beside her |

It is the `role="status"` and holds the words, so never wrap it in another. Don't hand-roll a ring or use
lucide's `Loader2` for a new loading state.

**The one wait that isn't hers** is the one before the new page is on screen at all: a pressed link keeps the
last page up until the next one's code is here. After half a second of that a thin line moves under the navbar
(`navbar/PageLine.tsx`), and it is gone in the frame that brings the page or its loader. Nothing has to ask for it:
`views/SiteRouter.tsx` compares where the last press went with the page that is up, and a page's loader says that
it is up, so the two are never there together. The line lies over the page, takes no room, and is a still, full line on
None. It is told through `services/pageWait.ts` and shown by hand: not a React state (one more render in a press, and a
state set while React draws the next page in the background makes it start that over), and not a `:has()` for the loader
(the browser then looks through the whole page at every change: 5 to 9 ms more in every press on a computer).

- **The middle of the screen** is `.oguri-page__her` in `index.css`: `position: fixed` between the bars and the bottom
  edge. The `.oguri-page` around her keeps the rest of the screen's height, so the footer stays off the screen and
  nothing moves when the page lands. `oguri-page--no-bar` is for a page without the navbar (the sign-in's way back).
- **A page that waits twice** (the app's data, then its own) shows two loaders one after the other. The second goes on
  with the first one's turn, so they look like one, and she stays until the last of them is done.
- **On PvP she is under the tabs** (owner, 2026-12-31), never over the event's card: a `page` inside a `data-oguri-below`
  is halfway between what stands right above that part and the bottom of the window, `keepBelow` in the component. On a
  phone the part starts below the screen, so she shows once the reader scrolls to it, and doesn't hop unseen.
- **She hops off** (never on None) when a page's loader is handed `useOguriLeaves(place, ready)`: "Animation" above. Its `place`
  is any name of its own, `rankings/guides`. She stands still on None.
- **Still plain**: icons inside a button or a field that is busy ("Load more", "Save"), and lists that hold their
  shape with grey boxes (the Encyclopedia's lists and Compare, `.enc-skeleton`; the gallery's feed). An uma's, a
  card's or a skill's own page is a `page` (`DetailLoading` in `encyclopedia/pieces.tsx`).

`OguriSpinner.tsx` is the picture alone, for a place that already has its own `role="status"`: the navbar's
pending-save button, the Timeline's "loading more" row. She turns once in 2 s (`animate-spin-slow`).

## The profile menu and the account page

**The last control in the bar is one menu, `components/navbar/SiteMenu.tsx`, for everything
that is not a place** (owner, 2026-11-24; `notes/navigation-plan.md`, PR 2; it was
`ProfileMenu`, signed-in only). It holds the account rows, a **Theme** row that names the
current theme and opens the picker in place (`navbar/ThemeOptions.tsx`, the old palette
button's panel; a pick does not close the menu), and **Changelog** and **Feedback**. About
and FAQ left it on 2026-12-29 (owner); the footer and site search have all four. **A guest
gets it too**, behind a plain menu button ("Menu" beside the icon from `desktop-nav:` up) next
to the Sign in button: its first row is "Sign in to sync" with the sentence the bar's button
keeps in its tooltip, so a phone can read it. A new non-place (a setting, a link) goes in this menu, never back in the bar.
It is a `<nav>` of links and buttons that opens, not an ARIA menu (2026-12-30): it holds the theme picker and
switches and is moved through with Tab, so no `role="menu"`, no `menuitem`. A test finds a row as a `link` or `button`.

Signed in, its trigger is unchanged: a
pill (`NAV_PROFILE_TRIGGER` in `navStyles.ts`) with the account's avatar as its
left cap and, from `desktop-nav:` up, a chevron beside it (the person's name joins from `xl:`),
opening a menu with **Account**, **Collection** (since 2026-10-26), **Your Posts**
(`/app/posts`, since 2026-12-29) and **Sign out** (since
2026-09-12; sign-out used to be a bare button in the bar; the pill and the name arrived
2026-09-13). Below `desktop-nav:` the pill is the avatar ring alone — at 390px the app-mode
cluster is already search, Team, the bell and this. A guest still sees the Login link. Staff who
may use Admin Mode also get its switch here, and on a phone, while it is on, a link to the Admin
panel. The menu closes on an outside press, Escape (focus returns to the trigger) and a link, and
is always the LAST control, so right-anchoring never runs it off a narrow screen.

**The name is the one they chose, else the handle.** `account.display_name`
(set on `/account`) or `account.username`. The menu header shows the handle in
mono under a chosen name, because the handle is the account's identity and what
an admin would ask for. The name span is omitted while `/account` is in flight,
so the pill widens once rather than jumping from a placeholder.

**The avatar is the person's first favorite uma, and it is square.**
`Avatar.tsx` shows `account.avatar_url` — the server sends the first oshi's art,
`null` until they pick one — and on `null` or a broken image draws the quiet
default: a muted `UserRound` silhouette on a `bg-gray-700` rounded square,
styled like the icon buttons beside it so it reads as one
more control. The same default for everyone and for the loading state, on
purpose: the initials-on-a-hue circle it replaced (2026-09-13) was loud in an otherwise
grey bar. **Square since 2026-10-07**
(`rounded-md` for `sm`/`md`, `rounded-lg` for `lg`): the art is a square
portrait and the circle cropped every corner; the navbar trigger
(`NAV_PROFILE_TRIGGER`) is `rounded-lg` around it so the frame stays even. No
provider picture is ever held or shown. Three sizes: `sm` (menu rows), `md`
(the navbar trigger, 36px inside the 40px frame), `lg` (the account header and
the favorite tiles). Wherever a person's first favorite shows publicly (beside
their gallery posts, for one), it comes from the API's `portrait`, never from
`avatar_url`. On the home page's supporter list only a named Champion Class
supporter's row carries one, drawn as `FramedUma` in their chip (`/supporters`
sends `portrait` only on those rows; `notes/champion-class-plan.md` in the
notes repo).

`/account` (`components/account/AccountPage.tsx`) is noindex and **not
prerendered** — a build-time render is a guest card, which is not the page.
The sign-in methods list draws each provider with the marks in
`components/auth/ProviderMarks.tsx` and the labels in
`constants/providers.ts`; the page is the only UI that calls the link endpoints,
and the only one that calls `DELETE /account` — behind a typed confirmation
phrase, because there is no email on file to send a recovery link to.
Supporter-gated UI keys on a benefit in `account.supporter.benefits`, never on a tier name,
and stays hidden while the account is unknown. Early access and the ad switch have account
fields of their own (`early_access`, `ad_free`).

The page also owns the **preferences**, all written through one
`PATCH /account` (`accountPatch` in `services/accountFetchCalls.ts`) followed
by `refresh()`, so the navbar picks the change up: a display-name form (32
characters, the server's cap, mirrored as `maxLength`; blank clears it), the
**favorites card** ("Your favorite uma musume" on screen; `oshi` in the code,
the wire and the test names), a supporter's two switches (`show_supporter_badge`,
`show_name_on_supporters`) and the bell's kinds (`notifications_off`).

**The favorites card draws what the server says.** `account.oshi_slots` (1 for
everyone, 3 / 5 / 7 by tier, already resolved by the server; the page does no
tier arithmetic) is how many picks are covered, and the page draws `account.oshis` (every
stored pick, covered or not) plus ONE add tile saying how many slots are left ("Pick your
picture" while none is held). Slot 0 is tagged "Your picture". Tiles
past the slot count render greyed with "Not covered" — a lapse or downgrade
keeps the rows — and offer only Remove, never Change or "Make picture", because
a swap-in past the count is an ADD the server would refuse; the page avoids
offering the refused button, the rule itself lives in the serializer. Anyone
who is not a supporter sees a Patreon link under the tiles ("More slots", or
"Renew" when they hold more than they cover). Every write sends the **whole
ordered list** (`oshis: number[]`): picking fills or appends a slot, "Make
picture" moves an id to the front, Remove filters it out, so the client never
has to know the server's renumbering.

`components/account/OshiPicker.tsx` is a search-and-grid modal in the same
shape as the Selectors page's card pickers, fed by `GET /umas`
(`services/umasFetchCalls.ts`) and fetched on first open, not on mount — most
visits never open it. It is opened for **one slot**: `currentId` marks the uma
already there, `takenIds` disables the umas in the other slots ("Already
picked") rather than hiding them. Tiles wear the site's frame, so the person sees what they
will get; one they can't pick has its picture in gray. The catalogue is what `GET /umas` lists
(pictured umas minus the `(All)` placeholder), the same for everyone; costume
variants (`is_variant`) are shown locked ("Supporters only") while
`account.oshi_variants` is false, so a free account sees what a pledge
unlocks. The client filters nothing and decides nothing; the server refuses a
variant a free account somehow sends. The parent owns the write; the dialog
closes only once the PATCH succeeds, so a refused pick leaves the grid open
with the server's reason toasted ("Your tier covers 3 favorites.").


### The notification bell (`components/navbar/NotificationBell.tsx`)

Signed in only, beside the menu in all three signed-in spots of the bar, and drawn only
once `/account` has loaded (so a prerendered page never has one). Server state is
`services/notificationQueries.ts` (TanStack Query): the badge starts from
`account.unread_notifications`, then polls `GET /notifications/count` every 5 minutes while
the tab is visible and on focus. Opening the panel fetches the list (new items tinted,
`data-unread`) and then posts `/notifications/read`, which zeroes the badge. Rows narrow on
`item.kind` (`types/notifications.ts`); a comment's commenter is an `Avatar` (so
`FramedUma`), a banner's art is its own picture. A `new_video` row is the one that leaves the
site: a plain link to YouTube in a new tab, with an icon and no thumbnail. The Account page's
Notifications card has a switch per kind in `NOTIFICATION_KINDS` order, saved as
`notifications_off` through `PATCH /account`; the panel's Settings link lands on
`/account#notifications`. Design and the API side: `notes/comment-notifications-plan.md`.

**A comment row lands on the comment** (2026-12-26). Its `link` is the address that opens the
thread plus `&comment=<id>` (`utils/commentLink.ts`); a reply's names the reply.
`hooks/useCommentArrival.ts` answers it for all four homes of a thread (a team post, a plan
post, a community guide, a section of the site's guide):

- **Where it is.** `useLinkedComment()` is read where the thread is drawn and handed to
  `GalleryComments` as `linked`. `GuideComments` decides which section is meant (`?style=`, or
  the whole guide's with none) and unfolds only that one. The thread loads its pages from the
  first until it has the comment, 20 at most, and asks again for a thread that was already on
  screen, since the news is usually newer than it.
- **Getting there.** `utils/holdInView.ts` scrolls only what hides the comment (never
  `scrollIntoView`: most threads sit in a sticky box, where it runs the page away), clear of
  the pinned rows (`.comment-item`'s scroll margin), and for ten seconds brings it back when
  late content pushes it off. Any input from the reader ends that. Focus goes to the comment,
  and a hairline and light tint mark it for five seconds. A team window or pinned
  Rankings window that is on top of it is put away (Rankings to its edge tab).
- **Then the parameter goes** (`replace`, the entry's state kept), so a refresh or a copied
  address opens the post and pulls nobody back, and the same row works twice. A page that
  writes its own address before then leaves it out, and the PvP page's memory never holds it.
- **No such comment** (deleted, hidden): the thread comes into view, and nothing is said.

## Collection page (`components/collection/`)

`/app/collection`: everything confirmed about the player's own game account (owner,
2026-10-26; `notes/pvp-planner-plan.md`, R2, "The Collection"). Five tabs, `?tab=`
(`veterans` by default, `umas`, `cards`, `history`, `pulls`): **Veterans** (umas they finished
training), **Umas** and **Support cards** (what they own, `RosterGrids.tsx`), **CM
history** (`CmHistoryTab.tsx`) and **Pulls** (`pulls/PullsTab.tsx`). Each tab is a card with its count (veterans; owned of the
Global umas or cards, with a bar; events with runs logged; banners recorded), five across, or
three and two on a phone. "Import from the game"
sits in the header: one import fills every tab but CM history. The page was redesigned
on 2026-10-27 (`notes/collection-redesign-plan.md`, with the mockup's link).

- **CM history** (`CmHistoryTab.tsx`, `GET /pvp-runs`): read only. One card per event with
  runs logged, newest first (win rate, tickets used, each round's best ticket and the Finals
  on a CM, the umas that raced), linking to its CM Runs tab; beside it, each linked veteran's
  record across every event, best rate first, linking to her card. The counting is CM
  Runs' own (`eventHistory` / `veteranRecords` in `utils/pvpRuns.ts`, over `summarizeRuns`),
  so the numbers match: days make the win rate, the Finals race counts on its own. A save in
  CM Runs is written into the history and marks it stale (`updateHistory` in
  `services/pvpRunQueries.ts`): the planner has it at once, and this tab reads it again when opened.
- **Pulls** (`pulls/`, `GET /game-gachas` and `/pull-records`): every banner the game has run since
  launch, the paid and ticket ones included, plus the selectors of started campaigns, with what the
  player spent and got. The rows and every sum are pure functions in `utils/pullHistory.ts`; carats
  use each banner's own prices from the API. **Cards are the game's ids** (`game_id`), on a record
  and in a banner's rate-ups. **Each banner is a tile** (`PullTile.tsx`), words left and pictures right, in
  one of a month's two grids: first the banners that gave cards, large, showing what the player got, then
  the rest, small, showing the banner's own art (a ticket, carat or kind icon where it has none). Quiet
  is said by size, never by dimming. A tile opens its form in a panel of the grid's full width under its
  own line: the `<li>` is `contents` and the list `grid-flow-dense`, so tile and form are two items of the
  grid, every tile must stay one column wide, and the scroll and focus target is the button
  (`#pull-<key>`), since the `<li>` has no box. A tile stays in its grid while its form is open, and one
  that changes grids on Save takes the focus with it. **Tiles or rows** (owner, 2026-12-27): the
  two-way switch by the ⋯ menu makes every banner one full-width row, with the banner's art or its Uma /
  Support label at the left, what it gave and the count at the right. It is remembered on the device
  (`hooks/usePullsView.ts`), and isn't there on a screen where the large tiles are one column. Both views
  are the same markup in the same order: `data-view` on the list and `pulls.css` do all of it, so a
  switch re-renders no banner and an open form keeps what was typed. A box's border and fill are a layer
  of their own (`.pull-tile__box`), which is what lets `stretch.ts` stretch the box without its words and
  pictures; a new part of a tile needs its `data-stretch` there. Nothing is saved until Save,
  which sends the whole record. Typing is only dropped by Cancel: any number of forms can be open, a
  folded one with changes says "Not saved", and a filter leaves them on screen. A record whose banner
  or card the site no longer lists keeps its tile. `?banner=` opens one: a game banner id, or the site's banner as a planner row's "Record pulls"
  names it (`uma-67`, `utils/pullRecordLink.ts`: the planner never loads the game's list). That link carries
  the row's "Pulled so far" as `&pulls=`, a suggestion that a saved record beats and that the other
  counts are taken out of, so no pull is counted twice (`withCount`). The tab is a
  chunk of its own, loaded by hand (`loadPullsTab.ts`) when it is opened; its tab card's count comes
  from `services/pullRecordQueries.ts`, which imports nothing from `pulls/`. **"umadump" on a tile**:
  it was filled from a gacha history (`source: "file"`), its carats are what the game charged
  (`carats` on the record, `recordCarats`), and the next file adds to it. Changing its counts or
  pulled cards makes it the player's own, which no file touches unasked. **Download**, in
  the ⋯ menu, saves the records as a CSV made in the browser (`utils/pullCsv.ts`).
- **The Umas and Support cards grids** (`RosterGrids.tsx`): every Global uma or card as a
  tile (JP-only ones are not offered), its state ON the art: an uma's stars and potential
  and a card's spare copies (`.art-badge`, fixed colours over the art), and a card's limit break
  as the game's diamonds (`FramedCard`'s `limitBreaks`).
  A tap on an unowned (greyed, "+") tile adds it, an uma at her base stars (her rarity); a
  tap on an owned one opens its editor under the tile (a non-modal dialog: Stars and
  Potential, or Limit break and a spare copies stepper; Remove; Done), which Escape or a
  press outside closes. A summary card on top (umas by stars and potential 5; cards at MLB
  and owned per type) carries the save line. Search, **All / Owned / Missing**, rarity and
  type chips on cards, and **Start over** in the ⋯ menu, which empties that list after an
  inline confirmation. An uma tile with veterans links to them (`?uma=`, outside the tile's
  button). **No "mark everything" button** (owner: too easy to fill a collection with things
  you don't have). Edits are optimistic and saved in order (`services/rosterQueries.ts`), but
  not one request per tap: taps are gathered and sent together a second after the last one,
  every three seconds at most under steady tapping, and at once when the page is hidden or
  closed, the grid leaves the screen, or the roster is about to be fetched, imported over or
  emptied (`services/rosterSaveQueue.ts`, which also says how two changes to one uma or card
  become one). Sign-out waits for them too, two seconds at most, so they leave while the token
  is still good (`services/beforeSignOut.ts`, a registry `AuthProvider` runs before the logout
  request).
  A tile is memo'd and takes its stars, potential, limit break and spare copies as plain values,
  **never its roster row**: the query cache makes most rows new objects after one edit. The search,
  the chips and the sorts reach the grid through `useDeferredValue`; what the player owns doesn't, so
  a tap shows at once (`__tests__/libraryRedraws.test.tsx`).
- **Sorts combine** (`utils/rosterSort.ts`): chips in the order added, each flips direction,
  "then by" adds one, Reset goes back to **newest released first** (the default; a release is
  the first Global banner's start, `utils/cardRelease.cardReleases`, else the game's own date for a
  card on no banner, `collectionCardRelease`, and Global's launch for a Global uma on none). A missing value sorts
  last either way; ties end on the name. Umas: release, acquired, rarity, stars, potential,
  name. Cards: release, acquired, rarity, limit break, type, name.
- **My Team's pickers** (`PvpCardPicker` `owned`, from `utils/roster.ownedForPicker`): an
  "Owned only" switch in the filter bar, on by default once anything is owned, a tick on an owned uma and a
  card's limit break. Never a rule; the skill search picker is left out on purpose (it looks
  for every source of a skill).
- **Account only, and off the navbar.** A guest gets a sign-in card. It is reached from the
  profile menu's Collection item and the Account page's Collection card
  (`CollectionSummary`, which shares the cached list). Like `/account` it is NOT
  prerendered and not in the sitemap; `AppRouteMeta` marks it noindex. It is in the API's
  `visits.KNOWN_ROUTES`.
- **Manage here, pick elsewhere.** Adding, editing and deleting veterans happens only here;
  My Team, CM Runs and Team Trials only choose from the list, bar the note, which Team Trials
  writes too (`services/trainedUmaQueries.ts`, TanStack Query, one cached list for every reader).
- **The form (`VeteranForm`) is an inline panel, never a modal**: it opens the uma picker
  (`PvpCardPicker`, an overlay), which a native `<dialog>` would cover in the top layer.
  Picking the uma fills her aptitudes from her own (`withUma`), so the player changes only
  what training changed. Skills are searched by any name or the id (`searchSkills`, on
  `skillMatches`; see "Skill search" under the Skills page); a unique skill
  (rarity 3 to 5) gets a level. The checks under each field are the API's rules
  (`draftProblems`), shown once Save is tried. A veteran with the game's numbers
  (`hasGameNumbers`: `source` `import` or `lookup`) keeps them: its fields are disabled and an
  edit sends `label` and `note` only.
- **Add by Partner ID** (`PartnerLookup.tsx`, the add form's `lead`; `notes/partner-lookup-plan.md`):
  early access only, and only while `GET /partner-lookups` says `available`
  (`usePartnerLookupOpen`; a 403, a 404 or a failed request hides the box). The ID is a string,
  since it can start with 0. `services/partnerLookup.ts` posts it, asks once a second while it
  waits, and stops after a minute, on a changed ID or when the form closes: an aborted lookup
  returns null, so a late answer has nothing to draw into. She is read by `readVeteranFile` (a
  file of one) and saved with `toImportItem` through `POST /trained-umas/lookup`; one the
  account already holds gets a link to her instead.
  While she is shown the hand form steps aside (`VeteranForm`'s `lead` gets `setAlone`): one
  veteran, one save button. What was typed there is kept, and is back when the ID changes.
- **Import from the game** (`ImportPanel`, above the tabs): umadump's files at once
  (and, for whoever can open Team Trials, a match file, which only sets the Current lineup; see
  "Team Trials page"), each recognised by SHAPE (`utils/gameImport/umadumpRoster.detectExportFile`):
  `trained_chara_data.json` (veterans), `card_data.json` (owned umas),
  `support_card_data.json` (owned cards), and `gacha_history.json` (pulls, below). Read IN THE BROWSER; **everything** each file says
  is sent as `game_data` (owner, 2026-10-26), the player's own game account id and memos
  included, minus OTHER players' account ids and trainer names (`stripOtherPlayers`; the
  API strips again). Veterans: the preview ticks each, and saving replaces the last veteran
  import (the API keeps any a logged CM run uses). **Umas and cards: the file is the truth**:
  each file REPLACES its list, hand edits included, and what the file lacks is removed; a
  list with no file is not sent, so it is left alone. The files are read and the request gzipped in a
  worker (`services/collectionWorker.ts`), and the panel is a chunk of its own (`loadImportPanel.ts`).
  Another game account's files (the API's 409) bring up the umadump watch's last two questions, and
  Yes sends all three again as an overwrite.
  **Pulls are added, never replaced** (`utils/gameImport/umadumpGacha.ts`, `pulls/PullsPreview.tsx`,
  `POST /pull-records/import`): the file's draws are matched with the account's by banner, second and
  count, so the same file twice changes nothing. A cut-off or edited file is refused whole. A banner
  the player typed shows both records, and is only sent when they switch it to the file. The file
  names no account, so its draws are never added to file records in the same Save that overwrites
  another account's Collection. Its id, the folder's name, is never read, sent or shown.
  The umadump watch's Review opens it already filled ("The umadump watch" below).
  umadump is linked as a community tool the site does not make.
- **The Veterans tab** (`VeteransTab.tsx`): tiles (`VeteranList.tsx`) and the open veteran's
  card (`VeteranCard.tsx`). **Which one is open is `?veteran=<id>`** (CM Runs' win rates link
  there). From `lg` up the card sits beside the list, sticky, and with no param the first
  veteran shown is open; below `lg` the list shows until a tile is tapped, then her card with
  "All veterans" to go back. CSS alone decides which shows (`hidden lg:block`); nothing reads
  the screen size at render. `?uma=<id>` starts the list on one uma. The add/edit form takes
  the whole tab's place.
- **A tile** tells same-uma veterans apart: her label or game memo with the uma under it,
  else the uma's name with her outfit and trained date on the second line (`tileLines`: an
  alt outfit's brackets are split off so a narrow tile never cuts it), the grade hexagon and
  score (`veteranGrade.ts`), the five stats as columns over their colours, and ONE flag
  (Partner ID, then Borrowed, then "Not in your latest import", then By hand; `utils/veteranLook.tileFlag`).
- **Its filters are the parent windows'** (2026-12-27; `notes/veteran-pickers-plan.md`): the bar and the
  folded panel of `components/filters/VeteranFilters.tsx`, as the `"collection"` kind in
  `utils/veteranFilters.ts`: the letters, the sparks by place, the favorite icons, and Date
  acquired, Rating, Name, then her five stats. They are kept until the page reloads. Only the
  search (name, label, memo, nicknames) and the Uma menu are the page's own (`utils/veteranList.ts`). While
  a spark is asked for, a tile ends with the ones she is listed for, hers and then her parents'.
- **Every tile is drawn, never a page of them**: `?veteran=` and the way back from her card
  scroll to `#veteran-<id>`. To stay quick with 1,000, `VeteranTile` is `memo` and the tiles follow
  the controls through `useDeferredValue`, so what the tab hands down must keep its identity
  between renders (`shown`, `onOpen`). Another order, and an import, draw what the window holds and add the
  rest twenty at a time 0.9 s later (`useFirstFew`), or the order would be one long task before anything moved.
- **Her card** is laid out like the game's veteran screen: framed portrait, name, label,
  running style, scenario, trained date, the grade and score; her flags, game memo and the
  site's own note (`note`, which Team Trials shows too; the form edits it, a game veteran's
  included, and an import never writes it); five
  stat blocks (number and bar, **no per-stat letter**: the game data has no table for them,
  so they wait for the owner to confirm the ladder); the aptitude grid, with an up-arrow
  where she is above the uma's own letter. Tabs **Skills** (unique, evolved, gold, white,
  in the PvP guide's surfaces), **Sparks** (hers; "As a parent she passes on", her sparks plus
  her two parents' summed by name; the lineage, two parents with their two each,
  `LineageCard.tsx`) and
  **Training** (the deck with limit breaks, finishing places, scenario, fans, titles). A hand
  entry's Sparks and Training offer the import instead.
- **A lineage names its sparks by two switches** (`services/lineageSparksStore.ts`, on the
  device, one choice for the Collection and Team Trials). **All sparks**, off to start, names
  every spark of the parents and grandparents; at rest a parent shows her coloured ones and a
  count of the rest, a grandparent her blue one. **Group races**, off to start and only there with
  All sparks on, folds two or more race sparks of one uma into "N race sparks", which opens.
  A race spark is `Spark.kind === "race"`, the game's own type, never told by its name.
- **Her game data is fetched when her card opens** (`useVeteran`, GET /trained-umas/<id>: the
  raw `game_data` and the API's `sparks` names), never with the list, and read only through
  `utils/veteranGameData.ts`, which trusts nothing about the shape. Her lineage and deck name
  outfits and cards by the GAME's id (the catalogue's `game_id`). An edit or delete updates
  that cache; an import drops every one. **Several veterans asked for in the same moment
  travel in one request** (`services/veteranBatch.ts`, GET /trained-umas/details): the Team
  Trials page reads every plan's linked parents that way. Each is still her own query under
  her own key, so read one with `useVeteran` or `veteranQuery` and never fetch her yourself.
- **Colours** (`index.css` `:root`: `--color-stat-*`, `--color-spark-*`; `App.css`:
  `.grade-badge` / `.grade-band` by `data-tier`, `.spark-chip` / `.spark-dot` by
  `data-spark`, `.place-square` by `data-place`) are fills and edges only, never text, so one
  set serves every theme. The grade and podium fills are fixed game colours with dark ink.
- Tests: `CollectionPage.test.tsx` (the flows and her card), `trainedUmas.test.ts` (the form's
  rules), `veteranGameData.test.ts` (reading her game data), `veteranList.test.ts` (the search and the Uma menu), `veteranFilters.test.ts` (the filters and sorts),
  `veteranLook.test.ts` (a tile's lines and flags), `PartnerLookup.test.tsx` (the Partner ID box).

## Brand mark and display font

The site's brand mark is **text, not an image**. `components/Wordmark.tsx` renders
"Uma Carat Calculator" everywhere the old logo PNG appeared — navbar, sign-in card, OAuth
callback card, and since then the four share pictures. Change the brand text or its styling
there and all of them update together.

It is set in **Outfit**, installed as `@fontsource-variable/outfit` and imported in
`main.tsx` so the woff2 is **bundled** rather than fetched from Google's CDN. That means
no third-party request on page load, and the app keeps working under a strict CSP — the
same constraint that already forces the inline provider marks in
`components/auth/ProviderMarks.tsx`.

**Prefer `@fontsource` over a `<link>` to fonts.googleapis.com for any future font.**

The family is exposed as the `--font-display` `@theme` token (→ `font-display` utility)
and is used by the wordmark and by headings (every page's h1). Winning Live swaps it for
Unbounded and Tracen for Nunito, both bundled the same way. Body text stays on the system
stack, except on Tracen, which sets it in Nunito too.

### Why the nav wordmark stacks onto two lines until 70rem

The nav variant stacks onto two lines and only goes single-line at `min-[70rem]` (1120px),
not at `desktop-nav` (64rem) where the three-column bar begins. One line is ~192px; at
1024px the `grid-cols-[1fr_auto_1fr]` row leaves its left column ~166px beside the five
places and the controls, so until 2026-11-29 "Uma Carat" broke inside itself and touched
the tabs. Measured signed in on the default theme and Winning Live (the widest), one line
fits from ~1050px; 70rem leaves 35px or more. Stacked it is ~85px. Each line is
`whitespace-nowrap`. Re-measure (the gap from the wordmark to the tabs) if the bar gains a
place or a control.

Independently of the wordmark, that nav was **already** over-full at ≤900px, where the guest's
sign-in button wrapped, which is one reason the three-column bar starts at `desktop-nav` (64rem).
Moving the Income panel out of the nav and into the calculator page bought back one centre link's
worth of room. Measured again on 2026-11-29: "Sign in to sync" still wrapped at 1024px and pushed
search against the places, so from 64rem to 74rem the button reads just "Sign in".

### The wordmark sits on the bar's gutter, capped at the page column

**On a wide page the wordmark, the page's title and its content share one left edge.** Nothing
measures anything for it: the bar and the page each stop at `page-wide` with a 1rem gutter, so they
land on the same line. A wide page therefore uses the whole formula, `mx-auto w-[calc(100%-1rem)]
sm:w-[calc(100%-2rem)] max-w-page-wide`, and hands `max-w-page-wide` to its `ScreenHeader`. A gutter
INSIDE the capped box (`max-w-page-wide` around an `sm:mx-4`) looks the same on a laptop and
costs 32px on a wide screen, which is how the Calculator sat 16px off the wordmark until 2026-12-30. The
Timeline's gutter has to be inside its rows, so its list is that much wider instead
(`--tl-gutter`, `timeline.md`).

**The scrollbar's room is kept in both places.** On the desktop `/app` shell the bar is outside the
scroller, so a scrollbar that takes up width (Windows, Linux) used to put the page half its width to
the left of the bar. The scroller now has `scrollbar-gutter: stable`, and the bar ends in an empty
box that always has a scrollbar of its own (`<Navbar aboveScroller />`, `ApplicationViews.tsx`), so
both lose the same width and nothing is measured. Home and the info pages scroll the document, bar
included, so they render a plain `<Navbar />`. Not `stable both-edges`: it leaves a gap at the left
of every pinned bar.

Since 2026-09-13 the desktop navbar is a plain bar on every page, and the branding
cell has no indent of its own. Its gutter is `px-4` (`px-5` until 2026-12-30), the same 1rem every
page keeps on either side. Since 2026-10-09 the bar's three columns stop at `96rem`,
the same cap as the pages. The border and background still span the window. On a
wide screen the wordmark and the account controls used to sit at the window's edges, and
cropping a recording to 16:9 cut both off (asked for while filming). Below
1568px (`96rem` plus the two `px-4` gutters) the cap never engages. It is one cap for the
whole bar and depends on no page, so the rule below still holds.

Until 2026-09-13 the wordmark was indented per page by a calc
(`--nav-inset` from `.app-canvas-shell` / `.home-canvas-shell`, a `--shell-scrollbar`
measured by a `ResizeObserver` in `ApplicationViews`, and a `@container` on the `<nav>`
so `cqw` could see the content box) to sit the wordmark's "U" over the calculator's
INCOME & RESOURCES heading or the home hero's "P". The owner asked for it flush left
instead, and the whole mechanism went with it. Don't reintroduce a page-specific inset:
the navbar is a shared frame, and the pages under it change independently of it.

---

## Timeline list (`components/timeline/`)

**Moved to [`docs/timeline.md`](timeline.md)** (2026-11-24): how the list is built, the
card shapes and what decides them, the hook names a theme may select, recommended panels,
deep links, marker cards, and a table of what changes at which width. The short form of
its rules loads by itself whenever a session opens the folder (the notes repo's
`.claude/rules/timeline.md`).

---

## Legend Races page (`components/legend-races/`)

`/app/legend-races` is the second page of the Timeline screen, reached from that screen's
bar (it had a navbar tab of its own until 2026-11-24; see "Screen bars"). It
shows when each batch of umas joins the daily legend races, and when the ones the reader
marked have their Star Pieces. Plans and decisions, in the workspace's notes repo:
`notes/legend-look-plan.md` (the page as it is since 2026-12-30) and
`notes/archive/legend-races-plan.md`.

- **Everything editable comes from the API.** Batches and umas from
  `daily_legend_race_data`; the title and the text behind the "?" beside it
  from the `daily-legend-races` site page (`PageName`: the text floats over the page and is in the
  document while closed); what 4 and 5 stars cost from `calculation_constants`. The provider defaults
  the collection to `[]`, so an API without it shows the empty state.
- **Nothing is folded.** Every batch is a row of one panel (`BatchRows`): its name and date, then a
  column each for its 3, 2 and 1 star umas. The columns are the same widths in every row, so the
  2px lines between them meet all the way down. Below `lg` a batch's star groups stack, with the
  line across. The search (names and nicknames) and the chips (All, Out now, Coming, Marked) narrow
  the rows, never the chart above them.
- **A batch with no date is TENTATIVE, and shown** (owner's call, 2026-10-05). An editor enters a
  future batch before the timeline has a banner for it, so `start_date` and `banner_timeline` are
  null. These come last, in the order entered (by name "6.5th" sorts before "6th"), and the row
  itself says "No date yet, tentative", since a search can show it alone. It has a dashed edge, no
  countdown and no Timeline link. **The Timeline does not show it**: its button needs a banner card to
  sit on (`legendRacesByBanner` reads `datedReleases`). A tentative batch with no umas is a
  draft: the API holds it back and `tentativeReleases` drops it too.
- **The rules are pure functions**: `utils/dailyLegendRaces.ts` (the batches in the page's order,
  by-banner grouping, the countdown wording, the `?release=` deep link) and
  `utils/starPieceQueue.ts` (below). The outfit split is `utils/umaName.ts`.
- **A tile gives an alternate outfit its own line** (`splitOutfit`: "Mejiro McQueen
  (Anime)" is "Mejiro McQueen" over a smaller "Anime"). The outfit is what tells two
  versions of an uma apart and it sits at the end of the name, so one clamp over the
  whole name cut off exactly that part. The full name is the tile's `title`.
- **No face here is drawn past 52px**, so every screen takes the small copy of her art ("Small
  copies" above).
- **A far-off countdown is rounded** (`arrivalCountdown`): days up to 90, then "in
  about 6 months", then years to the nearest half. Nearly every far date is an
  estimate, and "in 720 days" claimed a precision it does not have.
- **The arrival highlight is the Timeline's outline** (`TIMELINE_FOCUS_HIGHLIGHT`), but drawn inside
  the row because the panel clips. It was a `ring-*` until 2026-10-05, which the gold and gilded
  themes' own `box-shadow` on `.card-panel` overrode, so it never drew in the default theme.
- **On the Timeline a batch is a button, not a card.** `LegendRaceNote` sits in the header of
  the card of the banner it arrives with (`banner_timeline` id, grouped by
  `legendRacesByBanner`), beside the countdown, like the staggered-release notes, so it
  cannot resize the art. It reads "join" until the batch is out and "joined" after. It
  links to `?release=<id>`; the page card links back with a `banner` focus. A full-width marker card was tried first and floated between unrelated
  cards. Its icons use the `--color-legend-race` token.
- **Only the daily batches live here.** The limited-time Legend Race events are bars on the
  Timeline, with a "Legend Races" box in its filter (timeline.md, "A Legend Race event is a bar
  per race"). This page listed them too until 2026-12-24, when the team asked for the second
  copy to go. An event with no banner running at its start is therefore drawn nowhere for a
  player; the admin panel's Events library is where an editor finds it.
- **A tap on an uma's picture marks her** (`hooks/useLegendRaceMarks.ts`; why, in
  `notes/legend-race-marks-plan.md`). The mark is the uma, not her race, and the account's, not a
  plan's. The flag in the corner is always drawn, so a phone shows the picture can be tapped, and her
  name is the link to her page: the button is the link's sibling, never inside it. A marked tile gets
  a filled flag, a tint and an outline, none of which takes room, and nobody else is dimmed. The
  Marked chart above grows as she is marked, so `markInPlace` scrolls by as much and her tile stays under
  the finger; the page turns off the browser's own scroll anchoring for that. Against an API without
  marks there is no flag and no Marked chip, and the picture is a link as before.
- **The marked umas are a queue, because there is ONE race a day in total**, not one for each uma:
  the game gives one Daily Legend Race Ticket and a player can hold one. A win is one Star Piece, the
  first win of each uma 10 more. So the chart plays the days out in the player's order: a day's race goes
  to the first uma whose race is out and whose goal is not met.

  | Day | Special Week, 148 of 150 | King Halo, 10 of 25 |
  |---|---|---|
  | 1 | 149 | 10 |
  | 2 | 150, ready | 10 |
  | 3 | | 11 |

- **A count is saved with the moment it was typed (`pieces_at`), and the days since are played out from
  there**, so the box is right weeks later without anyone typing. Because the days are derived, a
  change to anything they depend on (a goal, the order, a mark) must first write down what they came to so
  far: every edit in `starPieceQueue.ts` rolls the counts to now before it changes a row. Without that,
  moving an uma up today would hand her last week's races too. Unmarking freezes her count, and
  marking her again starts from it: five days unmarked are not five races run.
- **No count, no day.** An uma with nothing typed shows when her race comes out, and holds up
  nobody behind her.
- **Goals:** Unlock (150, 100 or 25 pieces by her stars), 4 stars, 5 stars, or a number of the
  player's own. A star goal saves the STAR; its cost is that one step's and is read live from the
  constants, so a corrected cost moves every day at once. A blank cost is not offered.
- **They save on their own route, `PUT /star-pieces`** (`services/useStarPieceRows.ts`), never with the
  plan: the whole list goes, with the `version` it was read at. A 409 means another tab or device saved
  first; the answer carries its rows, and the edits not yet saved are replayed on them. That is why
  an edit is a function of the rows and never a finished list. A guest's are `starPieces` in the
  device store, and move to the account at sign-in with the marks (`moveStarPieces`); where both know an
  uma, the later count wins.
- **The chart** (`MarkedChart`, from 768px) is two columns side by side, names and fields at the left and
  the line of time at the right, so its row height is a constant they share. Narrower,
  `MarkedCards` is a card each in one row to swipe.
- **Two things move here on Normal and Max** (`motion/legend/`), and a press on either ends whatever still plays (`cutOff.ts`).
  A mark sends a copy of her picture to her place at the top; with that place out of sight, or behind the site's
  bars, only her flag waves, and taking a mark off plays nothing. Where the row has to move on for her, her empty card slides in with the others. The arrows slide the two umas past each other, bars and all.
  Each marked uma's rows carry `data-marked`, both of them on the chart. On a phone the row of cards goes to the uma that was
  marked or moved (`holdRow.ts`). It doesn't snap meanwhile: Safari snaps a frame after the change, which showed as a jump.
  The pictures of the cards off to the side are fetched ahead (`fetchPictures`), or one slides in as an empty box.
  On Max a marked uma who has all her Star Pieces gets a card when the page opens: "Animation", "What plays on Max".
- **`Share picture`** is the same drawing; see "Share picture", the seventh.
- **The page's box wears `AD_PLACES_CLASS.legendRaces` and nothing else**, because Raptive finds it by that
  exact text. Its width, gap and scroll anchoring are `[data-ad-places="legend-races"]` in `App.css`. Ads go
  between its direct children (after the favorites, the marked umas or the whole schedule), so keep
  each of those one child.
- **The oshi strip reads the covered oshis only** (`oshis.slice(0, oshi_slots)`), the
  same cut as the account picture.
- **Head tags come from `AppRouteMeta`**, which reads the site page as an OPTIONAL read
  (`page(slug, { optional: true })`): the one deployment that ships this page builds
  the site against the old API, which has no row yet. The PvP page's `pvp-guides` read is optional
  too; every other page read stays strict.

## PvP page (`components/pvp/`)

`/app/pvp`: one Champions Meeting or League of Heroes event at a time, with its guide
(`GET /pvp-guides/<kind>/<id>`, `backend/docs/api-reference.md`, "PvP guides").

- **On this page early access holds back a site guide set to Supporters, and a guide's JP-only
  skills** (those have their own bullet below, "The skill card is the same for every reader"; the team and the owner,
  2026-12-03, `notes/guide-visibility-plan-2.md`; round 1 was `notes/guide-visibility-plan.md`).
  `usePvpAccess()` (`hooks/usePvpAccess.ts`) says WHO: `open`, `pending` (the account is still
  loading, so a supporter never sees the card flash; `PvpGuidePage` draws only a "checking" line)
  or `locked` (`account.early_access`, `benefits.early_access_for`: any paid tier, staff, or the
  admin's grant). Each event's guide says WHAT, from `/calculator-data`: `guide_visibility`
  (`"supporters"`, `"public"`, null for none or Private). Locked, the page is the supporter's
  page but for one panel: on Recommendations, with the site's guide chosen and
  `guideForSupporters(event)`, the Site Guide / Community Guides switch is drawn and
  `PvpEarlyAccess` under it (a link to the nearest Public guide, `nearestFreeGuideEvent`, sign
  in, Patreon, or "link your Patreon on your account page"), and that guide is never fetched. A
  guide marked under construction says so on the card (`earlyAccessText`), from the event list's
  `guide_under_construction`: nobody should pledge for a guide and find it unfinished.
  Every event is listed, My Team, CM Runs (an account still) and the Gallery are open, a bare
  `/app/pvp` lands where it does for a supporter, and the team window and the navbar's Team
  button wait only for the account (`TeamDrawerProvider`'s `available`). The API refuses a
  Supporters guide and its comments itself (a 403 `supporters_only`, which `usePvpGuide` reads as
  `locked` and the page draws as the card). Nothing in code opens a guide (the rolling free
  guide, `PVP_OPEN_CM_NUMBER` and the "My Team and Gallery" switch are gone).

- **The event lives in the URL**: `?event=cm-12` / `loh-7`, the event's database id
  (`utils/pvpEvent.ts`). `refForRaceEvent` is the ONE place that maps `event_type` to the
  kind, so the Timeline card links to a guide without branching on the tag. No parameter
  opens on the running event, else the next, else the newest (`defaultPvpEvent`).
- **So does the guide's running style**: `?style=front` / `pace` / ... (`PVP_STYLE_PARAM`,
  `parsePvpStyle`; never `everyone`, which is not a tab). `?style=all` is the "All" tab
  (the team, 2026-10-21): every style's pane at once, two abreast from `lg`, offered only when a
  guide has two or more styles (`styleTabs`). Its type is `PvpStyleTab`, which only the guide's
  tabs and the page memory take; a team member's style stays a `PvpStyle`. The page owns it and
  `PvpGuideView`'s tabs are controlled; a tab click `replace`s, so Back never steps through tabs.
  **With no style asked for, the guide opens on its first style**, in the usual Front, Pace,
  Late, End order (`pickStyle(styles, wanted)`), **never on its top-ranked one** (owner,
  2026-10-27, reversing 2026-10-23 at the team's request: players keep to one style, and the page
  must not move them because of the meta analysis). The ranking only labels the tabs:
  `parseStyleRanking` reads `style_ranking` ("Pace>>End>Late>Front"; `>>` a clear gap, `=` / `>=`
  level; a word that names no style, CM 20's "Blaze", stays a step with `style: null`), and each
  ranked tab shows its place ("Pace #1", `styleRanks`), `aria-hidden` so the tab's name stays the
  style's. **Changing the event keeps `?style=`**, so Next stays on the reader's style. A guide
  with nothing for the asked-for style shows its first and leaves the parameter alone, so the
  pick returns on the next event that has it. On a phone the five tabs are equal columns on one
  line.
- **Comments on a guide** (the team, 2026-10-21; `guide-comments-plan.md`): one thread per
  section, `""` for the whole guide (the side column's last box) and one per running style (under
  the style's pane). Each button names its thread ("Comments on Pace", "Comments on the whole
  guide"): on a phone the two sit one after the other. `GuideComments` folds each until opened,
  showing the guide's `comment_counts`, so nothing is fetched for a section nobody opens; the All
  tab's box header shows each style's count beside "Open Pace", the way to its tab. Open, it is
  the gallery's `GalleryComments` with a `guideThread` source (`services/guideComments.ts`),
  which keeps the guide's counts in step through `patchPvpGuide`. Every comment, gallery or
  guide, has a thumbs-up and a thumbs-down with the score between (`useCommentWrites().vote`;
  staff see the split in the score's title).
- **Pinned rows** (the team, 2026-10-22): from `md` up the event band (Previous, the
  event, Next) sticks at the top of the shell's scroller (desktop) or under the navbar,
  and the View tabs under it; on a phone the band scrolls away and the View tabs stick
  under the navbar. The band scrolled away everywhere from 2026-11-24 (review item 4: it
  held 52px of the screen for the whole read) until the team asked for it back and the
  owner chose desktop only (2026-11-25). Since 2026-12-22 the pinned band also holds the
  place's page tabs ("Screen bars", "PvP pins one band"). The
  running-style tabs, the guide's side
  column, the gallery's open post and the team builder's docked panels stick under them.
  The offsets are MEASURED by `hooks/usePvpStickyOffsets.ts` into CSS variables on the page
  root (`--pvp-band-top`, `--pvp-tabs-top`, `--pvp-below-tabs`, `--pvp-viewport-h`); a new pinned row reads
  those, never a rem guess. The side column (`.pvp-side-sticky`, App.css) pins when it fits
  and otherwise scrolls with the page until its end shows. Pinning works on a phone only
  because the /app scroller is `overflow-x-clip` below app-shell, not a scroll container
  (`views/ApplicationViews.tsx`): put overflow-y back on it and every sticky inside /app
  stops engaging there.
- **The tab remembers where it left the page** (`services/pvpPageMemory.ts`, sessionStorage,
  so a new tab opens on the current event). A bare `/app/pvp`, the navbar link, `<Navigate
  replace>`s to the last address, and an address that names no style (a Timeline card's
  link) opens on the last style shown, on any event. Two keys on purpose: the page key is rewritten on every visit and would
  drop the style. Tests must `sessionStorage.clear()` in `beforeEach`.
  **Every address the page writes names its event** (`setParam` pins the one on screen,
  then writes event, view, style in that order, the same as "Copy link"). Without it,
  Recommendations (which deletes `?view=`) turned a page opened from the navbar back into
  the bare `/app/pvp`, the restore sent it to the remembered `?view=team`, and the tab was
  unreachable until the event changed.
- **"Copy link" in the header** copies the guide's preview link, `/guide/cm-21?style=pace`
  (`guideLinkPath`, since 2026-10-24: the API answers it with link-preview tags and a
  picture, backend `views/guide_share.py`, then forwards to `/app/pvp?event=…`), naming
  the event always (even on the default landing) and the style on screen. The Gallery
  view copies `/app/pvp?event=…&view=gallery`. Never `view=team` (the builder is the
  reader's own, so the link opens the guide) and never `post` (a post's link is
  `/post/<id>`). The dev server redirects `/guide/…` itself (`vite.config.ts`), as `/plan/…`.
- **The header renders from the calculator payload**, guide or not (`EventHeader`, a hero since
  the 2026-12-15 restyle), and stays LIGHT (owner, 2026-10-13: boxed grids, then pills, both read
  as congested): the "Champions Meeting 20" kicker over the cup name (the page's `h1`) with the
  loaded guide's scenario beside it (its logo and name; the word "Scenario" is for screen readers
  only), the dates and links, and the course as four pairs, unboxed
  (`announcedCoursePairs`, the Timeline card's too: see "Course pairs"). The art is on the right
  with the countdown on it. When narrow it is on top, whole at 16:9 whatever the width: a height
  cap there crops the title and the conditions printed on it. Under them the schedule is a rail (`.pvp-rail`, a
  list when narrow): the start date plus the eight `*_hours` calculation constants
  (`milestones`), passed steps filled, the next one ringed. A null LoH offset hides that step.
- **Course pairs (owner, 2026-10-29).** Wherever the site shows a race's course (the PvP
  header, the Timeline card, the team picture) it is FOUR pairs from `coursePairs`
  (`utils/courseDetails.ts`): Racecourse over its direction ("Left-handed"), Distance over
  its band, Surface over the ground ("Firm ground"), Weather over the season. The line
  under each headline is the same size, a step lighter, never a small muted footnote: the
  owner wants both treated as equally important. A half not announced reads "TBD"; a pair
  with neither half is left out. Editor values that don't parse show as typed.
- **The view tab row must not set `overflow-x-auto`**: overflow on one axis makes the other
  `auto`, and the tabs' `-mb-px` underline then drew a vertical scrollbar. It is a grid with a
  column per tab, so it never wraps either.
- **Four views under the header, `?view=`**: Recommendations (the guide, default, no
  parameter), My Team (`team`, the builder), CM Runs (`runs`, "LoH Runs" on a League of Heroes:
  the player's logged tickets; see "CM Runs view" below) and Gallery (`gallery`, the posted
  teams; see "Gallery view" below). An editor gets a fifth, Edit Guide. On a phone the tabs show
  their `short` labels (Guide, Team, Runs, Edit); the full label stays the accessible name. The
  guide is fetched only on Recommendations.
- **No Rankings view since 2026-11-24.** The PvP page had one (`?view=rankings`,
  early access only, from 2026-10-27): the event's gallery posts counted, each row beside
  what the guide does with it, and the most copied posts. The owner removed it as redundant
  with the Rankings page's PvP tab, which counts every finished saved team and shows each pick's
  share of the gallery. An old `?view=rankings` link reads as Recommendations. The API's `GET
  /rankings/gallery/<kind>/<id>` stays (that PvP tab reads it), without the most copied posts.
- **Only the guide is fetched**, by `hooks/usePvpGuide.ts`, with a module-level cache for
  the tab's life (errors are not cached). A 404 is "No guide for this event yet"; staff get
  drafts with a "Private, visible to staff only." bar. A guide an editor marked **Under
  construction** (`under_construction`, the Guide tab's checkbox; the team, 2026-10-24) gets a
  banner in the same place, above the band, with a `staging` hazard-tape strip
  (`.construction-stripes`): it covers nothing, so the guide stays readable under it.
- **Every guide section is optional** and steps aside when empty. On top, the band
  (`GuideBand`); under it, from `xl`, two columns: a side column (general skills, the whole
  guide's thread) and ONE style pane. Below `xl` the general skills come ABOVE the style tabs,
  with the rest of what is team-wide, and only the thread follows the style (`order-last`): a
  phone reads band, general skills, tabs, the style, then the thread.
- **What changed** (`GuideChangelog`, under the band; `notes/guide-changelog-plan.md`): one closed
  row with the newest date, opening into up to ten dates. The API sends an entry per editing
  sitting (`changelog`); the page puts the entries of one local day under one date, grouped by the
  `formatDate` string itself. Nothing at all without entries, and never on a community guide. An
  `((Uma))` here is her face and her name (`InlineNote`'s `umaNames`); everywhere else in a guide
  it is the face alone. The entries aren't in the guide document: `hydrateGuide` carries them, and the mentions their lines
  name, over from the server's last answer.
- **The band** (release 3 of `guide-visuals-plan.md`, 2026-10-23; ONE panel since 2026-12-15, the
  owner's call). Across the top, the style ranking (`RankingLine`), a row of steps once it has
  40rem and a list on a phone (a container query on a WRAPPER: a query reads an ancestor, so
  `@xl:` on the list's own classes never fired), each step the rank, the name in its colour and
  three top-star faces, a button to the tab ("Pace, rank 1"); `>>` is "≫ gap", `=`/`>=` "level",
  with words for screen readers; a non-style word is a plain step. **A mark inside a box sits on
  the hairline between its two steps, on an opaque ground of its own** (">" a disc; a level's a
  tag with its word, the owner's call of 2026-12-16, a disc only where five steps share a line
  under 48rem), and the box's edges are a layer OVER the steps (`.pvp-rank__cell::after`), so no
  step's fill hides an edge or runs under a mark (web #663, 2026-12-16). The marks are drawn
  (`MARK_PATHS`), never typed, and `--pad` + `--padl` come out of the umas' size: change them
  only as a pair that keeps the sum. Then the short description and the meta analysis (on a phone
  cut at the last whole line under 5.25rem, with no fade, and "Read more" when longer). Under
  them, side by side once the panel has 52rem and otherwise stacked: the team comps with three
  places in the styles' colours (`parseTeamComp`; a comp it can't count stays words only), then
  Recommended stats (one plain row as five tiles, otherwise the table with every row's label and
  footnote, since a guide may hold several rows with notes). The scenario is beside the event's
  name in the header, and "Cards marked Link are linked to ..." sits over the decks.
- **Running-style colours are Hakuraku's** (the team, 2026-10-23), the `--color-style-*`
  variables in `index.css`'s `:root` (NOT `@theme`: Tailwind emits a `@theme` variable only when
  a utility uses it, and these are read through inline `var()`, so all but one went missing),
  with Hakuraku's colorblind set under `[data-colorblind-mode="true"]`. A name takes its colour
  through `.style-ink` (App.css), which the light themes undo (yellow on white is about 1.3:1);
  there a `.style-dot` beside the name carries it instead. Used on the ladder, the style tabs'
  dots, the comp places and the All tab's style titles; always beside the word.
- **General skills (`style: "everyone"`) are a section of their own, "General skills", in the
  side column** (owner, 2026-10-17). They are team-wide, like the stats; merged into every
  position's tab (as the page first shipped) they read as that position's own picks. A position's
  "Recommended skills" shows its OWN rows only. `skillsForPosition` feeds both (one style's rows,
  tier then order), and `SkillCategories` splits each into subcategories (`SKILL_CATEGORY_ORDER`:
  Acceleration, Early-Race / Mid-Game, Late-Race, Core skills, Speed, Recovery, Green skills,
  Debuffs). **The My Team skills panel still merges them** (`guideSkillsByCategory(guide,
  position)`): it is a checklist for one position's team, and says it includes the general
  skills. Style tabs list only styles with content (`stylesWithContent`).
  **Below `xl` General skills can be folded** (a `<details>`), and start open: folded, they were
  easy to miss (the team, 2026-11-17). A fold is remembered until a reload (`useRememberedOpen`);
  from `xl` there is none. The width is `NARROW_QUERY`, read in the first render and followed
  with the window, "narrow?" so the test stub's no-match is the desktop default.
- **Skills keep their type groups; each tier is a row of same-size cells** (the team, 2026-10-23:
  types stay apart, and a box's size never depends on its name's length, after Hakuraku's list).
  Inside a type, a tier row is the badge in its own column (`tierLabel`, one list `TIER_LABELS`;
  a plate on a gold ramp, `pvp.css` "Skill tiers": T0 gold with its row lightly tinted, T1 pale
  gold, T2 a gold edge, T3 and T4 plain) beside a grid of `SkillCell`s, so a long tier wraps
  under its own badge. A cell is the icon and the name at one font size, two lines at most, and a
  caption (the unique's owner, else the note as plain words, `plainNoteText`) only while the name
  fits one line: the text is a column that wraps, so a caption with no room moves to a clipped
  second column. No width rule (an 11rem one cut "Shooting Star of Dioskouroi" in wide cells and
  hid short names' owners in narrow ones, 2026-10-24). A trailing ○/◎/☆/♡ is held to its word
  (`keepMarkWithName`). `SkillDetail` on hover; the gold, unique and evolved surfaces stay. Cells
  are 9.5rem at least, 13rem once the list has 32rem (a container query: the side column is
  narrow at every width that shows it). `SkillChip` is the editor's.
- **Uma tiles are one size and shape** (the team, 2026-10-23). A style's umas are grouped by
  stars (`UmaTiers`, 2026-12-15): each star tier is a plate over its tiles, on the skill tiers'
  gold ramp (5 gold, 4 pale gold, 3 a gold edge, fewer plain); the tiers sit side by side and
  wrap, and a tier's own tiles wrap under its plate. Tiles are 9rem, three abreast on a phone.
  Every `UmaTile` has fixed rows: portrait (a role tag on its corner), the name on up to two
  lines, the outfit on its own line (`splitOutfit`, `utils/umaName.ts`; blank when none), and,
  once any uma of the style has a note or a unique, a foot naming the note's first `[[skill]]`,
  else its words, else her unique. The editor keeps a smaller tile with the stars on it
  (`UmaTile` without `tier`).
  **Aptitude letters** (release 4, 2026-10-23): each guide uma carries `apt` (the API's ten
  columns), and `guideUmaAptitudes(apt, event, style)` picks this course's distance and the
  row's style, plus the surface only below A (the picker's `aptitudeKeysForEvent`). They
  print under the outfit, C amber and D or worse red, on every tile of the style once any
  has letters. Pairs wrap whole (a gap between them, no dot), never truncate: a tile is
  about 90px inside on a phone and on the All tab, too narrow for "Medium A · Front A" or a
  third pair; the tile fills its grid row and pins the note slot to the bottom, so a
  wrapped tile keeps its neighbours level; a role that only restates them ("Sprint F Front E",
  `isAptitudeOnlyRole`) steps aside, a real role ("Normal Front") stays.
  Card names (deck and swap-in) get the same two-line box, balanced, so every card's
  reasons start level; a deck card's rarity rides its last word ("Marvelous / Sunday SR"). A guide answer
  without `apt` (an older API) keeps its roles and draws no row. The editor shows the same.
- **A deck shows six cards a row only when its pane is 42rem wide** (`@2xl`, the pane is
  a container): narrower, three a row, where six were about 55px and their notes ran into
  each other.
- **A style's chapters are Umas, Skills and Decks** (2026-12-15): each heading carries the
  style's colour bar and `data-chapter`, and `JumpLinks` links to them beside the style tabs in
  the pinned row, marking the one on screen. Drawn only with room for both, so never on a phone,
  and not on the All tab. Headings are found inside the pane, never by id: a community guide can
  be on the page beside the site's.
- **The All tab is a quick preview** (owner, 2026-10-24; release B of
  `guide-visuals-plan-2.md`), its own component (`AllStylesPreview.tsx`), not `StylePane`
  with a compact switch. A box per style, two abreast from `lg`, in the tabs' fixed order
  (`STYLE_ORDER`; the team, 2026-10-31, it was the ranking's); a header with the rank, the comment count and "Open Pace →"; then
  one line apiece, a label beside it (above it on a phone): the top six faces (`topUmas`,
  `FaceTile`, faces only), the best tier's first two skills (`topTierSkills`; three were
  85px and cut), every ladder deck's six cards as art (`MiniCard`, Link badge and borrow tab
  kept; a note-only slot is `MiniNoteSlot`, the stat icon for "Any Wit"), and each swap-in
  row's first six. A line with more ends in "+N", which opens the style. Every line is the
  same seven-track grid, so faces and cards line up. Names, stars, roles, notes, rarities
  and a slot's reasons and "or"s are in the hover; the letters, the budget control and the
  "In every deck" / "Compared with" lines are on the style's own tab only.
  Never add a second "compare" pane: it was tried and read as every card listed twice.
  "New since <previous event>" is collapsed by default for the same reason.
- **`==words==` is red and `[[Skill name]]` is a skill** in any guide text:
  `utils/remarkHighlight.ts` is a remark plugin in `MarkdownContent` (emits `<mark>`, styled
  `text-highlight`, and `<span data-skill>`, which the caller's `renderSkill` turns into a
  `SkillMention` chip; raw HTML stays off) and `splitNoteText` feeds `InlineNote` for
  one-line notes. Mentions resolve through the guide's `skill_mentions`, provided by
  `SkillMentionsContext` in `PvpGuideView`; an unresolved one is its plain name.
  `MarkdownContent` escapes `[[`/`]]` before parsing, because `[[Updrafters]](FF)` is
  otherwise a markdown link. Token `--color-highlight`. **Except on a card**: a deck slot's note is
  drawn with no red and no bold (the team, 2026-10-23), whatever it holds.
- **`((Uma name))` is her picture** (the team; review items 6 and C, 2026-11-24): the same plugin
  emits `<span data-uma>`, a caller's `renderUma` and `InlineNote` draw `UmaMention` (her
  `FramedUma` at 2.4em, opening her card), resolved through the guide's `uma_mentions`
  (`UmaMentionsContext`, beside the skills'). An outfit's own brackets sit inside: `((Oguri Cap
  (Christmas)))`. Exact catalogue names only; a nickname stays words. A style-ranking step that
  is a whole `((Name))` (`umaStepName`) shows her picture where a style's faces go. The editor
  offers names on `((` (`MentionField`), and `hydrateGuide` / `validateDocument` resolve and
  check them.
- **A deck slot's note is read as parts** (`utils/deckNotes.ts`, `parseSlotNote`; release 2
  of `guide-visuals-plan.md`): `[[skills]]` become small same-size `SkillCell`s the card's
  width, the fixed tags ("1SP"/"2SP", "Stats", "Hints", "Initial Friendship", in the
  guide's words) pills, "or any Wit" one line with the stat icon (`AnyTypeLine`), and
  "Scenario Link" (or the sheet-era bare "Link") a gold **Link badge** in the top-left
  corner of the card's art, with "Linked to <scenario>" on hover and for screen readers
  (owner's pick, 2026-10-23; it replaced web #160's red ring on the mention, which stays
  only in prose). Parts are split on "&", "+", "," and "and/or", with mentions masked
  first so "Fast & Furious" stays whole. Anything unread is kept as the author's words;
  a note with nothing read comes back whole. A non-SSR card or alternative shows its
  rarity ("Light Hello R").
- **Decks: one at a time, by budget** (owner, 2026-10-23). A style's decks that are not
  swap-ins form a ladder; with two or more, a "Deck budget" control (their labels, then
  "All") picks one, or All opens every one. ONE pick for the page (every style, the All
  tab), remembered per device (`rememberDeckBudget`, localStorage); a label a style lacks
  shows its first deck. The decks sit in a tray (`.pvp-tray`) whose head holds the heading, the
  budget control, the deck's card-type tally and "Use this deck" (`DeckTools`; under All, on each
  deck's own line). Above the decks, "In every Pace deck: …" (`cardsInEveryDeck`); in each deck
  after the first, "Compared with Beginner: swaps in … for …" (`deckChanges`, main rows by card
  id). No mark on the cards themselves (the team: they distracted). **A budget switch trades
  cards** (owner, 2026-10-24; round 2 of the plan, `guide-visuals-plan-2.md`): the deck last
  shown alone keeps one box (key `"one"`), and `DeckGrid` keys each cell by its CARD under
  `AnimatePresence mode="popLayout"`, so a card both decks hold keeps its element and glides to
  its new slot (`layout="position"`), a leaving card fades and shrinks out, a new one grows in a
  beat later. Keying the box by deck made it fold away while the next unfolded, a vertical jump.
  Every deck's card art is preloaded once the decks show, or a new card grew in as words and its
  picture came later. **Only All folds and unfolds boxes** (height, about 280ms), around the box
  on screen. Overflow is hidden only while a deck folds, so hover details are
  not clipped once it settles. A style's pane is keyed `pane-<style>` (another style is another
  pane, drawn at once; the bare style collided with its comments thread's key).
- **A swap-in deck is a row, not a deck** (`is_highlighted`, the editor's "Swap-ins"
  switch, formerly "Gold box"; the guide's Honorable Mentions): smaller cards with their
  reasons, no slots, no borrow tab, in a recessed panel (`.pvp-mentions`, each card a small
  section of its own). Not gold: the gold box read as the top pick. The editor marks one with a
  recessed `bg-gray-900` box of its own.
- **A skill's other versions ride along.** The API sends each embedded skill with its own
  `version` label (`○ white`, `◎ white`, `◎ gold`, `evolved`) and `versions`, its other
  forms, derived server side from the game data (same group plus the evolution link), never
  stored. `SkillVersions` (`SkillDetail.tsx`) lists them under the chip's and the mention's hover
  detail (a chip carries no badge for its other versions: the game prints ○/◎ in the name, and a
  ◎ badge beside it read as a version that doesn't exist; removed 2026-10-18), and the team
  builder's skills panel counts a source that teaches the pick or a version that covers it
  (`familySources` in `utils/pvpGuide.ts`): a card that teaches the gold teaches the white too
  (owner, 2026-10-14), so a gold on the team covers a white pick and a white never covers a gold;
  an evolved pick is covered by a base, "(evolve it)". **Colour is `rarity`, never `tier`**: most
  green skills (and the Straightaways / Corners whites) come as a ○ and a ◎, BOTH white at tiers
  1 and 2, some with a gold at tier 3. A ○ and its ◎ are one skill to a team (owner, 2026-10-16),
  since nothing teaches a ◎ and a guide may name either (the admin's track-greens button and
  sheet import add the ○ since 2026-10-18; older guides still name the ◎): they cover each other
  in the panel, and the picker's skill search and pinned chips treat them as one
  (`whiteSkillPairs` in `utils/pvpTeams.ts`). The gold above them stays a separate skill to
  search. A guide may list the white and the gold as two rows when their usefulness differs
  (owner, 2026-10-14); they show as two chips.
- **A skill's hover detail is `SkillDetail`** (`components/pvp/SkillDetail.tsx`, 2026-10-23),
  shared by `SkillChip`, `SkillCell`, `SkillMention` and the Encyclopedia's skill rows: name
  (unique owner, a "JP only" tag when `availability === "jp"`), description, the readable text
  the API builds from the game data (`readable`: Only after / When / Does, with timing and the
  wit check; a `raw` phrase is the game's own code in a `<code>` box, never reworded on the
  client), where a player gets it (`sources`: a few outfits and cards, on-global first, "+N
  more"), the other versions, and "English text: UmaTL fan translation." when `uses_translation`.
  A chip of a JP-only skill carries the tag too; an evolved skill is drawn on `.skill-evolved` (the
  game's own pink, with its brown text darkened to read). Absent fields (an editor preview, an older
  API) read as a plain global skill. **The guide editor widens the catalogue** with `GET /skills`
  (`withShownSkills`, `utils/skillList.ts`) so a writer can pick and `[[mention]]` a JP-only
  skill by any of its names; the builder's own catalogue stays global-only.
- **A guide's hover popups are drawn on `<body>`** (`useHoverPopup` in
  `components/pvp/hoverPopup.tsx`, Floating UI, 2026-11-02). Drawn inside its tile, a popup rose
  only as high as the tile's stacking context, and the sticky General skills column and the
  deck's `layout` cells each make one, so popups slid under their neighbours. It opens after a
  120 ms hover, on `:focus-visible` or a tap, flips above when there's no room below, and stays
  on screen, clear of the pinned bars above and the footer ad below. An uma's tile that opens her
  full card on a click has no hover popup. It is `aria-hidden` and mounted only while open; the
  screen reader's copy is an `sr-only` `role="tooltip"` inside the tile, named by
  `aria-describedby`. **Nothing inside a tile with a popup opens one of its own**
  (`InsideHoverContext`; Tailwind's `group-hover` answers to any hovered ancestor, which once
  opened three at a time): a `[[mention]]` there is a plain pill, and the popup lists the skills
  its note names at the bottom (`MentionedSkills`, under a rule, crediting UmaTL whenever their
  text is theirs). A skill's other versions are rows led by a colour pill (`KindPill`), so the
  two lists read apart.
- **The skill card is the same for every reader, on a guide too (owner, 2026-12-28).** Its readable
  text, sources, type, cost, UmaTL credit and link to the skill's page were early access only on a
  guide until then. `SkillDetail` asks nothing about the reader, and the API sends every skill's
  facts to everyone. **What stays early access is a guide's JP-only skills**: the API alone decides
  (`pvp_guide_editing.sees_jp_only_skills`) and leaves them out of the answer for everyone else, the
  site guide's and a player's guide's alike, so the page has nothing to hide.
- **The Skills page is `/app/skills`** (`components/skills/SkillsPage.tsx`, 2026-10-23):
  every `GET /skills` row, searched by any name a skill answers to (`filterSkills`,
  `utils/skillSearch.ts`) and filtered by colour, type, when it fires, what it does and where it
  is, 60 rows at a time.
  **Skill search** is one rule everywhere (`skillMatches` in `utils/skillList.ts`): Ctrl+K,
  the veteran form, the course map's list, the guide editor's picker and `[[` suggestions,
  and this page. Every word typed must be in the shown name or `other_names` (UmaTL's,
  aliases including GameTora's names, which are never displayed, and the Japanese one),
  and a query that is one whole number finds the skill with that game id. A new skill
  search box calls it rather than matching `name` itself.
  **A skill with no global or UmaTL name is shown by its Japanese name** (owner and team,
  2026-11-12), with no marker beside it (owner: being in Japanese says enough). Wherever a
  skill's name is drawn, its element carries `lang={nameLang(name)}` (`utils/skillList.ts`,
  read from the text), so the browser picks Japanese glyphs.
  A row opens the skill's own page, `/app/skills/<game id>` (`skillHref`, `SkillPage.tsx`; see
  "Encyclopedia pages"), and hovering one opens its card; an old `?skill=<game id>` link
  redirects there. The page is one of the Encyclopedia's lists, reached from the navbar's
  Encyclopedia place and a guide's "General skills" note.
- **Stats are text** (`"1100+"`, `"578*"`), shown as written in a plain table headed by the
  game's stat icons (`public/0N_CM*.png`). `splitStat` puts `+` / `*` beside the number as a
  superscript and anything longer ("+1 Gold") on a second line, and every cell is top-aligned,
  so a row's numbers always share one line. A blank cell is an en dash.
- **"New since <previous event>"** is computed client-side (`newCardsBetween`): a card's
  first global banner start, between the nearest earlier event of either kind and this one.
- **The mobile bar has five tabs, Rankings the fifth for everyone** (`navbar/navPlaces.ts`), each with
  its name at every phone width; see "Screen bars".
- **Local test content**: `python manage.py pull_prod_content` in `backend/` copies prod's
  guides into the local SQLite (the sheet loader was removed on 2026-12-04).

### The course map (`components/course/`)

The plan is `notes/course-map-plan.md`; the look is `notes/course-map-visual-plan.md` (the
owner's decisions of 2026-11-03, with the mock renders the build is checked against). A CM
or LoH with a `course` (the API's nested record, `types/events.ts` `RaceCourse`) gets a
**Course map** block at the foot of the guide's `EventHeader` (`CourseSection`): the course's
name and the bar, the headline (`CourseHeadline`: the spurt sentence from `derivedFacts` in
bold, the other facts in one line under it; it replaced the chips), the map, and the same in
words for screen readers (`CourseFactsList`, `sr-only`; the strip is `aria-hidden`).

- **The block folds** (`CourseFold`, review item 3, 2026-11-24): it sits above the View tabs,
  so it opens on Recommendations at `sm` and wider, and starts folded on the other tabs and
  on a phone: the title, the spurt sentence with the other facts as small pills under it
  (`FoldedHeadline`) and "Show the map". The reader's Show or Hide is kept on the device for each
  place ("guide" and "tools", `courseMapStore`'s `useMapOpenChoice`), and a lit skill opens it
  while lit. Folded, there is no strip to stick. The Timeline's drawer never folds.
- **The strip is the ruler** (`CourseStrip`, both orientations): a label column (Height,
  Phase, Course, Slope, Ground, the layer rows, Section) and a track cell per row (the
  `data-band`), the marks' words above the rows in lanes (`markerLanes`) with their lines
  through every row, the metres under the sections. A segment shows its words, then its
  metres only where they clear the centred words (`utils/courseStripText.ts`, against the
  strip's measured width once painted, the caller's `widthPx` before that). Hills carry the set's triangle (`CourseIcon`). Down the page the rows are
  columns and the marks' words sit in a margin at the right. A layer span is drawn in its
  `colour` (a veteran's `--color-course-vet-N`, else the lit `--color-course-lit`), the
  veteran's avatar at the head of her first row and "Lit" at the head of the open skill's.
- **Icons are `CourseIcon`**, the team's set (corners turning the course's way, the straight,
  the double-arrow final straight, the hills' triangles, the flag).

- **`utils/courseGeometry.ts` is the one place a metre becomes a position**, and where the
  phases, sections, position keep end, hill heights and chips are derived. The game's
  fractions are `GAME_GEOMETRY`, a parameter with defaults. Never compute a position in a
  component.
- **Four phase bands: Early-race, Mid-race, Late-race, and Last spurt (phase 3: 5/6 to the
  finish, sections 21 to 24)**, with the "Spurt starts" marker at 2/3, section 17, where the
  last spurt can start, and a "Halfway" marker at 1/2 (owner and team, 2026-11-03; the
  marker's name follows gametora's). The headline says "Last spurt can start ..."; the hill
  facts, the verdicts and the accel list measure from the 2/3 point and call it "the late race".
  Corner, straight and final-straight callouts point at their start metre, each spot once with
  every lap's metres; a segment wide enough shows its start and end metres. A hill's chip sits
  where the hill begins. Every leader starts at the kerb's edge and no callout is drawn on the
  track itself (2026-11-03; only a layer's arcs are); the spurt chip's leader runs from its line,
  a hill's from its bracket, a layer's from its arc. An arrow past the gate points the way the
  race runs, on the first side with nothing drawn (inside the kerb first), and is left out where
  every side is taken (Nakayama 3600). The Track view alone carries a legend (`CourseLegend`);
  under Strip and Both the strip's words name every colour.
- **The spurt start is the map's first job** (owner, 2026-11-03; `notes/course-map-plan-2.md`):
  `spurtStart(course)` says what 2/3 falls on, how much of it is left and what comes next,
  and the chip says it exactly ("Last spurt can start in corner 4, 8m before the final
  straight"). Slope facts name the stat a hill near it rewards ("Uphill at the late-race start:
  Power helps"; within 100 m, a presentation choice). Its marker is placed first and kept on a
  phone's compact track; its strip line is solid. A flat course draws no profile or hills.
- **One `CourseStrip`, two orientations.** `CourseSection` renders the desktop block
  (`hidden sm:block`) and the phone block (`sm:hidden`) and lets CSS pick, because the page
  is prerendered. A phone's strip is ACROSS by default, at full size in its own sideways
  scroller (`PHONE_STRIP_PX`), with an Across / Down switch for the vertical one, remembered
  until a reload (the team, 2026-11-04: squeezed to the screen it was illegible). The strip's
  `widthPx` is what spaces its words, metres, section numbers, ruler and mark rows, so every
  width spaces them alike. The phone's compact track is bare until tapped (`showWords`). Down the
  page the word columns share the width (a `Band` without a `size`) and the words wrap; across,
  they truncate, and a part too narrow for its words shows a short form (a hill's percent) or
  only its colour.
- **Stick to top** (owner, 2026-11-20; the team, 2026-11-24) is a fixed copy of the map in a
  portal on `<body>` (`data-course-stuck`), shown once the in-place strip (in Track view, the
  block's bottom) passes `--pvp-stick-line`; `usePvpStickyOffsets` adds its height to the tabs'
  offsets. It shows the slim strip; the track alone, up to 360 px tall with the phone's shorter
  callout list (`fewCallouts`) and its words, centred (owner, 2026-11-24: at 240 it was a small
  drawing in a mostly empty bar); or both, the track bare and capped at 240 px with the strip
  beside it, or, on a bar under
960 px (a tablet), the strip under it at the bar's full width and the track capped at 160 px, so
the bar is as tall as Track's. Never the verdict card: a hovered chip's own popup already carries it (owner,
  2026-11-25). Never `compact` (its padding shrinks the drawing); the caps are `CourseTrack`'s
  `maxHeightPx`. By its OWN remembered switch (`useStuckView`), never the in-place Strip | Track
  | Both: changing that while stuck resizes the block above the reader and jumps the page. **On a
  phone** the bar is the phone's bare `compact` track, capped at 180 px (owner, 2026-12-07), or
  the slim strip in a sideways scroller at the in-place phone strip's width (owner, 2026-12-15,
  web #658), by a Strip | Track switch of its own (`usePhoneStuckView`, Track by default, never
  the computer's key; no Both): it docks once the phone track's foot (`data-phone-anchor`) passes
  the line, which there is the navbar's pinned row. The line is measured from the shell's
  scroller only while it scrolls (`shellScrollerOf`): below the shell the document scrolls, and
  measuring from the div kept the bar from ever docking on tablets (web #611). Every skill in the
  guide (`SkillCell`, `SkillChip`, a mention, an uma's unique) lights the map while its detail is
  open.
- **The overlay contract**: the strip draws the record, then `courseFacts(course)` plus any
  `overlays` (`{spans, markers}` in metres). A later layer is a pure function to that shape; it never changes the strip.
- **Words sit above the lines**: a segment's label has its band's fill as a background and
  `z-10`, so a marker line through the middle never cuts it.
- **Colours** are `--color-course-*` in `index.css`'s `:root`, with a light-theme set under
  `[data-theme-mode="light"]`: the four phases as a heat ramp (`-early`, `-mid`, `-late`,
  `-spurt`) each with its `-ink-*`, the quiet course row (`-straight`, `-straight-final`,
  `-corner`, `-corner-alt`), the hills (`-up`, `-down`), the ground, the height profile, the
  track's bed and marks, the beacon, and the layers (`-lit`, `-lit-2`, `-vet-1/2/3`). The owner
  may retune the shades (2026-11-03): change the tokens, nothing else.
- **The track view** (`CourseTrack`, behind Strip | Track | Both in the Layers menu from `sm` up,
  and compact over the strip on a phone, where `CourseSection` reads the screen in an effect and
  fetches the shape at once): the course along its real shape (`GET /race-courses/<id>/shape`
  through `services/courseQueries.ts`, fetched as the map opens, since it opens on Both (the team,
  2026-12-26: readers never found the track behind the menu), the box held while it loads) or, for a course with no shape stored, a drawing worked out from the record
  (`utils/courseSchematic.ts`). Schematic | Real shape (below) and Phase | Course (the surface in
  the four phase colours, or in the strip's Course row colours: the team, 2026-11-06) are
  remembered per device in `services/courseShapeStore.ts`; the Timeline drawer follows Phase |
  Course only. **View and Color are in the Layers menu** (owner,
  2026-12-22: on the row they were most of its buttons; `CourseViewChoices`), Color only while a
  track is showing. **Schematic | Real shape is on the map's own row, not in the menu** (owner,
  2026-12-27: readers missed it there), so the row is Schematic | Real shape, Skills, Stick to
  top, Layers, Hide the map.
  The stuck bar has the same menu with its own view (`stuckView`). A phone has no Layers menu:
  Phase | Course and Schematic | Real shape sit under its track, and Strip | Track on its stuck
  bar. The look
  (`notes/course-map-visual-plan.md`, "The track"): a kerb under the surface in the four phase colours, thin ticks where a phase changes,
  a gate bar at the start and a chequer at the goal, the last-spurt line across the track with a
  dot at its outer end, hills as brackets outside the track, and callouts beside it with
  `CourseIcon` shapes (one per spot, a spot being one number on one stretch of ground: Nakayama
  2500's chute corner 3 and the next lap's are two; a corner or hill a course passes twice at one
  spot lists both laps' metres), placed by `placeLabels` (`utils/courseLabels.ts`, its own module
  since 2026-11-27) from size estimates. **A layout is one place per chip out of each chip's
  fixed list, and the placer finds the one with the lowest score, compared level by level**
  (`LEVEL`): hidden words (a chip on a chip, their clear air counted; a chip on the track; the
  spurt chip outside its curve) outrank neighbours out of travel order, which outrank tangled
  lines (a leader across another leader or through another chip; the spurt chip over its track's
  edge), which outrank a leader that leaves the track and comes back over it, which outranks the
  mild faults (a chip within a track and a half of the kerb, the team and a tester, 2026-11-06;
  over a hill's bracket). The score is of WHAT IS DRAWN: the leader from the callout's own point,
  lifted to the kerb's edge, and a place past the box's edge counted where it slides back to
  (CourseTrack no longer clamps afterwards). The search places one chip at a time, then improves
  the whole map (one chip, then troubled pairs and threes re-placed together), then takes up to
  200 steps of an exhaustive search when the layout is still above its floor; every step lowers
  one whole-number score. A chip may also sit on the OTHER side of the track from its own
  (`otherSide`: inside the loop) when that clears a real fault, which is where a lapped course's
  Goal and inner-ring corners go; the spurt chip never leaves its side, and on a course whose
  spurt starts on an outer lap it is placed from the innermost pass. Each layout is worked out
  once (`PLACED` in CourseTrack), not on every draw. Measured on what is drawn over the 26 event
  courses in 8 configurations (208 maps, 2026-11-27): chips on chips 20 to 0, on the track 46 to
  0, past the edge 30 to 0, crossed leaders 47 to 0, leaders through chips 266 to 3, out of order
  239 to 0, leaders across the track 243 to 124, the spurt chip outside its curve 17 to 0; no map
  worse at any level. An offline exhaustive search proves 185 of the 208 optimal over their
  places, finds nothing better on 18, and a slightly better layout on 5 that the 200-step limit
  misses. The measuring harness is kept in the notes repo, `notes/course-map-labels/`: re-run it
  before changing the score or the places. The spurt chip sits inside the curve, and may lie over
  the track's inner edge sooner than leave it. On a phone a hill's chip is its triangle and
  percent. Each callout's leader is a short line in its own colour with a dot on the track. Later
  laps are rings (`withLapRings`), 2.4 track widths apart (`RING_GAP_TRACKS`; a ringed course's
  track is at most 3.2% of the course, so a phone's rings fit its bends): ring k blends in over
  the half turn before the course has turned k full circles, inside or outside per `later_laps`.
  A full circle has 10 degrees of slack (`TURN_SLACK`): real shapes that finish on the straight
  they started on turn a little under (Nakayama 2000: 357; Nakayama 3600: 717 for two). A ground
  change (Tokyo dirt 1600's turf start) gets no callout and no strip row: the race counts as its
  own surface from the gate, and showing the turf made players doubt the aptitude (a tester,
  2026-11-09). Only the facts list names it.
- **Schematic | Real shape, and the laps** (owner, 2026-12-26; `notes/course-real-shape-plan.md`).
  Both draw the same stored path. **Schematic** (the default) pulls the laps apart into the rings
  above (`laps="rings"`). **Real shape** draws the course as the one loop it is (`laps="real"`,
  `utils/courseGeometry.ts` `lapGround`): the ground covered twice is drawn once, later metres on
  top. The choice is `CourseLapsChoice` ("apart" | "loop") under `uma-course-map-laps`; the older
  `uma-course-map-shape` meant something else and is read by nothing.
  - **A lap starts at the gate** and ends where the race comes back to it, so the last lap is
    often short. `useCourseLaps` holds the count and the lap picked (null is All laps), kept with
    the course it was picked on, so another event opens on All laps.
  - **Where the switch and the laps are** (`CourseShapeControls`): on the map's own row, in the
    stuck bar's row on a computer or a tablet, and under a phone's track (the laps on a line
    below the switch). Shown only with a track on screen and on a course with more than one lap
    and a real shape: anywhere else both are one drawing. Below 1,360 px the row has no room for
    them beside its buttons, so they are its second line. `CourseLapButtons` (All laps, Lap 1,
    ...) works only on Real shape. **Nothing on the row moves as the laps come and go**: on
    Schematic they are `visibility: hidden` with their room kept (`HeldLapButtons`), and a
    phone's track holds the height of the taller of its two drawings (`keepRoom`), so the switch
    under it stays under the finger. The stuck bar keeps no room for them (one line, and the
    course's name wants it); its switch stands to their right, so it stays put too. A phone's
    stuck bar has neither and follows the pick.
  - **One lap drawn** keeps the rest of the ground as the bare bed, and shows only that lap's
    phases, callouts (with that lap's metres), hills and skills. The draw-in runs over that lap.
    The strip always shows the whole race. Picking a lap never remounts the track.
  - **On a phone the spurt chip is two lines** (the metre under the words) and stands in the
    middle of the loop, where one line covered the home straight and the gate. Always on the one
    loop; anywhere else, Schematic on a phone above all, only where two lines cover less of the
    race than one (`covers` in `CourseTrack`, over the track's surface). Those places are
    `LabelRequest.also`, extra places a single chip may ask the placer for: on rings, only inside
    the innermost one.
  - **The gate's arrow** keeps off the chips, their leaders and the spurt line on the one loop, and
    wherever the spurt chip took two lines, and may stand a little further past the gate to do it.
- **A track is laid out for its real width** (`useTrackWidth`, the guide's and the drawer's, a
  phone's track and the desktop one up to 1,000 px): the chips are a fixed size, so a layout for
  1,000 px squeezed onto a tablet's 574 put them on top of each other and off the edge, as one for
  358 px did on a 320 px phone. The first paint uses the widest size, then the box is measured.
  Measured on what is drawn over all 139 courses, 560 to 960 px wide (2026-12-27): no map worse;
  at 560 px, chips on chips 425 to 2 and past the edge 548 to 0. Between 560 and about 650 px
  a map with every callout is still crowded: some leaders run through a chip or across the track.
- **Layers** (`utils/courseLayers.ts`, `services/courseMapStore.ts`): the skill row open
  in the team builder's Guide skills panel lights its zones (the panel sets the store's
  `focus`, and clears it on unmount), and the Layers menu (`CourseLayersMenu`, every layer off
  by default, ticks remembered per device), under its view switches, holds "My Veterans'
  skills": the preferred team's linked veterans (`VeteranLayerSource`, mounted only while the layer is on, so the
  catalogue and veterans are fetched only then), their skills that fire at a place for
  their style, all or only the guide's (`heldSkillMeetsPick`), one group of lanes each
  headed by her `FramedUma`. Zones come from `GET /race-courses/<id>/skill-zones`
  (`services/courseQueries.ts`), fetched only once a layer needs them. On the strip a
  layer is a row per lane (labels pop in along the race); on the track, one arc per GROUP
  (`CourseSpan.group`: the lit skill, each veteran) on the track itself in the group's colour,
  solid where it fires, dashed for a random point, dotted for the carry-over window, a dot for a
  spot, with the skill's icon at the zone's start.
- **Pinning and comparing skills** (owner, 2026-11-28; `courseMapStore`, "PINS AND WHAT IS
  LIT"). A hovered skill is lit only while its card is open (`focus`); a CLICK on a guide's
  skill (chip, cell, `[[mention]]`: `useHoverPopup`'s `onPress`, mouse or Enter, never a
  tap) or on a row of the map's Skills column PINS it (`toggleCoursePin`), and it stays lit
  with no card. Up to two pins, each in a SLOT: a slot is a colour (`LIT_SLOT_COLOURS`,
  `--color-course-lit` and `--color-course-lit-2`) and a pair of strip rows, so a pin never
  changes colour; a third pin takes the older one's slot. The map draws at most two skills
  (`useLitSkills`): the pins, plus the hover while a slot is free, so one pin and a hover
  already compare. The page's only sign of a pin is an outline in its slot's colour on every
  drawing of that skill (`usePinMark` in `PvpTiles.tsx`; outside the face, where the brand
  shows against the page, since inside a gold skill it could not be seen). A click pins only
  on a page with a map (`useCourseMapOnPage`, set by `CourseFold`). In a guide the strip always holds ONE skill's rows
  (its zones and its carry-over window), and the first lit skill draws there whatever its
  slot, so lighting one never changes the height. A second lit skill, pinned or hovered,
  starts under them and adds only the rows it uses; the map shrinks back once one is left
  (owner, 2026-11-29). With the pointer on the stuck bar the shrink waits for a real mouse
  move, a scroll, a click or a key (`heldRows`), or a chip just under the bar would loop. Pins are cleared with
  the course block (`CourseFold`: another event, a switch between Recommendations and the
  other tabs, "Hide the map") and never stored. The
  verdict card shows the hovered skill, else the newest pin. The stuck bar and the event
  band are `data-popup-top-bar`, so a skill's card stays below the stuck map. On the track
  each lit skill has its own lane (`layerLanes`); with two or more, strokes are about half
  the step so a strip of track shows between neighbours, and every arc and dot sits on
  `--color-course-edge` (dark; white on a light theme, where `--color-gray-950` is near-white
  and the brand-green arc vanished on Tracen's mid-race). In the stuck bar's Track and Both
  views the lit skills' name chips (`LitSkillChips`) sit in the top row, one line, clipped.
- **A verdict per lit skill** (`verdictLines` in `courseLayers.ts`; the API's
  `skill_verdicts.py` works it out, this only words it): where it fires against the last
  spurt for an accel, a heal against the late-race HP check, carry-over and repeats once the
  API sends them, then "Also needs: ..." in verified words. An open skill row shows it with
  "See it on the map" (`scrollToCourseMap`, to the block's `COURSE_MAP_ID`), a layer label
  as its hover, and `focusLayer` adds a "Heal before here" mark while a heal is lit and a
  carry-over band when one exists. Nothing promises a skill fires: each assumes its Wit check.
- **Lighting from anywhere** (section 8 of the plan): a skill chip's or mention's hover card
  lights its skill while open (`useHoverPopup`'s `onOpenChange`; `clearCourseFocus` unlights
  only if it is still the one lit) and shows its verdict (`CourseVerdict`, reading only the
  cached map through `useCachedCourseZones` and the block's `usePageCourse`, so a page of
  chips costs no request), with its grade and its zone as one bar. **A lit skill gets a
  verdict card** beside the headline, or at the foot of the Skills column while that is open
  beside the map (`CourseVerdictCard`: the skill's picture or her portrait, a grade, the verdict
  lines, the zone bar; a close button closes a hovered skill's card and unpins a pinned one's),
  built from what came with the focus (`CourseFocus.image`, `.owner`), never a fetch.
  **The grade** (`grade()` in `courseLayers.ts`, owner 2026-11-03: a word with the odds
  beside it): "At the spurt" (a fixed point the API's `odds` says lands in the window, a
  few metres either side of the start included), "Ready before it" (a fixed zone that opens
  early and waits on a placing), "Early", "Late" (a fixed point outside the window, or a
  random point that can't reach it), or by odds "Usually lands", "Sometimes lands", "Rarely
  lands". A speed skill reads "Ends before the late race" only when its whole trigger is
  before the carry window; one that fires in the late race says nothing about carry. A fixed
  zone that waits on something ("Also needs") gets no odds line, since the needs say it
  depends. A skill with several ways of firing (the API's `paths`) reads one sentence per
  way, the most useful first and the rest as "Or ...", each with its own needs, and is
  graded by its best way; the chain kinds `end_after` and `later_half` count a member's
  first metre against the late-race start and half-way. **"Skills on this course"**
  (`CourseAccelList`, a column beside the map from `lg` up and under it below, opened by the
  bar's Skills button and remembered on the device through `useAccelsOpen`; closed it fetches
  nothing, since its names cost the catalogue; owner, 2026-11-03) has an Accels | Speed switch:
  the accels that can land at the spurt start (`accelRows` on the API's `spurt.useful`), or the
  speed skills that help on this course (`speedRows` on `speed_rank.useful`), each most useful
  first, the score never shown as a number. A skill that gives both acceleration and speed is in
  both lists as soon as one of them wants it, placed by each list's own score, so last where that
  is 0 (`belongs`). Its search box finds every skill out on Global by skill name or by the uma whose
  unique or evolved skill it is, whatever its kind (`utils/courseSkillSearch.ts`, from the zones and the catalogue already loaded): the
  open list's matches first in their order, then the rest by how well the name matches, the ones
  that can't fire here last with "Can't fire on this course" and no bar. While words are typed the
  switch and the pills only decide which rows come first, and a style-gated row names its style. A
  skill announced for Global and not out yet (the catalogue's `availability`) is found only if the
  open list has it. **"Uniques & Evolved"** beside the switch, ticked by default and remembered on
  the device (`useUmaSkillsShown`), hides the skills only one uma can have (`onlyOneUmas`, by rarity);
  a unique's inherited copy stays, since any uma can take it (owner, 2026-12-30). It has eight
  rows then "Show all" (a search draws a hundred at a time), and style pills with the guide tab's style first (`useStyleTab`, a store
  snapshot of the address), which keep a skill only when its style condition and its placing suit
  the style (`shownForStyle`); a unique, its inherited white (the same name) and an evolved skill
  show the uma's `FramedUma` and name her beside the skill's kind (`KindPill`); a gold says its kind
  too, an ordinary white nothing. The row's spine and wash are the Encyclopedia rows' colours
  (`.course-skill`, `encyclopedia.css`). **A row never changes size as it lights** (only its edge and
  fill do), and the grade shares the name's line alone, so every zone bar is the same length and two
  rows compare. A click pins one and shows its card. Beside the
  map the column is as tall as the map and no taller (a floor of `20rem`, about a row and a
  half), its rows scrolling under a header that stays put, so an open column never leaves the
  page blank beside a short strip, and Track or Both give it more room (owner, 2026-11-18). "Show
  all" (in the column's footer, shown whenever rows are past eight or cut off, measured with a
  `ResizeObserver`) lists every row and lets the column grow to the screen's height, still
  scrolling within itself. The button carries the count only once the map is already cached; the
  column's title carries it once loaded.
- **The veterans' ticks** (owner, 2026-11-03: every skill at once was illegible on the
  track): the Layers menu lists each veteran (her avatar and name) with a tick, and under
  her a tick per skill of hers that can fire at a place here (`veteranSkillChoices`). Only
  the reader's ticks are stored (`useVeteranPicks`, by her trained uma's id, on the device);
  the defaults are every veteran shown and, of her skills, her accels only
  (`veteranShown` / `skillShown`). **Each veteran has a colour by team spot**
  (`--color-course-vet-1/2/3`, assigned in `CourseSection`): her spans on the strip, her arc
  on the track, a ring round her avatar at the head of her rows (`.course-ring`) and a swatch
  beside her name in the menu; the lit skill keeps `--color-course-lit`.
- **The spurt start on the track** has a tick across the track and its label inside the
  curve; with layers on, every other label sits past the outermost layer line.
- **Skills set off by other skills** (section 6): the Layers menu's "Skills set off by other
  skills" (`layers.chains`, off by default, shown with the veterans' layer) draws a chained
  skill where her own skills set it off (`resolveChain`: the N-th of them by earliest and by
  latest point, then her skill's own zone start), and not at all when she has too few. With
  it on, a chained GUIDE pick lights the same way, placed by the guide's other picks for the
  tab's style (every pick under "All"; `useStyleTab`, `focusLayer`'s `chainSet`): the owner's
  yes of 2026-11-04 to the first "Left for later" items.
- **An uma's tile lights her unique** while its hover detail is open (`lightUniqueOnCourseMap`,
  her as the card's owner), from `unique` on the guide's uma ref; a tile with no note shows
  "Unique: <name>" as its detail, so the hover exists.
- **Lighting from below never moves the chip.** A chip or tile under the map that lights a
  skill grows the map (the card, the lit rows); the chip would slide off the pointer, close,
  and the map would shrink back, round and round (seen 2026-11-04; Chrome re-checks hover
  after layout, and the browser's scroll anchoring did not step in, the page scrolling in an
  inner column). `CourseSection` measures the block's bottom the moment the store changes
  (`subscribeCourseMap`) and again after the render, and scrolls the block's scroller by the
  move when the pointer was below the block. Measured, never assumed. A pressed row of "Skills on
  This Course" (inside the block, and under the map on a phone) is held the same way by its own
  top (owner, 2026-12-31).
- **Pointing at the map reads it** (the team, 2026-12-26; `useCourseCursor.ts`, `CourseCursor.tsx`):
  a mouse over the strip or the track marks its metre on both (a line through the strip's rows,
  a dot on the track), lights that phase on both (a ring on its band, a thin edge along its
  stretch of kerb; nothing else is dimmed), and shows a readout where the pointer is, never on
  the other drawing: the metre, then the phase, the corner or straight and the hill, in the names
  the map already uses (`courseAt`). On the strip the readout is in the marks' words' space above
  the rows (on the ruler below them it was often off the screen under a track); down the page, in
  the margin; on the track, beside the dot, in whichever of sixteen places best keeps in the box
  and off the track (`utils/courseReadout.ts`). The metre comes from `fractionToMetre` and, on
  the track, `metreNearPoint` over the path AS DRAWN, so on rings the pass pointed at wins.
  **The metre lives in a cursor store, one for the map in place and one for the stuck bar, handed
  to the drawings and read only by the small pieces in `CourseCursor.tsx`: never read it in
  `CourseSection`, `CourseStrip` or `CourseTrack`, or the block redraws on every pointer move** (a
  test counts). A drawing given no cursor keeps its own, which is how the Timeline's drawer has
  it. It sits beside `preview` (which skill) and takes no pointer events, so a skill's bar under
  the line still hovers. A finger marks with a TAP, and a tap outside the map clears it; a drag is
  never read, since it scrolls the strip sideways or the page. A tap on a phone's in-place track
  is its labels' (`tapReads`), so there the strip under it does the marking.
- **The strip and the track preview each other** (owner, 2026-11-04): the layer span under the
  pointer on either (`onPreview`, by span key) draws its arc bolder on the track and quietens
  the others (`preview` on `CourseTrack`, `data-preview` on the lit arc), and its bar on the
  strip ringed in white with the others at 0.45 (`preview` on `CourseStrip`, `data-previewed`).
  The arcs and the icons carry `<title>` with the name and the verdict.
- **A lit skill is marked by its ICON on the track**, at its arc's start, ringed in its layer's
  colour, one per skill per group, sliding forward along its arc when another icon sits there
  (several skills start at the late-race start); a span with no icon keeps a name chip. The
  strip's bars draw the icon before the name. Under the track (Track and Both), a "Lit skills"
  legend names every lit skill by icon and name in its colour, each a hover target for its arc
  and bar; on a phone it is the names alone. Every span carries `image` for this
  (`skillSpans`, `focusLayer`, `veteranLayer`'s `images` from the catalogue).
- **The Skills column says why a row ranks where it does** (`RankParts`): the skill's own effect
  in its card's words at the base value ("Acceleration +0.4", the API's `effect_words`), a
  "Raises current speed" tag, the carry in the game's terms, "+0.35 m/s into the late race for
  3.2 s" (`carry_speed`, `carry_seconds`), and on Speed how often it "Fires while still speeding
  up". `ZoneBar` draws the four phases under the zone, so a popup far from the map (a skill
  chip's, an uma tile's, which now carries `CourseVerdict` for her unique) reads as a one-lane
  strip.
- **Walk the course is shelved** (owner, 2026-11-03: a runner on the course without the race
  logic was a simulator in name only). The hook, the runner and the strip's cursor line are
  gone; a runner belongs to the run view (`notes/course-map-later.md`), with the race logic.
- **The Timeline race card's drawer** (`CourseDrawer`): a "Course map" button at the card's
  foot, closed by default, opening (a height animation) to the
  name, the course as the one loop (`laps="real"`; owner, 2026-11-03: never the strip or the
  schematic), its lap buttons where there is more than one lap, the headline and a link to the guide. The shape is fetched on open, or earlier
  when a pointer or focus reaches the button. Two tracks, CSS picking: from `sm` up the guide's
  own (1,000 px at its widest, so the chips land where the guide's do), and a phone's
  `compact` one (340 px at most) that calls out only the start, the goal, the spurt, the corners, the hills
  and the final straight (the headline says the rest). Only for an event with a course. The
  headline is one component (`CourseHeadline`) in both.
- **The draw-in**: the first paint is the finished strip (the motion value starts at 1);
  after mount an `IntersectionObserver` sweeps it in once, on a motion value through a
  `clip-path`, never a React state per frame. Animations on None, or no observer (the test
  DOM), keeps it still. **One quiet touch** (the visual plan's "Motion"): beside the headline the
  verdict card slides in from the headline's side through `AnimatePresence`. Nothing loops that the reader can see change state, and nothing autoplays.

### Community Guides (`components/pvp/community/`)

Players' own PvP guides (notes/community-guides-plan.md, 2026-11-28), inside the
Recommendations view, never a tab of their own (owner, 2026-11-27).

- **The switch.** "Site Guide / Community Guides" is the first row of Recommendations, drawn
  for every reader, guests included, on every event (2026-12-03; early access before
  2026-12-01, and not on a Supporters guide's event until 2026-12-03): on a Supporters guide a
  reader without early access gets the switch with the early-access card under it. The site's
  guide is the default. `GuideSwitch` (in `PvpGuidePage`)
  shows the event's count from the list's own route (`useGuideFeed`, kept a minute).
- **The address.** `?guides=community` is the list, `&guide=<public_id>` one guide, `&sort=new`
  the list's other order (Top is the default and stays out of the address). "Copy link" copies the post's
  `/post/<public_id>` while a guide is open, else the list's address.
- **One lazy chunk** (`loadCommunityGuides.ts`): the list, its rows and the reader. A row is a
  wide one of its own (`GuideRow`; the gallery's teams are cards): the vote, the guide's title
  leading, three lead umas (most stars first, from the API) and no style chips. A supporter's row
  wears their gallery look.
- **The reader** draws the post's `guide` with `PvpGuideView` as it draws the site's guide: the
  API sends it already in the reader's shape (backend `guide_gallery.render_post`), so nothing is
  rebuilt on the client. Two contexts mark it as a player's: `UntrustedTextContext`
  (`components/info/untrustedText.ts`; `MarkdownContent` then draws no pictures and turns links
  into their words) and `CommunityGuideContext` (`GuideComments` and the whole-guide thread
  stand aside). Its ONE thread is the post's, under the guide. A band on top: the vote, the
  title, the writer (their card), views and comments, Save, Copy link, Report or Take down.
- **"Use this deck"** hands the deck ITSELF to My Team in the router state
  (`UseDeckRequest.useDeck.deck`): a community guide's deck ids are its own, and My Team would
  otherwise look the id up in the site's guide. The press counts as a copy (`guideDeckUsed`).
- **Writing one.** Over the list, `MyGuides` is "Write a guide" until the person has one for the
  event, then "My guides" (each working copy, Posted / Not posted, Edit, and "Write another" until
  the cap of 5). Drawn only when `GET /community-guides` answers `can_write`; a guest gets the
  same bar, whose button asks them to sign in. Starting asks where from: the site's guide (the
  default, offered only while it is Public: `canStartFromSiteGuide`, since a post is public),
  nothing, or one of their own.
  `&draft=<id>` opens `CommunityGuideWriter` (`editor/loadCommunityWriter.ts`, a lazy chunk with
  the editor's pieces), keyed by the id; a draft for another event shows a note, never the form.
- **The writer is the site editor's body** (`EditorBody` in `GuideEditor.tsx`: checklist, tabs,
  section editors, the guide beside) with `community` on, which drops the staff fields
  ("Under construction", notes for editors) and adds the caps (`communityCapErrors`), and a
  strip of its own: the title (it saves with the document and becomes the post's caption),
  Posted / Not posted, Post or "Update my post", View as a reader, and a More menu (start over
  from a copy, take the post down, or delete when nothing is posted). Loads and saves go to the
  writer's routes through `useGuideDocument`'s `source`, so the save loop, undo, refusals and
  the 409 are the editor's own; a save never primes the site guide's cache. A post is a frozen
  copy: the working copy keeps saving and the post changes only on "Update my post". Posting
  saves first, needs a display name and the tick, and shows its refusals inside the dialog.

### Guide editor view (`components/pvp/editor/`)

`?view=editor`, the fifth tab, drawn only when `account.guide_editor` is true (staff
accounts only, owner 2026-10-21; the server checks every write again). For anyone else the
parameter reads as Recommendations and the tab is not drawn. "Copy link" never writes it.
The editor is one lazy chunk (`loadGuideEditor.ts`, like the forecast plot), keyed by the
event, so switching events starts a fresh editor.

- **Formatting help** (`editor/FormattingHelp.tsx`, 2026-12-01): a button in both strips (this
  editor's and the community writer's) opening a non-modal window floating in a corner
  (portalled to `<body>`, Escape or its X closes it). Its examples are drawn by the reader's own
  components from an example document run through `hydrateGuide`, so they change when the
  page's drawing does. A new mark or deck-note word gets an example there.
- **One document, saved whole.** `hooks/useGuideDocument.ts` holds the guide as the API's
  document (`types/guideDocument.ts`: catalogue ids, `order` never sent, position is order),
  changes it with the pure edits in `utils/guideDocumentEdits.ts` (every edit a new
  document; the old one goes on the undo stack), and PUTs it two seconds after the last
  change (`useAutoSave`). The answer carries the reader's shape, which `primePvpGuide`
  (`hooks/usePvpGuide.ts`) puts in the Recommendations cache, so "View as visitor" shows
  the save at once. If the person typed while the save was out, only the version is taken.
- **The version handshake.** Every save sends the version it started from; a 409 means
  someone else saved first, and `ConflictDialog` offers "Load theirs" or "Keep mine" (save
  over theirs; theirs stays in the history). Undo carries the current version with it.
- **The reader draws the editor.** `utils/guideDocument.hydrateGuide` turns the document
  into a `PvpGuide` from the catalogue in memory (uniques from the umas' skill links,
  versions from the server's last answer), so `UmaTile`, `SkillChip`, `SupportTile`,
  `NoteOnlyTile` and `MarkdownContent` draw it unchanged. The tab strip mirrors the
  reader's (Guide, then Runaway … End), with row counts and red problem counts.
- **The same checks as the server, while typing** (`validateDocument`: duplicates, deck
  rules, `[[mentions]]` against the catalogue, lengths; the server's own sentences). After
  a refused save the server's `errors` (with their `path`) replace the local ones until the
  next save. `useFieldErrors(path)` draws a message beside its field; `errorsByTab` the
  counts. The checklist (`missingSummary`, the admin's sentences) jumps to
  `#editor-<tab>-<section>`.
- **Pickers are the team builder's.** `PvpCardPicker` for umas (aptitude letters for the
  style) and cards (release notes, "Already in this deck"); `PvpSkillPicker` for skills
  (version tag, description, category and tier chosen in the dialog). Text boxes are
  `MentionField`: `[[` offers catalogue names; a markdown box has a toolbar and a Preview.
  What the box does with a name is `hooks/useMentionBox.ts`, its list `MentionList`, its
  toolbar `FormatTools`: the Calculator's notes use the same three.
- **Drag is dnd-kit** (`Sortable.tsx`): umas within a star group, chips within a tier
  group, decks in a list; every row's dialog also has Move earlier / later for the keyboard.
  A deck slot's card drags onto another slot of the same deck (`SlotDrag.tsx`, `swapSlots`), the
  two trading places with their notes, "or" rows, limit breaks and borrow marks.
- **Dialogs are `GalleryModal`** (`VisibilityDialog`: Private, Supporters or Public, with the
  checklist on the way out of Private; the two actions with a preview step (copy from another
  guide, fill the track greens), the revision history with Restore, delete for Private guides
  only, the conflict). The header's chip names the setting (`GUIDE_VISIBILITY_LABELS`), and its
  button reads "Publish" on a Private guide, "Visibility" after. Actions run on the SAVED guide:
  the hook flushes the autosave first and takes the document the action answers with.
- **Changelog** (`ChangelogDialog.tsx`, in the Actions menu; `notes/guide-changelog-plan.md`): every
  entry of the guide's changelog, the ones readers never get marked "Editors only", with Reword,
  Delete and Put back on each line and Delete entry on each block. Unlike the reader's list, two
  sittings of one day stay two blocks, each with its time. A deleted line keeps its place, struck
  through and labelled, never dimmed.
  - **It never touches the document or its version.** A change to a public entry fetches the reader's
    guide again (`refreshReader`): a rewording can name a skill that guide's mentions don't hold.
  - **Names are looked up in the catalogue** (`catalogueMentions`, shared with `hydrateGuide`), since a
    line is often about what has left the guide.
  - **Deleting a rolled-up line** ("Changed 9 skills on Front.") answers with nine deleted lines;
    "Put back all 9" sends every deleted key of the entry in one `show`, and the one line returns.
  - The menu item is hidden on a 404 from an older API (`useHasGuideChangelog`), and a community guide
    has no such menu.
  - `saveNow` waits for a save already on its way before it sends the rest, so the newest entry is there
    when the panel asks. The actions rely on the same.
- Tests: `GuideEditor.test.tsx` (the flows), `guideDocument.test.ts` (the pure rules),
  `PvpGuidePage.test.tsx` (the tab).

### CM Runs view (`components/pvp/RunsView.tsx`)

A player's logged Champions Meeting tickets and their win rates (the team, 2026-10-24; design in
`notes/pvp-planner-plan.md`, "R3 CM Runs"). API: `/pvp-runs` (`backend/docs/api-reference.md`).

- **Account only** (owner, 2026-10-26): a guest gets a sign-in card; there is no device
  store.
- **A League of Heroes is the same view with another `RunShape`** (`utils/pvpRuns.ts`;
  `notes/loh-places-plan.md`), so a fix to a ticket reaches both. Thirty tickets in six tabs of
  five, with no rounds, days or "Today" (a ticket can be saved for later); it opens on the first
  tickets with something left to log (`openingTab`). Where the Finals would be is a Placement tab
  (`TopBody`: the Top 96 team, a typed placement, a note). Its races are scored, not won: points
  come from the logged places (`LOH_PLACE_POINTS`, never stored) and show where a CM shows a win
  rate.
- **The look is the owner's redesign** (2026-10-27; `notes/cm-runs-plan.md`, section 0, and
  its claude.ai mockup): the old look's twenty selects a day are gone.
- **Day tabs grouped by round (Round 1 is days 1-2, Round 2 days 3-4) and Finals**, each
  with a four-segment bar (one per ticket) and a "Today" badge, opening on the day the CM is
  on now (`cmDayAt`: 24-hour days from the start date, the Finals from `cm_finals_hours`).
  Below `sm` the tabs are a five-column grid: the round groups are `display: contents`, so
  their labels lock to row 1 and the tabs to row 2 of one grid (one set of tabs, no copy).
- **A day is a list, one row per ticket**: five squares (the winner's `FramedUma` ringed in
  gold, a red cross for a loss, a dash after a stop, a dashed number for a race not run), a
  score, and from `sm` the three faces. **One ticket is open**: the day's ticket in progress
  (`defaultOpenTicket`), or the one the player opened; the first write pins it, so logging a
  fifth race doesn't fold it. Open, it shows the lineup once, then per race four buttons
  (the three umas and Loss): one tap logs, a tap on the chosen one clears to "not run",
  which is not a loss. A Total row counts each column. Then Skip, and the Note (120
  characters, saved on blur or Enter, shown grey under a closed row).
- **A ticket copies its team's lineup** (uma, style, debuffer flag, veteran per spot) **and
  FOLLOWS the team until a race is logged** (`PvpRun.team`; `notes/runs-follow-team-plan.md`): a
  team edit rewrites its unraced tickets, server side, and never a raced one. A ticket only ever
  holds a team (owner, 2026-11-12): a button per team of the event, the one the ticket before ran
  first ("Use Team 1", `lineupChoices`), and "Pick a team" lists every choice as a card with
  faces. The Finals offer the same teams. Only a LoH's Top 96 offers "Same three as ..."
  (`topChoices`: it has to be a lineup the player registered). With no team and nothing logged,
  the day is a "Who's running this CM?" card to My Team.
- **"Use Team 1 for all of them"** (`EveryTicketLeft`; it took 17 taps), a button per team, puts
  that team on every slot `unracedSlots` returns, REPLACING what was there: the unraced tickets
  of today and later days, and the Finals (never a LoH's Top 96). "Clear them" takes the teams
  off, and both offer Undo. Past days are left alone, since a lineup with no races reads
  "started" and would hide "Mark the rest skipped". With fewer than two such slots it isn't
  shown. `DayBulk` does the same for one day, a past one included.
  **A change to many tickets is ONE request** (`saveMany` in `services/pvpRunQueries.ts`,
  `PUT /pvp-runs/<kind>/<event>/slots`): the bulk tools, their Undo and the replay panel's
  Save. It was one request per ticket, 30 a click in a League of Heroes, which kept the
  API's per-account request limit high. The API saves the list all or nothing, so a refusal
  keeps none of them. A new tool that changes several tickets goes through `saveMany`,
  never a loop of `save`.
- **The Finals**: radio buttons for the league (Graded / Open), the group (A / B) and the
  placement (1st to 3rd), a tap on the chosen one clears it, and the same tap row for the race;
  a winner fills a blank 1st. The league is a CM's only and starts unchosen. The Finals header
  names it only for Open ("in Group A, Open League"); the narrow tiles never do, it would wrap.
- **Places and Won by** (`notes/cm-runs-plan-2.md`, `notes/loh-places-plan.md`). "Log places" is
  a per-device switch (an external store over `localStorage`), one for a CM (off to start) and
  one for a League of Heroes (`useLohLogPlaces`, on to start, since its points come from places).
  With it on, ONE race is open at a time, with a strip per uma (1 to 9, or 1 to 12 on a League of
  Heroes) under it (`PlaceStrips`): the places are the input (a 1st is a win, three places with
  no 1st a loss), a place another of yours holds is greyed and disabled, and the race to open is
  `nextRaceToPlace` (part-placed or unlogged, never a winner-only race) unless the player tapped
  a race's name or result. The tap that places the third uma opens the next race. A cell shows
  its uma's place whatever the switch says. At 390 px the portrait sits beside the strip
  (`grid-cols-9`, so it can't overflow): a place button is about 30 x 40 px.
  **Every loss gets Won by** (`WonBy`), switch or not: the chips (the four umas that beat the
  player most this event, most recent first on a tie, `beatenBy`) and "Other…" (the uma
  `PvpCardPicker`) open by themselves only on a loss just logged; an older unnamed loss shows
  a quiet "Won by…", a named one "Won by Kitasan Black · Change". Mid-placing, the race is a
  loss in the data (setPlace's rule) but Won by waits for the third place.
- **A win without a name** (`notes/runs-without-winners-plan.md`): `winner` is
  `WINNER_NOT_SAID` (9), for a player who remembers three of five and not who won them. On a CM
  day, "Not sure who won" under the Total row adds a fifth column between the umas and Loss, a
  per-device switch off to start; a ticket that holds such a win shows the column whatever the
  switch says. Never on the Finals (its placement says it was won) or a League of Heroes (its
  places are its points). The mark is a check in a green square, dashed where nothing is pressed
  (`NotSureSquare`), never an uma's frame. Naming the winner later, by a tap, a 1st or her
  replay, is an ordinary edit.
  **It counts for the ticket, never for an uma.** The day's score, win rates, "best 3 of 5" and
  the carats read `wonRaces`, which counts it. Anything that divides wins between umas has two
  rules, so that no named uma's rate drops because someone was unsure: a list that can say it
  shows one more row, "Not sure who" (By Uma, CM History, the share picture; there
  `umaRate` draws a dash for an uma with no named win when every win she could have had is
  unnamed), and one that can't leaves the whole ticket out (By Veteran and `hasRaced` through
  `namesEveryWin`; Rankings and a gallery post's rates on the API). A new reader of
  `race.winner` picks one of the two and never indexes the lineup with it.
- **Fill from replays** (`ReplayImport.tsx`, CM only) is a panel under the day tabs whose
  title folds it (owner, 2026-11-25: open, it took a lot of room). Open to start, then the
  player's choice per device (`useReplaysOpen`, the same `deviceSwitch` store as "Log
  places"); folded it is one line. It reads umadump's race replay files, dropped
  or chosen (files, or a folder through `webkitdirectory`), read in the browser by
  `utils/gameImport/umadumpReplays.ts` (by shape; only the player's three and the winning
  uma ever leave a file), slotted by `utils/replayTickets.ts` (the day from each file's
  modified time; five races a ticket or a new three; a logged ticket that agrees race for
  race claims a group, else the next free one, past a ticket skipped whole), previewed per day, then saved through `useSaveRun` (every ticket the files fill in one request), each
  change merged again on the ticket as it is at save time. **A tapped result is never
  overwritten**: a ticket that disagrees is shown and left alone, and the import only adds
  races, places, loss reasons and a blank Won by. The totals then show "Why she lost" per uma
  from the day tickets, only the codes confirmed in words (`LOSS_REASON_LABELS` in
  `utils/pvpRuns.ts`); the rest stay stored and are never shown, raw or guessed. The copy
  says "if you use umadump" and never tells a player to run it.
- **Races save themselves while the umadump folder is watched** (`UmadumpButton` beside the save
  state; "The umadump watch" below), on any `/app` page, onto the meeting that was on when each was
  run (`cmAt`). A group holding a race that arrived WHILE watching and adding cleanly is saved at
  once (`watchStep`); one that disagrees with a logged ticket goes to the day's next free one. Files
  already there when the watch started, and fresh races with no ticket left, are "N replays need a
  look" in the panel; its Review opens this view with the preview filled from the
  folder (router state, `reviewAsked`). Only the meeting that started last is counted, since umadump
  never empties the folder.
- **The view is a lazy chunk** (`loadRunsView.ts`), with the replay reading, started when its tab is
  hovered or focused.
- **The totals** sit in a side column from `lg` (win rate, or points on a League of Heroes;
  tickets used, each round's best, the Finals, per-uma bars with the veteran link and, once
  places are logged, her average place; "Beaten by"; per day); below `lg` they fall under the
  day. On a phone a three-number strip (`WinRateStrip`) goes above the tabs and the side column
  shows only the per-uma bars.
- **Which veteran ran** (`VeteranPicker`, under each runner; a picker, never a dropdown,
  owner 2026-10-26): the account's veterans of that outfit only, each a card with her
  portrait, favorite icon, grade and score, stats, best letters, skills, memo and training date,
  plus "No veteran"; drawn only when there is one. From six of that outfit it has the veteran
  filters (below), and "No veteran" and the one linked now stay listed whatever is asked for. **A veteran is named by `veteranText`**
  (`utils/veteranGrade.ts`): her label, else her game memo, then the game's grade and score
  ("Main Oguri · A+ 13,815"); the stat line only when she has none of those, otherwise in
  the tooltip. On the owner's real file the score alone told every same-uma pair apart. The
  grade letters come from the API's grade NUMBER (1 G ... 18 SS+, 19 UG, 20 UG1 ... UE9), fitted
  to the owner's file; past UE9 only the score shows, never a guessed letter. The win rates split by uma AND veteran (`summarizeRuns`), each
  veteran row linking to her on the Collection page. A ticket copied from a team brings the team's
  links (`lineupFromTeam`), and a different veteran makes a different lineup (`sameLineup`).
- **Every change saves at once through `services/pvpRunQueries.ts`** (TanStack Query). A
  change is a FUNCTION of the ticket as the cache holds it (`save(slot, current => next)`),
  never of the last render: two quick picks otherwise started from the same old ticket and
  the second undid the first. Writes for one event share a mutation `scope`, so they reach
  the server one at a time, in order. A refusal toasts the API's sentence, shows "Not
  saved", and refetches.
- **The counting rules are `utils/pvpRuns.ts`** (worked example in its header): an uma is
  measured over every race she ran in; a round's "best ticket" is the game's own rule.
- **Skips are the player's word, never the clock's** (owner, 2026-10-26; api `skipped`).
  An empty ticket has "Skip" (an open one with a lineup "Skip this ticket"), a part-logged one "Skip the rest" ("Stopped after
  2 races"), and both have Undo: a player may only have been slow to type it in. Logging a
  race a stopped ticket did not list reopens it (`logRace`). A day that is over
  (`isPastDay`) with unlogged tickets offers "Mark the rest skipped"; nothing is skipped for
  the player. Not on the Finals. A skip moves no win rate; "Tickets used" counts it apart.
  Read a ticket through `ticketState()` (unlogged, skipped, stopped, started, done).
- **Carats earned** (`utils/runCarats.ts`, 2026-12-27; CM 5 on, never a LoH). A finished ticket
  shows what it paid ("50 carats"; the fourth one used what is left after its 30, "−10 carats"), beside its score from
  `sm` and under its squares on a phone; a day's header its total; the Finals' header carats and
  tickets; the side column and the phone strip the event's total, naming the days it adds up. **Nothing
  is guessed: null is "not known", never 0.** A day has no total until all four tickets are finished
  or skipped, and no carats show until the league (and for Days 3 and 4 the Round 2 group) is
  picked, asked on the day card (`EventQuestions`). Amounts come from `calculation_constants` and the
  CM finish rows, as parameters. The planner and the Timeline's "Your rewards" count the same sums
  ("Logged Champions Meeting results" in `docs/resource-projection-logic.md`).
- **Three answers are about the whole event and live on the Finals' row**: the league, the Round 2
  group and "Did not qualify" (`missed_finals`). Clearing the Finals keeps them, on the server and in
  the cache (`clearedContent`, applied in `useSaveRun`), and a bulk change's Undo leaves them as they
  are (`restoredContent`). So **`null` never takes "Did not qualify" back**: its Undo saves
  `missed_finals: false`. The league and the group alone don't count as logged (`isUnraced`); a missed
  Finals does, pays 0 and 0 tickets, and a Finals replay clears it.
- Tests: `RunsView.test.tsx` (the flows), `pvpRuns.test.ts` (the maths), `runCarats.test.ts` (the carats).

### Gallery view (`components/pvp/gallery/`)

**The profile card** (`ProfileCard.tsx`, on `GalleryModal`): `PosterLine` takes a `card` target, and
the picture and name then open it. The open post and comments pass one; the feed doesn't, because
its whole row is a link to the post. It's reached through a post or comment, since a person has no
public address, and it shows their favorites and other posts (Library plans only: a link-only or
private plan is listed nowhere, and the shared-plans list retired on 2026-12-01). The name and
tier come from the line it opened on.

Teams players posted for the selected event (`GalleryView`), from `GET /pvp-gallery/<kind>/<id>`
(`backend/docs/api-reference.md`, "Gallery").

- **One full-width feed until a post opens, then two panes from `lg` up.** With nothing
  open the feed spans the page in a grid of team cards. Open a post and the feed
  moves to the left with the post (`GalleryPostPanel`) beside it, inline and sticky 1rem under
  the PvP page's pinned View tabs (`--pvp-below-tabs`, see "Pinned rows" under "PvP page").
  Below `lg` the post takes the feed's place (the feed stays mounted, hidden) with an "All
  teams" button.
- **Each team is a card, the feed's width sets how many go abreast** (the 2026-12-15
  restyle, `pvp.css` "The Gallery's teams as cards"): the feed is `@container/feed`, one card a
  row below `@2xl/feed` (42rem), two from there, three from `@6xl/feed` (72rem); the toolbar
  switches at `@2xl/feed` too. A card is the same shape at every width (its three umas across
  the top, each a dot-and-word style from `StyleChip`, no colour fields; poster and caption;
  the vote and counts along the foot), so the narrow left pane and a phone need no extra rules.
- **Opening and closing morph (two panes only).** Framer Motion layout animations: each
  card glides to its new place in the grid, the toolbar's pieces only their position (`Glide`,
  `layout="position"`, so text is never stretched), measured only when `split` flips
  (`layoutDependency`); the post slides in and out (`AnimatePresence mode="popLayout"`, which
  lifts a closing post out of the grid so the feed widens under it). Below two panes the
  feed is `hidden` while a post is open, and a hidden element measures as an empty box, so
  the rows don't animate there. On Max the post is simply there, and the team's three umas travel ("What plays on Max").
- **`KeepRowInPlace` holds the opened (or closed) row still on screen** through the morph:
  the narrower feed holds fewer cards a row, so without it the card you clicked lands lower. It
  scrolls the app scroller on the same curve and timing as the morph (`MORPH`), which cancels the
  row's own slide. That only works if nothing else moves the scroller before Framer measures (a
  microtask after the commit), so the grid opts out of browser scroll anchoring
  (`[overflow-anchor:none]`) and the navigation is claimed from `useScrollReset`
  (`claimScrollRestore`), whose Back restore would otherwise jump it. A row that was out of sight
  leaves the scroll where it is. **It is not a dialog**: the page stays usable, toasts show above
  it, and Escape closes it while focus is inside. The layout uses `lg:` rather than
  `desktop-nav:` (both 64rem) because Tailwind emits custom variants after its breakpoints, so a
  `desktop-nav:` column would beat the `xl:` one that widens it.
- **Sort, filters and open post are URL parameters**: `?sort=top|new` (Hot has no
  parameter), the five filters (`?uma=<id>`, `?card=<id>`, `?styles=front,front,late`,
  `?supporters=all` or a tier's name, `?won=1`; read and written only by `galleryFilters.ts`) and
  `?post=<public_id>`. Every row is a real link (an empty
  `<Link>` stretched over the row, the vote control above it; never a button or link wrapped around
  the row's lists). Opening from the list PUSHES an entry marked `galleryFromFeed`, and
  closing it then goes Back, so Back and Close agree and the list's scroll comes back
  (`useScrollReset` below two panes, `KeepRowInPlace` from two panes up); moving between posts (the arrows, or another row), sorting and
  filtering REPLACE. A post's permanent link is `/post/<public_id>`, which the API serves
  (link-preview tags) and which moves people on to `?view=gallery&post=<id>`. Copy link
  copies the `/post` URL, never the `/app/pvp` address. The dev server redirects `/post/…`
  itself (`vite.config.ts`), once the API has said what kind of post it is.
- **Data lives in the query cache** (`services/galleryQueries.ts`, TanStack Query; the why is
  in `services/queryClient.ts`). One post can be drawn as feed rows in several cached sorts,
  in the panel, and on Your Posts; `patchPost` writes a vote or a comment count to
  every copy. Never thread a change back through props, and never fetch gallery data outside
  that module. **"Load more" grows `limit`**, never a page number: Hot and Top are re-ranked on
  every request, so an offset page repeats or skips posts that moved. Rows on screen stay
  (dimmed) while a new sort, filter or longer list loads, within one event only. A sign-in or
  sign-out resets the whole cache (`QueryProvider`), because `my_vote` and `is_mine` describe
  whoever asked.
- **Rows** (`GalleryRow`): the vote control (`GalleryVote`: up, the score, down; the arrow you
  chose takes it back; the score never shows below 0, `notes/thumbs-down-plan.md`), picture,
  name, tier chip, "You" on your own, how long ago it was first posted (", edited" when its
  team changed since), caption (two lines), the three umas with names and styles, views and comments.
  The poster's longer **strategy** (`GalleryPost.strategy`, 2,000 characters, plain text with
  its line breaks) is never on a row: the open post shows it under the team, and
  `PublishDialog` has a box for it under the caption's. Re-posting the team that is up starts
  the dialog from its current words, so updating cards can't wipe a strategy.
  Decks are left to the panel on purpose: they made each row half again as tall, and from `lg`
  up the full team is one click away beside the list. Above the list sit the sort buttons, a
  line saying what the sort means (Top adds that a downvoted team sinks though its score
  shows 0), the filters, and `YourPostBar`: your post's numbers, a "Post a
  team" button to My Team, or Sign in for a guest.
- **The filters** (`GalleryFilterField` is the shape they share: a field showing what is
  applied, opening a dialog of choices): an uma, a support card, a style mix ("at least two
  Front and one Late") and supporters' teams, all of them or one tier's. A team must match
  every filter that is on. **The choices and their counts are the API's** (`umas`, `cards`,
  `styles`, `supporters` on the feed), counted over the teams the other filters leave, so
  nothing offered finds nothing; never count them from the rows loaded. The style dialog
  stays open while a mix is built. A field is drawn only when the feed has its key, so an
  older API shows the uma filter alone. The supporters filter knows what a row's tier chip
  already shows and nothing else.
- **"Won the Finals"** (`GalleryWonFilter`) is the fifth filter, a switch in a field's shape: teams
  that show a Finals win, and with an uma picked, the ones SHE won. It is drawn when the feed's
  `won` is above 0 **or the filter is on**, since an uma who never won brings `won` to 0 and the
  switch must stay to be turned off. While it is on, `umas` counts winners only, so the uma picked
  can be missing from it: her field and her tile (at 0) still show. The empty list's words are
  `noTeamsText` (galleryFilters.ts): "No winning Nishino Flower yet."
- **Looks by key only** (`poster.gallery_style`). In the list, `ssr` is
  `.ssr-panel.ssr-panel--quiet`: the foil edge on the ordinary surface, still glints, one pass
  of the shine on hover or focus. The open post's poster block is quiet too (since
  2026-10-14): the owner turned off the coloured fill behind the text as hard to read. The
  fill (`.ssr-panel--rainbow`, App.css) is kept but applied nowhere; its comment says how to
  bring it back.
  `sr` and `rose` are `[data-gallery-style]` edges in App.css ("Gallery looks") from the
  `--color-gallery-*` tokens, light overrides included. The tier NAME is always text in
  `TierChip`, so the signal never rests on colour. Never derive a look from a tier name.
- **Votes are optimistic** (`useGalleryVote`, one per button so each has its own pending
  state) and roll back with the server's sentence on a refusal. Your own post shows its count
  without a button. The number is people, never weighted points.
- **A Champions Meeting Finals win** (`GalleryWin.tsx`, `utils/galleryWin.ts`): the trophy by
  the winner's name (`won`), a thin brand edge round her (`data-won`, pvp.css) and one line,
  "Won Group A", on the card and the open post. The other two are never dimmed. It comes from
  the player's private CM Runs, so it shows only because they tapped: "Show the win on your
  post" under the Finals in CM Runs, "Show the win" / "Hide the win" on their own open post, or
  the box in `PublishDialog` (ticked only when their post shows one already; the dialog always
  sends `show_win`). **The server decides** and its refusal shows as it comes; `finalsWin`,
  `finalsBegun` and `sameUmasAndStyles` (utils/pvpRuns.ts) mirror its rule only to know when to
  draw the button, which waits for the event's saves to go out. `won` is the
  post's: `teamMemberOf` takes it off before a member goes into a team. A post with no `win` key
  (an older API) offers nothing.
- **Win rates on a post** (`WinRate`, `win_rates` on a row and an open post) are a second choice
  beside the win, one without the other: "Won 12 of 20" under each uma's style, on the card and
  the open post, **never a percentage** (100% of one race would mislead). They count every logged
  race of that meeting, tickets and Finals, by the same umas and styles. "Show win rates" /
  "Hide win rates" sits on your own open post, and the post dialog has a box of its own
  (`offersWinRates`; `show_win_rates` always goes out). Both are offered from the first logged race
  (`hasRaced`), with no wait for the Finals, and CM Runs itself never asks. While the runs are
  loading or didn't load, the dialog's boxes go by what the post already shows, so an update
  can't drop it unasked. **Any save or clear of a CM run** can change what a post shows, so it
  marks every gallery query stale (`pvpRunQueries.ts`); only one on screen refetches. A tap on
  either button (`useShowResults`) writes the answer to every cached copy, one tap at a time.
- **Parents on a post** (`notes/pvp-parents-plan.md`): "Show parents" in the post dialog, there when
  an uma has any (`hasParents`), unticked unless the event's post shows them already. There is no
  button on the open post: parents are part of the team, so a re-post changes them, and
  `show_parents` always goes out (left out, the server takes them off). The open post draws them
  under each deck with My Team's own row, read only (`PostParents.tsx`, `MemberParents` with `edit`
  null). A post never says whose a parent is, or that she is a veteran, so nothing here may guess at it. A copied team gets
  outfits with typed sparks (`teamMemberOf`, then `withinRelease`); "Copy deck" copies cards only.
- **Any post can be saved** (`SaveButton` on an open team, plan or guide, your own included;
  `notes/saved-posts-plan.md`): a private bookmark (`my_save`), so nothing shows that, or how
  often, a post was saved. "Saved" in each gallery (`SavedLink`, signed in only) opens
  `/app/posts?tab=saved`.
- **Your Posts (`/app/posts`, `posts/PostsPage.tsx`) is the page for what you posted, saved and
  upvoted** (`notes/library-pages-plan.md`; the last card on the account page until 2026-12-29).
  The tab is `?tab=saved|upvoted`. Account only like the Collection: a guest gets a sign-in card,
  and it is `noindex` and not prerendered. The ways in are the menu, the account page's link,
  "Your Posts" in the Library's header and every gallery's "Saved". An old `/account?posts=saved`
  is sent on to it, for a guest too.
- **Its Saved and Upvoted lists come in pages** (`useOwnPostList`), the one place
  "Load more" adds a page instead of growing `limit`: they are in the order you saved or voted,
  which nothing re-ranks. Each page is asked for with the last one's `next`. A list can hold 500,
  so no save or vote refetches it: a removed row is taken off on screen, an emptied page brings the
  next one by itself, and the list is read afresh on each visit.
- **A guest is asked to sign in and brought back.** `useSignInPrompt` puts the current
  address on `/login` links as router state (`returnTo`); `Login` passes it to
  `startSocialLogin`, which keeps it in the pending login only if `safeReturnPath` accepts it
  (a page under `/app`, so CalculatorProvider still takes in a guest plan on that load), and
  `OAuthCallback` lands there instead of `/app`.
- **Copy to My Team** asks `POST /gallery/posts/<id>/copy` for the team, runs it through
  `withinRelease` (utils/pvpTeams.ts: the release rule, because the server does not check
  it) and adds it through `usePvpTeams().createTeam`, so guests and accounts take the same
  path and the per-event cap applies.
- **Copy deck**, under each uma of an open post, takes her cards alone (`CopyDeckDialog`):
  onto a spot of one of your teams for the event, or a new team. A spot with cards asks
  before it replaces them, a spot without keeps its uma, style and marks and takes the deck,
  and an empty spot gets the post's uma with it. It goes in through `deckToMemberCards`, as
  a guide's deck does, so a card that can't go there is left out and named in the toast. It
  counts as a copy of the post, through the same route as the whole team.
- **A title beside a commenter's name** (`flair.title`, `CommentTitle` in GalleryBits.tsx) marks
  someone who helps make the site. The words are the admin's, drawn as typed. It is a
  `.gallery-chip` like the tier chip, in neutral colours (`.gallery-chip--title`), so it is never
  taken for a paid tier or for Author and You, which are the theme's accent. A long one wraps.
- **"Content Creator"** (`poster.creator`, `CreatorChip` in GalleryBits.tsx) sits after the tier
  chip wherever `PosterLine` draws a name, on the profile card and on the person's own Account
  page. It has the title's neutral edge and words, with a camera icon and **no fill**
  (`.gallery-chip--creator`): the two can stand side by side, and a filled neutral chip means
  someone who helps make the site. No colour of its own, and no YouTube red or Twitch purple.
- **A creator's channel link** (`channel`) shows on the profile card under the chips, and nowhere
  else: "YouTube @name" or "Twitch name", in a new tab with `noopener noreferrer nofollow ugc`.
  They set it in the "Content creator" card on `/account`, which only they see. The address is
  the server's own (backend `channel_links.py`), so after a save the field shows that one.
- **The web developer's comments have a strip of hazard tape** (`flair.look: "hazard_tape"`,
  `.comment-tape` in App.css): 3px, still, in the margin beside the picture, and an ordinary
  comment otherwise. It is what is left of a moving jackpot frame (2026-12-24) that the team
  found far too much (2026-12-26). The quiet-design rules hold here as everywhere.
- **Comments** (`GalleryComments`): one level of replies, plain text (no links drawn),
  states `visible` / `deleted` ("[deleted]") / `removed` ("[removed]") / `under_review`
  (your own hidden comment). Reply shows only to someone who can write (signed in with a
  display name); the box says which is missing otherwise. A refusal shows under the box.
  Report opens `ReportDialog`.
- **Dialogs** (`GalleryModal`: posting, reporting) are the native `<dialog>` with
  `showModal()`: top layer, inert page behind, Escape to the top dialog only, focus back to
  the opener. Toasts render BELOW the top layer, so a dialog shows its errors inline and
  toasts only once it has closed. jsdom lacks `showModal`; `src/test/setup.ts` stubs it.
- **Posting** lives on My Team (`GalleryPostBar` in TeamBuilder.tsx, signed in only): it
  waits for a pending save, needs a complete team, and opens `PublishDialog`, whose box must
  be ticked (the API refuses without `confirm_public_identity: true`). `setTeamPost` keeps
  "Posted" on the right team, and `rememberPublished` refreshes the gallery's cache. The
  account page holds the supporter's "Show my tier" switch. Your Posts lists them all
  (`MyGalleryPosts`; uma pictures from the small `GET /umas`, not the PvP catalogue).
- **Counts read as words** through `countLabel` (utils/plural.ts): "1 comment", "3 copies".
- **Local data**: `python manage.py seed_gallery_demo` in `backend/` (12 fake players).

### My Team view: the builder (`components/pvp/TeamBuilder.tsx`)

- **One editor, two layouts.** `TeamEditor` owns the pickers and the rules and draws either
  `TeamGrid` (My Team: a panel per uma, portrait beside five cards and the borrow slot) or
  `CompactTeamGrid` (the team window: umas on top, cards below). Both take the same props.
  Support art is 3:4 (450x600), portraits square.
- **Rearranging a team** (My Team only): arrows move an uma up or down with her deck
  (`moveMember`), and `CardDrag.tsx` lets the mouse or a finger drag a card between slots, or
  from the docked Guide Picks into one, and an uma from Guide Picks onto a spot. The pickers are
  the keyboard's way in. What a drop does is `dropCard` / `dropUma` (`utils/pvpTeams.ts`).
- **Side panels** (`SidePanel.tsx`): Guide Picks docks on the left from `xl`, Recommended skills
  on the right from `2xl`; narrower, each is a drawer from its own edge behind a toolbar button.
  Both collapse, remembered per browser.
- **A member's veteran** (signed in only; `VeteranPicker` under her name): one of the
  account's veterans of her outfit, from the Collection. Linked, the member's aptitude letters
  are the VETERAN's, so a D that inheritance fixed reads as fixed. Changing the uma drops the
  link (`setMemberUma`); a guest's team never holds one. The team window does not draw it.
- **A member's parents** (`MemberParents.tsx`, `notes/pvp-parents-plan.md`; guests too): one row
  along the foot of HER panel, never a panel of its own. Closed: the faces, each parent followed
  by her two, the blue and pink stars of all six, the affinity. Open: the two `LineageCard`s, with
  the shared All sparks and Group races switches. Nobody picked: one "Add parents" button.
  - Who may stand where and what they pass on is `utils/parents.ts` (the server's
    `parents.py`); places 1 and 2 are the parents, 11, 12, 21 and 22 theirs. Swapping a parent
    clears the two under her. A veteran with a game file brings her own two, read only.
  - A veteran linked on the uma herself wins: her real parents, read only, the planned ones kept
    (`hooks/useMemberFamily.ts`). Otherwise a picked parent turns her letters into the ones she
    would start with.
  - `components/parents/` holds the parent and spark windows, one body for Team Trials and My
    team, each with its own `ParentSkin` (`TrialsParentWindows.tsx`, `MemberParentWindows.tsx`).
  - The team window and the guide page draw none of it.
- **The debuffer** (`is_debuffer`, owner 2026-12-10; `notes/debuffer-position-plan.md`): a
  toggle beside each uma's style on My Team (`TeamGrid`'s `onDebufferChange`,
  `setMemberDebuffer`), a flag and never a fifth style. On, it is the guides' red "D"
  (`DebufferMark`, from `compPlaceColor`/`compPlaceLetter`, `--color-role-debuffer`); the team
  window, the gallery (feed and post), the share picture and CM Runs draw the same mark, never
  a toggle. Her deck is optional when posting (`isPostable`; the API's `snapshot_from_team`
  agrees), and a lineup copied into CM Runs carries the flag (`lineupFromTeam`, `sameLineup`).
- **What can be picked** is `utils/cardRelease.ts`: a card counts if its first global banner
  starts by the event's last day. Mid-event releases are pickable and tagged with the date; later
  ones are greyed out and sorted last. A story event's free card is dated by the event's
  start, like a banner's. A card on neither is decided by the catalogue's
  `on_global`. Every way into a team applies it: the pickers, the skill search, Guide Picks,
  a guide's deck.
- **The pickers' filters and sort** (`components/filters/`; the Selectors page's two pickers
  draw the same): the Encyclopedia lists' controls and matching, in a small dialog.
  - **Always in view** (`PickerBar`): a card's type and rarity, or an uma's distance and style,
    then the picker's own switches (Recommended only, Owned only, Placeholder), then Sort. The
    rest (effect, gold skill, surface, stars, growth, release year) opens under the Filters
    button, INSIDE the list's scroller, so on a phone it scrolls away with the list. The
    button counts what is on in there, and those choices are tokens above the tiles.
  - **Nothing moves under the finger**: the dialog keeps one height whatever is left in it, Sort
    is last on the line, and the menu "By effect" adds goes after the sort's own two controls.
    On a phone the reverse button is an arrow, its words kept for a screen reader.
  - **Sorts**: name, release, an effect at max limit break (cards), an aptitude (umas), and with a
    guide open "Recommended", the first one: its picks, then the rest by name. What can't be
    picked stays last whichever is chosen.
  - `hooks/usePickerFilters.ts` holds the picks, `utils/pickerFilters.ts` the rules. A filter
    only narrows what the picker already offers. Umas and cards keep their own picks; a team
    slot's last until a reload. `TrialsCardPicker` is this picker, so it has all of it;
    `TrialsPicker` (veterans) has the veteran filters.
- **The veteran filters** (`components/filters/VeteranFilters.tsx`, on the same pieces): the two
  parent windows' "My Veterans", in the site's look on My Team and the game's in Team Trials, the
  runner window's (`TrialsPicker`), "Which X is she?" (`VeteranPicker`), and the Collection's list,
  on the page itself ("Collection page").
  - **In view**: search and the Filters button; the Favorites switch, sort (Date acquired, Rating,
    Name) and direction; how many show, with the affinity at the end of that line. The folded panel
    has the sparks (`SparkFilters.tsx`), Surface, Distance, Style and the favorite icons these
    veterans wear.
  - `hooks/useVeteranFilters.ts` holds the picks, one memory per kind of window until a reload (a
    parent; a place under a parent; a runner; one outfit; the Collection). `utils/veteranFilters.ts` has the rules and each kind's rows
    (`VETERAN_ROWS`). A list of veterans that filters or sorts goes through these, never its own copy.
  - **A veteran who doesn't have a fact never passes a filter on it and sorts last both ways.** With
    no training date she goes by the day she was added.
  - **The Favorites switch and the icons are one state over two fields**: the switch reads
    `is_locked`, an icon `favorite_icon`, and No icon is an empty `favorite_icon`, so a favorite
    whose icon can't be read passes both.
  - A window's own rule comes after the sort: whoever can't be picked stays last.
  - **The runner window** has the race's surface and distance as its own two switches, so its panel
    has Style alone of the letters, and its two race orders come before the shared three. "Best of each
    uma" runs after the filters and keeps her best by the race's order (Team Rank when that is picked,
    else skill points on offer), then what is left is sorted: by date or reversed, the first of each
    uma isn't her best.
  - Where a card has no sparks of its own, the ones asked for are named on it (`SparkLines`).
  - In a game window the pieces need `.g-filters` (`teamTrials.css`): its button and list resets are
    in no layer and beat `encyclopedia.css`.
- **Placeholder cards** (`placeholder` in the catalogue, owner 2026-10-27): stand-ins for
  "Your best SSR Speed card". `loadPvpCatalogue` renames them once on load (`placeholderName`)
  and lists them first, SSR first (`placeholderOrder`), so every name on screen is right
  without knowing about them. They are always out (`useCardReleases`), skip the deck's uma
  rules and may sit in one deck twice (`cardBlockReason`; the API agrees). In the picker they
  show ONLY under their own Placeholder switch, a separate box right of All/SSR/SR/R, never
  under All or a rarity (owner, 2026-10-27), and Owned only never hides them. Guides don't use them ("Any Wit" slots do that).
- **The stand-in uma** ("NPC uma", `placeholder_umas` in the catalogue): a spot any filler uma can
  take. Unlike the cards she is NOT in `catalogue.umas`, so a list of umas never offers her by
  accident; the team builder's two uma pickers ask for her (`umasForTeam`), under a Placeholder
  switch that isn't remembered between spots. `umasById` holds her, so every team draws her: a list
  made from its VALUES must drop `placeholder`. She is always out, may be on a team twice
  (`umaBlockReason`), so nothing on a team is keyed by uma alone, and has no letters, veteran,
  parents or Encyclopedia page. Her name shows as the admin row has it. Where no name sits beside
  her face (a team's tab, CM Runs, the share pictures) `FramedUma`'s `word` writes "NPC" under the
  art: her picture may be see-through.
- **"Use this deck"** (owner, 2026-10-24; release C of `guide-visuals-plan-2.md`): a button
  in the deck tray's head on a style's tab (not the All tab) switches to My Team with `{ useDeck:
  { deckId } }` in the ROUTER STATE, never the URL. `TeamBuilder` reads it once at mount (the
  switch always mounts it fresh) and clears it from the history entry, so a reload or Back never
  offers it again. `UseDeckBanner` offers the selected team's spots: one with cards asks "Replace
  Oguri Cap's 6 cards with …?", one with an uma and no cards takes it at once, an empty one (or
  New team, disabled at the cap) opens the uma picker first. The deck goes on through
  `deckToMemberCards` (`utils/pvpTeams.ts`): main cards only, the borrow card (else slot 6) in
  Borrow, the rest in 1 to 5; what the team rules or the release date refuse is skipped and named
  in the toast, a words-only slot ("Any Wit") left open; her style becomes the deck's. The
  toast's Undo puts the members back. The banner's key is prefixed (`deck-<team>`): `TeamNotes`
  beside it is keyed by the bare team key, and the clash left a dismissed banner on screen.
  The deck goes on with the cards she had sliding to their new slots and only the new ones dealt
  (`motion/pvp/teamMoves.ts`).
- **What moves** (`useTeamMotion`, "Animation"): only a press that calls `before` with what it is about to do. A
  pick, a removal, Undo and another team are there at once, and so is everything in the team window.
- **Compare teams** (`CompareTeams.tsx`, `utils/teamDifferences.ts`): a toolbar button once two of
  the event's teams have an uma, the selected team against another. Umas paired by character, then
  style, then order; the cards one deck has and the other doesn't (counted, whatever the slot); the
  guide's skills only one team gets, by the skills panel's own rule. It lists differences, keeps no
  totals and never says which team is better. No hover cards inside: the dialog draws over them.
  A pair whose parents differ says "Different parents" (`differentParents`: a linked veteran's own from her
  file, else the planned ones; in any order; nothing while a file loads or for one typed by hand).
  The letters are the grid's (`memberLetters`), planned parents included.
- **Notes** (`TeamNotes.tsx`): ten per team, read-only until the pen, `==red==` and line breaks
  kept, the eraser's Undo in a toast. Colours are the `--color-note-*` tokens.

## Team Trials page (`components/team-trials/`, `/app/team-trials`)

The PvP place's second page (plan: `notes/team-trials-plan.md` in the notes repo). Its header
is the place's, shared with Events (`pvp/PvpTabs.tsx`; see "Screen bars", "PvP pins one band").
Under it is the page's control band, `TrialsBar`: the lineup choice at the left, the class, the
save state and the Umadump button in the middle, the page tabs' room at the right. **Open to
everyone, a guest included, and prerendered**; the one switch that puts the page, the PvP header
and the Rankings tab back behind early access is `pvpTabs.TEAM_TRIALS_EARLY_ACCESS_ONLY`, and the
API has its own for its routes (`views/team_trials.py` `EARLY_ACCESS_ONLY`): the two move together.

- **A guest's lineups are on their device** (`docs/state-and-guest-mode.md`, "Guest lineups").
  `TeamTrialsPage` picks account or guest from the token and keys its loader by it, so one
  mount saves one way; the planner below reads `useTrialsGuest()`. A guest plans with umas
  only, and the page asks the server for no veterans, lineups, weeks or stored matches: the
  picker's "My Veterans", Train Next and the Weekly Log each show one line led by a sign-in
  link (`TrialsSignIn.tsx`), and what comes from stored matches or a game file is not drawn
  (the match button, averages and their window, the Umadump button, "Ran it before", "Make
  active", "Same team, all stronger"). A guest's race page has the runners, the bench, "Put in
  a slot", and each plan's deck, parents, typed sparks and note; the parent window is "Any
  uma" alone, with no tabs. The share picture works.
- **A guest opens on the Goal**, and then on whichever board they last chose
  (`readGuestTrialsBoard`): with no veterans everything they place is a plan, and Current is
  what an account fields. An account opens on Current, unless it is empty and the Goal is not
  (a lineup planned signed out, handed over at sign-in).
- **A Goal with nobody in Current stands alone**: one Team Rank, no "Changed" on the slots and
  no "Start over from current", which would only empty it.

- **The band pins from `md`** and is 3.25rem tall in every state, loading and failed included.
  `teamTrials.css` keys two scroll paddings off `data-trials-band` with that figure, so a race
  page opened from low on the board and a list's own button land below it. Change them together.
  A scroll margin inside `.g-screen` does nothing: the box clips, so it is the scroller a margin
  counts against.
- **The lineup choice is a light tint with a thin edge, never a solid pill** (owner,
  2026-12-22): beside the page tabs a solid one read as the same kind of control.
- **A narrow band says less, never drops a name**: under `lg` Current / Goal and the class alone,
  under `md` "Watch". The full words stay each button's accessible name.
- **Below the band the page is drawn the game's way, in the game's own colours** (owner,
  2026-12-11), in one of three palettes: the game's daylight on every light theme; **Night**, its
  slate purple, on every dark theme but Dark (owner, 2026-12-18); and **Black** on the Dark theme
  (`gold`; 2026-12-28), which is Night with its surfaces, lines, greys and shadows taken from the
  site's own Dark tokens, because in purple it read as Winning Live
  (`notes/team-trials/dark-palette.md`). `teamTrials.css` is the page's own stylesheet, scoped
  under `.tt-game`. A rule with a dark colour reads a role with its daylight value as the
  fallback (`var(--tt-raised, #fff)`); the `--tt-*` roles are defined only on `<html>`, under
  `:root[data-theme-mode="dark"]` (Night) and `:root[data-theme="gold"]` (Black, only what
  differs), so a light theme draws exactly the daylight. A new role goes in Night, and in Black
  too when it is a surface, a line, a grey or a shadow. What changes
  shape at night (a solid green fill becoming a tint with an edge) is in "Night shapes" at
  the end of the file. Game art (race tab plates, ACE, MVP, badges, frames) is never recoloured.
  A window is
  portalled to the body, so it wears `.tt-game` itself (`GAME_ROOT`). The only thing borrowed
  from the theme is `--color-style-*`, so colour-blind mode still applies. The page is a lazy
  chunk, so the stylesheet loads with it.
- **`RoundPortrait` is the page's one uma drawing and the listed exception to `FramedUma`**:
  the game's own horseshoe icon (`trained_icon`, frame and ears baked in) when the uma has
  one, else one borderless bust drawn twice (clipped inside the drawn gold ring, and its top
  over it), with the game's pins. A plan always gets the drawn dashed blue ring, never the
  icon. Sizes are a share of `--s`. The art is `public/team-trials/`: 48 rank badges
  (named by `gradeLabel`, `+` spelled `p`), 75 Team Rank icons and 12 frames (by the rules'
  `step` and `group`), four strategy icons, the ACE, MVP and race tab plate, the six CLASS labels
  (the share picture's), the game's fifteen favorite icons (a favorite veteran's, in the picker),
  and the room (a drawing). `gameArt.ts` says where each came from.
- **The rules are a parameter.** `GET /team-trials/rules` (`useTeamTrialsRules`) feeds every
  sum; `utils/teamTrialsRating.ts` holds the formula: per runner, `floor(evaluation ×
  distance rate × surface rate × strategy rate)`, in whole numbers (BigInt), summed. Its test
  holds the owner's real team to the game's 284,204.
- **A lineup is ids only and is saved whole.** `utils/teamTrialsLineup.ts` holds every edit as
  a function from lineup to lineup (place, trade places, make Ace, remove, set a strategy or a
  target) and reads a slot as a veteran, a "stronger" goal or a plan through `slotSubject`
  with a `TrialsBook` (the catalogue's umas and the player's veterans). One character runs
  once on the whole team: placing her again moves her and the two trade. `hooks/useTrialsLineups.ts`
  debounces one whole-lineup PUT per burst of edits and sends a waiting save when the page
  is left.
- **The class is read, never chosen**: `runnersPerRace` takes the account's class NAME
  (`team_trials_rank`) and the rules' class table; a guest or an unreadable name gets three.
- **A filled slot opens its race's page** (`RacePage.tsx`, notes/team-trials-plan-2.md PR 4):
  `?race=<key>` on the same route, read in `TrialsPlanner` with `useSearchParams` (an unknown key
  is the board). The board PUSHES the page (with the slot in the history state) and the strip of
  races REPLACES, so one Back returns to the board; the page's Board button is Back when it came
  from the board and a replace on a deep link. Each runner is a column of twelve rows of one
  subgrid (`.g-lane`, `KitRows`, `NoteRow`), so each block starts on one line across the row. A
  column's buttons are right under her name (`.g-lane__acts`), in every kind of column and nowhere
  else (the team, 2026-12-21). Then the Goal's choice and the target, her
  strategy block, her "Base score" (skills only; whether Strong Start and Good Positioning
  count is one switch, `BASE_SCORE_COUNTS_START_AND_POSITION` in `teamTrialsOffer.ts`), the
  bonuses, `RunnerStatsLines` (her own unique is always the first of her skills, fired or not,
  `uniqueFirst`; a skill fired in under half her matches is red, `firesLow`, and its "+N" fold
  never hides a red line),
  and her deck and parents: a veteran's read only from her game data
  through the Collection's `TrainingDeck` and `ParentCard`, under `.g-kin`, which points the
  theme's colour tokens at the game's palette; a plan's are the player's to pick (next bullet).
  Under Parents, every column ends with the player's **note** (`NoteBox.tsx`), which follows the
  uma: a veteran's (a Stronger runner's too) is `TrainedUma.note`, the one the Collection edits; a
  plan's is the plan's, saved with it on the lineup saver; a bare plan slot's first note makes the
  plan. A veteran's note waits for a pause in the typing (and saves on blur and unmount): each save
  is its own PATCH. An API with no `note` field draws none. "Ran it before" (`pastRunners`) lists
  veterans with figures in the race who are not running it now; a pin (`services/trialsPinStore.ts`,
  per device, by game id and outfit) puts one beside the runners, and "Put in a slot" runs her
  again (below).
- **A planned runner is an uma the player means to train, kept per race**
  (`utils/teamTrialsPlans.ts`, `PlannedRunnerColumn.tsx`; at most `PLANS_PER_RACE`, 30). Both
  lineups share the one list: a slot points at a plan (`planned_runner`), the plan owns her style
  and target, and one no slot runs sits on the race page's bench. A bare plan slot becomes one on
  its first edit. She has six cards (the sixth borrowed, `BORROW_SLOT`) and two parents, each a
  veteran or any outfit with sparks typed by hand (`utils/typedSparks.ts`). Once a parent is picked,
  Team Rank reads the letters she starts her career with (`utils/teamTrialsLetters.ts`); with both,
  her affinity is the number and its mark on the Parents heading (`PlanAffinity.tsx`,
  `utils/affinity.ts`).
- **"Put in a slot" sends a bench plan into the lineup** (`PutInSlotWindow.tsx`, `putInSlot`; the
  team, 2026-12-21): pick one of the race's places, each with who stands there, on whichever
  lineup the board shows. It is the picker's "Plan ahead" pick from the plan's side; she stays a
  plan ("Make active" is what links the veteran she became). The toast's Undo is `takeBack`: the
  saved lineup exactly (a Goal that held nothing is empty again), without the plan copies a
  cross-race trade made, and an edit made in between is kept. A row in "Ran it before" has the same
  button and window (2026-12-24): her veteran goes in the place, on the strategy she ran there in
  her newest stored match (`PastRunner.style`), or the picker's `bestStyle` when that match's file
  didn't say. A runner no longer in the Collection has no button.
- **The saver sends plans, then lineups, then plan deletes, on one chain**
  (`hooks/useTrialsLineups.ts`): the server refuses a lineup that names a plan it has not seen, and
  a delete of a plan a slot still holds. A plan it refuses shows its sentence in her column and
  waits for the next edit.
- Under 768px the board is five columns of portraits, and a race's page shows one column at a
  time behind runner tabs (CSS only: every column is in the markup, the shown one `data-shown`).
- **The Score Check reads the lineup against the game's tables and names nobody.**
  `utils/teamTrialsFindings.ts` builds the lines (a letter under A, an empty or planned slot,
  two runners of one race on one strategy); each has at most one button, which only opens the
  slot it is about, and a fact has none. No line puts a veteran forward: its test holds that
  with a stronger bench waiting. `utils/teamTrialsOffer.ts` adds up what a veteran's skills on
  record can score in a slot "if all of it fires" (`total`: her skills, and Strong Start and
  Good Positioning only if `BASE_SCORE_COUNTS_START_AND_POSITION` says), a ceiling and never a
  forecast. Every figure reads `total`, and "If all activate" (the race page's gold band, the
  picker's "on offer here", the Compare window) is `ifAllActivate`, before any bonus, so one
  runner shows one figure everywhere and the Ace's slot reads like any other. The Ace's 10% is
  a bonus (`offerBonuses`), listed first under "With bonuses" in the Ace's slot (2026-12-20).
  `utils/teamTrialsScoreTable.ts` writes the score table from the API's rows,
  so a figure the game changes is changed here by the next rules import.
- **Skills per slot are an optional input** (`SkillGates`). Until the API reads which slots a
  skill can fire in, every skill on record counts, and the "Skills that cannot fire" group,
  the tab's tag and the compare's "can fire here" rows stay undrawn.
- **The picker lists veterans by skill points on offer first.** `TrialsPlanner` hands
  `TrialsPicker` its `sorts` ("Skill points on offer in <race>", the default; "Team Rank in
  <race>" is the picker's own and stays the second; then date, rating and name) and a `cardExtra` line under each card's
  Team Rank figure ("15,300 on offer here"; "Skills not on record" for a hand entry, which
  sorts under everyone with skills). The offers are `ifAllActivate` for the place being picked,
  worked out once when the picker opens.
- **Compare is the player's own move.** The picker's "Compare with ..." opens `CompareWindow`
  over the picker (`GameWindow`'s `covered` keeps the picker mounted and undrawn); the page
  never opens it, it never says which of the two is better, and "Swap her in" is `placeRunner`,
  the same as picking her.
- **Two lineups, one board.** The band's lineup choice (`TrialsBar`) swaps the board between Current
  and Goal. A Goal that holds nothing READS AS the Current lineup (`TrialsPlanner`), so it
  starts as "the same as now" with nothing written; its first edit saves the copy. A Goal slot
  is one of three things against the Current slot in its place (`goalMode`): the same, the
  same uma stronger (`makeStronger`: her veteran stays linked and a target evaluation
  counts in her place on the Goal only), or someone else. "Same
  team, all stronger" is `allStronger`: every target starts at her evaluation today, so the
  Goal equals the Current lineup until a number is raised.
- **"Make active" turns a trained plan into a runner in one press** (`MakeActiveWindow.tsx`,
  `makeActive`; plan-3 item 8). On a race page column that still has someone to train (a plan
  slot on either lineup, a stronger runner on the Goal) the player picks the veteran she became,
  from her outfit's veterans only, newest first. One not added yet is added in the Collection
  (the window links there, started on her outfit), never in a form here. The Current place
  links her through `placeRunner`. The Goal changes only where it held this plan (her plan
  slot, or her "Same uma, stronger" slot), which becomes the same slot; a Goal that held her
  nowhere, or an empty one, is left as it is. The plan she ran is kept and, held by no slot,
  sits on the race's bench.
- **Train Next reads the Current lineup, always**, and judges a place by match averages first
  (`trainPlaces` in `utils/teamTrialsTrainNext.ts`; the team, 2026-12-21, until when it read Team
  Rank and nothing more). A veteran with five or more stored matches in the race is judged by her
  average, the five lowest on the team, two of one race allowed; her card lists the skills that
  fire in under half her matches. The places with no such average come after, by Team Rank: each
  race's weakest of them against the average of the player's fifteen best evaluations, none within
  1,500 of it. It names no strategy (the race page's business; the team, 2026-12-18: too cluttered). The
  umas listed are the catalogue's, never a pick from the player's bench: A or better in ONE of
  the race's two letters, the player's switch, kept by the tab's Global filter (out, or due
  within six months, to start), one outfit per character and nobody already on the team.
- **The Weekly Log holds a week's BEST match, one row a week** (`WeeklyLog.tsx`, `MatchWindow.tsx`;
  the rules are `utils/teamTrialsWeeks.ts`). A week turns on Monday at 15:00 UTC and is named
  by that Monday; the API says which week is running (`this_week`), and `weekStart()` is the
  same rule for a moment the page has to place itself (a match file's date). A typed match
  goes through `addMatch` and a week PUT: it always counts, and replaces the row's figures
  only when it beat them. A match from a FILE goes only through `POST /team-trials/matches`
  (`useSaveTrialsMatches`), where the server counts a match it has not seen into its week the
  same way and answers the changed weeks; the page never also PUTs the week for it. Each week
  has the player's note on a line under its row (`NoteBox`, saved on a pause; not a column,
  which would push the table past its card), and each week is its own `<tbody>`, striped by
  week. Every other save of the row leaves the note out (`weekInput`), which keeps the stored
  one. A row is
  saved whole, so Undo after a remove sends the row back as it was. A week with stored
  matches unfolds into a list of them; removing one leaves the row (a tally, never rebuilt).
- **A match file is read in the browser and only the player's side comes out of it**
  (`utils/gameImport/umadumpTeamTrials.ts`, with the replay decoded by `teamTrialsReplay.ts`).
  Recognised by shape; refused unless one of its runners is in the Collection by
  `import_key`. Of the other runners one thing is used and none is kept: where each was at
  the two Good Positioning marks. Nothing compares the player to the other team, so
  `opponent_evaluate` is never read. The fixture in `__tests__/fixtures/` is the owner's own
  match through `notes/team-trials/tools/sanitise_match.py --public` (no ids, no names, the
  other runners' skill events cut from the replay); a new fixture goes through it too.
- **One match does three things, each the player's tick** (`MatchFileWindow.tsx`, applied by
  `hooks/useTrialsMatchFile.ts`): it sets the Current lineup (through the page's own
  auto-save, with one notice and one Undo), is stored on the account and counted into the
  Weekly Log (`matchPost`, above), and becomes Train Next's "From your last match"
  (`utils/teamTrialsReview.ts`, `MatchReview.tsx`). Train Next's match and the lineup it
  replaced are kept ON THE DEVICE (`services/trialsMatchStore.ts`, tagged with the account's
  handle). Its `logged` list (matches logged before matches were stored) no longer grows; a
  match in it is posted with `counted: true`. The Collection's import takes a match file
  beside the veteran file and does the first of the three after the veterans are saved
  (`services/trialsMatchImport.ts`).
- **Several files at once** (`MatchFileWindow.tsx`, notes/team-trials-plan-2.md PR 8): two or
  more files, or "All new matches" from the folder the umadump watch keeps, show a short
  list and one Save stores them all; a batch never changes the lineup, and skips a file with no
  umadump stamp in its name (`hasMatchStamp`: `played_at` is the match's address across browsers).
- **The band has the umadump button** (`UmadumpButton`; Chrome and Edge only, not drawn elsewhere),
  which opens the umadump panel. The watch belongs to no page: see "The umadump watch"
  below. Each new match is stored through `useStoreTrialsMatches`, the match window's own path, so
  there is one way a match is counted.
- **A runner's figures over stored matches** (`utils/teamTrialsStats.ts`) are keyed by the
  game's id for the veteran AND her outfit, and the race, never by slot
  (`utils/trainedUmaKeys.ts`, `runnerKeyOf`): the id alone is another uma in another game
  account's matches. A veteran whose uma has no game id on the site has no figures. The board's "Match averages" switch,
  a race page's `RunnerStatsLines` and "Ran it before", the Score Check's Ace note and Train
  next's review cards (`reviewCards`: a runner with 2+ stored matches in her race leads with,
  and is ordered by, her average; the piles and missed lines stay the last match's) read them;
  the planner fetches stored matches whenever it is up. The switch starts on once a Current
  runner has a stored match (the team, 2026-12-19); a press lasts until the page is left.
- **One choice says which stored matches count** (`WindowChoice.tsx`, `utils/teamTrialsWindow.ts`;
  the team, 2026-12-21): All matches, Last 4 weeks, Last 2 weeks, This week, in Team Trials weeks,
  remembered on the device (`services/trialsWindowStore.ts`). The planner narrows the list ONCE
  (`counted`) and every figure above comes from it, the share picture's included; a new figure over
  many matches reads `counted` or `stats`, never the query's list. The skill tally is asked for the
  same start (`?since=`, in its query key, never with the last answer kept up). The full list goes
  only to the Weekly Log, the match file window, the newest Support Bonus and whether the board
  opens on averages. The choice is drawn once on every view it changes.

## Rankings page (`components/rankings/`)

Plan, decisions and build order: workspace-root `notes/rankings-page-plan.md`; the redesign
(approved 2026-10-28, built step by step) is `notes/rankings-redesign-plan.md`; the look
(the Encyclopedia's, approved 2026-11-25) is `notes/rankings-polish-plan.md`.

- **The look is the Encyclopedia's, reused, never copied** (owner's canvas, 2026-11-25): the
  masthead (the shared `ScreenHeader` with `kind="buttons"`, see "Screen bars": a Rankings
  tab is a `role="tab"` button, styled by `aria-selected` beside `aria-current`), the hero (`Hero` from
  `encyclopedia/pieces.tsx` at `level={2}`, sized by `enc-hero--rank`), the flagged heading
  (`.enc-section__title`) and the silk. `src/rankings.css` holds only Rankings' own: the colour
  variables (`rk-vars` on the page and the window; `rk-paint` beside any `colourStyle`, so
  `--c1-ink` re-derives), the panel surface (`rk-panel`, not `card-panel`), the hero's size,
  the silk, the event tabs and the window's surface. A change to those Encyclopedia
  rules shows on both pages. **No hero has a description line** (owner, 2026-11-25), and no privacy
  aside: the eyebrow names what is ranked, the line under the name says the figure. **The hero
  follows the screen, not the container**, like the Encyclopedia's: the window has its own body, so
  a tab is only ever as wide as the page. Everything inside the tabs stays on container queries.
- **The kit** (`components/rankings/kit/`, redesign step 1): every list is `RankRow`s in a
  `RankedList` (top ten, then "Show all"). **A row is its number, with no bar beside or under it**
  (owner, 2026-12-29); the names have the room. What stays drawn is a chart in its own right: the
  pulls due by month, a banner's spread of pulls, the ranks (`DistBar`) and `Sparkline`. A row
  under a floor (`muted`) dims nothing, only its text is muted. Also
  `RankHero` (the tab's first place on her colours, with its figures), `Podium` (second and
  third, by each entry's `place`), `Panel` / `PANEL` (the panel surface and head), `Lens` (the
  shared `switch-tray`; the Guides tab's nine lists are `PageTabs`), `FilterToolbar` / `FilterPill` /
  `TickItems` / `Tokens` (buttons that state their filter, a token per changed one), `Wall` (Encyclopedia tiles with her silk),
  `Movement`, `Sparkline` (inline SVG), `CardArt`, `CardTypeChip` (a dot of the type's hue,
  never coloured text). The `--color-status-*` tokens (running, upcoming, ended, predicted)
  are `@theme`, redrawn for the light themes.

- **For everyone, cut for free readers** (owner, 2026-12-02, from the team board; Patreon only
  before; `notes/rankings-public-plan.md`): the page and its navbar item for everyone, guests
  included; prerendered, in the sitemap, indexed. Early access gets every list whole. Anyone
  else gets each list cut **by the server** where "Show all" sits (10; Pull plans, the
  favourites wall and Team Trials' most run 20; the window 10), and "Become a supporter to see more"
  (`kit/SupporterLink.tsx`, to the Patreon page) in its place. **The tag is the server's**:
  each tab passes `isLimited(payload)` (`types/rankingsTabs.ts`) to `RankingsLimited`
  (`kit/limited.ts`), which `RankedList`, `Wall` and `YourTeam` read; never the account. A
  limited answer's `previous` holds only the rows sent, at their old index, null elsewhere, so
  `movement()` works unchanged; PvP's `lookup` carries what a shown row opens. **Guides and
  Pull plans are counted on the server for a free reader**: the filters ride in the query
  string (`guideQuery`, `pullPlanQuery`), and the server's copies of `guideRankings.ts` and
  `pullPlanRows` run the same fixtures (`src/__tests__/fixtures/guideRankingsParity.json`,
  `pullPlanRowsParity.json`, copies of the api's). A free Guides answer never holds a deck
  row: opened rows draw the server's totals (`CardRank.totals`, `rowTotals`), and under 30
  counted decks it is `too_narrow` (one strategy, one tier and one guide is one deck).
- **Tabs, `?view=`**: Pull plans (the landing tab, no parameter; owner, 2026-12-02), PvP
  (`pvp`, with `?event=cm-21` like the PvP page), Team Trials (`team-trials`, only for whoever can
  open the planner), Players (`players`) and Guides (`guides`).
  One tab on screen; an unknown `?view=` falls back to the first tab. Every tab fetches
  through `useRankingsPayload(path)`, which refetches when early access changes. A tab's
  badge (`useSectionBadges`: events with a guide, the PvP event's short name) comes from the
  calculator's events, so no payload is fetched to draw the bar.
- **PvP** (`PvpTab.tsx`), one event, picked on a sideways strip of event cards
  (`EventStrip.tsx`; `?event=` on the page, else the remembered event, else the one running or
  next; the pinned window uses the remembered one alone). "Umas players build" counts **every
  finished saved team**, posted or not; an opened uma reads her strategies, her share of the event's
  gallery posts (`GET /rankings/gallery`) and her CM Runs win rate together. "Cards in their
  decks" the same way. "What wins" is CM Runs' win rate per uma and strategy
  (`utils/runResults.ts`): **shown from `min_races` (20), ranked from `RANKED_RACES` (100)**;
  20 to 99 races sit under the ranked rows, muted, with no place; one to three marks say how
  much to trust a rate (20, 100, 300 races). A row's second small line (`RankRow`'s `note`)
  is its average place and top-3 rate when the server sends them (20 placed races; places
  are optional). "What beats players", at the top of the column beside it, is each uma's
  share of the event's named losses (`beaten_by`, from 20 named losses, a row from 5);
  a payload without it reads as empty. "Your team" reads the reader's own saved team
  (`usePvpTeams`) and gives each uma's place. "Trios players build most" is the server's exact
  three-uma teams (`count_teams` `trios`).
- **Players** (`PlayersTab.tsx`): Team Trials class and club rank as stacked bars, highest
  first (`DistBar`, a ramp from the brand down to the grays), favourite umas as a wall of
  portraits (`Wall`) with how many players picked each (the one count of people the page sends),
  income options by share (`OptionRows`, "starts off" from `default_on`), the
  typical budget by class (the server's medians; a class of one is never sent), and the selectors on
  sale (`status`; with none, every one of the next campaign) with their top picks, the rest behind
  "Later campaigns" and "Past campaigns". All from the admin analytics, staff out.
- **Team Trials** (`TeamTrialsTab.tsx`, helpers in `utils/teamTrialsRankings.ts`): who players
  run in their saved Current lineups, linked veterans only (`GET /rankings/team-trials`). A
  `Lens` picks every race or one. Every race: the most run as a `Wall`, each race's
  strategies as shares beside the running-style colours, and each race's most common Ace.
  One race: its most run and its Aces as `RankedList`s, its strategies, and how many full
  teams there run three different strategies. Under the lineup lists, on either view, are the
  figures across every player (`TeamTrialsSitewide.tsx`): each uma's average score, how often skills
  fire, and the support cards and parents of the veterans they field. Those have NO floor (owner,
  2026-12-17), so they show while the lists above still wait; a row carries a trust mark instead,
  and a thin average never ranks above a well-run one. Shares and averages only; the
  one count is the line a lineup list shows under the server's floor ("Opens at 30 saved lineups.
  12 to go."), for the whole tab first and then per race. **The tab shows only to whoever
  may open the Team Trials planner** (`useVisibleSections` reads `useTeamTrialsOpen()`):
  everyone, since the planner opened, a free reader's lists cut by the server like every
  other tab's. The site's look, every uma a
  `FramedUma`: the game's look is the planner's alone. Its pinned window lists the most run.
- **Pull plans** (`PullPlans.tsx`) is the admin's Popular banners tables for supporters, as
  one list of `PullPlanRow`s: the date block, the kind badge (`.banner-type-tile--*`), the
  status pill, its planners as a share of everyone planning (`share`; no count is sent),
  and **typical (the median)** beside the average; a type lens and a sort lens (remembered
  on the device), ended banners behind a switch (`utils/pullPlanRankings.ts`); a step-up's
  figures are STEPS and say so. A row opens to its pull spread (`spread`, labelled by
  `spreadLabel`; steps on a step-up, scouts on a scout, pulls on a Stamp Banner) and "also planning" chips to each banner's Timeline card
  (its BannerTimeline, from the calculator's banners). "When the pulls fall due" is eleven divs
  (`stripColumns`: this month and the next five, four quarters, Later), no chart library. Open to
  everyone since 2026-12-02 (guide editors only before, the Raptive gate); a free reader's band
  reads the server's `band`.
- **Half-daily** (hourly until 2026-10-28): each tab's payload is built at most once every 12
  hours on the server and never invalidated; the page says "Updated 5 hours ago" from its
  `generated_at`, in the header for the open tab (`useReportUpdated`, `rankingsUpdated.ts`).
- **Guides** (`GuideRankings.tsx`) began as the source sheet's card table, its filters one to
  one (the team), housed as five pills: Events (All guides, or the next 3 / 5 / 10 events with a
  guide from a picked one), Include (CM, LoH, Beginner, Standard, Whale, Honorable Mentions,
  plus "Other decks" for one-off decks the sheet has no column for), Strategy, Scenario ("Not
  set" for a guide without one), Card type ("Friend", as elsewhere on the site, for the
  sheet's "Pal"). It opens on the next five events from the running or next one, without
  Beginner decks or past scenarios (one whose every guide's event has ended), the
  team's defaults of 2026-11-30 (`openingFilters`); each filter that differs from every box ticked
  draws a token, and Reset ticks every box. The pills sit
  in one filter card with the search first; then the hero (first place, with what is
  counted), second and third, and ONE list with a lens (Overall, each card type, Umas), the lens
  remembered on the device (`rankingsPinStore` choices, `rankings-choices`), beside a rail:
  search (any card or uma, with its place under the filters), the QC note, the guides with no
  scenario. **Every rule is `utils/guideRankings.ts`**: a card counts once per deck (the
  borrowed card too, "N borrowed"; an alternative never), an uma scores **the stars the guides gave
  her**, summed over guides and strategies (the owner, 2026-12-27; times recommended before). Shares
  are out of the decks counted, or of the stars counted. Every figure in a row counts the same thing
  (an appearance's `count`), drawn "5★" where a bare number would sit beside an event's. Ties: more
  events, then first seen. An api older than the stars is drawn as picks (`umaScore`). A row
  opens to by event (links), by strategy (a stacked bar), by deck tier and a sparkline over
  every counted event (`usageByEvent`), never a list of decks.
- **The pinned window** (`RankingsDock.tsx`, owner 2026-10-27; redrawn in redesign step 3):
  "Pin to the side" on the page pins one section, one at a time, until unpinned
  (`services/rankingsPinStore.ts`, a `useSyncExternalStore` store on `localStorage`, server
  snapshot "nothing pinned"). **A window over the page, never beside it**: the team window's
  mirror on the LEFT, 23rem wide, never taller than its ten rows; the page keeps its full
  width. Mounted in `AppShell` after the scroller, behind the loading gate, never in `Navbar`;
  not drawn on the Rankings page; anyone may pin (a free reader's lists are the server's ten,
  with the supporter link in the footer). **Its own body, not the tab**:
  `WindowSources.tsx` ranks ONE list per section (Guides under the page's opening filters and the
  remembered lens; Pull plans by the remembered type and sort; PvP for the remembered event,
  umas or cards; Players' favourites) and the window draws an icon tab per section the reader can
  open, a context line with "Change" (the list's one or two settings, which are the page's
  remembered choices, `rankings-choices`), a search (Guides, PvP), ten compact `RankRow`s and "Full
  page". Retract or Escape leaves a tab in the **bottom-left corner on every width** (icon, a count
  of how many of the top ten moved since the window last showed them, `rankings-pin-seen-2` and
  `utils/rankingsWindow.movedCount`; the list's short name from `desktop-nav` up). The open
  state is remembered from `desktop-nav` up; below that it starts retracted every load and
  opens as a drawer. The source stays mounted while retracted, since the corner tab's count
  needs the list.
- **Rank movement** (redesign step 5): every payload carries `previous`, its lists at the
  start of the week (the API's `RankingsSnapshot`, rotated on the first rebuild after
  Monday 00:00 UTC). `utils/rankingsMovement.movement` turns two orders into each row's
  `Movement` chip ("▲2", "▼1", "new"). Guides send their old ROWS, counted with the filters
  and lens on screen, so a chip never reports a change the filters made; Pull plans draw
  movement in the "By planners" order only (the order the server snapshots); What wins only
  for ranked rows. The window's context line says "N moved this week".
- **Filters on a phone**: below `desktop-nav` the Guides pills give way to a "Filters · N"
  button (bottom right) and a bottom sheet (`kit/FilterSheet.tsx`, a native `<dialog>`). The
  pills and the sheet draw the same `FilterGroup`s, so they can't disagree.

## Encyclopedia pages (`components/encyclopedia/`, `components/skills/`)

A page for every trainee outfit, support card and skill (`notes/encyclopedia-plan.md`, in the
workspace's notes repo). **Open to everyone since 2026-11-18** (supporters and staff had it
first, from 2026-11-12; `notes/encyclopedia-open-plan.md`).

- **Routes**: `/app/umas`, `/app/umas/:gameId`, `/app/cards`, `/app/cards/:gameId`,
  `/app/skills`, `/app/skills/:gameId` (`SkillPage`; an old `?skill=` link redirects there), and
  `/app/compare` ("Compare" below). A page is keyed by the GAME's id;
  `utils/encyclopediaRoutes.ts` is the only builder of these links (`umaHref`, `cardHref`), and
  `parseGameId` reads only the leading digits so a readable suffix can come later.
- **No gate**: every list and page is wrapped in `EncyclopediaFrame`, which only adds the
  back-to-top arrow, and the API routes are public. **Search engines:** the three lists are
  in `PRERENDER_ROUTES` and the sitemap like every tab (the app shell and its head tags at
  build time; their titles name the Encyclopedia because the head is all a crawler reads of
  them). Every detail page is a prerendered document in `sitemap-encyclopedia.xml`, built
  from the API's index ("Every public route is prerendered" below); only an address with no
  page behind it is `noindex`.
- **Renders without a browser** (PR 3): a detail page sits OUTSIDE the `/app` loading gate
  (`AppShell`'s `ungated`, from `encyclopediaPageOf`), so it draws from its own payload
  without waiting for `/calculator-data`. Its banners and the hero's dates draw when that
  lands; until then `ReleaseFacts pending` holds the dates' place with blank bars, so the
  page doesn't jump. Its title and description are `AppRouteMeta`'s, built from the same
  cache entry by `utils/encyclopediaMeta.ts` (no UmaTL text in a title or description: a
  search result or link preview can't carry the credit, so a bracket title the API marks
  `title_translated` stays out; a card without a showable title gets its type and "No." so it never shares
  its uma's title; a unique and its inherited copy say which they are). `entry-server.ts`
  `render(url, content, pageData)` primes a fresh query client (`primeEncyclopediaPage`,
  through `PrimedQueryClientContext`), so the build renders the page itself, and `main.tsx`
  primes the browser's from the document's `#page-data`. Render-time code on these pages follows the outside-the-gate
  rule: no `window`, `document`, `localStorage` or clock. `entryServer.test.tsx` and
  `hydration.test.tsx` render and hydrate the committed sample
  (`src/content/encyclopedia-sample.json`, refreshed by `npm run content:pull`).
- **Data**: the lists read `/pvp-catalogue` (`usePvpCatalogue`); a page reads
  `GET /encyclopedia/<kind>/<id>` through TanStack Query (`services/encyclopediaQueries.ts`). The
  API sends no dates: banners and release dates come from `/calculator-data`
  (`utils/encyclopediaBanners.ts`), so date prediction stays in one place.
- **Rules that bite**: every uma is `FramedUma` from its `portrait`; every card is `FramedCard`
  from its `image_borderless` (the visual overhaul settled the owner's first-round answer that
  way, as in the Collection; a card with no frameless art draws its bordered `image`); every
  date goes through `formatDate`; a section with no data is left out, never drawn empty; a
  JP-only outfit's aptitudes and stats carry no note of their own (the page's JP only tag says it).
  Plain helpers (filters, words, colours, a banner's status) live in `utils/encyclopedia.ts`, so the
  component files export components only.
- **The navbar**: the Encyclopedia is everyone's fourth place since Selectors and Legend
  Races moved into their screens' bars (2026-11-24), and Rankings the fifth for everyone
  (since 2026-12-02). Its name shows at every desktop width now; see "Screen bars".
- **The catalogue is 106 KB on the wire** and the links and cards need it
  (`useEncyclopediaHrefs`). `HoverCardLayer` sits on every `/app` page, so it skips the load
  where no tile can open a card (`pageDrawsHoverCards`: the calculator and Selectors), and
  `SelectorTicket` asks only once there is a pick to link.

### The look (the redesign of 2026-11-17, on the 2026-11-12 overhaul)

Drawn first on a canvas, twice: the overhaul (https://claude.ai/artifact/Y3TX7fU71C5ppw7FpGSmm6)
gave the pages order, and the redesign (https://claude.ai/artifact/6zATpMXYXQJzPBCfbisQr1; plan
and mocks in the notes repo, `notes/encyclopedia-redesign-plan.md` and `notes/encyclopedia-redesign/`)
gave them a face. The owner's rules from that second canvas: the hero's coloured background
stays, no picture is slanted, nothing is dimmed to de-emphasise it, aptitudes sit left of the
stats in rows of four, stats are separate boxes with Growth named, and the team's filter bar
(web #369) keeps its rows and wording.

- **A page wears its character's two colours.** The API sends `colours` (`[main, sub]`, the
  game's own pair for her; `character_colours` by character id on `/pvp-catalogue`), `Page`
  (`pieces.tsx`) sets them as `--c1` and `--c2` on `.enc-page`, and `colourStyle`
  (`utils/encyclopedia.ts`) is the only way a pair becomes a style: it refuses anything that is
  not plain hex. **A colour is only ever a fill, or mixed into a theme token** (`--c1-ink`,
  `--c1-line`): some are near-black and some pale. With no pair the page wears the theme's
  accent. A group card and a skill that is nobody's pass an `accent` to the hero instead (the
  card's type, the skill's kind).
- **The hero** (`Hero`): the art standing straight on a slanted field of `--c1` with a stripe
  of `--c2` (clipped shapes, so the slant never lands on the name), the game's own number on a
  dark plate, and the Japanese name large and faint behind (`ghost`, decoration: the readable
  line is `japanese`; it uses the reader's own Japanese font, none is bundled). The ghost is
  sized to fit WHOLE between the art's column and the right edge: the hero is a size container,
  and the font size is that room over the name's character count (`--chars`), never above
  6rem, sitting inside the hero's bottom edge (a tester, 2026-11-17: at a fixed 8rem a long
  name lost its first characters under the colour field). An uma's `h1` is the character's
  name, with the outfit in the eyebrow ("Trainee · Christmas").
- **A section is one soft panel, no border** (`Section`), its heading flagged in the page's two
  colours. What is inside sits on `--enc-inset`, the one inset surface, a mix of two theme
  greys that reads on dark and light themes.
- **An uma's page** (`UmaPage.tsx`): her unique skill first as a plate with what it does
  (`UniquePlate`; an outfit below three stars has two), the innate skills in a row, then the
  awakening levels as posts on a track with each evolved skill hanging off the gold it comes
  from (one whose base isn't an awakening skill on the page is listed after). From 64rem the
  track runs across in four columns: levels 2 to 5 are one row, and the 6 and 7 JP added later
  (their skills JP only) a row of their own under an "Added later" rule, in the same columns,
  never squeezed onto the first (owner, 2026-11-17). A name on the track wraps to two balanced
  lines instead of being cut short. Below 64rem it runs down the left. Evolutions come in the
  API's release order, never by name. Career objectives are a list per year
  (`CareerObjectives`), a gold post for a race to win and a chequered flag after the last:
  on a phone the years run as one track, and from 48rem each year is its own column (the team,
  2026-11-17: the single track wrapped to two rows on desktop anyway). One markup; the CSS
  switches, never a media query in render.
  A track's fact that is drawn (the level, what it grows from) is said to a screen reader
  through `SkillRow`'s `hint`.
- **Aptitudes and stats** (`facts.tsx`): every aptitude cell at full strength, A or better
  filled in the page's colour (`isTopAptitude`), the letter a white badge ringed in the game's
  colour (an override inside a cell; `.apt-letter` itself is the PvP guides'). Stats are boxes
  with the game's stat icons (`utils/statIcons.ts`). On a phone (under 40rem) the five sit in
  one row, each only the icon, the number and its growth, and the stat's name
  stays for a screen reader (`.enc-stat__name`, the sr-only pattern; the team, 2026-11-17). The
  star switch opens at the stars the player has her at in their Collection (`useOwned`), else
  her starting stars.
- **Banners** show the banner's own picture and the faces of who else is on it
  (`utils/encyclopediaBanners.ts` adds `image`, `featured`, `kind`); related outfits and cards
  are picture tiles (`.enc-pic`).
- **A card's effects take the card's TYPE colour** (`--fx`, set by `CardEffects`), the level
  is a track that marks each limit break's cap beside the steppers, and each effect is its
  number over its name. **A skill's page** reads its steps left to right (`.enc-step`) and
  draws its family on one line (`Family`: evolves from and other versions, this skill, evolves
  into; the API leaves the from and into rows out of `versions`, so nothing is listed twice),
  with the outfit it belongs to in the hero (`owner_umas`). **Several slots are "Trigger 1, 2"**
  (the game fires the first whose conditions hold) unless the API's `readable.chained` says a
  later one waits on the first, then "Part 1, 2" (`slotLabel` in `utils/skillWords.ts`, the
  hover card too; the team, 2026-11-17). On a ◎ page a giver of its ○ is listed with the ○'s
  name on its second line (`via`): a hint for the ○ counts for the ◎.
- **The lists**: the shared screen header (`EncyclopediaScreenTabs`, see "Screen bars"):
  the title and the three lists by name. The count tabs ("270 Umas") were dropped
  with their counting code (owner, 2026-11-25). A tile is its art, no box; an uma's carries her colours as a bar.
  A list gets group headings and a thumb index whatever it is sorted by and filtered by (`groups.tsx`,
  `utils/encyclopediaGroups.ts`, one key function per sort): letters by name, quarters (index
  by year) by release date, a thousand ids (umas) or the rarity (cards) by game ID, the grade
  by an aptitude, the value by an effect (a value one or two cards reach is merged into a
  range). Filtered or not, a list under 50 tiles (`MIN_GROUPED_TILES`) is one plain grid (owner, 2026-11-27, after team feedback). A heading is a `role="presentation"` item, so the
  list's items stay the tiles. **A to Z is one helper, `utils/nameOrder.ts`**: `compareNames`
  sorts and `letterKey` files by the same reading of a name (a leading sign skipped, so
  "#LookatCurren" is an L; a digit under "#", first; another script under "あ", last), so a
  letter is always one run. Every list sorts by name in the client, never in the API's order:
  production's Postgres skipped the sign while the headings didn't, and split letters
  (a tester, 2026-11-25). The Skills list has them too: letters, the SP by cost (uniques last), the first three digits by game ID (no
  index: skill ids run 5 to 9 digits). It draws a page of rows at a time and grows as "Show
  more" scrolls into view; a jump to a heading not drawn yet draws up to it
  (`GroupedGrid` `limit` / `onReveal`). **A tile draws again only when something on it changed**:
  `CardTile`, `UmaTile` and `SkillRow` are memo'd, and what every tile reads besides its own row (the
  sort, the filters, the dates) reaches it as one `look` object, new only when one of those is, so
  don't hand a tile an object or a function made in render. The grid follows the controls through
  `useDeferredValue` with its count, its headings and its empty note, never a new number over old tiles, and the address is written after the grid
  (`hooks/useListAddress.ts`): a navigation in the middle made React start the grid again. Headings and tiles are one
  run of keyed siblings, never a run per group, so a filter or a sort moves a tile and doesn't make it
  again (`__tests__/libraryRedraws.test.tsx`). Back on the list with the same filters it draws as many rows as it had, in its first render (`skillRowsDrawn`, `skillListIfLoaded`), so the restored scroll lands on them. A unique or evolved skill's row ends with its owner's
  face (`SkillRow` `face`).
- **The Skills list's rows are plates** (owner's pick, 2026-11-25, `notes/skills-list-plan.md`):
  the list's grid carries `.enc-skills--plates`, and every plate rule is scoped under it, so
  the same `SkillRow` inside an uma's, a card's or a skill's page stays the quiet row above.
  A plate has its own surface and shadow, a 46 px icon, the name in the display face on up to
  two lines, and the kind as a 5 px spine and a wash (each kind names its own spine: a
  default would outrank the gold and pink ones). A row that draws its owner's face is
  `data-owned` and ends in her silks, one skewed box of `--c2` and `--c1` behind the face;
  the pair is the catalogue's `character_colours` by her `character_id`
  (`umaColourLookup`, `utils/encyclopedia.ts`), passed as `SkillRow` `colours` through
  `colourStyle`. Grey until the catalogue lands; nothing moves when it does.

- **One stylesheet, `src/encyclopedia.css`**, imported by `App.tsx` beside `App.css`, all of it
  in `@layer components` so a Tailwind utility at the call site still wins. Classes are
  `enc-*` plus four that are used outside these pages: `.skill-card` (the hover card),
  `.kind-pill`, `.apt-letter`, `.grade-pill`. Every colour is a theme token, except the game's
  own (aptitude letters, race grades, rarity, a gold / evolved / unique skill), which are fixed
  fills with dark ink so they read the same on every theme.
- **The filters** (`listFilters.tsx`: `Toolbar` and its parts; the chips, menus and tokens in it
  are `components/filters/filterParts.tsx`, which the card and uma pickers share; the matching is
  `utils/listFilters.ts`, a list's own facts `utils/encyclopediaFilters.ts`). Two parts, since
  2026-12-22: a **bar** (search, the Filters button with how many are on, Reset, the count) that
  stays under the screen's bar while the list scrolls (`.enc-finder`), and a **card** under it
  with the filters most visits want always there (`quick`), the rest behind the Filters button
  (`more`), Sort, then a token for every active choice. `more` starts open from 40rem on the
  uma and card lists, folded on a phone and on the Skills list, and is remembered per list for
  the tab. Scrolled down, the button drops the whole card over the list instead; Escape closes
  it. A group is named by `aria-label`, and its visible label is `aria-hidden`. The look is the
  team's (board "Encyclopedia Filter Changes", 2026-11-17):
  - **One grid** (`.enc-filters`, each row a subgrid), so every row's chips start at one left
    edge; two such columns from 64rem, with `wide` for a row whose chips outgrow a half or that
    appears under another (a type's sub-types), so nothing is shoved sideways. Sort always starts
    a row at the left (`.enc-filter--sort`), however many filters come before it. On a phone (under
    480px) the label sits above its chips. Chips wrap, never scroll.
  - **Several picks in one filter mean any of them, several filters all of them.** An entry
    that can hold several values at once (a card's effects, an uma's growth, a skill's
    conditions) gets the reader's choice (`MatchChips`, "All of them" first): most cards have
    most effects, so "any" would narrow nothing. An uma must pass every picked aptitude, each
    at its own "at least" grade, set on its token ("Turf A and Dirt C").
  - **Every active choice is a token** (`FilterTokens`, built by `pickTokens` and
    `choiceTokens`), so a folded filter never narrows the list unannounced.
  - **Where and Collection are settings every list shares** (`SHARED_WHERE_KEY`,
    `SHARED_OWNED_KEY` in `utils/encyclopedia.ts`), so their chips are a strip under the screen's
    header (`SharedFilters.tsx`, `.enc-shared`), not in a list's card (2026-12-24: set on one list,
    Owned was on and out of sight on another, behind its folded Filters). The strip and the lists
    read them through one hook file, `hooks/useSharedFilters.ts`, so neither filters without its
    control drawn. They live outside a list's scope: never in its tokens or Reset. The strip
    scrolls away, so the drop-down from the pinned bar starts with them, and only then does the
    Filters button count them (`sharedOn`): the count is of what the button opens. Collection is drawn
    on the uma and card lists, for a player with something in theirs; the Skills list never reads
    it. Only skills have "Coming to global"; an uma or card list reads, shows and addresses it as
    JP only (`listWhere`), and the pick is still there back on Skills.
  - **The deeper filters**: a card's effects (`GET /encyclopedia/card-effects`, at max limit
    break with the unique's known part, `effectsGiven`; fetched once the row is on show, an
    effect sorts or filters the list), its gold skills' kinds (`gold_types`) and an uma's
    growth (`growth`), both from `/pvp-catalogue`, and the year of the Global release, estimates
    included (`releaseYear`, the headings' own reading). A row whose data the API doesn't send
    is not drawn.
  - **The address is a copy of the filters** (`hooks/useListAddress.ts`, `utils/listAddress.ts`,
    one spec per list in `encyclopediaFilters.ts`): `/app/cards?type=speed,wit&rarity=3`. It is
    kept by the header (`EncyclopediaScreenTabs`), which is there before the page's data is. The
    session stays the store (see "What survives a page change"). An address that names no filter
    leaves the tab's own; one that names any is the whole list. Changes replace the entry, so
    Back leaves the list. Collection and "My limit break" are never in it. **A new filter needs
    its line in the spec**, or a link loses it; never name one `skill`, `focus` or `campaign`.
  - **A card type's chip is its icon** (`utils/cardTypeIcons.ts`, the frame overlay's corner
    cut out) and a growth's the game's stat icon, always in colour (greyed out, they read as
    switched off; 2026-12-22), ringed when picked; a rarity chip lights up in its metal; the aptitude rows' chips
    share one width so Distance and Style line up, with "Med." / "Dist." on a narrow screen.
  - **Sort is a menu and a reverse button** (`SortControl`) that says which way the list runs
    ("Newest first"). Reversing flips the comparison only: whatever a sort can't place (JP only,
    undated, no effect, no cost, no aptitude) stays last both ways (`sortList`, `sortByValue`,
    `sortByEffect`).
  - **A tile says what it is sorted and filtered by** (`utils/encyclopediaFacts.ts`, drawn by
    `TileFacts`): the sort's value first ("ID 30265", a date, "Mile A", an effect), then its own
    value for each picked filter, in the filter rows' order, never the same one twice. An uma's
    picked aptitudes, growth ("Speed +20%") and release date; a card's picked effects at max limit
    break (the effect it is sorted by keeps the sort's reading, "My limit break" included), its
    date, and which gold kinds it gives once two or more are picked (one kind would be the same
    line on every tile). Stars, type and rarity are on the tile already. Each has its own line;
    only aptitude grades share one. A row lines up along its bottom, except when several picks are
    matched by "any": the tiles then have different numbers of lines, and `.enc-grid--uneven` lines
    them up from the name. The pickers still say the sort's value alone.
  - **A query of digits is an id** (`searchMatches`): the start of a card's or outfit's game id,
    or its character's 4-digit id (`character_id`; an outfit id starts with it).
- **The jump bar sticks**, and where depends on what scrolls: under the navbar when the
  document scrolls (a phone, a short window), at 0 inside the desktop app shell. Under the
  navbar it sticks at the navbar's MEASURED height, `--navbar-h` on `<html>`
  (`hooks/useNavbarHeight.ts`, a ResizeObserver from `Navbar`): a written-down height was
  wrong on a phone under 440px, where the tabs' labels went sr-only and the bar was shorter, and
  left a gap (a tester, 2026-11-17). On a phone it is the places row alone since 2026-11-24:
  the wordmark row above it scrolls away. index.css's `scroll-padding-top` numbers are only its
  first-paint fallback. It
  draws only with three or more sections, and its chips are buttons (`scrollIntoView`), not
  `#hash` links, so Back leaves the page.
  **The line stands under the part being read** (`hooks/useReading.ts`): the last one whose top is
  in the upper third, the first of two side by side. A pressed one is lit from the press until it
  has left the window, since the last parts of a page never come up that far. The FAQ's list
  beside the answers reads the page the same way. Lit in an effect only: the pages are prerendered.
- **A card's effects** (`CardEffects.tsx`, first on the card page): a Limit break switch, a
  level stepper, the unique effect, then every effect as a value chip with the game's help text.
  The API sends one value per level (`effects[].values`, backend `support_effects.py`, which has
  the growth rule and its check), so the component only looks one up, and `effectValue` writes a
  unit only for a format the API names. It opens at the level the owner's limit break reaches,
  derived on each render because the Collection loads after the page. It never adds the unique
  effect into a row: a unique Friendship Bonus or Specialty Priority multiplies with the card's
  own (our game-data expert, 2026-11-13). The API names those effects in `unique_effect.multiplies`;
  the line that said so on the page was cut as noise (the team, same day).
- **A skill's times are per 1,000 m** (`utils/skillWords.ts`): the API states a timed duration
  and a repeating cooldown against the race's length ("2.4 s per 1,000 m"), because the game
  scales both by it (our game-data expert, 2026-11-13). The words are the whole explanation: no note
  repeats it (the team, 2026-11-13). A value or a duration that ALSO scales with something else is
  a range and what it goes by ("+0.28 to +0.42, by fan count"), and on the skill page a button
  beside it floats the bands over the page (`ScalingPopover`, so the page never grows; owner,
  2026-11-20). The bands are the API's (`skill_scaling.py`); a code nobody has explained yet
  still ends "(varies)".
- **The Skills page's Type filter has sub-types** (`utils/skillSearch.ts`, `TYPE_FILTERS`): a
  type is an icon family, and Stat boost and Debuff split further (the team, 2026-11-12). A
  sub-type's key is its parent's plus a suffix (`stat_speed`), so `typeMatches` keeps a whole
  type by prefix. Several types may be picked: a type is picked whole (its own key) or narrowed
  (its sub-types' keys, never both), and each picked type with sub-types gets a row of its own
  under Type (`toggleTypePick`, `toggleSubTypePick`).
  The grouping and its evidence are the API's (`skill_types.py`). Its Filters button opens five
  more rows (When, Race, Strategy, Does, and Match: all or any), read from the API's
  tags (`skill_tags.py`).
- **A list loads as a skeleton** (`GridSkeleton`, Compare's `PageSkeleton`, `.enc-skeleton`), a detail page as
  Oguri (`DetailLoading`; owner, 2026-12-31), and "nothing
  matched" or "didn't load" is `EmptyNote`, a dashed box.

### The skill card (`components/pvp/SkillDetail.tsx`, `.skill-card`)

What hovering a skill shows, on a guide's chips, mentions and deck cells and on every
Encyclopedia skill row: a header in the skill's own colour (icon, name, kind and
type, with the SP cost large in the corner), the description, a guide's note, When and Does as a small table, timing as chips, where it
comes from, its other versions, and a footer. Every reader gets the whole card,
on a guide too (owner, 2026-12-28).

- **Under the cost sits the total** (`total_cost`, added up by the API's `total_costs`): the
  skill plus every weaker version under it, so a gold counts its white, or its ○ and ◎. It
  can't be added up here: `versions` carries no costs and lists Global's skills only. No total
  is drawn when there is none, and no corner for a skill with no cost.
- **Every element is a `<span>`**: a mention sits inside a sentence, where a `<div>` is
  invalid. A label's colon is `sr-only`, for a screen reader and for copied text.
- **The popup is `components/pvp/hoverPopup.tsx`** (`useHoverPopup`), lifted out of
  `PvpTiles.tsx` so both places draw one card. `interactive` lets the pointer travel into the
  popup (Floating UI's `safePolygon`) and click its link; it is on only when the card holds that
  link, "Open Encyclopedia" (a skill mention's: a `game_id`). The popup is
  `aria-hidden` (its words are in the caller's `sr-only` copy), so that link is `tabIndex={-1}`
  there (`InsidePopupContext`), and wears the focus ring while the copy's link has the keyboard's focus. Spread
  `usePopupLink(href)` on any page link a popup can draw. **A click or tap on an Encyclopedia skill row pins the card open
  instead of following the link** (`pin`, since 2026-11-18); a new-tab click and Enter still go to
  the page. In a drawn popup a source's name is a button that turns the popup into that uma's or
  card's card, with a row back (`PopupHoldContext`).
- **An Encyclopedia row fetches its card's body on first hover** (`useSkillPage`, one request
  per skill, shared with the skill's page), through `utils/skillCard.ts`
  (`rowToCardSkill`, `detailToCardSkill`). It never fetches for a row nobody hovered.
- **Any other link to a skill gets the same popup from `useSkillPopup`** (`hooks/useSkillPopup.tsx`,
  which the rows use too): the Team Trials planner's gold chips, in a plan's deck and its card
  picker. Inside a full-window picker pass `overPicker`, which draws it above the picker (Escape
  then closes the popup first, the picker second). There the chips are the tile button's
  SIBLINGS, through `PvpCardPicker`'s `tileExtra`: a link in a button is invalid, and a press on
  a chip must never pick the card.

### Links into the Encyclopedia from the rest of the site

Umas and cards drawn elsewhere link to their page, for everyone since 2026-11-18 (early access
only before). A MOUSE click on most of those links opens the uma's or card's card instead, and
the card's "Open Encyclopedia" goes on to the page (next section); a tap or the keyboard still
follows the link, bar the few tiles built with `tap` (next section). **One lookup serves them
all: `useEncyclopediaHrefs()`** (`hooks/useEncyclopediaHrefs.ts`), which maps the SITE's
row id (what every team, guide, ranking, roster and gallery snapshot carries) to the page
through the PvP catalogue's `game_id`. It answers null for a placeholder
card, for anything the catalogue doesn't number and until the catalogue lands, and the caller then
draws the old tile. The Timeline alone reads `game_id` from its own payload, since it has it. How
each place links depends on what a click already does there:

| The tile is... | The link is... | Where |
|---|---|---|
| display only | the tile itself (`<Link>`); a click opens the card | Timeline, the umas marked on Legend Races, the uma wall, a ranking row that doesn't open, the podium (a stretched link), gallery teams, a guide deck's card art |
| a button (add, edit, pick, mark) | the name under it, or `EncyclopediaIconLink` beside it, never inside; a click opens the card | Legend Races, Collection names, My Team's names (`PageName`), the picker's book |
| the same, with no card | a plain link to the page | the Selectors pick (bottom-left book), a step-up's chosen slot |
| a guide tile with a hover note | a click pins the note open as the full card; "Open Encyclopedia" is in both (`OpenPageLink`, `interactive`). A guide uma tile with a card has no hover, only the click | guide uma tiles, All-tab faces and mini cards, "or" alternatives |
| a ranking row that opens | "Open Encyclopedia" at the top of the breakdown | `RankRow` with `detail` |
| inside the Encyclopedia | the tile itself, straight to the page, no card | the uma and card lists, a page's outfits and cards, a skill's owners |

Left out on purpose: the planner's art cell (already a link to the banner on the Timeline,
and a link can't hold links), pickers where a click chooses, the guide editor's deck
(`pageLink={false}`: a stray click would leave mid-edit), the share pictures, and the account
page.

### Cards for umas and support cards (`components/hovercards/`)

The skill card's two siblings (plan: `notes/uma-card-hover-plan.md`): an uma's card shows her
aptitudes (the race's ringed), stats boxed with Growth and skills; a support card's shows its
effects at 0LB, MLB and the player's own limit break, its unique effect and the skills it
teaches. Both end in "Open Encyclopedia". For everyone since 2026-11-18, mouse only bar the `tap`
tiles below (a phone and the keyboard keep the links above). The code says "hover" because they
opened on hover for one release (v2.17).

- **They open on a click, never on hover** (owner, 2026-11-18, after a tester's report that a
  card under every picture the mouse crossed felt laggy and covered the page). They are off the
  calculator, the shared plan page, the Selectors page and the Encyclopedia's own pages.
- **A tile opts in with attributes, built by `hoverCardProps()`** (`utils/hoverCards.ts`), never
  by hand: `data-hover-card` names the row, `data-hover-card-ring` the aptitudes to ring. Put
  them on plain art, or on the link to that uma's or card's Encyclopedia page (and give that
  link `title={CARD_LINK_TITLE}`). **Never on a button or a link with another job**: the layer
  leaves that click alone, so the attribute would do nothing. Where the tile is such a button,
  the name or book beside it carries the card (`PageName`, the Collection's names,
  `EncyclopediaIconLink hover`).
- **One popup serves the whole app: `HoverCardLayer`**, mounted once in `AppShell` beside the
  team window. It listens on the document for a press, a click and Escape, and does nothing
  while the mouse moves. A click opens the card when nothing under the pointer is a link or a
  button, or when the nearest one is a link to the tile's own page (the link then doesn't
  navigate and its `onClick` doesn't run). A click on the tile again, anywhere else, Escape or
  a route change closes it; a keyboard click and a new-tab click are left to the link, and so is
  a tap, except on a tile built with `hoverCardProps(..., { tap: true })`: a guide style tab's
  deck card (`SupportTile`, 2026-11-19), a guide's `((Uma name))` picture and its band's named
  umas, which have no link to follow, and the uma at the end of a Legend Race bar on the Timeline
  (owner, 2026-12-02);
  the tile's `title` is moved aside while its card is open; `[data-hover-card]` gets the pointer
  cursor only while the layer is on. It draws at `z-[10001]`, above the pickers' overlays, and
  inside an open native `<dialog>` when the tile is in one.
- **Where it goes: beside the tile, right else left, top level with the tile's, slid up only as
  far as the window needs** (`cardPopupMiddleware` in `pvp/hoverPopup.tsx`, shared with the
  guide tiles). The side is picked by the room beside the tile alone (`flip` with
  `crossAxis: false`): with the default, a card taller than the room under its tile counted as
  not fitting anywhere and landed above or below, squeezed (in practice only in a narrow
  window; beside a small picture in a wide one the two rules agree). The box is at most the
  window's height and scrolls inside itself. **A tile wider than the card** (a ranking row, a
  podium entry) is placed beside the POINT that was clicked instead (`anchorFor` in the
  layer): beside the row itself there is no room on either side. While its page loads the
  card holds about its final height (`.hover-card__loading`), so it is placed once.
- **Every popup keeps clear of Raptive's sticky footer ad** (`.adthrive-sticky.adthrive-footer`,
  fixed at z-index 1000001, 50px on a phone and 90px on a computer): `popupEdges()` adds the
  ad's height to the bottom padding and the card's max height, and `watchFooterAd` checks the
  ad four times a second while a popup is open, since Raptive slides it in late. Never raise a
  popup over the ad instead: covering an ad breaks the network's rules. Before this (2026-11-19)
  a tall card slid under the ad and "Open Encyclopedia" opened the ad. `popupEdges()` keeps it
  below the pinned top bars too (anything marked `data-popup-top-bar`, the navbar and the screen's
  bar), and a guide tile's or skill row's popup hides while its tile is under them.
- **The cards only draw** (`UmaHoverCard`, `CardHoverCard`, from `UmaPageData` / `CardPageData`),
  wearing `.skill-card` plus `.hover-card__*` (`encyclopedia.css`). The page's fetch starts on
  the press (`prefetchEncyclopediaPage`) and is read on open (`useUmaPage` / `useCardPage` with
  a 30 minute `staleTime`, the same cache the pages use); the header draws from the catalogue
  meanwhile. `useEncyclopediaLookup()` maps the row id to the game id, beside
  `useEncyclopediaHrefs()` on the same index.
- **A guide tile keeps its own popup** (`WithDetail`): hover shows the guide's note, as for
  everyone, and a click pins it open as the full card with the note on top
  (`useHoverPopup({ pin })`; a tap does the same). The layer ignores anything inside one, so
  nothing opens two cards. **A guide uma tile (`UmaTile`) has no hover** when her card exists
  (`hover={false}`; the team, 2026-11-19): the card already holds the note and the unique's
  verdict, and opening it lights the course map. Keyboard focus still opens the small popup.

### Compare (`/app/compare`, `components/compare/`)

Up to five support cards side by side, the Encyclopedia's fourth tab (`notes/card-compare-plan.md`).
Open to everyone and prerendered as the app shell, like the lists. It wears the screen's header
(`isEncyclopediaScreen`) and isn't a list (`isEncyclopediaList`): no Where or Collection strip.

- **The numbers are `effectReading`'s** (`utils/encyclopedia.ts`), the reader behind the card list's
  "By effect" sort, from the same `GET /encyclopedia/card-effects`. How a unique effect combines with
  a card's own lives there and nowhere else. A value the API lists in `varies` depends on a condition
  or a scale, so it reads "up to 20%". The condition is in words under the table (`uniqueWords`, the
  hover card's line).
- **What is compared is text**, `30028:4,30028:2,30086:4:off` (`utils/compareCards.ts`): game id,
  limit break, `off` for the unique. It is a remembered filter, `compare:cards`, so the tab keeps it
  and the address carries a copy, as a list's filters. Its line in the spec has `repeats`, since a card may be there twice.
- **`CompareTable` knows columns and rows of ready text**, nothing about cards: another kind of thing
  to compare is another maker of columns and rows. `CompareRows` is its rows alone, for a table with
  heads of its own.
- **The Training table (`CompareTraining`, 2026-12-30, `notes/card-compare-plan-2.md`) is what a training
  gives with each card alone on it**, one training at a time, in the effects table's columns: it takes the
  number of `places` and `.cmp-panel`'s sides so the two line up. The sum is `utils/trainingGains.ts`
  (the formula and the game screens it matches are at its top), each effect read through `effectReading`.
  Gains are before an uma's growth.
  - The base numbers are `trainings` in `GET /encyclopedia/card-effects`; from an API without the key there
    is no table. The API decides which scenarios there are, so a new one needs no web change.
  - Its choices are remembered filters in the address after the cards
    (`&training=wit&scenario=1&level=3&mood=good`), a default one unwritten. **The scenario's default is the
    one running on Global by the API's dates** (`runningScenario`), and picking that one clears the choice, so a
    link without `scenario` opens on whichever runs that day.
  - **"up to" is only where the condition changes the number**: worked out with the unique's varying parts and
    without them. A unique the training itself settles (5% a facility level, Friendship Training only, not on its
    own type) comes with its rule (`unique.training`) and is worked out, since its most would be a number that
    training never gives.
- **It wears the card page's pieces**: the limit break `Switch`, and the unique effect plate
  (`.enc-unique`) with its card on it. `oneStop` makes the switch one Tab stop with the arrow keys
  picking, since there is one per column. Under 64rem a column has no room for it and a dropdown
  stands in: both are in the page and `compare.css` shows one.
- **A column has one centre line**: the art, the name, the controls and every number are centred on
  it, in the pinned row too. From 64rem Copy and Remove sit at the two sides of Unique, so Unique
  stays on the line in a full table, which has no Copy. There are always five places from 48rem, so
  the page looks the same with one card as with five.
- **A card's art stops growing at 11.175rem** (2026-12-30), and a wider column only widens the plate
  round it (`.cmp-head`'s sides). Bigger art would push the numbers down the page.
- **No row says which card is better, or which number is best**: a bigger one may be conditional.
  Bars under the numbers were built and taken out before release (the owner, 2026-12-27).
- **On a phone each effect's name sits over its numbers**, and nothing scrolls sideways: a pinned row
  can't stick to the page from inside a sideways scroller. The pinned copy of the heads is a second
  copy in a zero-tall sticky anchor, for the screen header's reason (a sticky box that shrinks flickers).
- **The picker is the PvP one** (`PvpCardPicker` with `place="compare"`): any card may go in again,
  Owned only starts off, and a list with no placeholder cards draws no Placeholder switch.
- **A card's page adds to it** (`CompareButton`, beside the limit break switch), at the player's own
  limit break when they own the card. That page is prerendered, so the button reads the tab's memory
  only in its press.

## Projection Settings (`carat-calculator/ProjectionSettings.tsx`)

The switches that decide what the projection assumes (spend tickets, misc earnings and its
own amount, the paid pulls, the daily pull on banners outside the plan). **The last row of
the Income & Resources panel since 2026-11-24** (owner; `notes/navigation-plan.md`, PR 1).
Until then it was `navbar/SettingsMenu.tsx`, a popover behind a gear drawn on every `/app`
page, although only the calculator reads these settings.

- **The closed row says what is on.** A count pill ("4 of 6 on") at every width, and from
  `@3xl` the short names of the settings that are on. A dropdown hides its contents, and
  the shop ticket counts showed what that costs (3% of players found them behind the gear),
  so the panel has to show what its numbers assume without being opened. A new setting
  needs a `short` name for that line.
- **Closed on every load, open until a reload** (`useRememberedOpen("projection-settings")`),
  like the panel around it.
- **Closed means out of reach**: the body is `inert` and `aria-hidden` on a plain wrapper
  inside the animated box. Height 0 alone would leave six switches in the tab order.
- **Layout is by container query**, like the rest of the panel: one tile per row on a
  phone, two from `@3xl`, three from `@income-wide`. A setting that is on gets the brand
  edge; off is the plain tile, never a dimmed one.
- A guest's "Clear plan and start over" lives under the tiles, two presses, as it did in
  the popover.

## Skip to Content

Every page with the navbar has one `<main id="content" tabIndex={-1}>`, and `navbar/SkipLink.tsx` is the first thing Tab
reaches: it moves the focus there without touching the address. Under `/app` the main area is `AppShell`'s page wrapper,
below the screen's header and above the footer. **A new page outside `/app` gives its `<main>` that id.** Raptive finds
its in-content places by CSS selectors on the children of `<main>` and on `.page-container`, so never put the link, or
anything else new, among those.

Home and Legend Races are matched by their box's WHOLE class text, so one changed utility there turns the page's
in-content ads off without an error (2026-12-30). That text is pinned in `services/adPlaces.ts`; restyle those boxes
through `[data-ad-places]` in `App.css`, never through their classes.

## Screen bars (`components/ScreenHeader.tsx`) and the navbar's places

**The navbar lists places; a place with more than one page gets a screen bar under it**
(owner, 2026-11-24; `notes/navigation-plan.md`). Seven navbar tabs were more than a phone
could name, and two of them were icons without a word below 1536px on a desktop.

- **The places are `navbar/navPlaces.ts`** (`NAV_PLACES`, `navPlacesFor`): Calculator,
  Timeline, PvP, Encyclopedia and Rankings, for everyone. One list for the phone bar and
  the desktop bar. Each has an `isOpen(pathname)`, so a place stays lit on every page inside
  it. A new place is one entry there; something that is not a place (a setting, a link, the
  theme) goes in the menu (`SiteMenu`), never in the bar.
- **On desktop every place has its name from 1024px** (five are 567px wide; the wordmark
  wraps to two lines at 1024px with all five, as it did before).
- **On a phone the places keep their names too, and only they pin** (owner, 2026-11-24,
  with a bottom bar deferred so the footer ad is untouched). The bar is two pieces: the
  wordmark row (search, Team, Sign in, the menu, a waiting save) scrolls away with the page,
  because the sticky box's `top` is minus that row's `h-14`; the places row under it is
  what stays, and the only part measured (`data-sticky-navbar`, `--navbar-h`). **Scrolling
  up brings the row back** (`hooks/useNavbarReveal.ts`, web #466): the hook watches the
  scroll direction and sets `--navbar-reveal` (3.5rem shown, 0 tucked away) on `<html>`.
  **Unless Animations are on None the row follows the thumb** (`motion/topRow.ts`): while the page moves, the navbar's box
  and the bars pinned under it are moved by `translate`, in whole pixels, and the variable is written once the page rests,
  since writing it styles the whole page again. Let go halfway, the row finishes to the nearer end. A new bar that pins under
  the navbar joins `PINNED` there. The PvP page keeps the jump (`keepRowJumping`): the course map's line never moves under it.
  The navbar's sticky box adds it to its `top`, and everything pinned under the navbar adds
  it too: a screen bar, the Encyclopedia's jump bar, and the PvP rows, which are measured in
  pixels and so re-measure on `NAVBAR_REVEAL_EVENT`. A new row that pins under the navbar
  on a phone takes `calc(var(--navbar-h) + var(--navbar-reveal, 0px))`, or it ends up
  under the returned row. Measured in WebKit: up 60px, the row returns on the calculator,
  PvP, the Timeline and an uma page, and every bar under it moves down with it. The cells are
  sized by their words (`flex-auto`) at 11px, 10px below 360px: five names fit 320px with
  none cut (measured: 34px for PvP, 76px for Encyclopedia). Pinned, the phone bar is 66px
  where it was 104px, and `scroll-padding-top` is one figure, 4.125rem, at every width.
  Change the row's `h-14` and the sticky `top` together.
- **A screen's header is `ScreenHeader`**, fed a list and a one-line wrapper per screen
  (owner, 2026-11-25: one adjustable component for the Calculator, the Timeline, the
  Encyclopedia and Rankings; PvP joined 2026-12-22). The Calculator's
  (`carat-calculator/calculatorTabs.ts` + `CalculatorTabs.tsx`: `/app`, Selectors, the Pull
  Plan Library; web #456), the Timeline's (`timeline/timelineTabs.ts` +
  `TimelineTabs.tsx`: the Timeline and Legend Races), PvP's (`pvp/pvpTabs.ts` + `PvpTabs.tsx`:
  Events and Team Trials), the Encyclopedia's (`ENCYCLOPEDIA_TABS`
  + `EncyclopediaScreenTabs.tsx`, the three lists only, names without counts) and Rankings'
  (`kind="buttons"`, `?view=` tabs with badges, mounted by the page). A new screen is a list
  and a wrapper, never a copy of the markup. Its props: the title and icon, the tabs' label,
  the page's column (`max-w-*`), and links (`NavLink`s, `aria-current`) or buttons
  (`role="tab"`, `aria-selected`, `active` + `onSelect`). No line under the title (owner,
  2026-11-25, the same call as every hero).
- **Two shapes, picked by width at 64rem** (owner, 2026-11-25, from the canvas kept in the
  notes repo's `notes/screen-header-options/`), where the navbar itself turns into its phone
  layout. The stylesheet owns the switch (`.enc-head--mast` in `encyclopedia.css`).
  - **Below 64rem, one bar.** The header is a single row of the pages, edge to edge, and is
    itself what sticks under the navbar: the same row at rest and pinned, so nothing swaps.
    The title is not drawn (the navbar has the place lit right above) but stays in the page
    as its `<h1>`. Tabs are sized by their words, like the places row; a row of four or more
    drops its icons under 360px (Rankings').
  - **From 64rem, the masthead.** The title large at the left, the tabs at the right on the
    rule, one line each: icon, name, and a chip for a badge ("51", "CM 22"). It scrolls away.
    Once its bottom reaches the bar's line (the stick line plus `--screen-tabs-h`), the
    compact bar (`.enc-pin`: the masthead's tabs, chips and all, a size down and right-aligned on the same edge)
    slides in pinned under the navbar. **The compact bar lives in a zero-height sticky
    anchor**, so showing it moves nothing: a box that shrank as it stuck would move the page,
    the scroll position with it, and flicker at the threshold.
  - **One tab, `.enc-tab`, in all three rows.** Every tab is at full strength; the open one
    is pointed at with white ink, the brand's colour on its icon and the brand's rule, plus a
    raised panel in the masthead and the compact bar.
  - **`position: sticky` on the header is also the signal**: `ScreenHeader` reads the
    header's computed `position` in its scroll effect to know the header is the bar, and then
    never mounts the compact copy (a stuck header's bottom sits exactly on the line the copy
    shows at). So the breakpoint lives in the stylesheet alone; `--screen-tabs-h` in
    `index.css` switches at the same 64rem.
  What sticks must be a child of the long container (`sticky` only sticks inside its parent),
  so the header renders a fragment, never a wrapper. The measure runs on a capture scroll
  listener, so it works in both scrollers; the build-time render is the header alone.
- **PvP pins one band, not a bar and a band** (owner, 2026-12-22: "no additional height added").
  Its pages have a control band that pins already (the event picker, `TrialsBar`), so the header
  pins nothing: `pinTabsIn` turns off its own compact bar and `data-screen-tabs`, and
  `.enc-head--away` keeps it from sticking below 64rem. Once the header has gone, its compact
  tabs show at the band's right end instead, in the same classes (`.enc-pin`, `.enc-tab`) and
  with the same slide-in, and the band takes the compact bar's ground, line and shadow.
  - **Nothing moves and the height is the same with and without them** (52px, measured at 768,
    820, 1024 and 1440px), so what sticks under the band (`usePvpStickyOffsets`) is not touched.
    At rest an unseen, inert copy keeps their room, exact in every theme's font, and they hang
    on the band's bottom line out of the row's height.
  - **The hand-off** is a box the band registers (`setPvpTabsSlot`, a small store in
    `pvpTabs.ts`) and the header portals into. AppShell mounts the header, so it stays put while
    Team Trials' chunk loads. The box isn't displayed below `md`, where the band scrolls away:
    that is how the header knows to leave the tabs out, and a phone pins neither.
  - **One live copy**: while the band has the tabs, the header's own row is `inert`.
  - **The Events band is tighter for a reader with the tabs**, to keep the longest event name
    whole from 768px: "Past" under `lg`, arrows for Previous and Next under `xl`, one row on a
    phone. A reader who can't open Team Trials gets no header, no tabs and the band as it was.
- **What reads the header from outside.** `data-screen-top` is a plain, unstuck marker at the
  very top, where "Back to top" goes (below). `data-screen-tabs` is the compact bar's box: in
  the page at rest (zero tall) for the scroll padding, the bar's height once shown, for the
  hover cards (a zero-tall box doesn't count; the slide-in moves its child, so its rect never
  shifts). `data-popup-top-bar` is on the header only while the header is the bar, so the
  hover cards keep below the phone's bar too, and never below a masthead that is scrolling
  away. **`data-screen-bar-line` is the ruler**, the bar's full height at its place in either
  shape, shown or not: the Encyclopedia's finder is pinned when its top is on the ruler's
  bottom. A one-shot jump runs both scroll listeners in one frame, before the compact bar
  grows, so the bar's own box would read zero. The compact `<nav>` is mounted only while it
  shows, so there is never a second live copy of the tabs.
- **One `<h1>` a page**: the header's title is the heading unless the open tab is
  `ownHeading` (Selectors, Legend Races and the Library draw their own), where it is text.
  Below 64rem it is hidden from sight only (clipped, never `display: none`).
- **"Back to top" goes to `data-screen-top`** (`useBackToTop` scrolls it when there is one),
  since the header sits above the page's own anchor. Never the header itself: below 64rem it
  is stuck in view, and scrolling to a stuck element goes nowhere. The marker's scroll margin
  is a screen tall, so the scroll padding can't stop it short of zero (it stopped 12px short
  on a phone without it).
- **AppShell draws a screen's header above the loading gate**, a direct child of the
  scroller, so the build-time render of the screen's pages has it. A wrapper reads its
  own list and never the account, so the bar is the same in the build and after load (PvP's
  reads who can open Team Trials, so it joins after load; the Encyclopedia's strip under the bar
  gains Collection once the player's own has loaded). Rankings
  mounts its own in the page area, outside its column (it is behind the gate anyway).
- **Sticky** at `--navbar-h` + `--navbar-reveal` where the document scrolls (the phone's
  bar, and the compact bar in a short desktop window), at `0` in the desktop shell
  (`app-shell:top-0`), the same two set-ups as the Encyclopedia's jump bar. `z-30`, opaque.
  Checked in WebKit 2026-11-25: scroll down, then up 60px, and the bar moves down with the
  returning wordmark row.
- **Its height is one variable, `--screen-tabs-h` (`index.css`: 2.75rem below 64rem, 2.375rem
  from there), and whatever sits under the bar reads it.** The compact bar's own height and
  shadow are `--screen-pin-h` and `--screen-pin-shadow`, since PvP's band draws the same tabs
  from 48rem. The scroll padding (`html[data-has-screen-tabs]`, put there by `useRootMark` where the document
  scrolls, `[data-app-scroller]:has([data-screen-tabs])` in the desktop shell) is what
  lands a deep link below the bar: without it a planner row's link to its Timeline card, or a
  campaign strip's link to Selectors, parks its target under the bar. A band a page pins
  beneath the bar takes it as its `top` (the Timeline's controls,
  `app-shell:top-(--screen-tabs-h)`; the Encyclopedia's finder, `.enc-finder`); at `top-0`
  the two stack on one line and the later one covers the tabs. Measured 2026-11-24: a
  Timeline deep link lands where it did before the bar existed, relative to the bands, at
  1440px and 390px.
- A phone shows "Library"; the full "Pull Plan Library" stays the link's name.
- **The compact bar's tabs sit where the masthead's do**: right-aligned on the same right
  edge, a size down, so they shrink toward it and never spread out as the bar pins (the team,
  2026-12-08; it replaced the equal grid columns of 2026-11-24, which made every tab jump
  between a scrolled page and one at its top). The full-size tab can't go in as it is: a
  48px tab in the 34px bar looks crushed (owner, 2026-12-11). Never bunched at the left. The phone's bar fills its row.

## Selectors page (`components/selectors/`)

`/app/selectors` is a page of the Calculator screen, a tab in its bar ("Screen bars" above). It
holds everything about anniversary campaigns: discounted carat packs, selector tickets,
USD budgeting, and the two toggles that govern whether any of it reaches the projection.

- **`Selectors.tsx`** — page root. Zero props, reads `useCalculatorData()`, owns the
  purchase upsert handlers. Follows `UncapCrystalsPanel`'s conventions.
- **The page looks like the Timeline** (the owner's pick, 2026-12-30): one list of cards with the
  campaign's picture, under a ribbon per year (`TimelineMonthHeading`; "Dates Unknown" last). Its
  own rules are `src/selectors.css` (`.sel-*`); everything else is the shared pieces. There is no
  sentence explaining the page: a control's own label says it.
- **`CampaignCard.tsx`**: one campaign. The header holds the name, purchase window, tags, its
  dollars and carats, and the button that opens or hides the card. Under it, the picture, the
  packs and the tickets side by side, the paid banners, then the note and the running total.
  Below `lg` a card starts folded to its header, except the first one and
  a deep link's; what the reader opened or hid is remembered per campaign until a reload.
  **A folded card opens from anywhere on its header**: the button's `::after` covers it, with the
  button's press-down nudge off (a `transform` would shrink that cover mid-tap). It keeps a small
  picture, its totals, a mark for a note, and its step-ups, scouts and stamps in full.
  The player's note is always drawn in full on an open card, under the button
  that edits it. The field is the planner's `BannerNoteEditor`.
  → `state-and-guest-mode.md` ("Auto-save") for how it is saved.
- **The picture** (`CampaignArt.tsx`, `utils/campaignArt.ts`) is the campaign's own, else its main
  part's banner picture, in a 16:9 box that is there before the picture is. **Always
  `loading="lazy"`**: the anniversaries' originals are large files, and a phone draws three of
  twenty on arrival.
- **`share/`** — "Share picture", at the right end of the line above the list, hidden while nothing
  is planned. See "Share picture" below.
- **`SelectorTicket.tsx`**: one selector ticket, its checkbox over the card it takes, and
  **`SelectorPickerDialog.tsx`**, the window it opens, filtered by that ticket's JP cutoff. See
  "A ticket's box is the whole control" below.
  The pick is load-bearing, not decoration: a purchased selector pays for a reserved
  copy only on a banner featuring the picked card, and with no pick it pays for nothing
  (`resource-projection-logic.md`, "A purchased selector pays only for the card picked").
- **`CaratPacks.tsx`**: the discounted packs, each with its price and a quantity pad.
- **`StepUpSelectionStrip.tsx`**: a campaign card's step-ups, one box each with **all ten
  cards in view** (five to a line on a phone). The box is the button that opens the picker. It
  filters `stepUpBannerData` on `anniversary_event` and renders nothing when a campaign sells none.
  Two boxes share a row from 72rem; a lone one stops at 44rem, the width ten faces look right at.
  The guaranteed cards glow and are named under the ten; a step-up with a different card on a later
  climb numbers them all. **A pick the cutoff no longer covers says "stale" in its slot, and is
  still named if step 5 is set to it** (`findStepFiveCards` reads every banner, not the eligible
  cards). Its rules are in `src/selectors.css`. The campaign's guaranteed scouts are
  under it (`ScoutList.tsx`): each by its own picture, with its cards and a Stage button
  (`PaidPictureShelf`, "The paid banners' own pictures" in `timeline.md`), or a read-only line for a
  batch with no pictures entered. Its Stamp Banners are another list (`StampList.tsx`): the game's
  picture, the guaranteed cards, and what the sheets give as tags.
- **`StepUpSelectionPicker.tsx`** — the ten-slot dialog, laid out like the source
  sheet's own block: the Selection 1–10 columns across the top, the eligible pool as a
  searchable grid beneath. A dialog rather than an inline grid because the campaign card
  is already a dense three-column layout and the 3rd Anniversary cutoff admits hundreds
  of candidates. A pick the cutoff no longer covers is **flagged, never dropped** —
  deleting someone's choice because shared reference data moved is worse than showing
  them it needs revisiting. A step-up sold once keeps the one star per slot; one sold two or
  three times has a numbered marker per climb instead, with each round's card named below.

An untouched step-up renders a **default selection** — the ten most recently available
cards, most recent starred — labelled `default` on the box and `(default)` in the dialog
so it never passes as a choice the user made. It is virtual until they edit something.
Because that leaves all ten slots full from the outset, a candidate tile that cannot be
picked carries a `title` saying why; "full" is now the state a first-time user meets.
→ `frontend/docs/resource-projection-logic.md` ("The default selection")

### Past selectors

"Show past selectors", above the list, trades the upcoming campaigns for the ended ones, the
latest first, as the Timeline's button does for its events. It is not remembered, it isn't drawn
while nothing has ended, and a `?campaign=` link to an ended campaign opens that list itself.

- **An ended campaign is in no total.** `useSelectorPlanner` returns it in `pastCampaigns`, apart
  from `campaigns`, which alone feeds the tiles, the cumulative figures and the share picture. Its
  type has no cumulative fields.
- **"Ended" is said once, by the name.** Pack quantities are plain text, never faded controls, and
  "Carats not counted" is left out.
- **A selector ticket is ticked and picked as at any campaign.** A ticket outlives its campaign,
  nothing stores an expiry for one, the API judges a pick on the cutoff alone, and the planner banks
  the ticket whatever the date. So one still unspent can be added after the campaign has gone, and a
  spent one unticked. Neither moves any carats: an ended campaign's are already out.

### A ticket's box is the whole control

Each ticket is a column: checkbox and name, the box its card goes in, and the card's name.

- **The box is there whether the ticket is ticked or not**, and two lines are kept for the name, so
  ticking, picking and clearing move nothing on the page. Off, the box is a `<label>` for the
  checkbox, so pressing it ticks the ticket.
- **The affordance is drawn, never hovered**: a dashed frame with a plus while ticked and empty, a
  persistent pencil once filled. A hover-only cue leaves a touch user unable to tell
  a picture from a button, and this page is used on a phone.
- **The name drops " Selector"** ("$21 Uma"), since the heading over the row says it. The full name
  stays in the control's label and title.
- **Sizes are fixed** (8rem uma, 6rem support, 8rem tall). Five tickets in one row look like one, so
  a row too narrow **wraps** and never squeezes the art. The third column is 37.5rem, the five
  tickets a campaign sells at most (2 uma, 3 support) with their gaps, and it exists only from
  86rem; from 64rem to there the tickets take a row of their own.
  **Change a box's width and 37.5rem moves with it.**
- **The ticket's JP cutoff is not printed.** It governs which cards the dialog
  offers, which is where it is legible (`N eligible cards`, `12 of 89 eligible cards` once
  filtered); beside a card already chosen it was a date with nothing to act on.

**Both pickers share `useEligibleCardCatalogue`** (`hooks/`), which owns the catalogue
rules: candidates come from the calculator's past and upcoming gacha-banner catalogue
rather than a new endpoint, spreadsheet catch-all banners named `(All)` are excluded (judged
by the banner's own name, never its timeline's: a support-only week's real SSR banner sits on
an `(All)` timeline),
cards no selector can ever give are dropped whatever the cutoff (`isCardSelectable`:
time-limited, or below three stars / SSR),
cards are deduplicated across reruns, filtered inclusively against the cutoff, and sorted
newest-JP-first with a name tiebreak. It was extracted rather than copied — this repo has
twice paid for hand-copied duplicates of exactly that kind.

**Both filter and sort like the team pickers** ("The pickers' filters and sort", under My Team),
through `hooks/useSelectorFilters.ts`, which only narrows what is drawn: the pick on a tile, a
step-up's slots, its stale picks and its default ten all read the full list. Rarity and stars are
fixed there, so neither is a filter. Aptitudes, growth and gold skills come from the PvP
catalogue, asked for when a picker opens; if it doesn't load, those filters aren't drawn. The
first order is newest on JP, what the cutoff reads, and each opening starts clean. On a phone the
step-up's ten slots scroll away with the list, and the filter bar stays under the header.
- **`timeline/AnniversaryEventStrip.tsx`** — the band that sits flush on top of a banner
  card when that banner is part of a campaign. It keeps only its **top** corners rounded
  and the caller squares the card's top corners (`rounded-t-none`, in `BannerWindowCard`) so
  the two read as one unit. Nothing inside the card moves; an unattached banner is unchanged.

Campaign chrome is keyed off the backend's `event_type` tag (`anniversary` / `new_year` /
`campaign`) in the strip and in the planner's and Timeline's bands, never off the name.

**Money goes through `formatUsd`** (`utils/formatCurrency.ts`), never a hand-rolled
`toLocaleString` at a call site — the same rule as `formatDate`. It is pinned to en-US /
USD deliberately: the stored prices are US store prices, and rendering them as €70 would
present a converted figure nobody computed.

## What survives a page change

Until a reload, on purpose: a reload is the quick way back to the defaults (the team, 2026-10-30).
`hooks/useRememberedOpen.ts` keeps panels open or closed: the Income panel, a row's odds and note
panels (per banner, in both layouts), a planner band's "Show N more", the marked umas' "Show N more umas"
(`useRememberedOpens`, for folds that come and go in one list), the projection settings, a
campaign card, and a few PvP guide panels. The team pickers keep their filters the same way. The
Encyclopedia's list filters are the exception: `hooks/useRememberedFilter.ts` keeps them in
`sessionStorage`, so they last as long as the tab, reloads included, with a copy in the address
(`hooks/useListAddress.ts`) so a list can be linked to.
`hooks/useScrollReset.ts` keeps each page's scroll: a link back to a page restores its place,
unless the link names something else on it (another event, `?focus=`), which starts fresh. A
restore retries for about a second and a half while the page lays out, and any reader input ends it.
The Income panel starts closed on a phone unless no rank is picked yet.

## Testing note

`Timeline.test.tsx` installs a fake `IntersectionObserver` via `vi.hoisted` — it has to
exist before the module is imported, since `Timeline` reads `typeof IntersectionObserver`
at module scope.

**Keep its fire-once-per-instance behaviour.** It models the real API (an observer reports
a *transition* into view, then stays silent) and is what makes the infinite-scroll stall
regression detectable.

### Every public route is prerendered, and sets its own `<head>` tags

`npm run build` does three things: the client build (`dist/`), a server build of
`src/entry-server.ts` (`dist-ssr/`, deleted afterwards), and `scripts/prerender.mjs`,
which renders every route in `src/prerenderRoutes.ts` to `dist/<route>/index.html` **and**
`dist/<route>.html` (static hosts disagree about which one a bare `/about` means; both
guarantees the prerendered document is what gets served — see `outputPathsFor`) with
that route's own `<title>`, description, canonical, `og:` and `twitter:` tags baked in.
The untouched template is kept as `dist/spa.html`, the App Platform catch-all for any
path without a document. A crawler or a link unfurler fetching `/faq` therefore gets the
FAQ's words and tags without running JavaScript — which is what the AdSense "low value
content" rejection of 2026-09-12 was about: the words existed, but every URL served the
same empty `#root`.

**Adding a public route** means five things here, and the build or a test fails on each one
you forget, plus one in the API that nothing checks (`visits.KNOWN_ROUTES`: miss it and the
route's landings count as "other"). The five: the page in `views/pages.ts` ("Each page is a
file of its own", below; `pages.test.tsx`); its `<Route>` in `App.tsx`;
`useDocumentMeta(title, description)` as the page's first statement (the prerender throws "No
page reported document meta"), or for an `/app/*` page an entry in `AppRouteMeta`'s `META`
(without one it reports the Calculator's, which `entryServer.test.tsx` catches); the
path in `PRERENDER_ROUTES`; and the URL in `public/sitemap.xml` (`sitemapRoutes.test.ts`
holds the two lists equal). Pass `null` as the title only for the homepage, which reads
as the site name rather than "Home | …".

**Render-time code must not touch the browser.** Everything outside the `/app` loading
gate renders in Node at build time: no `window`, `document`, `localStorage` or
`matchMedia` in a `useState` initialiser, a `useMemo`, or the render body. Read them in
an effect, or through `useSyncExternalStore` with a server snapshot, which is how
`ThemeProvider` (`services/themeStore.ts`) and `AuthProvider` do it. Inside the gate
(`ApplicationViews`) the planner components never render on the server, so their
`document.body` portals are fine. `entryServer.test.tsx` runs the render in the node
environment and is what catches a regression; `hydration.test.tsx` then hydrates that
markup with the client tree and fails on any recoverable hydration error.

`useDocumentMeta` serves both sides: during a server render it reports its values
through `HeadMetaContext` (which nothing provides in the browser), and in the browser
its effect writes the same values onto the live `<head>`, which is what keeps them right
across client-side navigation. `main.tsx` hydrates only when the document's
`data-prerendered` marker matches the current path (`hydrationTarget.ts`); the empty
shell, or a prerendered document served for a path it was not built for, is rendered
from scratch.

**Each page is a file of its own** (2026-12-30), so a first visit downloads the open page and
what it shares, not the whole site: the FAQ went from 752 kB of compressed code to 263, the
Calculator with its chart from 887 to 615.

- **`views/pages.ts` is the only place that names a page's module.** `App.tsx` and
  `ApplicationViews.tsx` import the pages from it. One plain import of a page anywhere the
  entry reaches puts it back in the file everyone downloads.
- **`lazyPage()` (`views/lazyPage.ts`), never `lazy()`, for a page.** React's own waits a moment
  on the first render even for code that is here, and hydration would then throw the built page
  away. The build calls `loadEveryPage()` before its first render; `main.tsx` waits for
  `firstPagesFor(path)`. A window over the page is `latePiece()`: it draws nothing until its code
  is here, and never takes the page down.
- **The document asks for its page's files at once** (`modulepreload` links, `injectPageFiles` in
  `scripts/prerender-html.mjs`), so they arrive beside the entry and not after it. The client build
  writes the list (`dist/page-files.json`, deleted by the prerender).
- **Opening the next page shows nothing in between.** One `<Suspense>` in `AppShell` stays up
  across every page, and the router moves in a transition, so the last page stays until the next
  is ready (after half a second with a line under the bar: "Loading indicator"). A `<Suspense>` per route
  would show its spinner on every move. `hooks/usePagesAhead.ts`
  fetches ahead: whatever a link points at, and the likely next pages while the reader is idle.
- **What pages share is gathered by `vite.chunks.ts`**, whose header says why Rollup needs telling.
  The build fails if two files need each other.
- **A page's stylesheet stays in `App.tsx`** with the rest, or it would land after the themes' and
  outrank them, and arrive late over a built page. Team Trials and Compare bring their own, as they
  did before.
- **A page whose file never comes** says so in its own place, with a Reload button
  (`PageErrorBoundary`); the bar and the other pages carry on.

The third argument, `noindex`, is for pages that are plumbing rather than content (`/login`,
`/auth/callback`, `/account` and `NotFound`) and for the `/app` pages `AppRouteMeta` lists (the
Collection, Team Trials, the Admin Panel, a shared plan, an Encyclopedia address with no page).
Those are not prerendered, and the tag is
the ONLY thing keeping them out of the index: `public/robots.txt` deliberately disallows
nothing, because a Disallow stops the crawl before the crawler can read the tag (that
is what earned the "Indexed, though blocked by robots.txt" warning on 2026-09-08). A
static host answers every unmatched path with the catch-all and a **200**, so for
`NotFound` the tag is load-bearing rather than tidiness.

**The Encyclopedia's detail pages are prerendered from the API, not from
`PRERENDER_ROUTES`** (`notes/encyclopedia-open-plan.md`, web #408 and PR 4). After the fixed
routes, `prerenderEncyclopedia` in `scripts/prerender.mjs` fetches `GET /encyclopedia/index`
from the API the bundle was built against, then each page's payload (two requests at a
time, three retries, then the build fails and the old site stays up), renders it through
`render(route, content, pageData)`, and writes `dist/<route>/index.html` with the payload
embedded as `#page-data` (`other_names` stripped: GameTora's names never reach page
source). `main.tsx` primes the query cache from that block before hydrating, marked stale so
the page refetches at once. It writes the **`dir` layout only**: on 2026-11-20 the live host
served the `spa.html` shell for `/index` and `/app/index`, whose files exist only as
`index.html`, so App Platform never appends `.html`, and a second copy of 3,000 files would
never be served. Then `dist/sitemap-encyclopedia.xml` lists exactly the documents written,
and `public/robots.txt` names it. `buildDetailPage` refuses a page with no `<h1>`, a title
without the page's name, or `noindex`. Sizes at the first full build (local data, 3,056
pages): 175 MB, 53 to 84 s, umas about 72 KB a document, cards 67 KB, skills 53 KB.
**Every web build therefore asks the live API for about 3,080 pages**: deploy the web
after the API is live and not at the 15:00 UTC peak (`/push-live`). A page added after
the last build has no document and no sitemap entry until the next one; its address
still works through the shell and is not `noindex`. `PRERENDER_CONTENT=snapshot` (CI)
renders the committed sample, `src/content/encyclopedia-sample.json`.

**One public route cannot be prerendered: a shared plan's link, `/app/<public_id>`.** The
id is per plan, so no build can list it. It rides the `spa.html` shell, reports
`noindex` through `AppRouteMeta` ("Shared plan"), stays out of `PRERENDER_ROUTES` and the
sitemap, and is counted in analytics as one bucket (`visits.SHARED_PLAN_ROUTE`) instead
of a `KNOWN_ROUTES` entry. `entryServer.test.tsx` pins the frame and the tag.

The canonical URL is built from `SITE_ORIGIN`, a **constant** in the hook, not from
`window.location.origin`. App Platform used to serve the same bundle on its generated
`*.ondigitalocean.app` hostname, which cannot be deleted, so a runtime origin made every
page served there declare *itself* canonical: two complete, equally authoritative copies
of the site competing. Since 2026-10-06 an ingress rule answers that hostname with a 301
to the real domain; the constant stays because it is what the prerendered pages embed.

The theme is applied before first paint by an inline script in `index.html`, not by
React: a prerendered page paints before the bundle arrives, and without the script a
saved theme would flash the default palette on every load. The script duplicates the
ids and storage keys from `themeStore.ts` by necessity; `themeScript.test.ts` fails when
they disagree.

`public/robots.txt`, `public/sitemap.xml`, `SITE_ORIGIN` and the `og:`/`twitter:` URLs
in `index.html` all carry the absolute domain and **do not survive a domain move** —
update them together.

### Site content: the pages the admin edits, and how they reach the prerender

The About page, the Legend Races and PvP guides pages' words and the FAQ are rows in the
API's admin (**Site content → Pages / FAQ**), served by `GET /site-content` as markdown. Nothing
about them lives in this repo except the plumbing, and the words are still in the
prerendered HTML: the prerender fetches the endpoint first and renders every route with
it. Terms and the Privacy Policy stay as components on purpose; they make claims the
code has to keep true.

Three sources feed one context, in this order:

1. **Build time.** `scripts/prerender.mjs` loads the content (from the API the bundle
   was built against, or `src/content/snapshot.json` under `PRERENDER_CONTENT=snapshot`)
   and passes it to `render(url, content)`. The render is **strict**: a page reading a
   row the content lacks throws, and the build fails rather than baking a loading state.
   `AppRouteMeta` reads the Legend Races and PvP guides rows `{ optional: true }` and falls
   back to the code's title and description, since the build that first ships a row runs
   against an API without it.
   As pages read, `buildSiteContentValue`'s reporter records which keys they touched
   (`page:about`, `faq`), the same trick `HeadMetaContext` uses for the head tags, and
   `selectEmbedded` cuts the response down to those. The About document carries the About
   row, the homepage and `/faq` carry the FAQ, `/terms` carries `{}`. The homepage also
   reads `latestVideo()` (key `latest_video`: the channel's newest video, read by the API from
   YouTube, never strict, `null` in the snapshot), so its iframe hydrates with the video it
   was built with and falls back to a fixed one when there is none. `changelogDate()`, the date on
   its Changelog tile, is the opposite: `null` in a build and never embedded, because "Updated 2
   days ago" is read off the visitor's clock.
2. **The embedded block.** `injectContent` writes that subset into each document as
   `<script id="site-content" type="application/json">`, with every `<` as `\u003c` so
   an answer containing `</script>` cannot end it. `main.tsx` reads it back and hands it
   to `SiteContentProvider` as `initial`, so the first client render reads the same rows
   the build did and hydration is byte-identical. `hydration.test.tsx` hydrates from
   `rendered.content`, not the whole snapshot, which is what proves the subset is enough.
3. **The runtime fetch.** From an effect, never during render, the provider fetches
   `/site-content` once. It fills in what the document did not embed (a client-side
   navigation to `/about` from the homepage) and revalidates what it did, so an admin
   edit shows on the next page load rather than the next rebuild. Unchanged content is
   dropped before it reaches state (`sameContent`), so nothing re-renders for nothing.

Pages read `useSiteContent().page(slug)` / `.faq()`, and `null` is the loading state:
`<OguriLoading in="page">` shows until the fetch lands. A page must still call `useDocumentMeta`
first and unconditionally, with a fallback title for that state; the fallback is never
what a prerendered load sees, because the row is always present there. `MarkdownContent`
is the one renderer for all of it, and it turns a site-relative href into a router
`<Link>` so `[FAQ](/faq#anchor)` typed in the admin navigates client-side. It relies on
react-markdown's default of not rendering raw HTML; do not add `rehype-raw`.

Each FAQ question has a **Copy link** pill beside it (`CopyQuestionLink` in `Faq.tsx`) that
copies `/help/<slug>` (`faqQuestionLinkPath`), never `/faq#<slug>`: a `#fragment` never
reaches a server, so every `/faq#…` link unfurls in Discord as the whole FAQ. The API serves
`/help/<slug>` with the question and the start of its answer (backend
`views/faq_share.py`) and sends people on to `/faq#<slug>`, where the effect above scrolls
to it. Not `/faq/<slug>`: App Platform's ingress matches prefixes only, so a `/faq` rule
would take this page too. Built in the click handler, as every share link is.

The "Last updated" line formats `updated_at.slice(0, 10)`, the date half only. The build
renders in UTC and the browser in local time, and an instant near midnight would
otherwise format to different days on the two sides of hydration.

## Notes with formatting (`utils/playerNote.ts`, `components/notes/`)

A player's note on a planned banner or a campaign takes `**bold**`, `*italic*`, `==red==`,
`[[Skill]]` and `((Uma))`. The box shows what was typed; `PlayerNote` draws it, in the box's
Preview, on the Selectors card and its picture, on an opened Library post and on a shared plan.

- **Never markdown.** Notes were plain text for a year first, and markdown would redraw the old
  ones (a line over "=====" becomes a heading, "- " a bullet, line breaks vanish). `splitPlayerNote`
  is the guide's one-line parser (`TOKEN`, `remarkHighlight.ts`) plus bold and italic, and it is
  strict: marks hug their words, and a star after a digit or a Latin letter opens nothing
  ("3*SR"). `playerNote.test.ts` lists the old notes that must not change.
- **A player wrote it and others read it.** Only text nodes and the guide's own chip and face:
  no HTML, link or picture can come from a note.
- **The catalogue waits for a mention.** The Calculator doesn't load it (`PAGES_WITHOUT_CARDS`),
  so `NoteMentions` asks for it only when a note on show names somebody, and the box only once a
  name is being typed. A skill it doesn't have (evolved, or not on Global yet) is looked up in the
  full list (`GET /skills`), fetched only when a note names one.
- **A skill in a note opens the whole card** (`SkillMention`'s `fullCard`, the Encyclopedia's
  `SkillPageCard`), for everyone. Never the short one built from the catalogue. A guide's own
  chips draw the same card from the guide itself, which carries every fact on it.
- **The list of names takes its own space (`inFlow`) in a card that clips**, the phone's banner card
  and a campaign's card. Floating there, it is cut off, and showing it slides the card's insides up.
- **A name nobody knows is plain text**: a skill's bare name, an uma's as typed, brackets and all.
- **Where a note is drawn plain** (the row button's tooltip, the picture's line count) it goes
  through `plainPlayerNote`, never raw. The API does the same for a shared link's preview.

## Changelog page (`components/info/Changelog.tsx`, `/changelog`)

An entry is free text, drawn by `ChangelogNotes.tsx`: headings by part of the site, and a
line's details indented under it. The API refuses anything outside that small slice of
Markdown (`backend/docs/data-model.md`), so the page, Discord and the admin agree. An entry
from before 2026-12-31 has `notes: ""` and keeps its Added / Fixed / Changed lines, their
labels in one shared column (a subgrid) so the words share an edge in every theme.

- **A link to one entry** is `/changelog#<anchor>`. The API picks the anchor (the version, or
  the key or id of an entry without one); the page only looks it up, opens that entry and goes
  to it. The bell and the Discord post link the same way.
- **New** marks what came out since this browser's last visit, and those entries are open
  (`utils/changelogSeen.ts`, the newest id seen, in localStorage). A first visit marks nothing.
  It is worked out as the entries land and set in the same update, so no tag appears late and
  the prerendered page never reads storage.

## Shared plans: the old share links and their landing card

**Since 2026-12-01 sharing a plan is a Library post at a level** (Only me, Anyone with the
link, In the Library; `notes/pull-plan-database-plan-3.md`), made from "Share or post this
plan" (see "Community plans" below). This section is the OLDER share link, `Plan.is_shared`:
about a thousand are still out there and keep working, no new ones are made (the API refuses
turning one on and Reset link), and their owners can turn them off. Anyone with an old link
takes a copy. Nobody opens somebody else's plan, so there is no read-only calculator.
Provider side: `state-and-guest-mode.md` ("Copying a shared plan").

**The old link's face** (`PlanSwitcher`, face `share`), behind "Old share link" in the plan
menu, shown only while the plan's link is on: the link in a read-only box with Copy, the copy
count, and "Turn off", which closes back to the menu. The options a copy carries
(`share_stats`, `share_notes`) stay as the owner set them and are no longer shown. The link is
built from `window.location.origin` at click time (a dev server's link points at the dev
server), never `SITE_ORIGIN`. Its path is `/plan/<id>` (`sharedPlanLinkPath`), not
`/app/<id>`: the API serves `/plan` with a link preview of the plan (backend
`views/plan_share.py`) and redirects to the card. The dev server has no ingress, so
`vite.config.ts` redirects `/plan/<id>` to `/app/<id>` itself.

**The landing card** (`components/shared-plan/SharedPlanLanding.tsx`, at `/app/<id>`):

- Routing. `ApplicationViews` has a `:publicId` route beside the tabs' layout route. The
  tabs' static paths outrank it, so `/app/timeline` (eight letters, the shape of an id)
  never reaches it. `isPublicId()` (`utils/appRoutes.ts`) is the only place that decides
  what an id looks like: an id gets the card inside `AppShell` (navbar, loading gate,
  footer); anything else gets `NotFound`, like any other `/app/*` typo. The card is keyed
  on the id, so a different link is a fresh card.
- Inside the loading gate on purpose. The summary is catalogue ids; the card resolves them
  against the catalogue the app already holds and narrows with `plannedBannerTarget()`,
  then draws each banner the way a planner row does (two thumbnails, the name, the kind).
  The thumbnails sit in a fixed slot sized for two 48px tiles (the phone card's height):
  `.thumb-banner` is 56px at natural width, and two square uma icons overflowed a narrower
  slot into the names (2026-10-12).
  A banner that has left the catalogue is left off the list; the count still says how many
  rows the plan holds.
- KEEP IT SHORT (owner, 2026-10-12: the first draft explained too much). A heading, a
  link to the Pull Plan Library, the controls (above the banners, since a long plan pushed them
  off the screen), ONE info line ("5 banners · 230 pulls · Updated <formatDate> · Copied N
  times · Includes their notes"), the banners. Each banner shows its pulls (or steps)
  and, under `share_notes`, the owner's note (owner, 2026-10-30): the rows a guest copy takes, one
  serializer, so the card gives away nothing the link didn't. "Your max" runs the projection on
  those rows with the VIEWER'S resources, so it's what they'd see after copying.
- Signed in: a name field prefilled "Copied plan", "Copy to my plans", greyed when
  the account has no room, with `PlansFullText` and their plans listed, each with a delete that asks
  once (`MakeRoom`; `state-and-guest-mode.md`, "How many plans"). The owner opening their own link sees "This is your plan. Open it". "Includes
  their resources" is stated, since an account copy takes them.
- Guest: "Copy to this device", and a confirm step first when the device plan holds
  something the copy would replace. When the owner shared their resources, a box "Use
  their resources instead of mine" (carats, tickets, ranks and planned purchases) is
  offered, OFF until the guest ticks it: their device holds one set, so the owner's replace
  theirs only by their choice.
- On success it navigates to `/app`; the provider toasts. A wrong link or a plan whose
  sharing is off reads "This plan isn't shared, or the link is wrong." with a way back.

## Community plans (`components/community-plans/`, `/app/plans`)

Pull plans players have posted (`notes/pull-plan-database-plan.md`, Design 6 to 8; the
canvas shots are in `notes/pull-plan-database/`). **Players see it as the Pull Plan
Library** (renamed 2026-11-24, `notes/pull-plan-database-plan-2.md`): every visible string
says that, while the folder, the components, the comments and `/app/plans` keep "Community
plans" as the internal name. Site search still finds it by "community plans". Open to
everyone, prerendered and indexed since 2026-11-30 (PR 5 of the plan).
Its own chunk (`loadCommunityPlans.ts`). The Calculator tab stays lit on it (`Navbar`).

- **A list, and a page per plan** (`/app/plans/<public_id>`, `PlanPostPage`; owner,
  2026-12-29, `notes/library-pages-plan.md`, replacing posts that opened inside the list). The
  heading with "Post a plan" and the way to saved posts; the sort bar (Top for Today / This
  week / This month / All time, and New) with the count; the filter sidebar (`PlanFilters`, a
  17rem column from `lg`, a sheet on `GalleryModal` below) beside the list.
- **Yearly spend is the number its author typed** (`utils/spendRange.ts`,
  `notes/yearly-spend-plan.md`), never worked out. It is the row's first chip ("$120 a year"; $0
  is an amount, no amount draws nothing) and a box in the post dialog and in Edit (`SpendInput.tsx`), with no
  button of its own on the open post. The filter is `SpendRange.tsx`: two native range inputs over
  one track, moving by the API's stops, not by dollars. The list is asked for once the thumb
  rests. No slider while no listed plan has an amount. A plan with none is left out as soon
  as either thumb moves.
- **One grid for every row** (`PLAN_ROW_GRID` in `PlanFeedRow.tsx`), shaped by the LIST's
  width (`@container/plans`), never the window's: wide adds the four lead banners' pictures,
  medium drops them, narrow folds the numbers into one line under the poster. The heading
  line (`PlanFeedHeading`) sits on the same grid.
- **The row's title is a real `<Link>` stretched over the row**, so a middle click or "open in
  new tab" works; the vote control and the poster's name sit above it (`z-[2]`) and keep their
  own clicks.
- **Back returns to the same list, rows and place.** The sort and filters are in the address.
  How many rows were loaded is on the history entry (`location.state`, `listState` / `rowsIn` in
  `utils/planFeedView.ts`), so it lasts through a reload and dies with the tab. `usePlanFeed`'s
  `returning` draws the cached list without asking again (a new answer could reorder it under the
  reader), and `useScrollReset` puts the scroll back; focus goes to the row that was opened. A row's
  link carries `fromLibrary`, so "Back to the Library" is the browser's own Back when the list
  is behind the page, and a plain link to `/app/plans` when the plan was opened by its link.
- **A plan's page** is the way back, the heading (vote, title, poster, tags) and `PlanPostBody`.
  The feed's copy of the post never stands in for it. "This plan isn't up any more." for a 404, a
  "Try again" for any other failure. Not prerendered, and `noindex` (the id is per post, and a
  link-only plan opens here too); the tab's title is the plan's. The Calculator place stays lit
  (`isCalculatorPlace`) without the Calculator's screen bar, like an Encyclopedia page.
  `/app/plans?post=<id>` is the older address and moves on to the page, a `comment` with it.
- **Web and API can be a release apart.** `dist/version.json` says `plan_pages`, and the API's
  `/post/<id>` page reads it to pick the new address or the older one.
- **The address holds the view**: `sort`, `window`, `range`, `strategy`, `spend_min`,
  `spend_max`, `sweat` and `sticker` (`utils/planFeedView.ts`, defaults left out). The view is
  remembered per device in an EFFECT (render never reads `localStorage`: the page is
  prerendered).
- **The rows are the share card's** (`shared-plan/PlanRows.tsx`, lifted from
  `SharedPlanLanding`), with an optional per-row `action`: "Add to my plan", through
  `hooks/useStageBanner.ts` (the Timeline's staging path). "Already staged" and "Already
  in calculator" by the Timeline's rules; an ended banner has no button.
- **An opened plan is read off videos** (the team, 2026-12-30): notes and About are 16px, never
  smaller than the PvP guide's words, with no cap on the line. The row's button sits under its
  figures so the note gets the width, and the columns follow the LIST's width (`@container`),
  not the window's, so zooming in moves the note under the row instead of squeezing it.
- **A post's selectors and packs sit under their campaign's own line, among the rows**
  (`notes/selectors-sharing-plan.md`). `utils/postedCampaigns.ts` sorts the post's ids under
  the campaigns, skipping any the catalogue doesn't hold; `PlanRows` takes the result as
  `campaigns` and `shared-plan/PostedCampaign.tsx` draws the line and what is under it. The
  lines come from `buildPlannerRows`' `ownLines`, which the planner never passes: such a
  campaign always has a line, above the first row or below the last if that is its date, it
  ends its band, and a scenario that starts with it shares the line (one name when they are
  named alike). The tiles and the step-up picks are the share picture's (`selectors/SelectorTile.tsx`,
  cards from `hooks/useSelectorCards.ts`): `onPage` lets them shrink on a phone, wrap and link to
  the Encyclopedia, and without it nothing in the picture may change. Never a dollar total.
- **The posted income** (`PostedIncome.tsx`) runs `useAverageMonthlyIncome` on the posted
  fields over the viewer's block (only to fill the shape: every field the engine reads is
  posted) with the FULL ledger, so it shows what the author's own tiles showed. Ranks and
  settings as chips.
- **What the author held** (`PostedResources.tsx`, above the income) shows only when they ticked
  that box: "Resources when this was posted", one tile per balance above zero with the
  Calculator's item icon and name (`utils/postedResources.ts`), five across like the income
  tiles, no total. It is for reading only: no engine, "Your max" or copy takes it.
- **Gallery rules hold**: the supporter look from `gallery_style` alone, `GalleryVote`
  (up and down, decision 9), `GalleryComments` on `postThread`, `ReportDialog` with
  `what="plan"`, the `/post/<id>` share link. Feed data goes through `galleryQueries.ts`
  (`usePlanFeed` under the same `["gallery", "feed"]` prefix, so `patchPost` reaches it).
- Narrow a post with `isPlanPost()` / `isTeamPost()` (`utils/galleryPost.ts`), never by
  its keys: Your Posts and the profile card hold both kinds.
- **The way in is the Calculator screen's bar** (owner, 2026-11-24, replacing decisions 1
  and 11's Plans bar button): see "Screen bars" above. "Share or post this plan" in the plan
  menu carries the post's level ("By link", "Only me", "In the Library", from
  `post_visibility`; "Posted" on an API that sends no level), and is hidden on an API without
  `post_public_id`.
- **Three levels** (`notes/pull-plan-database-plan-3.md`, owner 2026-12-01). `PostPlanDialog`
  opens on "Who can see it" (bare labels, `utils/planPostLevel.ts`), one line under it only
  when the name shows, the agree box only then too, a title only for the Library (an untitled
  post reads "Pull plan, N banners"; `untitled` starts the author's box empty), and a posted
  link shows its link with Copy link. A new plan starts on "Anyone with the link". The level
  is sent on every save. **The choice is offered only when the plan carries
  `post_visibility`** (null counts; an absent key is an API from before the levels, where a
  link pick would land in the Library). The author's own post, open and on Your Posts,
  has `PostLevelControl`: a native select whose text IS the level (no sentence beside it),
  through `useSetPostLevel`, which drops a post leaving the Library from every cached feed. The page's heading has "Post a plan" (the open plan) and no "My plans":
  the bar is the way back. The share card links "Browse the Pull Plan Library" for
  everyone.
- **A plan may have several posts** (owner, 2026-11-24, api `0145`). `post_public_id` is the
  plan's NEWEST post. The dialog asks on a posted plan: "Update my post" (the default; keeps
  the link, comments and votes, and offers "Take it down") or "Post it as a new plan"
  (`as_new: true`, within 5 posts in the Library and 10 at all levels).
- **Editing a post** (the Edit button on your own open post, `can_edit`). `PostPlanDialog` with
  `edit`: the same form, saved by `editPlanPost` (a PATCH of the words, picks and level), so the
  posted banners and notes stay. "Bring in the latest banners" turns the save into `postPlan`'s
  update, and is there only when the post is a plan's newest.
- **An update's "Also show" boxes start ticked for what the post shows now**, and no other (owner,
  2026-12-27: unticked, notes and income dropped off without a word). They come from the post's
  `has_*` flags as read for that opening (`usePlanPost` with `fresh`), never from a cached copy, which
  could tick a part another device took off; a failed read ticks nothing. Untick one and "On your post now" appears beside
  it, because it leaves the post. A new post, "Post it as a new plan" included, starts with none.
- **Posting** (`PostPlanDialog`, the `PublishDialog` pattern on `GalleryModal`): title,
  About, the four optional picks worded by the feed's `filters` (one is the sticker, what the
  post is for: `PlanSticker.tsx`, `notes/plan-post-stickers-plan.md`), the range shown never
  asked, "Include my selectors and packs" (only with something planned in a campaign that
  hasn't ended, and an API that sends `has_purchases`), "Include my notes", "Include my
  income" and "Include my current resources" (only with a balance above zero, and an API that
  sends `has_resources`), all unticked on a new post, the agree box,
  and on a posted plan "Update post" and "Take it down". It sends through the provider's
  `postPlan`, which saves a pending edit first (the post copies the SAVED rows); a refusal
  shows inline beside the field it names (`notes` beside its box). A campaign's note goes only
  with both the selectors and the notes box ticked, and the notes box's label then says so.

## The update notice: stale tabs are told a newer build is live

The site is a single-page app, so an open tab never reloads itself. A deploy changes
nothing for a tab opened before it, and that tab keeps running the old bundle against the
new API for as long as it stays open. The update notice is how such a tab finds out.

**The mechanism.** `vite.config.ts` stamps every build with an id (`BUILD_ID` env var,
else the git commit, else a timestamp; it only has to differ between deploys). The id is
compiled into the bundle as `__BUILD_ID__` (declared in `src/buildId.d.ts`) and the client
build emits the same value as `dist/version.json`. `services/updateWatch.ts` polls that
file every ten minutes while the tab is visible, and again the moment a hidden tab comes
back to the foreground. A different id means a newer build is live, and
`hooks/useUpdateNotifier.ts`, mounted once in `App.tsx`, shows a persistent Sonner toast
with a Refresh action.

Rules that follow from it:

- **It never reloads on its own.** The planner auto-saves, and a reload forced mid-save
  could drop a row. The toast is the whole intervention; the refresh is the person's.
- **A bad answer is never an update.** The App Platform catch-all serves a missing
  `/version.json` as `spa.html` with a 200, so a response that is not JSON, or has no
  non-empty `build` string, is ignored. `updateWatch.test.ts` pins this.
- **The request cache-busts with a query string.** The static site sits behind a CDN that
  keys its cache on the full URL, so `?t=<now>` reaches origin. The HTML itself carries
  `s-maxage=86400`; App Platform purges the edge on deploy, which is what makes the
  Refresh button land on the new build rather than the cached old one. An edge location can
  still end up with an old page (2026-12-30): development.md, "Pages from an older release".
- **The dev server answers `/version.json` itself**, with the same id the dev bundle
  carries, so `npm run dev` and `npm run dev:live` never show the toast. To see it locally,
  change the `build` value the middleware returns, or test through `startUpdateWatch` with
  an injected fetch as the test file does.

## Admin Mode (`components/admin/`)

Staff editing the site from the site (`notes/admin-mode-plan.md`; its look since the overhaul:
`notes/admin-overhaul-plan.md`; the API is the backend's `/site-admin/`, `api-reference.md`
"Admin Mode").

- **Two switches, one store** (`services/adminModeStore.ts`, `useSyncExternalStore`, server
  snapshot off for both): **Admin Mode**, the menu's row (`SiteMenu`, shown only when
  `account.site_admin.on`), and **Admin View**, the navbar's button (`navbar/AdminViewButton.tsx`,
  filled in the brand colour while on). The view needs the mode; turning the mode off turns
  the view off; losing the token (sign-out, a 401, another tab) clears both
  (`AuthProvider`).
- **The authenticator code** (`services/adminUnlock.ts`, `AdminCodeDialog.tsx`,
  `notes/admin-mode-code-plan.md`), once every 14 days in a browser, where the API asks for it
  (`account.site_admin.code`; absent or `"off"`, none of this runs and no header is sent).
  Switching Admin Mode on asks first and stays off until a code is right. Every
  `/site-admin/` call goes through `siteAdminFetch`, uploads included, which sends the string the
  server gave as `X-Admin-Unlock`. A call refused with `code_required` waits for the one dialog
  and is sent again as it was, so a save finishes by itself and a form keeps its edits on Cancel.
  A new call picks its `ask`: a write always opens the dialog, a read only in Admin View or
  on the panel and not again after a Cancel (then "Enter code" shows on the bar or the panel), and
  what runs while someone types (`"never"`) not at all. After a right code only the refused reads
  are read again (`AdminMount`); never `refresh()` the account for it, which unmounts the panel. The
  string is forgotten when the mode goes off or the sign-in changes.
- **Where it mounts**: `components/admin/AdminMount.tsx` at the app root (`App.tsx`),
  beside the routes, because the info pages and the Encyclopedia's detail pages are outside
  `/app`'s gate and editable too. It draws nothing unless the account is a site admin AND
  the mode is on; only then is the admin chunk (`AdminChrome`: the click layer, the bar,
  the editor window, the command bar) fetched. A build-time render and a hydration draw none of it.
- **Marking a record**: one line on the element that draws it,
  `{...useAdminTarget("bannertimeline", id)}` (`hooks/useAdminTarget.ts`). With Admin View
  off it returns nothing, so the markup is unchanged byte for byte; on, `data-admin` and a
  `tabIndex`. `{ off: true }` for a picker's tiles. The resource word is the backend's
  (the model name in lower case).
- **The click layer** (`AdminLayer.tsx`): `data-admin-view` on `<html>` (the mark rules in
  `components/admin/admin.css`, "ADMIN VIEW": outlines take no space), and capture-phase
  click and Enter listeners: the innermost `[data-admin]` wins and the click goes no further;
  Alt-click goes through; nothing inside `[data-admin-chrome]` (the bar, the editor, the
  figures, the navbar button) is a target. The selection is `adminSelection.ts`. **The marks
  are quiet**: a thin outline at rest, a floating label naming the record under the pointer
  ("Uma banner", and the E key), and "Editing" on the open one. The labels are two fixed
  elements on `<body>`, never pseudo-elements in the page.
- **The admin bar** (`AdminBar.tsx`, `.admin-bar` in `admin.css`): one bar along the bottom
  while Admin View is on. It floats and never pushes the page. A page's tools join it through
  `useAdminTools(owner, tools)` (`adminTools.ts`): a tool that names the table it adds to
  (`adds`) is listed under Add (hidden from an account that may not add there), every other
  under Tools, where a tool with an `on` is a switch, ticked while it is on and last in the
  list (the command bar says On or Off beside it). Then On this page (every kind of record the page draws, counted from the
  page's own marks, `adminTargets.pageKinds`; a row opens the first of its kind), Needs
  attention (this page's, `pageAttention.ts`), Changes (the tray) with its Publish, Figures,
  X-ray, Find (the command bar), Panel and the close. While tiles are picked the middle is the
  edit-many controls. It sheds in three tiers as the window narrows (measured with
  everything in it: 1,428px whole; the list arrows and key caps go at 1480, the long words at
  1320, every word at 960, each button keeping its icon, count and title) and is a five-item
  strip on a phone, each list a sheet. A
  "Live site" chip under `npm run dev:live`, since edits there are production's.
- **The editor window** (`EditorCard.tsx`, `.admin-editor`): a window down one side, from
  under the navbar to above the bar, opened on the side away from the click and swapped with
  one button (remembered per device). It floats; it is never a column. The form inside is
  `RecordForm variant="window"`: tabs (Details, each inline, each Django fieldset marked
  `site-tab`, History), a foot row with Save (and, after a save, Undo beside "Saved": Ctrl+Z
  when that save is still the tab's last write, else that save's own trail row reverted),
  and a More menu (the panel page, the Django
  admin, Delete). The whole screen on a phone.
- **The Admin Panel** is a place (`navPlaces.ts`, `gate: "admin"`), on the desktop bar only;
  on a phone it is a menu row and the bar's Panel item (the phone row stays at five
  named places). `/app/admin/*`, lazy, outside the loading gate (`ungated`), `noindex`
  (`AppRouteMeta`), never prerendered, not in the sitemap or `visits.KNOWN_ROUTES`. Its pages
  are the screen header's tabs, one per `site_admin.pages` (Today, Schedule, Library, Lab,
  History, and People once release 3 opens it; words, icons and addresses in `panelPages.ts`). The
  addresses under a page keep the API's sections (`/app/admin/<section>/<resource>`).
- **A staff account's browser loads no ad script.** `services/staffMarker.ts` is written by
  `AuthProvider` from `site_admin.on` (never from the switch: the token is there either
  way), and `index.html` reads it, with the token, before Raptive's head tag and its two
  recovery scripts run (`window.__umaStaff`). The load that first sets it reloads once.
  `adminMode.test.tsx` pins the key and the guards.
- **One colour, and the admin's own roles**: `--color-admin` (`index.css`, deeper on the light
  themes) is the admin's accent and nothing else on the site uses it. Every admin surface is
  drawn from the `--admin-*` roles in `admin.css` (ink, lines, card, well, face, tint, good,
  warn, bad), set once per theme family, so a part never names a colour. **`admin.css` is
  unlayered and imported only by the lazy admin chunks**: its classes outweigh Tailwind's
  layered utilities, so an element that also needs a `hover:` colour takes a utility that
  reads a role (`text-(--admin-ink-2)`), never an `.admin-ink*` class. The parts
  (`.admin-btn` and its variants, `.admin-field`, `.admin-card`, `.admin-well`, `.admin-chip`,
  `.admin-count`, `.admin-kbd`) have their class strings in `form/adminStyles.ts`, and all of
  them are on one page at `/app/admin/parts`.
- **The panel's pages** (`components/admin/panel/`): **Today** (`StartsSoon` as "Up next": a
  banner running or starting within 14 days and whether its dates, picture and purpose lines
  are ready; `AttentionList` in the API's two urgency groups; the latest changes; the bot's
  posts; one New menu). **Schedule** (the board, below). **Library** (`LibraryLayout`: the
  tables in the API's groups down a rail with their counts; `LibraryTable`: the Django admin's
  own list, its search, filters, sort and pages in the address, a picture column, a Columns
  list that hides columns per table on the device (never the name, which is the row's link),
  and a grid for the pictured tables drawn with `FramedUma`/`FramedCard`; `RecordPage`: the form beside
  an "On the Timeline" card that shows unsaved values, and the record's last changes).
  **Lab** (its own bullets, below).
  **History** (`ChangeList`: a row a change with each field's old and new value and Undo,
  under a heading a day, filtered by `q`, `days`, `by` and `source` in the address; the Django
  admin's security links; the keys).
- **The form is drawn from the record's schema** (`components/admin/form/`): `FieldInput`
  per field type (a date-and-time in UTC, saying so; a picture picked from the library or
  uploaded straight into it, the edit holding its key; a foreign key through `RecordPicker`),
  `InlineRows` per inline. The changes live in a `draft` (`draft.ts`, pure and tested): only
  what differs, and the save body is only that, with the version it was read at.
- **Source links** (`form/SourceLinks.tsx`): a window's, CM's or LoH's `sources` are buttons
  above its form, each in a new tab, http(s) only; a `links` field is label and address rows
  (a blank row is never sent). The Library's "Open all sources" lists the links of the rows
  in view in one dialog, since a browser blocks one click that opens many tabs.
- **Keys** (`adminKeys.ts`, one test of whether a press is Admin Mode's: never while typing,
  in a dialog or composing): E opens the target under the pointer, J/K step to the next or
  previous record of the open kind on the page (`adminTargets.ts`; on the panel's record
  page, through the Library rows it was opened from, a snapshot in the link's state), Escape
  closes the card, Ctrl+Z / Cmd+Z undoes **this tab's last write** (`services/adminUndo.ts`:
  every write is noted in `siteAdminQueries.ts`; a batch is undone as one; a
  delete, a list action or a History Undo is a blocker with its reason, so the key never reaches
  past it; a save's own trail row comes back as `saved_change`).
- **Unsaved edits ask first in ONE place**: the card registers `registerEditorGuard` with the
  selection store, and every change of selection (click, keys, tools, close, the view or
  mode switched off) goes through `confirmLeaveEditor()`. A form adopts a newer copy of its
  record only when it holds no edits.
- **Needs attention** (PR 10; the checks are the API's `site_admin/attention.py`): Today's list
  (`panel/AttentionList.tsx`: each check links to the Library as `?attention=<key>`, a chip
  there names it; missing game-file cards open a prefilled add, `?game_id=&name=` on the
  record page's `/new`), "Show dismissed" with Undo, the bot's next posts (`panel/BotPreview.tsx`),
  a record's own issues with "Mark as fine" above its form (`form/RecordAttention.tsx`), and the
  bar's "Needs attention" (`OnThisPage.tsx`, read from the page when the list opens). Marking
  fine and its Undo are writes noted for Ctrl+Z as blockers.
- **See it before you save** (PR 13): an open form publishes its unsaved, previewable values
  (`form/previewValues.ts`; never a date, an offset or a link) to `services/adminPreviewStore.ts`,
  and `CalculatorProvider` hands out its public slices with them laid over
  (`utils/adminPreviewOverlay.ts`), in one memo, only with Admin View on. The stored state is
  never touched, so the autosave can't be armed (`calculatorProviderPlans.test.tsx` holds it).
  Previewed targets wear "Not saved" (`data-admin-preview`). The Encyclopedia and PvP pages,
  which read their own queries, show the saved values until Save.
- **Where a number comes from** (PR 16): in Admin View a planner row is `trace:<row index>`;
  `carat-calculator/TraceBridge.tsx` (inside the calculator's provider) builds the row's
  breakdown from the same engine (`createIncomeProjection(...).incomeBreakdownTo(end)`) into
  `admin/traceStore.ts`, and the card draws `TraceCard`: recurring parts and dated parts with
  their ledger entries, each opening its record. `incomeTo` reads the same per-part values in
  the same order, so no number changed (`incomeBreakdown.test.tsx`). A recurring part shows its
  working ("24 days × 96.43 carats, rounded up to 2,320", `utils/incomeWorking.ts`), built
  from the count functions `utils/cumulativeIncome.ts` sums with (`spanDays`,
  `teamTrialsWeeks`, ...) and kept only when it adds up to the part exactly.
- **Drafts from the game files** (PR 15): an editor opens with a seed (`adminSelection.EditorSeed`:
  fields, new inline rows, a note), which is only ever an unsaved draft. The Timeline's "Add a
  banner from the game files" (`tools/GameFilesTool.tsx`) drafts a window from an unmatched
  support gacha; a new CM or LoH fills its course and conditions once its number is in
  (`form/RaceFill.tsx`, empty fields only); "Fill the dates" seeds the Global dates the files
  already have. Only what a file states; the editor saves.
- **The changes tray** (PR 14, `services/adminTray.ts`, `ChangesTray.tsx` in the bar's Changes list): "Add
  to changes" (content tables only, read from the cached schema's `tier`) sets an edit aside
  with its version, draft and previews; it is kept in `localStorage` per account handle, shown
  "Not saved" through the preview overlay, and reopening the record starts from it. "Publish
  all" and the bar's own Publish are one send (`publishTray.ts`): one `/batch`; a 409 marks the
  moved record, writes nothing and opens the list. "Drop all" empties it on a second press.
  Sign-out asks first.
- **The command bar** (PR 12, `CommandBar.tsx`): Ctrl+K / Cmd+K while Admin Mode is on, caught
  in the capture phase so the site search's own Ctrl+K stays shut (its navbar button still
  works), or the bar's Find. Before a letter: the page's first tools, the records this account
  changed lately (the trail's own rows, `is_you`) and the panel's pages. Typed: tools and
  pages by name, then records by each table's own Django admin search, a heading a table, a
  banner's picture beside its name (an uma or card row shows its table's icon: they are drawn
  framed or not at all). Enter opens here, Ctrl+Enter on the record's panel page.
- **JP dates** (`adminJpDates.ts`, `AdminJpDates.tsx`, `JpDatesLine.tsx`): a switch under Tools
  on the Timeline, off by default, kept on the device (`uma-planner-admin-jp-dates`). On, each
  banner, Champions Meeting and League of Heroes shows its JP start and end: beside the dates on
  a full card, under them on a compact row. A card whose banners ran apart on JP (the launch
  card) says it once per banner. It is the one thing Admin View draws INSIDE a card, since a
  fixed layer trails the page on a fast scroll. The cards hold only an empty spot
  (`timeline/JpDates.tsx`) that draws whatever `services/jpDatesSlot.ts` holds, and the lazy
  chunk puts the drawing there, so a player downloads neither the words nor the styles and the
  off page has the same elements as before. From `xl` a full card keeps its
  height unless its header has no room left (a long name beside several pills) or it says them
  per banner; below `xl` a card grows by a line. A compact row grows on a phone, and on a
  computer only when a campaign's name is over its dates too. `holdPlace.ts` keeps the reader's
  row still when the switch turns. The
  day is `formatJpDay` ("Dates", above).
- **Figures on the page** (`adminFigures.ts`, `FiguresLayer.tsx`): the bar's Figures switch,
  off by default and remembered. On, a dot on each record a needs-attention check names and
  "Planned by N" under each uma and support banner (the Django admin list's own column, asked
  for the ids on the page, `fetchPlannedBy`). One fixed layer of the admin's own elements on
  `<body>`, placed from each target's box and shown only where the record itself is on show
  (`elementsFromPoint`): no markup in the page, so the geometry checks are the same with it
  on. Nothing is asked for while it is off. Not on a phone: the strip has no room for the switch.
- **Edit many** (PR 12, `form/BulkBar.tsx`): ticked Library rows, or tiles Shift-clicked in
  Admin View (`adminPicks.ts`, marked `data-admin-picked`), get one field set (the schema's
  `bulk`, previewed first) or a list action. A set-field is one batch: History shows it as
  one entry with one "Undo all", and Ctrl+Z undoes it as one.
- **The schedule board** (PR 11, `panel/ScheduleBoard.tsx` at `/app/admin/content/schedule`,
  layout pure in `panel/scheduleLayout.ts`): windows, CMs and LoHs from the calculator's own
  catalogue on first-fit lanes, Global or JP, three months at a time; a picked predicted row's
  offset is stepped and the impact answer drawn under each row that moves before one save.
  No dragging. A month list on a phone. Today's "Up next" reads the same catalogue. Bars are
  38px with the window's art, name and dates as each has room (container queries), striped
  when the dates are estimated.
- **Changing data in the Lab** (PR 9, `notes/data-lab-plan.md`): the Sheet takes typing, a
  paste from Google Sheets, Fill down and Find and replace, and every one of them ends in
  `parseCell` (`lab/cellParse.ts`, the inverse of `cellText`), which answers a value in the
  snapshot's own shape and never guesses (no invented time, no name that is not exactly one
  row). A changed cell is NOT saved: it waits in `services/labChanges.ts` (per account, on
  the device, a store of its own beside the changes tray; one record waits in only one of
  the two). **Review (`lab/LabReview.tsx`) is the only place a Lab change is published**:
  it asks `POST /site-admin/lab/dry-run`, shows the form's verdict, the dates and Discord
  posts that move and the checks that change, and sends exactly the checked writes to
  `POST /site-admin/lab/publish` (`publishLab` in `siteAdminQueries.ts`, noted for Ctrl+Z
  as one batch). The cap comes from the server's answers, never from the page. What the
  site works out is never recomputed in the browser: the calendar "with the changes" is the
  dry run's `dates.rows`. The Sheet sorts and filters on stored values, so a row never
  jumps away under the cell being typed in.
- **Scripts in the Lab** (PR 10, `lab/LabScripts.tsx`): an editor writes JavaScript over the
  snapshot and it can only STAGE cells, the same ones the Sheet stages. Three files hold the
  line between the script and the site, and each has one job:
  - `lab/scriptCage.ts` runs it: an iframe with `sandbox="allow-scripts"` (an opaque origin:
    no token, no storage, no cookies) whose `srcdoc` carries its own CSP
    (`default-src 'none'`, so no network at all), and inside it a blob Worker so a loop
    cannot freeze the page. The PAGE's timer (`SCRIPT_TIMEOUT_MS`) removes the frame; the
    cage never polices itself. Only a message whose `source` is that frame is read. Never
    add `allow-same-origin` to the sandbox or a host to the CSP: either one is the whole
    cage. Seen holding in Chrome and WebKit (the plan's PR 10 notes list what was tried).
  - `lab/scriptRuntime.js` is the script's API (`table`, `row.set`, `add`, `show`, `log`,
    the date helpers), plain JavaScript imported `?raw` and sent in as text. It is
    convenience, not safety: a script can bypass all of it and post any message it likes.
  - `lab/scriptChanges.ts` (`acceptScript`) is therefore the trusted half. It treats the
    cage's answer as untrusted data, takes only table, record, field and value from a
    described change, and reads the record's name, the stored value and `as_of` from the
    snapshot itself. A value must be the column's kind; anything else is listed under
    "Not taken". What it answers still only waits in `labChanges.ts` for Review.
  The editor proper is CodeMirror 6 (`lab/ScriptEditor.tsx`), a lazy chunk of its own
  behind an error boundary, with a plain text box drawn until it loads and if it can't (the
  tests drive that box: jsdom can't lay CodeMirror out). The draft is kept on the device per
  account (`lab/scriptStore.ts`). **Save keeps a script on the server for the team** (PR 13,
  `services/labScripts.ts` reads the list; the writes are `saveLabScript` /
  `removeLabScript` in `siteAdminQueries.ts`, each noted for Ctrl+Z as a blocker). Server
  scripts are keyed by id, since names may repeat; the same name on a script that is yours
  changes it, anything else saves a copy. Scripts an earlier release saved on the device
  are offered once to move across, and only the ones the server took leave it.
  **A script saved as a Check is read-only, and the PAGE is what makes it so**
  (`lab/scriptChecks.ts`): the runtime's `set` and `add` throw in check mode, but a script
  shares their scope, so `runCheck` never reads a check's `changes` or `adds` and imports
  nothing that could stage one. It reports with `flag(row, why)`; a flag is kept only for
  a row the page sent, named by the page's own row. Checks draws them in a "Team checks"
  card, run one after another when the screen opens and cached per saved text and read of
  the data. They are not in `runChecks`, so the Overview, the Lab tab's count and Review's
  what-if read the built-in list only. A new way to run a team's script unprompted goes
  through `runCheck`, never `runInCage` and `acceptScript`.
  **A past day** (PR 15, `services/labDay.ts`, `lab/LabPastDay.tsx`): the nav's picker puts
  the Lab on the data at the end of a day (UTC), which the API rebuilds from the change
  trail. `useLabSnapshot`, `useLabTable` and `useLabDates` then read `?as_of=<day>` under
  `labKeys.past`; `{ live: true }` reads now (X-ray always does). It is read-only at three
  levels: a past answer's columns are all marked not editable as it is read, `stageCells`
  refuses while a day is on, and the Ledger, Scripts and Review leave the nav with their
  addresses going to the Overview. A new tool that writes checks `currentLabDay()` or is
  left out the same way. The day is per tab, in memory, and cleared when the Lab's page
  unmounts. "About this day" is drawn on every tool from `replay.gaps`: the day is what the
  history knows, never a backup. **"Copy a brief for my AI"
  (`lab/scriptBrief.ts`) never carries UmaTL text**, and that text does not stay in its own
  columns: a skill's `label` is UmaTL's name while global has none, and an uma's career
  objectives carry it inside JSON. So a table with ANY translated column gives its column
  list and no sample rows (`holdsTranslations`; today umas, support cards and skills), and
  no sample row of any table carries a JSON, list, image or file column. A test plants
  sentinels in each of those places. A date-and-time from a script must name its zone
  (`Z` or an offset): a bare one would be read on the editor's own clock.
  `labScriptCage.test.ts` pins the frame's `sandbox` and policy strings.
- **"Where this comes from" on a planner row** (`carat-calculator/RowBreakdown.tsx`, model in
  `rowBreakdown.ts`, `notes/data-lab-plan.md` PR 11): the row's figures open a read-only
  card laying the figure out as what the account holds now, the income by the banner's end
  and what the banners before it spend. **It is never a second sum**: the income is the
  engine's `incomeBreakdownTo(end)`, the spending is each earlier row's own
  `freeCaratsSpent` / `ticketsSpent` from the hook, added in `projectionWalkOrder`'s order
  and skipping rows left out of the projection, as the hook's loop does. The model then
  checks that the three come to the row's figure (`agrees`) and the card lists parts only
  when they do. Free carats, uma tickets and support tickets only: paid carats are floored
  at zero and spent by banners outside the plan too, so they do not add up in three lines.
  The card ends on the figure the row shows (carats rounded down to the ten below).
  **Event rewards open to their kinds first** (`entriesByType`), each with its count and sum, the
  biggest first, and a kind to its events: a banner a year out has 189 of them. The kinds take the
  Timeline filter's names, read off the payload's events (`eventKindNames`), the optional ones
  included; one that nothing names reads "Other events".
  **Everyone has it, guests included** (owner, 2026-12-26): it is worked out in the browser, and
  nothing is sent or saved. The carats are underlined in dots, since a finger never sees the
  pointer that says the figures open. A row with nothing to break down (no banner, or one that
  has passed) gets neither: no role, no tab stop, no listener. The opener has no `aria-label`,
  so its spoken name stays the figures inside it. In Admin View the card also carries "Open the
  trace". It is written for players (site colours, no ids, no edit targets), a card beside
  the figures from 640px and a sheet from the bottom below that, with no scrim; it closes
  on Escape, its button and a press outside. `rowBreakdown.test.tsx` runs the real
  `projectBannerResources` and fails if the engine ever charges in a way this does not mirror.
- **X-ray** (`adminXray.ts`, `XrayWindow.tsx`, `notes/data-lab-plan.md`): the bar's X-ray
  switch, off by default and remembered on the device. On, a click in Admin View opens
  the editor's side window holding what the record is made of, read-only: Why this date
  (a banner window, Champions Meeting or League of Heroes only; the Lab's own steps,
  `DateSteps.tsx` with `dateSteps.css` and `stepFormat.ts`, from `useLabDates`), Record
  (stored fields, what the admin works out, what hangs off it, Copy as JSON) and History.
  The switch is read ONCE, in `selectAdminTarget`, and the answer travels in the
  selection (`xray`), so flipping it never swaps an open editor; Edit is an ordinary
  `openAdminEditor`, and a name inside a step is `openAdminXray`. It adds no mark to the
  page: it reads the targets Admin View already has. The date working is the Lab's route,
  so an account without the Lab reads a sentence there. Every site write invalidates the
  date working (`afterWrite`), since X-ray shows it with no Lab page mounted. A planner
  row's figures open its breakdown, which carries the link to the trace card, with or
  without the switch (they were a `trace:` target themselves until PR 11). Two figures are targets
  only while X-ray is on (`useXrayTarget` / `useXrayOn` in `hooks/useAdminTarget.ts`, which
  answer nothing unless Admin View AND the switch are on): the Average Monthly Income
  tiles (`trace:monthly`) and a day on the forecast chart (`trace:day-<ms>`, a click on the
  plot, handed up through `ForecastPlot`'s `onPickDay`; with the switch off, the same click
  picks the "Day by day" layer's day). `TraceBridge` publishes what `incomeTraces.ts`'s `traceFor` answers for both. The tiles keep their own sum
  (`averageMonthlyIncome`, the hook's body as a plain function): the bridge sets the
  engine's breakdown to `monthlyWindowEnd`, with no campaign purchases, beside it at the
  same `now`, checks that it divides down to the tiles' figures, and the card lists the
  parts only when it does. `incomeBreakdown.test.tsx` holds that agreement over 150 clocks.
- **The Lab** (`panel/lab/`, at `/app/admin/lab`, `notes/data-lab-plan.md`): the content
  tables as one snapshot (`services/labSnapshot.ts`, `GET /site-admin/lab/snapshot`, kept
  until `lab/as-of` reports a newer write or the editor refreshes; a site save invalidates
  `as-of`). Overview reads the figures off it; the Sheet (`LabSheet.tsx`, pure model in
  `sheetModel.ts`) is a fixed-layout grid with a frozen name column, windowed by its own
  `windowOf` (fixed 36px rows, no virtualisation library), whose table width is the sum of
  the column widths. A worked-out column is marked `ƒ` and is the API's value, never
  recomputed here. A stored date is drawn as its day; its time shows only when it is off
  the daily reset (`onDailyReset`), since that is the odd one out. The Lab's styles are
  `lab.css`, on the admin role tokens only. The Ledger (`LabLedger.tsx`, its rows from
  `utils/incomeWindows.ts`, shared with the forecast's day view, and the rest of its model in
  `ledgerRows.ts`) lays the planner's income out per banner window and per day: it builds
  ONE `createIncomeProjection`, asks `incomeBreakdownTo` once per end date, and shows a
  window as the difference between two answers ("To this date" is the engine's total,
  untouched), so it is never a second engine and nothing reads a window back. It runs on
  the calculator's own catalogue with the editor's plan or a sample profile kept on the
  device (`ledgerProfile.ts`), never another player's. A dated cell over twice its
  column's usual is edged in the warn colour (`oddCells`; recurring columns follow the
  window's length and are never judged). The parts' names and the record behind an entry
  are `utils/incomeLabels.ts` (players read them too) and `components/admin/incomeLines.ts`. Dates (`LabDates.tsx`,
  `datesModel.ts`) lists every dated row from `GET /site-admin/lab/dates`
  (`useLabDates`, read with the page since the Overview shows the factor and each
  offset's reach) and lays the API's `steps` out as sentences: it never works a date
  out, the rule's sentence is the Schedule board's `ruleWords`, and a name inside a step
  picks that row. `useOpenRecord` (`lab/openRecord.ts`) is how every Lab tool opens a
  record: the side editor in Admin View, the record's panel page otherwise. Checks
  (`checks.ts`, `LabChecks.tsx`) are pure functions over the snapshot and the Dates rows,
  run once by `LabPage` and shared by the tool, the Overview's summary and the count on
  the tool's name. A check lists records with one line on what is wrong, reads the API's
  worked-out values (never re-runs the offset walk), and finds nothing when its table is
  not in the snapshot. A new check is one entry in `CHECKS` and one failing and one
  passing fixture in `labChecks.test.tsx`.
- **What this save changes** (`form/SaveImpact.tsx`): above Save while there are edits, the
  impact route's answer for the edits as they stand (keyed by them, asked once they settle):
  dates that move, the bot's posts, removals, notes.
- **ONE save path: `publish(edit)`** (`services/siteAdminQueries.ts`). An edit is a value
  (`types/siteAdmin.AdminEdit`); every editor hands edits there, and it refreshes the
  table, the record and the trail. A 409 offers "Reload theirs" or "Keep mine" (the draft
  laid over their version, `rebase`); a 409 `confirm_removals` shows what removing those
  rows takes with it. Save is a button, never automatic.
- **The types are written from real answers**: `src/__tests__/fixtures/siteAdmin/` holds
  them, dumped from the engine against a dev database, and the tests read them. A new route
  or key: dump again rather than hand-write JSON.

## Team window (PvP)

`components/pvp/TeamDrawer.tsx`, opened by the navbar's Team button
(`components/navbar/TeamDrawerButton.tsx`), shows the player's PvP team over every planner page.
It stands aside on the PvP page's My Team view (`?view=team`), where the builder already shows
the team.

- **A window over the page, never beside it** (owner, 2026-10-13; a first version docked as a
  column and pushed the site aside). Fixed on the right, centred on the space below the navbar, 24rem wide, sized to its
  contents; below `desktop-nav` it is pinned to the top at nearly the full width, as tall as its
  contents up to the screen's height, with its own close button.
- **Editable, in a compact layout.** `CompactTeamGrid` draws the three umas on top and each uma's
  six cards below, in the builder's order (1 to 5, a divider, the borrow slot). It takes
  `TeamGrid`'s props, so `TeamEditor` draws either layout with the same pickers and rules; with no
  team for the event, the first pick creates one. "Go to PvP" opens the PvP page on the event.
- **The selector is the pin**: "Next event (auto)" lets `utils/pvpTeams.ts` `drawerTeam()`
  choose; a team pins it until its event ends.
- **Mounted in `AppShell`, never in `Navbar`.** Info pages render their own navbar, and a route
  change inside `/app` swaps only the `<Outlet/>`, so the window stays open from page to page. It
  renders behind the loading gate, so a prerendered `/app` page carries none of it. Open state:
  `services/TeamDrawerProvider.tsx` (`localStorage` `uma-planner-team-drawer`, read in an
  effect); the button renders nothing without its context.
- **Not a dialog**: no backdrop or focus trap, so the page behind stays usable. Escape inside it
  closes it and refocuses the Team button (an Escape inside an open note closes the note only).
- **Notes** show under the team and are written here too (`TeamNotes`); the save state sits in
  the header (`SaveStatus`).
- **Stacking**: page < window (`z-40` from `desktop-nav`, `z-50` below) < navbar popovers
  (`z-50`) < pickers (`z-[10000]`) < sonner.

## The umadump watch (`services/umadumpWatch/`)

One folder watch for every `/app` page (Chrome and Edge, File System Access API). A feature is a
*reader*: which files it wants and what to do with them. Team Trials, CM Runs, the Collection and its
Pulls are the four.

- **`UmadumpWatchProvider` mounts once in `AppShell`, behind the loading gate, and draws nothing.**
  It opens `watchStore.ts` for the signed-in account and loads `WatchRunner` (the lock, the timer,
  the readers: a chunk of its own) only once there is a granted folder and a reader that is on and
  open to the account (`openReaders.ts`). It ends on a page outside `/app` and picks up on the way
  back.
- **The panel is where a player starts, switches, resumes and stops it** (`components/umadump/`): a
  window over the page in the team window's frame, a lazy chunk, mounted by `UmadumpPanelSlot` in
  `AppShell` and opened by `openUmadumpPanel()` from the menu's "Umadump" row and from a page's
  `UmadumpButton`. A page draws that button and nothing else of the watch. The dot and word on both
  come from `useWatchSign()`. Outside `/app` the row is a link to `/app` with the panel open.
- **What each reader says** (`watchStatus.ts`): its files missing from the folder, the last thing
  saved, the one line that waits for the player (`waiting`, with where it leads) and a save that is
  failing. Only the tab that watches writes it; every tab draws it (`tabs.ts`).
- **Switches and options are the record's** (`switchReader`, `setOption`), the same in every tab.
  Turning a reader on starts it over, so files that came while it was off were "there before".
- **Adding a reader** is a key in `READER_KEYS`, a component in `WatchRunner`'s `READERS`, who may use
  it in `openReaders.ts` and its name in the panel. `reader.ts` is the contract, with how they
  fit it. The watch owns opening a file once, half-written files, retries, a change held
  back, the error notice and stopping (`pollFolder.ts`); a reader never re-implements those.
- **The Collection asks first, unless the player turns that off** (`CollectionReader.tsx`; "Ask first"
  under its switch). On: one notice and one waiting line, "3 new veterans, 1 gone", whose Review opens
  the page's own import preview filled from the folder (`ImportPanel`, `fromFolder`); nothing is
  written before its Save. Off: saved without ever asking, at most once every five minutes.
  - What differs is `utils/gameImport/collectionDiff.ts`, the API's import rules foreseen. Contents
    already told of or saved are known by a key kept in the watch's record (`CollectionMarks`), with
    the veterans an import left unticked (a review or one by hand), so a rewrite or a reload is no news.
  - **An import replaces the whole list, so a file that is empty, half written or unknown to the site
    is never saved.** That guard is `read(file, as)` in `collectionWork.ts`; keep it for any new path.
  - **The uma file names no game account**, so a new one is judged by the other two: saved only while
    both say the known account, once it has every outfit the veterans were trained in (`umasFit`) and
    the three files have been still for three minutes. umadump writes it first.
- **Pulls saves without asking, since nothing is replaced** (`PullsReader.tsx`): the API adds what the
  account lacks and leaves a typed record alone. At most once every five minutes, and only when the
  contents changed (`PullMarks` in the watch's record). **The only thing that says whose pulls they are
  is the folder's name**, `gacha_history/<account id>/`, matched against the known account
  (`gachaFolderOf`); with none known and two folders there it reads neither. After the Collection was
  overwritten with another game account nothing is saved, by the watch or the import panel, until the
  pulls kept from files are gone. That mark (`PullMarks.replaced`) lives on this device: Stop forgets
  it, and an overwrite made on another device isn't noticed.
- **A game file is parsed, compared and packed in a worker, never on the page**
  (`services/collectionWorker.ts`, the watch and the import panel alike). The page makes the requests
  and hands the answers over unread, so the token stays with `authToken.ts`. A reader with a large
  file uses the contract's `parse`.
- **The Collection's files are asked for by name** (`collectionFolderOf`), never by listing the picked
  folder: it may be `C:\Windows\System32`.
- **It must cost the page nothing** (owner, 2026-12-22): no request and no code beyond the row for
  someone not watching, no React render on a look that finds nothing new (`UmadumpWatch.test.tsx`),
  no unchanged file opened twice, and no main-thread task over 50 ms with the processor slowed 4x.
  Two known exceptions, both the page's own drawing: opening or closing the account question over
  the Collection of 212 veterans (about 90 ms; an empty modal `<dialog>` costs 80 there), and that
  list drawn again after an import replaced it.
- **What is kept**: one record in IndexedDB, the folder, the readers that are on and the account's
  handle. A reader with no entry is OFF, so a new reader never starts saving for someone who was
  watching for another feature. Another account never resumes it.
- **Never the wrong account**: the token the timer started under is checked again right before a
  reader saves, a 401 stops the watch, and a page whose account was replaced from another tab never
  starts one (`tokenReplaced`).
- **Another game account's files hold every reader** (`accountCheck.ts`, the gate `pollFolder.ts` asks
  before each look; its header has the whole table). The veteran and card files name their account
  in the first row: at most 64 KB of each is read, when it has moved. Both another's: held, and the
  player is asked (`components/umadump/AccountQuestion.tsx`). The two disagree, or one is half
  written: held, never asked. Back on the known account: it runs again by itself.
  - The known account is an imported veteran's `viewer_id` (`services/gameAccount.ts`). A 409
    `different_account` from any import counts as "another's", and is the only sign for an account
    that holds cards and no imported veteran.
  - "Yes" is remembered per account in the watch's record as a hash (`accountKey`). **The id itself is
    never kept, shown or logged.**
  - An overwrite (`overwriteCollection.ts`) sends nothing before all three files are there and fit.
    The API knows the new account once the veterans are in, so if the umas and cards then fail the
    watch stays held and sends only those.
  - **A new reader compares its own files too**: `read(json, file, account)` gets the known account.
    A match or a replay with another's id on the player's side is turned down; one with no id is not.
- **One tab watches at a time** (`navigator.locks`); the others wait in line, ask it to look when
  they come into view, and read again what it saved (`tabs.ts`).

## Carat forecast chart (`carat-calculator/CaratForecastChart.tsx`)

On the page it is titled **Forecast**, since it shows more than carats.

The chart below the planner rows, or above them if the viewer moves it (the button in
its header; `hooks/useForecastPosition.ts`, remembered per device as
`uma-planner-forecast-position`). Bottom is the default (owner, 2026-10-19): the rows
are what a visitor came to edit. Moving it remounts the chart in the other slot, which
then scrolls itself into view. Its numbers are explained in
`resource-projection-logic.md` ("The carat forecast"); this is how it is drawn.

- **Drawn with Recharts, loaded lazily** (owner, 2026-10-19). The plot lives in
  `ForecastPlot.tsx`, reached only through `loadForecastPlot()` (a dynamic `import()`), so
  Vite puts it and Recharts in a chunk of their own (~109 kB gzipped). A static
  import of `recharts` anywhere else would put it in the Calculator's own file, or in one every
  page downloads. Keep every Recharts import inside the
  lazy chunk. `AppShell` starts the chunk while `/calculator-data` loads (calculator route
  only); `CaratForecastChart` holds the plot's height in a `Suspense` fallback meanwhile.
  A hand-drawn SVG version was built first and dropped (web #135's first commit).
- **Colours are CSS variables**, passed to Recharts as `var(--color-brand)` and friends,
  never hex, so every theme and colorblind mode re-skin it by redefining tokens.
- **Below zero is the over-budget colour** (`--color-pull-over`, the pull field's token):
  one vertical gradient with two stops at the same offset, where zero falls in the
  shape's bounding box. The headline says "Short by" beside an icon, so the state never
  rides on colour alone.
- **Dots wear a 2px ring in `--card-fill`**, the card's own fill, so they stay legible
  on the line. A row left out of the projection is a hollow dot.
- **One direct label** (where the line ends, `EndFigure`), unless the Carat counts layer below is
  on. Just above the line; where the paid band is too low to hold it, just under the line
  instead, and over the band only on a line too steep for that (`placeEndLabel`), since above the
  band it can read as the total. **A banner's figures on the chart are its row's**, rounded down to
  the ten by the same `shownCarats`; a plain day's are whole. Everything else is the tooltip, pinned near the top of
  the plot, and a screen-reader list of every banner under the chart. Recharts' accessibility
  layer steps the tooltip with the arrow keys.
- **Four views, Carats, Pulls, Shards and Hint Books** (switch under the heading, remembered per device as
  `uma-planner-forecast-unit`; anything unknown there is Carats). Pulls is TWO lines, day by day like Carats (owner,
  2026-10-19): "Uma pulls" (carats + uma tickets) and "Support pulls" (carats + support
  tickets), because a banner spends only its own kind. Free pulls never count. A day's
  pulls follow the player's settings (`buildPullSeries`): free carats ÷ pull cost, plus
  paid carats ÷ pull cost when full-price paid pulls are on, plus the line's tickets when
  spending tickets is on. The four balances come from `buildCaratForecast`, each
  re-anchored to the row like free carats. At each banner the dot sits on its own kind's
  line at the row's Max Pulls without free pulls (`buildPullBars`, read off
  `maxPullBreakdown`); that can sit a little above the line's arrival, because the row
  counts the daily discounted pull, which only exists while a banner runs. Step-ups get
  no dot (they count steps), though their paid spend still drops both lines. The lines
  wear `--color-series-uma` / `--color-series-support` (validated pair, see index.css),
  with a legend under the heading and end labels when they don't collide.
- **Shards** (2026-12-27, asked for by the team) is SSR crystals as steps, since shards come on a day and not in
  between, with SR crystals as a small chart under it. The axis counts crystals and always in whole ones; every
  figure is written "3 crystals, 17 shards" (`formatCrystals`), a part there is none of left out. Only a banner whose
  reserved copies crystals pay for has a dot, and its readout says what they take. No wash under the line, like Pulls.
  SSR is purple and SR gold (`--color-series-ssr` / `--color-series-sr`).
- **Hint Books** (2026-12-27, the same request) is four small charts and no plot, one per kind with the item's own
  picture for a key, rarest at the top (`HINT_BOOKS_SHOWN`), the rare two in the SR gold and the others in the support teal: the game swaps none for another, so there is never one line or one total. They are `ForecastStrips`
  with `alone`, which gives them what a plot would carry: the months under the last one, the Events layer on each, and the
  day in the readout of the chart the pointer is on, while the other three show their number. No row spends a book, so
  there are no banners on them, and no skipped events, since a race pays none.
- **The pity line** is `PULLS_PER_PITY_COPY` (200): always drawn in Pulls; in Carats at
  200 × `pull_cost_carats`, drawn only when the line comes within 25% of it, so a small
  plan is not squashed under an empty band. Its label sits just above the line.
- **Y ticks are ours** (`niceTicks`: 1, 2, 5 × 10ⁿ), passed to Recharts with the domain,
  because Recharts' own rounding picked 12.5K steps.
- **A banner's dot jumps to its row**: `onSelectBanner(index)` scrolls to
  `[data-planner-index]` in CaratCalculator and flashes it with `.row-arrival`, the same
  flash as a row confirmed from staging (`flashIndex`, by index: a tempId and a saved id
  can collide). On touch the first tap opens the readout and a second tap jumps.
- **Skipped PvP events are red dots on the line** (`buildSkipMarkers`), at the instant
  each skipped Champions Meeting / League of Heroes would have paid, read from
  `fullIncomeLedger` through `upcomingSkippedRaces` (the projection ledger has them
  removed, which is how a skip works). In Pulls the dot sits on both lines.
- **Every layer added after the first release is OPTIONAL** (owner, 2026-10-19), a layer the
  reader ticks on and off. Each is one entry in `FORECAST_LAYERS` (CaratForecastChart), starts
  OFF, and gets a checkbox in the legend row of the views it belongs to; the set is remembered
  per device as JSON under `uma-planner-forecast-layers`, read defensively (unknown keys and
  non-booleans ignored). The first is **Paid carats**: a grey band stacked on the free area (grey
  because the free layer wears each theme's brand colour, and any second hue clashes with one of
  the twelve), so the top edge is the total. With it on, a step-up's dot moves to the band's top
  edge in `--color-step-up` and its readout leads with paid carats ("short by" when
  over-planned); with it off, the step-up's dot stays on the free line. The second is **Carat
  counts**: each banner's dot labelled with the free carats on hand when it ends (a step-up's
  paid carats), placed by `utils/forecastLabels.ts`; a dot with no clear room gets no label.
- **Tickets** (a layer, Carats view) is two 90px charts under the plot, uma and support
  (`ForecastStrips.tsx`, which draws the Shards and Hint Books views' small charts too): never a second scale on the carat chart (owner, 2026-10-19), and never
  one shared chart, since every reward pays the same number of each and the lines would overlap.
  Steps, in the two series colours; a ticket the plan never holds gets no chart. They take the
  plot's own rows because Recharts' `syncId` matches charts by a row's position, and the same
  margins and axis width (`forecastAxis.ts`), so one hover line runs through all of them.
- **Events** (a layer, every view) draws what is on behind the line (`utils/forecastEvents.ts`,
  drawn by `ForecastEventMarks.tsx`), with the Timeline's own dates and names: an
  anniversary or a New Year is a faint band the height of the plot, a Champions Meeting or a
  League of Heroes a block in a strip along its foot, a scenario launch a thin upright line, a
  lighter one on a phone, where a long plan has one every 25 pixels. Other sales campaigns are left
  out, since most start on a scenario's day. Greys only, behind the line
  and its fill, and no names on the plot: the readout and the screen-reader list carry them. A long
  plan has a vertex every few days, so a readout names what was on since the vertex before it.
- **Day by day** (a layer, every view) lists what one day pays under the plot
  (`ForecastDay.tsx`, figures from `utils/dayRewards.ts`, in the view's own balances), in the card and not floating over it,
  since people step through days and watch the line. A click picks the nearest vertex's day and
  the arrows go one day at a time, from the first whole day after the balances to the chart's
  last. A click on a banner's dot still goes to its row, and with X-ray on the click is X-ray's.
  What pays after a banner's row was counted that day is a last group under its name
  ("After Neo Universe ends"), so everything above it is in the row.
  Dated rewards and regular income are two groups: the day a Team Trials payout lands on is the
  engine's rule, not the game's calendar. The date says "UTC", since the Timeline shows a 22:00
  reward a day later in Japan.
- **Zoom** (a layer, every view, offered on a plan over 183 days) draws part of the plan, a point
  a day (`ForecastRange.tsx`, `buildCaratForecast`'s `view`). Three native range inputs over one
  track: the two handles, and between them one wide thumb, like a scrollbar's, that moves both.
  On a phone the handles would overlap, so it is three buttons there (3 months, 6 months, All)
  and the wide thumb. At least 28 days; the whole plan again on each visit. The heading, "Short
  by" included, always speaks for the whole plan. Zoomed in, the scale leaves zero when more than
  half the height would be empty (`zoomedFloor`), and a short part is dated by the week.
- **A click on the plot is read off the pointer** (`vertexUnderPointer`), never Recharts'
  `activeLabel`: only a mouse move sets that, so a tap picked the place tapped before it.
- **Folded or open is remembered per device** (`uma-planner-forecast-open`), read in an
  effect because `/app` is prerendered.
- The line draws itself in on mount (Recharts' own animation), skipped
  with Animations on None.

## Site search

Ctrl+K / Cmd+K anywhere, or the navbar's search button. `hooks/useSiteSearch.ts` holds the
open state and the key, `components/search/SiteSearch.tsx` the button and the lazy palette (its
own chunk, cmdk and Fuse included, loaded on first opening), `utils/siteSearch.ts` what can be
found and where it goes. An uma, a card or a skill opens its Encyclopedia page and an event its
guide. Two fallbacks: until the catalogue loads, an uma or card opens the Timeline on its banner,
and a skill with no game id (so no page) shows in the palette. A new page goes in `pageEntries`.
Outside `/app` the banners come through `readCalculatorCatalogue`, the navbar's prefetch,
so going on to the calculator costs no second request.

## Share picture (`carat-calculator/share/`, `carat-calculator/plan-run/`, `pvp/share/`, `team-trials/share/`, `selectors/share/`, `legend-races/`)

"Share picture" turns the pull plan, a PvP team on My Team, a Team Trials lineup, the Selectors
page, a CM's results, a simulated run or the Legend Races schedule into a PNG: Copy, Share
(the device's share sheet) and Download, each offered only where the browser can do it.
Plans: `notes/share-plan-image-plan.md`, `notes/team-picture-plan.md`.

- **One panel, every picture.** `components/share/SharePictureButton.tsx` owns the button,
  the portalled panel, the drawing and the three actions; `SharePlanButton` and
  `ShareTeamButton` each pass their picture, their checkboxes (`ShareOption`), an
  `optionsKey` that changes whenever the picture would, and a file name
  (`utils/shareFileName.ts`: the plan's or team's name, the player's only when shown, and
  the minute, so two pictures never share a name). A new picture
  is another wrapper, never a copy of the panel.

- **The third is a Team Trials lineup** (`team-trials/share/ShareLineupButton.tsx`,
  `LineupPicture.tsx`): the same frame, and inside it one card in the game's look (the
  stage with the five Aces, then five columns of the board's `RoundPortrait`s). The card
  wears the game's root class itself, because the picture is mounted outside the page's
  root, so it follows the page's palette, the dark ones included (owner, 2026-12-18).
  Its Aces stand in their layered art, ears whole (`[data-layers]`; an uma without it keeps
  her portrait), and its stage is tall enough that the ears end below the Team Rank emblem. The
  page's own stage still draws the portrait.
  Either lineup can be posted from either board (owner, 2026-12-15): the panel opens
  on the one on the board and offers the other as a pair of radios (`ShareChoice`, in
  `SharePictureButton.tsx`), each drawn with its own Team Rank. A picture is one lineup
  drawn plainly, never one marked against the other: no "Planned" or "Stronger" tag and no
  dashed ring, which are the board's (owner, 2026-12-15). The choice is left out while
  the Goal has nothing of its own, since an empty Goal reads as the Current lineup. "Show
  Team Rank" is on by default and the name off. The button wears the game's look (`g-btn`);
  the panel stays the site's.
  Since round 3 (notes/team-trials-plan-3.md, T6) the class is the game's own CLASS label
  over the headline, on its own (an end-of-week banner beside it, from the weekly log, was
  taken off on 2026-12-20 as out of place); and with stored matches each runner's
  average sits under her name, each race's total in its foot and the team's on a line under
  the board (`utils/teamTrialsShare.ts`: a figure only where the data exists, the board's own
  sums). The match count most runners share is said once, on the team's line; only a runner
  whose count differs says hers (a label appears once per view). The panel reads the stored matches itself while open (`onOpenChange`),
  and draws nothing until the read settles. The card's sizes are `.g-pic*` in `teamTrials.css`;
  the page's narrower-screen rules are viewport media queries that reached the off-screen
  picture (a phone's picture lost its names), so that block pins each one back: a picture
  made on a phone is pixel for pixel the desktop's.

- **The fourth is the Selectors page's** (`selectors/share/ShareSelectorsButton.tsx`,
  `SelectorsPicture.tsx`, 2026-12-22): the plan's look, narrower (760px, 1,480 in two columns:
  the fullest row fills it), then one card per campaign that has anything planned, in date
  order. A campaign's selectors are on ONE row (the art in its own frame with no box round it,
  the name under it and the price under that, through `formatTicketPrice`; the page and a
  Library post keep the tag over the art's corner), then the ten cards
  picked for each step-up (never the default ten, which nobody chose; each guaranteed one wears
  the game's SSR glow, `assets/ssr-glow-*.webp`, with its round numbers when there are several), its packs as a line of
  text, and the carats it brings. The whole plan's carats are one line under the title, left out
  when there is only one campaign. Every total is `useSelectorPlanner`'s, and a pick is
  judged by the selector's own cutoff as the page's tile does, so the two can't disagree. A campaign with a single selector and no step-up picks (`isCompact`) has its title, dates and
  the rest beside the art. "Show
  my name" and "Show dollar totals" are both off by default; the second is the campaigns' and
  the plan's totals only, since a selector's price is the ticket's name. "Show my notes", off too and there
  only when a campaign in the picture has one, adds each campaign's note under its card; a
  campaign with a note and nothing planned stays out. The file carries the plan's name
  only when the purchases are that plan's own (separate resources). A campaign's card is
  anything from a line of packs to a row of art, so two columns start by HEIGHT, not by count
  (`selectorsPictureLayout.ts`): change a tile's size and its figures there change too. A note's
  height is estimated from its letters and its own line breaks.

- **The fifth is an event's results** (`pvp/share/ShareRunsButton.tsx`,
  `RunsPicture.tsx`, 2026-12-23), at the right end of CM Runs' and LoH Runs' tabs row from the
  first race logged. On a Champions Meeting the win rate and the Finals lead, then a card per uma, then every ticket at once, which the page shows a
  day at a time. Its figures are `runsFigures` (`utils/runsPicture.ts`), built from
  `utils/pvpRuns.ts` at the page's own scope, and the words both print (`bestText`, `placesText`,
  `runStyles`) live there, so the two can't disagree. A part with nothing in it is left out: no
  Finals block until it has a race or a placement or was missed ("Did not qualify", no faces), no round until one of its tickets is raced or
  skipped, and with only the Finals logged that block is the whole picture. "Show my name" and
  "Show my veterans" are both off; a tally is per uma AND veteran, so hidden veterans are cleared
  before counting, or two of one uma would print as an unexplained pair. It never mounts the page's
  `Summary` or `Pip`: they follow the viewport, and a phone's picture is the desktop's, pixel for
  pixel. `optionsKey` holds the runs themselves (`runsKey`), so a save landing while the panel is
  open redraws it.
  - **The Finals block:** a gold crown over the winner in either group and no border (a border
    beside the favorite's rainbow frame read as two frames), the game's own Group A / Group B
    lettering (`assets/cm-group-*.png`, 350px art, never drawn past 175px), and, **for Group A
    only**, the metal of the title the result earned as an edge and a light tint (`titleMetal`,
    from the final's `finals_league`). Group B, or no group, placement or league chosen, is the
    plain box, never a guess. The metals are `.share-picture [data-metal]` in App.css.
  - **A League of Heroes** (`lohFigures`) has points where a CM has wins, the page's own: the total
    with the 4,000 every player starts with, the best ticket, the placement, umas by points, then
    the thirty tickets in the page's fives, one left out until a ticket in it is raced or skipped.
    No Finals block and no crown. A race none of yours won shows the points it scored, not a cross;
    without all three places it has none, so it's the page's cross and adds nothing. "Short
    version" (LoH only, off) keeps each five's total and drops the tickets.

- **The sixth is a simulated run of the whole plan** (`carat-calculator/plan-run/`,
  `SharePlanRunButton.tsx`, `PlanRunPicture.tsx`, 2026-12-29). "Simulated" is in the headline at
  its full size, and there are no carats and no tickets in it, so a posted run is never taken for
  real pulls. It shares `RunLine`, `RunCards` and `ResultArt` with the window through their `big`
  or `sizes` props, which hold no breakpoint: a phone's picture is the desktop's. "Plan name" is on
  by default and not offered to a guest, whose plan has none.

- **The seventh is the Legend Races schedule** (`legend-races/ShareLegendRaces.tsx`, 2026-12-30), 1,480px:
  the page's own `MarkedChart` and `BatchRows` with `picture` set. That prop swaps in a set of classes
  with no breakpoint, so a phone's picture is the desktop's, and words where the page has fields, flags
  and links. It is always every batch, whatever the page is narrowed to. "Every uma" is on; "My marked
  umas and Star Pieces" is **off every time the page opens**, and with it off the schedule shows no mark
  either. With one of the two always on, unticking the last ticks the other.

- **Inside a `<dialog>` the panel goes in the dialog**, found from the button when it opens. An
  open dialog is above everything on `<body>` and makes it inert. The panel then says its own
  messages instead of a toast, and Escape closes the panel and leaves the dialog open.

- **A poster, `PlanPicture`, never a read-only flag on `BannerRow`** (redesigned
  2026-10-29). It is seen at half size or less in a chat feed, so it leads with what reads
  there: the totals as headline tiles (pulls, free and paid carats spent, and the
  forecast's own "Carats short" / "Carats to spare" figure in the status colours), then each
  banner as a card on a dated rail, with its art a size up (`BannerArt large`), a type pill
  (`BannerTypeChip`) and the pull count as the card's biggest number, coloured and metered
  by `countStatus`. A card prints **two** of the sheet's four stat boxes, Carats and Max Pulls
  (Max Steps on a step-up), so the art, the name and the count can be large (owner,
  2026-12-23, reversing the four of 2026-10-29). **Its carats are plain ink and
  `text-pull-over` below zero**, the "Carats short" tile's red, never the accent, which is green
  on some themes. Nothing in it is under 13px but the type pill (12px), and its palest ink is
  `gray-300`. The scenario and anniversary bands become dated milestones on the rail. "Show my
  name" (off by default) also shows the account's picture, framed as the player's own favorite;
  "Hide paid carats" drops the paid tile, and is offered only when the plan spends some.
- **The theme reaches the picture through its tokens and its glow.** It is drawn while
  mounted in the page, so every colour is the player's theme, colorblind mode included.
  `.share-picture` (App.css) paints the theme's `--page-glow` itself, because the page's
  glow layer is fixed to the viewport and never reaches an off-screen node; Dark, which has
  no glow, gets a soft bloom of its own accent. `.share-picture-track` is the racecourse
  in the corner: its straight runs between the wordmark and the tiles, so re-check it
  when a header moves. All five pictures (plan, team, Team Trials lineup, selectors, CM results) wear the
  pair.
- **Its numbers come from `utils/bannerRowFigures.ts`**, the same helper `BannerRow` reads
  (the "Passed" gate, the carats floored to tens, the pull ceiling), and its art from
  `BannerArt`, which `BannerRow` also draws. Change a row's figures there, never in one
  of the two views.
- **Every banner, always, at full size** (owner, 2026-10-29: a picture of part of a plan has
  no point, and nothing shrinks; the picture gets bigger). From 31 banners the poster's own
  cards run in two columns on a 1,880px picture, each column exactly the poster's width
  (`utils/planPictureLayout.ts`): about 30 banners is as tall as an iPhone draws at 2x, and
  past that the picture grows wider rather than into a 10:1 strip. A milestone moves with
  the banner after it when the columns split. A compact-row layout was tried and dropped
  the same day (web #254): it shrank the text.
- **Fixed at 960px (1,880px in columns), drawn at 2x**, whatever the screen, **but never wider
  than 2,000 real pixels** (so two columns draw at about 1x) **nor past an iPhone's canvas cap**
  (16,777,216 px): `pixelRatioFor` scales it down, so a very long plan draws a little softer
  instead of failing. It no longer mirrors the sheet's grid tracks, so a column change on the sheet
  doesn't touch it.
- **Centre with flex, not auto margins.** The rail's nodes drew off the line in the PNG
  with `mx-auto` and on it once `RailNode` centred them with flex. Why the clone lost the
  centring wasn't pinned down, so check a new centred element in a real capture.
- **Where the button sits (owner, 2026-10-29):** at the end of the PLANS bar, after "...",
  for an account (`PlanSwitcher`'s `actions` slot); a guest has no bar, so theirs stays at
  the end of the add-banner row. `hasPlansBar` (`utils/plansBar.ts`) is the one test for which,
  so the two can't both show or both vanish. Its panel is portalled to `<body>` like the
  plans menu: the planner box clips anything placed inside it, and a one-row plan ends
  before the panel does.
- **The picture is made when the panel opens**, not on the click: Safari allows a clipboard
  write or the share sheet only inside the click, and drawing takes a second or two. The
  picture is mounted off screen only while the panel is open.
- **`utils/shareImage.ts` is generic** (render a node to a PNG, then copy, share or
  download) and loads `html-to-image` on first use. html2canvas is not an option: it can't
  read Tailwind 4's `oklch()` colours.
- **The art is inlined before drawing** (`inlineImages`): each `<img>` is fetched afresh
  (`cache: "reload"`) and swapped for a data URL, so html-to-image fetches nothing. A file is
  fetched and shrunk once however many times the picture draws it, always in an image of its
  own (`loadImage`): Firefox answers `decode()` too early on an element whose `src` was just
  changed, and a copy taken then is blank.
  The image CDN sends `Access-Control-Allow-Origin: *` only to a request carrying an
  Origin, which the page's own `<img>` tags don't send, so a cached copy can fail a CORS
  read. Art that still fails is counted, and the panel says so; it is never left blank
  silently. It is also shrunk to about its drawn size (`copyAtDrawnSize`): whole, a
  36-banner plan's art made a 53 MB SVG, which took a phone minutes.
- **Every canvas is a software one** (`softwareContext`), and the finished picture is checked in
  every browser: blank art is painted again and then reported, and a see-through point
  (`hasHoles`; every picture has a solid ground) fails the picture rather than handing over a
  broken one. Firefox on a graphics card is the likely cause of pictures that lost their ground
  and half their text (2026-12-24).
- **The fonts are embedded by `embedFonts`**, not html-to-image's own function, which throws in
  some Firefox versions (142) and leaves the panel with no picture.
- **Safari's engine is drawn for differently** (all measured in WebKit, 2026-12-22). Every
  inlined `<img>` is set to `decoding="sync"`: with "async" none of the art shows on the first
  paint. The SVG is built once and repainted until the art can be seen on the canvas
  (`paintUntilArtShows`); art that never shows counts as missing. It is built at its final
  size with `zoom`, since stretching it onto the canvas breaks every `box-shadow` into a solid
  block. Outlined text gets its `stroke-width` and `stroke-color` pinned
  (`keepTextOutlines`), or the outline comes out a black hairline.
- **The headline, the site's name and the last row are `share/PictureParts.tsx`** (owner,
  2026-12-23), one copy for all five pictures: one headline size, a wordmark no long player name
  can break in two, and the site's address at 27px, readable when a feed shows the picture about
  400px wide. A new picture uses them. The last row is never a `<footer>`: the ad network adds
  its privacy links to every footer on the page, and they were drawn into the picture.
- **The event's art behind a picture is never blurred** (owner, 2026-12-23: it makes the art
  pointless).
- **On an iPhone or iPad the panel leads with "Save or share" and has no Download**:
  Download lands in Files, and the share sheet's "Save Image" is a page's only way into
  Photos (`ShareSupport.preferShare`).
- **The team picture is a lineup, `TeamPicture`** (owner, 2026-10-29; mocks in
  `notes/team-picture/`): the race as four headline tiles (`coursePairs`, a tile dropped
  while its headline still reads "TBD"), the team shape strip
  (each style's count on its own line, each face where her style runs, Runaway on the left to End on the right
  like the game, `STYLE_ON_STRAIGHT`; no goal post, the team 2026-10-29), then
  the three umas side by side: portrait, her letters for THIS race (TeamGrid's tones), her
  veteran's grade and stats, and her deck 3x2 with the borrowed card last. An empty spot
  keeps its column, so the numbers match the strip. Words and numbers live in
  `utils/teamPicture.ts`.
- **A column's name has a line of its own** (owner, 2026-12-23): beside the style label,
  "Matikanetannhauser" ran under it. The columns share the lineup's rows (a subgrid), so an outfit
  on two lines moves all three down together. Its size is `.share-picture-name` (App.css),
  smaller on Winning Live. Check that theme for width: its display face is about 40% wider.
- **Its options (owner, 2026-10-29):** "Show my name" off, "Show my veterans" off (offered
  only when a member has one linked), "Show notes" on. Veterans hidden means her BASE
  letters too: the letters a veteran fixed are the veteran's data.
- **The event's art sits behind the top of the team picture** (owner's pick over none,
  2026-10-29): `.share-picture-art`, full width from the top edge at 16:9, 15% opacity
  (14% on a light theme) and a `mask-image` fade to the south, with the glow on its own
  layer above it (`.share-picture-glow`). The mask draws in a real html-to-image capture
  (checked in headless Chrome, four themes). The tiles and the strip go 78% opaque over it;
  the columns stay solid. An event with no art draws the picture without it.
- **Where the team's button sits:** at the end of the My Team bar, after rename, duplicate
  and delete (`TeamToolbar`'s `share` slot), once the team has an uma. Not in the team
  window.
