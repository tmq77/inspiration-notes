import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {documentBlocks} from '../src/document-blocks.mjs'
import {citationMarkdown} from '../src/citations.mjs'
import {planChapterExport,prepareChapterExport,headingNumbers} from '../src/chapter-export.mjs'
const md=new MarkdownIt({html:false}).use(documentBlocks).use(citationMarkdown)
const text=[
 '---','title: PRIVATE_META','---','',
 '## Review','PRIVATE_BODY','','[^other]','','[TOC]','',
 '<a id="section-aabbcc"></a>','## Review','','[TOC]','','KEEP [^used] [needed][spec] [child](#child) [excluded](#review)','',
 '#### Child','','CHILD_BODY','',
 '## Another','PRIVATE_BODY2','','[^used]: USED_FOOTNOTE [@used]','','[^other]: PRIVATE_FOOTNOTE [@other]','','[spec]: https://example.test/spec "USED_LINK"','','[unrelated]: https://example.test/private "PRIVATE_REFLINK"'
].join('\r\n')

test('only the requested duplicate chapter exports, with its real IDs and used outside definitions',async()=>{
  const plan=planChapterExport({text,line:13,md})
  assert.equal(plan.title,'Review')
  const scope=await prepareChapterExport(plan)
  const html=md.render(scope.text,{...scope.env,noteBibliography:[
    {key:'used',title:'USED_CITATION'},{key:'other',title:'PRIVATE_CITATION'}
  ]})
  assert.match(html,/<h2 id="note-heading-review-2" data-note-heading="review-1">Review<\/h2>/)
  assert.match(html,/id="section-aabbcc"/)
  assert.match(html,/CHILD_BODY/)
  assert.match(html,/USED_FOOTNOTE/)
  assert.match(html,/USED_CITATION/)
  assert.match(html,/href="https:\/\/example.test\/spec" title="USED_LINK"/)
  assert.match(html,/href="#note-heading-review-2">Review/)
  assert.doesNotMatch(html,/PRIVATE_|Another|href="#note-heading-review">/)
})

test('a fixed anchor reused in an omitted chapter is not promoted to valid',async()=>{
  const mdText='<a id="section-aabb11"></a>\n## A\n\n<a id="section-aabb11"></a>\n## B'
  const plan=planChapterExport({text:mdText,line:5,md})
  const result=await prepareChapterExport(plan)
  assert.doesNotMatch(md.render(result.text,result.env),/<a id="section-aabb11"/)
})

test('heading numbering follows actual heading ancestry, not skipped Markdown levels',()=>{
  assert.deepEqual(headingNumbers([1,3,3,2,6,1,2]),['1','1.1','1.2','1.3','1.3.1','2','2.1'])
})

test('outside links are not reassigned to an expanded heading and only selected sources expand',async()=>{
  const source='## Private\n\n[引用正文](./off.md#section-aabb22 "inspiration:include")\n\n## In scope\n\n[引用正文](./live.md#section-aabb33 "inspiration:include")\n\n### Child\n\n[child](#child) [outside](#private)'
  const plan=planChapterExport({text:source,line:5,md})
  const accessed=[]
  const payload=await prepareChapterExport(plan,{from:'host.md',read:async file=>{accessed.push(file);return '<a id="section-aabb33"></a>\n## Private\n\nSAVED_REF\n\n### Child\n\nFROM_REFERENCE'}})
  const html=md.render(payload.text,payload.env)
  assert.deepEqual(accessed,['live.md'])
  assert.match(html,/SAVED_REF/)
  assert.match(html,/FROM_REFERENCE/)
  assert.match(html,/<h3 id="note-heading-child" data-note-heading="child">Child/)
  assert.doesNotMatch(html,/id="note-heading-private"|data-note-heading="private"/)
})

test('nested quote headings are not exported as standalone chapters',()=>{
  assert.equal(planChapterExport({text:'> ## Nested\n> body\n\n## Top',line:1,md}),null)
})
