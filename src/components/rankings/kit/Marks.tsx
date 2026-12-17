/**
 * One to three small bars: how much to trust a figure from players' logs.
 * What wins (PvpTab) marks a CM Runs win rate at 20, 100 and 300 races; the
 * Team Trials tab marks an uma's average score at 1, 10 and 50 runs. The
 * server sends the mark, never the count behind it.
 */
export function Marks({ marks }: { marks: 1 | 2 | 3 }) {
	return (
		<span role="img" aria-label={`Trust ${marks} of 3`} className="inline-flex items-end gap-px">
			{[1, 2, 3].map((step) => (
				<i key={step} className={`inline-block h-2.5 w-[3px] rounded-[1px] ${step <= marks ? "bg-status-running" : "bg-gray-600"}`} />
			))}
		</span>
	)
}
