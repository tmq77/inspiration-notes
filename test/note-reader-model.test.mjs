import test from 'node:test'
import assert from 'node:assert/strict'
import {maxReaderCharacters,readerPage,chooseReadingTarget} from '../src/note-reader-model.mjs'
test('bounded reader pages round trip giant documents and never split emoji',()=>{
  const text='前'.repeat(maxReaderCharacters-1)+'😀 后面\n\n'+('单行'.repeat(22000)+'\n\n').repeat(4)
  const parts=[]
  for(let pos=0;pos<text.length;){
    const part=readerPage(text,pos)
    assert.ok(part.text.length>0&&part.text.length<=maxReaderCharacters)
    assert.doesNotMatch(part.text,/^[\udc00-\udfff]|[\ud800-\udbff]$/)
    parts.push(part.text);pos=part.end
  }
  assert.equal(parts.join(''),text)
  assert.deepEqual(readerPage('# 短文\n'),{text:'# 短文\n',start:0,end:5})
})
test('same-named fixed anchor cannot silently pick another occurrence',()=>{
  const head={id:'heading-one',dataset:{noteHeading:'heading-one'},classList:{contains:()=>false}}
  const anchor={id:'section-aabbcc',dataset:{},classList:{contains:()=>true},nextElementSibling:head}
  assert.equal(chooseReadingTarget([anchor,head],'section-aabbcc'),head)
  assert.equal(chooseReadingTarget([anchor,{...anchor},head],'section-aabbcc'),null)
  assert.equal(chooseReadingTarget([head],'heading-one'),head)
  const ordinary={...head,id:'section-example'}
  assert.equal(chooseReadingTarget([ordinary],'section-example'),ordinary)
})
