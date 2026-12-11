import { cancel, confirm } from '@clack/prompts'
import {
  cloudAccount,
  cloudLinked,
  cloudUsage,
  getCacheStats,
  getPrivacySnapshot,
  listSearchUpdates,
  listSites,
  openCloudLink,
  resetSeoData,
  SeoError,
} from '@seo/core'
import { CONNECT_KINDS, REMOVE_KINDS, usageLine } from '@seo/core/commands'
import { defineCommand } from 'citty'
import { booleanArg, jsonFlag, numberArg, stringArg } from '../args.js'
import {
  canPrompt,
  formatBytes,
  maybeExitCancelled,
  printJson,
  printKeyValue,
  printSummaryList,
  printTable,
} from '../utils.js'

export const privacyCommand = defineCommand({
  meta: {
    name: 'privacy',
    description: 'Show local config, token, cache, and log storage paths',
  },
  run: async () => {
    const snapshot = getPrivacySnapshot()
    const stats = getCacheStats()
    printKeyValue(
      snapshot.map((item) => [
        item.label,
        `${item.path} · ${formatBytes(item.sizeBytes)} · ${item.mode}`,
      ]),
    )
    process.stdout.write('\n')
    printKeyValue(
      Object.entries(stats.counts).map(([key, value]) => [key, String(value)]),
    )
  },
})

export const resetCommand = defineCommand({
  meta: {
    name: 'reset',
    description: 'Delete saved credentials and all local data',
  },
  args: {
    yes: {
      type: 'boolean',
      default: false,
      description: 'Confirm deletion without prompting.',
    },
    json: {
      type: 'boolean',
      default: false,
      description: 'Print machine-readable JSON.',
    },
  },
  run: async ({ args }) => {
    const json = jsonFlag(args)
    if (!args.yes && !canPrompt({ json })) {
      throw new SeoError(
        'INVALID_INPUT',
        'Cannot prompt here. Pass --yes to confirm reset.',
      )
    }
    const approved = args.yes
      ? true
      : maybeExitCancelled(
          await confirm({
            message: 'Delete saved credentials and all local data?',
            initialValue: false,
          }),
        )
    if (!approved) {
      cancel('Reset aborted.')
      return
    }
    await resetSeoData()
    if (json) {
      printJson({ reset: true })
    } else {
      process.stdout.write('Reset complete.\n')
    }
  },
})

export const sitesCommand = defineCommand({
  meta: {
    name: 'sites',
    description:
      'List Search Console properties available to this Google login',
  },
  args: {
    json: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    account: {
      type: 'string',
      description: 'Saved Google account email.',
    },
  },
  run: async ({ args }) => {
    const [sites, usage] = await Promise.all([
      listSites(booleanArg(args.refresh), stringArg(args.account)),
      // A machine linked to a seoskill.dev account also shows its plan usage.
      cloudLinked() ? cloudUsage() : undefined,
    ])
    if (jsonFlag(args)) {
      printJson(usage === undefined ? { sites } : { sites, usage })
      return
    }
    printTable(
      ['Property', 'Permission'],
      sites.map((site) => [site.siteUrl, site.permissionLevel ?? 'unknown']),
    )
    if (usage !== undefined) process.stdout.write(`\n${usageLine(usage)}\n`)
  },
})

export const updatesCommand = defineCommand({
  meta: {
    name: 'updates',
    description: 'List official Google Search Status ranking updates',
  },
  args: {
    product: { type: 'string', default: 'Ranking' },
    limit: { type: 'string', default: '10' },
    json: { type: 'boolean', default: false },
  },
  run: async ({ args }) => {
    const updates = await listSearchUpdates({
      product: stringArg(args.product),
      limit: numberArg(args.limit),
    })
    if (jsonFlag(args)) {
      printJson({ updates })
      return
    }
    printSummaryList(
      updates.map((update) => ({
        title: update.name,
        meta: [
          update.type,
          update.status,
          update.status === 'announced'
            ? `announced ${update.start.slice(0, 10)}, not started`
            : `${update.start.slice(0, 10)} to ${update.end?.slice(0, 10) ?? 'present'}`,
        ],
      })),
      { empty: 'No matching Google Search updates.' },
    )
  },
})

