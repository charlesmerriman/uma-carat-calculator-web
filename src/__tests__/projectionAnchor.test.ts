import { describe, expect, it } from 'vitest'
import { DEFAULT_GUEST_STATS } from '../services/guestMigration'
import type { UserStats } from '../types'
import { formatDate } from '../utils/dateFormat'
import { balanceDate, balancesFromDay, balancesFromNow, projectionAnchor } from '../utils/projectionAnchor'

const NOW = new Date('2026-12-22T14:30:00Z')
const MIDNIGHT = new Date('2026-12-22T00:00:00Z')
const dated = (balances_at: string | null): UserStats => ({ ...DEFAULT_GUEST_STATS, balances_at })

describe('projectionAnchor', () => {
  it.each([
    ['nobody signed in', null],
    ['no date', dated(null)],
    ['a date still ahead', dated('2026-12-22T14:30:01Z')],
    ['a date that cannot be read', dated('soon')],
  ])('starts at the clock with %s, spans and race payouts from its UTC midnight', (_, stats) => {
    expect(projectionAnchor(stats, NOW)).toEqual({ now: NOW, today: MIDNIGHT, racesFrom: MIDNIGHT })
  })

  it('starts at a set date, race payouts from its exact instant', () => {
    const at = new Date('2026-12-07T18:00:00Z')
    expect(projectionAnchor(dated('2026-12-07T18:00:00Z'), NOW)).toEqual({
      now: at, today: new Date('2026-12-07T00:00:00Z'), racesFrom: at,
    })
  })

  it('reads a date before launch as the end of the day before it', () => {
    expect(balanceDate(dated('2020-01-01T00:00:00Z'), NOW)?.toISOString()).toBe('2025-06-25T23:59:59.000Z')
  })

  it.each([null, '2026-12-07T18:00:00Z', '2020-01-01T00:00:00Z', '2099-01-01T00:00:00Z'])(
    'gives the same answer when asked again from its own now, so two readers agree (%s)',
    (balances_at) => {
      const first = projectionAnchor(dated(balances_at), NOW)
      expect(projectionAnchor(dated(balances_at), first.now)).toEqual(first)
    }
  )
})

describe('what the field stores', () => {
  it('stores the end of a picked day, which reads as that day', () => {
    const stored = balancesFromDay('2026-12-07', NOW)!
    expect(new Date(stored).getTime()).toBe(new Date(2026, 11, 7, 23, 59, 59).getTime())
    expect(formatDate(stored)).toBe('2026/12/7')
  })

  it('stores now for today, and to the second', () => {
    const clock = new Date(2026, 11, 22, 9, 15, 30, 640)
    expect(new Date(balancesFromDay('2026-12-22', clock)!).getTime()).toBe(new Date(2026, 11, 22, 9, 15, 30).getTime())
    expect(balancesFromNow(clock)).toBe(balancesFromDay('2026-12-22', clock))
    expect(balanceDate(dated(balancesFromNow(clock)), clock)).not.toBeNull()
  })

  it('takes the day before launch, and no day before it, after today or half typed', () => {
    expect(balancesFromDay('2025-06-25', NOW)).not.toBeNull()
    for (const day of ['2025-06-24', '2027-01-01', '0002-12-07', '']) expect(balancesFromDay(day, NOW)).toBeNull()
  })
})
