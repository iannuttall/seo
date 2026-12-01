// The share page an agent saves next to a report, such as the reverse
// engineer's: the slides with copy buttons, the post and a link that opens
// it on X, in seoskill.dev's look. The brief that asks for it fills in
// {{TITLE}}, {{LEAD}}, {{POST}} and {{SLIDE_1}} to {{SLIDE_4}}. It is a file
// on the person's machine, never hosted.
// The slides are embedded as data URLs because a page opened from a file
// cannot copy a neighbouring image to the clipboard.
export const SHARE_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Share: {{TITLE}}</title>
<style>
:root{color-scheme:light;--bg:#fafafa;--panel:#f0f0f0;--card:#fff;--ink:#171717;--muted:#6b6b6b;--blue:#1f5cff}
@media (prefers-color-scheme:dark){:root{color-scheme:dark;--bg:#171717;--panel:#212121;--card:#2a2a2a;--ink:#f5f5f5;--muted:#a3a3a3;--blue:#4d7dff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Inter,ui-sans-serif,system-ui,sans-serif}
main{max-width:1024px;margin:0 auto;padding:56px 24px}
h1{margin:0;font-size:32px;line-height:1.2;font-weight:500;letter-spacing:-.5px}
.lead{margin:8px 0 32px;color:var(--muted);font-size:18px}
.panel{background:var(--panel);border-radius:24px;padding:24px}
.head{display:flex;justify-content:space-between;gap:16px;margin-bottom:16px}
.head h2{margin:0;font-size:18px;font-weight:500}
.head p{margin:0;color:var(--muted);font-size:14px}
.slides{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
@media (max-width:760px){.slides{grid-template-columns:repeat(2,1fr)}}
figure{margin:0;display:flex;flex-direction:column;gap:8px}
figure img{width:100%;border-radius:12px;background:var(--card);display:block}
button,a.button{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:0;border-radius:12px;background:var(--card);color:var(--ink);font:inherit;font-size:15px;font-weight:500;padding:10px 16px;cursor:pointer;text-decoration:none}
button:hover,a.button:hover{box-shadow:inset 0 0 0 1px var(--muted)}
.post{margin:16px 0;background:var(--card);border-radius:16px;padding:20px 24px;white-space:pre-wrap;font:inherit}
.actions{display:flex;flex-wrap:wrap;align-items:center;gap:16px}
.actions p{margin:0;color:var(--muted);font-size:15px}
a.primary{background:var(--blue);color:#fff}
footer{margin-top:24px;color:var(--muted);font-size:14px}
footer a{color:inherit}
</style>
</head>
<body>
<main>
<h1>{{TITLE}}</h1>
<p class="lead">{{LEAD}}</p>
<section class="panel">
<div class="head"><h2>Slides to share</h2><p>Four slides and a post</p></div>
<div class="slides">
<figure><img alt="Slide 1" src="{{SLIDE_1}}"><button type="button" data-copy>Copy slide 1</button></figure>
<figure><img alt="Slide 2" src="{{SLIDE_2}}"><button type="button" data-copy>Copy slide 2</button></figure>
<figure><img alt="Slide 3" src="{{SLIDE_3}}"><button type="button" data-copy>Copy slide 3</button></figure>
<figure><img alt="Slide 4" src="{{SLIDE_4}}"><button type="button" data-copy>Copy slide 4</button></figure>
</div>
<pre class="post" id="post">{{POST}}</pre>
<div class="actions">
<a class="button primary" id="x" target="_blank" rel="noopener">Open the post on X</a>
<button type="button" id="copy-post">Copy the post</button>
<p id="hint">Copy each slide and paste it into the post.</p>
</div>
</section>
<footer>Reverse-engineered with <a href="https://seoskill.dev/tools/reverse-engineer-seo">SEO Skill</a></footer>
</main>
<script>
const post = document.getElementById('post').textContent.trim()
document.getElementById('x').href = 'https://x.com/intent/post?text=' + encodeURIComponent(post)
const flash = (button, text) => { const old = button.textContent; button.textContent = text; setTimeout(() => { button.textContent = old }, 1600) }
document.getElementById('copy-post').onclick = async (event) => { await navigator.clipboard.writeText(post); flash(event.target, 'Copied') }
for (const figure of document.querySelectorAll('figure')) {
  const img = figure.querySelector('img')
  const button = figure.querySelector('button')
  if (!img.getAttribute('src').startsWith('data:image/')) { figure.remove(); continue }
  button.onclick = async () => {
    try {
      const blob = await (await fetch(img.src)).blob()
      const png = blob.type === 'image/png' ? blob : await new Promise((done) => { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); c.toBlob(done, 'image/png') })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      flash(button, 'Copied')
    } catch {
      const a = document.createElement('a'); a.href = img.src; a.download = button.textContent.replace('Copy ', '').replace(' ', '-') + '.png'; a.click()
      flash(button, 'Saved instead')
    }
  }
}
if (!document.querySelector('figure')) { document.querySelector('.slides').remove(); document.querySelector('.head h2').textContent = 'Post to share'; document.querySelector('.head p').remove(); document.getElementById('hint').remove() }
</script>
</body>
</html>`
