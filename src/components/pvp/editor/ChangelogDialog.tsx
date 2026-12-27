/**
 * The guide's changelog as an editor sees it: every entry, newest first, the
 * ones readers never get marked "Editors only", with each line's wording and
 * place in the list theirs to change (notes/guide-changelog-plan.md).
 *
 * Nothing here touches the guide document or its version: the open editor's
 * next save goes through as if the panel had never been opened. What a change
 * does need is the READER'S guide fetched again (`refreshReader`), since a
 * rewording can name a skill that guide's mentions don't hold yet.
 *
 * Unlike the reader's list (GuideChangelog.tsx), two sittings of one day stay
 * two blocks, each with its time: they are deleted and put back one by one.
 *
 * A rolled-up line ("Changed 9 skills on Front.") is deleted by the API line by
 * line, so it comes back as nine deleted lines and nothing says they were one.
 * "Put back all" sends every deleted key of the entry at once, and the one line
 * returns.
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Loader2 } from "lucide-react"
import { GalleryModal } from "../gallery/GalleryModal"
import { InsideHoverContext } from "../hoverPopup"
import { InlineNote } from "../PvpTiles"
import { SkillMentionsContext, UmaMentionsContext } from "../skillMentionsContext"
import { useGuideEditor } from "./GuideEditorContext"
import { MentionField } from "./MentionField"
import { FIELD_ERROR, PRIMARY_BUTTON_SMALL, SECONDARY_BUTTON_SMALL, SMALL_BUTTON, SUBTLE } from "./editorStyles"
import { guideChangelogChange, guideChangelogFetch } from "../../../services/guideEditorFetchCalls"
import { formatDate, formatTime } from "../../../utils/dateFormat"
import { catalogueMentions, uniqueOwners } from "../../../utils/catalogueMentions"
import { knownSkillRefs } from "../../../utils/guideDocument"
import type { ChangelogChange, ChangelogEntry, ChangelogLine, EditorError } from "../../../types/guideDocument"
import type { PvpGuide } from "../../../types/pvpGuide"

/** The API's cap on a reworded line. */
const MAX_LINE = 300
const FAILED = "That didn't go through. Try again in a moment."

/** The state of a row in a word: filled and with no edge, or it reads as one more button. */
const LABEL = "shrink-0 rounded bg-gray-700 px-1.5 py-0.5 text-xs font-semibold text-gray-200"
/** Dimmed only while its request is out. Never `disabled`, which would drop the keyboard's focus. */
const ROW_BUTTON = `${SMALL_BUTTON} shrink-0 font-medium aria-disabled:opacity-50 max-sm:py-1`

/** Messages by the line they belong to ("" for the entry as a whole). */
type Problems = Record<string, string[]>

/**
 * A refusal's messages, each beside its line: a path is `reword.text`, or
 * `show[3]` for the fourth key sent. One with no path we know goes where the
 * press was (`pressed`).
 */
async function refusalProblems(response: Response, change: ChangelogChange, pressed: string): Promise<Problems> {
	const body = (await response.json().catch(() => ({}))) as { error?: unknown; errors?: EditorError[] }
	const problems: Problems = {}
	const say = (key: string, message: string) => {
		problems[key] = [...(problems[key] ?? []), message]
	}
	for (const { path, message } of body.errors ?? []) {
		const [, field, at] = /^(hide|show)\[(\d+)\]/.exec(path) ?? []
		say((field && change[field as "hide" | "show"]?.[Number(at)]) || pressed, message)
	}
	if (Object.keys(problems).length === 0) say(pressed, typeof body.error === "string" && body.error ? body.error : FAILED)
	return problems
}

/** Nothing has the focus any more: the button that had it is gone. */
function focusWasLost(): boolean {
	const active = document.activeElement
	return !active || active === document.body
}

function Problem({ messages }: { messages: string[] | undefined }) {
	return messages?.map((message) => (
		<p key={message} className={FIELD_ERROR} role="alert">
			{message}
		</p>
	))
}

