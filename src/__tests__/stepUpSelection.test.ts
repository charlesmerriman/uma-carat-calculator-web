import { describe, it, expect } from 'vitest'
import {
  SELECTION_SLOTS,
  cardIdOf,
  certainCopiesOf,
  clearSlot,
  defaultSelectionFor,
  effectiveSelections,
  hasCustomSelection,
  pickForClimb,
  findStepFiveCards,
  replaceSelectionsFor,
  selectedCardIds,
  selectionsForStepUp,
  setTarget,
  slotView,
  stepFivePicks,
  toggleCard,
} from '../utils/stepUpSelection'
import type {
  BannerStepUp,
  BannerSupport,
  BannerUma,
  UserStepUpSelection,
} from '../types'

/**
 * Slot bookkeeping for a Select Step-Up's ten picks.
 *
 * NOTHING HERE MAY MOVE A NUMBER. The step-up target rate is 3% / 10 and holds
 * whichever ten are chosen — utils/stepUpLadder.ts owns everything that does
 * affect the projection, and its tests must keep passing unedited.
 */

const timeline = {
  id: 1,
  name: 'Window',
  banner_category: 'standard' as const,
  start_date: '2099-01-01T22:00:00Z',
  end_date: '2099-02-01T21:59:59Z',
  is_predicted: false,
  jp_start_date: null,
  jp_end_date: null,
  global_start_date: '2099-01-01T22:00:00Z',
  global_end_date: '2099-02-01T21:59:59Z',
  schedule_offset_days: 0,
  applied_offset_days: 0,
  image: '',
}

const umaStepUp: BannerStepUp = {
  id: 7,
  banner_timeline: timeline,
  anniversary_event: 14,
  name: '5th Anniversary ★3 Select Step-Up',
  card_type: 'uma',
  banner_count: 2,
  max_steps: 10,
  jp_cutoff_date: '2026-01-30',
  image: null,
  admin_comments: '',
  order: 0,
}

const supportStepUp: BannerStepUp = { ...umaStepUp, id: 8, card_type: 'support' }

/** Fill n slots of `stepUp` with card ids 101, 102, … */
const fill = (stepUp: BannerStepUp, count: number): UserStepUpSelection[] => {
  let selections: UserStepUpSelection[] = []
  for (let i = 0; i < count; i += 1) {
    selections = toggleCard(selections, stepUp, 101 + i)
  }
  return selections
}

describe('toggleCard', () => {
  it('places the first pick in slot 1', () => {
    const next = toggleCard([], umaStepUp, 101)
    expect(next).toEqual([
      { banner_step_up: 7, uma: 101, support: null, slot: 1, is_target: false },
    ])
  })

  it('writes the card to the FK its pool implies', () => {
    expect(toggleCard([], umaStepUp, 101)[0]).toMatchObject({ uma: 101, support: null })
    expect(toggleCard([], supportStepUp, 101)[0]).toMatchObject({ uma: null, support: 101 })
  })

  it('removes a card that is already chosen', () => {
    const chosen = toggleCard([], umaStepUp, 101)
    expect(toggleCard(chosen, umaStepUp, 101)).toEqual([])
  })

  it('reuses the lowest free slot rather than drifting rightwards', () => {
    // Clear slot 2 of three picks, then pick again — the new card lands back in
    // 2, not in 4. Otherwise a few edits push the grid off the end.
    const three = fill(umaStepUp, 3)
    const gapped = clearSlot(three, 2)
    const refilled = toggleCard(gapped, umaStepUp, 999)
    expect(refilled.find((s) => s.uma === 999)?.slot).toBe(2)
  })

  it('keeps the result in slot order', () => {
    const gapped = clearSlot(fill(umaStepUp, 3), 2)
    const refilled = toggleCard(gapped, umaStepUp, 999)
    expect(refilled.map((s) => s.slot)).toEqual([1, 2, 3])
  })

  it('refuses an eleventh card rather than evicting an earlier pick', () => {
    const full = fill(umaStepUp, SELECTION_SLOTS)
    expect(full).toHaveLength(SELECTION_SLOTS)
    expect(toggleCard(full, umaStepUp, 999)).toBe(full)
  })

  it('still allows deselecting when full', () => {
    const full = fill(umaStepUp, SELECTION_SLOTS)
    expect(toggleCard(full, umaStepUp, 101)).toHaveLength(SELECTION_SLOTS - 1)
  })

  it('leaves the plan without a step 5 pick when that card is removed', () => {
    // Deliberately does NOT promote a neighbour: which copy you'd guarantee is
    // a real decision, and guessing it makes a plan quietly mean something else.
    const withTarget = setTarget(fill(umaStepUp, 3), 2)
    const after = toggleCard(withTarget, umaStepUp, 102)
    expect(pickForClimb(after, 1)).toBeNull()
    expect(after).toHaveLength(2)
  })
})

