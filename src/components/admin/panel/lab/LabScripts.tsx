/**
 * The Lab's Scripts (notes/data-lab-plan.md, PR 10, Design 2 "A script
 * proposes, the server decides"): JavaScript the editor writes, or has an AI
 * tool write from the brief, run over a copy of the data to work out many
 * changes at once.
 *
 * WHAT A RUN CAN DO, AND WHERE EACH LIMIT LIVES:
 * - It runs in the cage (scriptCage.ts): a sandboxed frame with no origin and
 *   no network, in a Worker the page stops after ten seconds. Never on the
 *   server, never in this page.
 * - What comes out is text to print and changes DESCRIBED. scriptChanges.ts
 *   checks each against the snapshot and builds the cells itself.
 * - Nothing is staged by running. "Send to Review" stages the run's cells in
 *   services/labChanges.ts, the same store the Sheet fills, and Review is
 *   still the only place they are published (after the server's dry run).
 * - On this screen a script never runs by itself: Run is a button.
 * - Save keeps the script on the server for the whole team (PR 13,
 *   services/labScripts.ts). The server stores the text and never runs it.
 *   Only its saver or an owner can change or remove one; anyone else's Save
 *   makes a copy. The script being typed stays on the device.
 * - "Runs as: Check" marks a script the Checks screen runs for every editor,
 *   read-only (scriptChecks.ts). Run here uses the same read-only mode and
 *   lists what it flagged, with nothing to send to Review, so its author sees
 *   it first.
 *
 * The three big tables (skills, support cards, umas) are not in the
 * snapshot; a script gets one only when its box is ticked, and `table()` of
 * one that is not loaded says so by name.
 */

