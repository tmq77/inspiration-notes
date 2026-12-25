import test from 'node:test'
import assert from 'node:assert/strict'
import { ThemePreference,contrast,defaultTheme,palette,parseSeed,presets,themeStorageKey } from '../src/theme-model.mjs'

test('only a valid six digit hex seed is accepted',()=>{
  assert.equal(parseSeed(' ffff00 '),'#FFFF00')
  assert.equal(parseSeed('#aB0910'),'#AB0910')
  for(const seed of ['red','#abc','#03040','#ab123fg','var(--foo)','rgb(0 0 0)','#000000; color:red',null])assert.equal(parseSeed(seed),null)
})
test('classic keeps surrounding surfaces neutral while the picker changes emphasis',()=>{
  const reference=palette(defaultTheme.seed)
  for(const seed of ['#227357','#A6464A','#FFFF00','#000000','#0000FF']){
    const c=palette(seed)
    for(const role of ['paper','sidebar','strip','source','raised','hover','wash','desk','line','sheet-edge'])
      assert.equal(c[role],reference[role],role)
    for(const role of ['active','accent','focus','badge'])
      assert.notEqual(c[role],reference[role],role)
  }
  for(const role of ['paper','sidebar','strip','desk']){
    const rgb=reference[role].slice(1).match(/../g).map(x=>parseInt(x,16))
    assert.ok(Math.max(...rgb)-Math.min(...rgb)<=6,'neutral surface: '+role)
  }
  assert.deepEqual(palette('bad'),reference)
})
test('sketch uses the selected pencil for every preset and custom colour without tinting the paper',()=>{
  const colors=[...presets.map(p=>p.seed),'#AB336D'].map(seed=>palette(seed,'sketch'))
  for(const key of ['active','hover','badge','accent','focus'])
    assert.equal(new Set(colors.map(c=>c[key])).size,colors.length,key)
  for(const key of ['paper','sidebar','desk','ink'])
    assert.equal(new Set(colors.map(c=>c[key])).size,1,key)
})
test('project paper follows the current palette in both light and dark mode',()=>{
  for(const style of ['classic','soft','sketch']){
    const moss=palette('#22654D',style)
    assert.equal(moss['paper-accent'],moss.accent)
    assert.notEqual(moss['paper-accent-dark'],palette(defaultTheme.seed,style)['paper-accent-dark'])
    for(const seed of [...presets.map(p=>p.seed),'#000000','#FFFFFF','#FFFF00']){
      const colors=palette(seed,style)
      assert.ok(contrast(colors['paper-accent-dark'],'#303338')>=4.5)
      assert.ok(contrast(colors['paper-accent'],'#FFFFFF')>=4.5)
    }
  }
})
test('palette maintains contrast for text and control indicators across presets, extremes and sampled RGB',()=>{
  const sample=[...presets.map(p=>p.seed),'#FFFFFF','#FFFF00','#030303','#000000','#00FF00','#0000FF','#FF0000','#23D5FF','#FF00FF']
  for(const r of [0,48,128,192,255])for(const g of [0,64,160,255])for(const b of [0,110,255])
    sample.push('#'+[r,g,b].map(v=>v.toString(16).padStart(2,'0')).join(''))
  assert.ok(Math.abs(contrast('#FFFFFF','#000000')-21)<.001)
  for(const style of ['classic','sketch'])for(const seed of sample){
    const c=palette(seed,style)
    for(const bg of ['paper','sidebar','strip','active','hover','source','raised','wash','badge','desk'])
      for(const fg of ['ink','muted','accent','focus'])
        assert.ok(contrast(c[fg],c[bg])>=4.5,`${seed}: ${fg} against ${bg}`)
    for(const bg of ['accent','accent-strong'])
      assert.ok(contrast(c['on-accent'],c[bg])>=4.5,`${seed}: on-accent against ${bg}`)
    for(const bg of ['paper','sidebar','raised'])
      assert.ok(contrast(c['control-edge'],c[bg])>=3,`${seed}: control edge against ${bg}`)
  }
})
test('colour preview can be derived independently of persistence, commits reload and reset restores default',()=>{
  const data=new Map(),store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  const prefs=new ThemePreference(store)
  assert.deepEqual(prefs.current,defaultTheme)
  const candidate={id:'custom',seed:'#0000FF'}
  palette(candidate.seed)
  assert.equal(data.size,0)
  prefs.commit(candidate)
  assert.deepEqual(new ThemePreference(store).current,candidate)
  prefs.commit(defaultTheme)
  assert.deepEqual(new ThemePreference(store).current,defaultTheme)
  assert.equal(data.size,1)
})
test('broken storage falls back, a failed write does not change the applied preference',()=>{
  const prefs=new ThemePreference({getItem:()=>'{',setItem:()=>{throw Error('quota')}})
  assert.deepEqual(prefs.current,defaultTheme)
  assert.throws(()=>prefs.commit({id:'custom',seed:'#FFFF00'}),/quota/)
  assert.deepEqual(prefs.current,defaultTheme)
  for(const raw of [{version:2,id:'custom',seed:'#FFFF00'},{version:1,id:'stranger',seed:'#123456'},{version:1,id:'custom',seed:'url(x)'}]){
    assert.deepEqual(new ThemePreference({getItem:k=>k===themeStorageKey?JSON.stringify(raw):null}).current,defaultTheme)
  }
})

