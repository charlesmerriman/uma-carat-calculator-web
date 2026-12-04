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
 * - A script never runs by itself: Run is a button, and a saved script is
 *   text on the device.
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
import { useLabTable, type LabSnapshot, type LabTable } from "../../../../services/labSnapshot"
import { useSiteAdminSchema } from "../../../../services/siteAdminQueries"
import { ADMIN_LAB_PATH } from "../../adminRoutes"
import { ADMIN_BUTTON, ADMIN_CARD, ADMIN_FIELD, ADMIN_PRIMARY, ADMIN_SMALL, adminCount, capitalize } from "../../form/adminStyles"
import { RECIPES } from "./recipes"
import { cellSayer } from "./reviewModel"
import { scriptBrief } from "./scriptBrief"
import { SCRIPT_TIMEOUT_MS, runInCage, type CageResult } from "./scriptCage"
import { acceptScript, type Accepted } from "./scriptChanges"
import { loadShelf, storeShelf, withSaved, withoutSaved, type ScriptShelf } from "./scriptStore"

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

interface Run {
	result: CageResult
	accepted: Accepted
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
		const result = await runInCage(shelf.draft, tables)
		if (mine !== latest.current) return
		// Checked against the tables the script was given, and built here: nothing it says about a change is taken on trust.
		setRun({ result, accepted: acceptScript(result, tables, snapshot.as_of, nextNewId()), sent: false })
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
						const [kind, key] = event.target.value.split(":")
						const source = kind === "recipe" ? RECIPES.find((item) => item.key === key)?.source : shelf.saved.find((item) => item.name === key)?.source
						if (source === undefined) return
						if (shelf.draft.trim() !== "" && !window.confirm("Replace the script in the editor?")) return
						keep({ ...shelf, draft: source })
						if (kind === "saved") setName(key)
						setRun(null)
					}}
				>
					<option value="">Start from</option>
					<optgroup label="Starters">
						{RECIPES.map((recipe) => <option key={recipe.key} value={`recipe:${recipe.key}`}>{recipe.name}</option>)}
					</optgroup>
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
							const wanted = name.trim()
							if (wanted === "" || shelf.draft.trim() === "") return
							keep(withSaved(shelf, wanted, shelf.draft))
							toast.success("Saved on this device")
						}}
					>
						<input type="text" aria-label="Script name" placeholder="Name" maxLength={60} value={name} onChange={(event) => setName(event.target.value)} className={ADMIN_FIELD} />
						<button type="submit" className={ADMIN_BUTTON} disabled={name.trim() === "" || shelf.draft.trim() === ""}>
							<Save aria-hidden="true" />
							Save
						</button>
						{shelf.saved.some((item) => item.name === name.trim()) && (
							<button type="button" className={ADMIN_BUTTON} aria-label={`Remove the saved script ${name.trim()}`} onClick={() => keep(withoutSaved(shelf, name.trim()))}>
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

			{run && !run.result.error && cells.length === 0 && refused.length === 0 && run.result.logs.length === 0 && run.result.tables.length === 0 && (
				<p className="admin-help" role="status">The script ran and printed nothing. It changed nothing.</p>
			)}
			{running && <p className="admin-help" role="status">Running. A script is stopped after {SCRIPT_TIMEOUT_MS / 1000} seconds.</p>}
		</>
	)
}
