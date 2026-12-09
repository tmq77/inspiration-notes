import test from 'node:test'
import assert from 'node:assert/strict'
import {parsePlot} from '../src/plot-model.mjs'
import {fitPlotRange} from '../src/plot-fit.mjs'
test('fit covers the vertex and expands constant curves without changing saved axes',()=>{
  const input=parsePlot('x: [15,25]\ny: [-10,10]\ny = -(x-20)^2+30')
  const fit=fitPlotRange(input,input.x)
  assert.ok(fit[0]<5&&fit[1]>30)
  assert.deepEqual(input.y,[-10,10])
  const flat=fitPlotRange(parsePlot('y = 200'),[-10,10])
  assert.ok(flat[0]<200&&flat[1]>200)
})
test('fit rejects pole outliers and falls back to axis bounds when no values are valid',()=>{
  const reciprocal=parsePlot('y = 1/(x-0.17)')
  const fit=fitPlotRange(reciprocal,[-1,1])
  assert.ok(fit[0]<-1&&fit[1]>1)
  assert.ok(fit[0]>-20&&fit[1]<20)
  assert.equal(fitPlotRange(parsePlot('y = sqrt(x)'),[-5,-1]),null)
})

test('optional curve captions survive a source round trip without changing expressions',async()=>{
  const {stripPlotLabels,withPlotLabels}=await import('../src/plot-model.mjs')
  const source='y = x\ny = 2*x'
  const named=withPlotLabels(source,['方案 A','方案 B'])
  assert.equal(stripPlotLabels(named),source)
  assert.deepEqual(parsePlot(named).curves.map(c=>[c.label,c.caption]),[['x','方案 A'],['2*x','方案 B']])
  assert.throws(()=>parsePlot('y = 3\n# inspiration-labels: ["a","b","c","d"]'),/曲线名称/)
})
