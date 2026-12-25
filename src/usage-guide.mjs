import {icon} from './icons.mjs'
import {guideSections,findGuideItems} from './guide-model.mjs'
import './usage-guide.css'

function el(tag,cls,text){
  const item=document.createElement(tag)
  if(cls)item.className=cls
  if(text)item.textContent=text
  return item
}
function button(label,action,cls='',glyph){
  const item=el('button',cls)
  item.type='button'
  if(glyph)item.append(icon(glyph))
  item.append(label)
  item.onclick=action
  return item
}
const stops=[
  ['.release-welcome .start-note','从一篇笔记开始','选择一个本地文件夹，再给笔记取名。之后可以直接按 Ctrl+N 新建。'],
  ['.release-welcome-actions','已有笔记也能直接用','打开文件夹会保留原有目录。零散的 Markdown 可以先预览，再复制到项目。'],
  ['.release-welcome .empty-jot, #jot-open:not([hidden])','先记一句','用 Ctrl+Shift+N 打开随手记，停顿后自动保存在本机。想归档时点「存为笔记」。'],
  ['#project-new-note','在当前目录新建','先选目录再点 ＋，或者按 Ctrl+N。右键已有笔记，还能查看版本和并排参考。'],
  ['#tree-filter','找回笔记','输入文件名筛选目录，点「全文」查找正文。用 Ctrl+P 可以按文件名或路径快速打开。'],
  ['#sidebar-toggle','专注写作','这里控制左侧目录。收起后，右上角的「大纲」仍可单独开关。指针移到窗口左边缘可临时查看目录，按 Esc 退出专注。'],
  ['.editor-mode-control','边写边预览','在这里选择写作、原文或双栏。按 Ctrl+/ 可快速切换，双栏中拖动分隔线即可调整宽度。'],
  ['#more-note-tools','笔记工具都在这里','打开「⋯」可编辑属性、添加书签、调整正文宽度，也可以进入纯阅读或导出 PDF。'],
  ['main:has(#note-strip:not([hidden])) #status','确认写到了哪里','「本机草稿已备份」表示有本地副本。请按 Ctrl+S 保存到原文件，看到「已保存」再分享。'],
  ['#settings-open','换一张喜欢的纸','在「主题配色」里选手绘纸本，再点「应用主题」。按 Ctrl+, 可以重开设置。']
]
function visible(target){
  if(!target?.getClientRects().length||getComputedStyle(target).visibility==='hidden')return false
  const r=target.getBoundingClientRect()
  return r.width>0&&r.height>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1
}

