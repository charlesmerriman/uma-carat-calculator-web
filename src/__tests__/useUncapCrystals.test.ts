/**
 * The uncap panel reads event shards from the ledger (notes/carat-data-sheet-plan.md,
 * PR 5), so it follows whichever source the backend built the ledger from.
 */
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useUncapCrystals } from '../hooks/useUncapCrystals'
import { DEFAULT_CONSTANTS } from '../constants/gameConstants'
import type { IncomeLedgerRow } from '../types/ledger'
import type { UserStats } from '../types'

const stats = {
  ssr_shards: 5, sr_shards: 0, ssr_crystals: 1, sr_crystals: 0,
  champions_meeting_rank: null, league_of_heroes_rank: null, training_pass: false,
} as unknown as UserStats

function eventRow(date: string, ssr: number): IncomeLedgerRow {
  return {
    date, kind: 'event', source_id: 1, name: 'Story', is_predicted: false, throughout_end: null,
    event_number: null, carats: 0, carats_throughout: 0, uma_tickets: 0, support_tickets: 0,
    ssr_shards: ssr, ssr_crystals: 0, sr_shards: 0, sr_crystals: 0,
  }
}

describe('useUncapCrystals', () => {
  it('adds the shards of ledger event rows that land by the chosen end', () => {
    const ledger = [eventRow('2099-01-02T22:00:00Z', 10), eventRow('2099-03-01T22:00:00Z', 7)]
    const { result } = renderHook(() =>
      useUncapCrystals(stats, ledger, [], [], '2099-02-01T21:59:59Z', DEFAULT_CONSTANTS))
    // 5 owned + 10 from the first event = 15 shards; the second lands too late.
    expect(result.current.ssrShards).toBe(15)
    expect(result.current.ssrCrystals).toBe(1)
  })

  it('turns twenty shards into a crystal', () => {
    const { result } = renderHook(() =>
      useUncapCrystals(stats, [eventRow('2099-01-02T22:00:00Z', 15)], [], [], '2099-02-01T21:59:59Z', DEFAULT_CONSTANTS))
    expect(result.current.ssrShards).toBe(0)
    expect(result.current.ssrCrystals).toBe(2)
  })
})
