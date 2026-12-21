import { z } from 'zod'

// The crawl JSON's text that only appears after JavaScript runs
// (js-only-content.ts).
export const jsOnlyContentSchema = z.object({
  wordsBefore: z.number().int(),
  wordsAfter: z.number().int(),
  missingWords: z.number().int(),
  sections: z.array(
    z.object({
      heading: z.string().nullable(),
      words: z.number().int(),
      quote: z.string(),
    }),
  ),
  more: z.number().int(),
})
