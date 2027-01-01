/** A number that rolls when it changes. Why the null: motion/roll.ts. */
export function Figure({ children, className = "" }: { children: string; className?: string }) {
	return <span data-figure="" className={`inline-block ${className}`}>{children}{null}</span>
}
