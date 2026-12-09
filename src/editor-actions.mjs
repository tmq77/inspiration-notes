import { undo as cmUndo,redo as cmRedo,isolateHistory } from '@codemirror/commands'
import { commandsCtx,editorViewCtx,parserCtx } from '@milkdown/kit/core'
import {
  createCodeBlockCommand,toggleBlockquoteCommand,toggleBulletListCommand,toggleEmphasisCommand,
  toggleOrderedListCommand,toggleStrongCommand,wrapInHeadingCommand
} from '@milkdown/kit/preset/commonmark'
import {toggleTaskListCommand,addRowAfterCommand,addColAfterCommand} from '@milkdown/kit/preset/gfm'
import { undo as pmUndo,redo as pmRedo,closeHistory } from '@milkdown/kit/prose/history'
import { Selection } from '@milkdown/kit/prose/state'
import {deleteColumn,deleteRow,isInTable,selectionCell,TableMap} from '@milkdown/kit/prose/tables'
import { editSource,sourceBlock,sourceLink,linkText } from './editing.mjs'

const actions={bold:toggleStrongCommand,italic:toggleEmphasisCommand,code:createCodeBlockCommand,
  quote:toggleBlockquoteCommand,bullet:toggleBulletListCommand,ordered:toggleOrderedListCommand,task:toggleTaskListCommand}
const cmSelection=editor=>editor.state.selection.main
export function focusEditor(record){
  if(record.kind==='split')record.editor.focus()
  else record.editor.editor.action(ctx=>ctx.get(editorViewCtx).focus())
}
function applyCM(editor,edit){
  if(!edit)return false
  const {from,to,insert,anchor,head}=edit
  editor.dispatch({changes:{from,to,insert},selection:{anchor,head},scrollIntoView:true,
    userEvent:'input.format',annotations:isolateHistory.of('full')})
  return true
}
export function runEdit(record,id){
  const {editor}=record
  if(record.kind==='split'){
    if(id==='undo'||id==='redo')return (id==='undo'?cmUndo:cmRedo)(editor)
    const {from,to}=cmSelection(editor)
    return applyCM(editor,editSource(id,editor.state.doc.toString(),from,to))
  }
  return editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx)
    if(id==='undo'||id==='redo')return (id==='undo'?pmUndo:pmRedo)(view.state,view.dispatch)
    const commands=ctx.get(commandsCtx)
    if(/^h[0-6]$/.test(id))return commands.call(wrapInHeadingCommand.key,Number(id[1]))
    if(actions[id])return commands.call(actions[id].key)
    return false
  })
}
function visualLink(view){
  const {from,to,$from,$to}=view.state.selection
  const parent=$from.parent,type=view.state.schema.marks.link
  if(!$from.sameParent($to)||!type)return null
  const start=$from.start()
  const runs=[]
  parent.forEach((child,offset)=>{
    if(!child.isText)return
    const mark=type.isInSet(child.marks)
    if(!mark)return
    const prev=runs.at(-1)
    if(prev&&prev.to===start+offset&&prev.href===mark.attrs.href)prev.to+=child.nodeSize
    else runs.push({from:start+offset,to:start+offset+child.nodeSize,href:mark.attrs.href,title:mark.attrs.title})
  })
  const existing=runs.find(r=>from>=r.from&&to<=r.to)
  const bounds=existing||{from,to,href:'',title:null}
  return {...bounds,label:view.state.doc.textBetween(bounds.from,bounds.to,' ')}
}
export function linkSelection(record){
  if(record.kind==='split'){
    const {from,to}=cmSelection(record.editor)
    if(record.editor.state.doc.sliceString(from,to).includes('\n'))return null
    return sourceLink(record.editor.state.doc.toString(),from,to)
  }
  return record.editor.editor.action(ctx=>visualLink(ctx.get(editorViewCtx)))
}
export function putLink(record,selection,label,href){
  const {from,to}=selection
  if(record.kind==='split'){
    const insert=linkText(label,href)
    return applyCM(record.editor,{from,to,insert,anchor:from+insert.length})
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx)
    const {schema}=view.state
    const type=schema.marks.link
    const mark=type.create({href,title:selection.title||''})
    let tr=closeHistory(view.state.tr)
    if(from!==to&&label===selection.label){
      tr.removeMark(from,to,type).addMark(from,to,mark)
    }else{
      tr.replaceWith(from,to,schema.text(label,[mark]))
    }
    view.dispatch(tr.scrollIntoView());return true
  })
}
export function putTable(record,text){
  if(record.kind==='split'){
    const {to}=cmSelection(record.editor)
    return applyCM(record.editor,sourceBlock(record.editor.state.doc.toString(),to,text))
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state
    const table=ctx.get(parserCtx)(text)?.firstChild
    if(table?.type.name!=='table')throw new Error('无法创建表格。')
    const {$to}=state.selection
    const at=$to.depth?$to.after(1):$to.pos
    const tr=closeHistory(state.tr).insert(at,table)
    if(!tr.docChanged)return false
    tr.setSelection(Selection.near(tr.doc.resolve(at+1),1))
    view.dispatch(tr.scrollIntoView());return true
  })
}


