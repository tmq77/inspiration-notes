import {isolateHistory} from '@codemirror/commands'
import {RangeSet,StateEffect,StateField} from '@codemirror/state'
import {Decoration,EditorView,GutterMarker,lineNumberMarkers,ViewPlugin} from '@codemirror/view'
import {editorViewCtx,InitReady,nodesCtx} from '@milkdown/kit/core'
import {closeHistory} from '@milkdown/kit/prose/history'
import {Plugin} from '@milkdown/kit/prose/state'
import {$nodeAsync,$prose} from '@milkdown/kit/utils'
import {decodeFenceInfo,formatHighlightLines,inspectCodeFences,isHighlightableLanguage,MAX_CODE_LINES,MAX_HIGHLIGHT_SOURCE,normalizeHighlightLines,parseHighlightLines,sourceHighlightEdit,toggleHighlightLine} from './code-line-highlights.mjs'

const gutterRevealQueued=new WeakSet()
function exposeHighlightButtons(view){
  if(gutterRevealQueued.has(view))return
  gutterRevealQueued.add(view)
  requestAnimationFrame(()=>{
    gutterRevealQueued.delete(view)
    if(!view.dom.isConnected)return
    const gutter=view.dom.querySelector('.cm-lineNumbers')
    if(!gutter?.querySelector('.code-highlight-toggle'))return
    const group=gutter.closest('.cm-gutters')
    group?.removeAttribute('aria-hidden')
    for(const adjacent of group?.children??[])
      if(adjacent!==gutter&&!adjacent.querySelector('button,[tabindex="0"]'))adjacent.setAttribute('aria-hidden','true')
    for(const row of gutter.children)
      if(row.querySelector('.code-highlight-toggle'))row.removeAttribute('aria-hidden')
      else row.setAttribute('aria-hidden','true')
  })
}
class LineButton extends GutterMarker{
  constructor(row,number,label,pressed,change){super();Object.assign(this,{row,number,label,pressed,change})}
  eq(other){return this.row===other.row&&this.number===other.number&&this.label===other.label&&this.pressed===other.pressed&&this.change===other.change}
  toDOM(view){
    exposeHighlightButtons(view)
    const button=view.dom.ownerDocument.createElement('button')
    button.type='button';button.className='code-highlight-toggle'
    button.dataset.codeHighlightRow=String(this.row);button.textContent=String(this.number)
    button.setAttribute('aria-label','高亮代码第 '+this.label+' 行');button.setAttribute('aria-pressed',String(this.pressed))
    button.title=this.pressed?'取消高亮此代码行':'高亮此代码行'
    button.addEventListener('mousedown',event=>event.preventDefault())
    button.addEventListener('click',event=>{
      event.preventDefault();event.stopPropagation()
      const focused=button===button.ownerDocument.activeElement
      if(this.change(view,this.row)&&focused)requestAnimationFrame(()=>{
        const target=view.dom.querySelector('button[data-code-highlight-row="'+this.row+'"]')
        if(target&&view.dom.isConnected)target.focus({preventScroll:true})
      })
    })
    return button
  }
}
const markerLine=Decoration.line({class:'code-line-highlighted'})
function presentation(view,rows,change){
  const gutter=[],marks=[]
  const doc=view.state.doc
  let previous=0
  for(const {from,to} of view.visibleRanges){
    const start=doc.lineAt(from).number,end=doc.lineAt(to).number
    for(let number=Math.max(start,previous+1);number<=end;number++){
      const row=rows(number)
      if(!row)continue
      const pos=doc.line(number).from
      gutter.push(new LineButton(number,number,row.label,row.pressed,change).range(pos))
      if(row.pressed)marks.push(markerLine.range(pos))
    }
    previous=Math.max(previous,end)
  }
  return {gutter:RangeSet.of(gutter),marks:Decoration.set(marks)}
}
function sourceBlockFor(fences,line){
  let lo=0,hi=fences.length
  while(lo<hi){const mid=(lo+hi)>>1;if(fences[mid].startLine<=line)lo=mid+1;else hi=mid}
  const block=fences[lo-1]
  return block&&line<=block.endLine?block:null
}
const inspectSourceDoc=doc=>doc.length<=MAX_HIGHLIGHT_SOURCE?inspectCodeFences(doc.toString()):[]
const sourceFences=StateField.define({
  create:state=>inspectSourceDoc(state.doc),
  update:(current,tr)=>tr.docChanged?inspectSourceDoc(tr.state.doc):current
})
function captureSource(editor,row=editor.state.doc.lineAt(editor.state.selection.main.head).number){
  const doc=editor.state.doc
  const block=sourceBlockFor(editor.state.field(sourceFences,false)??inspectSourceDoc(doc),row)
  if(!block)return null
  return {lineCount:block.lineCount,lines:block.lines,apply(lines){
    if(editor.state.doc!==doc||editor.state.readOnly)return false
    const changes=sourceHighlightEdit(doc.toString(),block,lines)
    if(changes)editor.dispatch({changes,annotations:isolateHistory.of('full'),userEvent:'input.format'})
    return true
  }}
}
function toggleSource(editor,row){
  const block=sourceBlockFor(editor.state.field(sourceFences),row)
  const captured=block&&captureSource(editor,row)
  if(!captured||row<=block.startLine||row>block.lastLine)return false
  return captured.apply(toggleHighlightLine(captured.lines,row-block.startLine,captured.lineCount))
}
const sourceMarks=ViewPlugin.define(view=>({
  view,paint:paintSource(view),
  update(update){if(update.docChanged||update.viewportChanged)this.paint=paintSource(update.view)}
}),{decorations:instance=>instance.paint.marks})
function paintSource(view){
  const fences=view.state.field(sourceFences)
  return presentation(view,row=>{
    const block=sourceBlockFor(fences,row)
    if(!block||row<=block.startLine||row>block.lastLine)return null
    const label=row-block.startLine
    return {label,pressed:block.lines.includes(label)}
  },toggleSource)
}
export const sourceCodeLineHighlights=[
  sourceFences,sourceMarks,lineNumberMarkers.compute([sourceFences],state=>sourceGutter(state))
]
function sourceGutter(state){
  // Gutter markers must be available before view plugins initialize, and must
  // use the immutable state rather than a stale viewport snapshot.
  const ranges=[]
  for(const block of state.field(sourceFences)){
    if(ranges.length+block.lineCount>6000)break
    const highlighted=new Set(block.lines)
    for(let row=block.startLine+1;row<=block.lastLine;row++){
      const label=row-block.startLine
      ranges.push(new LineButton(row,row,label,highlighted.has(label),toggleSource).range(state.doc.line(row).from))
    }
  }
  return RangeSet.of(ranges)
}

