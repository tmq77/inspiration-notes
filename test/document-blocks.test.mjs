import {test} from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {documentBlocks, frontMatterRange, hasDocumentBlocks} from '../src/document-blocks.mjs'

const markdown=()=>new MarkdownIt({html:false}).use(documentBlocks)

test('a standalone TOC links all headings, including Chinese and stable duplicate ids',()=>{
  const src='# 灵感 & 思考\n\n[TOC]\n\n## **分组** A\n\n### 分组 A\n\n## 分组 A-2'
  const md=markdown()
  const html=md.render(src)
  assert.match(html,/<nav class="note-toc" aria-label="目录" id="note-document-toc">/)
  assert.match(html,/<h1 id="note-heading-灵感-思考" data-note-heading="灵感-思考">灵感 &amp; 思考<\/h1>/)
  assert.match(html,/<h2 id="note-heading-分组-a" data-note-heading="分组-a"><strong>分组<\/strong> A<\/h2>/)
  assert.match(html,/<h3 id="note-heading-分组-a-2" data-note-heading="分组-a-1">分组 A<\/h3>/)
  assert.match(html,/<h2 id="note-heading-分组-a-2-2" data-note-heading="分组-a-2">分组 A-2<\/h2>/)
  assert.match(html,/<a href="#note-heading-分组-a-2">分组 A<\/a>/)
  assert.equal(md.render(src),html)
})

test('only standalone unescaped TOC markers render, preserving real references and code',()=>{
  const src='## Head\n\n[TOC]\n\n[TOC]: https://example.test/\n\n\\[TOC]\n\n```md\n[TOC]\n[^fake]: no\n---\n```'
  const html=markdown().render(src)
  assert.doesNotMatch(html,/note-toc|note-footnotes|note-frontmatter/)
  assert.match(html,/<a href="https:\/\/example.test\/">TOC<\/a>/)
  assert.match(html,/<p>\[TOC\]<\/p>/)
  assert.match(html,/<code class="language-md">\[TOC\]\n\[\^fake\]: no\n---/)
})

test('footnotes are numbered by first reference and repeat backlinks without changing ordinary links',()=>{
  const src='乙先[^乙]，甲随后[^alpha]，再见乙[^乙]。 [普通][ref]\n\n[ref]: https://example.test/\n[^alpha]: **甲**。\n\n[^乙]: *乙第一行*。\n    第二行，保留 [普通][ref]。\n\n最后一段。'
  const md=markdown(),html=md.render(src)
  assert.match(html,/<a href="#note-footnote-1" id="note-footnote-ref-1">1<\/a>/)
  assert.match(html,/<a href="#note-footnote-2" id="note-footnote-ref-2">2<\/a>/)
  assert.match(html,/<a href="#note-footnote-1" id="note-footnote-ref-1-2">1<\/a>/)
  assert.match(html,/<li id="note-footnote-1">[\s\S]*<em>乙第一行<\/em>[\s\S]*第二行，保留 <a href="https:\/\/example.test\/">普通<\/a>/)
  assert.match(html,/href="#note-footnote-ref-1-2"/)
  assert.match(html,/<li id="note-footnote-2">[\s\S]*<strong>甲<\/strong>/)
  assert.match(html,/<p>最后一段。<\/p>/)
  assert.doesNotMatch(html,/\[\^alpha\]:|\[\^乙\]:/)
  assert.equal(md.render('x[^乙]'),'<p>x[^乙]</p>\n')
})

test('named notes retain literal unsupported or escaped references and do not activate inside code or links',()=>{
  const src='`[^n]` \\[^n] [链接 [^n]](https://example.test/) ![图 [^n]](asset.png) [^missing]\n\n[^n]: 未使用'
  const html=markdown().render(src)
  assert.match(html,/<code>\[\^n\]<\/code>/)
  assert.match(html,/<a href="https:\/\/example.test\/">链接 \[\^n\]<\/a>/)
  assert.match(html,/alt="图 \[\^n\]"/)
  assert.match(html,/\[\^missing\]/)
  assert.doesNotMatch(html,/note-footnotes|note-footnote-ref|未使用/)
})

