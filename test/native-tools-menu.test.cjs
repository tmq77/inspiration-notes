const test=require('node:test')
const {strict:assert}=require('node:assert')
const {createNativeToolsMenu,toolIds,toolsCaptionOptions}=require('../src/native-tools-menu.cjs')
function environment(platform='win32'){
  const calls=[],popups=[],target={isDestroyed:()=>false,webContents:{send:(...args)=>calls.push(args),getZoomFactor:()=>1.25},getContentBounds:()=>({width:800,height:600})}
  let appMenu
  const build=template=>({
    items:template.map(item=>item.submenu?{...item,submenu:build(item.submenu)}:item),
    getMenuItemById(id){return this.items.find(item=>item.id===id)||this.items.map(item=>item.submenu?.getMenuItemById(id)).find(Boolean)},
    popup(opts){popups.push({...opts,menu:this})},
    closePopup(){popups.at(-1)?.callback()}
  })
  const Menu={buildFromTemplate:build,setApplicationMenu:value=>{appMenu=value}}
  const tools=createNativeToolsMenu({Menu,getWindow:()=>target,canDispatch:()=>true,platform})
  return {calls,popups,target,appMenu,tools}
}
test('Windows has no application menu row; the Tools button opens an anchored, fixed-command Electron popup',async()=>{
  const {target,appMenu,tools,calls,popups}=environment('win32')
  assert.equal(appMenu,null)
  assert.equal(tools.setAvailable(['open-single','batch-intake']),true)
  const pending=tools.popup({x:75,y:27})
  assert.equal(popups.length,1)
  const {menu,window,x,y,callback}=popups[0]
  assert.equal(window,target)
  assert.equal(x,94)
  assert.equal(y,34)
  assert.equal(menu.getMenuItemById('tool-open-single').enabled,true)
  assert.equal(menu.getMenuItemById('tool-new-note').enabled,false)
  for(const key of ['open-single','batch-intake','new-note'])menu.getMenuItemById('tool-'+key).click(null,target)
  assert.deepEqual(calls,[['notes:native-tool','open-single'],['notes:native-tool','batch-intake']])
  callback()
  assert.equal(await pending,true)
  assert.equal(toolIds.length,10)
  assert.ok(toolIds.includes('usage-guide'))
  target.webContents.getZoomFactor=()=>2
  const zoomed=tools.popup({x:75,y:34})
  assert.equal(popups.at(-1).y,68,'browser zoom must not make the caption unreachable')
  popups.at(-1).callback()
  assert.equal(await zoomed,true)
})
test('invalid anchors and commands are ignored, an already open menu cannot stack, and reset cancels it',async()=>{
  const {target,popups,tools,calls}=environment()
  assert.equal(tools.setAvailable(['batch-intake','secret']),false)
  for(const anchor of [{x:-1,y:32},{x:80,y:Infinity},{x:80,y:350},{x:850,y:32},null])assert.equal(await tools.popup(anchor),false)
  assert.deepEqual(popups,[])
  assert.equal(await tools.popup({x:75,y:27}),false)
  assert.equal(tools.setAvailable(['new-note']),true)
  const pending=tools.popup({x:75,y:27})
  assert.equal(await tools.popup({x:75,y:27}),false)
  const item=popups[0].menu.getMenuItemById('tool-new-note')
  item.click(null,{})
  tools.reset()
  assert.equal(await pending,true)
  item.click(null,target)
  assert.deepEqual(calls,[])
})
test('macOS retains Tools and the standard app, edit, and window menus',async()=>{
  const {appMenu,tools,target,calls}=environment('darwin')
  assert.deepEqual(appMenu.items.map(item=>item.role||item.label),['appMenu','editMenu','工具','windowMenu'])
  assert.equal(await tools.popup({x:75,y:27}),false)
  assert.equal(tools.setAvailable(['open-single']),true)
  appMenu.getMenuItemById('tool-open-single').click(null,target)
  assert.deepEqual(calls,[['notes:native-tool','open-single']])
})
test('the caption occupies one row with native window controls on Windows; Linux retains its Tools menu',async()=>{
  const config=toolsCaptionOptions('win32')
  assert.equal(config.titleBarStyle,'hidden')
  assert.equal(config.titleBarOverlay.height,40)
  assert.equal(config.titleBarOverlay.color,'#00000000')
  assert.notEqual(config.frame,false)
  assert.deepEqual(toolsCaptionOptions('darwin'),{})
  assert.deepEqual(toolsCaptionOptions('linux'),{})
  const {appMenu,tools}=environment('linux')
  assert.equal(appMenu.items[0].label,'工具')
  assert.equal(await tools.popup({x:75,y:27}),false)
})
