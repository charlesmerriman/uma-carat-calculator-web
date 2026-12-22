import { describe, expect, it } from "vitest"
import { cardFlags, splitOutfit, tileFlag, tileLines } from "../utils/veteranLook"
import { hasGameNumbers } from "../utils/trainedUmas"
import type { TrainedUma } from "../types/trainedUma"

/** A veteran tile's two lines and the flags on it and her card (components/collection/VeteranList.tsx, VeteranCard.tsx). */

const veteran = (extra: { label?: string; memo?: string; trained_at?: string | null } = {}) => ({
	label: "", memo: "", trained_at: "2026-08-26T12:00:00Z", ...extra,
})

describe("a veteran tile's lines", () => {
	it("splits an alt outfit off the name, and keeps a plain name whole", () => {
		expect(splitOutfit("TM Opera O (New Year)")).toEqual({ name: "TM Opera O", outfit: "New Year" })
		expect(splitOutfit("Oguri Cap")).toEqual({ name: "Oguri Cap", outfit: null })
	})

	it("leads with her label, else her game memo, the uma under it", () => {
		expect(tileLines(veteran({ label: "Ace", memo: "Dirt Pare" }), "Taiki Shuttle")).toEqual({ title: "Ace", sub: "Taiki Shuttle" })
		expect(tileLines(veteran({ memo: "Dirt Pare" }), "Taiki Shuttle")).toEqual({ title: "Dirt Pare", sub: "Taiki Shuttle" })
	})

	it("otherwise names the uma, then her outfit and when she was trained", () => {
		expect(tileLines(veteran(), "TM Opera O (New Year)")).toEqual({ title: "TM Opera O", sub: "New Year · 2026/8/26" })
		expect(tileLines(veteran(), "Oguri Cap")).toEqual({ title: "Oguri Cap", sub: "Trained 2026/8/26" })
		expect(tileLines(veteran({ trained_at: null }), "Oguri Cap")).toEqual({ title: "Oguri Cap", sub: "Entered by hand" })
	})
})

describe("where she came from", () => {
	const from = (source: TrainedUma["source"], extra: Partial<TrainedUma> = {}) =>
		({ source, is_borrowed: false, missing_from_import: false, ...extra }) as TrainedUma
	const texts = (each: TrainedUma) => cardFlags(each).map((flag) => flag.text)

	it("names all three on her card, and only the unusual two on a tile", () => {
		expect(texts(from("import"))).toEqual(["From the game"])
		expect(texts(from("lookup"))).toEqual(["Partner ID"])
		expect(texts(from("manual"))).toEqual(["Entered by hand"])
		expect(tileFlag(from("import"))).toBeNull()
		expect(tileFlag(from("lookup"))?.text).toBe("Partner ID")
		expect(tileFlag(from("manual"))?.text).toBe("By hand")
	})

	it("never calls a looked-up veteran a rental", () => {
		expect(texts(from("lookup", { is_borrowed: true }))).toEqual(["Partner ID"])
		expect(tileFlag(from("lookup", { is_borrowed: true }))?.text).toBe("Partner ID")
	})

	it("counts the game's numbers as the game's from a file or a Partner ID", () => {
		expect((["import", "lookup", "manual"] as const).map((source) => hasGameNumbers({ source }))).toEqual([true, true, false])
	})
})
