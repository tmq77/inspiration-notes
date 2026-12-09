import test from 'node:test'
import assert from 'node:assert/strict'
import {sourceParagraph,sourceStructure,sourceCodeAt} from '../src/paragraph-source.mjs'
import {keyboardCommand} from '../src/editing.mjs'

const applied=(text,edit)=>!edit?text:(edit.changes??[edit]).toReversed().reduce((s,{from,to,insert})=>s.slice(0,from)+insert+s.slice(to),text)
test('Typora heading/LaTeX keys and paragraph insertion keys are recognized',()=>{
  const press=(key,shiftKey=false,code='')=>keyboardCommand({ctrlKey:true,shiftKey,key,code})
  assert.equal(press('=',false,'Equal'),'heading-up')
  assert.equal(press('-',false,'Minus'),'heading-down')
  assert.equal(press('M',true,'KeyM'),'formula-block')
  assert.equal(press('Enter',true),'para-before')
  assert.equal(press('Enter'),'para-after')
})
test('paragraph, relative heading and task state preserve other text',()=>{
  const head='## 二级\n\n原段'
  assert.equal(applied(head,sourceParagraph('heading-up',head,4,4)),'# 二级\n\n原段')
  assert.equal(applied(head,sourceParagraph('heading-down',head,4,4)),'### 二级\n\n原段')
  assert.equal(applied('上一段\n续行\n\n下一段',sourceParagraph('para-after','上一段\n续行\n\n下一段',1,1)),'上一段\n续行\n\n\n\n下一段')
  const tasks='- [ ] 一\n- [x] 二\n普通'
  assert.equal(applied(tasks,sourceParagraph('task-done',tasks,0,16)),'- [x] 一\n- [x] 二\n普通')
  assert.equal(applied(tasks,sourceParagraph('task-todo',tasks,0,16)),'- [ ] 一\n- [ ] 二\n普通')
})
test('nest and lift list items without transforming ordinary text or fenced code',()=>{
  const t='- 甲\n- 乙\n  - 子\n- 丙'
  const nested=applied(t,sourceParagraph('list-indent',t,5,5))
  assert.equal(nested,'- 甲\n  - 乙\n    - 子\n- 丙')
  assert.equal(applied(nested,sourceParagraph('list-outdent',nested,8,8)),t)
  assert.equal(sourceParagraph('list-indent','- 甲',0,0),null)
  assert.equal(sourceParagraph('heading-up','```md\n## 代码\n```',8,8),null)
})
test('multi-location document constructs are unique and valid Markdown',()=>{
  const t='正文[^note-1]\n\n[^note-1]: 已用'
  const f=applied(t,sourceStructure('footnote',t,2,2))
  assert.match(f,/正文\[\^note-2\]\[\^note-1\]/)
  assert.match(f,/\[\^note-2\]:/)
  const r=applied('原有',sourceStructure('reference-link','原有',0,2))
  assert.match(r,/^\[原有\]\[link-1\]/)
  assert.match(r,/\[link-1\]: https:\/\/example.com/)
  assert.match(applied(t,sourceStructure('front-matter',t,2,2)),/^---\ntitle: /)
  assert.equal(sourceStructure('front-matter','---\ntitle: 已有\n---\n正文',5,5),null)
})
test('finds editable fenced code and leaves chart and math special blocks alone',()=>{
  const md='正文\n\n```js\nconst v = 1;\n```\n'
  const found=sourceCodeAt(md,md.indexOf('const'))
  assert.equal(found.language,'js')
  assert.equal(found.body,'const v = 1;')
  assert.equal(sourceCodeAt('```plot\ny = x\n```',9),null)
})

test('Tab in source-mode code honors indent width without turning plain lines into code',async()=>{
  const {sourceCodeIndent}=await import('../src/paragraph-source.mjs')
  const text='正文\n\n```js\nconst n=1;\nreturn n;\n```'
  const from=text.indexOf('const'),to=text.indexOf('\n```',from) 
  const indented=applied(text,sourceCodeIndent(text,from,to,4,false))
  assert.match(indented,/\n {4}const n=1;\n {4}return n;/)
  assert.equal(applied(indented,sourceCodeIndent(indented,from+4,to+8,4,true)),text)
  assert.equal(sourceCodeIndent(text,0,2,4,false),null)
})
