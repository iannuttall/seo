// The sharing card for every prerendered page, drawn with Takumi at build
// time (see og-images.ts). No external service, cache or purge: each build
// redraws every card from the page's current H1.
import { readFile } from 'node:fs/promises'
import type { FontLoader, RenderInput } from 'takumi-js'

export {
  OG_IMAGE_FORMAT,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
} from './og-image-format.ts'

const publicDir = new URL('../../public/', import.meta.url)

// The same Alte Haas Grotesk the page headings use.
export const ogCardFonts: FontLoader[] = [
  {
    name: 'Alte Haas Grotesk',
    data: () =>
      readFile(new URL('fonts/AlteHaasGroteskLatin.woff2', publicDir)),
  },
]

// The logo mark from the favicon, drawn white. The caller registers it
// under OG_LOGO_SRC.
export const OG_LOGO_SRC = 'logo'
export const ogLogo = async () =>
  Buffer.from(
    (await readFile(new URL('favicon.svg', publicDir), 'utf8'))
      .replace(/<style>[\s\S]*?<\/style>/, '')
      .replace('<svg ', '<svg fill="#fff" '),
  )

type Style = Record<string, string | number>
type Child = CardNode | string | null
type CardNode = { type: string; props: Record<string, unknown> }

/** A Takumi node: the same { type, props } shape as a React element. */
const element = (
  type: string,
  props: Record<string, unknown> & { style?: Style },
  ...children: Child[]
): CardNode => ({
  type,
  props: {
    ...props,
    ...(children.length === 1
      ? { children: children[0] }
      : children.length > 1
        ? { children }
        : {}),
  },
})

// The card shows the page's H1. Pages without one fall back to the SEO
// title, whose "SEO Skill |" prefix or "| SEO Skill" suffix is dropped.
export const ogCardTitle = (title: string) =>
  title
    .replace(/\s*[|\u2013\u2014-]\s*SEO Skill$/i, '')
    .replace(/^SEO Skill\s*[|\u2013\u2014-]\s*/i, '')
    .trim() || 'SEO Skill'

// Longer headings step down so three lines always fit.
export const ogTitleSize = (title: string) => {
  if (title.length > 60) return 60
  if (title.length > 36) return 70
  return 80
}

// The art (a post's cover or its section's art) fills the card. The brand
// blue fades down from the top behind the logo and the heading, so white
// text reads on any image while the art below keeps its colour. The image
// is registered under OG_COVER_SRC by the caller.
export const OG_COVER_SRC = 'cover'

// Where a cover's subject stands: `left` keeps the heading narrow, for art
// whose subject is on the right.
export type OgCoverAlign = 'center' | 'left'

export const renderOgCoverCard = (input: {
  title: string
  align?: OgCoverAlign
}): RenderInput => {
  const title = ogCardTitle(input.title)
  const full = {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
  }

  return element(
    'div',
    {
      style: {
        display: 'flex',
        position: 'relative',
        width: '100%',
        height: '100%',
        backgroundColor: '#0a5df6',
        color: '#ffffff',
        fontFamily: 'Alte Haas Grotesk',
      },
    },
    element('img', {
      src: OG_COVER_SRC,
      alt: '',
      style: { ...full, objectFit: 'cover' },
    }),
    element('div', {
      style: {
        ...full,
        backgroundImage:
          'linear-gradient(180deg, rgba(10,93,246,0.95) 0%, rgba(10,93,246,0.7) 35%, rgba(10,93,246,0) 72%)',
      },
    }),
    element(
      'div',
      {
        style: {
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: 34,
          padding: '60px 64px',
        },
      },
      element('img', {
        src: OG_LOGO_SRC,
        alt: '',
        style: { width: 46, height: 44 },
      }),
      element(
        'h1',
        {
          style: {
            margin: 0,
            width: input.align === 'left' ? 520 : 820,
            fontSize: ogTitleSize(title),
            fontWeight: 400,
            lineHeight: 1.04,
            letterSpacing: -2,
            textWrap: 'balance',
            lineClamp: 3,
          },
        },
        title,
      ),
    ),
  ) as unknown as RenderInput
}
