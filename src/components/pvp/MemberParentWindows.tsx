/**
 * The parent and spark windows (components/parents/) in the site's own look,
 * for My team: a PvpCardPicker-sized dialog in the theme's colours, every uma
 * in her frame (FramedUma). The classes are in pvp.css, "My team's parents".
 */

import { useEffect, type ComponentProps } from "react"
import { createPortal } from "react-dom"
import { Check, Search, X } from "lucide-react"
import { useOshiIds } from "../../hooks/useOshiIds"
import type { CatalogueUma } from "../../types/pvpTeam"
import { FramedUma } from "../FramedUma"
import { ParentPicker } from "../parents/ParentPicker"
import type { ParentSkin } from "../parents/parentSkin"
import { SparkWindow } from "../parents/SparkWindow"

const Window: ParentSkin["Window"] = ({ title, wide = false, onClose, children, foot }) => {
	useEffect(() => {
		const closeOnEscape = (keydown: KeyboardEvent) => {
			if (keydown.key === "Escape") onClose()
		}
		window.addEventListener("keydown", closeOnEscape)
		return () => window.removeEventListener("keydown", closeOnEscape)
	}, [onClose])
	return createPortal(
		<div
			className="fixed inset-0 z-[10000] flex items-center justify-center bg-gray-950/75 p-4"
			onMouseDown={(mouse) => {
				if (mouse.target === mouse.currentTarget) onClose()
			}}
		>
			<section
				role="dialog"
				aria-modal="true"
				aria-label={title}
				className={`flex w-full flex-col overflow-hidden rounded-xl border border-edge bg-gray-800 shadow-2xl ${
					// The list window keeps one height, so a search that finds little doesn't move the box.
					wide ? "h-[min(48rem,calc(100dvh-2rem))] max-w-4xl" : "max-h-[calc(100dvh-2rem)] max-w-xl"
				}`}
			>
				<header className="flex items-center gap-3 border-b border-gray-700 px-4 py-3">
					<h2 className="min-w-0 flex-1 truncate text-base font-semibold text-gray-100">{title}</h2>
					<button
						type="button"
						aria-label="Close"
						onClick={onClose}
						className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-gray-600 text-gray-300 transition hover:bg-gray-700 hover:text-gray-100"
					>
						<X className="h-5 w-5" />
					</button>
				</header>
				{children}
				{foot && <footer className="flex justify-end border-t border-gray-700 px-4 py-2.5">{foot}</footer>}
			</section>
		</div>,
		document.body
	)
}

const Button: ParentSkin["Button"] = ({ children, onClick, go = false, icon: Icon }) => (
	<button
		type="button"
		onClick={onClick}
		className={`flex h-9 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition ${
			go ? "border-brand/60 bg-brand/10 text-brand hover:bg-brand/20" : "border-gray-600 text-gray-300 hover:bg-gray-700 hover:text-gray-100"
		}`}
	>
		{Icon && <Icon className="h-4 w-4" />}
		{children}
	</button>
)

function Portrait({ uma, grade }: { uma: CatalogueUma; grade?: string | null }) {
	const oshiIds = useOshiIds()
	return (
		<span className="flex w-14 shrink-0 flex-col items-center gap-0.5">
			<FramedUma src={uma.portrait ?? uma.image} layers={uma.portrait_layers} oshi={oshiIds.has(uma.id)} className="w-full" />
			{grade && <span className="text-[11px] font-bold leading-4 text-gray-200">{grade}</span>}
		</span>
	)
}

const SITE_SKIN: ParentSkin = {
	Window,
	Button,
	Portrait,
	Chip: ({ children }) => <span className="rounded border border-gray-600 px-1.5 py-px text-[10px] font-medium text-gray-300">{children}</span>,
	SearchBox: ({ label, hint, value, onChange }) => (
		<label className="relative min-w-0 flex-[1_1_16rem]">
			<span className="sr-only">{label}</span>
			<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
			<input
				type="search"
				placeholder={hint}
				value={value}
				onChange={(change) => onChange(change.target.value)}
				className="pvp-field w-full rounded border border-gray-600 bg-gray-900 py-2 pl-9 pr-3 text-sm text-gray-100 outline-none placeholder:text-gray-500 focus:border-brand"
			/>
		</label>
	),
	Toggle: ({ on, onChange, children }) => (
		<button
			type="button"
			aria-pressed={on}
			onClick={() => onChange(!on)}
			className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
				on ? "border-brand/60 bg-brand/10 text-brand" : "border-gray-600 text-gray-300 hover:border-gray-500 hover:text-gray-100"
			}`}
		>
			<Check className="h-3.5 w-3.5" aria-hidden="true" />
			{children}
		</button>
	),
	classes: {
		tabs: "pvp-kin-tabs",
		bar: "pvp-kin-bar",
		list: "pvp-kin-list",
		tile: "pvp-kin-tile",
		tileTop: "pvp-kin-tile__top",
		tileText: "pvp-kin-tile__text",
		tag: "pvp-kin-tile__tag",
		favorite: "pvp-kin-tile__fav",
		sparksRoot: "min-w-0",
		sparks: "pvp-kin-tile__sparks",
		empty: "px-4 py-8 text-center text-sm text-gray-400",
		more: "flex justify-center px-4 pb-4",
		affinity: "pvp-kin-aff",
		tileAffinity: "pvp-kin-aff",
		mark: "pvp-kin-aff__mark",
		up: "pvp-kin-aff__up",
		down: "pvp-kin-aff__down",
		body: "p-4",
		sparkBody: "pvp-kin-sparks",
		note: "text-sm text-gray-300",
		loading: "flex items-center gap-2 text-sm text-gray-300 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:animate-spin",
		heading: "pvp-kin-sparks__title",
		row: "pvp-kin-sparks__row",
		chips: "pvp-kin-sparks__chips",
		chip: "pvp-kin-sparks__chip",
		stars: "pvp-kin-sparks__stars",
		whites: "pvp-kin-sparks__whites",
		drop: "pvp-kin-sparks__drop",
		found: "pvp-kin-sparks__chips",
	},
}

export function MemberParentPicker(props: Omit<ComponentProps<typeof ParentPicker>, "skin">) {
	return <ParentPicker {...props} skin={SITE_SKIN} />
}

export function MemberSparkWindow(props: Omit<ComponentProps<typeof SparkWindow>, "skin">) {
	return <SparkWindow {...props} skin={SITE_SKIN} />
}