describe('setTarget', () => {
  it('marks exactly one slot', () => {
    const next = setTarget(fill(umaStepUp, 3), 2)
    expect(next.filter((s) => s.is_target).map((s) => s.slot)).toEqual([2])
  })

  it('moves the marker rather than adding a second', () => {
    // The server enforces one target per banner with a partial unique index;
    // sending two would 400 the whole PATCH.
    const next = setTarget(setTarget(fill(umaStepUp, 3), 1), 3)
    expect(next.filter((s) => s.is_target).map((s) => s.slot)).toEqual([3])
  })

  it('clears the marker when the same slot is named again', () => {
    const once = setTarget(fill(umaStepUp, 3), 2)
    expect(pickForClimb(setTarget(once, 2), 1)).toBeNull()
  })
})

describe('a step 5 pick for each climb', () => {
  const [A, B, C] = [101, 102, 103]
  const thrice = { ...umaStepUp, banner_count: 3 }
  /** Three cards, with `marks` as the server stores them: [is_target, later_pick]. */
  const stored = (...marks: [boolean, number | null][]): UserStepUpSelection[] =>
    fill(thrice, 3).map((row, i) => ({ ...row, is_target: marks[i]?.[0] ?? false, later_pick: marks[i]?.[1] ?? null }))
  const climbed = (rows: UserStepUpSelection[], climbs = 3) =>
    Array.from({ length: climbs }, (_, i) => {
      const pick = pickForClimb(rows, i + 1)
      return pick && cardIdOf(pick)
    })
  const slotOf = (card: number) => card - 100

  // The five arrangements one column has to hold, as backend/docs/data-model.md lists them.
  const SHAPES: [string, number[], UserStepUpSelection[]][] = [
    ['A, A, A', [A, A, A], stored([true, null])],
    ['A, B, B', [A, B, B], stored([true, null], [false, 2])],
    ['A, A, B', [A, A, B], stored([true, null], [false, 3])],
    ['A, B, A', [A, B, A], stored([true, 3], [false, 2])],
    ['A, B, C', [A, B, C], stored([true, null], [false, 2], [false, 3])],
  ]

  it.each(SHAPES)('reads %s', (_name, cards, rows) => {
    expect(climbed(rows)).toEqual(cards)
  })

  it.each(SHAPES)('stores %s from three presses, in either order', (_name, cards, rows) => {
    const press = (climbs: number[]) =>
      climbs.reduce((now, climb) => {
        const held = pickForClimb(now, climb)
        // Its marker is lit already, and nobody presses a lit one to choose it.
        return held && cardIdOf(held) === cards[climb - 1] ? now : setTarget(now, slotOf(cards[climb - 1]), climb)
      }, fill(thrice, 3))
    expect(climbed(press([1, 2, 3]))).toEqual(cards)
    expect(press([1, 2, 3]).map((row) => [row.is_target, row.later_pick ?? null])).toEqual(
      rows.map((row) => [row.is_target, row.later_pick]))
    expect(climbed(press([3, 2, 1]))).toEqual(cards)
  })

  it('never leaves two cards on one climb, whatever is pressed', () => {
    // Every pair of presses from every shape: the server has an index per climb,
    // and two rows on one would take the whole save down.
    for (const [, , start] of SHAPES)
      for (let one = 0; one < 9; one += 1)
        for (let two = 0; two < 9; two += 1) {
          const after = [one, two].reduce((now, n) => setTarget(now, (n % 3) + 1, Math.floor(n / 3) + 1), start)
          const laterClimbs = after.flatMap((row) => row.later_pick ?? [])
          expect(new Set(laterClimbs).size).toBe(laterClimbs.length)
          expect(after.filter((row) => row.is_target).length).toBeLessThanOrEqual(1)
        }
  })

  it('moves a lone star for every climb, as when there was only one', () => {
    expect(climbed(setTarget(stored([true, null]), slotOf(B)))).toEqual([B, B, B])
  })

  it('goes back to the climb before when a later marker is pressed again', () => {
    expect(climbed(setTarget(stored([true, null], [false, 2]), slotOf(B), 2))).toEqual([A, A, A])
  })

  it('changes nothing when a repeated marker is pressed', () => {
    const rows = stored([true, null], [false, 2])
    expect(setTarget(rows, slotOf(B), 3)).toEqual(rows)
  })

  it('ignores a pick for a climb that is no longer sold, and keeps it', () => {
    const rows = stored([true, null], [false, 3])
    expect(stepFivePicks(rows, umaStepUp).map(({ pick, climbs }) => [cardIdOf(pick), climbs])).toEqual([[A, [1, 2]]])
    expect(certainCopiesOf(rows, B, 2)).toBe(0)
    // Moving the second climb's marker leaves the hidden third where it was.
    expect(climbed(setTarget(rows, slotOf(C), 2))).toEqual([A, C, B])
  })

  it('names each card once, the first climb first', () => {
    expect(stepFivePicks(SHAPES[3][2], thrice).map(({ pick, climbs }) => [cardIdOf(pick), climbs])).toEqual([
      [A, [1, 3]], [B, [2]],
    ])
  })

  it('counts the finished climbs that hand one card over', () => {
    const rows = SHAPES[3][2]
    expect([0, 1, 2, 3].map((rounds) => certainCopiesOf(rows, A, rounds))).toEqual([0, 1, 1, 2])
    expect([0, 1, 2, 3].map((rounds) => certainCopiesOf(rows, B, rounds))).toEqual([0, 0, 1, 1])
  })

  it('counts every climb for one pick, and for none', () => {
    for (const rounds of [0, 1, 2, 3]) {
      expect(certainCopiesOf(stored([true, null]), A, rounds)).toBe(rounds)
      expect(certainCopiesOf([], null, rounds)).toBe(rounds)
      expect(certainCopiesOf(stored(), null, rounds)).toBe(rounds)
    }
  })
})

