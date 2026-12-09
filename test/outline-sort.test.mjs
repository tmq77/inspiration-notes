import {test} from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {documentBlocks,headingChoices} from '../src/document-blocks.mjs'
import {chapterSections,planChapterMove} from '../src/outline-sort-model.mjs'
const md=new MarkdownIt().use(documentBlocks),parse=text=>md.parse(text,{})
test('moves a sibling with its subtree and fixed anchor without touching frontmatter or links',()=>{
 const text='---\ntitle: Demo\n---\n\n# Top\n\n## One\n\n正文。\n\n### Child\n\n[原链接](#section-123abc)\n\n<a id="section-123abc"></a>\n\n## Two\n\nLast'
 const rows=chapterSections(text,parse)
 const plan=planChapterMove(text,parse,rows.find(x=>x.label==='Two').line,rows.find(x=>x.label==='One').line,'before')
 const moved=text.slice(0,plan.from)+plan.insert+text.slice(plan.to)
 assert.match(moved,/^---\ntitle: Demo\n---\n\n# Top\n\n<a id="section-123abc"><\/a>\n\n## Two\n\nLast\n\n## One/)
 assert.match(moved,/### Child\n\n\[原链接\]\(#section-123abc\)$/)
 assert.equal(headingChoices(parse(moved)).find(x=>x.label==='Two').anchor,'section-123abc')
})
test('cannot reorder across parents or select a quoted heading as a chapter',()=>{
 const text='# A\n\n## Leaf\n\n# B\n\n> ## Quote\n\n## Other\n'
 const rows=chapterSections(text,parse)
 assert.deepEqual(rows.map(x=>x.label),['A','Leaf','B','Other'])
 assert.equal(planChapterMove(text,parse,rows[1].line,rows[3].line,'after'),null)
 assert.equal(planChapterMove(text,parse,rows[3].line,rows[2].line,'after'),null)
})
test('source order is preserved for intervals outside the reordered siblings',()=>{
 const text='# A\n\n## One\n\nAlpha\n\n## Two\n\nBeta\n\n## Three\n\nGamma\n\n# B\n'
 const rows=chapterSections(text,parse)
 const plan=planChapterMove(text,parse,rows[1].line,rows[3].line,'after')
 const actual=text.slice(0,plan.from)+plan.insert+text.slice(plan.to)
 assert.equal(actual,'# A\n\n## Two\n\nBeta\n\n## Three\n\nGamma\n\n## One\n\nAlpha\n\n# B\n')
})
