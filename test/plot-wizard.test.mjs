import test from 'node:test'
import assert from 'node:assert/strict'
import {parseExpression,evaluateExpression,parsePlot} from '../src/plot-model.mjs'
import {plotTemplates,getPlotTemplate,defaultWizard,buildWizardPlot,readWizardPlot,getWizardAnchors} from '../src/plot-wizard-model.mjs'

function curves(source){
  return source.split('\n').filter(line=>line.startsWith('y = ')).map(line=>x=>evaluateExpression(parseExpression(line.slice(4)),x))
}

test('twelve templates are split into six common and six more, each with valid bounded plot output',()=>{
  assert.equal(plotTemplates.length,12)
  assert.equal(plotTemplates.filter(t=>t.group==='common').length,6)
  assert.equal(new Set(plotTemplates.map(t=>t.id)).size,12)
  for(const {id} of plotTemplates){
    const raw=buildWizardPlot(defaultWizard(id))
    assert.match(raw,/^# inspiration-wizard: /)
    assert.ok(raw.length<2400)
    assert.ok(readWizardPlot(raw))
    assert.equal(parsePlot(raw).curves.length,curves(raw).length)
  }
})
test('two-point line passes through both points and rejects a vertical line',()=>{
  const state=defaultWizard('line')
  Object.assign(state.params,{x1:2,y1:-5,x2:7,y2:8})
  const [f]=curves(buildWizardPlot(state))
  assert.equal(f(2),-5)
  assert.equal(f(7),8)
  state.params.x2=2
  assert.throws(()=>buildWizardPlot(state),/竖直/)
})
test('parabola and exponential templates preserve the user-facing controls',()=>{
  const p=defaultWizard('parabola')
  Object.assign(p.params,{h:2,k:3,direction:'down',width:.75})
  const [f]=curves(buildWizardPlot(p))
  assert.equal(f(2),3)
  assert.equal(f(3),2.25)
  const e=defaultWizard('exponential')
  Object.assign(e.params,{start:80,rate:-25})
  const [g]=curves(buildWizardPlot(e))
  assert.equal(g(0),80)
  assert.equal(g(1),60)
  e.params.rate=-100
  assert.throws(()=>buildWizardPlot(e),/大于 -100/)
})
test('comparison contains two independently editable lines and preserves manual axes',()=>{
  const state=defaultWizard('comparison')
  Object.assign(state.params,{a0:2,aStep:3,b0:8,bStep:-2})
  state.axes={x:[-3,9],y:[-7,25]}
  const raw=buildWizardPlot(state)
  const [a,b]=curves(raw)
  assert.equal(a(3),11)
  assert.equal(b(3),2)
  assert.match(raw,/x: \[-3, 9\]\ny: \[-7, 25\]/)
  assert.deepEqual(readWizardPlot(raw),state)
})
test('custom, malformed, or source-edited plots stay in raw edit mode',()=>{
  assert.equal(readWizardPlot('y = x+3'),null)
  const raw=buildWizardPlot(defaultWizard('line'))
  assert.equal(readWizardPlot(raw.replace(/y = .+$/m,'y = x+3')),null)
  assert.equal(readWizardPlot('# inspiration-wizard: {"v":8}\ny = x'),null)
  assert.equal(readWizardPlot('# inspiration-wizard: '+ ' '.repeat(2500)+'\ny = x'),null)
  assert.equal(readWizardPlot(raw.replaceAll('\n','\r\n')+'\r\n')?.id,'line')
})
test('finite coordinates and proper domains are enforced before graphing',()=>{
  assert.equal(getPlotTemplate('bogus'),null)
  const s=defaultWizard('log')
  s.params.base=1
  assert.throws(()=>buildWizardPlot(s),/底数/)
  const q=defaultWizard('sine')
  q.params.period=''
  assert.throws(()=>buildWizardPlot(q),/周期/)
  q.params.period=3
  q.axes.x=[1,1]
  assert.throws(()=>buildWizardPlot(q),/范围/)
})


test('automatic axes include distant template anchors without rewriting the manual range',()=>{
  const state=defaultWizard('parabola')
  Object.assign(state.params,{h:20,k:30})
  state.axes={x:[-4,4],y:[-10,10]}
  const raw=buildWizardPlot(state)
  assert.match(raw,/x: \[-4, 4\]/)
  const fitted=getWizardAnchors(raw)
  assert.deepEqual(fitted.x,[20])
  assert.ok(fitted.suggested.x[0]<20&&fitted.suggested.x[1]>20)
  assert.ok(fitted.suggested.y[0]<30&&fitted.suggested.y[1]>30)
})