import { Component, Suspense, lazy, useMemo, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router-dom"
import { ArrowRight, ClipboardCheck, ClipboardCopy, Play, Save, Trash2, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { useAccount } from "../../../../services/AuthContext"
import { nextNewId, stageCells, useLabChanges } from "../../../../services/labChanges"
import { useQueryClient } from "@tanstack/react-query"
import { SCRIPT_NAME_MAX, useLabScripts, type LabScriptKind } from "../../../../services/labScripts"
import { useLabTable, type LabSnapshot, type LabTable } from "../../../../services/labSnapshot"
import { removeLabScript, saveLabScript, useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_PRIMARY, ADMIN_SMALL, adminCount, capitalize } from "../../form/adminStyles"
import { RECIPES } from "./recipes"
import { cellSayer } from "./reviewModel"
import { scriptBrief } from "./scriptBrief"
import { SCRIPT_TIMEOUT_MS, runInCage, type CageResult } from "./scriptCage"
import { acceptScript, type Accepted } from "./scriptChanges"
import { runCheck, tookText, type Flagged } from "./scriptChecks"
import { useOpenRecord } from "./openRecord"
import { loadShelf, storeShelf, withoutSaved, type ScriptShelf } from "./scriptStore"

/** The editor proper (CodeMirror), a chunk of its own: only this screen needs it. */
const ScriptEditor = lazy(() => import("./ScriptEditor"))

/** Draws the plain text box in the editor's place if the editor's chunk can't load or can't start. */
class EditorOrBox extends Component<{ box: ReactNode; children: ReactNode }, { failed: boolean }> {
	state = { failed: false }

	static getDerivedStateFromError() {
		return { failed: true }
	}

	render() {
		return this.state.failed ? this.props.box : this.props.children
	}
}

/** How many of a run's changes, and of its refusals, are listed before the count takes over. */
const LISTED = 40

/** What a run as a check shows: nothing in it can be sent to Review. */
const NOTHING_STAGED: Accepted = { cells: [], refused: [] }

interface Run {
	result: Pick<CageResult, "error" | "logs" | "tables">
	accepted: Accepted
	/** Set for a run as a check: the rows it flagged, and how long it took. */
	flagged: (Flagged & { ms: number }) | null
	/** Set once the run's cells went to Review. */
	sent: boolean
}

export const LabScripts = ({ snapshot }: { snapshot: LabSnapshot }) => {
	const { account } = useAccount()
	const handle = account?.username ?? null
	// Keyed by account: another account's scripts are another shelf, read afresh.
	return <Scripts key={handle ?? ""} handle={handle} snapshot={snapshot} />
}

const Scripts = ({ snapshot, handle }: { snapshot: LabSnapshot; handle: string | null }) => {
	const schema = useSiteAdminSchema()
	const staged = useLabChanges()

	// Read from the device as the screen opens. The Lab is in the admin chunk, which never renders on a server.
	const [shelf, setShelf] = useState<ScriptShelf>(() => loadShelf(handle))
	const keep = (next: ScriptShelf) => {
		setShelf(next)
		storeShelf(handle, next)
	}
	// From the editor, whose callback outlives a render: always over the newest shelf.
	const keepDraft = (draft: string) => {
		setShelf((current) => {
			const next = { ...current, draft }
			storeShelf(handle, next)
			return next
		})
	}
	const [name, setName] = useState("")

	// The team's saved scripts, from the server. Keyed by id: two may share a name.
	const queryClient = useQueryClient()
	const team = useLabScripts()
	const scripts = team.data?.scripts ?? []
	const [openId, setOpenId] = useState<number | null>(null)
	const opened = scripts.find((item) => item.id === openId) ?? null
	const [kind, setKind] = useState<LabScriptKind>("script")
	const [saving, setSaving] = useState(false)
	const openRecord = useOpenRecord()

	// The same name on a script that is yours changes it; anything else is a new script (a copy of another editor's).
	const wanted = name.trim()
	const overwrites = opened !== null && opened.can_change && opened.name === wanted
	const save = async () => {
		if (saving || wanted === "" || shelf.draft.trim() === "") return
		setSaving(true)
		try {
			const row = await saveLabScript(queryClient, { name: wanted, kind, source: shelf.draft }, overwrites ? opened.id : undefined)
			setOpenId(row.id)
			toast.success(overwrites ? "Saved" : "Saved to the team's list")
		} catch (error) {
			// The server's own words: the cap, a name too long, a script that is not yours.
			toast.error(error instanceof Error ? error.message : "The script was not saved.")
		} finally {
			setSaving(false)
		}
	}
	const remove = async () => {
		if (!opened?.can_change || !window.confirm(`Remove "${opened.name}" from the team's list? Nothing keeps a copy.`)) return
		try {
			await removeLabScript(queryClient, opened.id)
			setOpenId(null)
			toast.success("Removed")
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "The script was not removed.")
		}
	}

	// Scripts an earlier release saved on this device: moved one at a time, and only the ones the server took leave it.
	const [moving, setMoving] = useState(false)
	const moveAcross = async () => {
		if (moving) return
		setMoving(true)
		let left = shelf
		let refusal: string | null = null
		for (const item of shelf.saved) {
			try {
				await saveLabScript(queryClient, { name: item.name.slice(0, SCRIPT_NAME_MAX), kind: "script", source: item.source })
				left = withoutSaved(left, item.name)
			} catch (error) {
				refusal = error instanceof Error ? error.message : "The server refused one."
				break
			}
		}
		// Asked again only while some are still here because the server refused them.
		const saved = left.saved
		setShelf((current) => {
			// Over the newest shelf: the script in the editor may have been typed in meanwhile.
			const next = { ...current, saved, offered: refusal === null }
			storeShelf(handle, next)
			return next
		})
		setMoving(false)
		const moved = shelf.saved.length - left.saved.length
		if (moved > 0) toast.success(moved === 1 ? "1 script moved to the team's list" : `${moved} scripts moved to the team's list`)
		if (refusal) toast.error(`${refusal} ${left.saved.length} stayed on this device.`)
	}

	// The big tables: read only when ticked. Three slots, since a hook can't be called in a loop of unknown length.
	const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
	const [first, second, third] = snapshot.left_out
	const bigA = useLabTable(first && ticked.has(first) ? first : null)
	const bigB = useLabTable(second && ticked.has(second) ? second : null)
	const bigC = useLabTable(third && ticked.has(third) ? third : null)
	const loading = [bigA, bigB, bigC].some((query) => query.isFetching)
	const tables = useMemo<LabTable[]>(
		() => [...snapshot.tables, ...[bigA.data, bigB.data, bigC.data].filter((table): table is LabTable => Boolean(table))],
		[snapshot, bigA.data, bigB.data, bigC.data],
	)
	const nameOf = (resource: string) => capitalize(schema.data?.resources.find((item) => item.name === resource)?.label_plural ?? resource)
	const unloaded = snapshot.left_out.filter((resource) => !tables.some((table) => table.resource === resource))

	// Every field name of the loaded tables, for the editor to offer.
	const fields = useMemo(() => [...new Set(tables.flatMap((table) => [...table.fields, ...table.computed].map((field) => field.name)))], [tables])

	const [run, setRun] = useState<Run | null>(null)
	const [running, setRunning] = useState(false)
	const latest = useRef(0)
	const say = useMemo(() => cellSayer(tables), [tables])

	const start = async () => {
		if (running || loading || shelf.draft.trim() === "") return
		const mine = ++latest.current
		setRunning(true)
		setRun(null)
		if (kind === "check") {
			// As Checks will run it: read-only, and whatever it tried to change is not in the answer.
			const check = await runCheck(shelf.draft, tables)
			if (mine !== latest.current) return
			setRun({ result: { error: check.error, logs: check.logs, tables: [] }, accepted: NOTHING_STAGED, flagged: { items: check.items, left: check.left, ms: check.ms }, sent: false })
			setRunning(false)
			return
		}
		const result = await runInCage(shelf.draft, tables)
		if (mine !== latest.current) return
		// Checked against the tables the script was given, and built here: nothing it says about a change is taken on trust.
		setRun({ result, accepted: acceptScript(result, tables, snapshot.as_of, nextNewId()), flagged: null, sent: false })
		setRunning(false)
	}

	const send = () => {
		if (!run || run.sent || run.accepted.cells.length === 0) return
		const done = stageCells(run.accepted.cells)
		setRun({ ...run, sent: true })
		if (done.inTray > 0) toast.error(`${done.inTray} ${done.inTray === 1 ? "change belongs" : "changes belong"} to a record with an edit in the changes tray, and stayed out.`)
		toast.success(done.staged === 1 ? "1 change is waiting in Review" : `${done.staged} changes are waiting in Review`)
	}

	const copyBrief = async () => {
		try {
			await navigator.clipboard.writeText(scriptBrief(tables, unloaded.map(nameOf), shelf.draft))
			toast.success("Copied. Paste it into your AI tool and say what you want done.")
		} catch {
			toast.error("The browser didn't allow the copy.")
		}
	}

	// The same job as the editor, in a plain text box: what is drawn until the editor's chunk arrives, and if it can't.
	const box = (
		<textarea
			aria-label="Script"
			className="lab-script__text"
			spellCheck={false}
			autoCapitalize="off"
			autoCorrect="off"
			value={shelf.draft}
			placeholder={'const banners = table("Banner timelines")'}
			onChange={(event) => keepDraft(event.target.value)}
			onKeyDown={(event) => {
				if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
					event.preventDefault()
					void start()
				}
			}}
		/>
	)
	const cells = run?.accepted.cells ?? []
	const refused = run?.accepted.refused ?? []

	return (
		<>
			<div className="lab-head">
				<span className="lab-title">Scripts</span>
				<select
					aria-label="Start from"
					className={ADMIN_FIELD}
					value=""
					onChange={(event) => {
						// "team:12", "recipe:shift", "saved:a name that may hold a colon".
						const at = event.target.value.indexOf(":")
						const from = event.target.value.slice(0, at)
						const key = event.target.value.slice(at + 1)
						const shared = from === "team" ? scripts.find((item) => item.id === Number(key)) : undefined
						const source = shared?.source ?? (from === "recipe" ? RECIPES.find((item) => item.key === key)?.source : from === "saved" ? shelf.saved.find((item) => item.name === key)?.source : undefined)
						if (source === undefined) return
						if (shelf.draft.trim() !== "" && !window.confirm("Replace the script in the editor?")) return
						keep({ ...shelf, draft: source })
						setOpenId(shared?.id ?? null)
						setKind(shared?.kind ?? "script")
						if (shared) setName(shared.name)
						else if (from === "saved") setName(key)
						setRun(null)
					}}
				>
					<option value="">Start from</option>
					<optgroup label="Starters">
						{RECIPES.map((recipe) => <option key={recipe.key} value={`recipe:${recipe.key}`}>{recipe.name}</option>)}
					</optgroup>
					{scripts.length > 0 && (
						<optgroup label="Saved by the team">
							{scripts.map((item) => (
								<option key={item.id} value={`team:${item.id}`}>
									{item.name}{item.kind === "check" ? " (check)" : ""}{item.by ? `, by ${item.by}` : ""}
								</option>
							))}
						</optgroup>
					)}
					{shelf.saved.length > 0 && (
						<optgroup label="Saved on this device">
							{shelf.saved.map((item) => <option key={item.name} value={`saved:${item.name}`}>{item.name}</option>)}
						</optgroup>
					)}
				</select>
				<span className="lab-spacer" />
				<button type="button" className={ADMIN_BUTTON} onClick={() => void copyBrief()}>
					<ClipboardCopy aria-hidden="true" />
					Copy a brief for my AI
				</button>
				{staged.length > 0 && (
					<Link to={`${ADMIN_LAB_PATH}/review`} className={ADMIN_PRIMARY}>
						<ClipboardCheck aria-hidden="true" />
						Review
					</Link>
				)}
			</div>

			{team.isError && <p role="alert" className="admin-error text-sm">The team's scripts didn't load: {team.error.message}</p>}

			{shelf.saved.length > 0 && !shelf.offered && (
				<div className={`${ADMIN_CARD} lab-card lab-row lab-row--short`} role="group" aria-label="Scripts on this device">
					<span className="lab-row__fig lab-row__fig--count">{shelf.saved.length}</span>
					<div className="lab-row__main">
						<span className="lab-row__title lab-row__title--plain">
							{shelf.saved.length === 1 ? "1 script is saved on this device only" : `${shelf.saved.length} scripts are saved on this device only`}
						</span>
					</div>
					<button type="button" className={`${ADMIN_PRIMARY} ${ADMIN_SMALL}`} disabled={moving} onClick={() => void moveAcross()}>
						{moving ? "Moving" : "Move to the team's list"}
					</button>
					<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} disabled={moving} onClick={() => keep({ ...shelf, offered: true })}>
						Keep here
					</button>
				</div>
			)}

			<section className={`${ADMIN_CARD} lab-card lab-script`} aria-label="Script">
				<EditorOrBox box={box}>
					<Suspense fallback={box}>
						<ScriptEditor value={shelf.draft} onChange={(draft) => keepDraft(draft)} onRun={() => void start()} fields={fields} />
					</Suspense>
				</EditorOrBox>
				<div className="lab-script__bar">
					<button type="button" className={ADMIN_PRIMARY} disabled={running || loading || shelf.draft.trim() === ""} title="Run (Ctrl+Enter)" onClick={() => void start()}>
						<Play aria-hidden="true" />
						{running ? "Running" : loading ? "Loading tables" : "Run"}
					</button>
					{snapshot.left_out.length > 0 && (
						<div className="lab-script__tables" role="group" aria-label="Also load">
							<span>Also load</span>
							{snapshot.left_out.map((resource) => (
								<label key={resource}>
									<input
										type="checkbox"
										checked={ticked.has(resource)}
										onChange={(event) => {
											const next = new Set(ticked)
											if (event.target.checked) next.add(resource)
											else next.delete(resource)
											setTicked(next)
										}}
									/>
									{nameOf(resource)}
								</label>
							))}
						</div>
					)}
					<span className="lab-spacer" />
					<form
						className="lab-script__save"
						onSubmit={(event) => {
							event.preventDefault()
							void save()
						}}
					>
						<select aria-label="Runs as" className={ADMIN_FIELD} value={kind} onChange={(event) => { setKind(event.target.value as LabScriptKind); setRun(null) }}>
							<option value="script">Script</option>
							<option value="check">Check</option>
						</select>
						<input type="text" aria-label="Script name" placeholder="Name" maxLength={SCRIPT_NAME_MAX} value={name} onChange={(event) => setName(event.target.value)} className={ADMIN_FIELD} />
						<button type="submit" className={ADMIN_BUTTON} disabled={saving || wanted === "" || shelf.draft.trim() === ""}>
							<Save aria-hidden="true" />
							{opened && !overwrites ? "Save a copy" : "Save"}
						</button>
						{opened?.can_change && (
							<button type="button" className={ADMIN_BUTTON} aria-label={`Remove ${opened.name} from the team's list`} title="Remove from the team's list" onClick={() => void remove()}>
								<Trash2 aria-hidden="true" />
							</button>
						)}
						{!opened && shelf.saved.some((item) => item.name === wanted) && (
							<button type="button" className={ADMIN_BUTTON} aria-label={`Remove ${wanted} from this device`} title="Remove from this device" onClick={() => keep(withoutSaved(shelf, wanted))}>
								<Trash2 aria-hidden="true" />
							</button>
						)}
					</form>
				</div>
			</section>

			{run?.result.error && (
				<p role="alert" className="admin-error text-sm">
					<TriangleAlert aria-hidden="true" className="inline size-4" /> {run.result.error}
				</p>
			)}

			{run && run.result.logs.length > 0 && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Log">
					<div className="lab-card__head">Log</div>
					<pre className="lab-script__log">{run.result.logs.join("\n")}</pre>
				</section>
			)}

			{run?.result.tables.map((shown, index) => (
				<section key={index} className={`${ADMIN_CARD} lab-card`} aria-label={shown.title || "Shown"}>
					<div className="lab-card__head">
						{shown.title || "Shown"}
						<span className={adminCount()}>{shown.total}</span>
					</div>
					<div className="lab-script__shown">
						<table className="lab-grid">
							<thead><tr>{shown.columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
							<tbody>
								{shown.rows.slice(0, 100).map((row, at) => (
									<tr key={at}>{row.map((cell, across) => <td key={across} title={cell.length > 24 ? cell : undefined}>{cell === "" ? "–" : cell}</td>)}</tr>
								))}
							</tbody>
						</table>
					</div>
					{shown.total > 100 && <p className="admin-help px-3.5 py-2">The first 100 of {shown.total}</p>}
				</section>
			))}

			{run && (cells.length > 0 || refused.length > 0) && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Changes this run makes">
					<div className="lab-card__head">
						Changes this run makes
						<span className={adminCount()}>{cells.length}</span>
						<span className="lab-spacer" />
						{run.sent
							? (
								<Link to={`${ADMIN_LAB_PATH}/review`} className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}>
									Open Review
									<ArrowRight aria-hidden="true" />
								</Link>
							)
							: (
								<button type="button" className={`${ADMIN_PRIMARY} ${ADMIN_SMALL}`} disabled={cells.length === 0} onClick={send}>
									<ClipboardCheck aria-hidden="true" />
									Send to Review
								</button>
							)}
					</div>
					{refused.length > 0 && (
						<div className="lab-row lab-row--short" role="alert">
							<span className="lab-row__fig lab-row__fig--count lab-warn">{refused.length}</span>
							<div className="lab-row__main">
								<span className="lab-row__title">Not taken</span>
								{refused.slice(0, LISTED).map((line, at) => <span key={at} className="lab-row__sub">{line}</span>)}
								{refused.length > LISTED && <span className="lab-row__sub">and {refused.length - LISTED} more</span>}
							</div>
						</div>
					)}
					{cells.slice(0, LISTED).map((cell) => (
						<div key={`${cell.resource}:${cell.id}:${cell.field}`} className="lab-row lab-row--short">
							<div className="lab-row__main">
								<span className="lab-row__title lab-row__title--plain">{cell.label}</span>
								<span className="lab-review__move">
									<span className="lab-review__field">{cell.fieldLabel}</span>
									<span className="lab-review__was">{say(cell.resource, cell.field, cell.was)}</span>
									<ArrowRight aria-hidden="true" />
									<span className="lab-review__now">{cell.ref ? "A record this run adds" : say(cell.resource, cell.field, cell.value)}</span>
								</span>
							</div>
						</div>
					))}
					{cells.length > LISTED && <p className="admin-help px-3.5 py-2">and {cells.length - LISTED} more. Review lists them all.</p>}
				</section>
			)}

			{run?.flagged && !run.result.error && (
				<section className={`${ADMIN_CARD} lab-card`} aria-label="Flagged">
					<div className="lab-card__head">
						Flagged
						<span className={adminCount(run.flagged.items.length > 0 ? "warn" : undefined)}>{run.flagged.items.length}</span>
						<span className="lab-spacer" />
						<span className="admin-help">Took {tookText(run.flagged.ms)}</span>
					</div>
					{run.flagged.items.slice(0, LISTED).map((item) => (
						<div key={`${item.resource}:${item.id}`} className="lab-row lab-row--short">
							<div className="lab-row__main">
								<span className="lab-row__title">{item.label}</span>
								{item.note && <span className="lab-row__sub">{item.note}</span>}
							</div>
							<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`} aria-label={`Open ${item.label}`} onClick={() => openRecord(item.resource, item.id)}>
								Open
							</button>
						</div>
					))}
					{run.flagged.items.length > LISTED && <p className="admin-help px-3.5 py-2">and {run.flagged.items.length - LISTED} more</p>}
					{run.flagged.items.length === 0 && <p className="admin-help px-3.5 py-3">It flagged nothing, so it passes</p>}
					{run.flagged.left > 0 && <p className="admin-help px-3.5 py-2" role="alert">{run.flagged.left} more were not rows of a loaded table, and are not listed</p>}
				</section>
			)}

			{run && !run.flagged && !run.result.error && cells.length === 0 && refused.length === 0 && run.result.logs.length === 0 && run.result.tables.length === 0 && (
				<p className="admin-help" role="status">The script ran and printed nothing. It changed nothing.</p>
			)}
			{running && <p className="admin-help" role="status">Running. A script is stopped after {SCRIPT_TIMEOUT_MS / 1000} seconds.</p>}
		</>
	)
}
