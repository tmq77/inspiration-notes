import {editorViewCtx} from '@milkdown/kit/core'
import {htmlAttr} from '@milkdown/kit/preset/commonmark'
import {footnoteDefinitionSchema,footnoteReferenceSchema} from '@milkdown/kit/preset/gfm'
import {closeHistory} from '@milkdown/kit/prose/history'
import {Plugin,TextSelection} from '@milkdown/kit/prose/state'
import {InputRule} from '@milkdown/kit/prose/inputrules'
import {$inputRule,$prose} from '@milkdown/kit/utils'
import {isMarkdownComment} from './markdown-comments.mjs'
import './visual-annotations.css'

const foldLabel=label=>label.normalize('NFC').toLowerCase()
const footRef='sup[data-type="footnote_reference"]'
const footDef='dl[data-type="footnote_definition"]'
const annotate=(key,fn)=>ctx=>ctx.update(key,prev=>inner=>({...prev(inner),toDOM:fn}))
const refDOM=node=>{
  const label=node.attrs.label
  return ['sup',{'data-type':'footnote_reference','data-label':label,contenteditable:'false'},
    ['button',{type:'button','data-footnote-jump':'down','aria-label':'跳转到脚注 '+label},'['+label+']']]
}
const defDOM=node=>{
  const label=node.attrs.label
  return ['dl',{'data-type':'footnote_definition','data-label':label},
    ['dt',{contenteditable:'false'},['span','脚注 '+label],
      ['button',{type:'button','data-footnote-jump':'up','aria-label':'返回脚注 '+label+' 的引用'},'↩︎']],
    ['dd',0]]
}
const noteJumps=$prose(()=>{
  let origin=null
  const matches=(view,selector,label)=>[...view.dom.querySelectorAll(selector)]
    .filter(node=>foldLabel(node.dataset.label)===foldLabel(label))
  return new Plugin({props:{handleDOMEvents:{
    mousedown(_view,event){
      if(event.button===0&&event.target.closest?.('button[data-footnote-jump]')){event.preventDefault();return true}
      return false
    },
    click(view,event){
      const button=event.target.closest?.('button[data-footnote-jump]')
      if(!button)return false
      const down=button.dataset.footnoteJump==='down'
      const owner=button.closest(down?footRef:footDef)
      if(!owner)return false
      const matchesLabel=matches(view,down?footDef:footRef,owner.dataset.label)
      const target=(!down&&origin&&matchesLabel.includes(origin.closest(footRef)))?origin:matchesLabel[0]?.querySelector('button[data-footnote-jump]')
      if(target){
        if(down)origin=button
        target.focus({preventScroll:true})
        target.scrollIntoView({block:'nearest'})
      }
      return true
    }
  }}})
})
const liveComment=$inputRule(()=>new InputRule(/<!--[^\r\n\uFFFC]*?-->$/u,(state,match,from,to)=>{
  const {$from}=state.selection,text=match[0],type=state.schema.nodes.html
  if(!type||from<$from.start()||from>$from.pos||!isMarkdownComment(text)||!$from.parent.inlineContent)return null
  const prefix=$from.parent.textBetween(0,from-$from.start(),null,'\uFFFC')
  if((prefix.match(/\\+$/)?.[0].length??0)%2)return null
  return state.tr.replaceWith(from,to,type.create({value:text})).setStoredMarks($from.marks())
},{inCodeMark:false}))

export function installVisualAnnotations(crepe){
  crepe.editor.config(annotate(footnoteReferenceSchema.key,refDOM))
    .config(annotate(footnoteDefinitionSchema.key,defDOM))
    .config(ctx=>ctx.update(htmlAttr.key,prev=>node=>isMarkdownComment(node.attrs.value)
      ?{...prev(node),'data-note-comment':'',contenteditable:'false','aria-label':'Markdown 注释'}:prev(node)))
    .use(noteJumps).use(liveComment)
}

export function insertVisualFootnote(record,source){
  const labels=new Set([...source.matchAll(/\[\^(note-\d+)\]/ig)].map(m=>foldLabel(m[1])))
  let n=1
  while(labels.has('note-'+n))n++
  const label='note-'+n,placeholder='在这里补充脚注。'
  return record.editor.editor.action(ctx=>{
    const view=ctx.get(editorViewCtx),state=view.state,{$from,$to}=state.selection
    if(!$from.sameParent($to)||!$to.parent.inlineContent||$to.parent.type.spec.code||$to.marks().some(m=>m.type.spec.code))return false
    for(let depth=$to.depth;depth;depth--)if($to.node(depth).type.name==='footnote_definition')return false
    const {footnote_definition:def,footnote_reference:ref,paragraph}=state.schema.nodes
    if(!def||!ref||!paragraph||!$to.parent.canReplaceWith($to.index(),$to.index(),ref))return false
    const foot=def.create({label},paragraph.create(null,state.schema.text(placeholder)))
    const tr=closeHistory(state.tr).insert($to.pos,ref.create({label}))
    // Keep the trailing caret paragraph at the end. Putting it between
    // existing content and a definition would serialize it as a literal <br />.
    const tail=tr.doc.lastChild
    const pos=tr.doc.content.size-(tail?.type===paragraph&&!tail.childCount?tail.nodeSize:0)
    tr.insert(pos,foot)
    tr.setSelection(TextSelection.create(tr.doc,pos+2,pos+2+placeholder.length))
    view.dispatch(tr.scrollIntoView())
    return true
  })
}
