import './outline-map.css'
import {buildOutlineMap,fitOutlineMap,layoutOutlineMap} from './outline-map-model.mjs'

const glyph='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="9" width="5" height="6" rx="1"/><path d="M8 12h4m0-6v12m0-12h4m-4 12h4"/><rect x="16" y="3" width="5" height="6" rx="1"/><rect x="16" y="15" width="5" height="6" rx="1"/></svg>'
const chevron='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
const iconButton=(label,icon)=>`<button type="button" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" class="icon" aria-hidden="true"><path d="${icon}"/></svg></button>`

export function mountOutlineMap({getOutline,jumpTo,getFileName,blocked=()=>false}){
  const closeOutline=document.getElementById('outline-close')
  const opener=document.createElement('button')
  opener.id='outline-map-open'
  opener.className='icon-btn'
  opener.type='button'
  opener.title='大纲思维导图'
  opener.setAttribute('aria-label','大纲思维导图')
  opener.setAttribute('aria-haspopup','dialog')
  opener.innerHTML=glyph
  closeOutline.before(opener)

  const dialog=document.createElement('dialog')
  dialog.className='outline-map'
  dialog.id='outline-map-dialog'
  dialog.setAttribute('aria-labelledby','outline-map-title')
  opener.setAttribute('aria-controls',dialog.id)
  dialog.innerHTML=`
    <header class="outline-map-head">
      <div class="outline-map-mark">${glyph}</div>
      <div class="outline-map-heading">
        <h2 id="outline-map-title">大纲思维导图</h2>
        <p class="outline-map-meta" aria-live="polite"></p>
      </div>
      <button class="icon-btn outline-map-close" type="button" aria-label="关闭思维导图" title="关闭思维导图" autofocus>
        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button>
    </header>
    <div class="outline-map-viewport" tabindex="0" role="region" aria-label="导图画布" aria-describedby="outline-map-help">
      <div class="outline-map-scene"></div>
      <p class="outline-map-empty" hidden>这篇笔记还没有标题。在正文里加个 Markdown 标题，导图就会从这里长出来。</p>
    </div>
    <footer class="outline-map-foot">
      <p id="outline-map-help">拖动 / 方向键平移 · 滚轮 / + − 缩放 · 点击标题跳转</p>
      <div class="outline-map-tools" role="group" aria-label="视图缩放">
        ${iconButton('缩小','M6 12h12')}<output aria-label="缩放比例" aria-live="off"></output>${iconButton('放大','M6 12h12m-6-6v12')}
        <button type="button" class="outline-map-fit" aria-label="适合窗口">适合窗口</button>
      </div>
    </footer>`
  document.body.append(dialog)
  const find=s=>dialog.querySelector(s)
  const viewport=find('.outline-map-viewport'),scene=find('.outline-map-scene'),meta=find('.outline-map-meta')
  const [minus,plus,fitButton]=dialog.querySelectorAll('.outline-map-tools button')
  const output=find('output'),svgNS='http://www.w3.org/2000/svg'
  let root=null,layout=null,file=null,pan=null,pointer=null
  const toggles=new Map()
  const bounds=()=>({width:viewport.clientWidth,height:viewport.clientHeight})

  function position(){
    scene.style.transform=`translate(${pan.x}px,${pan.y}px) scale(${pan.scale})`
    output.textContent=pan.scale<.01?'<1%':Math.round(100*pan.scale)+'%'
  }
  function fit({readable=false}={}){
    if(!layout||!dialog.open)return
    const size=bounds()
    pan=fitOutlineMap(layout,size)
    if(readable&&pan.scale<.52){
      const scale=.72
      pan={scale,x:24,y:size.height/2-(layout.nodes[0].y+layout.nodes[0].height/2)*scale}
    }
    position()
  }
  function zoom(by,x=bounds().width/2,y=bounds().height/2){
    const next=Math.min(2.5,Math.max(Math.min(.06,fitOutlineMap(layout,bounds()).scale),pan.scale*by))
    const ratio=next/pan.scale
    pan={scale:next,x:x-(x-pan.x)*ratio,y:y-(y-pan.y)*ratio}
    position()
  }
  function revealFocus(card){
    const within=viewport.getBoundingClientRect(),rect=card.getBoundingClientRect(),margin=12
    if(rect.left<within.left+margin)pan.x+=within.left+margin-rect.left
    else if(rect.right>within.right-margin)pan.x-=rect.right-within.right+margin
    if(rect.top<within.top+margin)pan.y+=within.top+margin-rect.top
    else if(rect.bottom>within.bottom-margin)pan.y-=rect.bottom-within.bottom+margin
    position()
  }
  function paint(){
    layout=layoutOutlineMap(root,toggles)
    scene.style.width=`${layout.width}px`
    scene.style.height=`${layout.height}px`
    const edges=document.createElementNS(svgNS,'svg')
    edges.setAttribute('class','outline-map-edges')
    edges.setAttribute('aria-hidden','true')
    edges.setAttribute('width',layout.width)
    edges.setAttribute('height',layout.height)
    const path=document.createElementNS(svgNS,'path')
    path.setAttribute('d',layout.links.map(({from,to})=>{
      const a=from.x+from.width,b=from.y+from.height/2,c=to.x,d=to.y+to.height/2,m=(a+c)/2
      return `M${a} ${b}C${m} ${b} ${m} ${d} ${c} ${d}`
    }).join(' '))
    edges.append(path)
    const fragment=document.createDocumentFragment()
    fragment.append(edges)
    for(const {node,expanded,x,y,width,height} of layout.nodes){
      const card=document.createElement('div')
      card.className='outline-map-card'
      Object.assign(card.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'})
      if(node.item){
        const button=document.createElement('button')
        button.type='button'
        button.className='outline-map-node'
        button.setAttribute('aria-label',node.label)
        button.setAttribute('aria-description',`H${node.item.depth}，第 ${node.item.line} 行`)
        button.title=`${node.label} · 第 ${node.item.line} 行`
        const level=document.createElement('span'),title=document.createElement('span')
        level.className='outline-map-level'
        level.textContent='H'+node.item.depth
        title.textContent=node.label
        button.append(level,title)
        button.onclick=()=>{
          if(file!==getFileName()||getOutline()[node.item.index]!==node.item){
            meta.textContent='大纲已更新，请关闭后重新打开。'
            return
          }
          dialog.close()
          jumpTo(node.item)
        }
        card.append(button)
        if(node.children.length){
          const toggle=document.createElement('button')
          toggle.type='button'
          toggle.className='outline-map-branch'
          toggle.dataset.node=String(node.item.index)
          toggle.setAttribute('aria-expanded',String(expanded))
          const label=`${expanded?'收起':'展开'}子标题：${node.label}`
          toggle.setAttribute('aria-label',label)
          toggle.title=`${label}（${node.descendants} 项）`
          toggle.setAttribute('aria-description',`${node.descendants} 个下级标题`)
          const count=document.createElement('span')
          count.textContent=node.descendants>999?'999+':String(node.descendants)
          toggle.innerHTML=chevron
          if(!expanded)toggle.append(count)
          toggle.onclick=()=>{
            toggles.set(node.item.index,!expanded)
            const oldY=y
            paint()
            const next=layout.nodes.find(n=>n.node===node)
            if(next)pan.y+=(oldY-next.y)*pan.scale
            position()
            scene.querySelector(`button[data-node="${node.item.index}"]`)?.focus({preventScroll:true})
          }
          card.append(toggle)
        }
        card.addEventListener('focusin',event=>{if(event.target.matches(':focus-visible'))revealFocus(card)})
      }else{
        card.classList.add('outline-map-root')
        const title=document.createElement('span')
        title.textContent=node.label
        card.append(title)
        card.title=node.label
      }
      fragment.append(card)
    }
    scene.replaceChildren(fragment)
  }
  opener.onclick=()=>{
    const selected=getFileName()
    if(!selected||blocked()||dialog.open)return
    const items=getOutline()
    file=selected
    root=buildOutlineMap(selected.split(/[\\/]/).at(-1),items)
    toggles.clear()
    meta.textContent=`${root.label} · ${items.length} 个标题`
    find('.outline-map-empty').hidden=items.length>0
    paint()
    dialog.showModal()
    fit({readable:true})
  }
  find('.outline-map-close').onclick=()=>dialog.close()
  dialog.addEventListener('close',()=>{
    if(dialog.open)return
    pointer=null
    viewport.classList.remove('is-panning')
    scene.replaceChildren()
    root=layout=file=pan=null
  })
  minus.onclick=()=>zoom(1/1.25)
  plus.onclick=()=>zoom(1.25)
  fitButton.onclick=()=>fit()
  viewport.addEventListener('wheel',event=>{
    if(!pan)return
    event.preventDefault()
    const {left,top}=viewport.getBoundingClientRect()
    zoom(Math.exp(-Math.sign(event.deltaY)*.13),event.clientX-left,event.clientY-top)
  },{passive:false})
  viewport.addEventListener('keydown',event=>{
    if(event.target!==viewport||!pan)return
    const moves={ArrowLeft:[48,0],ArrowRight:[-48,0],ArrowUp:[0,48],ArrowDown:[0,-48]}
    if(event.ctrlKey||event.metaKey||event.altKey)return
    if(moves[event.key]){
      event.preventDefault()
      const [x,y]=moves[event.key]
      pan.x+=x;pan.y+=y;position()
    }else if(['+','=','-','0'].includes(event.key)){
      event.preventDefault()
      if(event.key==='0')fit()
      else zoom(event.key==='-'?1/1.25:1.25)
    }
  })
  viewport.addEventListener('pointerdown',event=>{
    if(!pan||pointer||event.button!==0||event.target.closest('button'))return
    viewport.setPointerCapture(event.pointerId)
    viewport.classList.add('is-panning')
    pointer={id:event.pointerId,x:event.clientX-pan.x,y:event.clientY-pan.y}
  })
  viewport.addEventListener('pointermove',event=>{
    if(!pan||pointer?.id!==event.pointerId)return
    pan.x=event.clientX-pointer.x
    pan.y=event.clientY-pointer.y
    position()
  })
  viewport.addEventListener('lostpointercapture',()=>{
    pointer=null;viewport.classList.remove('is-panning')
  })
  return {isOpen:()=>dialog.open}
}