describe('clearSlot', () => {
  it('empties one slot and leaves the others where they are', () => {
    const next = clearSlot(fill(umaStepUp, 3), 2)
    expect(next.map((s) => s.slot)).toEqual([1, 3])
  })
})

describe('slotView', () => {
  it('always returns ten entries', () => {
    expect(slotView([])).toHaveLength(SELECTION_SLOTS)
    expect(slotView(fill(umaStepUp, 3))).toHaveLength(SELECTION_SLOTS)
  })

  it('turns sparse rows into a dense grid with nulls in the gaps', () => {
    // An empty slot is an ABSENT row on the server — this is where that becomes
    // the grid the UI draws.
    const view = slotView(clearSlot(fill(umaStepUp, 3), 2))
    expect(view[0]).not.toBeNull()
    expect(view[1]).toBeNull()
    expect(view[2]).not.toBeNull()
    expect(view[9]).toBeNull()
  })

  it('ignores a slot number outside the grid instead of growing it', () => {
    const rogue: UserStepUpSelection[] = [
      { banner_step_up: 7, uma: 1, support: null, slot: 99, is_target: false },
    ]
    expect(slotView(rogue).every((entry) => entry === null)).toBe(true)
    expect(slotView(rogue)).toHaveLength(SELECTION_SLOTS)
  })
})

