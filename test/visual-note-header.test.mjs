import {strict as assert} from 'node:assert'
import test from 'node:test'
import {separateVisualTags, joinVisualTags} from '../src/visual-note-header.mjs'

test('tagged YAML is withheld from the visual editor and rejoined verbatim',()=>{
  const head='\uFEFF---\r\n# comment\r\ntags: ["123"]  # retain\r\nfamily: "sample"\r\n---\r\n'
  const body='| Test | Remark |\n| --- | --- |\n| mock | safe |\n'
  assert.deepEqual(separateVisualTags(head+body),{header:head,body})
  assert.equal(joinVisualTags(head,body.replace('safe','updated')),head+body.replace('safe','updated'))
})
test('empty tag lists remain editable and metadata-only documents attach a separator on first input',()=>{
  const header="---\ntags: []\n..."
  assert.deepEqual(separateVisualTags(header),{header,body:''})
  assert.equal(joinVisualTags(header,''),header)
  assert.equal(joinVisualTags(header,'# 开始\n'),header+'\n# 开始\n')
})
test('generic and invalid YAML remain subject to the established compatibility guard',()=>{
  for(const text of ['---\nfoo: bar\n---\n# Normal','---\ntags: [\n---\n# Unclosed','# No YAML']){
    assert.deepEqual(separateVisualTags(text),{header:'',body:text})
  }
})
