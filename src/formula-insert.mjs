import {isolateHistory} from '@codemirror/commands'
import {editorViewCtx} from '@milkdown/kit/core'
import {closeHistory} from '@milkdown/kit/prose/history'
import {Selection} from '@milkdown/kit/prose/state'
import {formulaSourceEdit} from './formula-builder-model.mjs'

export function captureFormulaInsertion(record,md){
  if(record?.kind==='split'&&!record.manual&&!record.light){
    const editor=record.editor,{doc,selection}=editor.state
    const location={from:selection.main.from,to:selection.main.to}
    const text=doc.toString()
    return formula=>{
      if(editor.state.doc!==doc)return false
      const edit=formulaSourceEdit(text,location,formula,md)
      if(!edit)return false
      const {from,to,insert,anchor,head}=edit
      editor.dispatch({changes:{from,to,insert},selection:{anchor,head},scrollIntoView:true,
        userEvent:'input.format',annotations:isolateHistory.of('full')})
      return true
    }
  }
  if(record?.kind!=='visual')return null
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{doc,selection}=view.state
    const {from,to,$from,$to}=selection
    return ({latex,mode})=>{
      if(view.state.doc!==doc||$from.parent.type.spec.code||$to.parent.type.spec.code)return false
      const {schema}=view.state
      const tr=closeHistory(view.state.tr)
      if(mode==='inline'){
        const type=schema.nodes.math_inline
        if(!type||!$from.sameParent($to)||!$from.parent.inlineContent||
          !$from.parent.canReplaceWith($from.index(),$from.indexAfter(),type))return false
        tr.replaceWith(from,to,type.create({value:latex}))
        tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(to)),1))
      }else if(mode==='block'){
        const type=schema.nodes.code_block
        const index=$to.depth?$to.indexAfter(0):$to.index(0)
        if(!type||!doc.canReplaceWith(index,index,type))return false
        const at=$to.depth?$to.after(1):$to.pos
        tr.insert(at,type.create({language:'latex'},schema.text(latex)))
      }else return false
      if(!tr.docChanged)return false
      view.dispatch(tr.scrollIntoView())
      return true
    }
  })
}
