import test from 'node:test'
import assert from 'node:assert/strict'
import {normalizeArea,readRasterSize,validateRasterSize,frameFor,cropArea} from '../src/screenshot-annotator-model.mjs'

test('boxes use integer source pixels regardless of drag direction and clamp to the view',()=>{
  assert.deepEqual(normalizeArea(80,82,-12,10,{x:10,y:10,w:65,h:60}),{x:10,y:10,w:65,h:60})
  assert.equal(normalizeArea(10,10,10,10,{x:0,y:0,w:20,h:20}),null)
})
test('crop mapping translates coordinates into image space and preserves the previous view on undo',()=>{
  const original={x:0,y:0,w:100,h:80}
  const one={type:'crop',rect:{x:20,y:10,w:40,h:45}}
  const two={type:'crop',rect:{x:30,y:20,w:10,h:10}}
  assert.deepEqual(cropArea(original,[one,two]),two.rect)
  assert.deepEqual(cropArea(original,[one]),one.rect)
  assert.deepEqual(frameFor(400,450,one.rect,0.5,0.6),{x:40,y:37})
})
test('screenshot header dimensions and caps are checked before requesting a browser decode',()=>{
  const bytes=Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,50,0,0,0,30])
  assert.deepEqual(readRasterSize(bytes),{width:50,height:30,type:'image/png'})
  assert.throws(()=>validateRasterSize({width:6000,height:6000}),/过大/)
  assert.throws(()=>readRasterSize(bytes.slice(0,19)),/PNG.*JPEG/)
})
