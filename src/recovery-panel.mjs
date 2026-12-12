export function createRecoveryPanel({$,api,projectName,onOpen,onNotice,enabled}){
  const dialog=$('recovery-dialog'),list=$('recovery-list')
  let rows=[],working=false,prompt=null
  function node(tag,cls,text){
    const n=document.createElement(tag)
    if(cls)n.className=cls
    if(text)n.textContent=text
    return n
  }
  const viewer=node('section','recovery-viewer'),heading=node('strong'),preview=node('pre'),result=node('p')
  viewer.hidden=true;heading.id='recovery-preview-heading'
  preview.id='recovery-preview';preview.tabIndex=0;preview.setAttribute('aria-labelledby',heading.id)
  result.id='recovery-result';result.hidden=true;result.setAttribute('role','status')
  viewer.append(heading,preview)
  list.after(viewer,result)
  function resetPreview(){
    viewer.hidden=true;heading.textContent='';preview.textContent=''
    result.hidden=true;result.textContent=''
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
    $('recovery-later').disabled=working
    if(!dialog.open)return
    list.replaceChildren(...rows.map(row=>{
      const el=node('article','recovery-row'),copy=node('div','recovery-copy'),actions=node('div','recovery-actions')
      const dir=row.orphan?'项目未关联':projectName(row.project)||'本地项目',when=new Date(row.updated).toLocaleString('zh-CN',{hour12:false})
      copy.append(node('strong','',row.rel),node('small','',dir+' · '+when+(row.images?' · '+row.images+' 张图片':'')))
      if(row.orphan){
        copy.append(node('small','','ZIP 仅包含草稿正文和暂存图片，原备份会保留。'))
        actions.append(action('只读查看','btn',()=>void inspectOrphan(row,false),'只读查看 '+row.rel),
          action('另存 ZIP','solid',()=>void inspectOrphan(row,true),'另存 ZIP '+row.rel))
      }else if(same(prompt,row)){
        actions.append(action('取消','btn',()=>{prompt=null;render()}),action('确认放弃','btn recovery-discard',()=>void discard(row),'确认放弃 '+row.rel))
      }else{
        actions.append(action('放弃','btn',()=>{prompt=row;render();$('recovery-list').querySelector('.recovery-discard')?.focus()},'放弃 '+row.rel),
          action('恢复','solid',()=>void recover(row),'恢复 '+row.rel))
      }
      el.append(copy,actions);return el
    }))
  }
  async function inspectOrphan(row,exportZip){
    if(working)return
    working=true;prompt=null;$('recovery-error').textContent=''
    resetPreview();render()
    try{
      if(exportZip){
        const saved=await api('draftOrphanExport',row.project,row.rel)
        if(saved){
          result.textContent='已另存为「'+saved.filename+'」，本机草稿仍保留。'
          result.hidden=false
        }
      }else{
        const {text}=await api('draftOrphanRead',row.project,row.rel)
        heading.textContent='只读预览 · '+row.rel
        preview.textContent=text
        viewer.hidden=false;preview.scrollTop=0;preview.focus()
      }
    }catch(e){$('recovery-error').textContent=e.message||'暂时无法读取这份草稿。'}
    finally{working=false;render()}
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
    resetPreview()
    working=true;$('recovery-error').textContent='';render()
    try{await api('draftRemove',row.project,row.rel);prompt=null;remove(row);if(!rows.length)dialog.close()}
    catch(e){$('recovery-error').textContent=e.message||'无法放弃这份草稿。'}
    finally{working=false;render()}
  }
  function open(target){
    if(!rows.length)return
    resetPreview()
    prompt=null;$('recovery-error').textContent=''
    if(!dialog.open)dialog.showModal()
    render()
    const i=target?rows.findIndex(r=>same(r,target)):0
    list.children[Math.max(0,i)]?.querySelector('.solid')?.focus()
  }
  $('recovery-open').onclick=()=>open()
  $('recovery-later').onclick=()=>{if(!working)dialog.close()}
  dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()})
  dialog.addEventListener('close',()=>{if(!dialog.open)resetPreview()})
  return {
    async init(){
      if(!enabled)return
      try{rows=await api('draftList');render()}
      catch(e){onNotice('无法读取本地草稿备份：'+(e.message||'请检查应用数据目录。'))}
    },
    open,
    isOpen:()=>dialog.open,
    working:()=>working,
    find:(project,rel)=>rows.find(x=>x.project===project&&x.rel===rel),
    affected:(project,file)=>rows.some(x=>x.project===project&&(x.rel===file||x.rel.startsWith(file+'/')))
  }
}
