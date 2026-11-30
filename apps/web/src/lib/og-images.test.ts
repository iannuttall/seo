import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readH1 } from './og-images.ts'

// Astro inlines a small component script inside the heading it sits in.
test('sharing card title skips script, style and icon text in the h1', () => {
  const html = `<h1 class="x"><span>Get customers from </span><span class="swap"><svg viewBox="0 0 24 24"><title>Mark</title><path d="M1 1"/></svg><span>Google</span></span><style>.swap{color:red}</style><script type="module">const e=2800;for(let t of document.querySelectorAll(".swap"))t.remove()</script></h1>`
  assert.equal(readH1(html), 'Get customers from Google')
})

test('sharing card title uses data-og-title when the heading changes in the browser', () => {
  const html = `<h1 data-og-title="Get customers from Google, Bing &amp; ChatGPT" class="x">Get customers from <span>Google</span><script>let e=1</script></h1>`
  assert.equal(readH1(html), 'Get customers from Google, Bing & ChatGPT')
})