function visualInfo(node){
  return {language:node.attrs.language||'',meta:node.attrs.codeMetadata||'',
    lines:parseHighlightLines(node.attrs.codeHighlightedLines||'')??[]}
}
function captureVisual(view,node,pos){
  if(!node||node.type.name!=='code_block'||!isHighlightableLanguage(node.attrs.language))return null
  const state=view.state
  const lineCount=node.textContent?node.textContent.split('\n').length:0
  if(!lineCount||lineCount>MAX_CODE_LINES)return null
  return {lineCount,lines:normalizeHighlightLines(visualInfo(node).lines,lineCount),apply(lines){
    if(view.state.doc!==state.doc||!view.editable)return false
    const value=formatHighlightLines(normalizeHighlightLines(lines,lineCount))
    if(value!==(node.attrs.codeHighlightedLines||''))view.dispatch(closeHistory(view.state.tr).setNodeAttribute(pos,'codeHighlightedLines',value))
    return true
  }}
}
const pmEditors=new WeakMap()
function visualOwner(editor){
  const shell=editor.dom.closest('.milkdown-code-block')
  const view=shell&&pmEditors.get(shell.closest('.ProseMirror'))
  if(!view)return null
  let pos
  try{
    const near=view.posAtDOM(shell,0)
    const container=view.state.doc.resolve(near)
    const candidates=[near,near-1]
    for(let level=container.depth;level>0;level--)candidates.push(container.before(level))
    pos=candidates.find(p=>p>=0&&view.nodeDOM(p)===shell)
  }catch{}
  if(pos==null)view.state.doc.descendants((node,at)=>{
    if(pos!=null)return false
    if(node.type.name==='code_block'){
      if(view.nodeDOM(at)===shell)pos=at
      return false
    }
    return true
  })
  return pos==null?null:{view,pos,node:view.state.doc.nodeAt(pos)}
}
function toggleVisual(editor,row){
  const owner=visualOwner(editor),captured=owner&&captureVisual(owner.view,owner.node,owner.pos)
  if(!captured||row>captured.lineCount)return false
  return captured.apply(toggleHighlightLine(captured.lines,row,captured.lineCount))
}
const visualLineState=StateEffect.define()
const visualField=StateField.define({
  create:()=>({enabled:false,lines:[]}),
  update(value,tr){for(const e of tr.effects)if(e.is(visualLineState))value=e.value;return value}
})
const visualMarks=ViewPlugin.define(view=>{
  const refresh=requestAnimationFrame(()=>{if(view.dom.isConnected)refreshVisualEditor(view)})
  return {view,paint:paintVisual(view),update(update){
    if(update.docChanged||update.viewportChanged||update.startState.field(visualField)!==update.state.field(visualField))this.paint=paintVisual(update.view)
  },destroy(){cancelAnimationFrame(refresh)}}
},{decorations:instance=>instance.paint.marks})
function paintVisual(view){
  const {enabled,lines}=view.state.field(visualField)
  const marked=new Set(lines)
  return presentation(view,row=>enabled?{label:row,pressed:marked.has(row)}:null,toggleVisual)
}
export const visualCodeLineHighlights=[
  visualField,visualMarks,
  lineNumberMarkers.compute([visualField,'doc'],state=>{
    const {enabled,lines}=state.field(visualField)
    if(!enabled||state.doc.lines>MAX_CODE_LINES)return RangeSet.empty
    const marked=new Set(lines)
    return RangeSet.of(Array.from({length:state.doc.lines},(_,i)=>{
      const row=i+1
      return new LineButton(row,row,row,marked.has(row),toggleVisual).range(state.doc.line(row).from)
    }))
  })
]
function refreshVisualEditor(editor){
  if(!editor?.state.field(visualField,false)||editor.state.readOnly)return
  const owner=visualOwner(editor),captured=owner&&captureVisual(owner.view,owner.node,owner.pos)
  const next={enabled:Boolean(captured),lines:captured?.lines??[]}
  const before=editor.state.field(visualField)
  if(before.enabled!==next.enabled||before.lines.join(',')!==next.lines.join(','))
    editor.dispatch({effects:visualLineState.of(next)})
}
const visualRefresh=$prose(()=>new Plugin({
  view(view){
    pmEditors.set(view.dom,view)
    let frame=0
    function refresh(){
      if(frame)return
      frame=requestAnimationFrame(()=>{
        frame=0
        for(const container of view.dom.querySelectorAll('.notes-code-editor'))
          refreshVisualEditor(EditorView.findFromDOM(container))
      })
    }
    refresh()
    return {update(view,previous){if(view.state.doc!==previous.doc)refresh()},destroy(){cancelAnimationFrame(frame);pmEditors.delete(view.dom)}}
  }
}))
// Crepe's enabled LaTeX feature replaces the commonmark code_block spec.
// Extend the effective spec at schema assembly instead of mutating the
// shadowed commonmark configuration.
const visualCodeSchema=$nodeAsync('code_block',async ctx=>{
  await ctx.wait(InitReady)
  const base=ctx.get(nodesCtx).find(([name])=>name==='code_block')?.[1]
  if(!base)throw new Error('Missing code block schema')
  return {...base,attrs:{...base.attrs,codeMetadata:{default:'',validate:'string'},codeHighlightedLines:{default:'',validate:'string'}},
    parseMarkdown:{...base.parseMarkdown,runner(state,node,type){
      const info=decodeFenceInfo([node.lang,node.meta].filter(Boolean).join(' '))
      if(!info.valid||!isHighlightableLanguage(info.language)){
        state.openNode(type,{language:node.lang??'',codeMetadata:node.meta??''})
      }else{
        state.openNode(type,{language:info.language,codeMetadata:info.meta,codeHighlightedLines:formatHighlightLines(info.lines)})
      }
      if(node.value)state.addText(node.value)
      state.closeNode()
    }},
    toMarkdown:{...base.toMarkdown,runner(state,node){
      const {language,lines,meta}=visualInfo(node)
      if(language.toLowerCase()==='latex')return base.toMarkdown.runner(state,node)
      const range=formatHighlightLines(lines)
      const lang=language||(!meta&&range?'inspiration-lines='+range:'')
      const tail=[meta,range&&lang===language?'inspiration-lines='+range:''].filter(Boolean).join(' ')
      state.addNode('code',undefined,node.textContent,{lang,meta:tail||undefined})
    }}
  }
},'InspirationCodeLineSchema')
export function installVisualCodeLineHighlights(crepe){
  crepe.editor.use(visualCodeSchema).use(visualRefresh)
}
export function captureCodeLineHighlights(record){
  if(record?.kind==='split')return captureSource(record.editor)
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{selection}=view.state
    if(selection.node?.type.name==='code_block')return captureVisual(view,selection.node,selection.from)
    const {$from}=selection
    for(let depth=$from.depth;depth>0;depth--){
      const node=$from.node(depth)
      if(node.type.name==='code_block')return captureVisual(view,node,$from.before(depth))
    }
    return null
  })
}
