import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import * as blocks from '../src/document-blocks.mjs'
import * as anchors from '../src/stable-anchors.mjs'

const md=new MarkdownIt().use(blocks.documentBlocks)
const rows=s=>blocks.headingChoices(md.parse(s,{}))
const id='section-82a5aa'
test('fixed links survive preceding duplicate headings and title changes',()=>{
 const original='# 甲厂\n## 验收\n\n# 乙厂\n## 验收\n'
 const edit=anchors.anchorInsertion(original,rows(original)[3],id)
 const changed=original.slice(0,edit.from)+edit.insert+original.slice(edit.from)
 const moved='# 丙厂\n## 验收\n\n'+changed.replace('## 验收\n','## 初审\n')
 assert.deepEqual(blocks.findHeading(rows(moved),id).parents,['乙厂'])
 assert.match(md.render(moved),/<a id="section-82a5aa"[^>]*><\/a>\n<h2 [^>]*>验收<\/h2>/)
 assert.equal(anchors.anchorInsertion(changed,rows(changed)[3],id).insert,'')
})
test('duplicate anchors refuse to target either heading, fenced markup is not an anchor',()=>{
 const tag='<a id="'+id+'"></a>\n'
 const txt=tag+'# 一\n\n'+tag+'# 二\n'
 assert.equal(blocks.findHeading(rows(txt),id),undefined)
 assert.doesNotMatch(md.render(txt),/<a id=/)
 const code='```html\n'+tag+'# 原样\n```\n\n# 正文\n'
 assert.equal(blocks.findHeading(rows(code),id),undefined)
 assert.match(md.render(code),/&lt;a id=/)
})
test('arbitrary or unattached HTML stays escaped and cannot synthesize a stable destination',()=>{
 const txt='<a id="'+id+'" onclick="ignore"></a>\n\n# 正文\n'
 assert.doesNotMatch(md.render(txt),/<a id=/)
 assert.equal(blocks.findHeading(rows(txt),id),undefined)
 const loose='<a id="'+id+'"></a>\n只是正文。\n\n# 标题\n'
 assert.match(md.render(loose),/&lt;a id=/)
 assert.equal(blocks.findHeading(rows(loose),id),undefined)
 assert.match(md.render('<a id="'+id+'"></a>\n\n下划线标题\n---------\n'),/<a id="section-82a5aa"/)
})
