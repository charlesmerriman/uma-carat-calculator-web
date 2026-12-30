import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FILTER,
  filterEvents,
  filterOptions,
  isFilterChanged,
  offeredFilter,
  onlyWidens,
  setTicks,
  showsLegendRaces,
  tickState,
} from '../components/timeline/timelineFilter'
import type { StoryEvent } from '../types'

/** Only what the filter reads: the kind and its words. */
const event = (id: number, kind: string, label: string | null = null, order: number | null = null) =>
  ({ id, kind, kind_label: label, kind_order: order, name: `Event ${id}` }) as StoryEvent

const options = (shownEvents: StoryEvent[], optionalEvents: StoryEvent[] = [], hasLegendRaces = false) =>
  filterOptions({
    categories: new Set(['rerun', 'standard']), races: new Set(), markers: new Set(), shownEvents, optionalEvents, hasLegendRaces,
  })

describe('the Timeline filter', () => {
  const shown = [event(1, 'story'), event(2, 'login_gift', 'Login gift', 10), event(3, 'cup', 'Cup', 90)]
  const optional = [event(4, 'login_gift', 'Login gift', 10), event(5, 'uma_story', 'Uma story', 20)]

  it("takes each kind's default from which of its events the API shows", () => {
    expect(options(shown, optional).filter((option) => option.group === 'event').map((o) => [o.label, o.initial])).toEqual([
      ['Story events', 'on'],
      ['Login gift', 'some'],
      ['Uma story', 'off'],
      ['Cup', 'on'],
    ])
  })

  it('puts Legend Races between the built-in kinds and the added ones', () => {
    const labels = options([...shown, event(6, 'special')], optional, true).filter((o) => o.group === 'event').map((o) => o.label)
    expect(labels).toEqual(['Story events', 'Special events', 'Legend Races', 'Login gift', 'Uma story', 'Cup'])
  })

  it('never lets an optional event through untouched', () => {
    expect(filterEvents(DEFAULT_FILTER, shown, optional).map((e) => e.id)).toEqual([1, 2, 3])
  })

  it('holds only what differs from the default', () => {
    const all = options(shown, optional)
    const everyEvent = all.filter((option) => option.group === 'event')
    const ticked = setTicks(DEFAULT_FILTER, everyEvent, true)
    expect(ticked.choices).toEqual({ 'event:login_gift': true, 'event:uma_story': true })
    expect(filterEvents(ticked, shown, optional).map((e) => e.id)).toEqual([1, 2, 3, 4, 5])

    const cleared = setTicks(ticked, everyEvent, false)
    expect(filterEvents(cleared, shown, optional)).toEqual([])
    expect(everyEvent.map((option) => tickState(option, cleared))).toEqual(['off', 'off', 'off', 'off'])
  })

  it('follows a default the admin changes after the filter was stored', () => {
    const stored = setTicks(DEFAULT_FILTER, options(shown, optional).filter((o) => o.key === 'event:uma_story'), true)
    // Uma stories now show by themselves: the stored tick says nothing new.
    const now = offeredFilter(stored, options([...shown, event(5, 'uma_story', 'Uma story', 20)]), [])
    expect(isFilterChanged(now)).toBe(false)
  })

  it('clears Legend Races like any other type', () => {
    const legend = options([], [], true).filter((o) => o.label === 'Legend Races')
    expect(showsLegendRaces(DEFAULT_FILTER)).toBe(true)
    expect(showsLegendRaces(setTicks(DEFAULT_FILTER, legend, false))).toBe(false)
  })

  it("keeps the reader's place only when Show only can have added cards", () => {
    expect(onlyWidens(['recommended'], [])).toBe(true)
    expect(onlyWidens([], ['recommended'])).toBe(false)
    // The paid kinds are "any of these": the first narrows, the next adds.
    expect(onlyWidens([], ['stamp'])).toBe(false)
    expect(onlyWidens(['stamp'], ['stamp', 'scout'])).toBe(true)
    expect(onlyWidens(['stamp', 'scout'], ['stamp'])).toBe(false)
    expect(onlyWidens(['stamp', 'scout'], [])).toBe(true)
    // Swapping one kind of question for another is never a widening.
    expect(onlyWidens(['recommended'], ['stamp'])).toBe(false)
  })
})
