import test from 'node:test'
import assert from 'node:assert/strict'
import {Draft} from '../src/draft.mjs'
import {TabBook} from '../src/tabs.mjs'
import {createEditorSaves} from '../src/editor-saves.mjs'

function setup(){
  const tabs=new TabBook(),active={project:{id:'笔记'},rel:'A.md',canSave:true}
  const changes=new WeakMap(),events=[],writes=[]
  for(const [id,file] of [['笔记','A.md'],['笔记','B.md'],['隔离','A.md']]){
    const draft=new Draft({text:'开始',version:'0',identity:file})
    draft.edit('改动')
    tabs.open(id,file,draft)
  }
  active.draft=tabs.find('笔记','A.md').draft
  const state={flush:()=>true,write:async()=>({version:'1',identity:'新身份'})}
  const saves=createEditorSaves({
    context:()=>active,tabs,externalChanges:changes,flush:()=>state.flush(),
    assets:d=>[...d.images.values()],
    write:async(...args)=>{writes.push(args);return state.write(...args)},
    onSaving:value=>events.push(value),
    onSaved:(_p,tab)=>events.push(tab.rel)
  })
  return {tabs,active,changes,events,writes,state,saves}
}

test('saving is scoped to the active project and captures the whole batch before disk IO',async()=>{
  const {tabs,active,writes,events,state,saves}=setup()
  const b=tabs.find(active.project.id,'B.md').draft
  state.write=async()=>{
    b.edit('写盘期间又编辑了 B')
    return {version:'1',identity:'新身份'}
  }
  const result=await saves.all()
  assert.equal(result.saved.length,2)
  assert.deepEqual(writes.map(args=>args.slice(0,4)),[['笔记','A.md','0','改动'],['笔记','B.md','0','改动']])
  assert.equal(b.base,'改动')
  assert.equal(b.identity,'新身份')
  assert.ok(b.dirty)
  assert.equal(tabs.dirty('隔离').length,1)
  assert.deepEqual(events,[true,'A.md','B.md',false])
})

test('flush precedes dirty checks, failed conversion or stale tabs prevent every write',async()=>{
  const {tabs,state,writes,saves,active}=setup()
  state.flush=()=>false
  assert.equal(await saves.all(),null)
  assert.equal(await saves.current(),null)
  active.draft.edit('开始')
  state.flush=()=>{active.draft.edit('刚刚输入');return true}
  await saves.current()
  assert.equal(writes[0][3],'刚刚输入')
  tabs.close('笔记',tabs.find('笔记','A.md'))
  await saves.current()
  assert.equal(writes.length,1)
})

test('in-flight saves reject duplicate requests and retire only published images',async()=>{
  const {saves,state,active,writes}=setup()
  let release
  state.write=()=>new Promise(resolve=>{release=resolve})
  active.draft.images.set('assets/a.png',{name:'a.png'})
  const pending=saves.current()
  active.draft.edit('未提交的新段')
  active.draft.images.set('assets/b.png',{name:'b.png'})
  assert.equal(await saves.current(),null)
  assert.equal(await saves.all(),null)
  release({version:'2',identity:'after'})
  await pending
  assert.equal(writes.length,1)
  assert.equal(writes[0][5],'A.md')
  assert.deepEqual([...active.draft.images.keys()],['assets/b.png'])
  assert.equal(active.draft.base,'改动')
  assert.equal(active.draft.text,'未提交的新段')
})

test('conflicts do not block independent notes; retry clears the failure only after publishing',async()=>{
  const {active,saves,changes,writes,state}=setup()
  changes.set(active.draft,'replaced')
  const result=await saves.all()
  assert.equal(result.failed[0].code,'CONFLICT')
  assert.equal(writes.length,1)
  assert.equal(writes[0][1],'B.md')
  changes.delete(active.draft)
  state.write=async()=>{throw Error('空间不足')}
  assert.equal((await saves.current()).failed[0].message,'空间不足')
  assert.equal(saves.errorFor(active.draft),'空间不足')
  state.write=async()=>({version:'成功',identity:'new'})
  await saves.current()
  assert.equal(saves.errorFor(active.draft),undefined)
  assert.equal(active.draft.dirty,false)
})
