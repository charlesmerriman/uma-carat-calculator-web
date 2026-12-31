/**
 * The PvP page's Edit view: one event's guide, edited where the reader sees
 * it. Loaded lazily (loadGuideEditor.ts) and drawn only for an account whose
 * `guide_editor` flag is on; every write is checked again by the API.
 *
 * The pieces: the document and its saves (hooks/useGuideDocument.ts), the
 * catalogue (hooks/usePvpCatalogue.ts) that every tile, chip and picker
 * draws from, the document hydrated into the reader's shape
 * (utils/guideDocument.ts) so the reader's own components draw it, and the
 * same checks the server runs, shown while typing.
 *
 * The tab strip is the reader's (Guide, then the five styles); the tab is
 * local to the editor, since the reader's ?style= means a tab with content
 * and an editor opens empty ones.
 */

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react"
import { toast } from "sonner"
import { OguriLoading } from "../../OguriLoading"
import { useOguriLeaves } from "../../../hooks/useOguriLeaves"
import { useCalculatorData } from "../../../services/CalculatorContext"
import { usePvpCatalogue } from "../../../hooks/usePvpCatalogue"
import { useSkillList } from "../../../hooks/useSkillList"
import { withShownSkills } from "../../../utils/skillList"
import { useCardReleases } from "../../../hooks/useCardReleases"
import { useGuideDocument } from "../../../hooks/useGuideDocument"
import { SkillMentionsContext, UmaMentionsContext } from "../skillMentionsContext"
import { PvpGuideView } from "../PvpGuideView"
import { CommunityGuideContext } from "../communityGuideContext"
import { UntrustedTextContext } from "../../info/untrustedText"
import { useHasGuideChangelog } from "../../../hooks/useHasGuideChangelog"
import { useRememberedOpen } from "../../../hooks/useRememberedOpen"
import { GuideEditorContext, type GuideEditorContextType } from "./GuideEditorContext"
import { Checklist } from "./Checklist"
import { EditorHeader, type EditorDialog } from "./EditorHeader"
import { EditorTabs } from "./EditorTabs"
import { GuideTab } from "./GuideTab"
import { StartGuide } from "./StartGuide"
import { StyleTab } from "./StyleTab"
import { ChangelogDialog } from "./ChangelogDialog"
import { ConflictDialog, CopyFromDialog, DeleteDialog, RevisionsDialog, TrackGreensDialog, VisibilityDialog } from "./EditorDialogs"
import { communityCapErrors, errorsByTab, hydrateGuide, missingSummary, rowsByTab, validateDocument, type ChecklistItem, type EditorTab, editorTabsFor } from "../../../utils/guideDocument"
import type { EditorError } from "../../../types/guideDocument"
import type { RaceEvent } from "../../../types"
import type { GuideVisibility } from "../../../types/pvpGuide"
import { scrollBehavior } from "../../../services/motionStore"

/** What the editor is told once a new setting is saved. */
const VISIBILITY_TOASTS: Record<GuideVisibility, string> = {
	private: "Guide is private: only staff can see it.",
	supporters: "Guide is out for supporters.",
	public: "Guide is public.",
}

function Notice({ children }: { children: string }) {
	return <p className="card-panel p-4 text-sm text-gray-300">{children}</p>
}

function GuideEditor({ event, onViewAsVisitor, autosaveMs }: {
	event: RaceEvent
	onViewAsVisitor: () => void
	/** For tests: how long after the last edit the save goes. */
	autosaveMs?: number
}) {
	const editor = useGuideDocument(event, { autosaveMs })
	const catalogue = usePvpCatalogue()
	// Every skill with a name (Japanese when there is no English one), JP-only ones too, for the picker and
	// [[mentions]]. If it fails the editor still works with global's skills.
	const skillList = useSkillList()
	// Rebuilt only when either changes, so the editor's memos (hydration,
	// validation) don't rerun on every render.
	const index = useMemo(
		() => (catalogue.status === "ready" ? { ...withShownSkills(catalogue, skillList), status: "ready" as const } : null),
		[catalogue, skillList]
	)
	const { scenarioData } = useCalculatorData()
	const [tab, setTab] = useState<EditorTab>("guide")
	const [dialog, setDialog] = useState<EditorDialog | null>(null)

	// Ctrl+Z / Ctrl+Shift+Z anywhere in the editor that is not a text box
	// (a text box keeps the browser's own undo of what was typed).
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

	const oguri = useOguriLeaves("pvp/editor", editor.state.status !== "error" && editor.state.status !== "loading" && index !== null)

	if (editor.state.status === "error") return <Notice>{editor.state.message}</Notice>
	if (catalogue.status === "error") return <Notice>The uma and card list didn't load. Reload the page to try again.</Notice>
	if (editor.state.status === "loading" || index === null) {
		return (
			<OguriLoading in="page" ref={oguri}>Loading the editor…</OguriLoading>
		)
	}
	if (editor.state.status === "none" || !editor.document) {
		return <StartGuide event={event} guides={editor.guides} onCreate={editor.create} />
	}

	return (
		<ReadyEditor
			event={event}
			editor={editor}
			index={index}
			scenarios={scenarioData}
			tab={tab}
			onTab={setTab}
			dialog={dialog}
			onDialog={setDialog}
			onViewAsVisitor={onViewAsVisitor}
		/>
	)
}

