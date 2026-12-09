import {test} from 'node:test'
import assert from 'node:assert/strict'
import {imageAltSize, imageSizeToken, imageSizeChange, imageSourceEntries} from '../src/image-sizing-model.mjs'
import MarkdownIt from 'markdown-it'

const parser=new MarkdownIt()
const patch=(text,change)=>text.slice(0,change.from)+change.insert+text.slice(change.to)
test('interprets only numeric Milkdown suffixes and keeps meaningful ALT',()=>{
  assert.deepEqual(imageAltSize('热气球|0.50'),{alt:'热气球',size:50})
  assert.deepEqual(imageAltSize('0.25'),{alt:'',size:25})
  assert.deepEqual(imageAltSize('图|0.01'),{alt:'图',size:10})
  assert.deepEqual(imageAltSize('图|1.40'),{alt:'图',size:100})
  assert.deepEqual(imageAltSize('图|80%'),{alt:'图|80%',size:100})
  assert.deepEqual(imageAltSize('图|0.00'),{alt:'图|0.00',size:100})
})
test('targets a single repeated image occurrence and preserves title, line endings and untouched bytes',()=>{
  const md='> ![同图](a.png "keep")\r\n\r\n- ![同图](<a.png> \'keep me\')\r\n'
  const img=imageSourceEntries(md)[1]
  const resized=patch(md,imageSizeChange(md,img,50))
  assert.equal(resized,'> ![同图](a.png "keep")\r\n\r\n- ![同图|0.50](<a.png> \'keep me\')\r\n')
  assert.equal(patch(resized,imageSizeChange(resized,imageSourceEntries(resized)[1],100)),md)
})
test('recognizes GFM table images but not code or escaped image syntax',()=>{
  const md='| a |\n| - |\n| ![a](x) |\n\n`![b](y)`\n\n\\![c](z)'
  assert.equal(imageSourceEntries(md).length,1)
  const resized=patch(md,imageSizeChange(md,imageSourceEntries(md)[0],70))
  assert.equal(resized,'| a |\n| - |\n| ![a\\|0.70](x) |\n\n`![b](y)`\n\n\\![c](z)')
  assert.equal(imageSourceEntries(resized)[0].alt,'a')
})
test('retains shortcut and collapsed links by writing an explicit reference label',()=>{
  for(const label of ['![cat]','![cat][]','![cat][cat]']){
    const md=label+'\n\n[cat]: a.png "caption"\n'
    assert.equal(patch(md,imageSizeChange(md,imageSourceEntries(md)[0],25)),'![cat|0.25][cat]\n\n[cat]: a.png "caption"\n')
  }
})
test('serializes an empty ALT without writing visible fallback metadata',()=>{
  const md='![](a)'
  const resized=patch(md,imageSizeChange(md,imageSourceEntries(md)[0],75))
  assert.equal(resized,'![0.75](a)')
  assert.equal(patch(resized,imageSizeChange(resized,imageSourceEntries(resized)[0],100)),md)
})
test('image renderer drops marker from accessibility text, leaving safe size data only',()=>{
  const tok=parser.parseInline('![**note**|0.50](a "test")',{})[0].children[0]
  imageSizeToken(tok)
  assert.equal(tok.attrGet('data-note-image-width'),'50')
  assert.equal(parser.renderer.renderInlineAsText(tok.children,parser.options,{}),'note')
  assert.equal(tok.attrGet('title'),'test')
})
test('replacing an existing ratio preserves an escaped trailing backslash in ALT',()=>{
  const md=String.raw`![图\\|0.50](a)`
  assert.equal(imageSourceEntries(md)[0].alt,'图\\')
  const resized=patch(md,imageSizeChange(md,imageSourceEntries(md)[0],75))
  assert.equal(resized,String.raw`![图\\|0.75](a)`)
})
