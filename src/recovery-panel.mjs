export function createRecoveryPanel({$,api,projectName,onOpen,onNotice,enabled}){
  const dialog=$('recovery-dialog'),list=$('recovery-list')
  let rows=[],working=false,prompt=null
  function node(tag,cls,text){
    const n=document.createElement(tag)
    if(cls)n.className=cls
    if(text)n.textContent=text
    return n
  }
  function same(a,b){return a?.project===b?.project&&a?.rel===b?.rel}
  function remove(row){rows=rows.filter(x=>!same(x,row));render()}
  function action(label,cls,fn,accessible){
    const b=node('button',cls,label);b.type='button';b.disabled=working
    if(accessible)b.setAttribute('aria-label',accessible)
    b.onclick=fn
    return b
  }
  function render(){
    $('recovery-open').hidden=!rows.length
    $('recovery-count').textContent=String(rows.length)
    if(!dialog.open)return
    list.replaceChildren(...rows.map(row=>{
      const el=node('article','recovery-row'),copy=node('div','recovery-copy'),actions=node('div','recovery-actions')
      const dir=projectName(row.project)||'本地项目',when=new Date(row.updated).toLocaleString('zh-CN',{hour12:false})
      copy.append(node('strong','',row.rel),node('small','',dir+' · '+when+(row.images?' · '+row.images+' 张图片':'')))
      if(same(prompt,row)){
        actions.append(action('取消','btn',()=>{prompt=null;render()}),action('确认放弃','btn recovery-discard',()=>void discard(row),'确认放弃 '+row.rel))
      }else{
        actions.append(action('放弃','btn',()=>{prompt=row;render();$('recovery-list').querySelector('.recovery-discard')?.focus()},'放弃 '+row.rel),
          action('恢复','solid',()=>void recover(row),'恢复 '+row.rel))
      }
      el.append(copy,actions);return el
    }))
  }
  async function recover(row){
    if(working)return
    working=true;$('recovery-error').textContent='';render()
    try{
      const value=await api('draftGet',row.project,row.rel)
      dialog.close()
      remove(row)
      try{await onOpen(row,value)}
      catch(e){rows.unshift(row);open();throw e}
    }catch(e){$('recovery-error').textContent=e.message||'无法恢复这份草稿。'}
    finally{working=false;render()}
  }
  async function discard(row){
    if(working)return
    working=true;$('recovery-error').textContent='';render()
    try{await api('draftRemove',row.project,row.rel);prompt=null;remove(row);if(!rows.length)dialog.close()}
    catch(e){$('recovery-error').textContent=e.message||'无法放弃这份草稿。'}
    finally{working=false;render()}
  }
  function open(target){
    if(!rows.length)return
    prompt=null;$('recovery-error').textContent=''
    if(!dialog.open)dialog.showModal()
    render()
    const i=target?rows.findIndex(r=>same(r,target)):0
    list.children[Math.max(0,i)]?.querySelector('.solid')?.focus()
  }
  $('recovery-open').onclick=()=>open()
  $('recovery-later').onclick=()=>{if(!working)dialog.close()}
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  return {
    async init(){
      if(!enabled)return
      try{rows=await api('draftList');render()}
      catch(e){onNotice('无法读取本地草稿备份：'+(e.message||'请检查应用数据目录。'))}
    },
    open,
    isOpen:()=>dialog.open,
    find:(project,rel)=>rows.find(x=>x.project===project&&x.rel===rel),
    affected:(project,file)=>rows.some(x=>x.project===project&&(x.rel===file||x.rel.startsWith(file+'/')))
  }
}
