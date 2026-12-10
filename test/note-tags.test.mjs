import test from 'node:test'
import assert from 'node:assert/strict'
import {readNoteTags, writeNoteTags, normalizeNoteTag, filterTaggedNotes} from '../src/note-tags-model.mjs'

test('adds metadata to untagged file without changing original bytes', () => {
  const original = '\uFEFF# Title\r\n\r\nbody with  space  \r\n'
  const edited = writeNoteTags(original, [' 阅读 ', 'planning', 'PLANNING'])
  assert.equal(edited, '\uFEFF---\r\ntags: ["阅读", "planning"]\r\n---\r\n' + original.slice(1))
  assert.deepEqual(readNoteTags(edited).tags, ['阅读', 'planning'])
})
test('retains unrelated YAML, comments, newline styles and body bytes', () => {
  const original = '---\r\ntitle: "Use: # marks" \r\ntags: # label\r\n  # comment\r\n  - 写作 # old\r\n  - "next: plan"\r\nsummary: |\r\n  white  \r\n---\r\n# untouched\r\n'
  const edited = writeNoteTags(original, ['new'])
  assert.equal(edited, '---\r\ntitle: "Use: # marks" \r\ntags: ["new"] # label\r\n  # comment\r\n  # old\r\nsummary: |\r\n  white  \r\n---\r\n# untouched\r\n')
  assert.deepEqual(readNoteTags(edited).tags, ['new'])
})
test('supports flow and indentless block string sequences, but unsafe formats never rewritten', () => {
  for(const data of ['tags: [foo, "a # b", \'x, y\']','tags:\n- foo\n- "a # b"\n- \'x, y\'']) {
    assert.deepEqual(readNoteTags('---\n'+data+'\n---\nbody').tags, ['foo','a # b','x, y'])
  }
  for(const data of ['tags: []\ntags: []','tags: true','tags: [true]','tags: &all [foo]\nother: *all','tags: [foo,\n bar]','[a, b]','tags: [','foo: hello: world','__proto__: {}','x: 1\n<<: {tags: [x]}']) {
    const note = '---\n'+data+'\n---\nbody'
    assert.equal(readNoteTags(note).error?.length > 0,true,data)
    assert.throws(() => writeNoteTags(note, ['new']),undefined,data)
  }
  assert.equal(writeNoteTags('---\n"tags" : [foo]\n---\nbody',['new']),'---\n"tags" : ["new"]\n---\nbody')
  assert.throws(() => writeNoteTags('---\ntitle: unclosed\n# text', ['new']))
  assert.throws(() => writeNoteTags('---\ntitle: too long\n'+'a'.repeat(17000)+'\n---\nbody', ['new']))
})
test('no-op does not reformat and EOF marker stays at EOF', () => {
  const note = '---\ntags: [ test ]\n---'
  assert.equal(writeNoteTags(note, ['test']),note)
  assert.equal(writeNoteTags(note, []),'---\ntags: []\n---')
  assert.equal(writeNoteTags('plain\n', []),'plain\n')
  assert.equal(writeNoteTags('---\ntitle: example\n...\nbody', ['new']),'---\ntitle: example\ntags: ["new"]\n...\nbody')
})
test('lookup matches normalized tag strings only and combines filters with and semantics', () => {
  assert.equal(normalizeNoteTag('  ＤＥＳＩＧＮ  '),'design')
  const data = [{rel:'design.md',tags:['Other']},{rel:'a.md',tags:['Ｄｅｓｉｇｎ','Read']},{rel:'read.md',tags:['design']}]
  assert.deepEqual(filterTaggedNotes(data, ['DESIGN','read']).map(x=>x.rel), ['a.md'])
})