type Ready = Extract<ReturnType<typeof useGuideDocument>, { document: unknown }>

/** What the editor's body works out once, for the strip and the dialogs above it. */
export interface EditorShared {
	document: NonNullable<Ready["document"]>
	errors: EditorError[]
	missing: ChecklistItem[]
	problemsByTab: ReturnType<typeof errorsByTab>
	beside: boolean
	setBeside: (beside: boolean) => void
	closeDialog: () => void
}

/**
 * Everything under the strip, the same for the site's guide and a player's
 * own (community guides): the checklist, the tabs and their sections, the
 * guide drawn beside on a wide screen, and the conflict dialog. The strip and
 * the dialogs over it are each caller's (`strip`, `dialogs`). `community`
 * leaves the staff-only fields out and adds the caps a player's guide has.
 */
export function EditorBody({ event, editor, index, scenarios, tab, onTab, onDialog, strip, dialogs, community = false }: {
	event: RaceEvent
	editor: Ready
	index: Extract<ReturnType<typeof usePvpCatalogue>, { status: "ready" }>
	scenarios: ReturnType<typeof useCalculatorData>["scenarioData"]
	tab: EditorTab
	onTab: (tab: EditorTab) => void
	/** Closes any open dialog (a checklist jump does). */
	onDialog: (dialog: null) => void
	strip: (shared: EditorShared) => ReactNode
	dialogs?: (shared: EditorShared) => ReactNode
	community?: boolean
}) {
	const document = editor.document as NonNullable<Ready["document"]>
	const releaseFor = useCardReleases(event, index)
	// The guide drawn beside the form on a wide screen, as visitors will see
	// it, updating as you type (review item 18, 2026-11-24). Kept until a reload.
	const [beside, setBeside] = useRememberedOpen("guide-editor-beside")
	const hydrated = useMemo(() => hydrateGuide(document, index, scenarios, editor.serverGuide), [document, index, scenarios, editor.serverGuide])
	// The server's refusal when the last save was refused; the editor's own
	// checks otherwise (and a player's guide's caps), so a problem shows while
	// it is typed.
	const errors: EditorError[] = useMemo(
		() =>
			editor.saveState === "invalid"
				? editor.errors
				: [...validateDocument(document, index), ...(community ? communityCapErrors(document) : [])],
		[document, index, editor.errors, editor.saveState, community]
	)
	const problemsByTab = useMemo(() => errorsByTab(errors, document), [errors, document])
	const rows = useMemo(() => rowsByTab(document), [document])
	const missing = useMemo(() => missingSummary(document), [document])

	const jump = useCallback(
		(target: EditorTab, section: ChecklistItem["section"]) => {
			onTab(target)
			onDialog(null)
			// After the tab has rendered.
			window.setTimeout(() => {
				const id = section === "any" ? null : `editor-${target}-${section}`
				const element = id ? window.document.getElementById(id) : null
				element?.scrollIntoView({ behavior: scrollBehavior(), block: "start" })
			}, 50)
		},
		[onDialog, onTab]
	)

	const context: GuideEditorContextType = useMemo(
		() => ({ document, update: editor.update, index, event, errors, hydrated, releaseFor, community }),
		[document, editor.update, index, event, errors, hydrated, releaseFor, community]
	)
	const shared: EditorShared = { document, errors, missing, problemsByTab, beside, setBeside, closeDialog: () => onDialog(null) }

	return (
		<GuideEditorContext.Provider value={context}>
			<SkillMentionsContext.Provider value={hydrated.skill_mentions ?? {}}>
			<UmaMentionsContext.Provider value={hydrated.uma_mentions ?? {}}>
				<div className={beside ? "2xl:grid 2xl:grid-cols-2 2xl:items-start 2xl:gap-4" : ""}>
				<div className="flex min-w-0 flex-col gap-3">
					{/* The strip pins under the View tabs as the form scrolls, so Undo,
					    Redo and the save line stay in reach halfway down a deck
					    (the team, 2026-11-26). Opaque behind, like the reader's style
					    tabs. Not on a phone, where it wraps to several rows. */}
					<div className="md:sticky md:top-(--pvp-below-tabs,0px) md:z-20 md:-mt-1 md:bg-gray-900 md:pt-1">
						{strip(shared)}
					</div>
					<Checklist missing={missing} errors={problemsByTab} onJump={jump} />
					<EditorTabs tabs={editorTabsFor(document)} tab={tab} rows={rows} errors={problemsByTab} onChange={onTab} />
					<div role="tabpanel" aria-label={tab === "guide" ? "Guide" : tab}>
						{tab === "guide" ? <GuideTab /> : <StyleTab style={tab} />}
					</div>
				</div>
				{beside && (
					<aside
						aria-label="The guide as visitors will see it"
						className="sticky top-[calc(var(--pvp-below-tabs,3.5rem)+0.5rem)] hidden max-h-[calc(var(--pvp-viewport-h,100dvh)-var(--pvp-below-tabs,3.5rem)-1rem)] min-w-0 overflow-y-auto rounded-xl border border-gray-700 p-3 2xl:block"
					>
						{/* The style follows the editor's tab; the Guide tab shows All.
						    A player's guide is drawn as a reader will meet it. The
						    reader's style tabs stick at the page's offset under the View
						    tabs; this box scrolls on its own, so they stick at its top
						    instead of hanging over the umas partway down (minus its p-3,
						    or the umas peek through the padding above them). */}
						<div style={{ "--pvp-below-tabs": "-0.75rem" } as CSSProperties}>
						<UntrustedTextContext.Provider value={community}>
						<CommunityGuideContext.Provider value={community}>
							<PvpGuideView
								guide={hydrated}
								style={tab === "guide" ? "all" : tab}
								onStyleChange={(style) => onTab(style === "all" ? "guide" : style)}
								event={event}
							/>
						</CommunityGuideContext.Provider>
						</UntrustedTextContext.Provider>
						</div>
					</aside>
				)}
				</div>

				{editor.conflict && <ConflictDialog onLoadTheirs={editor.loadTheirs} onKeepMine={editor.keepMine} />}
				{dialogs?.(shared)}
			</UmaMentionsContext.Provider>
			</SkillMentionsContext.Provider>
		</GuideEditorContext.Provider>
	)
}

