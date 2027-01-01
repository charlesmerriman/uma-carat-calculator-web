/**
 * The calculator's dropdown. With a mouse it is react-select, given exactly the
 * props it was given; on a touch screen the same props draw a button that opens
 * a sheet from the bottom of the screen (PickerSheet.tsx, which has the why).
 *
 * THE SWITCH is the primary pointer (useCoarsePointer), not the screen's width:
 * an iPad runs the iPhone's browser, where the menu goes wrong, and a narrow
 * desktop window never had the problem. A touch laptop's primary pointer is its trackpad, so
 * it keeps react-select. On a tablet the sheet stops at a readable width.
 *
 * THE PROPS are the ones both forms honour. `isDisabled`, `isClearable` and
 * `isOptionDisabled` are left out because no list here uses them: adding one
 * means teaching the sheet too, and until then it is a type error, not a prop
 * that works on one screen only. An option that can't be taken ("in
 * calculator") is the caller's: it greys the label and refuses in `onChange`.
 */

import { useState } from "react"
import type { CSSProperties, ReactNode } from "react"
import Select, { createFilter } from "react-select"
import type { CSSObjectWithLabel, GroupBase, Props } from "react-select"
import { ChevronDown } from "lucide-react"
import { useCoarsePointer } from "../hooks/useCoarsePointer"
import { useSheetMotion } from "../hooks/useSheetPull"
import { PickerSheet } from "./PickerSheet"
import type { PickerGroup } from "./PickerSheet"

/** What react-select reads off an option by default. */
interface PickerOption {
	value: unknown
	label: string
}

type SelectProps<Option> = Props<Option, false, GroupBase<Option>>

interface PickerSelectProps<Option extends PickerOption> extends Pick<
	SelectProps<Option>,
	| "className"
	| "styles"
	| "placeholder"
	| "options"
	| "onChange"
	| "filterOption"
	| "formatOptionLabel"
	| "menuPortalTarget"
	| "menuPosition"
> {
	value: Option | null
	/** Names the list on a touch screen: the sheet's title, and the button's label. */
	sheetTitle: string
	/**
	 * An option as the sheet's roomier row draws it, round its usual `label`.
	 * While `near` is false the row is far off screen: leave its pictures out,
	 * but keep their space, or the list moves when they arrive.
	 */
	sheetOption?: (option: Option, label: ReactNode, near: boolean) => ReactNode
}

export function PickerSelect<Option extends PickerOption>({ sheetTitle, sheetOption, ...select }: PickerSelectProps<Option>) {
	const touch = useCoarsePointer()
	if (!touch) return <Select<Option> {...select} />
	return <TouchSelect {...select} sheetTitle={sheetTitle} sheetOption={sheetOption} />
}

/**
 * One part's look from a react-select style set, as an inline style: `base` is
 * the part of react-select's own default that these sets build on. Nested rules
 * ("&:hover") are dropped, since an inline style can't hold them and a touch
 * screen has no hover.
 */
function partStyle(styler: unknown, base: CSSProperties, state: object = {}): CSSProperties {
	if (typeof styler !== "function") return base
	const styled = (styler as (base: CSSObjectWithLabel, state: object) => CSSObjectWithLabel)(base as CSSObjectWithLabel, state)
	return Object.fromEntries(Object.entries(styled).filter(([, value]) => typeof value !== "object")) as CSSProperties
}

const ELLIPSIS: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }

function TouchSelect<Option extends PickerOption>({
	className = "",
	styles,
	placeholder,
	options = [],
	value,
	onChange,
	filterOption,
	formatOptionLabel,
	sheetTitle,
	sheetOption,
}: PickerSelectProps<Option>) {
	// The tapped button while the sheet is open, null while it is closed.
	const [opener, setOpener] = useState<HTMLElement | null>(null)
	useSheetMotion()

	const label = (option: Option, context: "menu" | "value"): ReactNode =>
		formatOptionLabel
			? formatOptionLabel(option, { context, inputValue: "", selectValue: value ? [value] : [] })
			: option.label

	const resting = { isFocused: false, isSelected: false }
	return (
		<div className={className}>
			<button
				type="button"
				aria-haspopup="dialog"
				aria-expanded={opener !== null}
				onClick={(click) => setOpener(click.currentTarget)}
				style={partStyle(
					styles?.control,
					{ display: "flex", alignItems: "center", width: "100%", borderWidth: 1, borderStyle: "solid", borderRadius: 4 },
					resting
				)}
			>
				<span className="sr-only">{sheetTitle}: </span>
				<span className="min-w-0 flex-1" style={partStyle(styles?.valueContainer, { display: "flex", alignItems: "center", overflow: "hidden" })}>
					<span
						className="block w-full min-w-0"
						style={value ? partStyle(styles?.singleValue, ELLIPSIS) : partStyle(styles?.placeholder, ELLIPSIS)}
					>
						{value ? label(value, "value") : placeholder}
					</span>
				</span>
				<span
					aria-hidden="true"
					className="my-2 w-px shrink-0 self-stretch"
					style={partStyle(styles?.indicatorSeparator, { backgroundColor: "var(--color-gray-600)" })}
				/>
				<span className="shrink-0" style={partStyle(styles?.dropdownIndicator, {}, resting)}>
					<ChevronDown aria-hidden="true" className="h-5 w-5" />
				</span>
			</button>
			{opener && (
				<PickerSheet
					opener={opener}
					title={sheetTitle}
					groups={toGroups(options)}
					// react-select's own test of "the chosen one": the same `value`.
					isCurrent={(option) => option.value === value?.value}
					matches={(option, query) =>
						filterOption === null ||
						(filterOption ?? createFilter<Option>())(
							{ label: option.label, value: String(option.value), data: option },
							query
						)
					}
					renderOption={(option, near) => {
						const name = label(option, "menu")
						return sheetOption ? sheetOption(option, name, near) : name
					}}
					// Only what marks an option out (the gold "Recommended" wash). The
					// menu's sizes and greys are the menu's.
					optionStyle={(option) => {
						const { backgroundImage, boxShadow } = partStyle(styles?.option, {}, { ...resting, data: option })
						return { backgroundImage, boxShadow }
					}}
					onPick={(option) => {
						// Closed first: a refused pick answers with a toast, and toasts
						// draw underneath an open dialog.
						setOpener(null)
						onChange?.(option, { action: "select-option", option: undefined })
					}}
					onClose={() => setOpener(null)}
				/>
			)}
		</div>
	)
}

/** react-select's options, grouped or not, as the sheet's groups. */
function toGroups<Option extends PickerOption>(options: NonNullable<SelectProps<Option>["options"]>): PickerGroup<Option>[] {
	const groups: PickerGroup<Option>[] = []
	for (const entry of options) {
		// Tagged by `options`, which is how react-select tells a group too.
		if ("options" in entry) {
			groups.push({ heading: entry.label, options: [...entry.options] })
			continue
		}
		const last = groups[groups.length - 1]
		if (last && last.heading === undefined) last.options.push(entry)
		else groups.push({ options: [entry] })
	}
	return groups
}