function RewordForm({ line, busy, problems, onSave, onCancel }: {
	line: ChangelogLine
	busy: boolean
	problems: string[] | undefined
	onSave: (text: string) => void
	onCancel: () => void
}) {
	const [text, setText] = useState(line.text)
	const form = useRef<HTMLFormElement>(null)
	useLayoutEffect(() => {
		const field = form.current?.querySelector("textarea")
		field?.focus()
		field?.setSelectionRange(field.value.length, field.value.length)
		// The focus brings the box into view, and not the buttons under it.
		form.current?.scrollIntoView?.({ block: "nearest" })
	}, [])
	const save = () => {
		// Blank would mean the automatic wording, which has its own button.
		if (!text.trim()) return
		if (text.trim() === line.text) onCancel()
		else onSave(text.trim())
	}
	return (
		<form
			ref={form}
			className="flex flex-col gap-2"
			onSubmit={(submit) => {
				submit.preventDefault()
				save()
			}}
			// The field has had the key first: with its list of names open, Enter
			// picks one and Escape closes the list, and both are spent.
			onKeyDown={(key) => {
				if (key.defaultPrevented || key.nativeEvent.isComposing) return
				if (key.key === "Escape") {
					// Or the browser would close the whole panel.
					key.preventDefault()
					onCancel()
				} else if (key.key === "Enter" && key.target instanceof HTMLTextAreaElement) {
					key.preventDefault()
					save()
				}
			}}
		>
			{/* Two rows to read a long line in, but still one line: a pasted break becomes a space. */}
			<MentionField
				label="Wording"
				hideLabel
				multiline
				rows={2}
				maxLength={MAX_LINE}
				value={text}
				onChange={(next) => setText(next.replace(/\s*\n\s*/g, " "))}
				errors={problems}
			/>
			<div className="flex justify-end gap-2">
				<button type="button" className={SECONDARY_BUTTON_SMALL} onClick={onCancel}>
					Cancel
				</button>
				<button type="submit" className={PRIMARY_BUTTON_SMALL} aria-disabled={busy} disabled={!text.trim()}>
					{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
					Save
				</button>
			</div>
		</form>
	)
}

type Send = (change: ChangelogChange, pressed: string) => Promise<boolean>

function Line({ line, entryDeleted, busy, problems, send, clearProblems }: {
	line: ChangelogLine
	/** The whole entry is deleted: its lines are there to read, and it comes back as one. */
	entryDeleted: boolean
	busy: boolean
	problems: string[] | undefined
	send: Send
	clearProblems: () => void
}) {
	const [rewording, setRewording] = useState(false)
	const reword = useRef<HTMLButtonElement>(null)
	// Back to where it was opened from, saved or cancelled; and after "Use the
	// automatic wording", whose button goes with the wording.
	const wasReworded = line.text !== line.automatic
	const before = useRef({ rewording, wasReworded })
	useLayoutEffect(() => {
		const closed = before.current.rewording && !rewording
		const restored = before.current.wasReworded && !wasReworded
		before.current = { rewording, wasReworded }
		if ((closed || restored) && focusWasLost()) reword.current?.focus()
	}, [rewording, wasReworded])

	if (rewording && !line.hidden && !entryDeleted) {
		return (
			<RewordForm
				line={line}
				busy={busy}
				problems={problems}
				onSave={async (text) => {
					if (await send({ reword: { key: line.key, text } }, line.key)) setRewording(false)
				}}
				onCancel={() => {
					clearProblems()
					setRewording(false)
				}}
			/>
		)
	}
	const deleted = line.hidden || entryDeleted
	return (
		<>
			<div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:gap-3">
				{/* Every piece carries the strike itself: a chip is a box of its own,
				    and a line drawn on the words around it stops at its edge. */}
				<p className="min-w-0 flex-1">
					{deleted ? (
						<del className="line-through [&_*]:line-through">
							<InlineNote text={line.text} umaNames />
						</del>
					) : (
						<InlineNote text={line.text} umaNames />
					)}
				</p>
				{!entryDeleted && (
					<div className={`flex flex-wrap items-center gap-1 ${line.hidden ? "" : "-ml-1.5 sm:ml-0"}`}>
						{line.hidden ? (
							<span className={LABEL}>Deleted</span>
						) : (
							<>
								{wasReworded && (
									<button type="button" className={ROW_BUTTON} aria-disabled={busy} onClick={() => void send({ reword: { key: line.key, text: "" } }, line.key)}>
										Use the automatic wording
									</button>
								)}
								<button ref={reword} type="button" className={ROW_BUTTON} onClick={() => setRewording(true)}>
									Reword
								</button>
							</>
						)}
						{/* One button either way, so the focus stays on it. */}
						<button
							key="toggle"
							type="button"
							data-toggle={line.key}
							className={ROW_BUTTON}
							aria-disabled={busy}
							onClick={() => void send(line.hidden ? { show: [line.key] } : { hide: [line.key] }, line.key)}
						>
							{line.hidden ? "Put back" : "Delete"}
						</button>
					</div>
				)}
			</div>
			<Problem messages={problems} />
		</>
	)
}

function Entry({ guideId, entry, onAnswer }: { guideId: number; entry: ChangelogEntry; onAnswer: (entry: ChangelogEntry) => void }) {
	const [problems, setProblems] = useState<Problems>({})
	// What was pressed and not answered yet. One at a time per entry, each
	// after the last one's answer: every answer is the whole entry, and two out
	// at once could land in the wrong order.
	const [pressed, setPressed] = useState<string[]>([])
	const waiting = useRef(new Set<string>())
	const queue = useRef<Promise<unknown>>(Promise.resolve())

	const send: Send = (change, key) => {
		if (waiting.current.has(key)) return Promise.resolve(false)
		waiting.current.add(key)
		setPressed([...waiting.current])
		setProblems({})
		const sent = queue.current.then(async () => {
			try {
				const response = await guideChangelogChange(guideId, entry.id, change)
				if (response.ok) onAnswer((await response.json()) as ChangelogEntry)
				else setProblems(await refusalProblems(response, change, key))
				return response.ok
			} catch (error) {
				console.error(error)
				setProblems({ [key]: [FAILED] })
				return false
			} finally {
				waiting.current.delete(key)
				setPressed([...waiting.current])
			}
		})
		queue.current = sent
		return sent
	}

	// A rolled-up line is another line once it is deleted or put back, so the
	// button that was pressed is gone. The focus goes to what undoes it.
	const box = useRef<HTMLElement>(null)
	const putBackAll = useRef<HTMLButtonElement>(null)
	const shown = useRef(entry)
	useLayoutEffect(() => {
		const before = new Map(shown.current.lines.map((line) => [line.key, line.hidden]))
		shown.current = entry
		if (!focusWasLost()) return
		const moved = entry.lines.find((line) => before.get(line.key) !== line.hidden)
		if (!moved) return
		if (moved.hidden && putBackAll.current) putBackAll.current.focus()
		else [...(box.current?.querySelectorAll<HTMLElement>("[data-toggle]") ?? [])].find((button) => button.dataset.toggle === moved.key)?.focus()
	}, [entry])

	const deletedKeys = entry.lines.filter((line) => line.hidden).map((line) => line.key)
	const heading = `guide-changelog-${entry.id}`
	return (
		<section ref={box} aria-labelledby={heading} className="border-t border-gray-700 pt-3 first:border-t-0 first:pt-0">
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
				<h3 id={heading} className="font-semibold tabular-nums text-gray-100">
					{formatDate(entry.changed_at)} · {formatTime(entry.changed_at)}
				</h3>
				{entry.audience === "internal" && <span className={LABEL}>Editors only</span>}
				{entry.is_hidden && <span className={LABEL}>Deleted</span>}
				<span className="ml-auto flex items-center gap-1">
					{!entry.is_hidden && deletedKeys.length > 1 && (
						<button ref={putBackAll} type="button" className={ROW_BUTTON} aria-disabled={pressed.includes("")} onClick={() => void send({ show: deletedKeys }, "")}>
							Put back all {deletedKeys.length}
						</button>
					)}
					<button key="toggle" type="button" className={ROW_BUTTON} aria-disabled={pressed.includes("")} onClick={() => void send({ is_hidden: !entry.is_hidden }, "")}>
						{entry.is_hidden ? "Put back" : "Delete entry"}
					</button>
				</span>
			</div>
			<Problem messages={problems[""]} />
			<ul className="mt-2 list-disc space-y-2 pl-5 marker:text-gray-500">
				{entry.lines.map((line) => (
					// No bullet beside the wording box: it would sit at the box's foot.
					<li key={line.key} className="has-[form]:list-none">
						<Line
							line={line}
							entryDeleted={entry.is_hidden}
							busy={pressed.includes(line.key)}
							problems={problems[line.key]}
							send={send}
							clearProblems={() => setProblems({})}
						/>
					</li>
				))}
			</ul>
		</section>
	)
}

export function ChangelogDialog({ guideId, serverGuide, saveNow, refreshReader, onClose }: {
	guideId: number
	/** For a chip's version and owner; the catalogue has the rest. */
	serverGuide: PvpGuide | null
	saveNow: () => Promise<void>
	refreshReader: () => Promise<void>
	onClose: () => void
}) {
	const { index } = useGuideEditor()
	const [entries, setEntries] = useState<ChangelogEntry[] | null>(null)
	const [problem, setProblem] = useState(false)

	useEffect(() => {
		const controller = new AbortController()
		;(async () => {
			// The newest entry is the edit still waiting to be saved.
			await saveNow()
			if (controller.signal.aborted) return
			const response = await guideChangelogFetch(guideId, controller.signal)
			if (!response.ok) throw new Error(`GET /pvp-guides/${guideId}/changelog failed: ${response.status}`)
			const body = (await response.json()) as { entries: ChangelogEntry[] }
			if (!controller.signal.aborted) setEntries(body.entries)
		})().catch((error: unknown) => {
			if (controller.signal.aborted) return
			console.error(error)
			setProblem(true)
		})
		return () => controller.abort()
	}, [guideId, saveNow])

	const onAnswer = useCallback(
		(answer: ChangelogEntry) => {
			setEntries((current) => current?.map((entry) => (entry.id === answer.id ? answer : entry)) ?? null)
			// An internal entry is on nobody's page.
			if (answer.audience === "public") void refreshReader()
		},
		[refreshReader]
	)

	// The guide's own mentions hold only what the guide and its public lines
	// name. A line here is often about what has left it, so the names are
	// looked up in the editor's catalogue.
	const mentions = useMemo(
		() =>
			catalogueMentions(
				entries?.flatMap((entry) => entry.lines.map((line) => line.text)) ?? [],
				index,
				uniqueOwners(index),
				knownSkillRefs(serverGuide)
			),
		[entries, index, serverGuide]
	)

	return (
		<GalleryModal title="Changelog" wide onClose={onClose}>
			<SkillMentionsContext.Provider value={mentions.skills}>
			<UmaMentionsContext.Provider value={mentions.umas}>
			{/* A chip's popup would open on the page, behind this dialog, and make
			    every chip a stop on the way to the buttons. */}
			<InsideHoverContext.Provider value={true}>
				<div className="flex flex-col gap-4 text-sm text-gray-300">
					{entries === null && !problem && (
						<p className="flex items-center gap-2 text-gray-400" role="status">
							<Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
							Loading…
						</p>
					)}
					{problem && (
						<p className={FIELD_ERROR} role="alert">
							The changelog didn't load.
						</p>
					)}
					{entries?.length === 0 && <p className={SUBTLE}>No changes yet.</p>}
					{entries?.map((entry) => (
						<Entry key={entry.id} guideId={guideId} entry={entry} onAnswer={onAnswer} />
					))}
				</div>
			</InsideHoverContext.Provider>
			</UmaMentionsContext.Provider>
			</SkillMentionsContext.Provider>
		</GalleryModal>
	)
}
