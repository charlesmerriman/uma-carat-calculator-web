import type { OwnedCopies } from '../hooks/useOwnedCopies'

/** A row's owned copies in a test: `counts` by "Uma:1" / "Support:1", else none. */
export const ownedCopiesOf = (
  counts: Record<string, number> = {},
  set: OwnedCopies['set'] = () => {},
): OwnedCopies => ({ of: (kind, cardId) => counts[`${kind}:${cardId}`] ?? 0, set })
