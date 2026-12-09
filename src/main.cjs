const { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { Workspace } = require('./workspace.cjs')
const dist = path.join(__dirname,'../dist')
const trusted = 'inspiration://notes/index.html'
protocol.registerSchemesAsPrivileged([{scheme:'inspiration',privileges:{standard:true,secure:true,supportFetchAPI:true}}])
function serveLocal() {
  protocol.handle('inspiration',request=>{
    const url=new URL(request.url)
    if(request.method!=='GET'||url.hostname!=='notes'||url.username||url.password||url.port||
      !/^\/(?:index\.html|assets\/[A-Za-z0-9_.-]+)$/.test(url.pathname))return new Response(null,{status:404})
    return net.fetch(pathToFileURL(path.join(dist,url.pathname.slice(1))).href)
  })
}
let win, workspace, dirty=false, confirming=false
const authorized = e => e.sender===win?.webContents && e.senderFrame?.url===trusted && e.senderFrame?.parent===null
function handle(channel, fn) {
  ipcMain.handle('notes:'+channel,async (e,...args)=>{
    if(!authorized(e)) return {ok:false,code:'INVALID',message:'请求不受信任。'}
    try { return {ok:true,value:await fn(...args)} }
    catch(e) {
      const msg={ENOENT:'文件或目录已不存在。',EACCES:'没有访问权限。',EPERM:'操作被系统拒绝，或文件正被占用。',EEXIST:'当前目录已存在同名文件或文件夹。',ENOTDIR:'所选路径不是目录。'}
      return {ok:false,code:e.code,message:msg[e.code]||(['INVALID','LIMIT','ENCODING','CONFLICT','NOREPLACE','IMAGE'].includes(e.code)?e.message:'操作失败，原文件未被替换。')}
    }
  })
}
function makeWindow() {
  dirty=false
  const w=win=new BrowserWindow({title:'灵感',width:1260,height:820,minWidth:760,minHeight:540,backgroundColor:'#f6f8fc',
    autoHideMenuBar:true,webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}})
  w.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  w.webContents.on('will-navigate',e=>e.preventDefault())
  w.webContents.on('will-attach-webview',e=>e.preventDefault())
  w.on('close',e=>{
    if(!dirty)return
    e.preventDefault()
    if(confirming)return
    confirming=true
    void dialog.showMessageBox(w,{type:'warning',message:'还有未保存的改动。确定退出？',buttons:['返回编辑','放弃并退出'],defaultId:0,cancelId:0})
      .then(({response})=>{if(response===1&&!w.isDestroyed()){dirty=false;w.close()}}).finally(()=>{confirming=false})
  })
  w.on('closed',()=>{if(win===w)win=null})
  void w.loadURL(trusted)
}
if(!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}})
  app.whenReady().then(async()=>{
    if(process.platform==='win32')Menu.setApplicationMenu(null)
    serveLocal()
    workspace=new Workspace(path.join(app.getPath('userData'),'projects.json'))
    await workspace.load()
    handle('projects',()=>workspace.projects())
    handle('open',async()=>{
      const picked=await dialog.showOpenDialog(win,{properties:['openDirectory'],title:'打开文件夹作为项目'})
      return picked.canceled?null:workspace.add(picked.filePaths[0])
    })
    for(const method of ['list','mkdir','create','read','save','image','relocate'])handle(method,(...args)=>workspace[method](...args))
    ipcMain.on('notes:dirty',(e,b)=>{if(authorized(e))dirty=b===true})
    makeWindow()
    app.on('activate',()=>{if(!win)makeWindow()})
  }).catch(()=>{dialog.showErrorBox('灵感无法启动','无法读取本地配置。请检查应用数据目录权限。');app.quit()})
  app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
}