describe('selectionsForStepUp / replaceSelectionsFor', () => {
  const mixed: UserStepUpSelection[] = [
    ...fill(umaStepUp, 2),
    ...fill(supportStepUp, 3),
  ]

  it('filters to one banner', () => {
    expect(selectionsForStepUp(mixed, 7)).toHaveLength(2)
    expect(selectionsForStepUp(mixed, 8)).toHaveLength(3)
  })

  it('returns slot order even when the input is not sorted', () => {
    const shuffled = [...selectionsForStepUp(mixed, 8)].reverse()
    expect(selectionsForStepUp(shuffled, 8).map((s) => s.slot)).toEqual([1, 2, 3])
  })

  it('swaps one banner\'s selections without touching the others', () => {
    const next = replaceSelectionsFor(mixed, 7, [])
    expect(selectionsForStepUp(next, 7)).toEqual([])
    expect(selectionsForStepUp(next, 8)).toHaveLength(3)
  })
})

describe('selectedCardIds', () => {
  it('collects ids from whichever pool the rows came from', () => {
    const mixed = [...fill(umaStepUp, 2), ...fill(supportStepUp, 1)]
    expect(selectedCardIds(mixed)).toEqual(new Set([101, 102]))
  })

  it('skips a row whose card has gone', () => {
    const orphan: UserStepUpSelection[] = [
      { banner_step_up: 7, uma: null, support: null, slot: 1, is_target: false },
    ]
    expect(selectedCardIds(orphan).size).toBe(0)
  })
})

describe('findStepFiveCards', () => {
  const uma = {
    id: 101,
    name: 'Kiseki',
    image: 'kiseki.png',
    admin_comments: '',
    recommendation: '',
    purpose: '',
    first_jp_date: '2025-06-01',
    is_time_limited: false,
    is_three_star: true,
  }
  const support = {
    id: 201,
    name: 'Matikanefukukitaru',
    image: 'fuku.png',
    admin_comments: '',
    recommendation: '',
    purpose: '',
    first_jp_date: '2025-06-01',
  }
  const umaBanners: BannerUma[] = [
    {
      id: 1, banner_timeline: timeline, name: 'B', admin_comments: '', umas: [uma],
      free_pulls: 0, is_recommended: false,
    },
  ]
  const supportBanners: BannerSupport[] = [
    {
      id: 2, banner_timeline: timeline, name: 'B', admin_comments: '',
      support_cards: [support], free_pulls: 0, is_recommended: false,
    },
  ]

  it('is empty when no step 5 pick has been named', () => {
    expect(findStepFiveCards(fill(umaStepUp, 3), umaStepUp, umaBanners, supportBanners)).toEqual([])
  })

  it('resolves the marked uma', () => {
    const selections = setTarget(toggleCard([], umaStepUp, 101), 1)
    expect(findStepFiveCards(selections, umaStepUp, umaBanners, supportBanners)).toEqual([{
      id: 101,
      climbs: [1, 2],
      name: 'Kiseki',
      image: 'kiseki.png',
      uma: { id: 101, portrait: null, portrait_layers: null, portrait_layers_small: null },
    }])
  })

  it('resolves the marked support card', () => {
    const selections = setTarget(toggleCard([], supportStepUp, 201), 1)
    const [art] = findStepFiveCards(selections, supportStepUp, umaBanners, supportBanners)
    expect(art).toMatchObject({ name: 'Matikanefukukitaru', image: 'fuku.png', uma: null })
    // A support pick carries what its card frame draws (FramedCard): with no
    // borderless art uploaded, the frame falls back to the bordered picture.
    expect(art?.frame).toMatchObject({ image: 'fuku.png', image_borderless: null })
  })

  it('resolves a pick regardless of the campaign cutoff', () => {
    // Deliberately unfiltered, unlike useEligibleCardCatalogue: a pick that a
    // later cutoff correction put out of reach should keep rendering in the
    // planner rather than blink out. The picker is where staleness is flagged.
    const late = { ...uma, id: 102, name: 'Too New', first_jp_date: '2099-01-01' }
    const banners: BannerUma[] = [{ ...umaBanners[0], umas: [late] }]
    const selections = setTarget(toggleCard([], umaStepUp, 102), 1)
    expect(findStepFiveCards(selections, umaStepUp, banners, supportBanners)[0]?.name).toBe('Too New')
  })

  it('leaves out a marked card that is no longer in the catalogue', () => {
    const selections = setTarget(toggleCard([], umaStepUp, 999), 1)
    expect(findStepFiveCards(selections, umaStepUp, umaBanners, supportBanners)).toEqual([])
  })
})


