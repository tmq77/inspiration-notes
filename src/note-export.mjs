import inkStyles from './inline-ink-marks.css?raw'
import {mountPlot} from './plot-view.mjs'
import {mountFlowchart} from './flowchart-view.mjs'
import flowStyles from './flowchart.css?raw'
import stylesheet from './note-export.css?raw'
import appearanceStyles from './export-appearance.css?raw'
import tableStyles from './note-table.css?raw'
import {exportFonts} from './export-appearance.mjs'
import quoteStyles from './quote-paper.css?raw'
import calloutStyles from './callouts.css?raw'
import documentStyles from './document-blocks.css?raw'
import citationStyles from './citations.css?raw'
import inlineStyles from './inline-extensions.css?raw'
import codeStyles from './code-preferences.css?raw'
import chapterStyles from './chapter-export.css?raw'
import {applyHeadingNumbers} from './chapter-export.mjs'
import {parseNoteDestination} from './note-navigation.mjs'
import imageSizeStyles from './image-sizing-layout.css?raw'

const imageData=/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,[a-z0-9+/=]+$/i
const EMBED_LIMIT=44*1024*1024
const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const security="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"

const pdfPageNumbers='@media print{@page{@bottom-center{content:"第 " counter(page) " 页 / 共 " counter(pages) " 页";font:9pt "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;color:#595465}}}'
export async function buildExportDocument({title,text,render,asset,includeMetadata=false,showPageNumbers=false,chapter=false,chapterSource=null,numberHeadings=false,appearance=null}){
  const root=document.createElement('article')
  await pause()
  // The caller passes the immutable full note or the explicitly scoped chapter.
  render(root,text,Infinity,'mathml')
  if(chapter||!includeMetadata)for(const metadata of root.querySelectorAll('.note-frontmatter'))metadata.remove()
  const aliases=new Map([...root.querySelectorAll('[data-note-heading]')].map(el=>[el.dataset.noteHeading,el.id]))
  const ids=new Set([...root.querySelectorAll('[id]')].map(el=>el.id))
  if(numberHeadings)applyHeadingNumbers(root,true)
  function unavailable(a){
    a.removeAttribute('href')
    a.title=chapter?'目标不在这份章节导出中':'目标不在这份单篇导出中'
    if(chapter){
      const label=document.createElement('span')
      label.className='export-unavailable-link'
      label.textContent='〔章节外链接〕'
      a.after(label)
    }
  }
  for(const a of root.querySelectorAll('a[href]')){
    const href=a.getAttribute('href')
    const target=chapter&&chapterSource?parseNoteDestination(chapterSource,href):null
    if(href.startsWith('#')||target?.file===chapterSource&&target?.heading){
      let fragment
      try{fragment=href.startsWith('#')?decodeURIComponent(href.slice(1)):target.heading}catch{}
      const id=ids.has(fragment)?fragment:aliases.get(fragment)
      if(id){
        if(!href.startsWith('#')||id!==fragment)a.setAttribute('href','#'+encodeURIComponent(id))
      }else if(chapter)unavailable(a)
    }else if(!/^(?:https?:|mailto:)/i.test(href))unavailable(a)
  }
  let missing=0,total=0
  const embeds=new Map()
  for(const img of root.querySelectorAll('img')){
    const ref=img.dataset.noteImage??''
    let data=embeds.get(ref)
    if(data===undefined){
      data=''
      if(ref&&!/^(?:[a-z][a-z0-9+.-]*:|[/\\#])/i.test(ref)){
        const result=await asset(ref)
        if(typeof result==='string'&&imageData.test(result))data=result
      }
      embeds.set(ref,data)
    }
    img.removeAttribute('data-note-image')
    if(data){
      total+=data.length
      if(total>EMBED_LIMIT)throw new Error('图片合计超出本次导出容量，未生成文件。')
      img.setAttribute('src',data)
    }else{
      const placeholder=document.createElement('span')
      placeholder.className='export-missing';placeholder.textContent='〔未嵌入图片：'+(img.alt||ref||'无说明')+'〕'
      img.replaceWith(placeholder);missing++
    }
  }
  const plots=root.querySelectorAll('[data-note-plot]')
  for(const [i,shell] of [...plots].entries()){
    if(i%8===0)await pause()
    const source=shell.querySelector('pre')?.textContent??''
    if(!mountPlot(shell,source,{staticPlot:true})){
      const raw=document.createElement('pre');raw.textContent=source;shell.append(raw)
    }
    shell.removeAttribute('data-note-plot')
  }
  for(const [i,shell] of [...root.querySelectorAll('[data-note-flowchart]')].entries()){
    if(i%8===0)await pause()
    if(i<200)mountFlowchart(shell,shell.querySelector('pre')?.textContent??'')
    else{
      const hint=document.createElement('p')
      hint.className='flowchart-warning';hint.textContent='流程图较多，以下保留源码。'
      shell.prepend(hint)
    }
    shell.removeAttribute('data-note-flowchart')
  }
  const first=root.firstElementChild?.matches('a.note-stable-anchor')?root.firstElementChild.nextElementSibling:root.firstElementChild
  if(!chapter&&first?.tagName!=='H1'){
    const heading=document.createElement('h1');heading.textContent=title
    root.prepend(heading)
  }
  const theme=appearance?' data-note-style="'+appearance.style+'"':''
  const styles=appearance?':root{'+appearance.vars+'}'+appearanceStyles+tableStyles:''
  const html='<!doctype html>\n<html lang="zh-CN"'+theme+'><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+escape(security)+'"><title>'+escape(title)+'</title><style>'+stylesheet+quoteStyles+calloutStyles+documentStyles+codeStyles+citationStyles+inlineStyles+inkStyles+flowStyles+imageSizeStyles+chapterStyles+styles+(showPageNumbers?pdfPageNumbers:'')+'</style></head><body><article class="export-note">'+root.innerHTML+'</article></body></html>'
  return {html,missing,fonts:appearance?exportFonts(root,appearance):null}
}
