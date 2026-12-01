/**
 * A player's own guide, edited (community guides, notes/community-guides-plan.md,
 * PR 4). The site editor's body, unchanged (EditorBody: the checklist, the
 * tabs, every section's editor, the guide beside), over a writer's strip of
 * its own, and the document's loads and saves pointed at the writer's routes
 * (useGuideDocument's `source`). Loaded lazily (loadCommunityWriter.ts), so
 * the editor and dnd-kit stay out of a reader's bundle.
 *
 * What differs from the site's editor, and why:
 *   - The strip: a title (it is the post's caption), Posted / Not posted, and
 *     Post or "Update my post" in place of Visibility. A post is a frozen
 *     copy (backend guide_gallery.publish), so the copy keeps saving while
 *     the post stays as it was until the writer updates it.
 *   - No staff fields ("Under construction", notes for editors) and the caps
 *     a player's guide has, both through `community` on EditorBody.
 *   - The More menu: start over from a copy, take the post down, delete. No
 *     sheet, no track greens, no revisions.
 *   - "View as a reader" draws the last save as the server rendered it, with
 *     the community reader's rules (no pictures or links in its text).
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { ArrowLeft, Columns2, Eye, Loader2, MoreHorizontal, PenLine, Redo2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { useQueryClient } from "@tanstack/react-query"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { useAccount } from "../../../services/AuthContext"
import { usePvpCatalogue } from "../../../hooks/usePvpCatalogue"
import { useSkillList } from "../../../hooks/useSkillList"
import { withShownSkills } from "../../../utils/skillList"
import { useGuideDocument, type GuideDocumentSource } from "../../../hooks/useGuideDocument"
import { refusalText } from "../../../services/galleryFetchCalls"
import { failureText, rememberPublished, useTakeDownPost } from "../../../services/galleryQueries"
import { forgetMyGuides, useMyGuides } from "../../../services/communityGuideQueries"
import { myGuideDelete, myGuideFetch, myGuidePublish, myGuideSave, myGuideStartOver } from "../../../services/guideGalleryFetchCalls"
import { refForRaceEvent, sameEvent } from "../../../utils/pvpEvent"
import { PvpGuideView } from "../PvpGuideView"
import { CommunityGuideContext } from "../communityGuideContext"
import { UntrustedTextContext } from "../../info/untrustedText"
import { EditorBody } from "./GuideEditor"
import { SaveLine } from "./EditorHeader"
import { ACTION_BUTTON, INPUT, PRIMARY_BUTTON, SECONDARY_BUTTON } from "./editorStyles"
import { ConfirmDialog, PostGuideDialog, StartOverDialog } from "./CommunityWriterDialogs"
import { FormattingHelp } from "./FormattingHelp"
import { canStartFromSiteGuide } from "../../../hooks/usePvpAccess"
import type { EditorTab } from "../../../utils/guideDocument"
import type { CommunityGuideDocument, GuideDocument } from "../../../types/guideDocument"
import type { RaceEvent } from "../../../types"
import type { AnyGalleryPost } from "../../../types/gallery"
import type { PvpGuide } from "../../../types/pvpGuide"

type WriterDialog = "post" | "start-over" | "take-down" | "delete"

const TITLE_MAX = 140
const LOAD_FAILED = "Your guide didn't load."
const TRY_AGAIN = "That didn't go through. Try again in a moment."
const UNSAVED = "Your last change didn't save. Fix what the editor shows, then try again."

/** What the writer's routes answer for a load, a save and a start-over. */
interface WriterAnswer {
	document: CommunityGuideDocument
	guide: PvpGuide
}

type ReadyEditor = Extract<ReturnType<typeof useGuideDocument>, { document: unknown }>

function Notice({ children }: { children: string }) {
	return <p className="rounded-xl border border-edge bg-gray-800/60 p-4 text-sm text-gray-300">{children}</p>
}

