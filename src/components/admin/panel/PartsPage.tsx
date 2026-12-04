/**
 * /app/admin/parts: every admin part on one page (notes/admin-overhaul-plan.md,
 * "Done means seen"). Not linked from anywhere: it is the page a builder opens
 * on each theme to see that a change to `admin.css` or a new theme still draws
 * the buttons, fields, chips and marks. Each mark is shown on a stand-in box,
 * so the page needs no data and no Admin view.
 */

import { Check, ChevronDown, Layers, Lock, Save, Sparkles, Trash2, TriangleAlert, Undo2 } from "lucide-react"
import {
	ADMIN_ACCENT, ADMIN_BUTTON, ADMIN_CARD, ADMIN_DANGER, ADMIN_FIELD, ADMIN_ICON, ADMIN_INPUT, ADMIN_KBD,
	ADMIN_PRIMARY, ADMIN_QUIET, ADMIN_SMALL, ADMIN_WELL, adminChip, adminCount,
} from "../form/adminStyles"

const ROLES: ReadonlyArray<[string, string]> = [
	["Card", "var(--admin-card)"],
	["Key", "var(--admin-face)"],
	["Well", "var(--admin-well)"],
	["Tint", "var(--admin-tint)"],
	["Admin", "var(--color-admin)"],
	["Brand", "var(--color-brand)"],
	["Fine", "var(--admin-ok)"],
	["Check", "var(--admin-warn)"],
	["Wrong", "var(--admin-bad)"],
]

/** One mark, on a stand-in for a record: the same outline the page's targets wear. */
const MARKS: ReadonlyArray<[string, React.CSSProperties]> = [
	["Idle", { outline: "1px solid color-mix(in srgb, var(--color-admin) 42%, transparent)", outlineOffset: 3 }],
	["Hover", { outline: "2px solid var(--color-admin)", outlineOffset: 3 }],
	["Editing", { outline: "2px solid var(--color-admin)", outlineOffset: 3 }],
	["Picked", { outline: "3px solid var(--color-admin)", outlineOffset: 3 }],
	["Not saved", { outline: "2px dashed var(--admin-warn)", outlineOffset: 3 }],
	["Locked", { outline: "1px dashed var(--admin-ink-3)", outlineOffset: 3 }],
]

const Plate = ({ title, children }: { title: string; children: React.ReactNode }) => (
	<section className={`${ADMIN_CARD} flex flex-col gap-3 p-4`}>
		<h2 className="font-display text-base font-semibold">{title}</h2>
		{children}
	</section>
)

export const PartsPage = () => (
	<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" style={{ color: "var(--admin-ink)" }}>
		<Plate title="Roles">
			<div className="grid grid-cols-3 gap-2">
				{ROLES.map(([name, value]) => (
					<div key={name} className="flex flex-col gap-1 text-xs" style={{ color: "var(--admin-ink-2)" }}>
						<span className="h-9 rounded-md border" style={{ background: value, borderColor: "var(--admin-line-strong)" }} />
						{name}
					</div>
				))}
			</div>
		</Plate>

		<Plate title="Buttons">
			<div className="flex flex-wrap items-center gap-2">
				<button type="button" className={ADMIN_PRIMARY}><Save aria-hidden="true" />Save</button>
				<button type="button" className={ADMIN_BUTTON}><Layers aria-hidden="true" />Add to changes</button>
				<button type="button" className={ADMIN_ACCENT}>Publish 3</button>
				<button type="button" className={ADMIN_QUIET}>Discard</button>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<button type="button" className={ADMIN_DANGER}><Trash2 aria-hidden="true" />Delete</button>
				<button type="button" className={`${ADMIN_BUTTON} ${ADMIN_SMALL}`}><Undo2 aria-hidden="true" />Undo</button>
				<button type="button" aria-pressed="true" className={ADMIN_BUTTON}>Dates: this month<ChevronDown aria-hidden="true" /></button>
				<button type="button" aria-label="More" title="More" className={`${ADMIN_BUTTON} ${ADMIN_ICON}`}><ChevronDown aria-hidden="true" /></button>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<button type="button" disabled className={ADMIN_PRIMARY}><Save aria-hidden="true" />Save</button>
				<button type="button" disabled className={ADMIN_BUTTON}>Unavailable</button>
			</div>
		</Plate>

		<Plate title="States">
			<div className="flex flex-wrap items-center gap-2">
				<span className={adminChip("ok")}><Check aria-hidden="true" />Confirmed</span>
				<span className={adminChip("warn")}><Sparkles aria-hidden="true" />Predicted</span>
				<span className={adminChip("warn")}><TriangleAlert aria-hidden="true" />Needs attention</span>
				<span className={adminChip()}><Lock aria-hidden="true" />From the game files</span>
				<span className={adminChip("accent")}>Running now</span>
				<span className={adminChip("bad")}>Not saved</span>
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<span className={adminCount()}>38</span>
				<span className={adminCount("warn")}>3</span>
				<span className={adminCount("accent")}>2</span>
				<kbd className={ADMIN_KBD}>Ctrl</kbd>
				<kbd className={ADMIN_KBD}>K</kbd>
			</div>
		</Plate>

		<Plate title="Fields">
			<label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--admin-ink-2)" }}>
				Name
				<input className={ADMIN_INPUT} defaultValue="Shinko Windy" />
			</label>
			<label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--admin-ink-2)" }}>
				Edited
				<input className={ADMIN_INPUT} data-edited="" defaultValue="2026/12/14" />
			</label>
			<label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--admin-ink-2)" }}>
				Free pulls
				<input className={ADMIN_INPUT} aria-invalid="true" defaultValue="-5" />
				<span style={{ color: "var(--admin-bad)" }}>Can't be below zero</span>
			</label>
			<label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--admin-ink-2)" }}>
				From the game files
				<input className={ADMIN_INPUT} readOnly defaultValue="101" />
			</label>
			<select aria-label="Category" className={ADMIN_FIELD} defaultValue="standard">
				<option value="standard">Standard</option>
				<option value="rerun">Rerun</option>
			</select>
		</Plate>

		<Plate title="Marks on the page">
			<div className="flex flex-wrap gap-x-5 gap-y-6 pt-2">
				{MARKS.map(([name, style]) => (
					<div key={name} className={`${ADMIN_WELL} grid h-16 w-24 place-items-center text-xs font-semibold`} style={style}>
						{name}
					</div>
				))}
			</div>
			<div className="flex flex-wrap items-center gap-2">
				<span className="admin-mark-label" style={{ position: "static" }}>Uma<kbd>E</kbd></span>
				<span className="admin-mark-label" style={{ position: "static" }}>Editing</span>
			</div>
		</Plate>

		<Plate title="Surfaces">
			<div className={`${ADMIN_WELL} p-3 text-sm`}>A well: a row inside a card.</div>
			<div className="rounded-lg border p-3 text-sm" style={{ borderColor: "var(--color-admin)", background: "var(--admin-tint)" }}>
				A tint: what this save changes.
			</div>
			<p className="text-sm" style={{ color: "var(--admin-ink-2)" }}>Secondary text.</p>
			<p className="text-sm" style={{ color: "var(--admin-ink-3)" }}>Label text.</p>
		</Plate>
	</div>
)
