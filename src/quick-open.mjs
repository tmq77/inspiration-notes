import { rankNotes } from './note-navigation.mjs'
import { icon } from './icons.mjs'
export function createQuickOpen({$,getProject,index,recents,openNote,allowed,beforeOpen=()=>{}}){
  const dialog=$('quick-open'),input=$('quick-query'),list=$('quick-results')
  let project=null,paths=[],loading=false,truncated=false,error='',serial=0,selected=0,results=[]
  function node(tag,cls,value){
    const el=document.createElement(tag)
    if(cls)el.className=cls
    if(value)el.textContent=value
    return el
  }
  function highlight(next){
    if(!results.length){input.removeAttribute('aria-activedescendant');return}
    selected=Math.min(results.length-1,Math.max(0,next))
    for(const [i,el] of [...list.children].entries())el.setAttribute('aria-selected',String(i===selected))
    const chosen=list.children[selected]
    input.setAttribute('aria-activedescendant',chosen.id)
    if(chosen.offsetTop<list.scrollTop)list.scrollTop=chosen.offsetTop
    else if(chosen.offsetTop+chosen.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=chosen.offsetTop+chosen.offsetHeight-list.clientHeight
  }
  function select(i){
    const file=results[i],id=project?.id
    if(!file||id!==getProject()?.id)return
    dialog.close();openNote(file)
  }
  function paint(){
    const value=input.value.trim(),recent=!value?recents(project?.id):[]
    const matches=value?rankNotes(paths,value):recent.length?recent:paths
    results=matches.slice(0,80)
    $('quick-section').textContent=value?'匹配笔记':recent.length?'最近打开':'项目笔记'
    list.replaceChildren(...results.map((rel,i)=>{
      const [name]=rel.split('/').slice(-1)
      const row=node('div','quick-row');row.id='quick-option-'+i
      row.setAttribute('role','option')
      row.setAttribute('aria-label',rel)
      const text=node('span','quick-row-copy');text.append(node('strong','',name),node('small','',rel))
      row.append(icon('file'),text)
      row.onpointerdown=e=>e.preventDefault()
      row.onclick=()=>select(i)
      return row
    }))
    list.scrollTop=0;highlight(0)
    $('quick-status').textContent=loading?'正在读取文件名…':error?error:!results.length?'没有找到匹配的 Markdown 笔记。':
      '显示 '+results.length+(matches.length>results.length?' / '+matches.length:'')+' 篇'+(truncated?' · 文件较多，仅索引部分路径':'')
  }
  async function begin(){
    if(dialog.open){input.focus();return}
    const p=getProject()
    if(!p||!allowed())return
    beforeOpen()
    project=p;serial++
    const ticket=serial
    paths=[];input.value='';loading=true;error='';truncated=false
    dialog.showModal();input.setAttribute('aria-expanded','true');input.focus()
    $('quick-project').textContent=p.name;paint()
    try{
      const data=await index(p.id)
      if(ticket!==serial||!dialog.open||getProject()?.id!==p.id)return
      paths=data.paths;truncated=data.truncated
    }catch(e){if(ticket===serial)error=e.message||'无法读取项目文件名。'}
    finally{if(ticket===serial&&dialog.open){loading=false;paint()}}
  }
  dialog.addEventListener('close',()=>{if(!dialog.open){serial++;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant')}})
  input.addEventListener('input',paint)
  input.addEventListener('keydown',e=>{
    if(e.isComposing||e.keyCode===229)return
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();highlight(selected+(e.key==='ArrowDown'?1:-1))
    }else if(e.key==='Enter'){
      e.preventDefault();select(selected)
    }
  })
  $('quick-close').onclick=()=>dialog.close()
  return {begin,isOpen:()=>dialog.open}
}
