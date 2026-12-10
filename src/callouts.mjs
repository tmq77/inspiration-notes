import {remarkStringifyOptionsCtx} from '@milkdown/kit/core'
import {Plugin,Selection} from '@milkdown/kit/prose/state'
import {$nodeSchema,$prose,$remark} from '@milkdown/kit/utils'

export const calloutKinds=Object.freeze({note:'备注',tip:'提示',important:'重要',warning:'警告',caution:'谨慎'})
const marker=/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][\t ]*(?:\n|$)/i
const markerLine=/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][\t ]*\\?[\t ]*$/i
const kindOf=value=>typeof value==='string'&&Object.hasOwn(calloutKinds,value)?value:null

// The Markdown grammar remains a normal blockquote. Only a dedicated marker line
// at the start of the quote is special; escaped, inline-code and other uses stay literal.
export function markdownCallouts(md){
  md.core.ruler.after('inline','inspiration_callouts',state=>{
    const tokens=state.tokens;
    for(let i=0;i+2<tokens.length;i++){
      const quote=tokens[i],p=tokens[i+1],inline=tokens[i+2]
      if(quote.type!=='blockquote_open'||p.type!=='paragraph_open'||inline.type!=='inline')continue
      const m=markerLine.exec(inline.content.split('\n',1)[0])
      const first=inline.children?.[0]
      if(!m||first?.type!=='text'||first.content.toLowerCase().trimEnd()!==('[!'+m[1]+']').toLowerCase())continue
      const br=inline.children[1]
      if(br&&br.type!=='softbreak'&&br.type!=='hardbreak')continue
      const kind=m[1].toLowerCase()
      quote.attrJoin('class','note-callout')
      quote.attrSet('data-note-callout',kind)
      inline.children.splice(0,br?2:1)
      if(!inline.children.length&&tokens[i+3]?.type==='paragraph_close')tokens.splice(i+1,3)
    }
  })
  const render=md.renderer.rules.blockquote_open
  md.renderer.rules.blockquote_open=(tokens,i,options,env,self)=>{
    const kind=kindOf(tokens[i].attrGet('data-note-callout'))
    const open=render?render(tokens,i,options,env,self):self.renderToken(tokens,i,options)
    return kind?open.trimEnd()+'\n<div class="callout-heading">'+calloutKinds[kind]+'</div>\n':open
  }
}

export function remarkCallouts(){
  return (tree,file)=>{
    if(typeof file?.value!=='string')return
    const source=file.value
    function visit(node){
      if(node.type==='blockquote'){
        const paragraph=node.children?.[0]
        const first=paragraph?.children?.[0]
        const m=paragraph?.type==='paragraph'&&first?.type==='text'&&marker.exec(first.value)
        const offset=first?.position?.start?.offset??paragraph?.position?.start?.offset
        // MDAST decodes escapes in text nodes: consult the source line as well.
        const lineEnd=Number.isInteger(offset)?source.indexOf('\n',offset):-1
        if(m&&Number.isInteger(offset)&&markerLine.test(source.slice(offset,lineEnd<0?source.length:lineEnd).replace(/\r$/,''))){
          node.type='noteCallout'
          node.kind=m[1].toLowerCase()
          const tail=first.value.slice(m[0].length)
          if(tail)first.value=tail
          else{
            paragraph.children.shift()
            if(paragraph.children[0]?.type==='break')paragraph.children.shift()
          }
          if(!paragraph.children.length)node.children.shift()
        }
      }
      node.children?.forEach(visit)
    }
    visit(tree)
  }
}

export function stringifyCallout(node,_parent,state,info){
  const kind=kindOf(node.kind)??'note'
  const prefix='> [!'+kind.toUpperCase()+']'
  const exit=state.enter('blockquote')
  const tracker=state.createTracker(info)
  tracker.move('> ')
  tracker.shift(2)
  const content=state.containerFlow({type:'blockquote',children:node.children},tracker.current())
  exit()
  return content?prefix+'\n>\n'+state.indentLines(content,(line,_i,blank)=>'>'+(blank?'':' ')+line):prefix
}

const calloutSchema=$nodeSchema('note_callout',()=>({
  attrs:{kind:{default:'note'}},
  content:'block+',
  group:'block',
  defining:true,
  parseDOM:[{
    tag:'blockquote[data-note-callout]',
    contentElement:'.callout-body',
    getAttrs:el=>kindOf(el.getAttribute('data-note-callout'))?{kind:el.getAttribute('data-note-callout')}:false
  }],
  toDOM:node=>{
    const kind=kindOf(node.attrs.kind)??'note'
    return ['blockquote',{'data-note-callout':kind,class:'note-callout'},
      ['div',{class:'callout-heading',contenteditable:'false'},calloutKinds[kind]],
      ['div',{class:'callout-body'},0]]
  },
  parseMarkdown:{
    match:node=>node.type==='noteCallout',
    runner:(state,node,type)=>{
      const children=node.children.length?node.children:[{type:'paragraph',children:[]}]
      state.openNode(type,{kind:kindOf(node.kind)??'note'}).next(children).closeNode()
    }
  },
  toMarkdown:{
    match:node=>node.type.name==='note_callout',
    runner:(state,node)=>{
      state.openNode('noteCallout',undefined,{kind:node.attrs.kind})
      // The empty editor paragraph is a caret target, not an authored HTML break.
      const onlyPlaceholder=node.childCount===1&&node.firstChild.type.name==='paragraph'&&!node.firstChild.childCount
      if(!onlyPlaceholder)state.next(node.content)
      state.closeNode()
    }
  }
}))
const calloutHeadingFocus=$prose(()=>new Plugin({
  props:{handleDOMEvents:{mousedown(view,event){
    if(event.button!==0||!view.editable)return false
    const heading=event.target.closest?.('.callout-heading')
    const body=heading?.nextElementSibling??(event.target.matches?.('blockquote[data-note-callout]')
      ?event.target.querySelector(':scope > .callout-body'):null)
    if(!body?.matches('.callout-body'))return false
    const start=view.posAtDOM(body,0),$start=view.state.doc.resolve(start)
    const selection=Selection.findFrom($start,1,true)
    if($start.parent.type.name!=='note_callout'||!selection||selection.from>=$start.end())return false
    event.preventDefault()
    view.dispatch(view.state.tr.setSelection(selection))
    view.focus()
    return true
  }}}
}))
const calloutRemark=$remark('inspirationCallouts',()=>remarkCallouts)
export function installCalloutEditor(crepe){
  crepe.editor.config(ctx=>{
    ctx.update(remarkStringifyOptionsCtx,options=>({...options,handlers:{...options.handlers,noteCallout:stringifyCallout}}))
  }).use(calloutRemark).use(calloutSchema).use(calloutHeadingFocus)
}
