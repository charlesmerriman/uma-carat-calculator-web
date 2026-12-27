/**
 * The Lab's scripts (notes/data-lab-plan.md, PR 10): what a script can call
 * (the runtime, run here as the text the cage sends), what its answer may
 * become (`acceptScript`: every change checked against the snapshot, nothing
 * taken on trust), the brief and what it must never hold, each starter, and
 * the screen.
 *
 * NOT here: that the cage contains a hostile script. jsdom has no sandboxed
 * frame, no opaque origin and no Worker, so that was run in real Chrome and
 * WebKit (the plan's PR 10 notes list what was tried and what each reached).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LabScripts } from "../components/admin/panel/lab/LabScripts"
import { RECIPES } from "../components/admin/panel/lab/recipes"
import { holdsTranslations, isDenied, scriptBrief } from "../components/admin/panel/lab/scriptBrief"
import type { CageResult } from "../components/admin/panel/lab/scriptCage"
import { acceptScript } from "../components/admin/panel/lab/scriptChanges"
import RUNTIME from "../components/admin/panel/lab/scriptRuntime.js?raw"
import { acceptFlags, runCheck, tookText } from "../components/admin/panel/lab/scriptChecks"
import { loadShelf, storeShelf, withoutSaved } from "../components/admin/panel/lab/scriptStore"
import { clearAdminUndo, lastWrite } from "../services/adminUndo"
import type { LabScriptRow } from "../services/labScripts"
import { labKeys } from "../services/labSnapshot"
import { clearAdminFlags } from "../services/adminModeStore"
import { bindTray, resetTrayForTests } from "../services/adminTray"
import { bindLabChanges, currentLabChanges, nextNewId, recordsOf, resetLabChangesForTests, stageCells, writesOf } from "../services/labChanges"
import type { LabSnapshot, LabTable } from "../services/labSnapshot"
import { siteAdminKeys } from "../services/siteAdminQueries"

const cage = vi.hoisted(() => ({ runInCage: vi.fn() }))
vi.mock("../components/admin/panel/lab/scriptCage", () => ({ SCRIPT_TIMEOUT_MS: 10_000, runInCage: cage.runInCage }))
// The editor proper is CodeMirror, which jsdom can't lay out: the screen is driven through its plain text box.
vi.mock("../components/admin/panel/lab/ScriptEditor", () => ({ default: () => { throw new Error("no editor in jsdom") } }))
vi.mock("../services/AuthContext", () => ({ useAccount: () => ({ account: { username: "user_a" } }) }))

function banner(id: number, name: string, fields: Record<string, unknown> = {}, predicted = true) {
	return {
		id, label: name, picture: null, name, banner_category: "standard", editor_notes: "",
		jp_start_date: "2023-01-20T22:00:00Z", global_start_date: null, global_end_date: null,
		schedule_offset_days: 0, offset_relative_to: null, rate: "0.75", game_id: 30000 + id, image: null,
		...fields,
		computed: { starts: "2027-01-01T22:00:00Z", ends: "2027-01-10T21:59:59Z", predicted },
	}
}

const BANNERS: LabTable = {
	resource: "bannertimeline", label: "banner timeline", label_plural: "banner timelines", group: "banners", count: 3,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "banner_category", label: "Banner category", type: "choice", editable: true, choices: [["standard", "Standard"], ["rerun", "Rerun"]] },
		{ name: "editor_notes", label: "Editor notes", type: "textarea", editable: true },
		{ name: "jp_start_date", label: "JP start date", type: "datetime", editable: true },
		{ name: "global_start_date", label: "Global start date", type: "datetime", editable: true },
		{ name: "global_end_date", label: "Global end date", type: "datetime", editable: true },
		{ name: "schedule_offset_days", label: "Schedule offset (days)", type: "integer", editable: true },
		{ name: "offset_relative_to", label: "Relative to banner", type: "one", editable: true, resource: "bannertimeline" },
		{ name: "rate", label: "Rate", type: "number", editable: true },
		{ name: "game_id", label: "Game id", type: "integer", editable: false },
		{ name: "image", label: "Image", type: "image", editable: true },
	],
	computed: [
		{ name: "starts", label: "Starts", type: "datetime" },
		{ name: "ends", label: "Ends", type: "datetime" },
		{ name: "predicted", label: "Predicted", type: "boolean" },
	],
	rows: [
		banner(70, "Daitaku Helios", {}, false),
		banner(73, "Twin Turbo", { schedule_offset_days: 3 }),
		banner(75, "Symboli Kris S", { banner_category: "rerun" }),
	] as unknown as LabTable["rows"],
}

function event(id: number, name: string, kind: string, start: string, carats: number) {
	return {
		id, label: name, picture: null, name, working_name: "", kind, jp_start_at: start,
		carat_amount: carats, uma_ticket_amount: carats ? 2 : 0, support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0,
		hint_book_amount: carats ? 10 : 0, hint_textbook_amount: 0, rare_hint_book_amount: 0, rare_hint_textbook_amount: 0,
	}
}

const EVENTS: LabTable = {
	resource: "storyevent", label: "free card event", label_plural: "free card events", group: "events", count: 4,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: false },
		{ name: "working_name", label: "Working name", type: "text", editable: true },
		{ name: "kind", label: "Kind", type: "text", editable: false },
		{ name: "jp_start_at", label: "JP start", type: "datetime", editable: false },
		...["carat_amount", "uma_ticket_amount", "support_ticket_amount", "ssr_shard_amount", "sr_shard_amount",
			"hint_book_amount", "hint_textbook_amount", "rare_hint_book_amount", "rare_hint_textbook_amount"].map((name) => ({ name, label: name, type: "integer" as const, editable: true })),
	],
	computed: [],
	rows: [
		event(1, "Old story", "story", "2023-01-01T00:00:00Z", 500),
		event(2, "Newer story", "story", "2023-06-01T00:00:00Z", 800),
		event(3, "A mission", "mission", "2023-09-01T00:00:00Z", 100),
		event(4, "Next story", "story", "2024-01-01T00:00:00Z", 0),
	] as unknown as LabTable["rows"],
}

const SKILLS: LabTable = {
	resource: "skill", label: "skill", label_plural: "skills", group: "characters", count: 1,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "translated_name", label: "Translated name", type: "text", editable: false, translated: true },
		// Marked by the API though its name does not say so.
		{ name: "blurb", label: "Blurb", type: "text", editable: false, translated: true },
		{ name: "conditions", label: "Conditions", type: "json", editable: true },
	],
	computed: [],
	// The label is the name a reader sees, which for a skill global has not named is UmaTL's.
	rows: [{
		id: 9, label: "SENTINEL-LABEL", picture: null, name: "", translated_name: "SENTINEL-COLUMN", blurb: "SENTINEL-FLAGGED",
		conditions: [{ text: "", translated_text: "SENTINEL-NESTED", values: [{ translated_note: "SENTINEL-DEEP", amount: 3 }] }],
	}] as unknown as LabTable["rows"],
}

/** A table with no translated column whose JSON still names a race in UmaTL's words, under a key that says nothing. */
const RACES: LabTable = {
	resource: "racecourse", label: "racecourse", label_plural: "racecourses", group: "characters", count: 1,
	fields: [
		{ name: "name", label: "Name", type: "text", editable: true },
		{ name: "goals", label: "Goals", type: "json", editable: true },
		{ name: "tags", label: "Tags", type: "many", editable: true },
	],
	computed: [],
	rows: [{ id: 4, label: "Nakayama", picture: null, name: "Nakayama", goals: [{ race: "SENTINEL-JSON", translated: true }], tags: ["SENTINEL-LIST"] }] as unknown as LabTable["rows"],
}

