import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlot,parseExpression,evaluateExpression,sampleCurve} from '../src/plot-model.mjs'
import {shouldUseLightEditor,shouldDeferPreview} from '../src/large-editor.mjs'

test('5 MiB is inclusive in ordinary mode and only UTF-8 note bytes decide large mode',()=>{
  const edge=5*1024*1024
  assert.equal(shouldUseLightEditor('a'.repeat(edge)),false)
  assert.equal(shouldUseLightEditor('a'.repeat(edge+1)),true)
  const cjk='中'.repeat(Math.floor(edge/3))
  assert.equal(shouldUseLightEditor(cjk),false)
  assert.equal(shouldUseLightEditor(cjk+'中'),true)
  assert.equal(shouldUseLightEditor('x\n'.repeat(6500)+'$'.repeat(810)),false)
  assert.equal(shouldDeferPreview('x\n'.repeat(6500)),true)
})
test('arithmetic grammar has correct precedence and excludes object access and scripts',()=>{
  const calc=(expr,x)=>evaluateExpression(parseExpression(expr),x)
  assert.equal(calc('-x^2 + 2^-2',2),-3.75)
  assert.equal(calc('2^3^2',0),512)
  assert.equal(calc('sqrt(abs(x))+cos(pi)',-4),1)
  assert.equal(calc('log(100)',0),2)
  for(const bad of ['window.alert(1)','x=2','globalThis','constructor(x)','x;2','2x','x/**/2','1e999','sqrt()','x'.repeat(2000)])assert.throws(()=>parseExpression(bad),bad)
})
test('plot blocks accept two axes, at most three explicit curves, and produce precise line errors',()=>{
  const plot=parsePlot('x: [-4, 4]\ny: [-2, 8]\ny = x^2\ny = 2*x+1')
  assert.deepEqual(plot.x,[-4,4]);assert.deepEqual(plot.y,[-2,8]);assert.equal(plot.curves.length,2)
  assert.deepEqual(parsePlot('y = x').x,[-10,10])
  for(const bad of ['x: [0, 0]\ny = x','x: [1, -1]\ny = x','x: [-1,1]\nx: [-1,1]\ny = x','x: [-Infinity,1]\ny = x','y=x\ny=x\ny=x\ny=x','y = <script>','x = 3','y = x\n'+ ' '.repeat(3000)])assert.throws(()=>parsePlot(bad),bad)
  assert.throws(()=>parsePlot('y = x\ny = ???'),/第 2 行/)
})
test('bounded sampling cannot connect across an off-grid pole and does not invent negative sqrt values',()=>{
  const points=(formula,range)=>sampleCurve(parseExpression(formula),range,{steps:150})
  const pole=points('1/(x-0.17)',[-1,1])
  assert.ok(pole.length>=2)
  assert.ok(pole.every(s=>!s.some(p=>p[0]<.17)||!s.some(p=>p[0]>.17)))
  const tan=points('tan(x)',[.9,2.1])
  assert.ok(tan.length>=2)
  assert.ok(tan.every(s=>!s.some(p=>p[0]<Math.PI/2)||!s.some(p=>p[0]>Math.PI/2)))
  const root=points('sqrt(x)',[-1,1])
  assert.ok(root.flat().length>5);assert.ok(root.flat().every(([x])=>x>=0))
  const steep=points('1000*x',[-1,1])
  assert.equal(steep.length,1);assert.equal(steep[0][0][1],-1000);assert.equal(steep[0].at(-1)[1],1000)
})
