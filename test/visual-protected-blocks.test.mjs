import test from 'node:test'
import assert from 'node:assert/strict'
import {visualProtectedPlan,inflateProtectedVisual} from '../src/visual-protected-blocks.mjs'

const note='# 示例\n\n| 地址 | 备注 |\n| --- | --- |\n| 192.0.2.1 | 可编辑 |\n\n[参考][link]\n\n[link]: https://example.test "原始标题"\n\n<div>原样保留</div>\n\n```yaml\nlevel: demo\n```\n'
test('unsupported parts are isolated without changing original Markdown or editable table',()=>{
  const plan=visualProtectedPlan(note,'example123')
  assert.equal(plan.blocks.length,3)
  assert.match(plan.text,/\| 192\.0\.2\.1 \| 可编辑 \|/)
  assert.match(plan.text,/```yaml\nlevel: demo/)
  assert.equal(inflateProtectedVisual(plan.text,plan),note)
  assert.equal(inflateProtectedVisual(plan.text.replace('可编辑','已修改'),plan),note.replace('可编辑','已修改'))
})
test('saving fails closed if a protected block is deleted, duplicated or moved',()=>{
  const p=visualProtectedPlan(note,'example123')
  const markers=[...p.text.matchAll(/```inspiration-guard-example123\n\d+\n```/g)].map(m=>m[0])
  assert.throws(()=>inflateProtectedVisual(p.text.replace(markers[0],''),p),/保留/)
  assert.throws(()=>inflateProtectedVisual(p.text+'\n'+markers[0],p),/保留/)
  const switched=p.text.replace(markers[0],'temporary-marker').replace(markers[1],markers[0]).replace('temporary-marker',markers[1])
  assert.throws(()=>inflateProtectedVisual(switched,p),/保留/)
})
test('a parser-specific incompatible block can be isolated without disabling other blocks',()=>{
  const note='## 可以编辑\n\n| A | B |\n| --- | --- |\n| test | &nbsp; |\n\n尾段。\n'
  const p=visualProtectedPlan(note,'debug',source=>!source.includes('&nbsp;'))
  assert.equal(p.blocks.length,1);assert.match(p.text,/## 可以编辑/);assert.match(p.text,/尾段/)
  assert.equal(inflateProtectedVisual(p.text,p),note)
})