const TABLES = [BANNERS, EVENTS]
const SNAPSHOT: LabSnapshot = { as_of: 12, tables: TABLES, left_out: ["skill"] }

/** Run a script through the runtime's own text, as the cage's Worker does, and answer what it posted. */
async function runtime(source: string, tables: readonly LabTable[] = TABLES, _timeoutMs?: number, mode = "script"): Promise<CageResult> {
	const scope: { onmessage: ((event: { data: unknown }) => Promise<void>) | null; postMessage: (answer: unknown) => void } = { onmessage: null, postMessage: () => undefined }
	const posted = new Promise<CageResult>((done) => { scope.postMessage = (answer) => done(answer as CageResult) })
	new Function("self", `${RUNTIME}\n__run(async function () {\n${source}\n}, ${JSON.stringify(mode)})`)(scope)
	// A structured clone, as a real message is: the script never holds the page's own rows.
	await scope.onmessage?.({ data: { tables: structuredClone(tables) } })
	return posted
}
const accept = async (source: string, tables: readonly LabTable[] = TABLES) => acceptScript(await runtime(source, tables), tables, 12, -1)

beforeEach(() => {
	localStorage.clear()
	clearAdminFlags()
	resetTrayForTests()
	resetLabChangesForTests()
	bindTray("user_a")
	bindLabChanges("user_a")
	cage.runInCage.mockReset()
})
afterEach(() => {
	resetTrayForTests()
	resetLabChangesForTests()
})

