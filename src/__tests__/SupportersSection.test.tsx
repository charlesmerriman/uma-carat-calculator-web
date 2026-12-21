import { render, screen, waitFor } from '@testing-library/react'
import { vi, beforeEach } from 'vitest'
import { SupportersSection } from '../components/home/SupportersSection'
import { supportersFetch } from '../services/supportersFetchCalls'
import type { SupportersResponse } from '../types'

vi.mock('../services/supportersFetchCalls', () => ({
  supportersFetch: vi.fn(),
}))

const mockedFetch = vi.mocked(supportersFetch)

function jsonResponse(data: SupportersResponse): Response {
  return { ok: true, json: async () => data } as unknown as Response
}

function body(overrides: Partial<SupportersResponse> = {}): SupportersResponse {
  return { tiers: [], supporters: [], anonymous_count: 0, ...overrides }
}

beforeEach(() => {
  mockedFetch.mockReset()
})

describe('SupportersSection', () => {
  it('renders nothing when there is nobody to thank', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body()))
    const { container } = render(<SupportersSection />)
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when the request fails, rather than an error state', async () => {
    mockedFetch.mockResolvedValue({ ok: false } as unknown as Response)
    const { container } = render(<SupportersSection />)
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when the request rejects outright', async () => {
    mockedFetch.mockRejectedValue(new Error('offline'))
    const { container } = render(<SupportersSection />)
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })

  it('lists supporter names', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [
        { id: 1, display_name: 'Rhondal', tier_name: 'Junior Class', tier_order: 10, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Chrom', tier_name: 'Classic Class', tier_order: 20, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)
    expect(await screen.findByText('Rhondal')).toBeInTheDocument()
    expect(screen.getByText('Chrom')).toBeInTheDocument()
  })

  it('labels each group with its tier name', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [
        { id: 1, display_name: 'Egg', tier_name: 'Senior Class', tier_order: 10, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Chrom', tier_name: 'Classic Class', tier_order: 20, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)
    expect(await screen.findByRole('heading', { name: 'Senior Class' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Classic Class' })).toBeInTheDocument()
  })

  it('emphasises by POSITION in tiers, so renaming or renumbering tiers changes nothing', async () => {
    // Orders 500/700/900, nowhere near a 0-based index, and sent out of order.
    // Each tier still takes the style at its position in the sorted list.
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [
        { id: 3, name: 'Third Renamed', order: 900 },
        { id: 1, name: 'Whatever They Called It', order: 500 },
        { id: 2, name: 'Also Renamed', order: 700 },
      ],
      supporters: [
        { id: 1, display_name: 'Top', tier_name: 'Whatever They Called It', tier_order: 500, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Second', tier_name: 'Also Renamed', tier_order: 700, portrait: null, portrait_layers: null },
        { id: 3, display_name: 'Third', tier_name: 'Third Renamed', tier_order: 900, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)

    // Every chip is font-bold from CHIP_BASE regardless of tier, so weight is
    // asserted as a constant here and the EDGE is what carries the emphasis:
    // the top tier's is Champion Class's foil, then Senior Class's red, then
    // Classic Class's pink.
    expect((await screen.findByText('Top')).closest('li')).toHaveClass('font-bold', 'supporter-chip--foil')
    expect(screen.getByText('Second').closest('li')).toHaveClass('font-bold', 'border-[#992d22]')
    expect(screen.getByText('Third').closest('li')).toHaveClass('font-bold', 'border-[#fa8fb3]')
  })

  it('keeps a tier its own style when nobody on the tier above it is named', async () => {
    // Champion Class (order 0) has nobody named. Senior Class must stay red
    // and Classic Class pink, rather than moving up into the empty tier's styles.
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [
        { id: 4, name: 'Champion Class', order: 0 },
        { id: 1, name: 'Senior Class', order: 1 },
        { id: 2, name: 'Classic Class', order: 2 },
        { id: 3, name: 'Junior Class', order: 3 },
      ],
      supporters: [
        { id: 1, display_name: 'Egg', tier_name: 'Senior Class', tier_order: 1, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Chrom', tier_name: 'Classic Class', tier_order: 2, portrait: null, portrait_layers: null },
        { id: 3, display_name: 'Rhondal', tier_name: 'Junior Class', tier_order: 3, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)

    const egg = (await screen.findByText('Egg')).closest('li')
    expect(egg).toHaveClass('border-[#992d22]')
    expect(egg).not.toHaveClass('supporter-chip--foil')
    expect(screen.getByText('Chrom').closest('li')).toHaveClass('border-[#fa8fb3]')
    expect(screen.getByText('Rhondal').closest('li')).toHaveClass('text-gray-200')
  })

  it('brand-colours the first group shown, even when the top tier has nobody named', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [
        { id: 4, name: 'Champion Class', order: 0 },
        { id: 1, name: 'Senior Class', order: 1 },
        { id: 2, name: 'Classic Class', order: 2 },
      ],
      supporters: [
        { id: 1, display_name: 'Egg', tier_name: 'Senior Class', tier_order: 1, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Chrom', tier_name: 'Classic Class', tier_order: 2, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)

    expect(await screen.findByRole('heading', { name: 'Senior Class' })).toHaveClass('text-brand')
    expect(screen.getByRole('heading', { name: 'Classic Class' })).toHaveClass('text-gray-400')
  })

  it('falls back to the base style for a tier the tier list does not carry', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [{ id: 1, name: 'Senior Class', order: 1 }],
      supporters: [{ id: 1, display_name: 'Stray', tier_name: 'Gone', tier_order: 7, portrait: null, portrait_layers: null }],
    })))
    render(<SupportersSection />)
    expect((await screen.findByText('Stray')).closest('li')).toHaveClass('text-gray-200')
  })

  it('falls back to the base style for a supporter with no tier, and gives them no heading', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [{ id: 1, display_name: 'Untiered', tier_name: null, tier_order: null, portrait: null, portrait_layers: null }],
    })))
    render(<SupportersSection />)
    expect((await screen.findByText('Untiered')).closest('li')).toHaveClass('text-gray-200')
    // "Other" would rank people the admin never ranked, so the group is unlabelled.
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument()
  })

  it('renders untiered supporters last, whichever order the API returned them in', async () => {
    // SQLite sorts a NULL tier to the front and PostgreSQL sorts it to the back,
    // so the response order is not something the component can trust.
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [
        { id: 1, display_name: 'NoTier', tier_name: null, tier_order: null, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Tiered', tier_name: 'Junior Class', tier_order: 10, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)
    await screen.findByText('Tiered')
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Tiered', 'NoTier'])
  })

  it('falls back to the base style once tiers run past the emphasis styles', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [
        { id: 1, name: 'A', order: 10 },
        { id: 2, name: 'B', order: 20 },
        { id: 3, name: 'C', order: 30 },
        { id: 4, name: 'D', order: 40 },
      ],
      supporters: [
        { id: 1, display_name: 'First', tier_name: 'A', tier_order: 10, portrait: null, portrait_layers: null },
        { id: 2, display_name: 'Second', tier_name: 'B', tier_order: 20, portrait: null, portrait_layers: null },
        { id: 3, display_name: 'Third', tier_name: 'C', tier_order: 30, portrait: null, portrait_layers: null },
        { id: 4, display_name: 'Fourth', tier_name: 'D', tier_order: 40, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)
    expect((await screen.findByText('Third')).closest('li')).toHaveClass('border-[#fa8fb3]')
    expect(screen.getByText('Fourth').closest('li')).toHaveClass('text-gray-200')
  })

  it('draws a framed picture inside the chip only for a row the API sent one for', async () => {
    // Both on the top tier: the picture follows `portrait`, never the tier.
    mockedFetch.mockResolvedValue(jsonResponse(body({
      tiers: [{ id: 1, name: 'Champion Class', order: 0 }],
      supporters: [
        {
          id: 1, display_name: 'Shiroi', tier_name: 'Champion Class', tier_order: 0,
          portrait: 'https://cdn.example/gold-ship.png',
          portrait_layers: { base: 'https://cdn.example/base.png', foreground: 'https://cdn.example/over.png' },
        },
        { id: 2, display_name: 'NoArt', tier_name: 'Champion Class', tier_order: 0, portrait: null, portrait_layers: null },
      ],
    })))
    render(<SupportersSection />)

    const withPicture = (await screen.findByText('Shiroi')).closest('li')!
    const frame = withPicture.querySelector('.uma-frame')
    expect(frame).not.toBeNull()
    // The layered art is what draws, as everywhere the frame is on.
    expect(frame!.querySelector('img')).toHaveAttribute('src', 'https://cdn.example/base.png')
    expect(withPicture).toHaveClass('inline-flex', 'supporter-chip--foil')

    const plain = screen.getByText('NoArt').closest('li')!
    expect(plain.querySelector('.uma-frame')).toBeNull()
    expect(plain).toHaveClass('inline-block', 'supporter-chip--foil')
  })

  it('treats a row from an older API, with no portrait field, as no picture', async () => {
    const old = { id: 1, display_name: 'Egg', tier_name: 'Senior Class', tier_order: 1 }
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [old as unknown as SupportersResponse['supporters'][number]],
    })))
    render(<SupportersSection />)
    expect((await screen.findByText('Egg')).closest('li')!.querySelector('.uma-frame')).toBeNull()
  })

  it('appends the anonymous count alongside named supporters', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({
      supporters: [{ id: 1, display_name: 'Rhondal', tier_name: 'Junior Class', tier_order: 10, portrait: null, portrait_layers: null }],
      anonymous_count: 16,
    })))
    render(<SupportersSection />)
    expect(await screen.findByText(/… and 16 anonymous supporters\./)).toBeInTheDocument()
  })

  it('still thanks anonymous supporters when nobody has consented to be named', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({ anonymous_count: 16 })))
    render(<SupportersSection />)
    expect(await screen.findByText(/Thank you to 16 anonymous supporters\./)).toBeInTheDocument()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('uses the singular for one anonymous supporter', async () => {
    mockedFetch.mockResolvedValue(jsonResponse(body({ anonymous_count: 1 })))
    render(<SupportersSection />)
    expect(await screen.findByText(/Thank you to 1 anonymous supporter\./)).toBeInTheDocument()
  })
})
