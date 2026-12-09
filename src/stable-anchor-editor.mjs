import {headingSchema} from '@milkdown/kit/preset/commonmark'
import {editorViewCtx} from '@milkdown/kit/core'
import {$remark} from '@milkdown/kit/utils'
import {closeHistory} from '@milkdown/kit/prose/history'
import {anchorTag,anchorLine,isStableHeadingId} from './stable-anchors.mjs'

const fixedHeadings=$remark('inspirationFixedHeading',()=>()=>tree=>{
  const out=[]
  for(let i=0;i<tree.children.length;i++){
    const node=tree.children[i],next=tree.children[i+1]
    if(node.type==='paragraph'&&next?.type==='heading'&&node.position?.start.column===1
      &&node.children?.length===2&&node.children.every(c=>c.type==='html')){
      const id=anchorLine(node.children.map(c=>c.value).join(''))
      const gap=next.position.start.line-node.position.end.line
      if(id&&(gap===1||gap===2)){
        next.fixedAnchor=id
        out.push(next)
        i++
        continue
      }
    }
    out.push(node)
  }
  tree.children=out
})
export function installStableHeadingEditor(crepe){
  crepe.editor.config(ctx=>ctx.update(headingSchema.key,original=>local=>{
    const base=original(local)
    return {
      ...base,
      attrs:{...base.attrs,fixedAnchor:{default:null,validate:'string|null'}},
      parseDOM:base.parseDOM.map(rule=>({...rule,getAttrs(el){
        const attrs=rule.getAttrs(el)
        if(attrs===false)return false
        const id=el.getAttribute('data-note-stable-heading')
        return {...attrs,fixedAnchor:isStableHeadingId(id)?id:null}
      }})),
      toDOM(node){
        const result=base.toDOM(node)
        if(isStableHeadingId(node.attrs.fixedAnchor)){
          result[1].id=node.attrs.fixedAnchor
          result[1]['data-note-stable-heading']=node.attrs.fixedAnchor
        }
        return result
      },
      parseMarkdown:{...base.parseMarkdown,runner(state,node,type){
        state.openNode(type,{level:node.depth,fixedAnchor:isStableHeadingId(node.fixedAnchor)?node.fixedAnchor:null})
        state.next(node.children)
        state.closeNode()
      }},
      toMarkdown:{...base.toMarkdown,runner(state,node){
        if(isStableHeadingId(node.attrs.fixedAnchor)){
          state.addNode('html',undefined,anchorTag(node.attrs.fixedAnchor))
        }
        base.toMarkdown.runner(state,node)
      }}
    }
  })).use(fixedHeadings)
}
export function putFixedVisualLink(record,rowIndex,id,selection,label,href){
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),{schema,doc}=view.state
    let index=0,target=null,targetPos=0
    doc.descendants((node,pos)=>{
      if(node.type.name==='heading'&&index++===rowIndex){
        target=node;targetPos=pos
      }
    })
    if(!target||target.attrs.fixedAnchor&&target.attrs.fixedAnchor!==id)return false
    const mark=schema.marks.link.create({href,title:selection.title||''})
    const {from,to}=selection,tr=closeHistory(view.state.tr)
    if(target.attrs.fixedAnchor!==id)tr.setNodeMarkup(targetPos,undefined,{...target.attrs,fixedAnchor:id})
    if(from!==to&&label===selection.label){
      tr.removeMark(from,to,schema.marks.link).addMark(from,to,mark)
    }else tr.replaceWith(from,to,schema.text(label,[mark]))
    view.dispatch(tr.scrollIntoView());return true
  })
}
