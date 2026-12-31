import { Check } from "lucide-react"

/**
 * Where an uma's portrait would be, for the wins nobody was named for ("Not
 * sure who"): dashed, as the Loss column's square is. The caller gives its size,
 * its corners and the dashes' colour: gray-600 as a column's head, gray-500 in
 * a list, where it stands beside portraits.
 */
export function NotSureSquare({ className }: { className: string }) {
	return (
		<span className={`flex shrink-0 items-center justify-center border-[1.5px] border-dashed text-gray-400 ${className}`} aria-hidden="true">
			<Check className="h-3.5 w-3.5" />
		</span>
	)
}
