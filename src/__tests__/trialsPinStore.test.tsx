import { act, render, screen } from "@testing-library/react"
import { renderToString } from "react-dom/server"
import { afterEach, describe, expect, it } from "vitest"
import { resetPinsForTests, togglePin, useTrialsPins } from "../services/trialsPinStore"

/**
 * The race pages' pins (services/trialsPinStore.ts): kept per race on the
 * device, read through a store so a prerendered render never touches storage.
 * The page around them is TeamTrialsMatch.test.tsx ("who ran it before").
 */

function Pins() {
	const pins = useTrialsPins()
	return <p data-testid="pins">{JSON.stringify(pins)}</p>
}

afterEach(() => resetPinsForTests())

describe("the pin store", () => {
	it("pins per race, in the order pinned, and a second press unpins", () => {
		render(<Pins />)
		act(() => togglePin("mile", 7001))
		act(() => togglePin("mile", 7002))
		act(() => togglePin("long", 7001))
		expect(screen.getByTestId("pins")).toHaveTextContent(JSON.stringify({ mile: [7001, 7002], long: [7001] }))
		act(() => togglePin("mile", 7001))
		expect(screen.getByTestId("pins")).toHaveTextContent(JSON.stringify({ mile: [7002], long: [7001] }))
		expect(JSON.parse(localStorage.getItem("uma-team-trials-pins") ?? "{}")).toEqual({ mile: [7002], long: [7001] })
	})

	it("reads what an earlier visit stored, keeping only the five races and whole numbers", () => {
		localStorage.setItem("uma-team-trials-pins", JSON.stringify({ mile: [7001, "x", 2.5], turf: [1], long: "no" }))
		render(<Pins />)
		expect(screen.getByTestId("pins")).toHaveTextContent(JSON.stringify({ mile: [7001] }))
	})

	it("reads nothing pinned from a broken value", () => {
		localStorage.setItem("uma-team-trials-pins", "{not json")
		render(<Pins />)
		expect(screen.getByTestId("pins")).toHaveTextContent("{}")
	})

	it("renders without storage on the server", () => {
		localStorage.setItem("uma-team-trials-pins", JSON.stringify({ mile: [7001] }))
		// The server snapshot: nothing pinned, whatever the device holds.
		expect(renderToString(<Pins />)).toContain("{}")
	})
})
