import { propertyChoices } from './audit/choices.ts'
import { clip, signupCta, sitePath } from './signup.ts'
import { accountsOf } from './store.ts'

// The account page's first run for a new account (migrations/
// 0051_onboarding.sql), modelled on Keep's: the steps are a plain list, so a
// paying account skips the plan step with one line; progress is kept here so
// a person who leaves comes back to the same step; skipping is always
// allowed. The page shows it while the status is pending.

export const STEPS = ['about', 'search-console', 'plan', 'agent'] as const
export type Step = (typeof STEPS)[number]
export type Status = 'pending' | 'skipped' | 'completed'

// The quiz's questions and their answers. The page draws them in this order.
export const QUESTIONS = {
  role: ['founder', 'in-house', 'agency', 'publisher'],
  agent: ['claude-code', 'codex', 'cursor', 'chatgpt', 'other'],
  goals: ['google', 'ai-answers', 'links', 'technical'],
} as const
export type Answers = {
  role?: (typeof QUESTIONS.role)[number]
  agent?: (typeof QUESTIONS.agent)[number]
  goals?: (typeof QUESTIONS.goals)[number][]
}

export type Onboarding = {
  status: Status
  step: Step
  steps: Step[]
  answers: Answers
  site: string | null
  property: string | null
  agentConnected: boolean
  // The two parts of connecting the page ticks off: an agent signed in to
  // the hosted MCP, and `seo login` linked a machine.
  agentSignedIn: boolean
  machineLinked: boolean
}

type Row = {
  status: string
  step: string
  answers: string
  site: string | null
  property: string | null
  agent_at: number | null
}

export const stepsFor = (paid: boolean): Step[] =>
  paid ? STEPS.filter((step) => step !== 'plan') : [...STEPS]

