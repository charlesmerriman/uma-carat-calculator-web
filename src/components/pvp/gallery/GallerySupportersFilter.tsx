/**
 * The feed's supporters filter: only teams whose poster shows a tier, or only
 * one tier's. It reads nothing a row doesn't already say in its chip: the API
 * leaves out anybody who hides theirs (backend public_identity.shown_tier),
 * and the tiers come in the order of how many teams have them.
 */

import { useState, type ReactNode } from "react"
import { Heart } from "lucide-react"
import { TierChip } from "./GalleryBits"
import { GalleryFilterDialog, GalleryFilterField } from "./GalleryFilterField"
import { choiceClass } from "./galleryStyles"
import { countLabel } from "../../../utils/plural"
import { ANY_SUPPORTER, type GalleryFeed } from "../../../types/gallery"

interface SupportersFilterProps {
	supporters: string | null
	choices: NonNullable<GalleryFeed["supporters"]>
	onFilter: (supporters: string | null) => void
}

export function GallerySupportersFilter(props: SupportersFilterProps) {
	const { supporters, onFilter } = props
	const [open, setOpen] = useState(false)
	return (
		<GalleryFilterField
			label="Filter by supporters"
			applied={supporters === ANY_SUPPORTER ? "Supporters" : supporters}
			face={
				<span className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-gray-800 text-brand">
					<Heart className="h-4 w-4" aria-hidden="true" />
				</span>
			}
			icon={Heart}
			empty="Everyone"
			clearLabel="Show everyone"
			onClear={() => onFilter(null)}
			open={open}
			onOpen={() => setOpen(true)}
		>
			<SupportersFilterDialog {...props} onClose={() => setOpen(false)} />
		</GalleryFilterField>
	)
}

function SupportersFilterDialog({ supporters, choices, onFilter, onClose }: SupportersFilterProps & { onClose: () => void }) {
	// One applied from a link that finds nothing still shows, at 0, as in the other pickers.
	const tiers =
		supporters === null || supporters === ANY_SUPPORTER || choices.tiers.some((tier) => tier.tier_name === supporters)
			? choices.tiers
			: [...choices.tiers, { tier_name: supporters, gallery_style: null, count: 0 }]
	const pick = (next: string | null) => {
		if (next !== supporters) onFilter(next)
		onClose()
	}

	return (
		<GalleryFilterDialog label="Filter by supporters" title="Show teams from" small onClose={onClose}>
			<div className="flex flex-col gap-2">
				<SupporterChoice name="Everyone" note="Every team" current={supporters === null} onPick={() => pick(null)} />
				{(choices.count > 0 || supporters === ANY_SUPPORTER) && (
					<SupporterChoice
						name="Supporters"
						note={countLabel(choices.count, "team")}
						current={supporters === ANY_SUPPORTER}
						onPick={() => pick(ANY_SUPPORTER)}
					/>
				)}
				{tiers.map((tier) => (
					<SupporterChoice
						key={tier.tier_name}
						name={tier.gallery_style ? <TierChip poster={tier} /> : tier.tier_name}
						note={countLabel(tier.count, "team")}
						current={supporters === tier.tier_name}
						onPick={() => pick(tier.tier_name)}
					/>
				))}
			</div>
		</GalleryFilterDialog>
	)
}

function SupporterChoice({ name, note, current, onPick }: {
	name: ReactNode
	note: string
	current: boolean
	onPick: () => void
}) {
	return (
		<button type="button" aria-pressed={current} onClick={onPick} className={`flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-left ${choiceClass(current)}`}>
			<span className="flex items-center text-sm font-medium text-gray-100">{name}</span>{" "}
			<span className="shrink-0 text-xs text-gray-400">{note}</span>
		</button>
	)
}
