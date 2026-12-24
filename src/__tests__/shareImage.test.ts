// Which browsers get Safari's own way of drawing the share picture
// (utils/shareImage.ts). When it stops repainting for art that hasn't shown.
// And the scale a picture is drawn at, so it never passes an iPhone's
// canvas cap. Which fonts travel with it. And what counts as a hole in it.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { embedFonts, hasHoles, isWebKit, paintUntilArtShows, pixelRatioFor } from '../utils/shareImage'

const SAFARI_ENGINE = {
  'Safari on an iPhone': ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', 5],
  'Chrome on an iPhone': ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/156.0.0.0 Mobile/15E148 Safari/604.1', 5],
  'an iPad asking for the desktop site': ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', 5],
  'Safari on a Mac': ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', 0],
} as const

const OTHERS = {
  'Chrome on Windows': ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36', 0],
  'Chrome on a Mac': ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36', 0],
  'Chrome on Android': ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36', 5],
  'Edge on Windows': ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0', 0],
  'Firefox on Windows': ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:159.0) Gecko/20100101 Firefox/159.0', 0],
} as const

describe('isWebKit', () => {
  it.each(Object.entries(SAFARI_ENGINE))('is Safari\'s engine: %s', (_name, [userAgent, touchPoints]) => {
    expect(isWebKit(userAgent, touchPoints)).toBe(true)
  })

  it.each(Object.entries(OTHERS))('is not Safari\'s engine: %s', (_name, [userAgent, touchPoints]) => {
    expect(isWebKit(userAgent, touchPoints)).toBe(false)
  })
})

describe('pixelRatioFor', () => {
  it('draws a short picture at twice its size', () => {
    // A 10-banner plan: 960 x about 1,550 CSS px.
    expect(pixelRatioFor(960, 1550)).toBe(2)
  })

  it('draws a long plan smaller, never past an iPhone canvas (16,777,216 px)', () => {
    // About 40 and 80 banners: 960 x 5,150 and 960 x 9,950 CSS px.
    for (const height of [5150, 9950]) {
      const ratio = pixelRatioFor(960, height)
      expect(ratio).toBeLessThan(2)
      expect(960 * ratio * height * ratio).toBeLessThanOrEqual(16_777_216)
    }
    expect(pixelRatioFor(960, 5150)).toBeCloseTo(1.8, 1)
  })

  it('keeps a two-column plan about 2,000 px wide, not 2x', () => {
    // 41 banners in two columns: 1,880 x about 2,850 CSS px. Uncapped this
    // was 3,246 x 4,928, the most pixels an iPhone allows.
    const ratio = pixelRatioFor(1880, 2850)
    expect(Math.round(1880 * ratio)).toBe(2000)
    expect(1880 * ratio * 2850 * ratio).toBeLessThan(7_000_000)
  })
})

describe('paintUntilArtShows', () => {
  // A fake paint: each call returns the next count of missing art.
  const paints = (missing: number[]) => {
    let at = 0
    return vi.fn(() => missing[Math.min(at++, missing.length - 1)])
  }

  it('paints once when all the art shows', async () => {
    const paint = paints([0])
    expect(await paintUntilArtShows(paint, 10, 0)).toBe(0)
    expect(paint).toHaveBeenCalledTimes(1)
  })

  it('keeps going through paints that add nothing, until the art shows', async () => {
    // Three blank paints in a row used to count as a finished picture.
    const paint = paints([69, 69, 69, 69, 12, 0])
    expect(await paintUntilArtShows(paint, 10, 0)).toBe(0)
    expect(paint).toHaveBeenCalledTimes(6)
  })

  it('gives up after the last paint and says how much is missing', async () => {
    const paint = paints([5])
    expect(await paintUntilArtShows(paint, 4, 0)).toBe(5)
    expect(paint).toHaveBeenCalledTimes(4)
  })
})

describe('hasHoles', () => {
  // A 48 x 48 canvas, solid but for the points `clear` picks out.
  const canvasWith = (clear: (x: number, y: number) => boolean) => ({
    canvas: { width: 48, height: 48 },
    getImageData: (_left: number, top: number, width: number) => ({
      data: Uint8ClampedArray.from({ length: width * 4 }, (_, at) => (at % 4 === 3 && clear((at - 3) / 4, top) ? 0 : 255)),
    }),
  }) as unknown as CanvasRenderingContext2D

  it('passes a picture that is solid from edge to edge', () => {
    expect(hasHoles(canvasWith(() => false))).toBe(false)
  })

  it('finds a missing ground, and a missing part of one', () => {
    expect(hasHoles(canvasWith(() => true))).toBe(true)
    // The top left corner only, the way a plan lost its header.
    expect(hasHoles(canvasWith((x, y) => x < 8 && y < 8))).toBe(true)
  })
})

describe('embedFonts', () => {
  // Firefox 142's own shape: the family is there to ask for, but
  // `style.fontFamily` is undefined, which html-to-image threw on.
  class FontFace {
    cssText: string
    style: { getPropertyValue: () => string }
    constructor(family: string, file: string) {
      this.cssText = `@font-face { font-family: "${family}"; src: url("${file}") format("woff2"); }`
      this.style = { getPropertyValue: () => `"${family}"` }
    }
  }
  const sheets = (list: object[]) => vi.spyOn(document, 'styleSheets', 'get').mockReturnValue(list as unknown as StyleSheetList)

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('writes in the files of the families used, and skips a sheet it may not read', async () => {
    vi.stubGlobal('CSSFontFaceRule', FontFace)
    const fetched = vi.fn((_url: string) => Promise.resolve(new Response(new Blob(['font'], { type: 'font/woff2' }))))
    vi.stubGlobal('fetch', fetched)
    sheets([
      { href: 'https://site.test/assets/index.css', cssRules: [new FontFace('Outfit Variable', './outfit.woff2'), new FontFace('Nunito Variable', './nunito.woff2')] },
      // Another site's sheet (the ads'): reading its rules throws.
      { href: 'https://ads.test/ads.css', get cssRules() { throw new DOMException('no', 'SecurityError') } },
    ])
    const css = await embedFonts(new Set(['Outfit Variable', 'sans-serif']))
    expect(fetched.mock.calls.map(([url]) => url)).toEqual(['https://site.test/assets/outfit.woff2'])
    expect(css).toContain('url("data:')
    expect(css).not.toContain('Nunito')
  })
})
