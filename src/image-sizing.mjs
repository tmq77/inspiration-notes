import {applyImageGeometry,imageDataDimensions,imageDimensions} from './image-geometry.mjs'
import {isolateHistory} from '@codemirror/commands'
import {closeHistory} from '@milkdown/kit/prose/history'
import {Plugin,NodeSelection} from '@milkdown/kit/prose/state'
import {Decoration,DecorationSet} from '@milkdown/kit/prose/view'
import {$prose} from '@milkdown/kit/utils'
import {imageAltSize,imageSizeToken,imageSourceEntries,imageSizeChange,sizedImageAlt} from './image-sizing-model.mjs'

export const imageSizingToken=imageSizeToken
const previewSource=new WeakMap()
const scaled=n=>Number.isInteger(n)&&n>=10&&n<100
const visualImage=n=>['image','image-block'].includes(n.type.name)
const visualSize=n=>n.type.name==='image-block'
  ?Math.max(10,Math.min(100,Math.round((Number(n.attrs.ratio)||1)*100)))
  :imageAltSize(n.attrs.alt).size

export function applyImageSizing(root,text){
  if(root.id==='preview'&&typeof text==='string')previewSource.set(root,text)
  for(const img of root.querySelectorAll('img[data-note-image-width]')){
    const size=Number(img.dataset.noteImageWidth)
    if(scaled(size))img.style.setProperty('--note-image-zoom',String(size/100))
    else img.removeAttribute('data-note-image-width')
  }
}

export function installVisualImageSizing(editor,{getStagedImage=()=>null}={}){
  let decoratedDoc,decorations
  editor.editor.use($prose(()=>new Plugin({
    props:{decorations(state){
      if(state.doc===decoratedDoc)return decorations
      const items=[]
      state.doc.descendants((n,p)=>{
        if(!visualImage(n))return true
        const size=visualSize(n)
        const attrs={}
        if(scaled(size)){
          attrs.style='--note-image-zoom:'+size/100
          attrs['data-note-image-width']=String(size)
        }
        if(n.type.name==='image'){
          const {alt}=imageAltSize(n.attrs.alt)
          if(alt!==(n.attrs.alt??''))attrs['data-note-clean-alt']=alt
        }
        const staged=getStagedImage(n.attrs.src)
        const geometry=staged&&(staged.geometry??imageDimensions(staged.bytes))
        if(geometry){
          attrs['data-note-natural-width']=String(geometry.width)
          attrs['data-note-natural-height']=String(geometry.height)
        }
        if(Object.keys(attrs).length)items.push(Decoration.node(p,p+n.nodeSize,attrs))
        return false
      })
      decoratedDoc=state.doc
      decorations=DecorationSet.create(state.doc,items)
      return decorations
    }},
    view(view){
      const sources=new WeakMap()
      const clean=img=>{
        const wrapper=img.closest('[data-note-clean-alt]')
        if(wrapper&&img.alt!==wrapper.dataset.noteCleanAlt)img.alt=wrapper.dataset.noteCleanAlt
        const src=img.getAttribute('src')??'',staged=img.closest('[data-note-natural-width]')
        const width=staged?.dataset.noteNaturalWidth,height=staged?.dataset.noteNaturalHeight
        const previous=sources.get(img)
        if(previous?.src===src&&previous.width===width&&previous.height===height)return
        sources.set(img,{src,width,height})
        const geometry=staged?{width:Number(width),height:Number(height)}:imageDataDimensions(src)
        if(!applyImageGeometry(img,geometry)&&previous){img.removeAttribute('width');img.removeAttribute('height')}
      }
      const observer=new MutationObserver(records=>{
        for(const record of records){
          if(record.target.matches?.('img'))clean(record.target)
          for(const newNode of record.addedNodes){
            if(newNode.matches?.('img'))clean(newNode)
            newNode.querySelectorAll?.('img').forEach(clean)
          }
        }
      })
      view.dom.querySelectorAll('img').forEach(clean)
      observer.observe(view.dom,{subtree:true,childList:true,attributes:true,attributeFilter:['alt','src']})
      return {destroy:()=>observer.disconnect()}
    }
  })))
}

