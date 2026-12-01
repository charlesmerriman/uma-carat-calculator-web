/**
 * Admin view's switch on every event row (notes/carat-data-sheet-plan.md,
 * PR 8): nothing for a player; in Admin view a hidden row says so, and the
 * switch saves the opposite of what the row shows.
 */
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StoryEventStrip } from '../components/timeline/StoryEventStrip'
import { publishAdminTimelineEvents } from '../services/adminTimelineEvents'
import type { StoryEvent } from '../types'

const event = (overrides: Partial<StoryEvent> = {}): StoryEvent => ({
  id: 1, game_id: null, name: 'Countdown to New Year’s', image: null, banner_timeline: 72,
  start_date: '2026-12-20T15:00:00Z', end_date: '2026-12-29T21:59:59Z', claim_end_date: null,
  is_predicted: true, applied_offset_days: 0, carat_amount: 750, uma_ticket_amount: 0,
  support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0, cards: [],
  kind: 'login_gift', kind_label: 'Login gift', kind_order: 10,
  ...overrides,
})

const draw = (events: StoryEvent[]) =>
  render(<MemoryRouter><StoryEventStrip events={events} /></MemoryRouter>)

afterEach(() => act(() => publishAdminTimelineEvents(null)))

describe('the event switch in Admin view', () => {
  it('draws nothing extra for a player', () => {
    draw([event()])
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByText('Hidden from players')).toBeNull()
  })

  it('marks a hidden row and shows it on a click; hides a shown one', async () => {
    const setShown = vi.fn(async () => {})
    const startFrom = vi.fn()
    const hidden = event({ id: 2, name: 'Hidden gift' })
    act(() => publishAdminTimelineEvents({ hidden: [hidden], setShown, startFrom }))
    draw([event(), hidden])
    const [shownSwitch, hiddenSwitch] = screen.getAllByRole('switch')
    expect(shownSwitch.getAttribute('aria-checked')).toBe('true')
    expect(hiddenSwitch.getAttribute('aria-checked')).toBe('false')
    expect(screen.getAllByText('Hidden from players')).toHaveLength(1)
    await act(async () => fireEvent.click(hiddenSwitch))
    expect(setShown).toHaveBeenCalledWith(2, true)
    await act(async () => fireEvent.click(shownSwitch))
    expect(setShown).toHaveBeenCalledWith(1, false)
    fireEvent.click(screen.getAllByRole('button', { name: 'New from this' })[0])
    expect(startFrom).toHaveBeenCalledWith(1)
  })
})
