/**
 * The share panel's printed preview (motion/max/PicturePrint.tsx): on Max alone,
 * and never in the way of Copy and Download.
 */
import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ShareOption, SharePictureButton } from "../components/share/SharePictureButton"
import { setMotionMode, type MotionMode } from "../services/motionStore"
import { renderNodeToPng } from "../utils/shareImage"

vi.mock("../utils/shareImage", () => ({
	renderNodeToPng: vi.fn(),
	shareSupport: () => ({ copy: true, share: false, preferShare: false }),
	newDrawCache: () => ({}),
	copyImage: vi.fn(),
	downloadImage: vi.fn(),
	shareImageFile: vi.fn(),
}))

const FILE = new Blob(["png"], { type: "image/png" })
let isDrawn: () => void
const small = vi.fn()

beforeEach(() => {
	vi.mocked(renderNodeToPng).mockImplementation(() => new Promise((resolve) => { isDrawn = () => resolve({ blob: FILE, missingArt: 0 }) }))
	vi.stubGlobal("createImageBitmap", small)
	small.mockReset().mockResolvedValue({ width: 254, height: 300, close: () => {} })
})
afterEach(() => {
	vi.unstubAllGlobals()
	localStorage.clear()
	act(() => setMotionMode("normal"))
})

const later = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 60)) })
async function open(mode: MotionMode) {
	setMotionMode(mode)
	render(
		<SharePictureButton
			picture={() => <p>The plan</p>} options={<ShareOption checked={false} onChange={() => {}}>Hide paid carats</ShareOption>} optionsKey="a"
			filename={(stamp) => stamp} shareTitle="Plan" blurb="A picture" buttonClassName="btn"
		/>
	)
	await act(async () => { await import("../motion/max/PicturePrint") })
	fireEvent.click(screen.getByRole("button", { name: "Share picture" }))
	await later()
}
const slot = () => document.querySelector<HTMLElement>(".print-slot")
const copy = () => screen.getByRole("button", { name: "Copy" })

describe("the share picture's preview", () => {
	it.each(["normal", "none"] as const)("isn't there with Animations on %s", async (mode) => {
		await open(mode)
		await act(async () => isDrawn())
		expect(copy()).toBeEnabled()
		expect(slot()).toBeNull()
		expect(small).not.toHaveBeenCalled()
	})

	it("is blank until the picture is made, then shows a small copy of the very same file", async () => {
		await open("max")
		expect(slot()?.dataset.printed).toBeUndefined()
		expect(copy()).toBeDisabled()
		expect(slot()).toHaveTextContent("Making the picture")
		await act(async () => isDrawn())
		expect(screen.queryByText(/Making the picture/)).toBeNull()
		await later()
		expect(small).toHaveBeenCalledWith(FILE, expect.anything())
		expect(slot()?.dataset.printed).toBe("")
	})

	it("switches the buttons on while the small copy is still being made", async () => {
		small.mockReturnValue(new Promise(() => {}))
		await open("max")
		await act(async () => isDrawn())
		expect(copy()).toBeEnabled()
	})

	it("goes when the browser can't make a small copy, and the picture can still be shared", async () => {
		small.mockRejectedValue(new Error("no"))
		await open("max")
		await act(async () => isDrawn())
		await later()
		expect(slot()).not.toBeVisible()
		expect(copy()).toBeEnabled()
	})
})
