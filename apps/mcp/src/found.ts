// SEO Skill asks the agent how it found SEO Skill once, in the first thing
// it hears back after sign-up, and only within a day of it: later, another
// agent in another conversation could answer, and it wouldn't know.
const FOUND_HOURS = 24

// Claims the one-time question for a new account with no answer yet: true
// for the first caller only, so it is asked once on any surface.
export async function claimFoundQuestion(
  env: Env,
  userId: string,
): Promise<boolean> {
  const now = Date.now()
  const { meta } = await env.DB.prepare(
    `UPDATE signup_sources SET found_asked_at = ?1
     WHERE user_id = ?2 AND found_asked_at IS NULL AND found_via IS NULL
       AND created_at >= ?3`,
  )
    .bind(now, userId, now - FOUND_HOURS * 3_600_000)
    .run()
  return meta.changes > 0
}
