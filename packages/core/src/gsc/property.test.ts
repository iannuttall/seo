import assert from 'node:assert/strict'
import { test } from 'node:test'
import { profileFor, propertyLabel, propertyOf } from './property.js'

// Google names a TikTok property tiktok.com/user/<account>, and TikTok's own
// links are tiktok.com/@<account>.
test('a TikTok property is named by its account and matches its post links', () => {
  const mine = 'sc-creator-profile:tiktok.com/user/example'
  const names = ['sc-creator-profile:tiktok.com/user/other', mine]
  assert.equal(propertyLabel(propertyOf(mine)), 'TikTok @example')
  const find = (url: string) => profileFor(names, new URL(url))
  assert.equal(find('https://www.tiktok.com/@Example/video/1'), mine)
  assert.equal(find('https://www.tiktok.com/@someone/video/1'), null)
})
