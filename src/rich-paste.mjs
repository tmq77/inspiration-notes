import {editorViewCtx,parserCtx} from '@milkdown/kit/core'
import {Slice} from '@milkdown/kit/prose/model'
import {closeHistory} from '@milkdown/kit/prose/history'
import {isolateHistory} from '@codemirror/commands'
import {Transaction} from '@codemirror/state'
import {codeBlockContext} from './editor-actions.mjs'
import {clipboardWebURL,markdownCell,markdownCodeSpan,fenceFor} from './rich-paste-model.mjs'

const MAX_HTML=524288,MAX_OUTPUT=780000,MAX_NODES=10000,MAX_DEPTH=36
const ignored=new Set(['script','style','meta','link','head','iframe','frame','object','embed','applet','template','noscript','canvas','svg','math','video','audio','input','textarea','select','option','button','img'])
const blocks=new Set(['p','div','section','article','main','aside','header','footer','li','tbody','thead','tfoot'])
const structuralSelector='p,div,section,article,main,aside,header,footer,h1,h2,h3,h4,h5,h6,pre,blockquote,table,ul,ol,hr'
const escaped=/[\\`*_\[\]<>~^=$&]/g
const plainText=s=>s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').replace(/\s+/g,' ').replace(escaped,'\\$&')
const literalStart=s=>s.replace(/(^|\n)( {0,3})(#{1,6}[ \t]+|[-+][ \t]+|[-=]{3,}[ \t]*(?=$|\n)|\d{1,9}[.)][ \t]+)/g,(_,nl,spaces,m)=>{
 const i=m.search(/[#+\-=.)]/)
 return nl+spaces+m.slice(0,i)+'\\'+m.slice(i)
})
const tag=node=>node.localName?.toLowerCase()??''
const block=text=>'\n\n'+text+'\n\n'
export function markdownFromClipboardHTML(html,doc=document){
 if(typeof html!=='string'||!html||html.length>MAX_HTML)return null
 // A template is inert: clipboard nodes never enter live DOM. The converter
 // only emits Markdown strings and does not reconstruct images or markup.
 const template=doc.createElement('template')
 template.innerHTML=html
 let seen=0,rich=false
 const mark=(value,style)=>{
   const middle=value.trim()
   if(!middle)return value
   rich=true
   return value.replace(middle,()=>style+middle+style)
 }
 function children(node,depth){return Array.from(node.childNodes).map(child=>read(child,depth+1)).join('')}
 function list(node,depth,ordered){
   rich=true
   const start=Number(node.getAttribute('start'))
   const offset=ordered&&Number.isSafeInteger(start)&&start>=1&&start<=999999?start:1
   const rows=Array.from(node.children).filter(el=>tag(el)==='li')
   return block(rows.map((item,i)=>{
     const marker=ordered?(offset+i)+'. ':'- '
     const lines=children(item,depth+1).trim().replace(/\n{3,}/g,'\n\n').split('\n')
     return marker+(lines.shift()||'')+lines.map(line=>'\n'+(line?' '.repeat(marker.length)+line:'')).join('')
   }).join('\n'))
 }
 function table(node,depth){
   const els=Array.from(node.rows).filter(r=>r.closest('table')===node)
   if(!els.length)return ''
   if(els.length>150)throw new Error('表格过大')
   if(els.some(r=>Array.from(r.cells).some(cell=>cell.colSpan!==1||cell.rowSpan!==1)))throw new Error('不转换合并单元格')
   const rows=els.map(row=>Array.from(row.cells).map(cell=>markdownCell(children(cell,depth+1))))
   const cols=Math.max(...rows.map(x=>x.length))
   if(!cols||cols>24)throw new Error('表格宽度超限')
   rich=true
   const line=values=>'| '+Array.from({length:cols},(_,i)=>values[i]??'').join(' | ')+' |'
   return block([line(rows[0]),line(Array(cols).fill('---')),...rows.slice(1).map(line)].join('\n'))
 }
 function read(node,depth){
   if(++seen>MAX_NODES||depth>MAX_DEPTH)throw new Error('粘贴内容过于复杂')
   if(node.nodeType===3)return plainText(node.nodeValue||'')
   if(node.nodeType!==1)return ''
   const name=tag(node)
   if(ignored.has(name))return ''
   if(name==='br')return '\n'
   if(name==='hr'){rich=true;return block('---')}
   if(name==='ul'||name==='ol')return list(node,depth,name==='ol')
   if(name==='table')return table(node,depth)
   if(name==='pre'){
     const text=node.textContent.replace(/\r\n?/g,'\n').replace(/\u0000/g,'').replace(/\n$/,'')
     const fence=fenceFor(text,3)
     rich=true;return block(fence+'\n'+text+'\n'+fence)
   }
   if(name==='code'){
     rich=true;return markdownCodeSpan(node.textContent.replace(/\u0000/g,''))
   }
   const value=children(node,depth)
   if(/^h[1-6]$/.test(name)&&value.trim()){
     rich=true;return block('#'.repeat(Number(name[1]))+' '+value.trim().replace(/\s*\n\s*/g,' '))
   }
   if(name==='blockquote'&&value.trim()){
     rich=true;return block(value.trim().split('\n').map(text=>text?'> '+text:'>').join('\n'))
   }
   if(name==='a'){
     const href=clipboardWebURL(node.getAttribute('href'))
     if(href&&value.trim()){rich=true;return '['+value.trim().replace(/\n/g,' ')+']('+href+')'}
     return value
   }
   if(name==='b'||name==='strong')return mark(value,'**')
   if(name==='i'||name==='em')return mark(value,'*')
   if(name==='del'||name==='s'||name==='strike')return mark(value,'~~')
   if(name==='span'){
     const css=(node.getAttribute('style')||'').slice(0,1000).toLowerCase()
     const bold=/(?:^|;)\s*font-weight\s*:\s*(?:bold|[6-9]00)(?:\s*!important)?\s*(?:;|$)/.test(css)
     const italic=/(?:^|;)\s*font-style\s*:\s*italic(?:\s*!important)?\s*(?:;|$)/.test(css)
     return bold&&italic?mark(value,'***'):bold?mark(value,'**'):italic?mark(value,'*'):value
   }
   return blocks.has(name)?block(node.querySelector(structuralSelector)?value.trim():literalStart(value.trim())):value
 }
 try{
   const markdown=children(template.content,0)
   return markdown.trim()&&markdown.length<=MAX_OUTPUT?{markdown:markdown.trim(),rich}:null
 }catch{return null}
}
function insertRich(record,target,markdown,plain,rich){
 if(record.kind==='split'){
   const editor=record.editor
   const range=editor.state.selection.main
   if(!editor.dom.contains(target))return false
   let insert=rich?markdown:plain
   if(!insert)return false
   if(rich&&/\n|^#{1,6} |^\|.+\|$|^[-+*] |^\d+\. |^> |^---$/m.test(markdown)){
     const line=editor.state.doc.lineAt(range.from),end=editor.state.doc.lineAt(range.to)
     if(editor.state.doc.sliceString(line.from,range.from).trim())insert='\n\n'+insert
     else if(line.number>1&&editor.state.doc.line(line.number-1).text.trim())insert='\n'+insert
     if(editor.state.doc.sliceString(range.to,end.to).trim())insert+='\n\n'
     else if(end.number<editor.state.doc.lines&&editor.state.doc.line(end.number+1).text.trim())insert+='\n'
   }
   editor.dispatch({changes:{from:range.from,to:range.to,insert},selection:{anchor:range.from+insert.length},
     annotations:[isolateHistory.of('full'),Transaction.userEvent.of('input.paste')],scrollIntoView:true})
   return true
 }
 if(record.kind==='visual'){
   return record.editor.editor.action(ctx=>{
     const view=ctx.get(editorViewCtx)
     if(!view.dom.contains(target))return false
     if(!rich)return Boolean(plain&&view.pasteText(plain))
     const parsed=ctx.get(parserCtx)(markdown)
     if(!parsed?.childCount)return Boolean(plain&&view.pasteText(plain))
     const node=parsed.firstChild
     const content=parsed.childCount===1&&node.type.name==='paragraph'?node.content:parsed.content
     const tr=closeHistory(view.state.tr.replaceSelection(new Slice(content,0,0)))
       .setMeta('paste',true).setMeta('uiEvent','paste').scrollIntoView()
     if(!tr.docChanged)return false
     view.dispatch(tr);return true
   })
 }
 return false
}
export function mountRichPaste({root,current,blocked=()=>false,onChange=()=>{},notify=()=>{}}){
 const handler=e=>{
   if(e.defaultPrevented||!(e.target instanceof Element)||e.target.closest('input,textarea,button,#preview')||!e.target.closest('.cm-content,.ProseMirror'))return
   const clipboard=e.clipboardData,record=current()
   if(!record||!clipboard||clipboard.files?.length||[...clipboard.items??[]].some(it=>it.kind==='file'))return
   const html=clipboard.getData('text/html')
   if(!html)return
   // In visual-mode code blocks the inner CodeMirror already ignores HTML.
   if(record.kind==='visual'&&e.target.closest('.cm-content'))return
   e.preventDefault();e.stopImmediatePropagation()
   if(blocked())return
   const plain=clipboard.getData('text/plain').replace(/\r\n?/g,'\n')
   if(plain.length>MAX_OUTPUT){notify('粘贴内容过大，未插入。');return}
   try{
     const fenced=Boolean(e.target.closest('pre')||codeBlockContext(record))
     const value=fenced?null:markdownFromClipboardHTML(html)
     const useRich=Boolean(value?.rich||value&&!plain)
     if(insertRich(record,e.target,value?.markdown??'',plain,useRich))onChange(record)
   }catch(err){notify(err.message||'无法粘贴内容。')}
 }
 root.addEventListener('paste',handler,true)
 return ()=>root.removeEventListener('paste',handler,true)
}