export function createUsageGuide(restoreEditor){
  const dialog=el('dialog','usage-guide')
  dialog.setAttribute('aria-label','使用指南')
  const header=el('header','guide-header'),heading=el('h2','','使用指南')
  const searchBox=el('label','guide-search'),search=el('input')
  search.type='search';search.placeholder='搜索功能或快捷键';search.maxLength=120
  search.setAttribute('aria-label','搜索使用指南')
  searchBox.append(icon('search'),search)
  const close=button('',finish,'icon-btn','close')
  close.setAttribute('aria-label','关闭指南')
  header.append(heading,searchBox,close)
  const nav=el('nav','guide-nav'),content=el('section','guide-content')
  nav.setAttribute('aria-label','指南分类')
  content.tabIndex=0
  const titles=guideSections.map(({title,icon},i)=>button(title,()=>{search.value='';showSection(i)},'',icon))
  nav.append(...titles)
  let current=0
  function showSection(index){
    current=index
    const query=search.value.trim(),group=guideSections[index]
    titles.forEach((b,i)=>{
      if(!query&&i===index)b.setAttribute('aria-current','page')
      else b.removeAttribute('aria-current')
    })
    const results=query?findGuideItems(query):group.items.map(([name,body,keys])=>({name,body,keys}))
    const bar=el('div','guide-topic')
    const label=el('h3','',query?'找到 '+results.length+' 条说明':group.title)
    label.setAttribute('role','status')
    bar.append(label)
    if(!query&&index===0)bar.append(button('跟着看一遍',tour,'solid','right'))
    content.replaceChildren(bar)
    if(!results.length)content.append(el('p','guide-empty','试试「手绘」「找回」或「PDF」，也可以从左侧选择分类。'))
    for(const {title,name,body,keys} of results){
      const item=el('article'),line=el('h4','',name)
      if(keys)line.append(el('kbd','',keys))
      if(title)item.append(el('small','',title))
      item.append(line,el('p','',body))
      content.append(item)
    }
    content.scrollTop=0
  }
  search.oninput=()=>showSection(current)

  const ring=el('div','tour-target'),card=el('section','tour-card')
  const count=el('small'),title=el('h3'),body=el('p'),actions=el('div','tour-actions')
  const guide=button('使用指南',()=>browse(),'tour-index','book')
  const back=button('上一步',()=>step(-1)),next=button('下一步',()=>step(1),'solid')
  const exit=button('',finish,'icon-btn','close')
  exit.setAttribute('aria-label','结束引导')
  const text=el('div')
  text.setAttribute('aria-live','polite')
  text.append(count,title,body)
  actions.append(guide,back,next)
  card.append(exit,text,actions)
  let active=[],index=0
  function position(){
    if(!active.length||!dialog.open)return
    const target=active[index].target
    if(!visible(target)){browse();return}
    const box=target.getBoundingClientRect(),w=card.offsetWidth,h=card.offsetHeight
    Object.assign(ring.style,{left:box.left-4+'px',top:box.top-4+'px',width:box.width+8+'px',height:box.height+8+'px'})
    const clamp=(v,max)=>Math.max(12,Math.min(v,max-12))
    let x=box.left+box.width/2-w/2,y=box.bottom+16
    if(y+h+12>innerHeight){
      if(box.top>h+28)y=box.top-16-h
      else{
        x=box.left>innerWidth/2?box.left-w-16:box.right+16
        y=box.top+(box.height-h)/2
      }
    }
    card.style.left=clamp(x,innerWidth-w)+'px'
    card.style.top=clamp(y,innerHeight-h)+'px'
  }
  function step(delta){
    if(index+delta===active.length){finish();return}
    index=Math.max(0,index+delta)
    const stop=active[index]
    count.textContent='快速上手　'+(index+1)+' / '+active.length
    title.textContent=stop.title;body.textContent=stop.body
    next.textContent=index===active.length-1?'完成':'下一步'
    back.disabled=index===0
    position()
    if(active.length)next.focus({preventScroll:true})
  }
  function stopTour(){
    active=[]
    window.removeEventListener('resize',position)
    dialog.classList.remove('tour-running')
  }
  function tour(){
    active=stops.map(([selector,title,body])=>({target:document.querySelector(selector),title,body})).filter(s=>visible(s.target))
    if(!active.length){browse();return}
    index=0
    dialog.classList.add('tour-running')
    dialog.replaceChildren(ring,card)
    if(!dialog.open)dialog.showModal()
    window.addEventListener('resize',position)
    step(0)
  }
  function browse(){
    stopTour()
    dialog.replaceChildren(header,nav,content)
    search.value=''
    showSection(0)
    nav.scrollTop=0
    if(!dialog.open)dialog.showModal()
    search.focus({preventScroll:true})
  }
  function finish(){
    dialog.close()
    stopTour()
    // Chromium restores the focused element but can leave the selection in
    // the removed search input. Ask the live editor to restore its caret.
    if(document.activeElement?.matches('#editor .ProseMirror,#editor .cm-content'))restoreEditor()
  }
  dialog.oncancel=event=>{event.preventDefault();finish()}
  dialog.onkeydown=event=>{
    if(event.isComposing)return
    if(event.key==='Escape'){event.preventDefault();finish();return}
    if(!active.length)return
    if(event.key==='ArrowRight'||event.key==='ArrowLeft'){
      event.preventDefault()
      if(!event.repeat)step(event.key==='ArrowRight'?1:-1)
    }
  }
  document.body.append(dialog)
  return {browse,tour,isOpen:()=>dialog.open}
}
