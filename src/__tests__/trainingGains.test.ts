import { describe, expect, it } from "vitest"
import type { CardEffectsRow, TrainingScenario } from "../types/encyclopedia"
import {
	MOOD_PERCENT, runningScenario, trainingGain, trainingRows,
	type CardOnTraining, type TrainedCard, type TrainingChoice,
} from "../utils/trainingGains"

/** What a training gives with a card on it (utils/trainingGains.ts, notes/card-compare-plan-2.md). The rows and base numbers are the API's own. */

const URA: TrainingScenario = {
	id: 1, name: "URA Finale", start: null,
	trainings: {
		speed: { speed: [11, 12, 13, 14, 15], power: [6, 6, 6, 7, 8], sp: [4, 4, 4, 4, 4] },
		stamina: { stamina: [10, 11, 12, 13, 14], guts: [6, 6, 6, 7, 8], sp: [4, 4, 4, 4, 4] },
		power: { stamina: [6, 6, 6, 7, 8], power: [9, 10, 11, 12, 13], sp: [4, 4, 4, 4, 4] },
		guts: { speed: [5, 5, 5, 5, 6], power: [5, 5, 5, 5, 5], guts: [8, 9, 10, 12, 13], sp: [4, 4, 4, 4, 4] },
		wit: { speed: [2, 2, 2, 3, 4], wit: [10, 11, 12, 13, 14], sp: [5, 5, 5, 5, 5] },
	},
}
const caps = [30, 35, 40, 45, 50]
const card = (type: string, effects: CardEffectsRow["effects"], unique: CardEffectsRow["unique"], more: Partial<TrainedCard> = {}): TrainedCard =>
	({ type, row: { caps, effects, unique }, limitBreak: 4, unique: true, ...more })
const steady = { varies: [], conditional: false }

const kitasan = (more?: Partial<TrainedCard>) => card("speed",
	{ "1": [20, 21, 23, 25, 25], "2": [20, 23, 26, 30, 30], "5": [null, 1, 1, 1, 1], "8": [5, 6, 8, 10, 10] },
	{ level: 30, values: { "8": 5, "19": 20 }, ...steady }, more)
const maruzensky = (more?: Partial<TrainedCard>) => card("speed",
	{ "1": [20, 21, 23, 25, 25], "2": [null, null, null, 15, 30], "3": [1, 1, 1, 1, 1], "5": [null, 1, 1, 1, 1] },
	{ level: 30, values: { "8": 25 }, varies: [8], conditional: false, training: { "8": { rule: "level", value: 5 } } }, more)

const START: TrainingChoice = { training: "speed", level: "1", mood: "great" }
/** Each row as its name and the words in its cells. */
const table = (cards: TrainedCard[], choice: Partial<TrainingChoice> = {}, scenario = URA) =>
	trainingRows(scenario, cards, { ...START, ...choice })
		.map((row) => [row.label, ...row.cells.map((cell) => (cell ? `${cell.upTo ? "up to " : ""}${cell.text}` : "–"))])

describe("the game's own screens", () => {
	// One gain at a time, as [Speed, Power, skill points]' bonus; the other three are the same for all.
	const on = (moodEffect: number, effectiveness: number, friendship: number, ...bonus: number[]) =>
		(at: number): CardOnTraining => ({ moodEffect, effectiveness, friendship, bonus: bonus[at] ?? 0 })
	const KITASAN = on(30, 15, 25, 0, 1, 0)
	const FINE_MOTION = on(30, 15, 0) // a Wit card on Speed
	const RAMONU = on(0, 0, 0, 0, 0, 1) // her unique's condition wasn't met
	const OGURI = on(0, 10, 0, 1, 0, 0)

	it.each([
		["Kitasan Black alone", [KITASAN], [20, 13, 7]],
		["with Fine Motion", [KITASAN, FINE_MOTION], [25, 16, 9]],
		["with Mejiro Ramonu and Oguri Cap", [KITASAN, RAMONU, OGURI], [27, 15, 11]],
	])("URA Speed, level 1, Great mood: %s", (_, cards, game) => {
		expect([11, 6, 4].map((base, at) => trainingGain(base, cards.map((one) => one(at)), MOOD_PERCENT.great))).toEqual(game)
	})

	it("URA Wit, level 3, Good mood: Oguri Cap and Fine Motion, for an uma who grows 15% in Wit", () => {
		// Speed, Wit and skill points; between them 30% Mood Effect and 25% Training Effectiveness.
		const cards = (bonus: number) => [{ moodEffect: 30, effectiveness: 15, friendship: 0, bonus }, { moodEffect: 0, effectiveness: 10, friendship: 0, bonus: 0 }]
		expect(trainingGain(2, cards(1), MOOD_PERCENT.good)).toBe(4)
		expect(trainingGain(12, cards(3), MOOD_PERCENT.good, 15)).toBe(26)
		expect(trainingGain(5, cards(0), MOOD_PERCENT.good)).toBe(7)
	})

	it("URA Wit, level 4, Great mood, nobody there", () => {
		expect([trainingGain(3, [], 20), trainingGain(13, [], 20, 15), trainingGain(5, [], 20)]).toEqual([3, 17, 6])
	})
})

