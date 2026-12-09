import {test} from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {citationMarkdown,hasCitationTokens,searchBibliography} from '../src/citations.mjs'

const md=new MarkdownIt().use(citationMarkdown)
const noteBibliography=[
  {key:'one',author:'陶敏麒',title:'笔记 <script> 手账',year:'2025',type:'article'},
  {key:'two',author:'Grace Hopper',title:'Programming',year:'1952',journal:'A journal',type:'article'}
]
test('numbered citations use occurrence order with bibliography and repeat links',()=>{
  const html=md.render('先 [@two]，后 [@one; @two]。',{noteBibliography})
  assert.equal((html.match(/href="#note-ref-two">1<\/a>/g)||[]).length,2)
  assert.match(html,/href="#note-ref-one">2<\/a>/)
  assert.match(html,/参考文献/)
  assert.match(html,/id="note-ref-two"[\s\S]+Grace Hopper[\s\S]+id="note-ref-one"[\s\S]+陶敏麒/)
  assert.match(html,/笔记 &lt;script&gt; 手账/)
})
test('unsupported keys are visible and do not consume a bibliography number',()=>{
  const html=md.render('[@missing; @one]',{noteBibliography})
  assert.match(html,/note-cite-missing[^>]*>[^<]*@missing/)
  assert.match(html,/href="#note-ref-one">1<\/a>/)
  assert.doesNotMatch(html,/id="note-ref-missing"/)
})
test('source protection finds genuine citations but not inline code, fences, escaped text or markdown links',()=>{
  const text='\\[@one] `[@one]` [@one](./note.md) [Link @one](./note.md)\n\n```md\n[@two]\n```'
  const tokens=md.parse(text,{})
  assert.equal(hasCitationTokens(tokens),false)
  assert.doesNotMatch(md.render(text,{noteBibliography}),/note-citation|id="note-ref-/)
  assert.equal(hasCitationTokens(md.parse('> section [@one]',{})),true)
})
test('the picker finds keys, Chinese authors, and combinations of case-insensitive author/year',()=>{
  assert.deepEqual(searchBibliography(noteBibliography,'陶').map(r=>r.key),['one'])
  assert.deepEqual(searchBibliography(noteBibliography,'HOPPER 1952').map(r=>r.key),['two'])
  assert.deepEqual(searchBibliography(noteBibliography,'Programming').map(r=>r.key),['two'])
  assert.deepEqual(searchBibliography(noteBibliography,'2025 Hopper'),[])
})

test('used footnotes and body share numbering and unused footnotes do not create entries',async()=>{
  const {documentBlocks}=await import('../src/document-blocks.mjs')
  const parser=new MarkdownIt().use(documentBlocks).use(citationMarkdown)
  const source='正文 [@two] 和脚注[^used]。\n\n[^used]: 引用 [@one; @two]\n\n[^unused]: 不计入 [@missing]\n'
  const html=parser.render(source,{noteBibliography})
  assert.equal((html.match(/aria-label="参考文献"/g)||[]).length,1)
  assert.equal((html.match(/href="#note-ref-two">1<\/a>/g)||[]).length,2)
  assert.match(html,/note-footnotes[\s\S]+href="#note-ref-one">2<\/a>/)
  assert.doesNotMatch(html,/@missing/)
})
test('image descriptions do not create hidden citations',()=>{
  const html=md.render('![@one](photo.png) and ![[@two]](photo.png)',{noteBibliography})
  assert.doesNotMatch(html,/note-bibliography|note-citation/)
  assert.match(html,/alt="@one"/)
  assert.match(html,/alt="\[@two\]"/)
})
test('bibliography displays volume, issue and page range in the numbered entry',()=>{
  const html=md.render('期刊 [@journal]',{noteBibliography:[{key:'journal',title:'Research',journal:'Testing Journal',year:'2024',volume:'8',number:'2',pages:'101--109'}]})
  assert.match(html,/Testing Journal · 2024 · 8\(2\) · 101–109/)
})