function CommunityGuideWriter({ event, guideId, onClose, autosaveMs }: {
	event: RaceEvent
	guideId: number
	/** Back to the community guides list. */
	onClose: () => void
	/** For tests: how long after the last edit the save goes. */
	autosaveMs?: number
}) {
	// The writer is keyed by the guide (PvpGuidePage), and the hook keeps the
	// first source it is given, so this is built once.
	const source = useMemo<GuideDocumentSource>(
		() => ({
			load: async (signal) => {
				const response = await myGuideFetch(guideId, signal)
				if (!response.ok) throw new Error(await refusalText(response, LOAD_FAILED))
				return (await response.json()) as WriterAnswer
			},
			put: (id, body) => myGuideSave(id, body),
		}),
		[guideId]
	)
	const editor = useGuideDocument(event, { autosaveMs, source })
	const catalogue = usePvpCatalogue()
	const skillList = useSkillList()
	const index = useMemo(
		() => (catalogue.status === "ready" ? { ...withShownSkills(catalogue, skillList), status: "ready" as const } : null),
		[catalogue, skillList]
	)
	const { scenarioData } = useCalculatorData()
	const [tab, setTab] = useState<EditorTab>("guide")
	const [dialog, setDialog] = useState<WriterDialog | null>(null)
	const [reading, setReading] = useState(false)

	// Ctrl+Z / Ctrl+Shift+Z outside a text box, as in the site's editor.
	useEffect(() => {
		const onKey = (key: KeyboardEvent) => {
			if (!(key.ctrlKey || key.metaKey) || key.key.toLowerCase() !== "z") return
			const target = key.target as HTMLElement | null
			if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return
			key.preventDefault()
			if (key.shiftKey) editor.redo()
			else editor.undo()
		}
		window.addEventListener("keydown", onKey)
		return () => window.removeEventListener("keydown", onKey)
	}, [editor])

	const back = (
		<button type="button" onClick={onClose} className="inline-flex items-center gap-1 self-start text-sm text-brand transition hover:text-brand/75">
			<ArrowLeft className="h-4 w-4" aria-hidden="true" />
			All community guides
		</button>
	)

	if (editor.state.status === "error") {
		return (
			<div className="flex flex-col gap-3">
				{back}
				<Notice>{editor.state.message}</Notice>
			</div>
		)
	}
	if (catalogue.status === "error") return <Notice>The uma and card list didn't load. Reload the page to try again.</Notice>
	if (editor.state.status !== "ready" || !editor.document || index === null) {
		return (
			<div className="flex flex-col gap-3">
				{back}
				<div className="flex items-center gap-2 text-sm text-gray-400" role="status">
					<Loader2 className="h-4 w-4 animate-spin" />
					Loading your guide…
				</div>
			</div>
		)
	}

	// The address keeps `draft` when the event picker moves on: a guide is
	// written for one event, and drawn under another it would be checked and
	// labelled against the wrong one.
	const loaded = editor.document as CommunityGuideDocument
	if (!sameEvent({ kind: loaded.kind, id: loaded.event }, refForRaceEvent(event))) {
		return (
			<div className="flex flex-col gap-3">
				{back}
				<Notice>This guide is for another event. Pick that event to keep writing it.</Notice>
			</div>
		)
	}

	return (
		<ReadyWriter
			event={event}
			editor={editor as ReadyEditor}
			index={index}
			scenarios={scenarioData}
			tab={tab}
			onTab={setTab}
			dialog={dialog}
			onDialog={setDialog}
			reading={reading}
			onReading={setReading}
			back={back}
			onClose={onClose}
		/>
	)
}

