import { undo as cmUndo,redo as cmRedo,isolateHistory } from '@codemirror/commands'
import { commandsCtx,editorViewCtx,parserCtx } from '@milkdown/kit/core'
import {
  createCodeBlockCommand,toggleBlockquoteCommand,toggleBulletListCommand,toggleEmphasisCommand,
  toggleOrderedListCommand,toggleStrongCommand,wrapInHeadingCommand,sinkListItemCommand,liftListItemCommand
} from '@milkdown/kit/preset/commonmark'
import {toggleTaskListCommand,addRowAfterCommand,addColAfterCommand} from '@milkdown/kit/preset/gfm'
import { undo as pmUndo,redo as pmRedo,closeHistory } from '@milkdown/kit/prose/history'
import { Selection } from '@milkdown/kit/prose/state'
import {deleteColumn,deleteRow,isInTable,selectionCell,TableMap} from '@milkdown/kit/prose/tables'
import { editSource,sourceBlock,sourceLink,linkText } from './editing.mjs'
import {sourceParagraph,sourceStructure,sourceCodeAt,sourceCodeIndent} from './paragraph-source.mjs'
import {sourceTableContext,sourceTableAction,sourceTableValues} from './editor-context-table.mjs'
import {applyVisualTableOrganization,captureVisualTableChart,visualTableFeatures} from './visual-table-tools.mjs'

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
  editor.dispatch({changes:edit.changes??{from,to,insert},selection:{anchor,head},scrollIntoView:true,
    userEvent:'input.format',annotations:isolateHistory.of('full')})
  return true
}
export function runEdit(record,id,{codeLanguage=''}={}){
  const {editor}=record
  if(record.kind==='split'){
    if(id==='undo'||id==='redo')return (id==='undo'?cmUndo:cmRedo)(editor)
    const {from,to}=cmSelection(editor)
    const text=editor.state.doc.toString()
    return applyCM(editor,sourceParagraph(id,text,from,to)??editSource(id,text,from,to,{codeLanguage}))
  }
  return editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx)
    if(id==='undo'||id==='redo')return (id==='undo'?pmUndo:pmRedo)(view.state,view.dispatch)
    const commands=ctx.get(commandsCtx)
    const {state}=view,{$from,$to}=state.selection
    function headingLevel(level){
      // Change only the level of a fixed heading, not its permanent anchor.
      if(level>0&&$from.sameParent($to)&&$from.parent.type.name==='heading'&&$from.parent.attrs.fixedAnchor){
        if(level===$from.parent.attrs.level)return false
        view.dispatch(closeHistory(state.tr).setNodeMarkup($from.before(),undefined,{...$from.parent.attrs,level}).scrollIntoView())
        return true
      }
      return commands.call(wrapInHeadingCommand.key,level)
    }
    if(/^h[0-6]$/.test(id))return headingLevel(Number(id[1]))
    if(id==='heading-up'||id==='heading-down'){
      if($from.parent.type.name!=='heading')return false
      const next=Math.min(6,Math.max(1,$from.parent.attrs.level+(id==='heading-up'?-1:1)))
      return next!==$from.parent.attrs.level&&headingLevel(next)
    }
    if(id==='para-before'||id==='para-after'){
      const pos=id==='para-before'?($from.depth?$from.before(1):$from.pos):($to.depth?$to.after(1):$to.pos)
      const tr=closeHistory(state.tr).insert(pos,state.schema.nodes.paragraph.create())
      tr.setSelection(Selection.near(tr.doc.resolve(pos+1),1))
      view.dispatch(tr.scrollIntoView());return true
    }
    if(id==='list-indent'||id==='list-outdent')return commands.call((id==='list-indent'?sinkListItemCommand:liftListItemCommand).key)
    if(id.startsWith('task-')){
      const item=ancestor($from,'list_item')
      if(!item||typeof item.node.attrs.checked!=='boolean')return false
      const checked=id==='task-done'||id==='task-toggle'&&!item.node.attrs.checked
      if(checked===item.node.attrs.checked)return false
      view.dispatch(closeHistory(state.tr).setNodeMarkup(item.pos,undefined,{...item.node.attrs,checked}).scrollIntoView())
      return true
    }
    if(id==='code')return $from.parent.type.name==='code_block'?false:commands.call(createCodeBlockCommand.key,codeLanguage)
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
  ['left','当前列左对齐'],['center','当前列居中'],['right','当前列右对齐'],
  ['column-move-left','当前列左移'],['column-move-right','当前列右移'],['transpose','行列互换']
])
function tableContext(state){
  if(!isInTable(state))return null
  const cell=selectionCell(state),table=cell.node(-1),start=cell.start(-1),map=TableMap.get(table)
  return {map,table,start,...map.findCell(cell.pos-start)}
}
export function tableMenuState(record){
  if(record?.kind==='split')return record.manual||record.light?null:sourceTableContext(record.editor.state)
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const scoped=tableContext(ctx.get(editorViewCtx).state)
    if(!scoped)return null
    return {rowDelete:scoped.top>0&&scoped.map.height>2,columnDelete:scoped.map.width>1,...visualTableFeatures(scoped)}
  })
}
export function applyTableAction(record,action){
  if(record?.kind==='split')return !record.manual&&!record.light&&applyCM(record.editor,sourceTableAction(sourceTableContext(record.editor.state),action))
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
    if(['column-move-left','column-move-right','transpose'].includes(action))return applyVisualTableOrganization(view,scoped,action)
    if(!['left','center','right'].includes(action))return false
    const position=scoped.map.map[scoped.left],header=scoped.table.nodeAt(position)
    if(!header||header.attrs.alignment===action)return false
    view.dispatch(closeHistory(state.tr).setNodeMarkup(scoped.start+position,undefined,{...header.attrs,alignment:action}))
    return true
  })
}

