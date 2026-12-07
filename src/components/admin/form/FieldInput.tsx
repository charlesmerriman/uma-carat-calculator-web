/**
 * One field of an admin form, drawn from its schema (types/siteAdmin.FieldSchema):
 * the input its `type` calls for, its label and help, and the API's message
 * under it when a save refused it. The value in and out is the wire format.
 *
 * Dates and times: a date-and-time is edited in UTC, as the Django admin edits
 * it (the site's time zone), and says so; the inputs are the browser's own.
 * Read-only fields (`locked`) show their value and a lock, never an input.
 */

import { useId, useState } from "react"
import { Lock } from "lucide-react"
import type { DisplayValue, FieldSchema, RefEntry, WireValue } from "../../../types/siteAdmin"
import { ToggleSwitch } from "../../ToggleSwitch"
import { PicturePicker } from "./PicturePicker"
import { RecordPicker } from "./RecordPicker"
import { LinkRows } from "./SourceLinks"
import { ADMIN_INPUT } from "./adminStyles"

interface FieldInputProps {
	field: FieldSchema
	value: WireValue
	onChange: (value: WireValue, pictureUrl?: string | null) => void
	/** The record's read-only value for this field, or its picture's address. */
	display?: DisplayValue
	/** The records the record's foreign keys name, by "app.model". */
	refs: Record<string, Record<string, RefEntry>>
	/** The address of a picture picked in this edit, if any. */
	pickedUrl?: string | null
	errors?: string[]
	/** In a row of an inline table: no label above, one line. */
	compact?: boolean
	/** Changed in this edit and not saved yet: marked beside the label and on the input's edge. */
	edited?: boolean
}

/** "2026-12-01T15:00:00Z" <-> the value a datetime-local input holds, in UTC. */
function toLocalInput(value: WireValue): string {
	return typeof value === "string" ? value.replace(/Z$|[+-]00:00$/, "").slice(0, 19) : ""
}
function fromLocalInput(text: string): WireValue {
	if (!text) return null
	return `${text.length === 16 ? `${text}:00` : text}Z`
}

function displayText(value: DisplayValue | undefined): string {
	if (value === null || value === undefined) return ""
	if (typeof value === "object") return ""
	if (typeof value === "boolean") return value ? "Yes" : "No"
	return String(value)
}