// A typed site such as "https://www.example.com/pricing", cut to its host.
export function siteHost(value: unknown): string | null {
  const text = clip(value, 300)?.toLowerCase() ?? ''
  const host = text
    .replace(/^[a-z]+:\/\//, '')
    .split(/[/?#]/)[0]
    .replace(/^www\./, '')
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && host.length <= 253
    ? host
    : null
}

// What the sign-up form sends: the visitor's site, the button and the page.
export function signupFields(data: FormData | null) {
  const site = siteHost(data?.get('site'))
  const cta = signupCta(data?.get('cta'))
  const from = sitePath(data?.get('from'))
  return {
    ...(site ? { site } : {}),
    ...(cta ? { cta } : {}),
    ...(from ? { from } : {}),
  }
}

// Only the known answers survive, so the page can never store free text.
export function cleanAnswers(raw: unknown): Answers {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >
  const one = <T extends string>(list: readonly T[], item: unknown) =>
    list.includes(item as T) ? (item as T) : undefined
  const goals = Array.isArray(value.goals)
    ? [...new Set(value.goals)].filter((goal) =>
        QUESTIONS.goals.includes(goal as (typeof QUESTIONS.goals)[number]),
      )
    : []
  return {
    role: one(QUESTIONS.role, value.role),
    agent: one(QUESTIONS.agent, value.agent),
    goals: goals as Answers['goals'],
  }
}

// A new account starts its first run, with the site typed on the home page.
export async function startOnboarding(
  env: Env,
  userId: string,
  site: string | null,
): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO onboarding (user_id, status, step, site, updated_at)
     VALUES (?, 'pending', 'about', ?, ?) ON CONFLICT (user_id) DO NOTHING`,
  )
    .bind(userId, site, Date.now())
    .run()
}

// An agent signed in to the account through the hosted MCP.
export async function noteAgent(env: Env, userId: string): Promise<void> {
  await env.DB.prepare(
    'UPDATE onboarding SET agent_at = COALESCE(agent_at, ?) WHERE user_id = ?',
  )
    .bind(Date.now(), userId)
    .run()
    .catch((error) => console.error('onboarding agent', String(error)))
}

export async function onboardingOf(
  env: Env,
  userId: string,
  paid: boolean,
): Promise<Onboarding | null> {
  const row = await env.DB.prepare(
    `SELECT status, step, answers, site, property, agent_at,
       (SELECT 1 FROM cli_links WHERE user_id = ?1 LIMIT 1) AS linked,
       (SELECT 1 FROM tool_runs WHERE user_id = ?1 LIMIT 1) AS ran
     FROM onboarding WHERE user_id = ?1`,
  )
    .bind(userId)
    .first<Row & { linked: number | null; ran: number | null }>()
  if (!row) return null
  const steps = stepsFor(paid)
  let answers: Answers = {}
  try {
    answers = cleanAnswers(JSON.parse(row.answers))
  } catch {}
  return {
    status: (['pending', 'skipped', 'completed'] as const).includes(
      row.status as Status,
    )
      ? (row.status as Status)
      : 'pending',
    // A step list that changed between visits, such as after paying,
    // goes on to the next step that is still in it.
    step: steps.includes(row.step as Step)
      ? (row.step as Step)
      : (steps.find(
          (step) => STEPS.indexOf(step) > STEPS.indexOf(row.step as Step),
        ) ?? steps[steps.length - 1]),
    steps,
    answers,
    site: row.site,
    property: row.property,
    agentConnected: Boolean(row.agent_at || row.linked || row.ran),
    agentSignedIn: Boolean(row.agent_at || row.ran),
    machineLinked: Boolean(row.linked),
  }
}

// One save from the page: the answers, the picked property, the step to show
// next, or the walkthrough's end.
export async function saveOnboarding(
  env: Env,
  userId: string,
  update: {
    step?: Step
    status?: Status
    answers?: Answers
    property?: string | null
  },
): Promise<void> {
  await env.DB.prepare(
    `UPDATE onboarding SET
       step = COALESCE(?2, step),
       status = COALESCE(?3, status),
       answers = COALESCE(?4, answers),
       property = COALESCE(?5, property),
       updated_at = ?6
     WHERE user_id = ?1`,
  )
    .bind(
      userId,
      update.step ?? null,
      update.status ?? null,
      update.answers ? JSON.stringify(update.answers) : null,
      update.property ?? null,
      Date.now(),
    )
    .run()
}

// GET /account/onboarding/status: whether an agent has signed in yet, and
// with ?choices, the Search Console properties the person can pick.
export async function onboardingStatus(
  request: Request,
  env: Env,
  userId: string | null,
): Promise<Response> {
  if (!userId) {
    return Response.json({ error: 'not_signed_in' }, { status: 403 })
  }
  const state = await onboardingOf(env, userId, false)
  const found = new URL(request.url).searchParams.has('choices')
    ? await propertyChoices(env, userId, await accountsOf(env, userId))
    : null
  return Response.json(
    {
      agentConnected: Boolean(state?.agentConnected),
      agentSignedIn: Boolean(state?.agentSignedIn),
      machineLinked: Boolean(state?.machineLinked),
      ...(found
        ? {
            choices: found.choices.map((item) => item.property),
            failed: found.failed.length > 0,
          }
        : {}),
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}

// POST /account/onboarding: the step's answers or picked property, then the
// next step or the end. The setup checklist posts pending to reopen the
// agent step. A property is kept only when the person's Google
// accounts can read it.
export async function onboardingSave(
  env: Env,
  userId: string,
  field: (name: string) => string,
): Promise<void> {
  const step = field('step')
  const status = field('status')
  const property = field('property')
  let answers: Answers | undefined
  try {
    answers = field('answers')
      ? cleanAnswers(JSON.parse(field('answers')))
      : undefined
  } catch {}
  const choices = property
    ? (
        await propertyChoices(env, userId, await accountsOf(env, userId))
      ).choices.map((item) => item.property)
    : []
  await saveOnboarding(env, userId, {
    step: STEPS.includes(step as Step) ? (step as Step) : undefined,
    status:
      status === 'pending' || status === 'skipped' || status === 'completed'
        ? status
        : undefined,
    answers,
    property: choices.includes(property) ? property : undefined,
  })
}

// The account page's part: the first run while it is pending, then the
// setup checklist.
export function onboardingView(onboarding: Onboarding | null, paid: boolean) {
  if (!onboarding) return {}
  if (onboarding.status === 'pending') return { onboarding }
  return {
    checklist: {
      site: Boolean(onboarding.property),
      agent: onboarding.agentConnected,
      plan: paid,
    },
  }
}
