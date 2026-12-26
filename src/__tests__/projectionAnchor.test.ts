import { describe, expect, it } from 'vitest'
import { projectionAnchor } from '../utils/projectionAnchor'

const NOW = new Date('2026-12-07T14:30:00Z')
const MIDNIGHT = new Date('2026-12-07T00:00:00Z')

describe('projectionAnchor', () => {
  it('starts at the clock, with spans and race payouts from its UTC midnight', () => {
    expect(projectionAnchor(null, NOW)).toEqual({ now: NOW, today: MIDNIGHT, racesFrom: MIDNIGHT })
  })

  it('gives the same answer when asked again from its own now, so two readers agree', () => {
    const first = projectionAnchor(null, NOW)
    expect(projectionAnchor(null, first.now)).toEqual(first)
  })
})
