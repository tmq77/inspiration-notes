import {arrangeRows,collectionCell,titleKey} from './note-collections-model.mjs'
import './note-collections.css'
const types=[['text','文本'],['number','数字'],['date','日期'],['checkbox','勾选'],['list','列表'],['status','状态']]
const el=(tag,text)=>Object.assign(document.createElement(tag),text==null?{}:{textContent:text})
const element=(name,cls,text)=>Object.assign(el(name,text),{className:cls})
const button=(text,fn)=>{
 const b=el('button',text)
 b.type='button';b.onclick=fn
 return b
}
function input(label,placeholder,max){
 const node=el('input')
 node.placeholder=placeholder;node.maxLength=max
 node.setAttribute('aria-label',label)
 return node
}
function select(label,options){
 const s=el('select');s.setAttribute('aria-label',label)
 for(const [value,text] of options){const o=el('option',text);o.value=value;s.append(o)}
 return s
}
function field(label,control){
 const l=el('label');l.append(el('span',label),control)
 return l
}
const labelFor=type=>types.find(x=>x[0]===type)?.[1]
const message=e=>e?.message||'操作未完成。'

export function mountNoteCollections({api,getProjectId,openNote,canWrite,onChanged}){
 const dialog=element('dialog','collections-dialog')
 dialog.id='note-collections'
 dialog.setAttribute('aria-labelledby','note-collections-title')
 const header=element('header','collections-header'),title=el('h2','笔记集合')
 title.id='note-collections-title'
 const folderLabel=element('p','collections-folder'),heading=el('div')
 heading.append(title,folderLabel)
 const close=button('×',()=>{if(!pending)dialog.close()})
 close.setAttribute('aria-label','关闭笔记集合')
 header.append(heading,close)
 const toolbar=element('div','collections-toolbar')
 const viewsSelect=select('选择集合',[])
 const refreshButton=button('刷新',()=>refresh())
 const editButton=button('编辑集合',()=>edit(current?.view))
 const saveViewButton=button('保存当前排序与筛选',()=>saveView())
 const createButton=button('新建集合',()=>edit())
 createButton.className='collections-accent'
 toolbar.append(viewsSelect,refreshButton,editButton,saveViewButton,createButton)
 const filterBar=element('div','collections-filter')
 const query=input('筛选值','筛选…',120)
 let filter=select('筛选字段',[['0','标题']])
 const messageBox=element('p','collections-message')
 messageBox.setAttribute('role','status')
 const body=element('div','collections-content')
 const footer=element('p','collections-footer','标题打开原笔记；只有状态列可以修改。')
 dialog.append(header,toolbar,filterBar,messageBox,body,footer)
 document.body.append(dialog)
 let project,folder,views=[],current=null,generation=0,busy=false,pending=false,editing=false,opener
 let sortKey=titleKey,descending=false
 const matching=token=>generation===token&&dialog.open&&project===getProjectId()
 const tell=text=>{messageBox.textContent=text;messageBox.hidden=!text}
 const setControls=()=>{
  close.disabled=pending
  viewsSelect.disabled=busy||pending||editing||!views.length
  refreshButton.disabled=busy||pending||editing
  editButton.disabled=busy||pending||editing||!current
  createButton.disabled=busy||pending||editing
  saveViewButton.hidden=!current
  saveViewButton.disabled=busy||pending||editing
 }
 function bindFilter(reset){
  const last=reset?1+(current?.view.fields??[]).findIndex(f=>f.key===current?.view.filter?.key):Number(filter.value)
  const items=(current?.view.fields??[]).map((f,i)=>[String(i+1),f.label])
  filter=select('筛选字段',[['0','标题'],...items])
  if(last<=items.length)filter.value=String(last)
  if(reset)query.value=current?.view.filter?.query??''
  filter.onchange=render
  filterBar.replaceChildren(filter,query)
  filterBar.hidden=!current
 }
 function menus(viewId){
  viewsSelect.replaceChildren()
  for(const view of views) {
   const option=el('option',view.name);option.value=view.id;viewsSelect.append(option)
  }
  viewsSelect.value=viewId??''
  viewsSelect.hidden=!views.length
  setControls()
 }
 function render(){
  if(editing)return
  setControls()
  body.replaceChildren()
  if(!current){
   footer.hidden=true
   if(!busy)body.append(element('p','collections-empty','这里还没有集合。新建一个，把这个文件夹里的笔记排成表格。'))
   return
  }
  footer.hidden=false
  const columns=[{key:titleKey,label:'标题',type:'title'},...current.view.fields]
  const rows=arrangeRows(current.rows,{sortKey,descending,filterKey:columns[Number(filter.value)]?.key??titleKey,query:query.value})
  const table=el('table'),thead=el('thead'),head=el('tr'),tbody=el('tbody')
  for(const {key,label} of columns){
   const th=el('th');th.scope='col'
   const active=sortKey===key
   th.setAttribute('aria-sort',active?(descending?'descending':'ascending'):'none')
   th.append(button(label+(active?(descending?' ↓':' ↑'):''),()=>{
    descending=active?!descending:false;sortKey=key;render()
   }))
   head.append(th)
  }
  thead.append(head)
  for(const row of rows){
   const tr=el('tr')
   for(const {key,type,options,label} of columns){
    const td=el('td')
    if(type==='title'){
     const link=button(row.title,()=>{dialog.close();void openNote(row.rel)})
     link.className='collections-note';link.title=row.rel
     td.append(link)
    }else if(type==='status'&&row.version){
     const previous=row.fields[key]
     const choices=options.map(o=>[o,o])
     if(!options.includes(previous))choices.unshift(['',previous||'未设置'])
     const status=select(label+' · '+row.title,choices)
     if(!options.includes(previous))status.options[0].disabled=true
     status.value=options.includes(previous)?previous:''
     status.disabled=busy||pending
     status.onchange=async()=>{
      const value=status.value, token=generation, viewId=current?.view.id
      status.value=options.includes(previous)?previous:''
      if(!value||busy||pending)return
      pending=true;tell('');setControls();render()
      try{
       if(!await canWrite(row.rel)){if(matching(token))tell('这篇笔记有未保存内容，或正在保存。请先处理原笔记，再修改状态。');return}
       if(!matching(token))return
       await api('collectionsStatus',{id:project,viewId,rel:row.rel,key,base:row.version,value})
       if(!matching(token))return
       await onChanged?.(row.rel)
       if(matching(token))await loadView(viewId,{reset:false})
      }catch(e){if(matching(token)){tell(message(e));if(e?.code==='CONFLICT')await loadView(viewId,{reset:false})}}
      finally{if(matching(token)){pending=false;render()}}
     }
     td.append(status)
    }else{
     td.textContent=collectionCell(row.fields[key])||'—'
     if(type==='status'&&row.unsupported)td.title='此笔记暂不能从表格修改，请打开原笔记。'
    }
    tr.append(td)
   }
   tbody.append(tr)
  }
  table.append(thead,tbody)
  body.append(table)
  if(!rows.length)body.append(element('p','collections-empty',query.value?'没有匹配的笔记。':'文件夹里没有 Markdown 笔记。'))
  footer.textContent=`${rows.length} / ${current.rows.length} 篇 · 标题打开原笔记，只有状态列可修改。${current.truncated?' 已达到显示上限，未列出全部笔记。':''}`
 }
 async function saveView(){
  if(!current||busy||pending||editing)return
  const token=generation
  const {id:viewId,name,fields}=current.view
  pending=true;setControls()
  try{
   const view=await api('collectionsCreate',{id:project,viewId,folder,name,fields,
    sort:{key:sortKey===titleKey?null:sortKey,descending},
    filter:{key:fields[Number(filter.value)-1]?.key??null,query:query.value}})
   if(matching(token)){current.view=view;tell('已保存本集合的排序和筛选。')}
  }catch(e){if(matching(token))tell(message(e))}
  finally{if(matching(token)){pending=false;setControls()}}
 }
 function edit(view){
  if(busy||pending)return
  editing=true;setControls();tell('')
  filterBar.hidden=true;footer.hidden=true
  const form=element('form','collections-config'), name=input('集合名称','如：读书进度',80)
  name.required=true;name.value=view?.name??''
  const rows=element('div','collections-fields')
  const formFooter=element('div','collections-config-actions')
  const add=button('添加字段',()=>addField())
  const cancel=button('取消',()=>{editing=false;bindFilter(false);tell('');render()})
  const save=el('button',view?'保存集合':'创建集合')
  save.className='collections-accent';save.type='submit'
  const fields=[]
  function addField(data={}){
   if(fields.length>=12)return
   const row=element('section','collections-field')
   const key=input('YAML 字段名','如：status',64)
   const label=input('列名称','如：进度',60)
   const type=select('字段类型',types)
   const options=input('状态选项','例如：待办，进行中，完成',960)
   key.required=true;label.required=true
   key.value=data.key??'';label.value=data.label??'';type.value=data.type??'text'
   options.value=(data.options??[]).join('，')
   const optionsLabel=field('可选状态（逗号分隔）',options)
   const toggle=()=>{optionsLabel.hidden=type.value!=='status';options.required=!optionsLabel.hidden}
   const controls={key,label,type,options}
   const remove=button('移除',()=>{fields.splice(fields.indexOf(controls),1);row.remove();add.disabled=false})
   row.append(field('YAML 字段名',key),field('列名称',label),field('字段类型',type),remove,optionsLabel)
   fields.push(controls);rows.append(row);toggle()
   type.onchange=toggle;add.disabled=fields.length>=12
  }
  for(const f of view?.fields??[])addField(f)
  formFooter.append(add,cancel,save)
  form.append(field('集合名称',name),el('p','标题来自 Markdown 的 title 字段，缺省用文件名。其他列从开头的 YAML 读取。'),rows,formFooter)
  form.onsubmit=async e=>{
   e.preventDefault()
   if(pending)return
   pending=true;save.disabled=true;tell('')
   const token=generation
   try{
    const definition={
     id:project,folder,name:name.value,viewId:view?.id,
     fields:fields.map(({key,label,type,options})=>({key:key.value.trim(),label:label.value,type:type.value,
      ...(type.value==='status'?{options:options.value.split(/[,，]/).map(x=>x.trim()).filter(Boolean)}:{})}))
    }
    const keys=new Set(definition.fields.map(f=>f.key))
    if(view?.sort&&(view.sort.key===null||keys.has(view.sort.key)))definition.sort=view.sort
    if(view?.filter&&(view.filter.key===null||keys.has(view.filter.key)))definition.filter=view.filter
    const next=await api('collectionsCreate',definition)
    if(!matching(token))return
    editing=false;pending=false
    await refresh(next.id,{restore:true})
   }catch(e){if(matching(token))tell(message(e))}
   finally{if(matching(token)){pending=false;save.disabled=false;setControls()}}
  }
  body.replaceChildren(form);name.focus()
 }
 async function loadView(viewId,{reset=true}={}){
  const token=generation
  busy=true;setControls()
  try{
   const result=viewId?await api('collectionsRead',{id:project,viewId}):null
   if(matching(token)){
    current=result
    if(reset){sortKey=result?.view.sort?.key??titleKey;descending=result?.view.sort?.descending??false}
    menus(viewId);bindFilter(reset)
   }
  }catch(e){if(matching(token)){current=null;bindFilter(true);tell(message(e))}}
  finally{if(matching(token)){busy=false;render()}}
 }
 async function refresh(desired,{restore=false}={}){
  if(!dialog.open||editing||busy||pending)return
  const token=generation
  busy=true;setControls();tell('正在读取文件夹…')
  try {
   const result=await api('collectionsList',{id:project,folder})
   if(!matching(token))return
   views=result
   const wanted=desired??current?.view.id
   const next=views.some(v=>v.id===wanted)?wanted:views[0]?.id
   tell('')
   await loadView(next,{reset:restore||next!==current?.view.id})
  }catch(e){if(matching(token)){current=null;views=[];menus();bindFilter(true);tell(message(e))}}
  finally{if(matching(token)){busy=false;render()}}
 }
 query.oninput=render
 viewsSelect.onchange=()=>{tell('');void loadView(viewsSelect.value)}
 dialog.addEventListener('cancel',event=>{if(pending)event.preventDefault()})
 dialog.addEventListener('close',()=>{
  if(dialog.open)return
  generation++;project=undefined;busy=false;pending=false;editing=false
  opener?.isConnected&&opener.focus()
 })
 return {
  async open(target=''){
   const id=getProjectId()
   if(!id||dialog.open)return
   generation++;folder=target;project=id;current=null;views=[];editing=false;busy=false;pending=false
   opener=document.activeElement
   folderLabel.textContent=target?'目录 · '+target:'项目根目录'
   menus();bindFilter(true);tell('')
   dialog.showModal();render();await refresh()
  },
  refresh,
  isOpen:()=>dialog.open,
  working:()=>pending,
 }
}
