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
  ['screenshot-annotator','截图标注'],
  null,
  ['usage-guide','使用指南　F1']
])
const toolIds=Object.freeze(tools.filter(Boolean).map(([id])=>id))
const ids=new Set(toolIds)
const captionHeight=40
function toolsCaptionOptions(platform=process.platform){
  return platform==='win32'?
    {titleBarStyle:'hidden',titleBarOverlay:{height:captionHeight,color:'#00000000',symbolColor:'#000000'}}:{}
}

function createNativeToolsMenu({Menu,getWindow,canDispatch,platform=process.platform}){
  let available=new Set()
  let activePopup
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
  const inCaption=platform==='win32'
  const menu=Menu.buildFromTemplate(inCaption?submenu:platform==='darwin'?
    [{role:'appMenu'},{role:'editMenu'},{label:'工具',submenu},{role:'windowMenu'}]:[{label:'工具',submenu}])
  Menu.setApplicationMenu(inCaption?null:menu)
  function setAvailable(payload){
    if(!Array.isArray(payload)||payload.length>toolIds.length||!payload.every(id=>ids.has(id)))return false
    const next=new Set(payload)
    for(const id of toolIds)if(available.has(id)!==next.has(id))menu.getMenuItemById('tool-'+id).enabled=next.has(id)
    available=next
    if(!available.size&&activePopup){
      const {window,finish}=activePopup
      try{if(!window.isDestroyed())menu.closePopup(window)}finally{finish()}
    }
    return true
  }
  function popup(anchor){
    const window=getWindow()
    if(!inCaption||activePopup||!available.size||!window||window.isDestroyed()||!canDispatch(window))return false
    if(!Number.isFinite(anchor?.x)||!Number.isFinite(anchor?.y)||anchor.x<0||anchor.y<0||anchor.y>captionHeight+14)return false
    const zoom=window.webContents.getZoomFactor()
    const x=Math.round(anchor.x*zoom),y=Math.round(anchor.y*zoom)
    const {width,height}=window.getContentBounds()
    if(x>=width||y>=height)return false
    return new Promise((resolve,reject)=>{
      const entry={window,finish(){
        if(activePopup===entry)activePopup=null
        resolve(true)
      }}
      activePopup=entry
      try{menu.popup({window,x,y,callback:entry.finish})}
      catch(error){if(activePopup===entry)activePopup=null;reject(error)}
    })
  }
  return {setAvailable,popup,reset:()=>setAvailable([])}
}
module.exports={createNativeToolsMenu,toolIds,toolsCaptionOptions}