describe('defaultSelectionFor', () => {
  // The catalogue arrives newest-first from useEligibleCardCatalogue, so "most
  // recently available" is just the top of it.
  const catalogue = Array.from({ length: 25 }, (_, i) => ({ value: 500 + i }))

  it('takes the ten most recently available cards', () => {
    const rows = defaultSelectionFor(umaStepUp, catalogue)
    expect(rows).toHaveLength(SELECTION_SLOTS)
    expect(rows.map((r) => r.uma)).toEqual([
      500, 501, 502, 503, 504, 505, 506, 507, 508, 509,
    ])
  })

  it('fills slots 1..10 in catalogue order', () => {
    expect(defaultSelectionFor(umaStepUp, catalogue).map((r) => r.slot)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ])
  })

  it('gives the step 5 pick to the single most recent card', () => {
    const rows = defaultSelectionFor(umaStepUp, catalogue)
    expect(rows.filter((r) => r.is_target).map((r) => r.uma)).toEqual([500])
  })

  it('writes the card to the FK the pool implies', () => {
    expect(defaultSelectionFor(umaStepUp, catalogue)[0]).toMatchObject({
      uma: 500, support: null,
    })
    expect(defaultSelectionFor(supportStepUp, catalogue)[0]).toMatchObject({
      uma: null, support: 500,
    })
  })

  it('takes what exists rather than padding when fewer than ten are eligible', () => {
    const rows = defaultSelectionFor(umaStepUp, catalogue.slice(0, 3))
    expect(rows).toHaveLength(3)
    expect(rows.filter((r) => r.is_target)).toHaveLength(1)
  })

  it('produces nothing when no card is eligible', () => {
    expect(defaultSelectionFor(umaStepUp, [])).toEqual([])
  })
})

describe('effectiveSelections — the default/custom seam', () => {
  const catalogue = Array.from({ length: 25 }, (_, i) => ({ value: 500 + i }))

  it('shows the default while the user has stored nothing', () => {
    expect(hasCustomSelection([])).toBe(false)
    expect(effectiveSelections([], umaStepUp, catalogue)).toHaveLength(SELECTION_SLOTS)
  })

  it('shows the stored picks once there are any, ignoring the catalogue', () => {
    const mine = fill(umaStepUp, 2)
    expect(hasCustomSelection(mine)).toBe(true)
    expect(effectiveSelections(mine, umaStepUp, catalogue)).toBe(mine)
  })

  it('materialises all ten the moment one is edited', () => {
    // The first edit lands on the DEFAULT array, so what gets stored is the
    // whole selection with the edit applied — not one lone row.
    const shown = effectiveSelections([], umaStepUp, catalogue)
    const edited = clearSlot(shown, 4)
    expect(edited).toHaveLength(SELECTION_SLOTS - 1)
    expect(hasCustomSelection(edited)).toBe(true)
  })

  it('keeps a custom selection frozen when the catalogue gains newer cards', () => {
    // An untouched default tracks new releases; a chosen one must not move.
    const shown = effectiveSelections([], umaStepUp, catalogue)
    const mine = setTarget(shown, 3)
    const newer = [{ value: 999 }, ...catalogue]
    expect(effectiveSelections(mine, umaStepUp, newer)).toBe(mine)
    expect(effectiveSelections([], umaStepUp, newer)[0].uma).toBe(999)
  })

  it('returns to the default when every slot is cleared', () => {
    // Not a trap: the game gives you ten picks and no way to decline them, so
    // there is no plan a user could express by choosing nothing. Empty is the
    // same "I haven't decided" state they started in.
    let mine = effectiveSelections([], umaStepUp, catalogue)
    for (let slot = 1; slot <= SELECTION_SLOTS; slot += 1) {
      mine = clearSlot(mine, slot)
    }
    expect(mine).toEqual([])
    expect(effectiveSelections(mine, umaStepUp, catalogue)).toHaveLength(SELECTION_SLOTS)
  })
})
