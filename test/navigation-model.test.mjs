import test from 'node:test'
import assert from 'node:assert/strict'
import {Text} from '@codemirror/state'
import MarkdownIt from 'markdown-it'
import {sourceLineMatch,visualLineMatch,findRanges,retainFindTarget,ReadingStore,restoreTarget} from '../src/navigation-model.mjs'

test('reading in the space above a heading keeps its inset only on the same revision',()=>{
  let value
  const storage={getItem:()=>value,setItem:(_key,next)=>{value=next}}
  new ReadingStore(storage).set('project',{rel:'a.md',version:'v1',view:'visual',index:11,gap:13.5,section:'ac'})
  const mark=new ReadingStore(storage).get('project')
  assert.deepEqual(restoreTarget(mark,'v1',[]),{view:'visual',index:11,gap:13.5})
  assert.deepEqual(restoreTarget(mark,'v2',[{index:3,section:'ac'}]),{view:'visual',heading:3})
})

const md=new MarkdownIt()
const visual=(text,segments,query,line)=>visualLineMatch(md.parse(text,{}),segments,query,line)

test('source match uses the requested one-based line and actual UTF-16 offsets',()=>{
  const doc=Text.of(['a+b','🙂 A+B A+B','none'])
  assert.deepEqual(sourceLineMatch(doc,'a+b',2),{from:7,to:10})
  for(const line of [0,1.5,3,4])assert.equal(sourceLineMatch(doc,'a+b',line),null)
  assert.equal(sourceLineMatch(doc,'',1),null)
})

test('a distant hit stays reachable without unbounding find or enabling replace-all',()=>{
  const doc=Text.of([...Array(8000).fill('x'),'before X'])
  const target=sourceLineMatch(doc,'x',8001)
  const found=findRanges(doc.toString(),'x')
  assert.equal(retainFindTarget(found.ranges,found.capped,target),4999)
  assert.equal(found.capped,true)
  assert.equal(found.ranges.length,5000)
  assert.deepEqual(found.ranges.at(-1),{from:16007,to:16008})
  const first=findRanges('a a a','a',2)
  assert.equal(retainFindTarget(first.ranges,first.capped,{from:0,to:1}),0)
  assert.deepEqual(first.ranges,[{from:0,to:1},{from:2,to:3}])
})

test('visual line lookup distinguishes repeated formatted words, soft breaks and hidden links',()=>{
  const text='# Foo\n\n[链接](https://foo.test)\n\n**foo** foo\n下一行 FOO\n\n- foo'
  const segments=[{value:'Foo',pos:1},{value:'链接',pos:8},{value:'foo foo 下一行 FOO',pos:14},{value:'foo',pos:32}]
  assert.deepEqual(visual(text,segments,'foo',1),{from:1,to:4})
  assert.equal(visual(text,segments,'foo',3),null)
  assert.equal(visual(text,segments,'foo',4),null)
  assert.deepEqual(visual(text,segments,'foo',5),{from:14,to:17})
  assert.deepEqual(visual(text,segments,'foo',6),{from:26,to:29})
  assert.deepEqual(visual(text,segments,'foo',8),{from:32,to:35})
})

test('ambiguous projections and code blocks defer to source rather than jumping elsewhere',()=>{
  const text='~~~js\nneedle\n~~~\n\nneedle'
  const segments=[{value:'needle',pos:1,code:true},{value:'needle',pos:9}]
  assert.equal(visual(text,segments,'needle',2),null)
  assert.deepEqual(visual(text,segments,'needle',5),{from:9,to:15})
  assert.equal(visual('needle\n\nneedle',segments,'needle',1),null)
  assert.equal(visual('**needle**',segments,'**',1),null)
})
