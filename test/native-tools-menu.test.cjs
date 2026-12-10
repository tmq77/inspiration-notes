const test=require('node:test')
const {strict:assert}=require('node:assert')
const {createNativeToolsMenu,toolIds}=require('../src/native-tools-menu.cjs')
function environment(){
  const calls=[],target={isDestroyed:()=>false,webContents:{send:(...args)=>calls.push(args)}}
  let menu
  const Menu={
    buildFromTemplate:template=>{
      const commands=template.find(x=>x.label==='工具').submenu
      return {template,getMenuItemById:id=>commands.find(item=>item.id===id)}
    },
    setApplicationMenu:value=>{menu=value}
  }
  const tools=createNativeToolsMenu({Menu,getWindow:()=>target,canDispatch:()=>true,platform:'win32'})
  return {calls,target,menu,tools}
}
test('Electron application Tools menu uses fixed commands, not DOM selectors',()=>{
  const {target,menu,tools,calls}=environment()
  assert.deepEqual(menu.template.map(item=>item.label),['工具'])
  assert.equal(menu.getMenuItemById('tool-open-single').enabled,false)
  assert.equal(tools.setAvailable(['open-single','batch-intake']),true)
  for(const key of ['open-single','batch-intake','new-note'])menu.getMenuItemById('tool-'+key).click(null,target)
  assert.deepEqual(calls,[['notes:native-tool','open-single'],['notes:native-tool','batch-intake']])
  assert.equal(toolIds.length,9)
})
test('unknown and cross-window commands cannot run; resetting disables old window actions',()=>{
  const {target,menu,tools,calls}=environment()
  assert.equal(tools.setAvailable(['batch-intake','secret']),false)
  assert.equal(menu.getMenuItemById('tool-batch-intake').enabled,false)
  assert.equal(tools.setAvailable(['new-note']),true)
  menu.getMenuItemById('tool-new-note').click(null,{})
  tools.reset()
  menu.getMenuItemById('tool-new-note').click(null,target)
  assert.deepEqual(calls,[])
})