test('legacy colour migrates into classic; each style and its last applied palette survive restart',()=>{
  const data=new Map([[themeStorageKey,JSON.stringify({version:1,id:'custom',seed:'#548411'})]])
  const store={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}
  let prefs=new ThemePreference(store)
  assert.equal(prefs.style,'classic')
  assert.deepEqual(prefs.current,{id:'custom',seed:'#548411'})
  assert.deepEqual(prefs.paletteFor('soft'),{id:'mist',seed:'#42668D'})
  prefs.commit({id:'custom',seed:'#CB756C'},undefined,'soft')
  prefs=new ThemePreference(store)
  assert.equal(prefs.style,'soft')
  assert.equal(prefs.current.seed,'#CB756C')
  assert.equal(prefs.paletteFor('classic').seed,'#548411')
  assert.deepEqual(prefs.paletteFor('sketch'),{id:'moss',seed:'#22654D'})
  prefs.commit({id:'custom',seed:'#2D6946'},undefined,'sketch')
  prefs=new ThemePreference(store)
  assert.equal(prefs.style,'sketch')
  assert.equal(prefs.current.seed,'#2D6946')
  prefs.commit(prefs.paletteFor('classic'),undefined,'classic')
  assert.equal(new ThemePreference(store).paletteFor('sketch').seed,'#2D6946')
  assert.equal(new ThemePreference(store).paletteFor('soft').seed,'#CB756C')
  assert.equal(new ThemePreference(store).style,'classic')
  assert.throws(()=>prefs.commit(defaultTheme,undefined,'invalid'),TypeError)
})

test('a sketch palette alone survives switching back to the default style',()=>{
  let saved
  const store={getItem:()=>saved,setItem:(_,value)=>{saved=value}}
  const prefs=new ThemePreference(store)
  prefs.commit({id:'custom',seed:'#307056'},undefined,'sketch')
  prefs.commit(defaultTheme,undefined,'classic')
  assert.equal(new ThemePreference(store).paletteFor('sketch').seed,'#307056')
})

test('soft theme derives surfaces and shadows from the colour while preserving readable labels',()=>{
  const c=palette('#327BC2','soft'),r=palette('#BE3849','soft')
  for(const key of ['paper','sidebar','active','desk','depth-light','depth-dark'])
    assert.notEqual(c[key],r[key],key)
  for(const seed of ['#FFFFFF','#000000','#FFFF00','#800000','#FF00FF','#42668D']){
    const p=palette(seed,'soft')
    for(const surface of ['paper','sidebar','desk','active','wash','strip','hover','source','raised','badge'])
      for(const role of ['ink','muted','accent','focus'])
        assert.ok(contrast(p[role],p[surface])>=4.5,`${seed} ${role} vs ${surface}`)
  }
  assert.notEqual(palette('#42668D','classic').paper,palette('#42668D','soft').paper)
})

test('soft light theme keeps a bright paper, sidebar and desk even with dark accents',()=>{
  for(const seed of ['#42668D','#000000','#321744','#A6464A']){
    const colors=palette(seed,'soft')
    assert.ok(contrast(colors.paper,'#000000')>=19,seed+' paper stays near-white')
    assert.ok(contrast(colors.sidebar,'#000000')>=17.6,seed+' sidebar remains light')
    assert.ok(contrast(colors.desk,'#000000')>=16.8,seed+' desk keeps a light floor')
    assert.ok(contrast(colors.paper,'#000000')>contrast(colors.desk,'#000000'),seed+' keeps desk and paper distinct')
  }
})

test('note suffixes are visible by default and persist only on a successful appearance commit',()=>{
  let saved
  const store={getItem:()=>saved,setItem:(_,value)=>{saved=value}}
  const theme=new ThemePreference(store)
  assert.equal(theme.showExtension,true)
  theme.commit(theme.current,theme.typography,theme.style,{},false)
  const reloaded=new ThemePreference(store)
  assert.equal(reloaded.showExtension,false)
  reloaded.commit(presets[1])
  assert.equal(new ThemePreference(store).showExtension,false)
  store.setItem=()=>{throw Error('full')}
  assert.throws(()=>reloaded.commit(defaultTheme,reloaded.typography,reloaded.style,{},true),/full/)
  assert.equal(reloaded.showExtension,false)
  saved=JSON.stringify({version:1,showExtension:'false'})
  assert.equal(new ThemePreference(store).showExtension,true)
})
