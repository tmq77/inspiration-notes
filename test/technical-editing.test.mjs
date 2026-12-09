import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {markdownMath,typesetMath} from '../src/math-markdown.mjs'
import {shouldUseLightEditor,previewExcerpt,createPreviewQueue} from '../src/large-editor.mjs'

test('standard math delimiters produce separate inline and block math tokens',()=>{
  const md=new MarkdownIt().use(markdownMath)
  const tokens=md.parse(String.raw`一元函数 $f(x)=\frac{1}{x}$。`+'\n\n$$\n'+String.raw`\int_0^1 x^2\,dx=\frac{1}{3}`+'\n$$\n',{})
  assert.equal(tokens[1].children.find(t=>t.type==='note_math_inline').content,String.raw`f(x)=\frac{1}{x}`)
  assert.equal(tokens.at(-1).type,'note_math_block')
  assert.match(tokens.at(-1).content,/int_0/)
})
test('currency, code and dollar escapes never get typeset',()=>{
  const md=new MarkdownIt().use(markdownMath)
  for(const text of ['原价 $12 特价 $8。','\\$5', '`$x^2$`','```latex\n$x$\n```','$ x $','$$\n未闭合的公式']){
    assert.doesNotMatch(md.render(text),/data-note-math/)
  }
  assert.match(md.render('$2+2=4$'),/data-note-math/)
})
test('KaTeX preserves readable error fallback and does not enable trusted commands',()=>{
  assert.match(typesetMath(String.raw`\frac{3}{4}`),/class="katex"/)
  assert.equal(typesetMath(String.raw`\thisDoesNotExist{x}`),null)
  assert.equal(typesetMath(String.raw`\href{https://example.org}{x}`),null)
})
test('large editor detects long documents and single lines before rendering',()=>{
  assert.equal(shouldUseLightEditor('# 手账\n'+'文字记录\n'.repeat(600)),false)
  assert.equal(shouldUseLightEditor('好'.repeat(160000)),true)
  assert.equal(shouldUseLightEditor('x'.repeat(15000)),true)
  assert.equal(shouldUseLightEditor('小行\n'.repeat(7000)),true)
  assert.equal(shouldUseLightEditor('公式 $a+b$\n\n'.repeat(500)),true)
})
test('manual preview is a bounded excerpt around the caret, not a truncation of the document',()=>{
  const lines=Array.from({length:2000},(_,i)=>'line '+i)
  const longLine='x'.repeat(90000)+'***'
  const chunks=lines.concat(longLine)
  const doc={lines:chunks.length,line:n=>({text:chunks[n-1]})}
  const excerpt=previewExcerpt(doc,1600)
  assert.match(excerpt.text,/line 1599\b/)
  assert.doesNotMatch(excerpt.text,/line 0\b/)
  assert.equal(excerpt.to-excerpt.from+1<=180,true)
  const single=previewExcerpt(doc,2001)
  assert.equal(single.text.length<=36000,true)
  assert.equal(single.clipped,true)
  assert.equal(chunks.at(-1),longLine)
})
test('preview queue coalesces edits and cancels stale notes',async()=>{
  const results=[]
  const q=createPreviewQueue({delay:4,paint:x=>results.push(x)})
  q.schedule('old A');q.schedule('new A');q.cancel();q.schedule('B')
  await new Promise(r=>setTimeout(r,20))
  assert.deepEqual(results,['B'])
})
