const tools=Object.freeze([
  ['open-single','打开单篇 Markdown…'],
  ['quick-open','快速打开笔记…'],
  ['new-note','新建笔记…'],
  ['new-folder','新建文件夹…'],
  ['from-template','从模板新建…'],
  ['batch-intake','收录外部 Markdown…'],
  ['project-tags','项目标签…'],
  null,
  ['table-converter','表格转换器'],
  ['screenshot-annotator','截图标注']
])
const toolIds=Object.freeze(tools.filter(Boolean).map(([id])=>id))
const ids=new Set(toolIds)

function createNativeToolsMenu({Menu,getWindow,canDispatch,platform=process.platform}){
  let available=new Set()
  const submenu=tools.map(tool=>{
    if(!tool)return {type:'separator'}
    const [id,label]=tool
    return {id:'tool-'+id,label,enabled:false,click:(_item,browserWindow)=>{
      const current=getWindow()
      if(!available.has(id)||!current||current.isDestroyed()||
        (browserWindow&&browserWindow!==current)||!canDispatch(current))return
      current.webContents.send('notes:native-tool',id)
    }}
  })
  const template=platform==='darwin'?[{role:'appMenu'},{role:'editMenu'},{label:'工具',submenu},{role:'windowMenu'}]:[{label:'工具',submenu}]
  const menu=Menu.buildFromTemplate(template)
  Menu.setApplicationMenu(menu)
  function setAvailable(payload){
    if(!Array.isArray(payload)||payload.length>toolIds.length||!payload.every(id=>ids.has(id)))return false
    const next=new Set(payload)
    for(const id of toolIds)if(available.has(id)!==next.has(id))menu.getMenuItemById('tool-'+id).enabled=next.has(id)
    available=next
    return true
  }
  return {setAvailable,reset:()=>setAvailable([])}
}
module.exports={createNativeToolsMenu,toolIds}
