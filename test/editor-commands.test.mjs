import test from 'node:test'
import assert from 'node:assert/strict'
import {editorCommands} from '../src/editor-commands.mjs'

const ready={project:true,draft:true,dirty:true,anyDirty:true}
test('buttons and keyboard share busy, composition, open and modal guards',()=>{
  for(const key of ['busy','saving','imagePending','closingRequested','composing','modal']){
    const state=editorCommands({...ready,[key]:true})
    assert.equal(state.blocked,true,key)
    assert.equal(state.canCreate||state.canSave||state.canSaveAll||state.canSwitchMode,false,key)
  }
  for(const key of ['loading','failedOpen']){
    const state=editorCommands({...ready,[key]:true})
    assert.equal(state.blocked,false,'can still navigate to a different note')
    assert.equal(state.canCreate||state.canSave||state.canSaveAll||state.canSwitchMode,false,key)
  }
})
test('a pending visual change enables saving immediately; first note needs no open project',()=>{
  const state=editorCommands({project:true,draft:true,pending:true})
  assert.equal(state.canSave&&state.canSaveAll&&state.canSwitchMode,true)
  const empty=editorCommands({})
  assert.equal(empty.canCreate,true)
  assert.equal(empty.canSave||empty.canSaveAll||empty.canSwitchMode,false)
  const other=editorCommands({project:true,draft:true,anyDirty:true,lightEditor:true})
  assert.equal(other.canSave,false)
  assert.equal(other.canSaveAll,true)
  assert.equal(other.canSwitchMode,false)
})