describe("what a script can call", () => {
	it("reads a table by the name the Sheet uses, any case, with what the site works out beside the stored fields", async () => {
		const result = await runtime(`
			const rows = table("banner Timelines")
			log(rows.length, rows[1].name, rows[1].schedule_offset_days, rows[1].predicted, rows[0].starts)
			log(table("bannertimeline") === rows)
		`)
		expect(result.error).toBeNull()
		expect(result.logs).toEqual(["3 Twin Turbo 3 true 2027-01-01T22:00:00Z", "true"])
	})

	it("names the tables that are loaded when one is not", async () => {
		expect((await runtime(`table("Skills")`)).error).toBe('No table called "Skills" is loaded. Loaded: banner timelines, free card events')
	})

	it("describes a change, and the row reads back what was set", async () => {
		const result = await runtime(`
			const [helios, turbo] = table("Banner timelines")
			turbo.set({ schedule_offset_days: 9, offset_relative_to: helios, global_start_date: at("2027/5/1", "22:00:00") })
			log(turbo.schedule_offset_days, turbo.offset_relative_to)
			show(changes(), "What changes")
		`)
		expect(result.logs).toEqual(["9 70"])
		expect(result.changes).toEqual([
			{ resource: "bannertimeline", id: 73, field: "schedule_offset_days", value: 9, before: 3, label: "Twin Turbo" },
			// A row given to a link field is its id; a Date is an ISO instant.
			{ resource: "bannertimeline", id: 73, field: "offset_relative_to", value: 70, before: null, label: "Twin Turbo" },
			{ resource: "bannertimeline", id: 73, field: "global_start_date", value: "2027-05-01T22:00:00Z", before: null, label: "Twin Turbo" },
		])
		expect(result.tables[0]).toMatchObject({ title: "What changes", columns: ["record", "field", "before", "after"], total: 3 })
		expect(result.tables[0].rows[0]).toEqual(["Twin Turbo", "schedule_offset_days", "3", "9"])
	})

	it("adds a record other rows can link to", async () => {
		const result = await runtime(`
			const made = add("Banner timelines", { name: "Brand new" })
			table("Banner timelines")[1].set({ offset_relative_to: made })
			log(made.id, made.label, table("Banner timelines").length)
		`)
		expect(result.logs).toEqual(["-1 Brand new 4"])
		expect(result.adds).toEqual([{ resource: "bannertimeline", id: -1, fields: { name: "Brand new" } }])
		expect(result.changes[0]).toMatchObject({ id: 73, field: "offset_relative_to", value: -1 })
	})

	it("has the spreadsheet's helpers", async () => {
		const result = await runtime(`
			log(DAYS("2027/5/11", "2027/5/1"), days("2027/5/1", "2027/5/11"), ROUND(2.345, 2), SUM(1, [2, 3], "4"), IF(1 > 2, "a", "b"))
			log(addDays("2027-05-01T22:00:00Z", 3), date("2027/5/1"))
			log(JSON.stringify(rows("Helios    2027/5/1\\tx\\n\\n  Turbo  \\t 2")))
		`)
		expect(result.logs).toEqual([
			"10 10 2.35 10 b",
			"2027-05-04T22:00:00.000Z 2027-05-01T00:00:00.000Z",
			'[["Helios","2027/5/1","x"],["Turbo","2"]]',
		])
	})

	it("answers the script's own error, with what it printed before it", async () => {
		const result = await runtime(`log("before"); date("soon")`)
		expect(result.error).toBe("Not a date: soon")
		expect(result.logs).toEqual(["before"])
	})
})

