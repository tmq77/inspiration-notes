import {icon} from './icons.mjs'
import {chapterSnapshot,projectChapterScroll,rightChapterIntent,restoreRightChapterIntent} from './chapter-sync-model.mjs'
import './chapter-sync.css'

const preferenceKey='inspiration.chapter-scroll.v1'
const end=pane=>Math.max(0,pane.scrollHeight-pane.clientHeight)
const stableHeight=(y,prior)=>Math.max(prior??0,Math.round(y))

export function mountChapterSync({editor,paper,toggleHost}){
  const doc=paper.ownerDocument,win=doc.defaultView
  const left=editor.scrollDOM,right=paper.parentElement
  // Both panes preserve their own reading anchors during a split drag.
  // Reflow scroll events (including CodeMirror compensation) are not navigation.
  const resizing=()=>right.parentElement?.dataset.resizing==='true'
  let enabled=true,revision=null,headings=[],points=null,pending=null,frame=0,recheck=0,generation=0,destroyed=false
  const expected=new Map()
  let pendingRight=null
  let storage
  try{storage=win.localStorage;enabled=storage.getItem(preferenceKey)!=='off'}catch{}
  const toggle=doc.createElement('button')
  toggle.type='button';toggle.className='chapter-sync-toggle'
  toggle.setAttribute('aria-label','按章节联动')
  toggle.append(icon('link'))
  const label=doc.createElement('span');label.textContent='章节联动';toggle.append(label)
  toggleHost.append(toggle)
  function paintToggle(){
    toggle.setAttribute('aria-pressed',String(enabled))
    toggle.title=enabled?'章节联动已开，两侧按标题对齐':'章节联动已关，两侧独立滚动'
  }
  paintToggle()
  function resetPending(){
    if(frame)win.cancelAnimationFrame(frame)
    if(recheck)win.cancelAnimationFrame(recheck)
    generation++;frame=recheck=0;pending=null;pendingRight=null;expected.clear()
  }
  function toggleSync(){
    enabled=!enabled
    paintToggle()
    if(!enabled)resetPending()
    try{storage?.setItem(preferenceKey,enabled?'on':'off')}catch{}
  }
  toggle.addEventListener('click',toggleSync)

  function previewPoints(){
    const base=right.scrollTop-right.getBoundingClientRect().top-toggleHost.offsetHeight
    const rows=[]
    for(const heading of headings){
      if(!heading.el.isConnected||!heading.el.getClientRects().length)continue
      const y=stableHeight(base+heading.el.getBoundingClientRect().top,rows.at(-1)?.right)
      rows.push({line:heading.line,right:y,key:heading.key})
    }
    return rows
  }
  function geometry(){
    if(points)return points
    const base=editor.documentTop-left.getBoundingClientRect().top+left.scrollTop
    const rows=[],source=editor.state.doc
    for(const row of previewPoints()){
      if(row.line>source.lines)continue
      const x=stableHeight(base+editor.lineBlockAt(source.line(row.line).from).top,rows.at(-1)?.left)
      rows.push({...row,left:x})
    }
    return points=rows
  }
  function apply(){
    frame=0
    if(resizing()){resetPending();return}
    if(destroyed||!enabled||!pending||revision!==editor.state.doc||!paper.isConnected)return
    const origin=pending
    pending=null
    const from=origin==='left'?left:right,to=origin==='left'?right:left
    const token=generation
    const anchors=geometry()
    if(origin==='right'&&pendingRight){
      const restored=restoreRightChapterIntent(anchors,pendingRight,end(right))
      if(restored!==null&&Math.abs(restored-right.scrollTop)>=2){
        right.scrollTop=restored
        expected.set(right,right.scrollTop)
      }
    }
    pendingRight=null
    const current=from.scrollTop
    if(origin==='left'){
      if(recheck)win.cancelAnimationFrame(recheck)
      recheck=win.requestAnimationFrame(()=>{
        recheck=0
        // CodeMirror may compensate for a newly virtualized viewport after its
        // first scroll event. Follow the settled origin without feeding back.
        if(token===generation&&revision===editor.state.doc&&Math.abs(from.scrollTop-current)>=2){
          resetGeometry();pending=origin;schedule()
        }
      })
    }
    const y=projectChapterScroll(anchors,origin,current,end(left),end(right))
    if(y===null||Math.abs(y-to.scrollTop)<2)return
    // A browser (and CodeMirror's viewport) may emit the reciprocal event on a
    // later animation frame. Compare actual offsets, not elapsed time.
    to.scrollTop=y
    expected.set(to,to.scrollTop)
  }
  function schedule(){
    if(!frame)frame=win.requestAnimationFrame(apply)
  }
  function scroll(side){
    if(resizing()){resetPending();return}
    const pane=side==='left'?left:right,ignored=expected.get(pane)
    expected.delete(pane)
    if(ignored!=null&&Math.abs(pane.scrollTop-ignored)<2)return
    if(!enabled||destroyed)return
    generation++;pending=side
    if(side==='left')pendingRight=null
    else if(revision!==editor.state.doc)pendingRight=rightChapterIntent(previewPoints(),right.scrollTop,end(right))
    if(revision===editor.state.doc)schedule()
  }
  const scrollLeft=()=>scroll('left'),scrollRight=()=>scroll('right')
  left.addEventListener('scroll',scrollLeft,{passive:true})
  right.addEventListener('scroll',scrollRight,{passive:true})
  const resetGeometry=()=>{points=null}
  const resize=new win.ResizeObserver(resetGeometry)
  for(const element of [left,editor.contentDOM,right,paper])resize.observe(element)
  const classes=new win.MutationObserver(records=>{
    if(records.some(record=>record.target.classList.contains('chapter-fold-hidden')||
      record.oldValue?.split(/\s+/).includes('chapter-fold-hidden')))resetGeometry()
  })
  classes.observe(paper,{subtree:true,attributes:true,attributeFilter:['class'],attributeOldValue:true})
  return {
    invalidate(){revision=null;resetGeometry()},
    paint(rows,text){
      if(destroyed||editor.state.doc.toString()!==text.replace(/\r\n?/g,"\n"))return
      const elements=new Map([...paper.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]')].map(el=>[el.id,el]))
      headings=chapterSnapshot(rows,elements)
      revision=editor.state.doc
      resetGeometry()
      if(enabled&&pending)schedule()
    },
    destroy(){
      destroyed=true;resetPending();classes.disconnect();resize.disconnect()
      left.removeEventListener('scroll',scrollLeft);right.removeEventListener('scroll',scrollRight)
      toggle.remove()
    },
  }
}
