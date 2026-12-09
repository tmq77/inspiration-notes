const fs=require('node:fs/promises')
const path=require('node:path')
const os=require('node:os')
const {pathToFileURL}=require('node:url')
const {BrowserWindow,session}=require('electron')
const allowed=new Set()
let isolated
function printerSession(){
  if(!isolated){
    isolated=session.fromPartition('inspiration-print',{cache:false})
    isolated.setPermissionRequestHandler((_contents,_permission,callback)=>callback(false))
    isolated.webRequest.onBeforeRequest({urls:['<all_urls>']},(details,callback)=>{
      callback({cancel:!allowed.has(details.url)&&!details.url.startsWith('data:')})
    })
  }
  return isolated
}
function deadline(promise,millis=45000){
  let timer
  return Promise.race([promise,new Promise((_resolve,reject)=>{
    timer=setTimeout(()=>reject(Object.assign(new Error('PDF 排版超时，未导出文件。'),{code:'LIMIT'})),millis)
  })]).finally(()=>clearTimeout(timer))
}
async function printNote(html){
  const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'inspiration-print-'))
  const file=path.join(tmp,'note.html'),url=pathToFileURL(file).href
  let win
  try{
    await fs.writeFile(file,html,{encoding:'utf8',flag:'wx',mode:0o600})
    allowed.add(url)
    win=new BrowserWindow({show:false,width:1000,height:1250,webPreferences:{
      session:printerSession(),sandbox:true,javascript:false,contextIsolation:true,nodeIntegration:false,webSecurity:true,backgroundThrottling:false
    }})
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',e=>e.preventDefault())
    win.webContents.on('will-attach-webview',e=>e.preventDefault())
    // loadFile resolves after the embedded images are loaded. The export has no remote fonts or workers.
    await deadline(win.loadFile(file))
    return await deadline(win.webContents.printToPDF({pageSize:'A4',preferCSSPageSize:true,printBackground:true}))
  }finally{
    allowed.delete(url)
    if(win&&!win.isDestroyed())win.destroy()
    await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{})
  }
}
module.exports={printNote}