describe("what a script's answer may become", () => {
	it("builds each cell from the snapshot, never from what the script says about it", () => {
		const accepted = acceptScript({
			changes: [{ resource: "bannertimeline", id: 73, field: "schedule_offset_days", value: 9, before: 999, label: "<b>Not its name</b>" } as never],
			adds: [],
		}, TABLES, 12, -1)
		expect(accepted).toEqual({
			refused: [],
			cells: [{ resource: "bannertimeline", id: 73, label: "Twin Turbo", field: "schedule_offset_days", fieldLabel: "Schedule offset (days)", value: 9, was: 3, asOf: 12 }],
		})
	})

	it("refuses a table, a row or a column it was not given, and a column that can't be typed in", () => {
		const accepted = acceptScript({
			changes: [
				{ resource: "customuser", id: 1, field: "is_staff", value: true },
				{ resource: "bannertimeline", id: 999, field: "name", value: "x" },
				{ resource: "bannertimeline", id: 73, field: "no_such", value: 1 },
				{ resource: "bannertimeline", id: 73, field: "game_id", value: 1 },
				{ resource: "bannertimeline", id: 73, field: "image", value: "a.png" },
				{ resource: "bannertimeline", id: 73, field: "starts", value: "2027-01-01T00:00:00Z" },
				{ resource: { toString: 1 }, id: "73", field: null, value: undefined },
			],
			adds: [],
		}, TABLES, 12, -1)
		expect(accepted.cells).toEqual([])
		expect(accepted.refused).toEqual([
			"A change names a table that is not loaded: customuser",
			"banner timelines: no row #999",
			"Twin Turbo: banner timelines has no column called no_such",
			"Twin Turbo, Game id: this column can't be changed here",
			"Twin Turbo, Image: this column can't be changed here",
			"Twin Turbo: banner timelines has no column called starts",
			"A change names a table that is not loaded: (not a name)",
		])
	})

	it("takes a value only in its column's kind, in the shape the API reads", () => {
		const change = (field: string, value: unknown) => acceptScript({ changes: [{ resource: "bannertimeline", id: 73, field, value }], adds: [] }, TABLES, 12, -1)
		expect(change("schedule_offset_days", "9").refused).toEqual(["Twin Turbo, Schedule offset (days): needs a whole number"])
		expect(change("schedule_offset_days", 1.5).cells).toEqual([])
		expect(change("name", 5).refused).toEqual(["Twin Turbo, Name: needs text"])
		expect(change("banner_category", "legend").refused).toEqual(["Twin Turbo, Banner category: needs one of: standard, rerun"])
		expect(change("banner_category", "rerun").cells[0].value).toBe("rerun")
		// A decimal crosses as text, whatever the script gave.
		expect(change("rate", 1.5).cells[0].value).toBe("1.5")
		expect(change("rate", "lots").cells).toEqual([])
		// A date and time needs both, and goes in as a UTC instant in whole seconds.
		expect(change("global_start_date", "2027-05-01").refused).toEqual(["Twin Turbo, Global start date: needs a date and a time"])
		expect(change("global_start_date", "2027-05-01T22:00:00.000Z").cells[0].value).toBe("2027-05-01T22:00:00Z")
		expect(change("global_start_date", "2027-05-02T07:00:00+09:00").cells[0].value).toBe("2027-05-01T22:00:00Z")
		// With no zone it would be read on the editor's own clock, so it is not taken, wherever the editor sits.
		for (const zone of ["Asia/Tokyo", "America/New_York", "UTC"]) {
			vi.stubEnv("TZ", zone)
			expect(change("global_start_date", "2027-05-01T22:00:00").refused).toEqual(['Twin Turbo, Global start date: needs its zone: end it with Z for UTC, or use at("2027/5/1", "22:00:00")'])
		}
		vi.unstubAllEnvs()
		expect(change("offset_relative_to", 999).refused).toEqual(["Twin Turbo, Relative to banner: points at #999, which is not a row of banner timelines"])
		expect(change("offset_relative_to", { id: 70 }).cells).toEqual([])
		expect(change("offset_relative_to", null).cells).toEqual([])
		// Set to what is stored: nothing to stage.
		expect(change("schedule_offset_days", 3)).toEqual({ cells: [], refused: [] })
	})

	it("keeps the last of several changes to one cell", async () => {
		const accepted = await accept(`
			const turbo = table("Banner timelines")[1]
			turbo.set({ schedule_offset_days: 5 }); turbo.set({ schedule_offset_days: 6 })
		`)
		expect(accepted.cells.map((cell) => cell.value)).toEqual([6])
	})

	it("numbers an added record itself, and a link to it becomes a link to that write", async () => {
		// Two records already wait as -1 and -2, so this run's are numbered from -3.
		const accepted = acceptScript(await runtime(`
			const made = add("Banner timelines", { name: "Brand new", game_id: 5 })
			table("Banner timelines")[1].set({ offset_relative_to: made })
			table("Banner timelines")[2].set({ offset_relative_to: -7 })
		`), TABLES, 12, -3)
		expect(accepted.refused).toEqual([
			"New banner timeline: Brand new, Game id: this column can't be changed here",
			"Symboli Kris S, Relative to banner: points at a new record this script did not add",
		])
		expect(accepted.cells).toEqual([
			{ resource: "bannertimeline", id: -3, label: "New banner timeline: Brand new", field: "name", fieldLabel: "Name", value: "Brand new", was: null, asOf: 12 },
			{ resource: "bannertimeline", id: 73, label: "Twin Turbo", field: "offset_relative_to", fieldLabel: "Relative to banner", value: -3, was: null, asOf: 12, ref: true },
		])
		// Staged, the add is written first and the link names its place in the set.
		stageCells([accepted.cells[1], accepted.cells[0]])
		expect(nextNewId()).toBe(-4)
		expect(writesOf(recordsOf(currentLabChanges()))).toEqual([
			{ op: "create", resource: "bannertimeline", body: { fields: { name: "Brand new" } } },
			{ op: "update", resource: "bannertimeline", id: 73, body: { fields: { offset_relative_to: { $ref: 0 } } } },
		])
	})
})

