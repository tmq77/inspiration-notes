import MarkdownIt from 'markdown-it'
import {remarkStringifyOptionsCtx} from '@milkdown/kit/core'
import {inlineCodeInputRule,inlineCodeSchema} from '@milkdown/kit/preset/commonmark'
import {remarkGFMPlugin,strikethroughInputRule,strikethroughSchema} from '@milkdown/kit/preset/gfm'
import {markRule} from '@milkdown/kit/prose'
import {InputRule} from '@milkdown/kit/prose/inputrules'
import {Plugin} from '@milkdown/kit/prose/state'
import {$inputRule,$markSchema,$prose,$remark} from '@milkdown/kit/utils'

const specs=[
  {delimiter:'~',ast:'noteSubscript',tag:'sub',max:120,allowSpace:false},
  {delimiter:'^',ast:'noteSuperscript',tag:'sup',max:120,allowSpace:false},
  {delimiter:'==',ast:'noteHighlight',tag:'mark',className:'note-inline-highlight',max:512,allowSpace:true}
]
const byFirst=new Map(specs.map(spec=>[spec.delimiter[0],spec]))
const http=/^https?:\/\//i
// Don't consume syntax which could start a separate Markdown child, e.g. code or math.
const syntax=/[\\\x60\[\]<>$*_]/u
const whitespace=/\s/u
const valid=(spec,char)=>char!==spec.delimiter[0]&&!/[\r\n\t]/u.test(char)&&!syntax.test(char)&&
  (spec.allowSpace||!whitespace.test(char))
const noWhitespace=char=>!!char&&!whitespace.test(char)
const setupLinks=md=>{
  md.linkify.set({fuzzyLink:false,fuzzyEmail:false,fuzzyIP:false})
    .add('ftp:',null).add('mailto:',null).add('//',null)
  return md
}
const linkParser=setupLinks(new MarkdownIt())
const safeHref=value=>http.test(value)?linkParser.normalizeLink(value):null

function matchSpan(src,pos,end){
  const spec=byFirst.get(src[pos])
  if(!spec||src[pos-1]===src[pos]||!src.startsWith(spec.delimiter,pos))return null
  const from=pos+spec.delimiter.length
  if(!noWhitespace(src[from]))return null
  for(let to=from;to<Math.min(end,from+spec.max+1);to++){
    const char=src[to]
    if(char===spec.delimiter[0]){
      const after=to+spec.delimiter.length
      if(to===from||after>end||src[after]===char||!noWhitespace(src[to-1])||!src.startsWith(spec.delimiter,to))return null
      return {spec,from,to,after}
    }
    if(!valid(spec,char))return null
  }
  return null
}

export function markdownInlineExtensions(md){
  setupLinks(md)
  md.options.linkify=true
  md.inline.ruler.after('escape','inspiration_inline_typography',(state,silent)=>{
    const span=matchSpan(state.src,state.pos,state.posMax)
    if(!span)return false
    const {spec,from,to,after}=span
    if(!silent){
      const start=state.push(spec.ast+'_open',spec.tag,1)
      if(spec.className)start.attrSet('class',spec.className)
      state.push('text','',0).content=state.src.slice(from,to)
      state.push(spec.ast+'_close',spec.tag,-1)
    }
    state.pos=after
    return true
  })
}

// Parse the same bounded inline constructs in Crepe's remark pipeline. By
// participating in tokenization, escaped delimiters and code never become marks.
function tokenizeSpec(spec){
  return {
    name:spec.ast,
    previous(code){return code!==spec.delimiter.charCodeAt(0)},
    tokenize(effects,ok,nok){
      const marker=spec.delimiter.charCodeAt(0)
      let size=0,run=0,last=''
      return start
      function start(code){
        effects.enter(spec.ast)
        effects.enter('noteDelimiter')
        return opener(code)
      }
      function opener(code){
        if(code!==marker)return nok(code)
        effects.consume(code)
        if(++run<spec.delimiter.length)return opener
        effects.exit('noteDelimiter')
        effects.enter('data')
        return body
      }
      function body(code){
        if(code===marker){
          if(!size||!noWhitespace(last))return nok(code)
          effects.exit('data')
          effects.enter('noteDelimiter')
          run=0
          return closer(code)
        }
        // Micromark represents whitespace and line endings with negative codes.
        if(code===null||code<0||size>=spec.max)return nok(code)
        const char=String.fromCharCode(code)
        if(!valid(spec,char)||(!size&&!noWhitespace(char)))return nok(code)
        last=char;size++
        effects.consume(code)
        return body
      }
      function closer(code){
        if(code!==marker)return nok(code)
        effects.consume(code)
        if(++run<spec.delimiter.length)return closer
        effects.exit('noteDelimiter')
        effects.exit(spec.ast)
        return end
      }
      function end(code){return code===marker?nok(code):ok(code)}
    }
  }
}

function isBareRemarkLink(node,source){
  if(node.type!=='link'||node.title||node.children?.length!==1||node.children[0].type!=='text')return false
  const offset=node.position?.start?.offset
  if(!Number.isInteger(offset))return true
  // Delimited autolinks and authored link labels remain ordinary links.
  return source[offset]!=='['&&source[offset]!=='<'
}

