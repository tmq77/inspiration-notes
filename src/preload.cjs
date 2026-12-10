const {contextBridge,ipcRenderer,webUtils}=require('electron')
const ask=(name,...args)=>ipcRenderer.invoke('notes:'+name,...args)
contextBridge.exposeInMainWorld('notes',Object.freeze({
  projects:()=>ask('projects'),open:()=>ask('open'),
  projectAppearanceRead:id=>ask('projectAppearanceRead',id),
  projectAppearanceWrite:(id,version,config)=>ask('projectAppearanceWrite',id,version,config),
  bookmarkRead:(id,rel)=>ask('bookmarkRead',id,rel),
  bookmarkWrite:(id,rel,version,marks)=>ask('bookmarkWrite',id,rel,version,marks),
  collectionsList:args=>ask('collections:list',args),
  collectionsCreate:args=>ask('collections:create',args),
  collectionsRead:args=>ask('collections:read',args),
  collectionsStatus:args=>ask('collections:status',args),
  intakePick:kind=>ask('intakePick',kind),intakeInspect:(id,rel,token,mode)=>ask('intakeInspect',id,rel,token,mode),
  intakeCommit:token=>ask('intakeCommit',token),
  readerPick:()=>ask('readerPick'),readerRecent:()=>ask('readerRecent'),readerReopen:id=>ask('readerReopen',id),
  readerClear:()=>ask('readerClear'),readerImage:(id,url)=>ask('readerImage',id,url),readerFollow:(id,url)=>ask('readerFollow',id,url),
  readerIntake:id=>ask('readerIntake',id),externalNoteProbe:(id,rel)=>ask('externalNoteProbe',id,rel),
  onDocumentDrop:handler=>{
    window.addEventListener('drop',event=>{
      if(!event.isTrusted)return
      const files=Array.from(event.dataTransfer?.files||[])
      if(!files.length||files.every(f=>f.type.startsWith('image/')||/\.(?:png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(f.name)))return
      const paths=files.map(f=>webUtils.getPathForFile(f)).filter(Boolean)
      if(paths.length!==files.length)return
      event.preventDefault()
      event.stopImmediatePropagation()
      void ask('documentDrop',paths).then(handler,()=>handler({ok:false,message:'暂时无法读取拖入的文件。'}))
    },true)
  },
  transferInspect:()=>ask('transferInspect'),transferExport:ids=>ask('transferExport',ids),transferImport:token=>ask('transferImport',token),
  transferProgress:()=>ask('transferProgress'),transferReveal:token=>ask('transferReveal',token),
  readEditorClipboard:()=>ask('readEditorClipboard'),copyRichText:payload=>ask('copyRichText',payload),
  citationUpdate:(id,entry)=>ask('citationUpdate',id,entry),citationList:id=>ask('citationList',id),citationAdd:(id,entry)=>ask('citationAdd',id,entry),citationImport:id=>ask('citationImport',id),
  openWebLink:url=>ask('openWebLink',url),
  draftList:()=>ask('draftList'),draftGet:(id,rel)=>ask('draftGet',id,rel),
  draftPut:(id,rel,value)=>ask('draftPut',id,rel,value),draftRemove:(id,rel)=>ask('draftRemove',id,rel),
  directoryMarkdown:(id,rel)=>ask('directoryMarkdown',id,rel),
  notePaths:id=>ask('notePaths',id),noteTagHeads:id=>ask('noteTagHeads',id),reveal:(id,rel,kind)=>ask('reveal',id,rel,kind),copyText:text=>ask('copyText',text),
  list:(id,rel)=>ask('list',id,rel),read:(id,rel)=>ask('read',id,rel),
  mkdir:(id,rel,name)=>ask('mkdir',id,rel,name),create:(id,rel,name)=>ask('create',id,rel,name),
  templateList:id=>ask('templateList',id),templateRead:(id,name)=>ask('templateRead',id,name),
  templateSave:(id,old,base,name,text)=>ask('templateSave',id,old,base,name,text),
  noteFromTemplate:(id,parent,name,text)=>ask('noteFromTemplate',id,parent,name,text),
  relocate:(id,rel,kind,parent,name)=>ask('relocate',id,rel,kind,parent,name),
  save:(id,rel,version,text,images)=>ask('save',id,rel,version,text,images),
  image:(id,note,url)=>ask('image',id,note,url),
  exportDocument:(format,title,html)=>ask('exportDocument',format,title,html),
  copyPlotImage:data=>ask('copyPlotImage',data),
  onCloseCheck:(check,resume)=>{
    ipcRenderer.on('notes:check-close',(_e,token)=>{
      Promise.resolve().then(check).then(value=>ipcRenderer.send('notes:close-state',token,value),()=>ipcRenderer.send('notes:close-state',token,null))
    })
    ipcRenderer.on('notes:resume-close',()=>resume())
  }
}))
