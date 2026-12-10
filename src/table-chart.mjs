import { chartKinds, chartSize, tableChart } from './table-chart-model.mjs'
import './table-chart.css'

const glyphs={
  bar:'<path d="M3 20h18M5 17v-5m7 5V6m7 11V9" />',
  line:'<path d="M3 20h18M4 15l5-5 4 3 6-7" /><circle cx="4" cy="15" r="1" /><circle cx="9" cy="10" r="1" /><circle cx="13" cy="13" r="1" /><circle cx="19" cy="6" r="1" />',
  pie:'<path d="M11 3a9 9 0 1 0 10 10H11zM14 3.5V10h6.5A9 9 0 0 0 14 3.5Z" />'
}
function make(tag,attrs={},label=''){
  const el=document.createElement(tag)
  for(const [name,value] of Object.entries(attrs))el.setAttribute(name,value)
  if(label)el.textContent=label
  return el
}
const button=(text,cls='btn')=>make('button',{type:'button',class:cls},text)
const svgUrl=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg.toWellFormed())

async function toPng(preview,kind){
  const image=new Image()
  image.src=svgUrl(preview.svg)
  await image.decode().catch(()=>{throw new Error('无法绘制图表，请重试。')})
  const canvas=document.createElement('canvas')
  canvas.width=chartSize.width*2;canvas.height=chartSize.height*2
  const painter=canvas.getContext('2d')
  if(!painter)throw new Error('无法创建图表画板。')
  painter.drawImage(image,0,0,canvas.width,canvas.height)
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
  if(!blob?.size)throw new Error('无法生成 PNG 图表。')
  return new File([blob],'table-chart-'+kind+'.png',{type:'image/png'})
}

export function mountTableChart({insertPng,onInserted}={}){
  const dialog=make('dialog',{class:'table-chart-dialog','aria-labelledby':'table-chart-title'})
  const header=make('header',{class:'table-chart-head'})
  const closeIcon=button('×','table-chart-close')
  closeIcon.setAttribute('aria-label','关闭表格出图')
  header.append(make('p',{class:'table-chart-kicker'},'灵感 · 表格工具'),make('h2',{id:'table-chart-title'},'表格一键出图'),closeIcon)
  const layout=make('div',{class:'table-chart-layout'})
  const controls=make('section',{class:'table-chart-controls','aria-label':'图表配置'})
  const kinds=make('div',{class:'table-chart-kinds',role:'group','aria-label':'图表类型'})
  const cards=new Map()
  for(const [id,label] of Object.entries(chartKinds)){
    const card=button('','table-chart-kind'),icon=make('span',{'aria-hidden':'true'})
    icon.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linecap="round" stroke-linejoin="round">'+glyphs[id]+'</svg>'
    card.append(icon,make('span',{},label));kinds.append(card);cards.set(id,card)
    card.onclick=()=>{kind=id;refresh()}
  }
  cards.get('bar').autofocus=true
  function choice(label,id){
    const wrapper=make('label',{class:'table-chart-choice',for:id})
    const select=make('select',{id})
    wrapper.append(make('span',{},label),select);controls.append(wrapper)
    select.onchange=()=>refresh()
    return select
  }
  controls.append(kinds)
  const categories=choice('分类列','table-chart-category'),values=choice('数值列','table-chart-value')
  controls.append(make('p',{class:'table-chart-tip'},'支持普通数字、千位分隔符和百分数。'))
  const preview=make('div',{class:'table-chart-preview'})
  const img=make('img',{width:String(chartSize.width),height:String(chartSize.height),draggable:'false',hidden:''})
  const placeholder=make('p',{class:'table-chart-placeholder'},'选择有效数据后，这里会显示预览。')
  preview.append(img,placeholder);layout.append(controls,preview)
  const feedback=make('p',{class:'table-chart-feedback',role:'status','aria-live':'polite'})
  const footer=make('div',{class:'table-chart-actions'})
  const cancel=button('取消'),apply=button('插入图片','solid btn')
  footer.append(make('span',{class:'table-chart-tip'},'只插入图片，原表格不变。保存笔记后写入 assets/。'),cancel,apply)
  dialog.append(header,layout,feedback,footer)
  document.body.append(dialog)
  let selection=null,kind='bar',current=null,working=false,refocus=null
  function invalidText(invalid){
    if(!invalid.length)return ''
    return '第 '+invalid.slice(0,8).join('、')+(invalid.length>8?' 等 '+invalid.length:'')+' 个数据行的分类或数值无效，未绘制。'
  }
  function updateControls(){
    apply.disabled=working||!current?.ok
    closeIcon.disabled=cancel.disabled=categories.disabled=values.disabled=working
    for(const [id,card] of cards){
      card.setAttribute('aria-pressed',String(id===kind))
      card.disabled=working
    }
  }
  function refresh(){
    if(!selection)return
    current=tableChart({...selection,kind,category:Number(categories.value),value:Number(values.value)})
    const warning=invalidText(current.invalid)
    feedback.textContent=current.ok?(warning||'预览已更新。'):[current.message,warning].filter(Boolean).join(' ')
    feedback.dataset.alert=String(!current.ok||Boolean(warning))
    if(current.ok){
      img.alt=current.title+'，'+current.points.filter(Boolean).length+' 个有效数据行'
      img.src=svgUrl(current.svg)
    }else{img.removeAttribute('src');img.alt=''}
    img.hidden=!current.ok;placeholder.hidden=current.ok
    updateControls()
  }
  closeIcon.onclick=cancel.onclick=()=>dialog.close()
  dialog.addEventListener('cancel',event=>{if(working)event.preventDefault()})
  dialog.addEventListener('close',()=>{
    // Native dialog may restore focus on its own; explicit cancel returns to the actual originating editor/menu button.
    if(refocus?.isConnected&&!refocus.closest('[hidden]'))refocus.focus()
    refocus=null
    selection=null
  })
  apply.onclick=async()=>{
    if(working||!current?.ok||!selection)return
    const {context}=selection,result=current
    working=true;updateControls();feedback.textContent='正在生成 PNG…'
    try{
      const file=await toPng(result,kind)
      const inserted=await insertPng(file,{alt:result.title,context})
      if(inserted===false)throw new Error('当前位置已变更，请回到表格后重新打开。')
      refocus=null;dialog.close();onInserted?.()
    }catch(error){
      feedback.textContent=error?.message||'无法插入图表。'
      feedback.dataset.alert='true'
    }finally{
      working=false;updateControls()
      if(dialog.open)apply.focus()
    }
  }
  return {
    open({headers,rows,context,opener}={}){
      if(dialog.open||typeof insertPng!=='function'||!Array.isArray(headers)||headers.length<2||!Array.isArray(rows))return false
      selection={headers,rows,context};kind='bar';refocus=opener??document.activeElement
      for(const select of [categories,values]){
        const options=headers.slice(0,50).map((label,index)=>make('option',{value:String(index)},String(index+1)+' · '+(String(label??'').trim().slice(0,120)||'未命名列')))
        select.replaceChildren(...options)
      }
      categories.value='0';values.value='1'
      refresh();dialog.showModal();return true
    },
    isOpen:()=>dialog.open
  }
}
