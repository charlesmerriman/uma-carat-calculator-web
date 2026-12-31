import { describe, expect, it } from "vitest"
import { smallCopy, widthInClass } from "../utils/smallArt"

describe("smallCopy", () => {
	it("offers both files one pixel apart, so the browser changes over where the copy runs out", () => {
		expect(smallCopy("s.webp", "f.webp", 192, 60)).toEqual({ srcSet: "s.webp 192w, f.webp 193w", sizes: "60px" })
	})

	it("passes on a width that changes with the window", () => {
		expect(smallCopy("s.webp", "f.webp", 192, "(min-width: 48rem) 80px, 64px").sizes).toBe("(min-width: 48rem) 80px, 64px")
	})

	it("offers nothing until there is a copy, or when nobody knows the width", () => {
		expect(smallCopy(null, "f.webp", 192, 60)).toEqual({})
		expect(smallCopy(undefined, "f.webp", 192, 60)).toEqual({})
		expect(smallCopy("s.webp", "f.webp", 192, null)).toEqual({})
	})
})

describe("widthInClass", () => {
	it.each([
		["w-14", 56],
		["h-5 w-5 shrink-0", 20],
		["h-14", 56],
		["w-9.5 shrink-0", 38],
		["w-[5.25rem]", 84],
		// The widest of the two, so the picture is never too small for either.
		["w-16 shrink-0 md:w-20", 80],
		["size-6.5 rounded-md sm:size-7.5", 30],
	])("reads %s as %i pixels", (className, width) => {
		expect(widthInClass(className)).toBe(width)
	})

	it.each(["", "rounded-md", "w-full", "h-full", "w-[2.4em]", "w-full max-w-24 sm:w-18", "enc-tile__art"])("knows no width in %j", (className) => {
		expect(widthInClass(className)).toBeNull()
	})
})
