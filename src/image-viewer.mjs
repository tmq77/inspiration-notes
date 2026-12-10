import './image-viewer.css'
import {localRaster,fitImage,panImage,zoomAt,nextImage} from './image-viewer-model.mjs'

const previewSelector='img[data-note-image]'
const visualSelector='.milkdown-image-block img,.milkdown-image-inline img'
const visualHost='.milkdown-image-block,.milkdown-image-inline'
const visible=el=>el.isConnected&&el.getClientRects().length>0&&getComputedStyle(el).visibility==='visible'
const supportedRef=ref=>Boolean(ref)&&!/^\s*(?:[a-z][a-z\d+.-]*:|[\\/]|#)/i.test(ref)
const el=(tag,className,text)=>{
  const item=document.createElement(tag);item.className=className
  if(text)item.textContent=text
  return item
}
const labelFor=img=>img.alt?'查看图片：'+img.alt:'查看图片'
const control=(title,text,action)=>{
  const b=el('button','iv-button',text);b.type='button';b.title=title;b.setAttribute('aria-label',title)
  b.addEventListener('click',action)
  return b
}
export function createImageViewer(){
  const previewBindings=new WeakMap()
  let viewing=null,request=0,position={scale:1,x:0,y:0},imageSize=null,mode='fit',drag=null,hover=null
  const dialog=el('dialog','note-image-viewer')
  dialog.setAttribute('aria-label','图片查看器')
  const header=el('header','iv-header'),label=el('span','iv-label')
  const count=el('span','iv-count')
  const close=control('关闭图片查看器','关闭',()=>dismiss())
  const prev=control('上一张','‹',()=>step(-1)),next=control('下一张','›',()=>step(1))
  const fit=control('适合窗口','适合窗口',()=>setMode('fit'))
  const original=control('原始尺寸','原始尺寸',()=>setMode('original'))
  const zoomOut=control('缩小','−',()=>zoom(.8))
  const zoomIn=control('放大','＋',()=>zoom(1.25))
  const percent=el('output','iv-percent')
  const stage=el('div','iv-stage')
  const message=el('p','iv-message');message.setAttribute('role','status')
  let picture=el('img','iv-picture');picture.alt='';picture.draggable=false;picture.hidden=true
  const actions=el('div','iv-actions')
  actions.append(prev,count,next,zoomOut,percent,zoomIn,fit,original,close)
  header.append(label,actions);stage.append(picture,message);dialog.append(header,stage)
  const quick=control('查看图片','↗',()=>{if(hover)open(hover.img,quick,hover.config)})
  quick.classList.add('iv-hover');quick.hidden=true
  document.body.append(dialog,quick)
  const frame=()=>({w:stage.clientWidth,h:stage.clientHeight})
  function draw(){
    if(!imageSize)return
    picture.style.transform='translate(-50%, -50%) translate('+position.x+'px,'+position.y+'px) scale('+position.scale+')'
    percent.textContent=Math.round(position.scale*100)+'%'
    fit.setAttribute('aria-pressed',mode==='fit')
    original.setAttribute('aria-pressed',mode==='original')
    stage.classList.toggle('iv-pan',imageSize.w*position.scale>stage.clientWidth||imageSize.h*position.scale>stage.clientHeight)
  }
  function setMode(value){
    if(!imageSize)return
    mode=value;position={scale:value==='fit'?fitImage(frame(),imageSize):1,x:0,y:0};draw()
  }
  function zoom(factor,point){
    if(!imageSize)return
    mode='manual'
    position=zoomAt(frame(),imageSize,position,position.scale*factor,point);draw()
  }
  function valid(session){
    return session&&session.config.isCurrent()&&session.root.isConnected
  }
  function imageUrl(img,config){
    const direct=img.getAttribute('src')
    if(localRaster(direct))return Promise.resolve(direct)
    if(!config.resolve)return Promise.resolve('')
    return Promise.resolve().then(()=>config.resolve(img.dataset.noteImage))
  }
  async function load(){
    const ticket=++request,session=viewing,img=session.images[session.index]
    drag=null;stage.classList.remove('iv-dragging','iv-pan');imageSize=null;percent.textContent=''
    fit.setAttribute('aria-pressed','false');original.setAttribute('aria-pressed','false')
    picture.hidden=true;picture.removeAttribute('src')
    label.textContent=img.alt||'图片'
    count.textContent=(session.index+1)+' / '+session.images.length
    prev.disabled=session.index===0;next.disabled=session.index===session.images.length-1
    for(const button of [fit,original,zoomOut,zoomIn])button.disabled=true
    message.textContent='正在读取图片…';message.hidden=false
    const current=()=>ticket===request&&viewing===session&&valid(session)
    try{
      const data=await imageUrl(img,session.config)
      if(!current())return
      if(!localRaster(data))throw new Error('offline image unavailable')
      const loaded=el('img','iv-picture');loaded.alt=img.alt;loaded.draggable=false;loaded.src=data
      await loaded.decode()
      if(!current())return
      imageSize={w:loaded.naturalWidth,h:loaded.naturalHeight}
      if(!imageSize.w||!imageSize.h)throw new Error('empty image')
      picture.replaceWith(loaded);picture=loaded;message.hidden=true
      for(const button of [fit,original,zoomOut,zoomIn])button.disabled=false
      setMode('fit')
    }catch{
      if(current()){
        imageSize=null;message.textContent='无法读取这张本地图片。'
      }
    }
  }
  function open(img,origin,config){
    if(!config.isCurrent()||!visible(img))return
    const images=[...config.root.querySelectorAll(config.selector)].filter(item=>visible(item)&&config.eligible(item))
    const index=images.indexOf(img)
    if(index<0)return
    viewing={images,index,origin,root:config.root,config}
    if(!dialog.open)dialog.showModal()
    close.focus({preventScroll:true});void load()
  }
  function step(direction){
    if(!valid(viewing)){dismiss();return}
    const index=nextImage(viewing.index,direction,viewing.images.length)
    if(index===viewing.index)return
    viewing.index=index;void load()
  }
  function dismiss({restore=true}={}){
    const origin=viewing?.origin
    viewing=null;request++;imageSize=null;drag=null;picture.removeAttribute('src')
    if(dialog.open)dialog.close()
    if(restore&&origin?.isConnected&&!origin.hidden)origin.focus({preventScroll:true})
  }
  dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
  dialog.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.stopPropagation();e.preventDefault();step(e.key==='ArrowLeft'?-1:1)
    }else if(e.key==='Escape'){e.stopPropagation();e.preventDefault();dismiss()}
  })
  stage.addEventListener('wheel',e=>{
    if(!imageSize||!e.deltaY)return
    e.preventDefault()
    const b=stage.getBoundingClientRect()
    zoom(e.deltaY<0?1.15:1/1.15,{x:e.clientX-b.left-b.width/2,y:e.clientY-b.top-b.height/2})
  },{passive:false})
  stage.addEventListener('pointerdown',e=>{
    if(!imageSize||!stage.classList.contains('iv-pan')||e.button!==0)return
    e.preventDefault();stage.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX-position.x,y:e.clientY-position.y}
    stage.classList.add('iv-dragging')
  })
  stage.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId||!imageSize)return
    position=panImage(frame(),imageSize,{scale:position.scale,x:e.clientX-drag.x,y:e.clientY-drag.y});draw()
  })
  stage.addEventListener('lostpointercapture',()=>{drag=null;stage.classList.remove('iv-dragging')})
  new ResizeObserver(()=>{
    if(!imageSize)return
    if(mode==='fit')setMode('fit')
    else{position=panImage(frame(),imageSize,{...position,scale:Math.max(fitImage(frame(),imageSize),position.scale)});draw()}
  }).observe(stage)
  function bindPreview(root,{resolve,isCurrent=()=>true}={}){
    if(viewing?.root===root&&!viewing.images[viewing.index].isConnected)dismiss({restore:false})
    const config=previewBindings.get(root)??{root,selector:previewSelector,images:new WeakSet(),eligible:img=>supportedRef(img.dataset.noteImage)}
    Object.assign(config,{resolve,isCurrent});previewBindings.set(root,config)
    for(const img of root.querySelectorAll(previewSelector)){
      if(config.images.has(img)||!config.eligible(img))continue
      config.images.add(img)
      const anchor=img.closest('a[href]')
      if(anchor){
        const b=control(labelFor(img),'↗',()=>open(img,b,config))
        b.classList.add('iv-inline')
        anchor.after(b)
      }else{
        img.classList.add('iv-open')
        img.tabIndex=0;img.setAttribute('role','button');img.setAttribute('aria-label',labelFor(img))
        img.addEventListener('click',()=>open(img,img,config))
        img.addEventListener('keydown',e=>{
          if(e.key==='Enter'||e.key===' '){e.preventDefault();open(img,img,config)}
        })
      }
    }
  }
  function hideQuick(){hover=null;quick.hidden=true}
  function showQuick(img,config){
    if(!visible(img)||!config.isCurrent()||!config.eligible(img))return
    const rect=img.getBoundingClientRect()
    hover={img,config}
    quick.style.left=Math.max(8,Math.min(innerWidth-42,rect.right-40))+'px'
    quick.style.top=Math.max(8,Math.min(innerHeight-42,rect.top+8))+'px'
    quick.title=labelFor(img);quick.setAttribute('aria-label',quick.title);quick.hidden=false
  }
  function bindVisual(root,{isCurrent=()=>true}={}){
    const config={root,selector:visualSelector,isCurrent,eligible:img=>localRaster(img.getAttribute('src'))}
    root.addEventListener('pointerover',e=>{
      if(!(e.target instanceof Element))return
      const area=e.target.closest(visualHost)
      const img=area?.querySelector('img')
      if(img)showQuick(img,config)
      else if(!viewing)hideQuick()
    })
    root.addEventListener('focusin',e=>{
      const area=e.target?.closest?.(visualHost)
      const img=area?.querySelector('img')||e.target?.closest?.('a[href]')?.querySelector(visualSelector)
      if(img)showQuick(img,config)
    })
    root.addEventListener('keydown',e=>{
      if(!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.key.toLowerCase()!=='i')return
      const selection=getSelection()
      const selected=selection?.anchorNode
      const parent=selected instanceof Element?selected:selected?.parentElement
      const pmSelection=root.querySelector('.ProseMirror-selectednode,.milkdown-image-block.selected,.milkdown-image-inline.selected')
      const img=pmSelection?.querySelector('img')||parent?.closest(visualHost)?.querySelector('img')||hover?.img
      if(!img||!root.contains(img)||!config.eligible(img))return
      e.preventDefault();e.stopPropagation();open(img,e.target,config)
    })
    root.addEventListener('pointerleave',e=>{if(!viewing&&e.relatedTarget!==quick)hideQuick()})
    let scrollFrame=0
    root.closest('.pane')?.addEventListener('scroll',()=>{
      if(viewing||scrollFrame)return
      scrollFrame=requestAnimationFrame(()=>{
        scrollFrame=0
        if(viewing||!config.isCurrent())return
        const image=root.querySelector(':is('+visualHost+'):hover img')
        if(image&&config.eligible(image))showQuick(image,config)
        else if(hover?.config===config)hideQuick()
      })
    },{passive:true})
  }
  quick.addEventListener('pointerleave',e=>{
    if(!viewing&&!(e.relatedTarget instanceof Element&&e.relatedTarget.closest(visualHost)))hideQuick()
  })
  return {bindPreview,bindVisual,isOpen:()=>dialog.open,reset(){dismiss({restore:false});hideQuick()}}
}
