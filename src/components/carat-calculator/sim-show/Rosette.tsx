/**
 * A prize rosette: the mark of the card the player came for, opening behind her
 * when she lands and small on her corner afterwards. Drawn here, so it is the
 * site's own. Two rings of pleats, gold over cream, and two tails.
 */
const PLEATS = 28

/** One ring of pleats, each a wedge with a rounded end, every other one darker. */
function Ring({ radius, light, dark, offset = 0 }: { radius: number; light: string; dark: string; offset?: number }) {
	const point = (step: number, far: number) => {
		const angle = ((step + offset) / PLEATS) * Math.PI * 2
		return `${(100 + Math.cos(angle) * far).toFixed(1)} ${(100 + Math.sin(angle) * far).toFixed(1)}`
	}
	return Array.from({ length: PLEATS }, (_, pleat) => (
		<path
			key={pleat}
			d={`M100 100L${point(pleat, radius * 0.95)}Q${point(pleat + 0.5, radius * 1.09)} ${point(pleat + 1, radius * 0.95)}Z`}
			fill={pleat % 2 === 0 ? light : dark}
		/>
	))
}

export function Rosette({ className = "", tails = true }: { className?: string; tails?: boolean }) {
	return (
		<svg viewBox={tails ? "0 0 200 236" : "0 0 200 200"} aria-hidden="true" className={className}>
			{tails && (
				<>
					<path d="M78 150L52 232L73 218L88 236L108 160Z" fill="#d99a1c" />
					<path d="M122 150L148 232L127 218L112 236L92 160Z" fill="#f0b93a" />
				</>
			)}
			<Ring radius={94} light="#f7cf5e" dark="#dfa42b" />
			<Ring radius={74} light="#fffaf0" dark="#f3e2bd" offset={0.5} />
			<circle cx="100" cy="100" r="52" fill="#f5c542" />
			<circle cx="100" cy="100" r="45" fill="none" stroke="#fffaf0" strokeWidth="3" />
			{/* Seen only on the small one: on the large one her card is in front of it. */}
			<path d="M84 76C79 100 82 126 100 126S121 100 116 76" fill="none" stroke="#7a4d06" strokeWidth="13" strokeLinecap="round" />
		</svg>
	)
}