test('front matter is source-only escaped metadata and preserves the actual body',()=>{
  const src='---\r\ntitle: "<script>alert(1)</script>"\r\ntags:\r\n  - 灵感\r\n---\r\n\r\n# 正常正文'
  const range=frontMatterRange(src)
  assert.equal(src.slice(range.from,range.to),'---\r\ntitle: "<script>alert(1)</script>"\r\ntags:\r\n  - 灵感\r\n---\r\n')
  const md=markdown(),html=md.render(src)
  assert.match(html,/class="note-frontmatter"/)
  assert.match(html,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/)
  assert.doesNotMatch(html,/<script>/)
  assert.match(html,/<h1 id="note-heading-正常正文" data-note-heading="正常正文">正常正文<\/h1>/)
  assert.ok(hasDocumentBlocks(md.parse(src,{})))
})

test('ordinary rules, malformed initial candidates, and later YAML stay ordinary Markdown',()=>{
  const md=markdown()
  for(const src of ['---\n\n正常正文','---\n无分隔符: 对\n正文不会丢失','---\n这不是元数据\n---\n尾巴','这是一段\n\n---\ntitle: 后面\n---\n尾巴']){
    assert.equal(frontMatterRange(src),null)
    assert.doesNotMatch(md.render(src),/note-frontmatter/)
  }
  assert.equal(hasDocumentBlocks(md.parse('```md\n[TOC]\n[^f]: a\n```',{})),false)
  assert.equal(hasDocumentBlocks(md.parse('[TOC]',{})),true)
  assert.equal(hasDocumentBlocks(md.parse('正文[^a]\n\n[^a]: 说明',{})),true)
})

test('repeat TOCs stay bounded and resolve to the first directory',()=>{
  const html=markdown().render('# Heading\n\n[TOC]\n\n[toC]\n\n[TOC]')
  assert.equal((html.match(/id="note-document-toc"/g)||[]).length,1)
  assert.equal((html.match(/href="#note-document-toc"/g)||[]).length,2)
})

test('footnote bodies can contain lists and attachments without hiding them from asset scanning',()=>{
  const src='正文[^x]\n[^x]: 引用。\n\n    - ![图](assets/a.png)\n    - 第二行\n\n[^unused]: ![备选](assets/b.png)'
  const md=markdown(),html=md.render(src)
  assert.match(html,/<li id="note-footnote-1">[\s\S]*<ul>\n<li><img src="assets\/a.png" alt="图">/)
  assert.doesNotMatch(html,/assets\/b.png/)
  const refs=[]
  function visit(tokens){for(const t of tokens){if(t.type==='image')refs.push(t.attrGet('src'));if(t.children)visit(t.children)}}
  visit(md.parse(src,{}))
  assert.deepEqual(refs.sort(),['assets/a.png','assets/b.png'])
})

test('closed Markdown comments are omitted while escaped markers, code, malformed comments and raw HTML stay literal',()=>{
  const md=markdown()
  const src='# 笔记\n\n<!--私有块\n不要出现在输出-->\n\n正文<!--私有行内 -->续文。\n\n`<!--代码示例-->`\n\n\\<!--转义-->\n\n<img src=x onerror=x()>\n\n<!--未结束'
  const html=md.render(src)
  assert.match(html,/<p>正文续文。<\/p>/)
  assert.equal((html.match(/<p>/g)||[]).length,5)
  assert.doesNotMatch(html,/私有块|私有行内|不要出现在输出|<img/)
  assert.match(html,/<code>&lt;!--代码示例--&gt;<\/code>/)
  assert.match(html,/&lt;!--转义--&gt;/)
  assert.match(html,/&lt;!--未结束/)
})

test('comments do not contribute hidden headings, links, or footnote definitions',()=>{
  const html=markdown().render('<!--\n# 不进大纲\n[^fake]: 隐藏脚注\n-->\n\n# 可见\n\n[TOC]\n\n正文[^fake]，另一条[^real]。\n\n[^real]: 脚注正文<!--脚注内部的注释-->。')
  assert.match(html,/正文\[\^fake\]/)
  assert.match(html,/脚注正文。/)
  assert.doesNotMatch(html,/不进大纲|隐藏脚注|脚注内部的注释/)
})
