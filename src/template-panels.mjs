import {icon} from './icons.mjs'
import {builtInTemplates,expandTemplate,templateTitle,templateVariables} from './templates-model.mjs'

const message=e=>e?.message||'操作未完成，请重试。'
const nameFor=value=>/\.md$/i.test(value)?value:value+'.md'
const itemFor=name=>({key:name,title:templateTitle(name),glyph:'template',hint:'自定义 Markdown'})
function el(tag,klass,text){
  const n=document.createElement(tag)
  if(klass)n.className=klass
  if(text)n.textContent=text
  return n
}
function listing(root,names,active,select){
  const section=(title,rows,builtIn)=>{
    root.append(el('h3','template-group',title))
    if(!rows.length)root.append(el('p','template-empty','当前项目还没有自定义模板。'))
    for(const row of rows){
      const b=el('button','template-row'),copy=el('div')
      b.type='button';b.dataset.template=row.key;b.dataset.builtIn=String(builtIn)
      b.setAttribute('aria-pressed',String(row.key===active))
      copy.append(el('strong','',row.title),el('small','',row.hint))
      b.append(icon(row.glyph),copy);b.onclick=()=>select(row);root.append(b)
    }
  }
  root.replaceChildren()
  section('内置模板',builtInTemplates,true)
  section('当前项目',names.map(itemFor),false)
}
function inputs($,status,text='',error=false){
  $(status).textContent=text
  $(status).dataset.error=String(error)
}
const invalidName=v=>!v||v.startsWith('.')||v.length>250||/[<>:"/\\|?*\x00-\x1f]/.test(v)||/[. ]$/.test(v)||/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(v)

export function createTemplateManager({$,api,guardDrafts,getProject,use}){
  const list=$('template-manage-list'),name=$('template-name'),source=$('template-source')
  const vars=$('template-variables'),save=$('template-save'),clone=$('template-clone'),discard=$('template-discard')
  const info=(value,error)=>inputs($,'template-manage-status',value,error)
  let project=null,names=[],selected=null,loading=false,working=false,epoch=0,active=false
  const edited=()=>name.value.trim()!==selected.title||source.value!==selected.text
  const dirty=()=>Boolean(selected&&!selected.builtIn&&(!selected.version||edited()))
  const unlocked=()=>{
    if(working)return false
    if(!dirty())return true
    info('请先保存模板，或放弃这次修改。',true);return false
  }
  function update(){
    const readOnly=Boolean(selected?.builtIn)||!project||!selected
    $('template-project').textContent=project?.name??'尚未打开项目'
    $('template-manage-title').textContent=selected?.title||'编辑模板'
    $('template-badge').textContent=selected?.builtIn?'内置 · 只读':selected?.version?'项目模板':'自定义'
    name.disabled=source.disabled=(!selected||working||loading)
    name.readOnly=source.readOnly=readOnly
    $('template-new').disabled=!project||working||loading
    vars.hidden=readOnly;for(const b of vars.children)b.disabled=working||loading
    clone.hidden=!selected?.builtIn;clone.disabled=!project||loading||working
    save.hidden=Boolean(selected?.builtIn);save.disabled=readOnly||!dirty()||loading||working||invalidName(name.value.trim())
    discard.hidden=!dirty();discard.disabled=working||loading
    $('template-use').disabled=!project||!selected||loading||working||dirty()
    for(const b of list.querySelectorAll('button')){
      b.disabled=working||loading
      b.setAttribute('aria-pressed',String(b.dataset.template===selected?.key))
    }
    list.setAttribute('aria-busy',String(loading))
  }
  function pick(row){
    selected=row;name.value=row?.title??'';source.value=row?.text??'';update()
  }
  async function select(row){
    if(!unlocked())return
    const ticket=++epoch
    loading=false
    info()
    if(row.builtIn){pick(row);return}
    const p=project
    loading=true;update()
    try{
      const item=await api('templateRead',p.id,row.key)
      if(ticket===epoch){loading=false;pick({...row,version:item.version,text:item.text})}
    }catch(e){if(ticket===epoch){loading=false;update();info(message(e),true)}}
  }
  function paintList(){listing(list,names,selected?.key,select)}
  function open(){
    if(active)return
    active=true;project=getProject();names=[];loading=Boolean(project);working=false
    const ticket=++epoch
    info();pick(builtInTemplates[0]);paintList()
    if(!project){info('请先打开一个项目，再创建或使用模板。');return}
    void api('templateList',project.id).then(result=>{
      if(ticket===epoch){names=result;loading=false;paintList();update()}
    }).catch(e=>{if(ticket===epoch){loading=false;update();info(message(e),true)}})
  }
  function close(){active=false;epoch++;loading=false;working=false}
  function start(title,text){
    if(!project||loading||!unlocked())return
    let candidate=title
    for(let i=2;names.some(n=>n.toLowerCase()===nameFor(candidate).toLowerCase());i++)candidate=title+' '+i
    info();pick({title:candidate,text});name.focus();name.select()
  }
  $('template-new').onclick=()=>start('未命名模板','')
  clone.onclick=()=>{if(selected?.builtIn)start(selected.title,selected.text)}
  discard.onclick=()=>{
    if(working||!dirty())return
    const reset=()=>{info();pick(selected.version?selected:builtInTemplates[0])}
    if(!edited()){reset();return}
    guardDrafts({
      title:'放弃未保存的模板修改？',files:[name.value.trim()||selected.title],cancel:'继续编辑',confirm:'确认放弃',danger:true
    },reset)
  }
  for(const field of [name,source])field.addEventListener('input',()=>{info();update()})
  for(const variable of templateVariables){
    const b=el('button','','{{'+variable+'}}')
    b.type='button'
    b.onclick=()=>{
      if(source.readOnly||source.disabled)return
      source.setRangeText(b.textContent,source.selectionStart,source.selectionEnd,'end');source.focus()
      info();update()
    }
    vars.append(b)
  }
  save.onclick=async()=>{
    if(save.disabled)return
    const p=project,row=selected,ticket=epoch
    working=true;update();info('正在保存模板…')
    try{
      const result=await api('templateSave',p.id,row.key??null,row.version??null,name.value.trim(),source.value)
      if(ticket!==epoch)return
      const filename=result.name
      names=[...names.filter(n=>n!==row.key&&n!==filename),filename].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
      pick({...itemFor(filename),...result});paintList();info('模板已保存。')
    }catch(e){if(ticket===epoch)info(message(e),true)}
    finally{if(ticket===epoch){working=false;update();if(!save.disabled)save.focus()}}
  }
  $('template-use').onclick=()=>{if(!$('template-use').disabled)use(selected)}
  return {open,close,unlocked,blocked:()=>active&&(working||dirty())}
}

export function createTemplatePicker({$,api,parse,preview,create,targetPath,pending}){
  const dialog=$('template-create'),list=$('template-create-list'),field=$('template-create-name'),submit=$('template-create-submit')
  const paper=$('template-preview-paper'),raw=$('template-preview-raw'),scroll=$('template-preview-scroll')
  const info=(value,error)=>inputs($,'template-create-status',value,error)
  let state=null,seq=0
  const warnings=$('template-warnings')
  const rawMode=value=>{
    $('template-render-tab').setAttribute('aria-pressed',String(!value))
    $('template-raw-tab').setAttribute('aria-pressed',String(value))
    paper.hidden=value;raw.hidden=!value;scroll.scrollTop=0
  }
  $('template-render-tab').onclick=()=>rawMode(false)
  $('template-raw-tab').onclick=()=>rawMode(true)
  function check(){
    if(!state||state.waiting||state.working)return ''
    const value=field.value.trim()
    if(!value)return '请输入笔记标题。'
    if(invalidName(value))return '该笔记名称不可用。'
    const file=nameFor(value),rel=state.parent?state.parent+'/'+file:file
    if(state.blocked)return state.blocked
    if(state.files.some(x=>x.name.toLowerCase()===file.toLowerCase()))return '当前目录已有同名笔记。'
    if(pending(state.id,rel))return '同名笔记还有未保存的改动，请先处理草稿。'
    return ''
  }
  function update(){
    if(!state)return
    const {item,date,waiting,working}=state, title=field.value.trim()
    field.disabled=working
    const validation=check()
    submit.disabled=waiting||working||!item||!title||Boolean(validation)
    $('template-create-close').disabled=$('template-create-cancel').disabled=working
    for(const b of list.querySelectorAll('button')){
      b.disabled=working
      b.setAttribute('aria-pressed',String(b.dataset.template===item?.key))
    }
    const result=expandTemplate(item?.text??'',{date,title,parse})
    state.text=result.text
    raw.textContent=result.text||'（空白笔记）'
    const relative=preview(paper,result.text)
    warnings.textContent=[
      result.unknown.length?'未知变量 '+result.unknown.map(x=>'{{'+x+'}}').join('、')+' 将原样保留。':'',
      relative?'相对链接和图片以新笔记目录为准，不会复制或改写。':''
    ].filter(Boolean).join(' ')
    info(state.issue||(waiting?'正在读取模板和目录…':title?validation:''),Boolean(state.issue||validation&&title))
  }
  async function select(row){
    const current=state
    if(!current||current.working)return
    const ticket=++seq
    current.issue=''
    current.loadingItem=!row.builtIn
    current.waiting=current.loadingItem||current.loadingLists
    if(row.builtIn){current.item=row;update();return}
    update()
    try{
      const item=await api('templateRead',current.id,row.key)
      if(state===current&&ticket===seq)current.item={...row,text:item.text}
    }catch(e){if(state===current&&ticket===seq){current.item=null;current.issue=message(e)}}
    finally{
      if(state===current&&ticket===seq){
        current.loadingItem=false;current.waiting=current.loadingLists;update()
      }
    }
  }
  function open(project,parent,item=builtInTemplates[0]){
    if(!project||dialog.open)return
    const current=state={id:project.id,parent,item,date:new Date(),files:[],text:'',issue:'',blocked:'',loadingLists:true,loadingItem:false,waiting:true,working:false}
    const path=targetPath(project,parent)
    $('template-target').textContent=project.name+(parent?' / '+parent.replaceAll('/',' / '):' · 根目录');$('template-target').title=path
    $('template-create-project').textContent=project.name
    field.value='';rawMode(false);listing(list,[],item.key,select);update()
    dialog.showModal();field.focus()
    void Promise.allSettled([api('templateList',project.id),api('list',project.id,parent)]).then(([templates,files])=>{
      if(state!==current||!dialog.open)return
      if(files.status==='fulfilled')current.files=files.value
      else current.blocked=message(files.reason)
      if(templates.status==='rejected')current.issue='无法读取项目模板：'+message(templates.reason)
      current.loadingLists=false;current.waiting=current.loadingItem
      const focused=document.activeElement?.dataset.template
      listing(list,templates.value??[],current.item?.key,select)
      if(focused)Array.from(list.querySelectorAll('button')).find(b=>b.dataset.template===focused)?.focus()
      update()
    })
  }
  field.addEventListener('input',()=>{if(state){state.issue='';update()}})
  $('template-create-form').onsubmit=async e=>{
    e.preventDefault()
    if(!state||submit.disabled)return
    const current=state,title=field.value.trim(),text=current.text
    current.working=true;current.issue='';update();info('正在创建笔记…')
    try{
      const file=await api('noteFromTemplate',current.id,current.parent,title,text)
      dialog.close()
      await create(current.id,file)
    }catch(e){
      if(state===current){
        current.issue=message(e)
        if(e.code==='EEXIST')current.files.push({name:nameFor(title)})
      }
    }finally{if(state===current){current.working=false;update()}}
  }
  function dismiss(){if(!state?.working)dialog.close()}
  $('template-create-close').onclick=$('template-create-cancel').onclick=dismiss
  dialog.addEventListener('cancel',e=>{if(state?.working)e.preventDefault()})
  dialog.addEventListener('close',()=>{if(!dialog.open)state=null})
  paper.addEventListener('click',e=>{if(e.target.closest('a')){e.preventDefault();e.stopPropagation()}})
  return {open,isOpen:()=>dialog.open,working:()=>Boolean(state?.working)}
}