function splitTarget(record,img,root,normalizeLink){
  const preview=img.closest('#preview')
  if(!preview||!root.contains(preview)||record.manual||!img.hasAttribute('data-note-image'))return null
  const doc=record.editor.state.doc,text=doc.toString()
  if(previewSource.get(preview)!==text)return null
  const parsed=imageSourceEntries(text)
  const shown=[...preview.querySelectorAll('img[data-note-image]')]
  const entry=parsed[shown.indexOf(img)]
  if(!entry?.valid||shown.length!==parsed.length)return null
  // Validate each rendered occurrence against the Markdown source before using
  // its index, so parser differences and custom blocks cannot silently retarget.
  if(!shown.every((other,i)=>other.dataset.noteImage===normalizeLink(parsed[i].url)&&
    other.alt===parsed[i].alt&&other.title===parsed[i].title&&
    Number(other.dataset.noteImageWidth||'100')===parsed[i].size))return null
  return {size:entry.size,valid:()=>record.editor.state.doc===doc,apply(size){
    const changes=imageSizeChange(text,entry,size)
    if(!changes)return size===entry.size
    record.editor.dispatch({changes,annotations:isolateHistory.of('full'),userEvent:'input.image-size'})
    return true
  }}
}
function visualTarget(record,img,viewOf){
  const view=viewOf(record)
  if(!view?.editable||!view.dom.contains(img))return null
  const doc=view.state.doc
  let found
  doc.descendants((n,p)=>{
    if(!visualImage(n))return true
    if(view.nodeDOM(p)?.contains(img))found={n,p}
    return false
  })
  if(!found)return null
  const {n,p}=found,size=visualSize(n)
  return {size,valid:()=>view.editable&&view.state.doc===doc,apply(next){
    if(next===size)return true
    const tr=view.state.tr
    if(n.type.name==='image-block'){
      tr.setNodeAttribute(p,'ratio',next/100)
      if(n.attrs.alt===''&&next!==100)tr.setNodeAttribute(p,'alt',null)
      else if(n.attrs.alt===null&&next===100)tr.setNodeAttribute(p,'alt','')
    }else tr.setNodeAttribute(p,'alt',sizedImageAlt(imageAltSize(n.attrs.alt).alt,next))
    view.dispatch(closeHistory(tr))
    return true
  }}
}

export function mountImageSizing(root,{current,viewOf,normalizeLink,notice,blocked=()=>false,onOpen=()=>{}}){
  const dialog=document.createElement('dialog')
  dialog.className='note-image-size-dialog'
  dialog.setAttribute('aria-label','图片排版尺寸')
  dialog.innerHTML='<form><header><h2>图片排版尺寸</h2><p>按比例显示，不压缩或修改原图。</p></header><div class="note-image-size-presets" role="group" aria-label="常用尺寸"></div><label>显示比例<span><input type="number" min="10" max="100" step="1" required aria-label="显示比例"> %</span></label><footer><button class="btn" type="button">取消</button><button class="solid" type="submit">应用</button></footer></form>'
  const form=dialog.querySelector('form'),number=form.querySelector('input'),presets=form.querySelector('[role=group]')
  const cancel=form.querySelector('footer .btn')
  let pending
  for(const size of [25,50,75,100]){
    const b=document.createElement('button')
    b.type='button';b.className='btn';b.textContent=size+'%'
    b.addEventListener('click',()=>{number.value=size;selectPreset()})
    presets.append(b)
  }
  const selectPreset=()=>[...presets.children].forEach(b=>b.setAttribute('aria-pressed',String(b.textContent===number.value+'%')))
  number.addEventListener('input',selectPreset)
  cancel.addEventListener('click',()=>dialog.close())
  dialog.addEventListener('close',()=>{pending=null})
  form.addEventListener('submit',e=>{
    e.preventDefault()
    const size=Number(number.value)
    const item=pending
    if(!item)return
    if(blocked()||current()!==item.record||!item.target.valid()||!item.target.apply(size)){
      notice('图片位置已变化或当前语法不可直接调整，请重新打开图片尺寸。')
    }
    dialog.close()
  })
  document.body.append(dialog)
  const open=(e,img)=>{
    const record=current()
    if(!record||blocked()||!img||!root.contains(img))return
    let target
    try{target=record.kind==='visual'?visualTarget(record,img,viewOf):
      record.kind==='split'?splitTarget(record,img,root,normalizeLink):null}catch{return}
    if(!target)return
    e.preventDefault();e.stopImmediatePropagation();onOpen()
    pending={record,target};number.value=target.size;selectPreset();dialog.showModal();number.select()
  }
  root.addEventListener('contextmenu',e=>open(e,e.target.closest?.('img')),true)
  root.addEventListener('keydown',e=>{
    if(!((e.key==='F10'&&e.shiftKey)||e.key==='ContextMenu'))return
    const record=current()
    if(record?.kind==='split'){open(e,e.target.closest?.('img'));return}
    if(record?.kind==='visual'){
      const view=viewOf(record),sel=view?.state.selection
      if(sel instanceof NodeSelection&&visualImage(sel.node)){
        const dom=view.nodeDOM(sel.from)
        open(e,dom?.matches?.('img')?dom:dom?.querySelector?.('img'))
      }
    }
  },true)
  return {isOpen:()=>dialog.open,close:()=>dialog.close()}
}