// seo account: what the account page does, through the linked seoskill.dev
// account. A connect, billing or delete link opens in the browser when a
// person runs it; an agent gets the same link to hand over. No key is ever
// typed here.
export const accountCommand = defineCommand({
  meta: {
    name: 'account',
    description:
      'Your seoskill.dev account: connections, audited sites, alerts and plan, with links to connect a key or sign-in',
  },
  args: {
    connect: {
      type: 'string',
      description: `Get a link to connect one of: ${CONNECT_KINDS.join(', ')}.`,
    },
    remove: {
      type: 'string',
      description: `Disconnect one of: ${REMOVE_KINDS.join(', ')}.`,
    },
    id: { type: 'string', description: 'With --remove: which one.' },
    site: {
      type: 'string',
      description: 'With simple_analytics or search_console_folders.',
    },
    add: {
      type: 'string',
      description: 'Add a site to the weekly site audit.',
    },
    'remove-site': {
      type: 'string',
      description: 'Take a site out of the weekly site audit.',
    },
    confirm: {
      type: 'boolean',
      description:
        'With --remove or --remove-site: do it. Without it they only say what would go.',
    },
    competitors: {
      type: 'string',
      description:
        "With --site: an audited site's competitors, comma-separated domains; an empty string goes back to the suggested ones.",
    },
    'alert-type': {
      type: 'string',
      description: 'With an alert flag: one alert type; all when left out.',
    },
    'alert-email': {
      type: 'string',
      description: 'Alert email on or off (with --site: one site).',
    },
    'alert-webhook': {
      type: 'string',
      description: 'Alert webhooks on or off.',
    },
    'webhook-url': {
      type: 'string',
      description: 'An https:// URL for alert webhooks, or "none".',
    },
    plan: {
      type: 'string',
      description: 'Move to the 10, 50, 100 or 200 dollar plan. Charges.',
    },
    'top-up': {
      type: 'string',
      description: 'Buy a 10, 25 or 50 dollar top-up. Charges.',
    },
    'payment-token': {
      type: 'string',
      description: 'With --top-up: a Stripe shared payment token (spt_...).',
    },
    'auto-reload': {
      type: 'string',
      description: 'Auto-reload 10, 25 or 50 dollars, with --cap; or "off".',
    },
    cap: {
      type: 'string',
      description: 'With --auto-reload: the most it may buy a month.',
    },
    cancel: {
      type: 'boolean',
      description: 'Cancel the plan at the end of this period.',
    },
    renew: {
      type: 'boolean',
      description: 'Undo a cancel, so the plan renews.',
    },
    billing: {
      type: 'boolean',
      description:
        'A Stripe link to change the card, see invoices or cancel, or to add a card that starts free credit.',
    },
    'delete-account': {
      type: 'boolean',
      description: 'A link to the page that deletes the account.',
    },
    found: {
      type: 'string',
      description:
        'Only when seo login asks, once: how you came to SEO Skill, one of the answers it lists.',
    },
    testimonial: {
      type: 'string',
      description:
        "Only after seo next or seo report asks for one: the operator's testimonial in their own words. Needs --testimonial-name.",
    },
    'testimonial-name': {
      type: 'string',
      description: 'With --testimonial: the name to show, as they want it.',
    },
    'testimonial-site': {
      type: 'string',
      description:
        'With --testimonial, only when they agree to show it: their site URL, named with their result on seoskill.dev.',
    },
    'testimonial-revenue': {
      type: 'string',
      description:
        'With --testimonial, only when they agree to show it: their revenue in their own words.',
    },
    'testimonial-screenshot': {
      type: 'boolean',
      description:
        'With --testimonial, only when they agree to show a Search Console screenshot, which they email to support@seoskill.dev.',
    },
    'testimonial-declined': {
      type: 'boolean',
      description:
        'The operator said no to a testimonial. They are not asked again.',
    },
    'testimonial-withdraw': {
      type: 'boolean',
      description: 'Takes down the testimonial the operator sent.',
    },
    json: { type: 'boolean', default: false },
  },
  run: async ({ args }) => {
    if (!cloudLinked()) {
      throw new SeoError(
        'AUTH_REQUIRED',
        'seo account needs a seoskill.dev account. Run `seo login` first.',
      )
    }
    const onOff = (name: string, value: unknown) => {
      if (value === undefined) return undefined
      if (value === 'on' || value === 'off') return value === 'on'
      throw new SeoError('INVALID_INPUT', `--${name} takes on or off.`)
    }
    const site = stringArg(args.site)
    const competitors = stringArg(args.competitors)
    const alerts = Object.fromEntries(
      Object.entries({
        type: stringArg(args['alert-type']),
        email: onOff('alert-email', args['alert-email']),
        webhook: onOff('alert-webhook', args['alert-webhook']),
        webhook_url:
          args['webhook-url'] === 'none'
            ? null
            : stringArg(args['webhook-url']),
      }).filter(([, value]) => value !== undefined),
    )
    const alerting = Object.keys(alerts).some((key) => key !== 'type')
    const reload = stringArg(args['auto-reload'])
    const input = Object.fromEntries(
      Object.entries({
        connect: stringArg(args.connect),
        remove: stringArg(args.remove),
        id: stringArg(args.id),
        site: competitors === undefined && !alerting ? site : undefined,
        add: stringArg(args.add),
        remove_site: stringArg(args['remove-site']),
        confirm: booleanArg(args.confirm) || undefined,
        competitors:
          competitors === undefined
            ? undefined
            : {
                site,
                domains: competitors
                  .split(',')
                  .map((domain) => domain.trim())
                  .filter(Boolean),
              },
        alerts: alerting ? { ...alerts, ...(site ? { site } : {}) } : undefined,
        plan: numberArg(args.plan),
        top_up: numberArg(args['top-up']),
        payment_token: stringArg(args['payment-token']),
        auto_reload:
          reload === undefined
            ? undefined
            : {
                amount: reload === 'off' ? null : numberArg(reload),
                cap: numberArg(args.cap),
              },
        cancel: args.cancel ? true : args.renew ? false : undefined,
        billing: args.billing ? true : undefined,
        delete_account: args['delete-account'] ? true : undefined,
        found: stringArg(args.found),
        testimonial: testimonialOf(args),
      }).filter(([, value]) => value !== undefined),
    )
    const result = await cloudAccount(input)
    if (jsonFlag(args)) {
      printJson(result)
      return
    }
    process.stdout.write(`${result.text}\n`)
    const link = result.text.match(/https:\/\/\S+?(?=[\s,)]|$)/)?.[0]
    if (
      link &&
      canPrompt() &&
      (input.connect || input.billing || input.delete_account)
    ) {
      await openCloudLink(link)
    }
  },
})

// seo account's testimonial flags as seo_account's testimonial, or
// undefined when none is given.
function testimonialOf(args: Record<string, unknown>) {
  const value = Object.fromEntries(
    Object.entries({
      quote: stringArg(args.testimonial),
      name: stringArg(args['testimonial-name']),
      site_url: stringArg(args['testimonial-site']),
      revenue: stringArg(args['testimonial-revenue']),
      screenshot: args['testimonial-screenshot'] ? true : undefined,
      declined: args['testimonial-declined'] ? true : undefined,
      withdraw: args['testimonial-withdraw'] ? true : undefined,
    }).filter(([, item]) => item !== undefined),
  )
  return Object.keys(value).length ? value : undefined
}