export function putPlotBlock(record,source){
  const text='```plot\n'+source+'\n```'
  if(record.kind==='split'){
    const {to}=cmSelection(record.editor)
    return applyCM(record.editor,sourceBlock(record.editor.state.doc.toString(),to,text))
  }
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state
    const code=ctx.get(parserCtx)(text)?.firstChild
    if(code?.type.name!=='code_block'||code.attrs.language!=='plot')return false
    const {$to}=state.selection
    const at=$to.depth?$to.after(1):$to.pos
    const tr=closeHistory(state.tr).insert(at,code)
    view.dispatch(tr.scrollIntoView());return true
  })
}

export const tableActions=Object.freeze([
  ['row-add','在下方插入行'],['column-add','在右侧插入列'],
  ['row-delete','删除当前行'],['column-delete','删除当前列'],
  ['left','当前列左对齐'],['center','当前列居中'],['right','当前列右对齐']
])
function tableContext(state){
  if(!isInTable(state))return null
  const cell=selectionCell(state),table=cell.node(-1),start=cell.start(-1),map=TableMap.get(table)
  return {map,table,start,...map.findCell(cell.pos-start)}
}
export function tableMenuState(record){
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const scoped=tableContext(ctx.get(editorViewCtx).state)
    if(!scoped)return null
    return {rowDelete:scoped.top>0&&scoped.map.height>2,columnDelete:scoped.map.width>1}
  })
}
export function applyTableAction(record,action){
  if(record?.kind!=='visual')return false
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state,scoped=tableContext(state)
    if(!scoped)return false
    const commands=ctx.get(commandsCtx)
    if(action==='row-add')return commands.call(addRowAfterCommand.key)
    if(action==='column-add')return commands.call(addColAfterCommand.key)
    if(action==='row-delete'||action==='column-delete'){
      const selected=state.selection
      // A multi-cell selection that touches the header cannot remove it.
      if(action==='row-delete'){
        const rangeLeft=selected.$anchorCell&&scoped.map.findCell(selected.$anchorCell.pos-scoped.start).top
        const rangeRight=selected.$headCell&&scoped.map.findCell(selected.$headCell.pos-scoped.start).top
        const removed=rangeLeft==null?1:Math.abs(rangeLeft-rangeRight)+1
        if(scoped.top===0||rangeLeft===0||rangeRight===0||scoped.map.height-removed<2)return false
      }else if(scoped.map.width<=1)return false
      const remove=action==='row-delete'?deleteRow:deleteColumn
      return remove(state,tr=>view.dispatch(closeHistory(tr)))
    }
    if(!['left','center','right'].includes(action))return false
    const position=scoped.map.map[scoped.left],header=scoped.table.nodeAt(position)
    if(!header||header.attrs.alignment===action)return false
    view.dispatch(closeHistory(state.tr).setNodeMarkup(scoped.start+position,undefined,{...header.attrs,alignment:action}))
    return true
  })
}


export function captureVisualPlot(record,owner,source){
  if(record?.kind!=='visual'||!owner)return null
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{doc}=view.state
    let pos=-1,node
    doc.descendants((n,p)=>{
      if(n.type.name==='code_block'){
        if(n.attrs.language==='plot'&&n.textContent.trim()===source.trim()&&view.nodeDOM(p)===owner){pos=p;node=n}
        return false
      }
    })
    if(pos<0)return null
    return value=>{
      if(view.state.doc!==doc)return false
      const tr=closeHistory(view.state.tr).replaceWith(pos+1,pos+node.nodeSize-1,view.state.schema.text(value))
      view.dispatch(tr.scrollIntoView());return true
    }
  })
}
export function captureSourcePlot(record,from,to,normalized){
  if(record?.kind!=='split'||record.manual||!Number.isInteger(from)||!Number.isInteger(to))return null
  const {editor}=record,{doc}=editor.state
  if(from<0||to>doc.lines||to-from<3||doc.toString()!==normalized)return null
  const open=/^(`{3,}|~{3,})[ \t]*plot[ \t]*$/.exec(doc.line(from+1).text)
  const close=doc.line(to).text.trimEnd()
  if(!open||close.length<open[1].length||close!==open[1][0].repeat(close.length))return null
  const start=doc.line(from+2).from,end=doc.line(to).from-1
  return value=>{
    if(editor.state.doc!==doc)return false
    return applyCM(editor,{from:start,to:end,insert:value,anchor:start})
  }
}