describe("the table", () => {
	it("gives what the game showed for Kitasan Black, and the plan's worked example at 0LB", () => {
		expect(table([kitasan(), kitasan({ limitBreak: 0 })])).toEqual([["Speed", "20", "18"], ["Power", "13", "10"], ["Skill points", "7", "6"]])
	})

	it("counts a steady unique until it is switched off", () => {
		// 11 x 1.26 x 1.10 x 1.25 x 1.05 = 20.01, and Power 12.7 against 13.3.
		expect(table([kitasan(), kitasan({ unique: false })])[1]).toEqual(["Power", "13", "12"])
	})

	it("counts friendship on the card's own training only, and never for a friend card", () => {
		// 11 x 1.26 x 1.15 x 1.05 = 16.7 without it.
		expect(table([kitasan({ type: "wit" }), kitasan({ type: "group" })])[0]).toEqual(["Speed", "16", "16"])
	})

	it("reads URA's Guts at every level, which climbs like no other", () => {
		const bare = card("friend", {}, null)
		const at = (level: TrainingChoice["level"]) => table([bare], { training: "guts", level, mood: "normal" }).map(([, cell]) => cell)
		// x 1.05 for the one card there: 8.4, 9.45, 10.5, 12.6, 13.65.
		expect((["1", "2", "3", "4", "5"] as const).map((level) => at(level)[2])).toEqual(["8", "9", "10", "12", "13"])
		expect(at("5")).toEqual(["6", "5", "13", "4"])
	})

	it("has a row for each thing the training gives, and none for a card with no effects known", () => {
		expect(table([{ ...kitasan(), row: undefined }], { training: "wit" })).toEqual([["Speed", "–"], ["Wit", "–"], ["Skill points", "–"]])
		expect(table([kitasan()], {}, { ...URA, trainings: {} })).toEqual([])
	})

	it("follows the mood, a Mood Effect card losing more in a bad one", () => {
		const speed = (mood: TrainingChoice["mood"]) => table([kitasan()], { mood })[0][1]
		expect((["great", "good", "normal", "bad", "awful"] as const).map(speed)).toEqual(["20", "18", "16", "14", "12"])
	})
})

