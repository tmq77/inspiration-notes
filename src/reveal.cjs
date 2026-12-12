const {ProjectSearch}=require('./project-search.cjs')
const {directoryMarkdown}=require('./directory-copy.cjs')
async function revealInManager(workspace,shell,project,rel,kind){
  if(!['file','dir'].includes(kind)||(kind==='file'&&(typeof rel!=='string'||!/\.md$/i.test(rel))))
    throw Object.assign(new Error('只能在文件管理器中显示项目文件夹或 Markdown 笔记。'),{code:'INVALID'})
  const absolute=await workspace.resolve(project,rel,kind)
  if(kind==='file')shell.showItemInFolder(absolute)
  else if(await shell.openPath(absolute))
    throw Object.assign(new Error('系统未能打开该目录。'),{code:'REVEAL'})
  return true
}
function registerNavigationActions(handle,{workspace,shell,clipboard}){
  handle('notePaths',id=>workspace.notePaths(id,{cached:true}))
  const search=new ProjectSearch(workspace)
  handle('searchNotes',(id,query,exclude)=>search.search(id,query,exclude))
  handle('cancelSearch',()=>search.cancel())
  handle('directoryMarkdown',(id,rel)=>directoryMarkdown(workspace,id,rel))
  handle('reveal',(id,rel,kind)=>revealInManager(workspace,shell,id,rel,kind))
  handle('copyText',value=>{
    if(typeof value!=='string'||!value||value.length>50000)
      throw Object.assign(new Error('剪贴板内容无效。'),{code:'INVALID'})
    clipboard.writeText(value)
    return true
  })
}
module.exports={revealInManager,registerNavigationActions}