function ReadyWriter({ event, editor, index, scenarios, tab, onTab, dialog, onDialog, reading, onReading, back, onClose }: {
	event: RaceEvent
	editor: ReadyEditor
	index: Parameters<typeof EditorBody>[0]["index"]
	scenarios: ReturnType<typeof useCalculatorData>["scenarioData"]
	tab: EditorTab
	onTab: (tab: EditorTab) => void
	dialog: WriterDialog | null
	onDialog: (dialog: WriterDialog | null) => void
	reading: boolean
	onReading: (reading: boolean) => void
	back: ReactNode
	onClose: () => void
}) {
	const ref = refForRaceEvent(event)
	const queryClient = useQueryClient()
	const { account } = useAccount()
	const mine = useMyGuides(ref)
	const takeDown = useTakeDownPost()
	const document = editor.document as CommunityGuideDocument
	const others = (mine.data?.guides ?? []).filter((guide) => guide.id !== document.id)
	const { takeAnswer } = editor

	/** This guide as the server has it now: a post or a take-down changes its post fields. */
	const reload = useCallback(async () => {
		const response = await myGuideFetch(document.id)
		if (response.ok) takeAnswer((await response.json()) as WriterAnswer)
	}, [document.id, takeAnswer])

	// Each answers a refusal's text for its dialog, or null once it went through.
	const post = async (): Promise<string | null> => {
		const wasPosted = document.post !== null
		// The post is made from what the server holds, so the last edit goes
		// first, and a refused save stops it: posting then would put up the
		// older copy under a "posted" toast.
		await editor.saveNow()
		if (editor.latest().unsaved) return UNSAVED
		try {
			const response = await myGuidePublish(document.id)
			if (!response.ok) return refusalText(response, "Your guide couldn't be posted. Try again in a moment.")
			rememberPublished(queryClient, (await response.json()) as AnyGalleryPost)
			forgetMyGuides(queryClient, ref)
			await reload()
			// After the dialog closes, so it is not hidden under it.
			window.setTimeout(() => toast.success(wasPosted ? "Your post is updated." : "Your guide is posted."), 0)
			return null
		} catch {
			return "Your guide couldn't be posted. Try again in a moment."
		}
	}

	const startOver = async (start: "official" | number): Promise<string | null> => {
		await editor.saveNow()
		// The save bumps the version, and `document` is from before it.
		const { document: current, unsaved } = editor.latest()
		if (unsaved || !current) return UNSAVED
		try {
			const response = await myGuideStartOver(current.id, current.version, start)
			if (!response.ok) return refusalText(response, TRY_AGAIN)
			takeAnswer((await response.json()) as WriterAnswer)
			window.setTimeout(() => toast.success("Your guide starts over from the copy."), 0)
			return null
		} catch {
			return TRY_AGAIN
		}
	}

	const takeDownPost = async (): Promise<string | null> => {
		if (!document.post) return null
		try {
			await takeDown.mutateAsync(document.post)
			forgetMyGuides(queryClient, ref)
			await reload()
			window.setTimeout(() => toast.success("Your post is down. Your guide is still here."), 0)
			return null
		} catch (error) {
			return failureText(error, "Your post couldn't be taken down. Try again in a moment.")
		}
	}

	const remove = async (): Promise<string | null> => {
		try {
			const response = await myGuideDelete(document.id)
			if (response.status !== 204) return refusalText(response, "Your guide couldn't be deleted.")
			forgetMyGuides(queryClient, ref)
			toast.success("Guide deleted.")
			onClose()
			return null
		} catch {
			return "Your guide couldn't be deleted."
		}
	}

	// An account that may read but not write (blocked from posting) gets its
	// guide read-only: every save would be refused. A post can still come down.
	const locked = mine.data?.can_write === false
	if (reading || locked) {
		return (
			<div className="flex flex-col gap-4">
				{locked && back}
				<div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-gray-800/60 px-3 py-2">
					<span className="font-semibold text-gray-100">{document.title || "Untitled guide"}</span>
					{locked ? (
						<>
							<span className="text-sm text-gray-300">You can't edit or post guides right now.</span>
							{document.post && (
								<button type="button" className={`${SECONDARY_BUTTON} ml-auto`} onClick={() => onDialog("take-down")}>
									Take my post down
								</button>
							)}
						</>
					) : (
						<button type="button" className={`${PRIMARY_BUTTON} ml-auto`} onClick={() => onReading(false)}>
							<PenLine className="h-4 w-4" aria-hidden="true" />
							Back to editing
						</button>
					)}
				</div>
				{dialog === "take-down" && (
					<ConfirmDialog
						title="Take your post down?"
						body="Readers stop seeing it, and its votes and comments go with it. Your guide stays here."
						confirm="Take it down"
						onConfirm={takeDownPost}
						onClose={() => onDialog(null)}
					/>
				)}
				{editor.serverGuide ? (
					<UntrustedTextContext.Provider value={true}>
						<CommunityGuideContext.Provider value={true}>
							<PvpGuideView
								guide={editor.serverGuide}
								style={tab === "guide" ? "all" : tab}
								onStyleChange={(style) => onTab(style === "all" ? "guide" : style)}
								event={event}
							/>
						</CommunityGuideContext.Provider>
					</UntrustedTextContext.Provider>
				) : (
					<Notice>Your guide shows here once it has saved.</Notice>
				)}
			</div>
		)
	}

	return (
		<div className="flex flex-col gap-3">
			{back}
			<EditorBody
				event={event}
				editor={editor}
				index={index}
				scenarios={scenarios}
				tab={tab}
				onTab={onTab}
				onDialog={onDialog}
				community
				strip={({ errors, beside, setBeside }) => (
					<WriterStrip
						document={document}
						saveState={editor.saveState}
						saveError={editor.saveError}
						problems={errors.length}
						canUndo={editor.canUndo}
						canRedo={editor.canRedo}
						onUndo={editor.undo}
						onRedo={editor.redo}
						onSaveNow={() => void editor.saveNow()}
						// The title saves with the document (backend guide_gallery.save).
						onTitle={(title) => editor.update((current) => ({ ...current, title }) as GuideDocument)}
						onRead={() => {
							void editor.saveNow()
							onReading(true)
						}}
						beside={beside}
						onBeside={setBeside}
						canStartOver={Boolean(event.has_guide) || others.length > 0}
						onOpen={onDialog}
					/>
				)}
				dialogs={() => (
					<>
						{dialog === "post" && (
							<PostGuideDialog
								displayName={account?.display_name ?? ""}
								title={document.title}
								posted={document.post !== null}
								onPost={post}
								onClose={() => onDialog(null)}
							/>
						)}
						{dialog === "start-over" && (
							<StartOverDialog hasSiteGuide={canStartFromSiteGuide(event)} guides={others} onStart={startOver} onClose={() => onDialog(null)} />
						)}
						{dialog === "take-down" && (
							<ConfirmDialog
								title="Take your post down?"
								body="Readers stop seeing it, and its votes and comments go with it. Your guide stays here, and you can post it again."
								confirm="Take it down"
								onConfirm={takeDownPost}
								onClose={() => onDialog(null)}
							/>
						)}
						{dialog === "delete" && (
							<ConfirmDialog
								title="Delete this guide?"
								body="It's gone for good, and it can't be brought back."
								confirm="Delete it"
								onConfirm={remove}
								onClose={() => onDialog(null)}
							/>
						)}
					</>
				)}
			/>
		</div>
	)
}