describe("a unique that depends on something", () => {
	const topRoad = (more?: Partial<TrainedCard>) => card("speed",
		{ "1": [25, 26, 27, 28, 30], "3": [1, 1, 1, 1, 1], "5": [null, 1, 1, 1, 1] },
		{ level: 30, values: { "8": 20 }, varies: [8], conditional: false }, more)

	it("reads \"up to\", and a plain number with it off", () => {
		// 12 x 1.2 x 1.2 x 1.3 x 1.05 = 23.6 at 200,000 fans, 19.7 at none.
		expect(table([topRoad(), topRoad({ unique: false })])[0]).toEqual(["Speed", "up to 23", "19"])
	})

	it("says nothing where it changes nothing", () => {
		// Trackblazer's 2 skill points: 3.9 with it, 3.3 without. And Speed Bonus never reaches Power.
		expect(table([topRoad()], {}, { ...URA, trainings: { speed: { sp: [2, 2, 2, 2, 2] } } })).toEqual([["Skill points", "3"]])
		const speedBonus = card("wit", {}, { level: 30, values: { "3": 3 }, varies: [3], conditional: false })
		expect(table([speedBonus])).toEqual([["Speed", "up to 17"], ["Power", "7"], ["Skill points", "5"]])
		// A Mood Effect does nothing in a Normal mood, and lowers a bad one: the most is without it.
		const moody = card("wit", {}, { level: 30, values: { "2": 60 }, varies: [2], conditional: false })
		expect((["great", "normal", "bad", "awful"] as const).map((mood) => table([moody], { mood })[0][1])).toEqual(["up to 15", "11", "up to 10", "up to 9"])
	})

	it("works out one the facility level settles", () => {
		// Maruzensky, 5% a level: 5% at level 1, not the 25% the effects table's most is.
		expect(table([maruzensky()])[0]).toEqual(["Speed", "20"])
		// 16 x 1.26 x 1.25 x 1.25 x 1.05 = 33.1 at level 5.
		expect(table([maruzensky()], { level: "5" })[0]).toEqual(["Speed", "33"])
	})

	it("counts one per card on the training once, for the card alone", () => {
		const elCondor = card("guts", { "1": [20, 21, 23, 25, 25], "6": [null, 1, 1, 1, 1] },
			{ level: 30, values: { "8": 25 }, varies: [8], conditional: false, training: { "8": { rule: "card", value: 5 } } })
		// 9 x 1.2 x 1.05 x 1.25 x 1.05 = 14.9
		expect(table([elCondor], { training: "guts" })[2]).toEqual(["Guts", "14"])
	})

	it("gives one for Friendship Training on the card's own training alone", () => {
		const specialWeek = card("stamina", { "1": [15, 16, 18, 20, 20], "4": [1, 1, 1, 1, 1], "8": [null, null, null, 5, 10] },
			{ level: 30, values: { "2": 60 }, varies: [2], conditional: false, training: { "2": { rule: "friendship", value: 60 } } })
		// 11 x 1.32 x 1.1 x 1.2 x 1.05 = 20.1, and 11 x 1.2 x 1.1 x 1.05 = 15.2 on Speed.
		expect(table([specialWeek], { training: "stamina" })[0]).toEqual(["Stamina", "20"])
		expect(table([specialWeek])[0]).toEqual(["Speed", "15"])
	})

	it("gives one for other trainings on those alone, where it still waits for the gauge", () => {
		const bakushin = card("guts", { "1": [25, 27, 30, 32, 35], "2": [20, 23, 26, 30, 30] },
			{ level: 30, values: { "8": 20 }, varies: [8], conditional: false, training: { "8": { rule: "off_type", value: 20 } } })
		// 8 x 1.26 x 1.35 x 1.05 = 14.3 on Guts; 11 x 1.26 x 1.2 x 1.05 = 17.5 on Speed.
		expect(table([bakushin], { training: "guts" })[2]).toEqual(["Guts", "14"])
		expect(table([bakushin])[0]).toEqual(["Speed", "up to 17"])
	})

	it("reads a rule it doesn't know as the most it gives", () => {
		const later = maruzensky()
		later.row!.unique!.training = { "8": { rule: "moon phase" as "level", value: 5 } }
		expect(table([later])[0]).toEqual(["Speed", "up to 24"])
	})

	it("is an estimate only where an unknown unlock level could change the number", () => {
		const ahead = (limitBreak: number) => card("speed", { "8": [5, 6, 8, 10, 10] }, { level: 30, level_latest: 40, values: { "8": 10 }, ...steady }, { limitBreak })
		const marks = (one: TrainedCard) => trainingRows(URA, [one], START).map((row) => row.cells[0]?.estimated)
		// Speed 11 x 1.2 x 1.15 x 1.05 = 15.9, or 14.5 without it; Power 8.7 or 7.9; skill points 5.8 or 5.3, 5 both ways.
		expect(marks(ahead(0))).toEqual([true, true, false])
		expect(marks({ ...ahead(0), unique: false })).toEqual([false, false, false])
		expect(marks(ahead(2))).toEqual([false, false, false])
	})

	it("keeps the \"+?\" of a unique with a part nobody decoded", () => {
		const unsure = card("speed", {}, { level: 45, values: {}, varies: [], conditional: true })
		expect([4, 3, 2].map((limitBreak) => trainingRows(URA, [{ ...unsure, limitBreak }], START)[0].cells[0]?.unsure)).toEqual([true, true, false])
	})
})

describe("the scenario running", () => {
	const scenario = (id: number, start: string | null) => ({ ...URA, id, start })
	const ALL = [scenario(1, null), scenario(4, "2026-03-12T22:00:00+00:00"), scenario(3, "2026-07-22T22:00:00+00:00"), scenario(5, "2026-12-01T22:00:00+00:00")]

	it("is the last to have come out, by its date and never by its id", () => {
		const on = (day: string) => runningScenario(ALL, new Date(day)).id
		expect(["2025-07-01T00:00:00Z", "2026-05-01T00:00:00Z", "2026-07-22T22:00:00Z", "2026-12-01T21:59:59Z", "2026-12-30T00:00:00Z"].map(on)).toEqual([1, 4, 3, 3, 5])
		expect(runningScenario([scenario(6, "2027-04-09T22:00:00+00:00")], new Date("2026-12-30T00:00:00Z")).id).toBe(6)
	})
})
