/** What a link opened gets its edge drawn once, and only with the code there from the first draw. */
import { render } from "@testing-library/react"
import { useRef } from "react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { markLanding, useLanding, useLandingAhead } from "../hooks/useLanding"
import { setMotionMode } from "../services/motionStore"

const motion = vi.hoisted(() => ({ stop: vi.fn(), landOn: vi.fn(), markHeading: vi.fn() }))
vi.mock("../motion/landing", () => ({ landOn: motion.landOn.mockReturnValue(motion.stop), markHeading: motion.markHeading }))

function Card({ focus }: { focus: string | null }) {
	const card = useRef<HTMLDivElement>(null)
	useLanding(card, focus)
	return <div ref={card}><p className={focus ? "outline-brand" : ""}>Card</p></div>
}
function Ahead() {
	useLandingAhead()
	return null
}

beforeEach(() => vi.clearAllMocks())
afterEach(() => setMotionMode("none"))

// First, while nothing has fetched the code yet: a module that has arrived stays for the whole file.
it("does nothing under None, not even fetch it, and leaves an edge that is already showing", async () => {
	render(<><Ahead /><Card focus="banner-7" /></>)
	markLanding(document.createElement("h2"))
	await new Promise((done) => setTimeout(done, 250))
	setMotionMode("normal")
	const { rerender } = render(<Card focus="banner-7" />)
	await vi.dynamicImportSettled()
	rerender(<Card focus="banner-7" />)
	expect(motion.landOn).not.toHaveBeenCalled()
	expect(motion.markHeading).not.toHaveBeenCalled()
})

it("draws the edge of what is in the address, and ends it when that changes or the page goes", async () => {
	setMotionMode("normal")
	render(<Ahead />)
	await new Promise((done) => setTimeout(done, 250))
	await vi.dynamicImportSettled()
	const { rerender, unmount, container } = render(<Card focus={null} />)
	expect(motion.landOn).not.toHaveBeenCalled()
	rerender(<Card focus="banner-7" />)
	expect(motion.landOn).toHaveBeenCalledExactlyOnceWith(container.querySelector("p"))
	rerender(<Card focus="banner-7" />)
	expect(motion.landOn).toHaveBeenCalledOnce()
	unmount()
	expect(motion.stop).toHaveBeenCalledOnce()
})

it("marks a heading a jump goes to", async () => {
	setMotionMode("normal")
	const heading = document.createElement("h2")
	markLanding(heading)
	await vi.waitFor(() => expect(motion.markHeading).toHaveBeenCalledWith(heading))
})
