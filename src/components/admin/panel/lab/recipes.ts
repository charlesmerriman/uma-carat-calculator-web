/**
 * Starter scripts for the Lab (notes/data-lab-plan.md, PR 10). Each is a real
 * job an editor does by hand today, written the way an AI tool should write
 * one: the editor's input at the top, a `log` for every row it could not
 * place, and `show(changes())` last so the run ends on what it would change.
 *
 * Two of them carry rules of the date math in their comments, because a
 * script that breaks them still passes the forms:
 * - an offset carries forward, so "move everything after X" is ONE number;
 * - a banner has a rule or a number, never both.
 *
 * The scripts are run by the same cage and checked by the same code as any
 * other: a recipe has no extra powers. A test runs each against a fixture.
 */

export interface Recipe {
	key: string
	name: string
	source: string
}

export const RECIPES: readonly Recipe[] = [
	{
		key: "shift",
		name: "Shift predicted banners after one",
		source: `// Move a predicted banner, and every banner after it, later or earlier.
// An offset carries forward: the banners after this one move with it,
// so only ONE number changes. Review lists every date that moves.
const NAME = "Type the banner's name here"
const DAYS_LATER = 7   // a minus number moves them earlier

const banner = table("Banner timelines").find((b) => b.name === NAME)
if (!banner) log("No banner is called", NAME)
else if (!banner.predicted) log(NAME, "has confirmed dates, so an offset does nothing to it")
else if (banner.offset_relative_to) log(NAME, "follows a rule. Change the rule's days on its own record")
else banner.set({ schedule_offset_days: (banner.schedule_offset_days || 0) + DAYS_LATER })

show(changes())
`,
	},
	{
		key: "confirm",
		name: "Confirm Global dates from a pasted list",
		source: `// Paste rows from a sheet between the two backticks: name, start day, end day.
// The days are UTC days. A window starts at 22:00 UTC and ends at 21:59:59 UTC.
const pasted = \`
Banner name here    2027/5/1    2027/5/11
\`

const banners = table("Banner timelines")
for (const [name, start, end] of rows(pasted)) {
  const banner = banners.find((b) => b.name === name)
  if (!banner) { log("Not found:", name); continue }
  if (!start || !end) { log("Needs a start and an end:", name); continue }
  banner.set({
    global_start_date: at(start, "22:00:00"),
    global_end_date: at(end, "21:59:59"),
  })
}

show(changes())
`,
	},
	{
		key: "rewards",
		name: "Copy an event's rewards from the last one of its kind",
		source: `// Give an event the same rewards as the newest earlier event of its kind.
const NAME = "Type the event's name here"
const REWARDS = [
  "carat_amount", "uma_ticket_amount", "support_ticket_amount", "ssr_shard_amount", "sr_shard_amount",
  "hint_book_amount", "hint_textbook_amount", "rare_hint_book_amount", "rare_hint_textbook_amount",
]

const events = table("storyevent")
const event = events.find((e) => [e.name, e.working_name, e.jp_name, e.label].includes(NAME))
if (!event) log("No event is called", NAME)
else {
  const earlier = events
    .filter((e) => e.kind === event.kind && e.id !== event.id && e.jp_start_at && REWARDS.some((field) => e[field] > 0))
    .sort((a, b) => (a.jp_start_at < b.jp_start_at ? 1 : -1))[0]
  if (!earlier) log("No earlier event of the kind", event.kind, "has rewards")
  else {
    log("Copying from", earlier.label)
    event.set(Object.fromEntries(REWARDS.map((field) => [field, earlier[field]])))
  }
}

show(changes())
`,
	},
	{
		key: "where",
		name: "Set one field where a condition holds",
		source: `// Set one field on every row that matches. Change the three parts below.
const rowsToChange = table("Banner timelines").filter((b) => b.predicted && b.banner_category === "standard")

for (const row of rowsToChange) {
  row.set({ editor_notes: "Checked" })
}

log(rowsToChange.length, "rows matched")
show(changes())
`,
	},
]
