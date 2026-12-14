/**
 * A story event's row on a phone: the rewards wait behind a "Rewards" toggle
 * (the owner, 2026-12-14). jsdom applies no CSS, so this checks the wiring:
 * the toggle names what it opens, and the rewards carry the phone-only hide
 * class while it is closed. From md the class does nothing, which the Timeline
 * geometry check covers.
 */
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { StoryEventStrip } from '../components/timeline/StoryEventStrip'
import type { StoryEvent } from '../types'

const event = (overrides: Partial<StoryEvent> = {}): StoryEvent => ({
  id: 1, game_id: null, name: 'Countdown to New Year’s', image: null, banner_timeline: 72,
  start_date: '2026-12-20T15:00:00Z', end_date: '2026-12-29T21:59:59Z', claim_end_date: null,
  is_predicted: false, applied_offset_days: 0, carat_amount: 750, uma_ticket_amount: 0,
  support_ticket_amount: 0, ssr_shard_amount: 0, sr_shard_amount: 0, cards: [],
  kind: 'login_gift', kind_label: 'Login gift', kind_order: 10,
  ...overrides,
})

const draw = (events: StoryEvent[]) =>
  render(<MemoryRouter><StoryEventStrip events={events} /></MemoryRouter>)

describe('the Rewards toggle on a phone', () => {
  it('opens and closes the rewards it names', () => {
    draw([event()])
    const toggle = screen.getByRole('button', { name: 'Rewards' })
    const rewards = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
    expect(rewards).toHaveTextContent('Event rewards750 carats')

    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(rewards).toHaveClass('max-md:hidden')

    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(rewards).not.toHaveClass('max-md:hidden')
  })

  it('has no toggle when the event pays nothing and gives no card', () => {
    draw([event({ carat_amount: 0 })])
    expect(screen.queryByRole('button', { name: 'Rewards' })).toBeNull()
  })
})