function ReadyEditor({ event, editor, index, scenarios, tab, onTab, dialog, onDialog, onViewAsVisitor }: {
	event: RaceEvent
	editor: Ready
	index: Extract<ReturnType<typeof usePvpCatalogue>, { status: "ready" }>
	scenarios: ReturnType<typeof useCalculatorData>["scenarioData"]
	tab: EditorTab
	onTab: (tab: EditorTab) => void
	dialog: EditorDialog | null
	onDialog: (dialog: EditorDialog | null) => void
	onViewAsVisitor: () => void
}) {
	const hasChangelog = useHasGuideChangelog(editor.document?.id ?? null)
	return (
		<EditorBody
			event={event}
			editor={editor}
			index={index}
			scenarios={scenarios}
			tab={tab}
			onTab={onTab}
			onDialog={onDialog}
			strip={({ document, errors, beside, setBeside }) => (
				<EditorHeader
					visibility={document.visibility}
					saveState={editor.saveState}
					saveError={editor.saveError}
					problems={errors.length}
					canUndo={editor.canUndo}
					canRedo={editor.canRedo}
					onUndo={editor.undo}
					onRedo={editor.redo}
					onSaveNow={() => void editor.saveNow()}
					onViewAsVisitor={() => {
						void editor.saveNow()
						onViewAsVisitor()
					}}
					beside={beside}
					onBeside={setBeside}
					hasChangelog={hasChangelog}
					onOpen={onDialog}
				/>
			)}
			dialogs={({ document, missing, problemsByTab, closeDialog }) => (
				<>
					{dialog === "visibility" && (
						<VisibilityDialog
							visibility={document.visibility}
							missing={missing}
							errors={problemsByTab}
							onConfirm={async (visibility) => {
								const refused = await editor.setVisibility(visibility)
								if (!refused) toast.success(VISIBILITY_TOASTS[visibility])
								return refused
							}}
							onClose={closeDialog}
						/>
					)}
					{dialog === "copy" && <CopyFromDialog guides={editor.guides} currentId={document.id} runAction={editor.runAction} onClose={closeDialog} />}
					{dialog === "greens" && <TrackGreensDialog runAction={editor.runAction} onClose={closeDialog} />}
					{dialog === "revisions" && (
						<RevisionsDialog
							guideId={document.id}
							onRestore={(old) => {
								editor.restore(old)
								toast.success("Revision restored. It saves in a moment.")
							}}
							onClose={closeDialog}
						/>
					)}
					{dialog === "changelog" && (
						<ChangelogDialog
							guideId={document.id}
							serverGuide={editor.serverGuide}
							saveNow={editor.saveNow}
							refreshReader={editor.refreshReader}
							onClose={closeDialog}
						/>
					)}
					{dialog === "delete" && (
						<DeleteDialog
							isPublished={document.visibility !== "private"}
							onConfirm={async () => {
								const refused = await editor.remove()
								if (!refused) toast.success("Guide deleted.")
								return refused
							}}
							onClose={closeDialog}
						/>
					)}
				</>
			)}
		/>
	)
}

export default GuideEditor
