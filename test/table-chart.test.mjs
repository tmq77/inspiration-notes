import test from 'node:test'
import assert from 'node:assert/strict'
const load=()=>import('../src/table-chart-model.mjs')
const headers=['月份','销售']
const base=[['1 月','120'],['2 月','180']]

test('reads chosen columns and reports missing values without turning them into zero',async()=>{
  const {tableChart}=await load()
  const out=tableChart({headers,rows:[base[0],['缺失',''],['格式有误','120x'],base[1]],kind:'line',category:0,value:1})
  assert.equal(out.ok,true)
  assert.deepEqual(out.points.map(x=>x?.value??null),[120,null,null,180])
  assert.deepEqual(out.invalid,[2,3])
  assert.doesNotMatch(out.svg,/class="chart-line"/)
})
test('bar contains zero in its domain even for a positive-only or negative-only series',async()=>{
  const {tableChart}=await load()
  const positive=tableChart({headers,rows:base,kind:'bar',category:0,value:1})
  const negative=tableChart({headers,rows:[['A','-12'],['B','-18']],kind:'bar',category:0,value:1})
  assert.equal(positive.domain.min,0)
  assert.equal(negative.domain.max,0)
  assert.ok(positive.svg.includes('class="chart-zero"'))
})
test('pie reports actual shares, a sole positive row becomes a full disk, and zero rows have no sectors',async()=>{
  const {tableChart}=await load()
  const basic=tableChart({headers,rows:base,kind:'pie',category:0,value:1})
  assert.deepEqual(basic.points.map(x=>x.share),[.4,.6])
  assert.match(basic.svg,/>40%</)
  const one=tableChart({headers,rows:[['A','4'],['B','0']],kind:'pie',category:0,value:1})
  assert.match(one.svg,/<circle class="chart-slice"/)
  assert.doesNotMatch(one.svg,/<path class="chart-slice"/)
  assert.equal(tableChart({headers,rows:[['A','-1'],['B','2']],kind:'pie',category:0,value:1}).code,'pie-negative')
  assert.equal(tableChart({headers,rows:[['A','0']],kind:'pie',category:0,value:1}).code,'pie-zero')
})
test('chart escapes source markup, and numeric columns must be distinct and consistent with percentages',async()=>{
  const {tableChart}=await load()
  const out=tableChart({headers:['项','<svg onload>'],rows:[['<script>','1,200.5'],['&leak;','900']],kind:'bar',category:0,value:1})
  assert.ok(out.ok)
  assert.equal(out.points[0].value,1200.5)
  assert.doesNotMatch(out.svg,/<script|<svg onload/)
  assert.match(out.svg,/&lt;script&gt;/)
  assert.equal(tableChart({headers,rows:base,kind:'bar',category:1,value:1}).code,'columns')
  assert.equal(tableChart({headers,rows:[['A','23%'],['B','1']],kind:'bar',category:0,value:1}).code,'units')
})
test('limits row count visibly and rejects unrepresentable numbers',async()=>{
  const {tableChart}=await load()
  assert.equal(tableChart({headers,rows:Array.from({length:21},()=>['1','2']),kind:'bar',category:0,value:1}).code,'limit')
  assert.equal(tableChart({headers,rows:[['A','1e309']],kind:'bar',category:0,value:1}).code,'empty')
})
