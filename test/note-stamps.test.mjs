import test from 'node:test'
import assert from 'node:assert/strict'
import { stampDesigns,normalizeStampColor,stampSvg } from '../src/note-stamps-model.mjs'

test('six individually designed offline seals produce fixed-size portable artwork',()=>{
  assert.deepEqual(stampDesigns.map(d=>d.label),['今日','完成','待整理','灵感','重点','值得记'])
  const paths=new Set()
  for(const d of stampDesigns){
    const svg=stampSvg(d.id,'#719ACC')
    assert.match(svg,/^<svg[^>]+width="216"[^>]+height="94"/)
    assert.match(svg,/stroke="#719ACC"/)
    assert.ok(svg.includes('>'+d.label+'</text>'))
    assert.doesNotMatch(svg,/<(?:script|foreignObject)|\b(?:href|src)=|url\(/i)
    paths.add(svg.match(/<path[^>]+>/g).join(''))
  }
  assert.equal(paths.size,6)
})
test('seal color is strict and does not let arbitrary markup into the image',()=>{
  assert.equal(normalizeStampColor(' #aB17Ef '),'#AB17EF')
  for(const color of ['red','#abc','<svg>','#BA1234" onload="evil()','#abcd0011',undefined])assert.equal(normalizeStampColor(color),null)
  assert.throws(()=>stampSvg('today','red'),/颜色/)
  assert.throws(()=>stampSvg('toString','#AA0000'),/款式/)
})
