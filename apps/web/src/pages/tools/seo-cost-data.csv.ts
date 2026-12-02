import { priceProviders, seoPriceStudy } from '@/content/seo-prices'

export function GET() {
  const rows: (string | number)[][] = [
    [
      'website',
      'status',
      'service',
      'currency',
      'plan',
      'monthly_price',
      'starting_price',
      'source_url',
      'checked_on',
      'exclusion_reasons',
    ],
  ]
  for (const provider of priceProviders) {
    for (const plan of provider.plans) {
      rows.push([
        provider.host,
        'included',
        plan.service,
        plan.currency,
        plan.name,
        plan.price,
        plan.from ? 'yes' : 'no',
        plan.url,
        seoPriceStudy.checkedOn,
        '',
      ])
    }
    if (!provider.plans.length) {
      for (const url of provider.sources)
        rows.push([
          provider.host,
          'excluded',
          '',
          '',
          '',
          '',
          '',
          url,
          seoPriceStudy.checkedOn,
          provider.exclusions.join('; '),
        ])
    }
  }
  // Quote every cell and prevent a public plan name becoming a spreadsheet formula.
  const csv = rows
    .map((row) =>
      row
        .map((cell) => {
          const value = String(cell)
          return `"${(/^[=+@\-\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`
        })
        .join(','),
    )
    .join('\r\n')
  return new Response(`${csv}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition':
        'attachment; filename="seo-aeo-published-prices.csv"',
    },
  })
}