export function captureTableChart(record){
  if(record?.kind==='split'){
    if(record.manual||record.light)return null
    const {editor}=record,state=editor.state,scope=sourceTableContext(state),data=sourceTableValues(scope)
    if(!data)return null
    return {...data,insertImage(src,alt){
      if(editor.state.doc!==state.doc)return false
      const label=String(alt??'').replace(/[\r\n]+/g,' ').replace(/[\[\]\\]/g,c=>'\\'+c)
      const change=sourceBlock(state.doc.toString(),scope.to,'!['+label+']('+src+')')
      change.anchor=change.head=change.from+change.insert.length
      return applyCM(editor,change)
    }}
  }
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),scope=tableContext(view.state)
    return scope?captureVisualTableChart(view,scope):null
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


function ancestor($pos,kind){
  for(let level=$pos.depth;level>0;level--){
    const node=$pos.node(level)
    if(node.type.name===kind)return {node,pos:$pos.before(level)}
  }
  return null
}
export function insertParagraphBlock(record,markdown,expected){
  if(record?.kind==='split'){
    const {editor}=record,{to}=cmSelection(editor)
    const change=sourceBlock(editor.state.doc.toString(),to,markdown)
    // Place the caret inside the new block when it has an editable starter.
    const newline=markdown.indexOf('\n')
    if(newline>=0)change.anchor=change.head=change.from+change.insert.indexOf(markdown)+newline+1+(markdown.startsWith('> [!')?2:0)
    return applyCM(editor,change)
  }
  if(record?.kind!=='visual')return false
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state
    const parsed=ctx.get(parserCtx)(markdown)?.firstChild
    if(!parsed||expected&&!expected.includes(parsed.type.name))return false
    const {$to}=state.selection,pos=$to.depth?$to.after(1):$to.pos
    const tr=closeHistory(state.tr).insert(pos,parsed)
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(pos+1,tr.doc.content.size)),1))
    view.dispatch(tr.scrollIntoView());return true
  })
}
export function sourceSelection(record,text){
  if(record?.kind==='split')return cmSelection(record.editor)
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const {state}=ctx.get(editorViewCtx),{$from,$to}=state.selection
    if(!$from.sameParent($to))return null
    const p=$from.parent
    const parent=p.textContent
    if(!parent)return text.trim()?null:{from:0,to:0}
    const first=text.indexOf(parent)
    if(first<0||first!==text.lastIndexOf(parent))return null
    return {from:first+p.textBetween(0,$from.parentOffset).length,to:first+p.textBetween(0,$to.parentOffset).length}
  })
}
export function insertDocumentStructure(record,id,range){
  if(record?.kind!=='split')return false
  const {editor}=record,{from,to}=range??cmSelection(editor),text=editor.state.doc.toString()
  return applyCM(editor,id==='toc'?sourceBlock(text,to,'[TOC]'):sourceStructure(id,text,from,to))
}
export function codeOwner(pm,dom){
  let found=null
  pm.state.doc.descendants((node,pos)=>{
    if(found)return false
    if(node.type.name!=='code_block')return true
    const editor=pm.nodeDOM(pos)
    if(editor instanceof Element&&editor.contains(dom)&&!/^(?:plot|latex)$/i.test(node.attrs.language))found={node,pos}
    return false
  })
  return found
}
export function codeBlockContext(record){
  if(record?.kind==='split'){
    const {editor}=record,doc=editor.state.doc
    const block=sourceCodeAt(doc.toString(),doc.lineAt(editor.state.selection.main.head).from)
    if(!block)return null
    return {language:block.language.startsWith('inspiration-lines=')?'':block.language,body:block.body,apply:language=>{
      if(editor.state.doc!==doc)return false
      return applyCM(editor,editCodeLine(block,language))
    }}
  }
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state
    const selected=state.selection
    const block=ancestor(selected.$from,'code_block')??(selected.node?.type.name==='code_block'?{node:selected.node,pos:selected.from}:null)
    if(!block||/^(?:plot|latex)$/i.test(block.node.attrs.language))return null
    return {language:block.node.attrs.language,body:block.node.textContent,apply:language=>{
      if(view.state.doc!==state.doc)return false
      view.dispatch(closeHistory(view.state.tr).setNodeMarkup(block.pos,undefined,{...block.node.attrs,language}))
      return true
    }}
  })
}
function editCodeLine(block,language){
  const info=block.info.trim()
  const suffix=block.language.startsWith('inspiration-lines=')?(language?' ':'')+info:info.slice(block.language.length)
  const insert=block.prefix+language+suffix
  return {from:block.from,to:block.headTo,insert,anchor:block.from+insert.length}
}

export function indentSourceCode(record,outdent,size){
  if(record?.kind!=='split')return false
  const {editor}=record,{from,to}=cmSelection(editor)
  return applyCM(editor,sourceCodeIndent(editor.state.doc.toString(),from,to,size,outdent))
}
