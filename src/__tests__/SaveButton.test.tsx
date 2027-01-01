import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { SaveButton, TICK_STAYS_MS } from "../components/navbar/SaveButton"
import { planSaved } from "../services/savedSignal"
import { setMotionMode } from "../services/motionStore"

/** The tick belongs to a save that went well, and to nothing else. Under None: there, with no turn. */
beforeEach(() => {
	vi.useFakeTimers()
	setMotionMode("none")
})
afterEach(() => vi.useRealTimers())

const button = (pending: boolean) => <SaveButton pending={pending} onSave={() => {}} />
const named = (name: string) => screen.queryByRole("button", { name })

it("ends a save that went well in a tick, for a moment", () => {
	const { rerender } = render(button(true))
	expect(named("Save now")).toBeEnabled()
	act(() => planSaved())
	rerender(button(false))
	expect(named("Saved")).toBeDisabled()
	act(() => vi.advanceTimersByTime(TICK_STAYS_MS))
	expect(screen.queryByRole("button")).toBeNull()
})

it("shows none after a save that failed or was called off", () => {
	const { rerender } = render(button(true))
	rerender(button(false))
	expect(screen.queryByRole("button")).toBeNull()
})

it("goes back to waiting when something is edited while the tick stands", () => {
	const { rerender } = render(button(true))
	act(() => planSaved())
	rerender(button(false))
	rerender(button(true))
	expect(named("Save now")).toBeEnabled()
	act(() => vi.advanceTimersByTime(TICK_STAYS_MS))
	expect(named("Save now")).toBeEnabled()
})