describe("the brief for an AI tool", () => {
	const brief = scriptBrief([BANNERS, SKILLS, RACES], ["Umas"], 'log("hi")')

	it("lists each table's columns, which can change, and three sample rows at most", () => {
		expect(brief).toContain('Table "banner timelines" (3 rows)')
		expect(brief).toContain("  schedule_offset_days: integer, can change")
		expect(brief).toContain("  game_id: integer, read-only")
		expect(brief).toContain("  image: image, read-only")
		expect(brief).toContain('  banner_category: one of "standard", "rerun", can change')
		expect(brief).toContain("  offset_relative_to: link to banner timelines, can change")
		expect(brief).toContain("  starts: date and time, worked out, read-only")
		expect(brief).toContain("never both")
		expect(brief).toContain('"label":"Twin Turbo"')
		expect(brief).toContain("Not loaded for this script (the editor can tick them): Umas.")
		expect(brief.endsWith('The script so far:\nlog("hi")')).toBe(true)
	})

	it("never holds UmaTL's text: not the column, not its values, at any depth", () => {
		expect(SKILLS.fields.filter(isDenied).map((field) => field.name)).toEqual(["translated_name", "blurb"])
		// Planted in a translated column, a flagged column, a row's label, and JSON and list values under keys that say nothing.
		expect(brief).not.toContain("SENTINEL")
		expect(brief).not.toContain("translated_")
		expect(brief).not.toContain("blurb")
		// A table that holds translations gives its columns and no row at all.
		expect(holdsTranslations(SKILLS)).toBe(true)
		expect(brief).toContain('Table "skills" (1 rows)')
		expect(brief).toContain("  name: text, can change")
		expect(brief).toContain("No sample rows: this table holds credited translations")
		expect(brief).not.toContain('"id":9')
		// Any other table keeps its rows, without the free-form columns.
		expect(holdsTranslations(RACES)).toBe(false)
		expect(brief).toContain('{"id":4,"label":"Nakayama","name":"Nakayama"}')
	})
})

describe("the starters", () => {
	const recipe = (key: string) => RECIPES.find((item) => item.key === key)!.source

	it("each run to the end against real shapes, with nothing refused", async () => {
		for (const item of RECIPES) {
			const result = await runtime(item.source)
			expect(result.error, item.name).toBeNull()
			expect(acceptScript(result, TABLES, 12, -1).refused, item.name).toEqual([])
		}
	})

	it("shifting what follows a banner changes ONE number", async () => {
		const accepted = await accept(recipe("shift").replace("Type the banner's name here", "Twin Turbo"))
		expect(accepted.cells).toMatchObject([{ id: 73, field: "schedule_offset_days", value: 10, was: 3 }])
		// A confirmed banner is left alone, and the script says why.
		const confirmed = await runtime(recipe("shift").replace("Type the banner's name here", "Daitaku Helios"))
		expect(confirmed.changes).toEqual([])
		expect(confirmed.logs[0]).toContain("confirmed dates")
	})

	it("confirming dates from a pasted list sets both ends on the daily reset", async () => {
		const accepted = await accept(recipe("confirm").replace("Banner name here    2027/5/1    2027/5/11", "Twin Turbo\t2027/5/1\t2027/5/11\nNobody\t2027/5/1\t2027/5/11"))
		expect(accepted.cells.map((cell) => [cell.id, cell.field, cell.value])).toEqual([
			[73, "global_start_date", "2027-05-01T22:00:00Z"],
			[73, "global_end_date", "2027-05-11T21:59:59Z"],
		])
	})

	it("copying rewards takes the newest earlier event of the same kind", async () => {
		const accepted = await accept(recipe("rewards").replace("Type the event's name here", "Next story"))
		expect(accepted.cells.map((cell) => [cell.field, cell.value])).toEqual([["carat_amount", 800], ["uma_ticket_amount", 2], ["hint_book_amount", 10]])
	})

	it("setting a field where a condition holds touches only the rows that match", async () => {
		const accepted = await accept(recipe("where"))
		expect(accepted.cells.map((cell) => [cell.id, cell.field, cell.value])).toEqual([[73, "editor_notes", "Checked"]])
	})
})

describe("the device's shelf", () => {
	it("keeps the script being typed, and what an earlier release saved, for the account", () => {
		storeShelf("user_a", { draft: "log(1)", saved: [{ name: "One", source: "log(11)" }, { name: "Two", source: "log(2)" }] })
		expect(loadShelf("user_a")).toEqual({ draft: "log(1)", saved: [{ name: "One", source: "log(11)" }, { name: "Two", source: "log(2)" }], offered: false })
		expect(loadShelf("user_b")).toEqual({ draft: "", saved: [], offered: false })
		expect(withoutSaved(loadShelf("user_a"), "One").saved.map((item) => item.name)).toEqual(["Two"])
	})
})

