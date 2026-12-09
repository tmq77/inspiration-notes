import {parseNoteDestination} from './note-navigation.mjs'
import {findHeading,frontMatterRange} from './document-blocks.mjs'
import {anchorLine} from './stable-anchors.mjs'

const maxHeadingDocument=1024*1024
const maxExcerpt=4800
const maxLines=4
const maxLineCharacters=96
let nextTipId=0

export function localPeekDestination(from,href){
  if(typeof href!=='string'||/^#(?:note-footnote-(?:ref-)?\d+(?:-\d+)?|note-document-toc)$/.test(href))return null
  return parseNoteDestination(from,href)
}

function lineStart(text,n){
  if(!Number.isInteger(n)||n<0)return text.length
  let at=0
  while(n-->0){
    const end=text.indexOf('\n',at)
    if(end<0)return text.length
    at=end+1
  }
  return at
}

function lineEnd(text,at){
  const end=text.indexOf('\n',at)
  return end<0?text.length:end+1
}

function sectionBodyStart(text,at){
  const end=lineEnd(text,at)
  if(/^\uFEFF? {0,3}#{1,6}(?:[ \t]|\r?\n|$)/.test(text.slice(at,Math.min(end,at+12))))return end
  // Setext headings can occupy several lines before the underline.
  let line=end
  while(line<text.length&&line-at<maxExcerpt){
    const next=lineEnd(text,line)
    const row=text.slice(line,Math.min(next,line+maxExcerpt)).trim()
    if(!row)break
    if(/^(?:=+|-+)$/.test(row))return next
    line=next
  }
  return end
}

export function noteLinkExcerpt({text,heading='',headings}){
  if(typeof text!=='string')return {status:'missing'}
  if(heading&&text.length>maxHeadingDocument)return {status:'large'}
  const metadata=frontMatterRange(text)?.to??0
  let start=metadata,end=text.length,title=''
  if(heading||text.length<=maxHeadingDocument){
    const rows=headings(text)
    if(heading){
      const row=findHeading(rows,heading)
      if(!row)return {status:'missing'}
      title=row.label
      const index=rows.indexOf(row),next=rows.slice(index+1).find(h=>h.depth<=row.depth)
      start=sectionBodyStart(text,lineStart(text,row.line))
      if(next)end=lineStart(text,next.line)
    }else{
      const first=rows[0]
      const firstStart=first?lineStart(text,first.line):0
      if(first&&firstStart>=metadata&&firstStart-metadata<maxExcerpt){
        const before=text.slice(metadata,firstStart).trim().replace(/^\uFEFF/,'')
        if(!before||anchorLine(before)){
          title=first.label
          start=sectionBodyStart(text,firstStart)
        }
      }
    }
  }
  const lines=[]
  const limit=Math.min(end,start+maxExcerpt)
  for(const raw of text.slice(start,limit).split(/\r?\n/)){
    const line=raw.trim()
    if(!line||anchorLine(line))continue
    const chars=[...line.slice(0,(maxLineCharacters+1)*2)]
    lines.push(chars.length>maxLineCharacters?chars.slice(0,maxLineCharacters).join('')+'…':line)
    if(lines.length===maxLines)break
  }
  return {status:'ok',title,lines}
}

function linkAt(root,target){
  const link=target instanceof Element?target.closest('a[href]'):null
  return link&&root.contains(link)?link:null
}

function sameContext(a,b){return a?.projectId===b?.projectId&&a?.from===b?.from}

export function mountNoteLinkPeek({root,context,read,blocked=()=>false,headings,delay=360}){
  const doc=root.ownerDocument,win=doc.defaultView
  const id='note-link-peek-'+(++nextTipId)
  const tip=doc.createElement('aside'),title=doc.createElement('strong'),path=doc.createElement('span'),body=doc.createElement('span')
  tip.id=id;tip.className='note-link-peek';tip.setAttribute('role','tooltip');tip.hidden=true
  title.className='note-link-peek-title';path.className='note-link-peek-path';body.className='note-link-peek-body'
  tip.append(title,path,body)
  const topLayer=root.closest('dialog')||doc.body
  topLayer.append(tip)
  const listeners=new AbortController()
  const on=(target,type,fn,options={})=>target.addEventListener(type,fn,{...options,signal:listeners.signal})
  let hovered=null,focused=null,overTip=false,shown=null,snapshot=null,suppressed=null,startTimer,endTimer,epoch=0

  function detachDescription(){
    if(!shown||shown.closest('[contenteditable=true]'))return
    const ids=(shown.getAttribute('aria-describedby')||'').split(/\s+/).filter(x=>x&&x!==id)
    if(ids.length)shown.setAttribute('aria-describedby',ids.join(' '))
    else shown.removeAttribute('aria-describedby')
  }
  function close(){
    clearTimeout(startTimer);clearTimeout(endTimer);++epoch
    detachDescription();tip.hidden=true;shown=null;snapshot=null;overTip=false
  }
  function hide(){close();hovered=null;focused=null;suppressed=null}
  function current(){return hovered||focused}
  function position(link){
    const a=link.getBoundingClientRect(),r=tip.getBoundingClientRect(),edge=8,gap=5
    tip.style.left=Math.max(edge,Math.min(a.left,doc.documentElement.clientWidth-r.width-edge))+'px'
    tip.style.top=(a.bottom+gap+r.height<=win.innerHeight-edge?a.bottom+gap:Math.max(edge,a.top-gap-r.height))+'px'
  }
  function render(link,destination,result,ctx,href){
    const name=destination.file.slice(destination.file.lastIndexOf('/')+1)
    title.textContent=result.title||name
    path.textContent=destination.file
    body.textContent=result.status==='missing'?'未找到链接指向的标题。'
      :result.status==='unreadable'?'无法读取目标笔记。'
      :result.status==='large'?'目标笔记较大，请打开后查看标题。'
      :result.lines?.join('\n')||'这里暂时没有正文。'
    shown=link;snapshot={ctx,href};tip.hidden=false;position(link)
    // ProseMirror owns editable anchors; never mutate their DOM attributes.
    if(!link.closest('[contenteditable=true]')){
      const descriptions=(link.getAttribute('aria-describedby')||'').trim()
      link.setAttribute('aria-describedby',(descriptions?descriptions+' ':'')+id)
    }
  }
  function begin(link,now=false){
    clearTimeout(endTimer)
    if(!link||link===suppressed||blocked())return
    if(shown===link&&!tip.hidden)return
    const ctx=context(),href=link.getAttribute('href')
    const destination=ctx?.projectId?localPeekDestination(ctx.from,href):null
    close()
    if(!destination)return
    const request=epoch
    const execute=async()=>{
      if(request!==epoch||current()!==link)return
      const isCurrent=()=>request===epoch&&!blocked()&&root.contains(link)&&current()===link&&
        link.getAttribute('href')===href&&sameContext(context(),ctx)
      if(!isCurrent())return
      let result
      try{
        const source=await read(ctx.projectId,destination.file)
        if(!isCurrent())return
        result=noteLinkExcerpt({text:source?.text??source,heading:destination.heading,headings})
      }catch{result={status:'unreadable'}}
      if(isCurrent())render(link,destination,result,ctx,href)
    }
    if(now)void execute()
    else startTimer=win.setTimeout(execute,delay)
  }
  function leave(){
    clearTimeout(endTimer)
    endTimer=win.setTimeout(()=>{
      if(overTip)return
      const link=current()
      if(!link){close();suppressed=null}
      else if(link!==shown)begin(link,link===focused)
    },160)
  }
  on(root,'pointerover',e=>{
    if(e.pointerType==='touch')return
    const link=linkAt(root,e.target)
    if(!link||linkAt(root,e.relatedTarget)===link)return
    if(link!==focused)suppressed=null
    hovered=link;begin(link)
  })
  on(root,'pointerout',e=>{
    const link=linkAt(root,e.target)
    if(!link||linkAt(root,e.relatedTarget)===link||hovered!==link)return
    hovered=null;leave()
  })
  on(root,'focusin',e=>{
    const link=linkAt(root,e.target)
    if(!link||!link.matches(':focus-visible'))return
    suppressed=null;focused=link
    if(hovered&&hovered!==link)hovered=null
    begin(link,true)
  })
  on(root,'focusout',e=>{if(linkAt(root,e.target)===focused){focused=null;leave()}})
  on(tip,'pointerenter',()=>{overTip=true;clearTimeout(endTimer)})
  on(tip,'pointerleave',()=>{overTip=false;leave()})
  on(win,'resize',hide)
  on(win,'blur',hide)
  on(win,'scroll',e=>{if(e.target!==tip)hide()},{capture:true})
  on(win,'pointerdown',()=>{suppressed=current();close()},{capture:true})
  on(win,'keydown',e=>{
    if(e.key==='Escape'&&!tip.hidden){
      suppressed=shown;close();e.preventDefault();e.stopImmediatePropagation()
    }
  },{capture:true})

  const observer=new MutationObserver(()=>{
    if(shown&&(!root.contains(shown)||shown.getAttribute('href')!==snapshot.href||!sameContext(context(),snapshot.ctx)||blocked()))hide()
  })
  observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['href']})
  return {hide,destroy(){hide();observer.disconnect();listeners.abort();tip.remove()}}
}
