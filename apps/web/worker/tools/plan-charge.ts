import {
  hmacHex,
  PAID_TOOL_PROVIDERS,
  type PaidToolId,
  paidToolCost,
  signedInAccount,
} from './paid-tool-guard-core.ts'

// A paid-data run by an account on a plan is charged to the plan's usage at
// what DataForSEO charged: the account Worker (apps/mcp, /account/tools/charge)
// takes it over the ACCOUNT service binding, signed with TOOL_PASS_KEY. Free
// and unlimited-tools accounts are never charged.

export type PlanChargeEnv = {
  ACCOUNT?: {
    fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>
  }
  TOOL_PASS_KEY?: string
}

// What a run cost DataForSEO: the sum of the costs its parts report, or,
// when none reports one, the tool's worst case from its daily budget, which
// counts US cents for the AI tools and one call for the rest.
export function runCostUsd(tool: PaidToolId, result: unknown): number {
  if (!PAID_TOOL_PROVIDERS[tool].startsWith('dataforseo')) return 0
  let total = 0
  let found = false
  let seen = 0
  const walk = (value: unknown, depth: number): void => {
    if (!value || typeof value !== 'object' || depth > 4 || seen > 2_000) return
    seen += 1
    if (Array.isArray(value)) {
      for (const item of value) walk(item, depth + 1)
      return
    }
    for (const [key, item] of Object.entries(value)) {
      if (
        (key === 'providerCostUsd' || key === 'costUsd') &&
        typeof item === 'number' &&
        Number.isFinite(item) &&
        item >= 0
      ) {
        total += item
        found = true
      } else {
        walk(item, depth + 1)
      }
    }
  }
  walk(result, 0)
  return found ? total : paidToolCost(tool) / 100
}

// Charges the run when the request's pass says the account is on a plan.
// Never throws: a failed charge must not lose a result already paid for.
export async function chargePlanRun(
  request: Request,
  env: PlanChargeEnv,
  tool: PaidToolId,
  result: unknown,
): Promise<void> {
  const signedIn = signedInAccount.get(request)
  if (signedIn?.tier !== 'plan' || !env.ACCOUNT || !env.TOOL_PASS_KEY) return
  const costUsd = Math.min(1, Number(runCostUsd(tool, result).toFixed(6)))
  if (!(costUsd > 0)) return
  try {
    const body = JSON.stringify({
      account: signedIn.account,
      tool,
      costUsd,
      at: Date.now(),
    })
    await env.ACCOUNT.fetch('https://seo-mcp.internal/account/tools/charge', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-seo-tool-charge': await hmacHex(
          env.TOOL_PASS_KEY,
          `tool-charge:v1\n${body}`,
        ),
      },
      body,
    })
  } catch {
    // The run already happened; the charge is lost rather than the result.
  }
}
