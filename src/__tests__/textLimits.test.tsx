/**
 * How long a comment, a PvP team's note and a veteran's note may be, box by box
 * (hooks/useLimit.ts). The planner's own notes: BannerNote.test.tsx. The rule
 * in every row: the account's limit, or the length the text already has when a
 * pledge that ended left it longer.
 */

import { fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { MemoryRouter } from "react-router-dom"
import { describe, expect, it, vi } from "vitest"
import { TeamNotes } from "../components/pvp/TeamNotes"
import { GalleryComments } from "../components/pvp/gallery/GalleryComments"
import { LaneNote, VeteranLaneNote } from "../components/team-trials/NoteBox"
import { AuthContext, type AuthContextType } from "../services/AuthContext"
import { accountWithLimits } from "../test/accountWithLimits"
import { TestQueryProvider } from "../test/TestQueryProvider"
import type { GalleryComment } from "../types/gallery"

const FREE = accountWithLimits()
const SUPPORTER = accountWithLimits({ pvp_note_length: 2000, comment_length: 1000 })
const as = (auth: AuthContextType, page: ReactNode) =>
	render(<AuthContext.Provider value={auth}>{page}</AuthContext.Provider>)
const box = (name: string) => screen.getByRole<HTMLTextAreaElement>("textbox", { name })

describe("a note on a PvP team", () => {
	const open = (auth: AuthContextType, length: number) => {
		as(auth, <TeamNotes notes={[{ text: "x".repeat(length), color: "yellow" }]} onChange={vi.fn()} />)
		fireEvent.click(screen.getByRole("button", { name: "Write in note" }))
	}

	it.each([
		["a free account", FREE, 950, 1000, "950 / 1000"],
		["a supporter", SUPPORTER, 1950, 2000, "1950 / 2000"],
		["a pledge that ended", FREE, 1600, 1600, "1600 / 1000"],
	])("stops %s where the save would", (_who, auth, length, cap, counter) => {
		open(auth, length)
		expect(box("Note")).toHaveAttribute("maxlength", String(cap))
		expect(screen.getByText(counter)).toBeInTheDocument()
	})
})

describe("notes in Team Trials", () => {
	it("gives a veteran's the account's length, and leaves a planned uma's at 1,000", () => {
		as(SUPPORTER, <VeteranLaneNote value="" onSave={vi.fn()} />)
		expect(box("Note")).toHaveAttribute("maxlength", "2000")
		document.body.replaceChildren()
		as(SUPPORTER, <LaneNote value="" onSave={vi.fn()} />)
		expect(box("Note")).toHaveAttribute("maxlength", "1000")
	})

	it("keeps a veteran's long note after the pledge ended", () => {
		as(FREE, <VeteranLaneNote value={"x".repeat(1600)} onSave={vi.fn()} />)
		expect(box("Note")).toHaveAttribute("maxlength", "1600")
	})
})

describe("a comment", () => {
	const mine = {
		id: 1, state: "ok", body: "x".repeat(900), created_at: "2026-12-28T00:00:00Z", edited: false, earlier_version: false,
		is_author: false, is_mine: true, poster: { display_name: "Me" }, score: 0, my_vote: null, replies: [],
	} as unknown as GalleryComment
	const thread = {
		key: ["thread"],
		fetchPage: async () => Response.json({ count: 1, page: 1, has_more: false, results: [mine] }),
	} as unknown as Parameters<typeof GalleryComments>[0]["source"]
	const show = (auth: AuthContextType) =>
		as(
			{ ...auth, account: { ...auth.account!, display_name: "Me" } },
			<TestQueryProvider>
				<MemoryRouter>
					<GalleryComments source={thread} linked={null} />
				</MemoryRouter>
			</TestQueryProvider>
		)

	it.each([
		["a free account", FREE, 500, 900],
		["a supporter", SUPPORTER, 1000, 1000],
	])("lets %s write up to the limit, and an edit be as long as it was", async (_who, auth, written, edited) => {
		show(auth)
		expect(box("Your comment")).toHaveAttribute("maxlength", String(written))
		fireEvent.click(await screen.findByRole("button", { name: /^Edit/ }))
		expect(box("Edit your comment")).toHaveAttribute("maxlength", String(edited))
	})
})
