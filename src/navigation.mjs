import { StateEffect,StateField } from '@codemirror/state'
import { Decoration,EditorView } from '@codemirror/view'
import {foldedRanges,unfoldEffect} from '@codemirror/language'
import { editorViewCtx } from '@milkdown/kit/core'
import {findRanges,outlineOf,outlineLayout,restoreTarget,sourceLineMatch,visualLineMatch,retainFindTarget} from './navigation-model.mjs'
import {unfoldChapterTarget} from './chapter-fold.mjs'
import {mountFindReplace} from './find-replace.mjs'

const setMark=StateEffect.define()
const markField=StateField.define({
  create:()=>Decoration.none,
  update:(marks,tr)=>{
    marks=marks.map(tr.changes)
    for(const e of tr.effects)if(e.is(setMark)){
      const a=e.value
      marks=a?Decoration.set([Decoration.mark({class:'find-hit'}).range(a.from,a.to)]):Decoration.none
    }
    return marks
  },
  provide:f=>EditorView.decorations.from(f)
})
export const findDecorations=markField
const pmView=r=>r?.kind==='visual'?r.editor.editor.action(ctx=>ctx.get(editorViewCtx)):null
const selectors={visual:'.ProseMirror',preview:'#preview'}
const waitingForPreview=record=>record?.kind==='split'&&record.previewMark?.view==='preview'&&!record.sourceOnly
const headingsIn=el=>[...(el?.querySelectorAll('h1,h2,h3,h4,h5,h6')||[])]
const safeText=s=>s.trim().replace(/\s+/g,' ')
function headingNode(root,h,all=headingsIn(root)){
  const expected=el=>Number(el.tagName.slice(1))===h.depth&&(safeText(el.textContent||'')||'未命名标题')===h.label
  if(all[h.index]&&expected(all[h.index]))return all[h.index]
  const candidates=all.filter(expected)
  return candidates.length===1?candidates[0]:null
}
function visibleSegments(view){
  const segments=[]
  view.state.doc.descendants((block,base)=>{
    if(!block.isTextblock)return true
    let value='',pos=0
    const flush=()=>{if(value)segments.push({value,pos,code:block.type.name==='code_block'});value=''}
    block.forEach((child,offset)=>{
      if(!child.isText){flush();return}
      const at=base+1+offset
      if(!value)pos=at
      else if(at!==pos+value.length){flush();pos=at}
      value+=child.text
    })
    flush()
    return false
  })
  return segments
}
function jumpElement(scroller,element,offset=0,margin=12){
  if(!element||!scroller)return
  unfoldChapterTarget(element)
  const r=element.getBoundingClientRect(),p=scroller.getBoundingClientRect()
  scroller.scrollTop+=r.top-p.top+Math.min(.98,Math.max(0,offset))*r.height-margin
}
function scrollCM(view,line,margin=10,reveal=false){
  const at=view.state.doc.line(Math.max(1,Math.min(view.state.doc.lines,line))).from
  const effects=[]
  if(reveal)foldedRanges(view.state).between(at,at,(from,to)=>{
    if(from<=at&&at<to)effects.push(unfoldEffect.of({from,to}))
  })
  effects.push(EditorView.scrollIntoView(at,{y:'start',yMargin:margin}))
  view.dispatch({effects})
}