describe("a script run as a check", () => {
	it("reports rows with flag, and set and add fail with what to do instead", async () => {
		const flagged = await runtime('const rows = table("Banner timelines"); flag(rows[1], "offset " + rows[1].schedule_offset_days); flag(rows[1])', TABLES, 0, "check")
		expect(flagged.error).toBeNull()
		expect(flagged.flags).toEqual([{ resource: "bannertimeline", id: 73, why: "offset 3" }, { resource: "bannertimeline", id: 73, why: "" }])
		for (const source of ['table("Banner timelines")[0].set({ schedule_offset_days: 9 })', 'add("Banner timelines", { name: "x" })']) {
			const refused = await runtime(source, TABLES, 0, "check")
			expect(refused.error).toBe('A check only reads. Report a row with flag(row, "why").')
			expect(refused.changes).toEqual([])
			expect(refused.adds).toEqual([])
		}
		// Only a row from table(): a made-up object names no table.
		expect((await runtime("flag({ id: 73 }, 'x')", TABLES, 0, "check")).error).toContain("flag() takes a row from table()")
	})

	it("keeps a flag only for a row the page sent, named by the page's own row", () => {
		const taken = acceptFlags({
			flags: [
				{ resource: "bannertimeline", id: 73, why: "a" },
				{ resource: "bannertimeline", id: 73, why: "b" },
				{ resource: "bannertimeline", id: 999, why: "no such row" },
				{ resource: "customuser", id: 1, why: "no such table" },
				{ resource: "storyevent", id: "2", why: "an id that is not a number" },
				{ resource: "storyevent", id: 2, why: "x".repeat(900), label: "A name the script made up" } as never,
				null as never,
			].filter(Boolean),
		}, TABLES)
		expect(taken.left).toBe(3)
		expect(taken.items).toEqual([
			{ resource: "bannertimeline", id: 73, label: "Twin Turbo", note: "a b" },
			{ resource: "storyevent", id: 2, label: "Newer story", note: "x".repeat(300) },
		])
	})

	it("cannot stage a change, whatever its answer carries", async () => {
		// The runtime's refusals are a courtesy: a script shares its scope and can fill the lists itself. So the answer is forged here.
		cage.runInCage.mockResolvedValue({
			error: null, timedOut: false, logs: ["quiet"], tables: [],
			changes: [{ resource: "bannertimeline", id: 73, field: "schedule_offset_days", value: 99 }],
			adds: [{ resource: "bannertimeline", id: -1, fields: { name: "Planted" } }],
			flags: [{ resource: "bannertimeline", id: 70, why: "fine" }],
		})
		const run = await runCheck("anything", TABLES)
		expect(cage.runInCage.mock.calls[0][3]).toBe("check")
		expect(Object.keys(run).sort()).toEqual(["error", "items", "left", "logs", "ms", "timedOut"])
		expect(run.items).toEqual([{ resource: "bannertimeline", id: 70, label: "Daitaku Helios", note: "fine" }])
		expect(currentLabChanges()).toEqual([])
	})

	it("reports one the page had to stop, with how long it ran", async () => {
		cage.runInCage.mockResolvedValue({ error: "Stopped after 10 seconds. A loop in it never ends.", timedOut: true, logs: [], tables: [], changes: [], adds: [], flags: [] })
		const run = await runCheck("while (true) {}", TABLES)
		expect(run).toMatchObject({ error: "Stopped after 10 seconds. A loop in it never ends.", timedOut: true, items: [] })
		expect(run.ms).toBeGreaterThanOrEqual(0)
		expect([tookText(1234), tookText(4)]).toEqual(["1.2 s", "under 0.1 s"])
	})
})

const shared = (id: number, name: string, fields: Partial<LabScriptRow> = {}): LabScriptRow => ({
	id, name, kind: "script", source: `log(${id})`, by: "user_a", mine: true, can_change: true, updated_at: "2026-12-03T10:00:00Z", ...fields,
})

