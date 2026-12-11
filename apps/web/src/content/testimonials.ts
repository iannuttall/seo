// Testimonials on the home page. Each one comes from a person who sent it
// through their agent or by email, and Ian approved it. Every field past
// quote and name is shown only because that person agreed to show it:
// leave a field out when they didn't. A site's link is always nofollow: the
// link is never something we give in return for a testimonial. To take one
// down, delete its entry.
export type Testimonial = {
  quote: string
  // As they asked to be named, such as "Sam, founder of Example".
  name: string
  // Only when they shared it.
  site?: { label: string; url: string }
  // The win from their own numbers that SEO Skill asked about, such as
  // "Clicks up from 1,240 to 2,910 a month".
  result?: string
  // Only when they shared it, in their own words.
  revenue?: string
  // A Search Console screenshot they emailed and agreed to show, saved
  // under public/testimonials/.
  screenshot?: { src: string; alt: string; width: number; height: number }
}

export const testimonials: Testimonial[] = []
