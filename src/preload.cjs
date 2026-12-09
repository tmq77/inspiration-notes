const {contextBridge,ipcRenderer}=require('electron')
const ask=(name,...args)=>ipcRenderer.invoke('notes:'+name,...args)
contextBridge.exposeInMainWorld('notes',Object.freeze({
  projects:()=>ask('projects'),open:()=>ask('open'),
  notePaths:id=>ask('notePaths',id),reveal:(id,rel,kind)=>ask('reveal',id,rel,kind),copyText:text=>ask('copyText',text),
  list:(id,rel)=>ask('list',id,rel),read:(id,rel)=>ask('read',id,rel),
  mkdir:(id,rel,name)=>ask('mkdir',id,rel,name),create:(id,rel,name)=>ask('create',id,rel,name),
  relocate:(id,rel,kind,parent,name)=>ask('relocate',id,rel,kind,parent,name),
  save:(id,rel,version,text,images)=>ask('save',id,rel,version,text,images),
  image:(id,note,url)=>ask('image',id,note,url),
  onCloseCheck:(check,resume)=>{
    ipcRenderer.on('notes:check-close',(_e,token)=>ipcRenderer.send('notes:close-state',token,check()))
    ipcRenderer.on('notes:resume-close',()=>resume())
  }
}))