describe("the Scripts screen", () => {
	const fetchMock = vi.fn()
	const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body }) as unknown as Response
	/** Each write to the team's list: its method, the end of its address, its body. */
	const writes = () => fetchMock.mock.calls
		.filter(([, init]) => (init as RequestInit).method !== "GET")
		.map(([url, init]) => [(init as RequestInit).method, String(url).split("/site-admin/")[1], JSON.parse(String((init as RequestInit).body ?? "null"))])

	beforeEach(() => {
		clearAdminUndo()
		fetchMock.mockReset()
		// The list is read again after each write; the answer here is whatever the test last primed.
		fetchMock.mockImplementation(async () => answer(200, { scripts: [], cap: 200 }))
		vi.stubGlobal("fetch", fetchMock)
	})
	afterEach(() => vi.unstubAllGlobals())

	function open(scripts: LabScriptRow[] = []) {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
		client.setQueryData(labKeys.scripts, { scripts, cap: 200 })
		client.setQueryData(siteAdminKeys.schema, { sections: [], pages: [], groups: [], resources: [{ name: "skill", label: "skill", label_plural: "skills", section: "content" }] })
		return render(
			<QueryClientProvider client={client}>
				<MemoryRouter><LabScripts snapshot={SNAPSHOT} /></MemoryRouter>
			</QueryClientProvider>,
		)
	}

	it("runs the script over the snapshot's tables, lists what it would change, and stages only when sent", async () => {
		cage.runInCage.mockImplementation((source: string, tables: readonly LabTable[]) => runtime(source, tables))
		open()
		fireEvent.change(screen.getByRole("textbox", { name: "Script" }), {
			target: { value: 'table("Banner timelines")[1].set({ schedule_offset_days: 9, game_id: 1 }); log("done")' },
		})
		fireEvent.click(screen.getByRole("button", { name: "Run" }))
		const changes = await screen.findByRole("region", { name: "Changes this run makes" })
		expect(cage.runInCage.mock.calls[0][1]).toEqual(TABLES)
		expect(within(changes).getByText("Twin Turbo")).toBeInTheDocument()
		expect(within(changes).getByText("+3")).toBeInTheDocument()
		expect(within(changes).getByText("+9")).toBeInTheDocument()
		expect(within(changes).getByRole("alert")).toHaveTextContent("Twin Turbo, Game id: this column can't be changed here")
		expect(screen.getByRole("region", { name: "Log" })).toHaveTextContent("done")
		// Running staged nothing.
		expect(currentLabChanges()).toEqual([])
		fireEvent.click(within(changes).getByRole("button", { name: "Send to Review" }))
		expect(currentLabChanges()).toMatchObject([{ resource: "bannertimeline", id: 73, field: "schedule_offset_days", value: 9, was: 3, asOf: 12 }])
		expect(within(changes).getByRole("link", { name: "Open Review" })).toHaveAttribute("href", "/app/admin/lab/review")
		// The script is kept as typed.
		expect(loadShelf("user_a").draft).toContain("schedule_offset_days: 9")
	})

	it("shows the script's error, or the stop, in its own words", async () => {
		cage.runInCage.mockResolvedValue({ error: "Stopped after 10 seconds. A loop in it never ends.", timedOut: true, logs: [], tables: [], changes: [], adds: [] })
		open()
		fireEvent.change(screen.getByRole("textbox", { name: "Script" }), { target: { value: "while (true) {}" } })
		fireEvent.click(screen.getByRole("button", { name: "Run" }))
		expect(await screen.findByRole("alert")).toHaveTextContent("Stopped after 10 seconds. A loop in it never ends.")
	})

	it("runs a Check read-only: what it flagged, and nothing to send to Review", async () => {
		// The runtime as it is, with changes planted in its answer as a script that reached past `set` could.
		cage.runInCage.mockImplementation(async (source: string, tables: readonly LabTable[], timeout: number, mode: string) => ({
			...(await runtime(source, tables, timeout, mode)),
			changes: [{ resource: "bannertimeline", id: 73, field: "schedule_offset_days", value: 99 }],
		}))
		open()
		fireEvent.change(screen.getByRole("textbox", { name: "Script" }), { target: { value: 'flag(table("Banner timelines")[1], "its offset is odd")' } })
		fireEvent.change(screen.getByRole("combobox", { name: "Runs as" }), { target: { value: "check" } })
		fireEvent.click(screen.getByRole("button", { name: "Run" }))
		const flagged = await screen.findByRole("region", { name: "Flagged" })
		expect(cage.runInCage.mock.calls[0][3]).toBe("check")
		expect(within(flagged).getByText("Twin Turbo")).toBeInTheDocument()
		expect(within(flagged).getByText("its offset is odd")).toBeInTheDocument()
		expect(within(flagged).getByText(/^Took (under 0\.1|\d+\.\d) s$/)).toBeInTheDocument()
		expect(screen.queryByRole("region", { name: "Changes this run makes" })).not.toBeInTheDocument()
		expect(screen.queryByRole("button", { name: "Send to Review" })).not.toBeInTheDocument()
		expect(currentLabChanges()).toEqual([])
	})

	it("saves to the team's list, changes a script that is yours, and copies one that is not", async () => {
		const theirs = shared(4, "Find twins", { kind: "check", by: "user_b", mine: false, can_change: false })
		fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
			if (init.method === "POST") return answer(201, shared(9, JSON.parse(String(init.body)).name))
			if (init.method === "PATCH") return answer(200, shared(9, "Mine", { source: "log(2)" }))
			return answer(200, { scripts: [shared(9, "Mine"), theirs], cap: 200 })
		})
		open([theirs])
		fireEvent.change(screen.getByRole("textbox", { name: "Script" }), { target: { value: "log(1)" } })
		fireEvent.change(screen.getByRole("textbox", { name: "Script name" }), { target: { value: " Mine " } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(writes()).toEqual([["POST", "lab/scripts", { name: "Mine", kind: "script", source: "log(1)" }]]))
		// A write Ctrl+Z cannot undo, so the key is told and stops here.
		expect(lastWrite()).toMatchObject({ kind: "blocked" })
		// The same name on the script just saved changes it.
		await screen.findByRole("button", { name: "Remove Mine from the team's list" })
		fireEvent.change(screen.getByRole("textbox", { name: "Script" }), { target: { value: "log(2)" } })
		fireEvent.click(screen.getByRole("button", { name: "Save" }))
		await waitFor(() => expect(writes()[1]).toEqual(["PATCH", "lab/scripts/9", { name: "Mine", kind: "script", source: "log(2)" }]))

		// Another editor's: it opens with its kind, cannot be removed, and Save makes a copy.
		vi.spyOn(window, "confirm").mockReturnValue(true)
		fireEvent.change(screen.getByRole("combobox", { name: "Start from" }), { target: { value: "team:4" } })
		expect(screen.getByRole("option", { name: "Find twins (check), by user_b" })).toBeInTheDocument()
		expect(screen.getByRole("textbox", { name: "Script" })).toHaveValue("log(4)")
		expect(screen.getByRole("combobox", { name: "Runs as" })).toHaveValue("check")
		expect(screen.queryByRole("button", { name: /^Remove/ })).not.toBeInTheDocument()
		fireEvent.click(screen.getByRole("button", { name: "Save a copy" }))
		await waitFor(() => expect(writes()[2]).toEqual(["POST", "lab/scripts", { name: "Find twins", kind: "check", source: "log(4)" }]))
	})

	it("removes a script that is yours after asking, and says the server's refusal in its words", async () => {
		const confirm = vi.spyOn(window, "confirm").mockReturnValue(true)
		fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
			if (init.method === "DELETE") return answer(403, { error: "Only the person who saved this script, or an owner, can change it. Save a copy of your own instead." })
			return answer(200, { scripts: [shared(9, "Mine")], cap: 200 })
		})
		open([shared(9, "Mine")])
		fireEvent.change(screen.getByRole("combobox", { name: "Start from" }), { target: { value: "team:9" } })
		fireEvent.click(screen.getByRole("button", { name: "Remove Mine from the team's list" }))
		expect(confirm).toHaveBeenCalledWith('Remove "Mine" from the team\'s list? Nothing keeps a copy.')
		await waitFor(() => expect(writes()).toEqual([["DELETE", "lab/scripts/9", null]]))
		// Refused, so it is still open.
		expect(await screen.findByRole("button", { name: "Remove Mine from the team's list" })).toBeInTheDocument()
	})

	it("offers the device's scripts to the team's list once, and keeps on the device what the server refused", async () => {
		storeShelf("user_a", { draft: "", saved: [{ name: "One", source: "log(1)" }, { name: "Two", source: "log(2)" }, { name: "Three", source: "log(3)" }] })
		let posts = 0
		fetchMock.mockImplementation(async (_url: string, init: RequestInit) => {
			if (init.method !== "POST") return answer(200, { scripts: [], cap: 200 })
			posts += 1
			return posts === 2 ? answer(400, { error: "The team can keep 200 scripts. Remove one first.", code: "cap" }) : answer(201, shared(20 + posts, "One"))
		})
		open()
		const offer = screen.getByRole("group", { name: "Scripts on this device" })
		expect(offer).toHaveTextContent("3 scripts are saved on this device only")
		fireEvent.click(within(offer).getByRole("button", { name: "Move to the team's list" }))
		// It stops at the first refusal: the third is never sent.
		await waitFor(() => expect(loadShelf("user_a").saved.map((item) => item.name)).toEqual(["Two", "Three"]))
		expect(writes().map(([, , body]) => body.name)).toEqual(["One", "Two"])
		// Still offered, since some are here only because the server said no.
		expect(loadShelf("user_a").offered).toBe(false)
		fireEvent.click(within(screen.getByRole("group", { name: "Scripts on this device" })).getByRole("button", { name: "Keep here" }))
		expect(screen.queryByRole("group", { name: "Scripts on this device" })).not.toBeInTheDocument()
		// Kept, and still listed to start from.
		expect(loadShelf("user_a")).toMatchObject({ offered: true, saved: [{ name: "Two" }, { name: "Three" }] })
		expect(screen.getByRole("option", { name: "Two" })).toBeInTheDocument()
	})

	it("starts from a starter and copies a brief with no translated text", async () => {
		const writeText = vi.fn(async (text: string) => void text)
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
		open()
		fireEvent.change(screen.getByRole("combobox", { name: "Start from" }), { target: { value: "recipe:shift" } })
		expect(screen.getByRole("textbox", { name: "Script" })).toHaveValue(RECIPES[0].source)
		fireEvent.click(screen.getByRole("button", { name: "Copy a brief for my AI" }))
		await waitFor(() => expect(writeText).toHaveBeenCalled())
		const brief = writeText.mock.calls[0][0]
		expect(brief).toContain('Table "banner timelines"')
		expect(brief).toContain("Not loaded for this script (the editor can tick them): Skills.")
		expect(brief).toContain("DAYS_LATER")
		// A check's one verb, or an AI-written check would not know it.
		expect(brief).toContain('flag(row, "why")')
	})
})
