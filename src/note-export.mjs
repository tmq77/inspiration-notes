import {mountPlot} from './plot-view.mjs'
import {mountFlowchart} from './flowchart-view.mjs'
import flowStyles from './flowchart.css?raw'
import stylesheet from './note-export.css?raw'
import calloutStyles from './callouts.css?raw'
import documentStyles from './document-blocks.css?raw'
import citationStyles from './citations.css?raw'
import inlineStyles from './inline-extensions.css?raw'
import codeStyles from './code-preferences.css?raw'
import imageSizeStyles from './image-sizing-layout.css?raw'

const imageData=/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,[a-z0-9+/=]+$/i
const EMBED_LIMIT=44*1024*1024
const pause=()=>new Promise(resolve=>setTimeout(resolve,0))
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const security="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"

const pdfPageNumbers='@media print{@page{@bottom-center{content:"第 " counter(page) " 页 / 共 " counter(pages) " 页";font:9pt "Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif;color:#595465}}}'
export async function buildExportDocument({title,text,render,asset,includeMetadata=false,showPageNumbers=false}){
  const root=document.createElement('article')
  await pause()
  // Always render the immutable full snapshot, not the visible preview or excerpt.
  render(root,text,Infinity,'mathml')
  if(!includeMetadata)for(const metadata of root.querySelectorAll('.note-frontmatter'))metadata.remove()
  const aliases=new Map([...root.querySelectorAll('[data-note-heading]')].map(el=>[el.dataset.noteHeading,el.id]))
  const ids=new Set([...root.querySelectorAll('[id]')].map(el=>el.id))
  for(const a of root.querySelectorAll('a[href]')){
    const href=a.getAttribute('href')
    if(href.startsWith('#')){
      let fragment
      try{fragment=decodeURIComponent(href.slice(1))}catch{}
      if(!ids.has(fragment)&&aliases.has(fragment))a.setAttribute('href','#'+encodeURIComponent(aliases.get(fragment)))
    }else if(!/^(?:https?:|mailto:)/i.test(href)){
      a.removeAttribute('href')
      a.title='目标不在这份单篇导出中'
    }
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
  if(first?.tagName!=='H1'){
    const heading=document.createElement('h1');heading.textContent=title
    root.prepend(heading)
  }
  const html='<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+escape(security)+'"><title>'+escape(title)+'</title><style>'+stylesheet+calloutStyles+documentStyles+codeStyles+citationStyles+inlineStyles+flowStyles+imageSizeStyles+(showPageNumbers?pdfPageNumbers:'')+'</style></head><body><article class="export-note">'+root.innerHTML+'</article></body></html>'
  return {html,missing}
}