function replaceBareLinks(value){
  if(!/https?:\/\//i.test(value))return [{type:'text',value}]
  const matches=linkParser.linkify.match(value)??[]
  let start=0
  const result=[]
  for(const match of matches){
    const raw=value.slice(match.index,match.lastIndex)
    const href=safeHref(raw)
    if(!href)continue
    if(start<match.index)result.push({type:'text',value:value.slice(start,match.index)})
    result.push({type:'noteBareLink',raw,href,children:[{type:'text',value:raw}]})
    start=match.lastIndex
  }
  if(start<value.length)result.push({type:'text',value:value.slice(start)})
  return result
}

function matchRemarkLinks(tree,file){
  const source=typeof file?.value==='string'?file.value:''
  function walk(node){
    if(!node.children||['link','linkReference','image','imageReference'].includes(node.type))return
    const next=[]
    let plain=''
    function flush(){
      if(plain)next.push(...replaceBareLinks(plain))
      plain=''
    }
    for(const child of node.children){
      if(child.type==='text'||isBareRemarkLink(child,source)){
        plain+=child.type==='text'?child.value:child.children[0].value
      }else{
        flush()
        walk(child)
        next.push(child)
      }
    }
    flush()
    node.children=next
  }
  walk(tree)
}

export function remarkInlineExtensions(){
  const data=this.data()
  ;(data.micromarkExtensions??=[]).push({
    text:Object.fromEntries(specs.map(spec=>[spec.delimiter.charCodeAt(0),tokenizeSpec(spec)])),
    // GFM's tokenizer can consume a link label's closing bracket. We
    // recognize plain HTTP(S) URLs only after the Markdown tree is parsed.
    disable:{null:['wwwAutolink','protocolAutolink','emailAutolink']}
  })
  ;(data.fromMarkdownExtensions??=[]).push({
    enter:Object.fromEntries(specs.map(({ast})=>[ast,function(token){this.enter({type:ast,children:[]},token)}])),
    exit:Object.fromEntries(specs.map(({ast})=>[ast,function(token){this.exit(token)}]))
  })
  return matchRemarkLinks
}

const handlers=Object.fromEntries(specs.map(spec=>[spec.ast,(node,_parent,state,info)=>{
  const seq=spec.delimiter
  if(node.children?.every(child=>child.type==='text')){
    const literal=seq+node.children.map(child=>child.value).join('')+seq
    if(matchSpan(literal,0,literal.length)?.after===literal.length)return literal
  }
  const tracker=state.createTracker(info)
  tracker.move(seq)
  return seq+state.containerPhrasing(node,{...tracker.current(),before:seq,after:seq})+seq
}]))
handlers.noteBareLink=(node,parent,state,info)=>{
  if(node.children?.length===1&&node.children[0].type==='text'&&node.children[0].value===node.raw&&safeHref(node.raw)===node.href){
    return node.raw
  }
  return state.handlers.link({...node,type:'link',url:node.href},parent,state,info)
}

export function inlineRemarkOptions(options){
  const unsafe=[
    // Escaped or malformed tokens loaded as literal text must not accidentally
    // turn into a styled mark when a neighboring part of the line is edited.
    {character:'^',inConstruct:'phrasing',notInConstruct:['autolink','destinationRaw','destinationLiteral']},
    {character:'=',after:'=',inConstruct:'phrasing',notInConstruct:['autolink','destinationRaw','destinationLiteral']}
  ]
  return {...options,handlers:{...options.handlers,...handlers},unsafe:[...(options.unsafe??[]),...unsafe]}
}

const markSpecs=specs.map(spec=>$markSchema(spec.ast,()=>({
  inclusive:false,
  excludes:spec.ast==='noteSubscript'?'noteSuperscript inlineCode':spec.ast==='noteSuperscript'?'noteSubscript inlineCode':'inlineCode',
  parseDOM:[{tag:spec.tag}],
  toDOM:()=>[spec.tag,spec.className?{class:spec.className}:{},0],
  parseMarkdown:{
    match:node=>node.type===spec.ast,
    runner:(state,node,type)=>state.openMark(type).next(node.children).closeMark(type)
  },
  toMarkdown:{
    match:mark=>mark.type.name===spec.ast,
    runner:(state,mark)=>{state.withMark(mark,spec.ast)}
  }
})))

const bareLink=$markSchema('noteBareLink',()=>({
  attrs:{raw:{},href:{}},inclusive:false,excludes:'link inlineCode',
  parseDOM:[{tag:'a[data-note-bare-link]',getAttrs:el=>{
    const raw=el.textContent??'',href=safeHref(raw)
    return href?{raw,href}:false
  }}],
  toDOM:mark=>['a',{href:safeHref(mark.attrs.href)??'#','data-note-bare-link':''},0],
  parseMarkdown:{
    match:node=>node.type==='noteBareLink',
    runner:(state,node,type)=>state.openMark(type,{raw:node.raw,href:node.href}).next(node.children).closeMark(type)
  },
  toMarkdown:{
    match:mark=>mark.type.name==='noteBareLink',
    runner:(state,mark)=>{state.withMark(mark,'noteBareLink',undefined,mark.attrs)}
  }
}))
const remark=$remark('inspirationInlineExtensions',()=>remarkInlineExtensions)
const matchOnType=[/(?<![~\\])~([^~\s\\\x60\[\]<>$*_]{1,120})~$/u,/(?<![\^\\])\^([^\^\s\\\x60\[\]<>$*_]{1,120})\^$/u,/(?<![=\\])==(?!\s)([^=\r\n\t\\\x60\[\]<>$*_]{1,512})(?<!\s)==$/u]
const rules=markSpecs.map((mark,i)=>$inputRule(ctx=>markRule(matchOnType[i],mark.type(ctx))))
const bareLinkInput=$inputRule(ctx=>new InputRule(/(?:^|[\s([（【，：。、“])(https?:\/\/\S{1,420})[ \u00a0]$/i,
  (state,match,start,end)=>{
    if(!state.selection.empty)return null
    const candidate=match[1]
    const raw=linkParser.linkify.matchAtStart(candidate)?.raw
    const href=raw&&safeHref(raw)
    if(!href)return null
    const from=start+match[0].length-candidate.length-1,to=from+raw.length
    const type=bareLink.type(ctx)
    const link=state.schema.marks.link
    if(link&&state.doc.rangeHasMark(from,to,link)||state.doc.rangeHasMark(from,to,type))return null
    const tr=state.tr
    if(end-start<match[0].length)tr.insertText(' ',end)
    return tr.addMark(from,to,type.create({raw,href}))
  },{inCodeMark:false}
))
const doubleStrike=$inputRule(ctx=>markRule(/(?<![\w:/~\\])~~([^~]+)~~$/u,strikethroughSchema.type(ctx)))

export const inlineCodeRule=type=>new InputRule(/(?<!`)(`{1,2})([^`\r\n\uFFFC]+)(`)?$/u,
  (state,match,from,to,text)=>{
    const {$from,$to}=state.selection
    if(from<$from.start()||from>$from.pos||$from.parent!==$to.parent)return null
    const [,ticks,raw,closing]=match
    if(ticks.length===2){
      // Only the first insertion after an empty pair starts code. On IME
      // commit the text is already in the document and text is empty.
      if(closing||$to.nodeAfter?.text?.startsWith('`')||(text&&text!==raw))return null
    }else if(!closing){
      // Input rules only see the left side. Consume the existing right tick.
      const next=$to.nodeAfter?.text
      if(!next?.startsWith('`')||next.startsWith('``'))return null
      to++
    }
    if(!$from.parent.type.allowsMarkType(type)||state.doc.rangeHasMark(from,to,type))return null
    const prefix=$from.parent.textBetween(0,from-$from.start(),null,'\uFFFC')
    if((prefix.match(/\\+$/)?.[0].length??0)%2)return null
    const value=/^ .+ $/s.test(raw)&&/[^ ]/.test(raw)?raw.slice(1,-1):raw
    const marks=type.create().addToSet($from.marks())
    const tr=state.tr.replaceWith(from,to,state.schema.text(value,marks))
    return tr.setStoredMarks(closing?$from.marks().filter(mark=>mark.type!==type):marks)
  },{inCodeMark:false}
)
const liveInlineCode=$inputRule(ctx=>inlineCodeRule(inlineCodeSchema.type(ctx)))

// Inline code is non-inclusive. Keep an explicitly active mark while typing
// at its right edge, without changing what happens after a typed closing tick.
export function inlineCodeCursor(type){
  const atEnd=state=>{
    const cursor=state.selection.$cursor
    return cursor&&type.isInSet(cursor.nodeBefore?.marks??[])&&!type.isInSet(cursor.nodeAfter?.marks??[])
  }
  return new Plugin({
    appendTransaction(transactions,before,after){
      if(after.storedMarks||!type.isInSet(before.storedMarks??[])||!transactions.some(tr=>tr.docChanged))return null
      return atEnd(after)?after.tr.addStoredMark(type.create()):null
    },
    props:{
      handleKeyDown(view,event){
        if(event.key!=='ArrowRight'||event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return false
        const {state}=view
        if(!type.isInSet(state.storedMarks??[])||!atEnd(state))return false
        view.dispatch(state.tr.removeStoredMark(type))
        return true
      }
    }
  })
}
const codeCursor=$prose(ctx=>inlineCodeCursor(inlineCodeSchema.type(ctx)))

export async function installInlineEditor(crepe){
  await crepe.editor.remove([strikethroughInputRule,inlineCodeInputRule])
  crepe.editor.config(ctx=>{
    ctx.update(remarkGFMPlugin.options.key,options=>({...options,singleTilde:false}))
    ctx.update(remarkStringifyOptionsCtx,inlineRemarkOptions)
  }).use(remark).use(markSpecs.flat()).use(bareLink).use(rules).use(doubleStrike).use(bareLinkInput).use(liveInlineCode).use(codeCursor)
}
