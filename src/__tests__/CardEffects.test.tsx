import { fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { CardEffects } from "../components/encyclopedia/CardEffects"
import type { CardEffect } from "../types/encyclopedia"
import { effectValue } from "../utils/encyclopedia"

/** A support card's effects table: a value per level, as the API worked them out. */

/** An effect whose value at each level is whatever `at` says (null before `unlock`). */
const effect = (type: number, name: string, format: CardEffect["format"], unlock: number, at: (level: number) => number): CardEffect => ({
	type, name, help: `What ${name} does`, format, unlock,
	values: Array.from({ length: 50 }, (_, index) => (index + 1 < unlock ? null : at(index + 1))),
})

// Special Week's SSR, at the levels our game-data expert checked: Friendship Bonus 15 at 30, 16 at 35, 20 from 45.
const EFFECTS = [
	effect(1, "Friendship Bonus", "percent", 1, (level) => (level >= 45 ? 20 : level >= 35 ? 16 : 15)),
	effect(17, "Hint Levels", "level", 10, () => 2),
	effect(5, "Power Bonus", "number", 35, () => 1),
	effect(8, "Training Effectiveness", "number", 45, (level) => (level >= 50 ? 10 : 5)),
]
const CAPS = [30, 35, 40, 45, 50]
const UNIQUE = { level: 30, text: "Guts Bonus and Initial Guts" }

const row = (name: string) => screen.getByText(name).closest("li") as HTMLElement

describe("CardEffects", () => {
	it("opens at the top level, with each value written the way its format says", () => {
		render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} />)
		expect(screen.getByText("50")).toBeInTheDocument()
		expect(row("Friendship Bonus")).toHaveTextContent("20%")
		expect(row("Hint Levels")).toHaveTextContent("Lv 2")
		expect(row("Training Effectiveness")).toHaveTextContent("10")
		expect(row("Friendship Bonus")).toHaveTextContent("What Friendship Bonus does")
		expect(screen.getByText("Guts Bonus and Initial Guts")).toBeInTheDocument()
		expect(screen.getByText("Needs max limit break")).toBeInTheDocument()
	})

	it("opens at the level the owner's limit break reaches", () => {
		render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} limitBreak={1} />)
		expect(screen.getByRole("button", { name: "1" })).toHaveAttribute("aria-pressed", "true")
		expect(row("Friendship Bonus")).toHaveTextContent("16%")
		expect(screen.getByText("Needs limit break 1")).toBeInTheDocument()
	})

	it("greys an effect the card doesn't have yet and says when it unlocks", () => {
		render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} limitBreak={1} />)
		expect(row("Power Bonus")).toHaveAttribute("data-locked", "false")
		expect(row("Training Effectiveness")).toHaveAttribute("data-locked", "true")
		expect(row("Training Effectiveness")).toHaveTextContent("Unlocks at level 45")
	})

	it("steps the level and jumps to a limit break's cap", () => {
		render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} />)
		fireEvent.click(screen.getByRole("button", { name: "5 levels down" }))
		expect(row("Training Effectiveness")).toHaveTextContent("5")
		fireEvent.click(screen.getByRole("button", { name: "1 level down" }))
		expect(row("Training Effectiveness")).toHaveAttribute("data-locked", "true")
		// 44 is past the cap of limit break 2 (40), so it needs a third.
		expect(screen.getByText("Needs limit break 3")).toBeInTheDocument()
		fireEvent.click(within(screen.getByRole("group", { name: "Limit break" })).getByRole("button", { name: "0" }))
		expect(row("Friendship Bonus")).toHaveTextContent("15%")
		expect(screen.getByText("No limit break needed")).toBeInTheDocument()
		// The top level can't be stepped past.
		fireEvent.click(within(screen.getByRole("group", { name: "Limit break" })).getByRole("button", { name: "MLB" }))
		expect(screen.getByRole("button", { name: "1 level up" })).toBeDisabled()
	})

	it("writes a unique effect's numbers under its sentence, in each part's format", () => {
		// Card 30053's type 101, decoded: the game's sentence names the effects, never the amounts.
		const gauge = {
			level: 1, text: "Speed Bonus and Training Effectiveness (Friendship Gauge 80+)",
			amounts: [
				{ type: 3, name: "Speed Bonus", value: 1, format: "number" as const, condition: "Friendship Gauge 80+" },
				{ type: 8, name: "Training Effectiveness", value: 10, format: "percent" as const, condition: "Friendship Gauge 80+" },
			],
		}
		const { container, rerender } = render(<CardEffects effects={EFFECTS} caps={CAPS} unique={gauge} />)
		expect(container.querySelector(".enc-unique__amounts")).toHaveTextContent("Speed Bonus 1, Training Effectiveness 10%")
		// A part nobody has decoded: the sentence alone.
		rerender(<CardEffects effects={EFFECTS} caps={CAPS} unique={{ ...gauge, amounts: null }} />)
		expect(container.querySelector(".enc-unique__amounts")).toBeNull()
	})

	it("writes each part's own phrase when the API sends one, and not twice when the text is built from them", () => {
		// Narita Top Road 30086, type 104: the game's sentence has no numbers, and "Training Effectiveness 20%" would mislead.
		const fans = {
			level: 1, text: "Increases Training Effectiveness based on fans gained, up to 200,000 fans.",
			amounts: [{
				type: 8, name: "Training Effectiveness", value: 20, format: "percent" as const, condition: null,
				line: "Training Effectiveness 1% per 10,000 fans, up to 20%", scope: "card" as const,
			}],
		}
		const { container, rerender } = render(<CardEffects effects={EFFECTS} caps={CAPS} unique={fans} />)
		expect(container.querySelector(".enc-unique__amounts")).toHaveTextContent("Training Effectiveness 1% per 10,000 fans, up to 20%")
		// A JP-only card with no sentence: the text IS the lines, so no second copy under it.
		rerender(<CardEffects effects={EFFECTS} caps={CAPS} unique={{ ...fans, text: fans.amounts[0].line, from_amounts: true }} />)
		expect(container.querySelector(".enc-unique__text")).toHaveTextContent("Training Effectiveness 1% per 10,000 fans, up to 20%")
		expect(container.querySelector(".enc-unique__amounts")).toBeNull()
	})

	it("locks the unique effect below its level", () => {
		const { container } = render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} limitBreak={0} />)
		const unique = container.querySelector(".enc-unique") as HTMLElement
		expect(unique).toHaveAttribute("data-locked", "false")
		expect(unique).toHaveTextContent("From level 30")
		fireEvent.click(screen.getByRole("button", { name: "1 level down" }))
		expect(unique).toHaveAttribute("data-locked", "true")
		expect(unique).toHaveTextContent("Unlocks at level 30")
	})

	it("says no level, and locks nothing, while nobody knows it", () => {
		const { container } = render(<CardEffects effects={EFFECTS} caps={CAPS} unique={{ ...UNIQUE, level_latest: 40 }} limitBreak={0} />)
		const unique = container.querySelector(".enc-unique") as HTMLElement
		fireEvent.click(screen.getByRole("button", { name: "5 levels down" }))
		expect(unique).toHaveAttribute("data-locked", "false")
		expect(unique).toHaveTextContent(/^Unique effectGuts Bonus and Initial Guts$/)
	})

	it("writes a unit only for a format that names one", () => {
		expect([effectValue(16, "percent"), effectValue(2, "level"), effectValue(21, "number"), effectValue(5, "something new")])
			.toEqual(["16%", "Lv 2", "21", "5"])
	})

	it("moves the level along the track, by dragging or the arrow keys", () => {
		render(<CardEffects effects={EFFECTS} caps={CAPS} unique={UNIQUE} />)
		const track = screen.getByRole("slider", { name: "Level" })
		expect(track).toHaveValue(String(CAPS[CAPS.length - 1]))
		fireEvent.change(track, { target: { value: String(CAPS[2]) } })
		expect(screen.getByText("Needs limit break 2")).toBeInTheDocument()
		// The switch on the heading follows the track.
		expect(within(screen.getByRole("group", { name: "Limit break" })).getByRole("button", { name: "2" })).toHaveAttribute("aria-pressed", "true")
	})
})
