import MarkdownIt from 'markdown-it'
import {documentBlocks} from './document-blocks.mjs'
import {mathRules} from './math-rules.mjs'

const parser=new MarkdownIt({html:true,linkify:true}).use(mathRules).use(documentBlocks)
const invisible=/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]|\[@[^\]\r\n]{1,500}\]/gi
const hanPattern=/\p{Script=Han}/gu
const wordPattern=/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:[’'][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu

function proseChildren(tokens){
  let text='',url=0
  for(const token of tokens??[]){
    if(token.type==='link_open'&&['linkify','autolink'].includes(token.markup))url++
    else if(token.type==='link_close'&&['linkify','autolink'].includes(token.markup))url=Math.max(0,url-1)
    else if(url)continue
    else if(token.type==='text')text+=token.content
    else if(token.type==='softbreak'||token.type==='hardbreak')text+='\n'
    else if(token.type==='code_inline'||token.type==='note_math_inline')text+=' '
  }
  return text.replace(/^\[[ xX]\][ \t]+/,'').replace(invisible,' ')
}
export function countWords(source,{plain=false}={}){
  let han=0,words=0
  const count=text=>{
    const rest=text.replace(hanPattern,()=>{han++;return ' '})
    for(const _ of rest.matchAll(wordPattern))words++
  }
  if(plain)count(source)
  else{
    const walk=tokens=>{
      for(const token of tokens){
        if(token.type==='inline')count(proseChildren(token.children))
        else if(token.type==='note_footnote_section'&&token.children)walk(token.children)
      }
    }
    walk(parser.parse(source,{}))
  }
  return {han,words,total:han+words}
}
