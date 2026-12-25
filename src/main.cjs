const {createNativeToolsMenu,toolsCaptionOptions}=require('./native-tools-menu.cjs')
const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, protocol, shell, clipboard, systemPreferences } = require('electron')
const {createLinkAwareMoves}=require('./link-aware-move.cjs')
const {registerNoteShare}=require('./note-share.cjs')
const {createNoteSnapshots}=require('./note-snapshots.cjs')
const {createProjectRelink}=require('./project-relink.cjs')
const path = require('node:path')
const fs = require('node:fs/promises')
const {registerNoteIntake}=require('./note-intake.cjs')
const {registerNoteReader}=require('./note-reader.cjs')
const {registerExternalNoteRefresh}=require('./external-note-refresh.cjs')
const { pathToFileURL } = require('node:url')
const { DraftVault,registerDraftActions } = require('./draft-vault.cjs')
const {registerQuickDrafts}=require('./quick-drafts.cjs')
const { registerNavigationActions } = require('./reveal.cjs')
const { registerNoteTagActions } = require('./note-tags-ipc.cjs')
const {writeRichClipboard}=require('./rich-copy.cjs')
const { Workspace } = require('./workspace.cjs')
const {installNoteWindowGuard}=require('./note-window-guard.cjs')
const {appendNoteToFile}=require('./append-note.cjs')
const {registerNoteProperties}=require('./note-properties.cjs')
const { closeDecision } = require('./window-close.cjs')
const {registerExportActions}=require('./export-actions.cjs')
const {printNote}=require('./print-note.cjs')
const {registerProjectTransfer}=require('./project-transfer-ipc.cjs')
const {registerProjectAppearance}=require('./project-appearance.cjs')
const {registerPortableBookmarks}=require('./portable-bookmarks.cjs')
const {registerNoteCollections}=require('./note-collections.cjs')
const {normalizeWebLink}=require('./project-transfer.cjs')
const {registerCitationActions}=require('./citations-ipc.cjs')
const {launchNoteArgs,createLaunchNotes}=require('./launch-note.cjs')
const {createWindowTitleTheme}=require('./window-title-theme.cjs')
const {revealWorkspace}=require('./startup-window.cjs')
const windowIcon=nativeImage.createFromDataURL(require('./brand-window.cjs'))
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
let win, workspace, vault, nativeTools, closeQuery, closePrompt, closeSeq=0, quitting=false
const captionOptions=toolsCaptionOptions(),captionOverlay=Boolean(captionOptions.titleBarOverlay)
const titleTheme=createWindowTitleTheme({nativeTheme,getWindow:()=>win,overlay:captionOverlay,systemPalette:()=>{
  return {color:systemPreferences.getColor('window'),symbolColor:systemPreferences.getColor('window-text')}
}})
const authorized = e => e.sender===win?.webContents && e.senderFrame?.url===trusted && e.senderFrame?.parent===null
function handle(channel, fn) {
  ipcMain.handle('notes:'+channel,async (e,...args)=>{
    if(!authorized(e)) return {ok:false,code:'INVALID',message:'请求不受信任。'}
    try { return {ok:true,value:await fn(...args)} }
    catch(e) {
      const msg={ENOENT:'文件或目录已不存在。',EACCES:'没有访问权限。',EPERM:'操作被系统拒绝，或文件正被占用。',EEXIST:'当前目录已存在同名文件或文件夹。',ENOTDIR:'所选路径不是目录。'}
      return {ok:false,code:e.code,message:msg[e.code]||(['INVALID','LIMIT','ENCODING','CONFLICT','NOREPLACE','IMAGE','REVEAL','EXISTS','UNSUPPORTED'].includes(e.code)?e.message:'操作失败，原文件未被替换。')}
    }
  })
}
function queryClose(w){
  return new Promise(resolve=>{
    const token=++closeSeq
    const timer=setTimeout(()=>finish(null),10000)
    function finish(state){
      clearTimeout(timer)
      if(closeQuery?.token===token)closeQuery=null
      resolve(state)
    }
    closeQuery={token,finish}
    w.webContents.send('notes:check-close',token)
  })
}
function queryClosePrompt(w,prompt){
  return new Promise(resolve=>{
    if(w.isDestroyed()||w.webContents.isDestroyed())return resolve({response:0})
    const contents=w.webContents,token=++closeSeq
    const cancel=()=>finish(0)
    const timer=setTimeout(cancel,300000)
    function finish(response){
      clearTimeout(timer)
      contents.removeListener('render-process-gone',cancel)
      contents.removeListener('did-start-loading',cancel)
      w.removeListener('closed',cancel)
      if(closePrompt?.token===token)closePrompt=null
      resolve({response})
    }
    contents.once('render-process-gone',cancel)
    contents.once('did-start-loading',cancel)
    w.once('closed',cancel)
    closePrompt={token,finish,count:prompt.actions.length}
    try{contents.send('notes:show-close-prompt',token,prompt)}catch{cancel()}
  })
}
function makeWindow() {
  let confirming=false,allowed=false
  const w=win=new BrowserWindow({show:false,title:'灵感',width:1260,height:820,minWidth:760,minHeight:540,backgroundColor:'#fffefa',icon:windowIcon,
    ...captionOptions,autoHideMenuBar:false,
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true}})
  titleTheme.refresh()
  revealWorkspace(w,ipcMain,authorized)
  nativeTools?.reset()
  w.webContents.on('did-start-loading',()=>{if(win===w)nativeTools?.reset()})
  installNoteWindowGuard(w.webContents)
  w.webContents.on('before-input-event',(_e,input)=>{
    w.webContents.setIgnoreMenuShortcuts(Boolean((input.control||input.meta)&&!input.alt&&(['tab','w',',','p','enter','=','-'].includes(input.key?.toLowerCase())||input.code==='Comma')))
  })
  w.on('close',e=>{
    if(allowed)return
    e.preventDefault()
    if(confirming)return
    confirming=true
    if(w.webContents.isCrashed()){
      void dialog.showMessageBox(w,{type:'warning',message:'编辑界面已停止响应，未保存的改动可能丢失。',buttons:['取消','关闭窗口'],defaultId:0,cancelId:0})
        .then(({response})=>{if(response===1&&!w.isDestroyed()){allowed=true;if(quitting)app.quit();else w.close()}else quitting=false})
        .catch(()=>{quitting=false}).finally(()=>{confirming=false})
      return
    }
    void closeDecision(()=>queryClose(w),(_options,prompt)=>queryClosePrompt(w,prompt),async records=>{
      try{
        for(const r of records)await vault.remove(r.project,r.rel)
        return true
      }catch{
        await queryClosePrompt(w,{kind:'discardFailed',actions:['back']})
        return false
      }
    }).then(ok=>{
      if(ok&&!w.isDestroyed()){allowed=true;if(quitting)app.quit();else w.close()}
      else quitting=false
    }).catch(()=>{quitting=false}).finally(()=>{
      confirming=false
      if(!allowed&&!w.isDestroyed())w.webContents.send('notes:resume-close')
    })
  })
  w.on('closed',()=>{if(win===w){win=null;nativeTools?.reset()}})
  void w.loadURL(trusted)
}
const launchNotes=createLaunchNotes()
const launchFiles=launchNoteArgs(process.argv,{defaultApp:process.defaultApp})
let workspaceReady=false
if(!app.requestSingleInstanceLock({notesLaunchFiles:launchFiles})) app.quit()
else {
  launchNotes.enqueue(launchFiles)
  app.on('second-instance',(_event,_argv,_cwd,data)=>{
    const added=launchNotes.enqueue(data?.notesLaunchFiles)
    if(!win&&workspaceReady&&!quitting)makeWindow()
    if(!win||win.isDestroyed())return
    if(win.isMinimized())win.restore()
    if(win.isVisible())win.focus()
    if(added)win.webContents.send('notes:launch-note-pending')
  })
  app.whenReady().then(async()=>{
    nativeTools=createNativeToolsMenu({
      Menu,getWindow:()=>win,canDispatch:w=>!w.webContents.isDestroyed()&&w.webContents.getURL()===trusted
    })
    handle('setNativeToolsAvailable',commands=>nativeTools.setAvailable(commands))
    handle('openNativeTools',anchor=>nativeTools.popup(anchor))
    handle('setWindowTitleTheme',color=>titleTheme.set(color))
    if(captionOverlay)nativeTheme.on('updated',titleTheme.refresh)
    serveLocal()
    workspace=new Workspace(path.join(app.getPath('userData'),'projects.json'))
    const registryWarning=await workspace.load()
    registerProjectAppearance(handle,{workspace})
    registerPortableBookmarks(handle,{workspace})
    registerNoteCollections(handle,{workspace})
    registerNoteProperties(handle,{workspace})
    handle('appendNote',request=>appendNoteToFile(workspace,request))
    vault=new DraftVault(path.join(app.getPath('userData'),'draft-recovery-v1'),id=>workspace.projects().some(p=>p.id===id))
    registerQuickDrafts(handle,{workspace,dir:path.join(app.getPath('userData'),'quick-drafts-v1')})
    handle('projects',()=>workspace.projects())
    const moves=createLinkAwareMoves(workspace,{drafts:()=>vault.list()})
    handle('moveLinksPreview',r=>moves.preview(r))
    handle('moveLinksCommit',r=>moves.commit(r))
    const snapshots=createNoteSnapshots(workspace)
    for(const [channel,method] of [['snapshotList','list'],['snapshotCreate','create'],['snapshotRead','read'],['snapshotRestore','restore']])
      handle(channel,r=>snapshots[method](r))
    const relink=createProjectRelink(workspace)
    handle('projectRelinkPreview',async id=>{
      const picked=await pickPath({title:'定位项目搬到的新位置',properties:['openDirectory']})
      return picked?relink.preview(id,picked):null
    })
    handle('projectRelinkCommit',(id,token)=>relink.commit(id,token))
    handle('open',async purpose=>{
      const intake=purpose==='intake',firstNote=purpose==='first-note'
      const title=firstNote?'为第一篇笔记选择或新建文件夹':intake?'选择或新建收录目标文件夹':'打开文件夹作为项目'
      const picked=await dialog.showOpenDialog(win,{properties:intake||firstNote?['openDirectory','createDirectory']:['openDirectory'],title})
      return picked.canceled?null:workspace.add(picked.filePaths[0])
    })
    registerNavigationActions(handle,{workspace,shell,clipboard})
    registerNoteTagActions(handle,{workspace})
    handle('copyRichText',payload=>writeRichClipboard(clipboard,payload))
    handle('readEditorClipboard',()=>{
      const value=clipboard.readText()
      if(Buffer.byteLength(value)>1024*1024)throw Object.assign(new Error('剪贴板文字超过 1 MiB。'),{code:'LIMIT'})
      return value
    })
    handle('openWebLink',url=>shell.openExternal(normalizeWebLink(url)))
    const pickPath=async options=>{
      const picked=await dialog.showOpenDialog(win,options)
      return picked.canceled?null:picked.filePaths[0]
    }
    const savePath=async options=>{
      const picked=await dialog.showSaveDialog(win,options)
      return picked.canceled?null:picked.filePath
    }
    registerDraftActions(handle,vault,{saveArchive:savePath,privateRoot:app.getPath('userData')})
    registerNoteShare(handle,{workspace,saveArchive:savePath,privateRoot:app.getPath('userData')})
    const intake=registerNoteIntake(handle,{workspace,pickSources:async kind=>{
      const folders=kind==='folders'
      const options={title:folders?'收录文件夹':'收录 Markdown 文件',
        properties:[folders?'openDirectory':'openFile','multiSelections']}
      if(!folders)options.filters=[{name:'Markdown',extensions:['md']}]
      const picked=await dialog.showOpenDialog(win,options)
      return picked.canceled?[]:picked.filePaths
    }})
    let readerDrop
    const reader=registerNoteReader((channel,handler)=>{
      if(channel==='readerDrop')readerDrop=handler
      else handle(channel,handler)
    },{pickFile:options=>pickPath(options),settingsPath:path.join(app.getPath('userData'),'reader-recent-v1.json')})
    handle('nextLaunchNote',()=>launchNotes.next({workspace,readExternal:readerDrop}))
    handle('readerIntake',async id=>intake.grant([await reader.pathForIntake(id)]))
    handle('documentDrop',async paths=>{
      if(!Array.isArray(paths)||!paths.length||paths.length>80||!paths.every(p=>typeof p==='string'&&path.isAbsolute(p)&&p.length<=8192))
        throw Object.assign(new Error('拖放来源无效或数量过多。'),{code:'INVALID'})
      if(paths.length===1&&/\.md$/i.test(paths[0])&&!(await fs.lstat(paths[0])).isDirectory())
        return {kind:'read',record:await readerDrop(paths[0])}
      return {kind:'intake',grant:await intake.grant(paths)}
    })
    registerExternalNoteRefresh(handle,{workspace})
    registerProjectTransfer(handle,{workspace,pickArchive:pickPath,pickDestination:pickPath,saveArchive:savePath,revealArchive:file=>shell.showItemInFolder(file),privateRoot:app.getPath('userData')})
    registerCitationActions(handle,{workspace,pickBib:()=>pickPath({title:'导入 BibTeX',properties:['openFile'],filters:[{name:'BibTeX',extensions:['bib']}]})})
    registerExportActions(handle,{
      choose:savePath,
      printPdf:printNote,
      writeImage:data=>{
        const image=nativeImage.createFromDataURL(data)
        if(image.isEmpty())throw Object.assign(new Error('无法复制空白图片。'),{code:'INVALID'})
        clipboard.writeImage(image)
      }
    })
    for(const method of ['list','mkdir','create','read','save','image','imagePreview','relocate','templateList','templateRead','templateSave','noteFromTemplate'])handle(method,(...args)=>workspace[method](...args))
    ipcMain.on('notes:close-prompt-answer',(e,token,response)=>{
      if(!authorized(e)||!closePrompt||closePrompt.token!==token)return
      if(!Number.isInteger(response)||response<0||response>=closePrompt.count)return
      closePrompt.finish(response)
    })
    ipcMain.on('notes:close-state',(e,token,value)=>{
      if(!authorized(e)||closeQuery?.token!==token||!closeQuery)return
      const valid=value&&typeof value.blocked==='boolean'&&Array.isArray(value.dirty)&&value.dirty.every(x=>typeof x==='string')&&
        (!value.records||Array.isArray(value.records)&&value.records.length<=300&&value.records.every(r=>typeof r?.project==='string'&&typeof r?.rel==='string'))
      closeQuery.finish(valid?value:null)
    })
    app.on('before-quit',()=>{quitting=true})
    workspaceReady=true
    makeWindow()
    if(registryWarning)win.once('show',()=>void dialog.showMessageBox(win,{type:'warning',message:registryWarning}))
    app.on('activate',()=>{if(!win)makeWindow()})
  }).catch(()=>{dialog.showErrorBox('灵感无法启动','无法读取本地配置。请检查应用数据目录权限。');app.quit()})
  app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
}
