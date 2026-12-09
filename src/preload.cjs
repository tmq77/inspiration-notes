const {contextBridge,ipcRenderer}=require('electron')
const ask=(name,...args)=>ipcRenderer.invoke('notes:'+name,...args)
contextBridge.exposeInMainWorld('notes',Object.freeze({
  projects:()=>ask('projects'),open:()=>ask('open'),
  transferInspect:()=>ask('transferInspect'),transferExport:ids=>ask('transferExport',ids),transferImport:token=>ask('transferImport',token),
  citationList:id=>ask('citationList',id),citationAdd:(id,entry)=>ask('citationAdd',id,entry),citationImport:id=>ask('citationImport',id),
  openWebLink:url=>ask('openWebLink',url),
  draftList:()=>ask('draftList'),draftGet:(id,rel)=>ask('draftGet',id,rel),
  draftPut:(id,rel,value)=>ask('draftPut',id,rel,value),draftRemove:(id,rel)=>ask('draftRemove',id,rel),
  notePaths:id=>ask('notePaths',id),reveal:(id,rel,kind)=>ask('reveal',id,rel,kind),copyText:text=>ask('copyText',text),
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
