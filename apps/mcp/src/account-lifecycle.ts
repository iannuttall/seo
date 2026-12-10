import { siteName } from '@seo/core/commands'
import { ALERTS, isAlertType } from './alerts/registry.ts'
import { turnOff } from './alerts/settings.ts'
import { forgetChoices } from './audit/choices.ts'
import { removeAllAuditSites } from './audit/schedule.ts'
import { forgetAuditOrders } from './audit-order.ts'
import { billingOn, cancelBilling, plansOn } from './billing.ts'
import { removeIndexMySite } from './indexmysite.ts'
import { view } from './page.ts'
import { revokeGoogle } from './providers.ts'
import { unseal } from './seal.ts'
import { accountsOf, deleteUser, removeAccount, userExists } from './store.ts'
import { forgetInternalLinks } from './tool-internal-links.ts'
import { forgetToolData } from './tool-pages.ts'

// Deletes the account and everything kept for it. Charging stops first: a
// failure there keeps the account, so the person can try again rather
// than pay for an account that is gone.
export async function deleteAccount(env: Env, userId: string): Promise<void> {
  if (billingOn(env) || plansOn(env)) await cancelBilling(env, userId)
  await removeAllAuditSites(env, userId)
  await forgetAuditOrders(env, userId)
  await forgetInternalLinks(env, userId)
  const accounts = await accountsOf(env, userId)
  await Promise.all(
    accounts
      .filter((item) => item.provider === 'google')
      .map((item) => revokeGoogle(item.refresh)),
  )
  await removeIndexMySite(env, userId).catch(() => undefined)
  await deleteUser(env, userId)
}

// Removes a linked Google or Bing account. Returns why not, null when it
// is gone, or undefined when the account has no such link. The last
// Google account stays: deleting the account removes it.
export async function removeLinked(
  env: Env,
  userId: string,
  provider: 'google' | 'bing',
  subject: string,
): Promise<string | null | undefined> {
  const accounts = await accountsOf(env, userId)
  const target = accounts.find(
    (item) => item.provider === provider && item.subject === subject,
  )
  if (!target) return undefined
  if (
    provider === 'google' &&
    accounts.filter((item) => item.provider === 'google').length < 2
  ) {
    return 'You need one Google account. To remove it, delete everything.'
  }
  if (provider === 'google') {
    await forgetInternalLinks(env, userId).catch((error) =>
      console.error('internal links: forgetting results failed', error),
    )
  }
  await removeAccount(env, userId, provider, target.subject)
  forgetChoices(userId)
  forgetToolData(userId)
  if (provider === 'google') await revokeGoogle(target.refresh)
  return null
}

// Turns off one alert type's email from the link in that email. The sealed
// token names the person and the type, so no sign-in is needed.
export async function alertsOff(request: Request, env: Env): Promise<Response> {
  const off = await unseal(
    env.SEAL_KEY,
    new URL(request.url).searchParams.get('t'),
    'alert-off',
  )
  if (
    !off ||
    !isAlertType(off.type) ||
    !(request.method === 'GET' || request.method === 'POST') ||
    !(await userExists(env, off.userId))
  ) {
    return view(
      env,
      {
        view: 'notice',
        notice: {
          title: 'Link not recognised',
          text: 'Sign in to your account page to change your alerts.',
        },
      },
      404,
    )
  }
  await turnOff(env, off.userId, off.type, 'email', off.site)
  if (request.method === 'POST') return new Response(null, { status: 204 })
  return view(env, {
    view: 'notice',
    notice: {
      title: 'Alert emails off',
      text: `You will get no more ${ALERTS[off.type].title.toLowerCase()} emails${off.site ? ` for ${siteName(off.site)}` : ''}. Turn them back on under Alerts on your account page.`,
    },
  })
}
