import {test} from 'node:test'
import assert from 'node:assert/strict'
import {exportAppearance,exportFonts} from '../src/export-appearance.mjs'

const prefs={style:'sketch',current:{seed:'#22654D'},typography:{font:'song',size:20,lineHeight:1.9}}
test('styled export resolves the committed colours, paper and role fonts',()=>{
  const {vars,type}=exportAppearance(prefs)
  assert.equal(type.heading,'wenkai')
  assert.equal(type.font,'song')
  assert.match(vars,/--accent:#22654D/)
  assert.match(vars,/--note-size:20px;--note-leading:1\.9/)
  assert.match(exportAppearance(prefs,'dark').vars,/--paper:#22242a;--ink:#f3f5f8/)
  const invalid='</style><img src=x>'
  const safe=exportAppearance({style:invalid,typography:{font:invalid},current:{seed:invalid}})
  assert.equal(safe.style,'classic')
  assert.ok(!safe.vars.includes(invalid))
})
test('font plan deduplicates families and characters, including generated punctuation',()=>{
  const root={textContent:'小溪小溪🌿🌿',querySelector:selector=>selector.includes('blockquote')}
  const plan=exportFonts(root,exportAppearance(prefs))
  assert.deepEqual(plan.families,['Inspiration Song','Inspiration WenKai'])
  assert.ok(plan.text.endsWith('小溪🌿'))
  assert.ok(plan.text.includes('0123456789.'))
  root.querySelector=()=>true
  assert.ok(exportFonts(root,exportAppearance(prefs)).families.includes('Inspiration Mono'))
  root.querySelector=()=>false
  assert.equal(exportFonts(root,exportAppearance({...prefs,typography:{font:'system',heading:'system'}})),null)
})
