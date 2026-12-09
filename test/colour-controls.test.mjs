import test from 'node:test'
import assert from 'node:assert/strict'
import { hexToHsl,hslToHex,rangeProgress } from '../src/colour-controls.mjs'
test('known HSL colours convert exactly, preserving endpoints',()=>{
 assert.equal(hslToHex([0,100,50]),'#FF0000')
 assert.equal(hslToHex([120,100,50]),'#00FF00')
 assert.equal(hslToHex([240,100,50]),'#0000FF')
 assert.equal(hslToHex([360,100,50]),'#FF0000')
 assert.equal(hslToHex([170,92,100]),'#FFFFFF')
 assert.deepEqual(hexToHsl('#404040').slice(0,2),[0,0])
})
test('round-trip preserves all 8-bit colour channels across a representative sample',()=>{
 for(const code of ['#FFFFFF','#000000','#FFFF00','#57428E','#427C72','#FAFEF9','#000101','#654321','#A36B42','#FAFE00'])
  assert.equal(hslToHex(hexToHsl(code)),code)
})
test('slider fill is bounded and remains useful for fractional limits',()=>{
 assert.equal(rangeProgress(15,13,26),15.38)
 assert.equal(rangeProgress(1.875,1.55,2.2),50)
 assert.equal(rangeProgress(-1,0,10),0)
 assert.equal(rangeProgress(100,0,10),100)
})
