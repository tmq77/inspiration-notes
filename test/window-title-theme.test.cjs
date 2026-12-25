const test=require('node:test')
const assert=require('node:assert/strict')
const native=()=>require('../src/window-title-theme.cjs')

test('serializes opaque RGB into Win32 COLORREF and selects legible native caption text',()=>{
  const {titleColors}=native()
  assert.deepEqual(titleColors('#125b34'),{caption:0x345b12,text:0xffffff})
  assert.deepEqual(titleColors('#f6F3eD'),{caption:0xedf3f6,text:0x000000})
  for(const value of ['transparent','#123','#1234567a','rgb(0,0,0)','#123456\n',null,{}])assert.equal(titleColors(value),null)
})

function controller({platform='win32',release='10.0.22631'}={}){
  const updates=[]
  let loadCount=0
  let window={closed:false,isDestroyed(){return this.closed}}
  const nativeTheme={inForcedColorsMode:false,shouldUseHighContrastColors:false}
  const {createWindowTitleTheme}=native()
  const theme=createWindowTitleTheme({platform,release,nativeTheme,getWindow:()=>window,loadDwm:()=>{
    loadCount++
    return (target,attribute,color)=>{updates.push({target,attribute,color});return true}
  }})
  return {nativeTheme,updates,theme,window:()=>window,loads:()=>loadCount,reopen:()=>{
    window.closed=true;window={closed:false,isDestroyed(){return this.closed}}
  }}
}

test('does not touch the native caption on macOS, Linux, Windows 10, or unrecognized Windows versions',()=>{
  for(const settings of [{platform:'darwin'},{platform:'linux'},{release:'10.0.19045'},{release:'unknown'}]){
    const tool=controller(settings)
    assert.equal(tool.theme.set('#222222'),false)
    assert.equal(tool.theme.refresh(),false)
    assert.equal(tool.loads(),0)
    assert.deepEqual(tool.updates,[])
  }
})

test('applies each new theme to the current window but does not repaint identical color updates',()=>{
  const tool=controller()
  const first=tool.window()
  assert.equal(tool.theme.set('#222222'),true)
  assert.equal(tool.theme.set('#222222'),true)
  assert.equal(tool.theme.set('#ddefee'),true)
  assert.equal(tool.theme.set('red'),false)
  tool.reopen()
  const next=tool.window()
  assert.equal(tool.theme.set('#DDEFEE'),true)
  assert.deepEqual(tool.updates,[
    {target:first,attribute:35,color:0x222222},{target:first,attribute:36,color:0xffffff},
    {target:first,attribute:35,color:0xeeefdd},{target:first,attribute:36,color:0},
    {target:next,attribute:35,color:0xeeefdd},{target:next,attribute:36,color:0}
  ])
  assert.equal(tool.loads(),1)
})

test('runtime forced colors restores default system caption and keeps theme changes for after accessibility mode',()=>{
  const tool=controller()
  const target=tool.window()
  tool.nativeTheme.inForcedColorsMode=true
  assert.equal(tool.theme.set('#222222'),false)
  assert.equal(tool.loads(),0)
  tool.nativeTheme.inForcedColorsMode=false
  assert.equal(tool.theme.refresh(),true)
  tool.nativeTheme.shouldUseHighContrastColors=true
  assert.equal(tool.theme.refresh(),false)
  assert.equal(tool.theme.set('#ddefee'),false)
  assert.equal(tool.theme.refresh(),false)
  tool.nativeTheme.shouldUseHighContrastColors=false
  assert.equal(tool.theme.refresh(),true)
  assert.deepEqual(tool.updates,[
    {target,attribute:35,color:0x222222},{target,attribute:36,color:0xffffff},
    {target,attribute:35,color:0xffffffff},{target,attribute:36,color:0xffffffff},
    {target,attribute:35,color:0xeeefdd},{target,attribute:36,color:0}
  ])
})

test('DWM failures do not leave a half-themed caption or interrupt the renderer',()=>{
  const writes=[]
  const target={isDestroyed:()=>false}
  const tool=native().createWindowTitleTheme({platform:'win32',release:'10.0.22000',getWindow:()=>target,nativeTheme:{},loadDwm:()=>
    (_target,attr,color)=>{writes.push([attr,color]);return color===0xffffffff||attr===35}
  })
  assert.equal(tool.set('#222222'),false)
  assert.deepEqual(writes,[[35,0x222222],[36,0xffffff],[35,0xffffffff],[36,0xffffffff]])
  const missing=native().createWindowTitleTheme({platform:'win32',release:'10.0.22000',getWindow:()=>target,nativeTheme:{},loadDwm:()=>{throw Error('DLL unavailable')}})
  assert.equal(missing.set('#222222'),false)
})

test('title-bar overlay lets modal shading through and restores transparency after high contrast',()=>{
  const updates=[]
  const window={isDestroyed:()=>false,setTitleBarOverlay:palette=>updates.push(palette)}
  const nativeTheme={shouldUseHighContrastColors:false,inForcedColorsMode:false}
  const theme=native().createWindowTitleTheme({platform:'win32',release:'10.0.19045',overlay:true,
    getWindow:()=>window,nativeTheme,systemPalette:()=>({color:'#FFFFFF',symbolColor:'#000080'}),
    loadDwm:()=>{throw Error('must use the overlay')},
  })
  assert.equal(theme.set('#222222'),true)
  assert.equal(theme.set('#222222'),true)
  assert.equal(theme.set('#272728'),true)
  nativeTheme.inForcedColorsMode=true
  assert.equal(theme.refresh(),true)
  assert.equal(theme.set('#ddefee'),true)
  nativeTheme.inForcedColorsMode=false
  assert.equal(theme.refresh(),true)
  assert.deepEqual(updates,[{color:'#00000000',symbolColor:'#ffffff'},{color:'#FFFFFF',symbolColor:'#000080'},{color:'#00000000',symbolColor:'#000000'}])
})
