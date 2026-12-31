import type { PlannedProduct } from "../../hooks/useSelectorPlanner"
import { buildQuantityChips } from "../../utils/countChips"
import { formatDate } from "../../utils/dateFormat"
import { formatUsd } from "../../utils/formatCurrency"
import { CountStepper } from "../carat-calculator/CountStepper"
import { NumberField } from "../NumberField"

/** A campaign's discounted carat packs, each with the game's own carat picture. */
export const CaratPacks = ({ packs, firstDay, locked, hasEnded, onQuantityChange }: {
	packs: PlannedProduct[]
	/** The day the campaign's purchases open. */
	firstDay: string | null
	/** Undated or ended: nothing here can be planned. */
	locked: boolean
	hasEnded: boolean
	onQuantityChange: (line: PlannedProduct, quantity: number) => void
}) => (
	<ul className="sel-packs">
		{packs.map((line) => {
			const { product, quantity } = line
			// Only on a pack that opens later than the card's first date: an
			// anniversary's 1500 pack goes on sale with Part 3 (our game-data expert).
			const opensAt = product.opens_at && firstDay && formatDate(product.opens_at) !== formatDate(firstDay) ? formatDate(product.opens_at) : null
			return (
				<li key={product.id} className="sel-pack">
					<img src="/item_icon_00043.png" alt="" loading="lazy" decoding="async" className="h-10 w-10 shrink-0" />
					<span className="min-w-0 flex-1">
						<span className="block text-sm leading-tight font-semibold text-gray-100">{product.name}</span>
						<span className="block text-xs text-gray-400">
							{formatUsd(product.usd_cost)}
							{opensAt && ` · from ${opensAt}`}
						</span>
						{!hasEnded && line.isPaidOut && <span className="block text-xs text-gray-400">Carats not counted</span>}
					</span>
					{hasEnded ? (
						<span className="w-16 shrink-0 text-center text-sm font-semibold tabular-nums text-gray-100">{quantity}</span>
					) : (
						// NumberField rather than a native number input: it selects its
						// contents on focus like every other count on the site, so typing
						// replaces the value. The pad (±1 and Max) opens on that same focus.
						// onQuantityChange clamps to max_quantity, and NumberField re-syncs
						// to the clamped value.
						<span className="w-16 shrink-0">
							<CountStepper
								value={quantity}
								onChange={(next) => onQuantityChange(line, next)}
								chips={buildQuantityChips(product.max_quantity)}
								label="Quantity"
							>
								<NumberField
									value={quantity}
									disabled={locked}
									ariaLabel={`Quantity of ${product.name}`}
									className="field w-full px-2 text-center"
									onChange={(next) => onQuantityChange(line, next)}
								/>
							</CountStepper>
						</span>
					)}
				</li>
			)
		})}
	</ul>
)