export function createNavigation({context,parse,reading,$,onMark=()=>{},canEdit=()=>true,onEdit=()=>{}}){
  let cacheText=null,items=[],listeners=null,lastPane=null,searchTimer=null,scrollTimer=null,markOn=null
  let hits=[],current=-1,capped=false,queryEpoch=0,headingIndex=0
  const replace=mountFindReplace({
    bar:$('find-bar'),anchor:$('find-close'),context,pmView,canEdit,onEdit,
    read:()=>({query:$('find-query').value,hits,index:current,capped}),
    refresh:({after=null,scroll=false}={})=>recompute(scroll,after)
  })
  const main=()=> $('editor-stage')
  const floatingOutline=()=>main().matches('.compact-outline:not(.has-side-reference)')||matchMedia('(max-width: 1080px)').matches
  const paneRoot=kind=>kind==='visual'?($('editor').querySelector(selectors.visual)||$('editor').querySelector('.paper')):$('editor').querySelector(selectors.preview)
  const scroller=kind=>kind==='source'?(context().mounted?.kind==='split'?context().mounted.editor.scrollDOM:null):paneRoot(kind)?.closest('.pane')
  const actualKind=kind=>context().mounted?.kind==='split'?(kind==='preview'&&!context().mounted?.manual?'preview':'source'):'visual'
  // The cursor mounts as a generic widget before Milkdown adds its own class.
  // Neither representation belongs in a saved document-block index.
  const bounds=kind=>[...(paneRoot(kind)?.children||[])].filter(el=>
    !el.matches('.ProseMirror-widget,.prosemirror-virtual-cursor,.milkdown-diff-placeholder'))
  function activeOutline(){
    if(context().mounted?.manual)return []
    const text=context().draft?.text||''
    if(text!==cacheText){cacheText=text;items=outlineOf(parse(text))}
    return items
  }
  function setOutline(on){
    $('outline').hidden=!on;$('outline-toggle').setAttribute('aria-expanded',String(on))
    main().classList.toggle('has-outline',on)
    if(on)paintOutline()
    else main().classList.remove('compact-outline')
  }
  function highlightHeading(index){
    headingIndex=index
    if($('outline').hidden)return
    const list=$('outline-list')
    const previous=list.querySelector('[aria-current]')
    const row=list.children[index]
    if(previous===row)return
    previous?.removeAttribute('aria-current')
    row?.setAttribute('aria-current','location')
  }
  function paintOutline(){
    const list=$('outline-list'),which=context().draft?activeOutline():[]
    const {compact,levels}=outlineLayout(which)
    main().classList.toggle('compact-outline',compact)
    const fragment=document.createDocumentFragment()
    for(const item of which){
      const b=document.createElement('button');b.type='button';b.className='outline-row';b.dataset.line=item.line
      b.style.setProperty('--level',levels[item.index])
      b.dataset.level=levels[item.index]
      b.textContent=item.label;b.title=item.label
      b.onclick=()=>jumpOutline(item)
      fragment.append(b)
    }
    if(!which.length){
      const empty=document.createElement('div');empty.className='empty';empty.textContent='这篇笔记还没有标题。';fragment.append(empty)
    }
    list.replaceChildren(fragment)
    if(which.length)highlightHeading(Math.min(headingIndex,which.length-1))
  }
  function jumpOutline(h,kind=null){
    const live=context().mounted
    if(live?.kind==='split'){
      if(!kind)live.previewMark=null
      if(!kind||kind==='source')scrollCM(live.editor,h.line,16,!kind)
      if(!kind||kind==='preview')jumpElement(scroller('preview'),headingNode(paneRoot('preview'),h),0,46)
    }else jumpElement(scroller('visual'),headingNode(paneRoot('visual'),h),0,16)
    if(!kind){
      highlightHeading(h.index)
      if(floatingOutline())setOutline(false)
    }
  }
  function forgetMark(){
    globalThis.CSS?.highlights?.delete('inspiration-find')
    if(markOn&&markOn===context().mounted){
      if(markOn.kind==='split')markOn.editor.dispatch({effects:setMark.of(null)})
      else{
        $('editor').querySelectorAll('.find-fallback').forEach(el=>el.classList.remove('find-fallback'))
      }
    }
    markOn=null
  }
  function paintHit(scroll){
    const record=context().mounted
    $('find-count').textContent=$('find-query').value?(hits.length?(current+1)+' / '+hits.length+(capped?'+':''):'0 处'):''
    $('find-prev').disabled=!hits.length;$('find-next').disabled=!hits.length
    replace.update()
    forgetMark()
    if(!record||!hits[current])return false
    const hit=hits[current];markOn=record
    if(record.kind==='split'){
      const effects=[setMark.of(hit)]
      if(scroll){
        record.previewMark=null
        foldedRanges(record.editor.state).between(hit.from,hit.to,(from,to)=>effects.push(unfoldEffect.of({from,to})))
        effects.push(EditorView.scrollIntoView(hit.from,{y:'center',x:'center'}))
      }
      record.editor.dispatch({effects})
      return true
    }else{
      const view=pmView(record)
      try{
        if(scroll){
          const {node}=view.domAtPos(hit.from,1)
          unfoldChapterTarget(node.nodeType===1?node:node.parentElement)
        }
        // Unfolding can recreate the DOM for a previously hidden block.
        const a=view.domAtPos(hit.from,1),b=view.domAtPos(hit.to,-1)
        const range=document.createRange()
        range.setStart(a.node,a.offset);range.setEnd(b.node,b.offset)
        if(globalThis.Highlight&&CSS.highlights)CSS.highlights.set('inspiration-find',new Highlight(range))
        else (a.node.parentElement||a.node)?.classList?.add('find-fallback')
        if(scroll){
          const r=range.getBoundingClientRect(),p=scroller('visual')
          if(!p||r.height<=0)return false
          p.scrollTop+=r.top-p.getBoundingClientRect().top-p.clientHeight*.3
        }
        return true
      }catch{return false}
    }
  }
  function recompute(scroll,after=null,{target,segments}={}){
    if($('find-bar').hidden)return
    const record=context().mounted,q=$('find-query').value
    const previous=hits[current]
    hits=[];current=-1;capped=false
    if(q&&record?.kind==='split'){
      const result=findRanges(record.editor.state.doc.toString(),q)
      hits=result.ranges;capped=result.capped
    }else if(q&&record?.kind==='visual'){
      let budget=5000
      for(const {value,pos} of segments??visibleSegments(pmView(record))){
        const result=findRanges(value,q,budget)
        for(const a of result.ranges)hits.push({from:a.from+pos,to:a.to+pos})
        budget-=result.ranges.length
        if(result.capped){capped=true;break}
      }
    }
    if(target)current=retainFindTarget(hits,capped,target)
    else{
      const keep=after??previous?.from
      if(hits.length)current=keep==null?0:Math.max(0,hits.findIndex(x=>x.from>=keep))
    }
    return paintHit(scroll)
  }
  function openFind(request){
    if(!context().mounted)return false
    $('find-bar').hidden=false
    const f=$('find-query')
    f.placeholder=context().mounted.kind==='split'?'查找 Markdown 原文':'查找正文'
    f.focus();f.select()
    return recompute(Boolean(request?.target),null,request)
  }
  function revealMatch({query,line}={}){
    const {mounted:record,draft}=context()
    const q=typeof query==='string'?query.trim():''
    if(!record||!draft||!q||/[\r\n]/.test(q)||!Number.isSafeInteger(line)||line<1)return false
    let target,segments
    if(record.kind==='split')target=sourceLineMatch(record.editor.state.doc,q,line)
    else if(record.kind==='visual'){
      const raw=draft.text.split(/\r\n?|\n/)[line-1]
      if(!raw||!findRanges(raw,q,1).ranges.length)return false
      segments=visibleSegments(pmView(record))
      target=visualLineMatch(parse(draft.text),segments,q,line)
    }
    if(!target)return false

    closeFind()
    $('find-query').value=q
    if(openFind({target,segments}))return true
    closeFind()
    return false
  }
  function closeFind({erase=false}={}){
    clearTimeout(searchTimer);queryEpoch++
    $('find-bar').hidden=true;replace.close()
    if(erase)$('find-query').value=''
    hits=[];current=-1;forgetMark()
  }
  function step(delta){
    if(!hits.length)return
    current=(current+delta+hits.length)%hits.length;paintHit(true)
  }
  $('find-query').oninput=()=>{
    clearTimeout(searchTimer)
    const epoch=++queryEpoch;hits=[];current=-1;paintHit(false)
    searchTimer=setTimeout(()=>{if(epoch===queryEpoch)recompute(true)},65)
  }
  $('find-query').onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return
    if(e.key==='Enter'){e.preventDefault();step(e.shiftKey?-1:1)}
  }
  $('find-prev').onclick=()=>step(-1);$('find-next').onclick=()=>step(1)
  $('find-close').onclick=()=>{closeFind();focus()}
  $('find-bar').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();closeFind();focus()}}
  // Opening a docked outline changes the line wrapping in the active pane.
  $('outline-toggle').onmousedown=event=>event.preventDefault()
  $('outline-toggle').onclick=()=>preserveViewport(()=>setOutline($('outline').hidden))
  $('editor').addEventListener('pointerdown',()=>{
    if(!$('outline').hidden&&floatingOutline())setOutline(false)
  })
  function closeOutline(){
    preserveViewport(()=>setOutline(false))
    $('outline-toggle').focus()
  }
  $('outline-close').onclick=closeOutline
  $('outline').onkeydown=e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeOutline()}
  }
  function focus(){
    const m=context().mounted
    if(m?.kind==='split')m.editor.focus()
    else pmView(m)?.focus()
  }
  function documentChanged(){
    clearTimeout(searchTimer)
    const epoch=++queryEpoch
    searchTimer=setTimeout(()=>{
      if(epoch!==queryEpoch)return
      if(!$('outline').hidden)paintOutline()
      recompute(false)
    },90)
  }
  function scheduleRemember(){
    clearTimeout(scrollTimer)
    scrollTimer=setTimeout(remember,110)
  }
  function remember(){
    clearTimeout(scrollTimer)
    const {project,rel,draft,mounted,loading}=context()
    if(!project||!rel||!draft||loading||waitingForPreview(mounted))return
    const kind=actualKind(lastPane)
    if(!mounted&&!paneRoot('visual'))return
    const p=scroller(kind)
    if(!p)return
    let index=kind==='source'?1:0,section,offset,gap,visibleHeading=0
    if(kind==='source'){
      const view=mounted.editor
      const top=p.getBoundingClientRect().top
      const block=view.lineBlockAtHeight(Math.max(0,top-view.documentTop+2))
      index=view.state.doc.lineAt(block.from).number
      if(index>1){
        const heading=activeOutline().findLast(x=>x.line<=index)
        section=heading?.section
        visibleHeading=heading?.index??0
      }
    }else if(p.scrollTop>0){
      const top=p.getBoundingClientRect().top+(kind==='preview'?34:0)+3
      const blocks=bounds(kind)
      const idx=blocks.findIndex(el=>el.getBoundingClientRect().bottom>top+16)
      index=idx<0?Math.max(0,blocks.length-1):idx
      const root=paneRoot(kind),htmlHeadings=headingsIn(root)
      let edgeHeading=null
      for(const h of activeOutline()){
        const el=headingNode(root,h,htmlHeadings)
        if(!el)continue
        const {top:y,height}=el.getBoundingClientRect()
        if(!height)continue
        if(y<=top+30){section=h.section;visibleHeading=h.index}
        if(y>=top-4&&y<=top+30)edgeHeading=el
      }
      // An outline jump leaves a small top inset. A sliver of the preceding
      // paragraph can still be visible there; save the heading, not that sliver.
      const edgeIndex=edgeHeading?blocks.indexOf(edgeHeading):-1
      if(edgeIndex>index)index=edgeIndex
      const b=blocks[index]?.getBoundingClientRect()
      if(b?.height&&b.top<top)offset=Math.min(.98,(top-b.top)/b.height)
      else if(b&&b.top>top)gap=b.top-top
    }
    highlightHeading(visibleHeading)
    const mark={rel,version:draft.version,view:kind,index,section,offset,gap}
    onMark(mark)
    if(!draft.dirty)reading.set(project.id,mark)
  }
  function preserveViewport(change,{source=true}={}){
    const ctx=context()
    if(!ctx.draft||ctx.loading){change();return}
    const kind=ctx.mounted?.kind==='split'?'preview':'visual'
    const pane=scroller(kind)
    let anchor,ratio,location
    if(pane&&pane.scrollTop>0){
      const top=pane.getBoundingClientRect().top,edge=top+(kind==='preview'?34:0)+24
      // Text blocks lie in reading order, so locate the visible block without
      // measuring every paragraph on each resize or slider tick.
      const blocks=bounds(kind)
      let lo=0,hi=blocks.length
      while(lo<hi){
        const mid=(lo+hi)>>1
        if(blocks[mid].getBoundingClientRect().bottom>edge)hi=mid;else lo=mid+1
      }
      anchor=blocks[lo]
      if(anchor){
        const box=anchor.getBoundingClientRect()
        ratio=box.height?Math.max(0,Math.min(1,(edge-box.top)/box.height)):0
        location=box.top+box.height*ratio-top
      }
    }
    const view=source&&ctx.mounted?.kind==='split'?ctx.mounted.editor:null
    const snapshot=view&&view.scrollDOM.scrollTop>0?view.scrollSnapshot():null
    const before=view?.state.doc
    change()
    const after=context()
    if(after.draft!==ctx.draft||after.mounted!==ctx.mounted||after.rel!==ctx.rel||after.project!==ctx.project)return
    if(anchor?.isConnected&&pane?.contains(anchor)){
      const box=anchor.getBoundingClientRect()
      pane.scrollTop+=box.top+box.height*ratio-pane.getBoundingClientRect().top-location
    }
    if(snapshot&&view.state.doc===before)view.dispatch({effects:snapshot})
  }
  function mount(mark=null,{preserve=false}={}){
    clearTimeout(scrollTimer)
    headingIndex=0
    listeners?.abort();listeners=new AbortController()
    const {mounted,draft,project,rel}=context()
    lastPane=mounted?.kind==='split'&&!mounted.manual&&mark?.view==='preview'?'preview':mounted?.kind==='split'?'source':'visual'
    if(mounted?.manual)setOutline(false)
    else if(!$('outline').hidden)paintOutline()
    if(!draft){setOutline(false);closeFind({erase:true});return}
    if(!mounted){closeFind();if(!paneRoot('visual'))return}
    const possible=mounted?.manual?['source']:mounted?.kind==='split'?['source','preview']:['visual']
    for(const kind of possible){
      const p=scroller(kind)
      p?.addEventListener('scroll',()=>{
        lastPane=kind;scheduleRemember()
      },{passive:true,signal:listeners.signal})
    }
    if(waitingForPreview(mounted)){
      // Keep the existing bookmark until the preview actually exists. Input
      // inside the new editor supersedes that deferred position.
      const cancel=()=>{mounted.previewMark=null}
      for(const type of ['pointerdown','wheel','keydown']){
        $('editor').addEventListener(type,cancel,{signal:listeners.signal,passive:true,once:true})
      }
    }else if(mark&&mark.rel===rel){
      // The pane is mounted. Position it before its first paint, while CodeMirror
      // can still include the scroll request in its initial viewport measurement.
      const kind=actualKind(mark.view),version=kind===mark.view?draft.version:null
      const hs=version!==mark.version&&mark.section?activeOutline():[]
      const target=restoreTarget(mark,version,hs)
      if(target.heading!==undefined)jumpOutline(hs[target.heading],kind)
      else if(kind==='source'){
        // At the top, keep the first line's padding. Aligning it to an 8px
        // margin can scroll a short source pane all the way to its end.
        if(target.index<=1)mounted.editor.scrollDOM.scrollTop=0
        else scrollCM(mounted.editor,target.index,8)
      }
      else if(target.index||target.offset||target.gap){
        const margin=(kind==='preview'?34:0)+3+(target.gap??0)
        jumpElement(scroller(kind),bounds(kind)[target.index],target.offset,margin)
      }
      scheduleRemember()
    }else if(!draft.dirty&&!preserve){
      reading.set(project.id,{rel,version:draft.version,view:lastPane,index:lastPane==='source'?1:0})
    }
    if(!$('find-bar').hidden)recompute(false)
  }
  function unmount({clear=false}={}){
    listeners?.abort();clearTimeout(scrollTimer);clearTimeout(searchTimer)
    if(clear)closeFind({erase:true});else forgetMark()
  }
  function jumpOutlineItem(item){
    if(!item||activeOutline()[item.index]!==item)return false
    jumpOutline(item)
    return true
  }
  return {openFind,revealMatch,documentChanged,mount,unmount,remember,preserveViewport,outlineSnapshot:activeOutline,jumpOutlineItem}
}
