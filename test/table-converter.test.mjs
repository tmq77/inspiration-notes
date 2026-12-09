import {test} from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import {parseTable,textTableCSV,textTableMarkdown} from '../src/table-converter-model.mjs'

test('detects Excel TSV and preserves punctuation, empty trailing cells and quoted line breaks',()=>{
 const {rows,delimiter}=parseTable('甲\t乙\t丙\r\n"A, B"\t"行一\r\n行二"\t\r\n')
 assert.equal(delimiter,'tab')
 assert.deepEqual(rows,[['甲','乙','丙'],['A, B','行一\n行二','']])
 assert.equal(textTableCSV(rows),'甲,乙,丙\r\n"A, B","行一\n行二",')
})
test('auto-detects CSV and accepts explicit semicolon override, malformed quotation and ragged row report location',()=>{
 assert.deepEqual(parseTable('a,b\n"c,d","he said ""hi"""').rows,[['a','b'],['c,d','he said "hi"']])
 assert.deepEqual(parseTable('x;y\na;b','semicolon').rows,[['x','y'],['a','b']])
 assert.throws(()=>parseTable('a,b\na\na,b'),/第 2 行/)
 assert.throws(()=>parseTable('a,b\n"c,d','comma'),/第 2 行/)
})
test('plain table data escapes GFM pipes and folding never creates additional rows',()=>{
 const md=textTableMarkdown([['A | B','这\n里'],['# x', '<img src=x>'],['C\\D','[label](https://example.org)']],false)
 const html=new MarkdownIt({html:true}).render(md)
 assert.equal((html.match(/<td>/g)||[]).length,6)
 assert.ok(html.includes('A | B'))
 assert.ok(html.includes('这 里'))
 assert.ok(html.includes('C\\D'))
 assert.ok(html.includes('&lt;img src=x&gt;'))
 assert.doesNotMatch(html,/<img|<a href/)
 assert.match(md,/^\| 列 1 \| 列 2 \|/)
})
