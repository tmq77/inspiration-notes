import MarkdownIt from 'markdown-it'
import {documentBlocks} from './document-blocks.mjs'

const parser=new MarkdownIt({html:true,linkify:true}).use(documentBlocks)
const invisible=/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]|\[@[^\]\r\n]{1,500}\]|\$[^$\r\n]+\$/gi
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
    else if(token.type==='code_inline')text+=' '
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
    let math=false
    const walk=tokens=>{
      for(const token of tokens){
        if(token.type==='inline'){
          const lines=proseChildren(token.children).split(/\r?\n/)
          for(const line of lines){
            if(line.trim()==='$$'){math=!math;continue}
            if(!math)count(line)
          }
        }else if(token.type==='note_footnote_section'&&token.children)walk(token.children)
      }
    }
    walk(parser.parse(source,{}))
  }
  return {han,words,total:han+words}
}