/**
 * The strip over the writer: the title, Posted or Not posted, the save line,
 * undo and redo, View as a reader, Post or Update my post, and the More menu.
 */
function WriterStrip({ document, saveState, saveError, problems, canUndo, canRedo, onUndo, onRedo, onSaveNow, onTitle, onRead, beside, onBeside, canStartOver, onOpen }: {
	document: CommunityGuideDocument
	saveState: ReadyEditor["saveState"]
	saveError: string | null
	problems: number
	canUndo: boolean
	canRedo: boolean
	onUndo: () => void
	onRedo: () => void
	onSaveNow: () => void
	onTitle: (title: string) => void
	onRead: () => void
	beside: boolean
	onBeside: (beside: boolean) => void
	canStartOver: boolean
	onOpen: (dialog: WriterDialog) => void
}) {
	const menu = useRef<HTMLDetailsElement>(null)
	const posted = document.post !== null
	// A refused save, a conflict or a problem on screen is settled first.
	const blocked = saveState === "invalid" || saveState === "conflict" || problems > 0
	// Something to send: never posted, or changed since (saved or about to be).
	const canPost = !blocked && (!posted || document.changed_since_posted || saveState !== "saved")
	const choose = (dialog: WriterDialog) => {
		if (menu.current) menu.current.open = false
		onOpen(dialog)
	}
	// A posted guide can't be deleted (the API answers "Take the post down
	// first."), so the menu offers the take-down in its place.
	const items: Array<[WriterDialog, string]> = [
		...(canStartOver ? [["start-over", "Start over from a copy"] satisfies [WriterDialog, string]] : []),
		posted ? ["take-down", "Take my post down"] : ["delete", "Delete this guide"],
	]
	return (
		<div className="flex flex-col gap-2 rounded-xl border border-edge bg-gray-800/60 px-3 py-2">
			<label className="flex flex-col gap-1 text-xs font-medium text-gray-400">
				Title
				<input
					type="text"
					value={document.title}
					maxLength={TITLE_MAX}
					onChange={(change) => onTitle(change.target.value)}
					placeholder="Give your guide a title"
					className={`${INPUT} text-base font-semibold text-gray-100`}
				/>
			</label>
			<div className="flex flex-wrap items-center gap-2">
				<span
					className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
						posted ? "border-brand/50 bg-brand/10 text-brand" : "border-staging/60 bg-staging/10 text-gray-100"
					}`}
				>
					{posted ? (document.changed_since_posted ? "Posted, edited since" : "Posted") : "Not posted"}
				</span>
				<SaveLine saveState={saveState} saveError={saveError} problems={problems} />
				<span className="ml-auto flex flex-wrap items-center gap-1.5">
					<button type="button" className={ACTION_BUTTON} title="Ctrl+Z" disabled={!canUndo} onClick={onUndo}>
						<Undo2 className="h-4 w-4" aria-hidden="true" />
						Undo
					</button>
					<button type="button" className={ACTION_BUTTON} title="Ctrl+Shift+Z" disabled={!canRedo} onClick={onRedo}>
						<Redo2 className="h-4 w-4" aria-hidden="true" />
						Redo
					</button>
					{(saveState === "pending" || saveState === "error") && (
						<button type="button" className={SECONDARY_BUTTON} onClick={onSaveNow}>
							Save now
						</button>
					)}
					<button type="button" className={ACTION_BUTTON} onClick={onRead}>
						<Eye className="h-4 w-4" aria-hidden="true" />
						View as a reader
					</button>
					<FormattingHelp />
					<button type="button" className={`${ACTION_BUTTON} hidden 2xl:inline-flex`} aria-pressed={beside} onClick={() => onBeside(!beside)}>
						<Columns2 className="h-4 w-4" aria-hidden="true" />
						{beside ? "Hide the guide" : "Guide beside"}
					</button>
					<button
						type="button"
						className={PRIMARY_BUTTON}
						disabled={!canPost}
						title={blocked ? "Fix the problems first." : undefined}
						onClick={() => onOpen("post")}
					>
						{posted ? "Update my post" : "Post my guide"}
					</button>
					<details ref={menu} className="relative">
						<summary className={`${ACTION_BUTTON} cursor-pointer list-none [&::-webkit-details-marker]:hidden`} aria-label="More actions">
							<MoreHorizontal className="h-4 w-4" aria-hidden="true" />
							More
						</summary>
						<ul className="absolute right-0 top-full z-30 mt-1 w-56 rounded-lg border border-gray-600 bg-gray-900 py-1 text-sm shadow-lg" role="menu">
							{items.map(([dialog, label]) => (
								<li key={dialog} role="none">
									<button
										type="button"
										role="menuitem"
										onClick={() => choose(dialog)}
										className={`block w-full px-3 py-1.5 text-left transition hover:bg-gray-800 ${dialog === "start-over" ? "text-gray-200" : "text-highlight"}`}
									>
										{label}
									</button>
								</li>
							))}
						</ul>
					</details>
				</span>
			</div>
		</div>
	)
}

export default CommunityGuideWriter