const JsonInput = ({ value, onChange, id }: { value: WireValue; onChange: (value: WireValue) => void; id: string }) => {
	const [text, setText] = useState(() => JSON.stringify(value ?? null, null, 2))
	const [invalid, setInvalid] = useState(false)
	return (
		<>
			<textarea
				id={id}
				rows={6}
				value={text}
				spellCheck={false}
				onChange={(event) => setText(event.target.value)}
				onBlur={() => {
					try {
						onChange(JSON.parse(text) as WireValue)
						setInvalid(false)
					} catch {
						setInvalid(true)
					}
				}}
				className={`${ADMIN_INPUT} font-mono text-xs`}
			/>
			{invalid && <span className="text-xs text-(--admin-bad)">That isn't valid JSON yet.</span>}
		</>
	)
}

export const FieldInput = ({ field, value, onChange, display, refs, pickedUrl = null, errors = [], compact = false, edited = false }: FieldInputProps) => {
	const id = useId()
	const text = typeof value === "string" || typeof value === "number" ? String(value) : ""

	let input
	if (field.locked || field.type === "display") {
		const image = display && typeof display === "object" ? display.image : null
		input = (
			<div className="flex min-h-8 items-center gap-2 text-sm text-(--admin-ink-2)">
				<Lock className="h-3.5 w-3.5 shrink-0 text-(--admin-ink-3)" aria-label="Read-only" />
				{image ? <img src={image} alt="" className="h-12 w-12 rounded object-contain" /> : <span className="whitespace-pre-wrap">{displayText(display) || displayText(value as DisplayValue)}</span>}
			</div>
		)
	} else {
		switch (field.type) {
			case "boolean":
				input = <ToggleSwitch checked={Boolean(value)} onChange={(checked) => onChange(checked)} ariaLabel={field.label} />
				break
			case "textarea":
				input = <textarea id={id} rows={compact ? 2 : 5} value={text} onChange={(event) => onChange(event.target.value)} className={ADMIN_INPUT} />
				break
			case "integer":
			case "number":
				input = (
					<input
						id={id}
						type="number"
						step={field.type === "integer" ? 1 : "any"}
						value={text}
						onChange={(event) => onChange(event.target.value === "" ? null : field.type === "integer" ? Number(event.target.value) : event.target.value)}
						className={ADMIN_INPUT}
					/>
				)
				break
			case "date":
				input = <input id={id} type="date" value={text.slice(0, 10)} onChange={(event) => onChange(event.target.value || null)} className={ADMIN_INPUT} />
				break
			case "time":
				input = <input id={id} type="time" step={1} value={text} onChange={(event) => onChange(event.target.value || null)} className={ADMIN_INPUT} />
				break
			case "datetime":
				input = (
					<div className="flex items-center gap-2">
						<input id={id} type="datetime-local" step={1} value={toLocalInput(value)} onChange={(event) => onChange(fromLocalInput(event.target.value))} className={ADMIN_INPUT} />
						<span className="text-xs font-semibold text-(--admin-ink-3)">UTC</span>
					</div>
				)
				break
			case "choice":
				input = (
					<select id={id} value={value === null ? "" : String(value)} onChange={(event) => {
						const picked = field.choices?.find(([choice]) => String(choice) === event.target.value)
						onChange(picked ? picked[0] : null)
					}} className={ADMIN_INPUT}>
						{(!field.required || value === null) && <option value="">None</option>}
						{(field.choices ?? []).filter(([choice]) => choice !== "" && choice !== null).map(([choice, label]) => (
							<option key={String(choice)} value={String(choice)}>{label}</option>
						))}
					</select>
				)
				break
			case "one":
			case "many":
				if (field.resource) {
					input = (
						<RecordPicker
							resource={field.resource}
							value={value}
							multiple={field.type === "many"}
							known={(field.model && refs[field.model]) || {}}
							onChange={(next) => onChange(next)}
							label={field.label}
						/>
					)
				} else if (field.type === "one") {
					input = (
						<select id={id} value={value === null ? "" : String(value)} onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))} className={ADMIN_INPUT}>
							<option value="">None</option>
							{(field.choices ?? []).map(([choice, label]) => (
								<option key={String(choice)} value={String(choice)}>{label}</option>
							))}
						</select>
					)
				} else {
					const held = new Set(((value as number[] | null) ?? []).map(String))
					input = (
						<div className="flex flex-wrap gap-x-4 gap-y-1">
							{(field.choices ?? []).map(([choice, label]) => (
								<label key={String(choice)} className="flex items-center gap-1.5 text-sm">
									<input type="checkbox" checked={held.has(String(choice))} onChange={(event) => {
										const next = event.target.checked ? [...held, String(choice)] : [...held].filter((item) => item !== String(choice))
										onChange(next.map(Number))
									}} />
									{label}
								</label>
							))}
						</div>
					)
				}
				break
			case "image":
			case "file":
				input = (
					<PicturePicker
						folder={field.folder ?? ""}
						pickable={Boolean(field.pickable)}
						value={value}
						currentUrl={display && typeof display === "object" ? display.image : null}
						pickedUrl={pickedUrl}
						onChange={(key, url) => onChange(key, url)}
						required={field.required}
						label={field.label}
					/>
				)
				break
			case "json":
				input = <JsonInput id={id} value={value} onChange={onChange} />
				break
			case "links":
				input = <LinkRows value={value} onChange={onChange} label={field.label} />
				break
			default:
				input = (
					<input
						id={id}
						type={field.type === "url" ? "url" : field.type === "email" ? "email" : "text"}
						maxLength={field.max_length}
						value={text}
						onChange={(event) => onChange(event.target.value)}
						className={ADMIN_INPUT}
					/>
				)
		}
	}

	return (
		// `data-admin-edited` on the frame: every kind of input inside wears the
		// edited edge from one rule (admin.css), with no code of its own.
		<div data-admin-edited={edited ? "" : undefined} className={`flex min-w-0 flex-col gap-1 ${compact ? "" : "py-1"}`}>
			{!compact && (
				<div className="admin-label">
					<label htmlFor={id}>
						{field.label}
						{field.required && !field.locked && <span className="text-(--admin-ink-3)"> *</span>}
					</label>
					{/* Beside the label, not inside it: the field keeps its own name. */}
					{edited && <span className="admin-label__edited">Edited</span>}
				</div>
			)}
			{input}
			{!compact && field.help && <span className="admin-help">{field.help}</span>}
			{errors.map((message) => (
				<span key={message} role="alert" className="admin-error">{message}</span>
			))}
		</div>
	)
}
