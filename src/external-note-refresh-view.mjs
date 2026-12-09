import { editorViewCtx } from '@milkdown/kit/core'
import { TextSelection } from '@milkdown/kit/prose/state'
import { bookmarkAnchor, resolveBookmark, visualTextMap } from './in-note-bookmarks-model.mjs'

export function captureRefreshSelection(text,anchor,head){
  const first=bookmarkAnchor(text,anchor),last=head===anchor?first:bookmarkAnchor(text,head)
  return first&&last?{anchor:first,head:last}:null
}
export function locateRefreshSelection(text,snapshot){
  if(!snapshot)return null
  const anchor=resolveBookmark(snapshot.anchor,text)
  const head=snapshot.anchor===snapshot.head?anchor:resolveBookmark(snapshot.head,text)
  return anchor===null||head===null?null:{anchor,head}
}
function visualCoordinates(map,pos){
  const block=map.blocks.find(b=>b.from<=pos&&pos<=b.to)
  return block?block.offset+pos-block.from:null
}
function visualPosition(map,offset){
  const block=map.blocks.find(b=>b.offset<=offset&&offset<=b.offset+b.text.length)
  return block?block.from+offset-block.offset:null
}

export function captureExternalCaret(record){
  if(record?.kind==='split'&&record.editor.hasFocus){
    const {doc,selection:{main}}=record.editor.state
    const point=captureRefreshSelection(doc.toString(),main.anchor,main.head)
    return point&&{kind:'split',point}
  }
  if(record?.kind==='visual')return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx)
    if(!view.hasFocus())return null
    const {doc,selection}=view.state,map=visualTextMap(doc)
    const point=captureRefreshSelection(map.text,visualCoordinates(map,selection.anchor),visualCoordinates(map,selection.head))
    return point&&{kind:'visual',point}
  })
  return null
}
export function restoreExternalCaret(record,snapshot){
  if(!record||!snapshot||record.kind!==snapshot.kind)return false
  // A control the user focused while the editor mounted takes precedence.
  if(document.activeElement!==document.body&&document.activeElement!==document.documentElement)return false
  if(record.kind==='split'){
    const editor=record.editor
    const selection=locateRefreshSelection(editor.state.doc.toString(),snapshot.point)
    if(!selection)return false
    editor.dispatch({selection})
    editor.contentDOM.focus({preventScroll:true})
    return true
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{doc}=view.state,map=visualTextMap(doc)
    const resolved=locateRefreshSelection(map.text,snapshot.point)
    const positions=resolved&&{anchor:visualPosition(map,resolved.anchor),head:visualPosition(map,resolved.head)}
    const valid=Boolean(positions&&positions.anchor!==null&&positions.head!==null&&
      doc.resolve(positions.anchor).parent.inlineContent&&doc.resolve(positions.head).parent.inlineContent)
    if(!valid)return false
    view.dom.focus({preventScroll:true})
    view.dispatch(view.state.tr.setSelection(TextSelection.create(doc,positions.anchor,positions.head)).setMeta('addToHistory',false))
    return true
  })
}
