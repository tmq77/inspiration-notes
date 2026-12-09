import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {unified} from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkStringify from 'remark-stringify'
import {markdownInlineExtensions,remarkInlineExtensions,inlineRemarkOptions} from '../src/inline-extensions.mjs'

const md=new MarkdownIt().use(markdownInlineExtensions)
const visual=unified().use(remarkParse).use(remarkGfm,{singleTilde:false})
  .use(remarkInlineExtensions).use(remarkStringify,inlineRemarkOptions({}))
const roundTrip=source=>visual.stringify(visual.runSync(visual.parse(source),source))

test('standalone typographic extensions render as semantic tags in both parsers',()=>{
  const source='H~2~O、x^2^ 和 ==今日 重点==；~~不变~~。'
  assert.equal(md.render(source),'<p>H<sub>2</sub>O、x<sup>2</sup> 和 <mark class="note-inline-highlight">今日 重点</mark>；<s>不变</s>。</p>\n')
  assert.equal(roundTrip(source),source+'\n')
  const {children:[{children}]}=visual.runSync(visual.parse(source),source)
  assert.deepEqual(children.map(n=>n.type),['text','noteSubscript','text','noteSuperscript','text','noteHighlight','text','delete','text'])
})

test('literal code, escaped markers, invalid spans and double tilde keep their meaning',()=>{
  const source='\\~sub~ \\^sup^ \\==mark== ~未 闭合~ ^^skip^^ ===bad===\n\n'+
    '`H~2~O x^2^ ==mark== https://example.com/a`\n\n'+
    '```md\nH~2~O x^2^ ==mark== https://example.com/a\n```\n'
  const html=md.render(source)
  assert.doesNotMatch(html,/<(?:sub|sup|mark|a)(?:>| )/)
  assert.match(html,/<code>H~2~O x\^2\^ ==mark== https:\/\/example\.com\/a<\/code>/)
  assert.equal(md.render(roundTrip(source)),html)
  assert.match(md.render('~~keep~~'),/<s>keep<\/s>/)
})

test('bare http(s) links preserve source and exclude trailing punctuation and nested links',()=>{
  const source='看 https://example.com/笔记?x=1&y=2。再看 (http://localhost:8080/a)，[链接标签 https://example.net](https://example.org)；www.example.com。'
  const html=md.render(source)
  assert.match(html,/<a href="https:\/\/example\.com\/%E7%AC%94%E8%AE%B0\?x=1&amp;y=2">https:\/\/example\.com\/笔记\?x=1&amp;y=2<\/a>。再看/)
  assert.match(html,/\(<a href="http:\/\/localhost:8080\/a">http:\/\/localhost:8080\/a<\/a>\)，/)
  assert.match(html,/<a href="https:\/\/example\.org">链接标签 https:\/\/example\.net<\/a>；www\.example\.com。/)
  assert.equal(md.render(roundTrip(source)),html)
  assert.match(roundTrip(source),/看 https:\/\/example\.com\/笔记\?x=1&y=2。/)
})

test('marker delimiters do not scan unbounded lines or swallow Markdown markup',()=>{
  const source='~'+'a'.repeat(20000)+'~ and ==`inline code`== and ==<script>=='
  assert.doesNotMatch(md.render(source),/<(?:sub|mark|script)(?:>| )/)
  assert.equal(md.render(roundTrip(source)),md.render(source))
})

test('editing preserves literal punctuation and character reference text inside a marked span',()=>{
  const source='注意==x^2^ 或 &amp;=='
  assert.equal(roundTrip(source),source+'\n')
  assert.equal(md.render(roundTrip(source)),md.render(source))
})
