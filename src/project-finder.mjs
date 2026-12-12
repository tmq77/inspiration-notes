import {createQuickOpen} from './quick-open.mjs'
import {firstMatch,literalMatch,mergeDraftResults} from './project-match.mjs'
import {icon} from './icons.mjs'

export function mountProjectFinder({
  $,api,context,tabs,navigation,recents,allowed,loadNote,showSource,notify,openReference,clearFilter
}){
  const supportsText=typeof window.notes.searchNotes==='function'
  const filter=$('tree-filter-query')
  let originFilter=''
  const back=document.createElement('button')
  back.type='button';back.id='quick-return';back.hidden=true
  back.setAttribute('aria-controls','quick-open')
  back.setAttribute('aria-haspopup','dialog')
  $('doc-actions').before(back)
  function showReturn(mark){
    back.hidden=!mark
    if(!mark){
      back.replaceChildren()
      back.removeAttribute('title')
      back.removeAttribute('aria-label')
      back.onclick=null
      return
    }
    const query=document.createElement('span')
    query.textContent=mark.query
    const position=document.createElement('small')
    position.textContent=(mark.index+1)+'/'+mark.total
    back.replaceChildren(icon('undo'),'返回「',query,'」',position)
    back.title='返回「'+mark.query+'」 '+position.textContent
    back.setAttribute('aria-label',back.title)
    back.onclick=()=>void quick.begin(mark.mode)
  }
  async function search(id,query){
    const drafts=tabs.dirty(id)
    const result=await api('searchNotes',id,query,drafts.map(tab=>tab.rel))
    return mergeDraftResults(result,drafts,query)
  }

  async function openNote(file,match){
    const before=context(),originalQuery=originFilter
    if(!before.project||!allowed())return
    if(before.rel!==file||before.failedOpen||before.loading){
      await loadNote(file,{focusTab:'editor',departureCaptured:true})
    }
    const current=context()
    function ready(){
      const c=context()
      return c.project===before.project&&c.rel===file&&c.draft===current.draft&&
        c.draft&&!c.loading&&!c.failedOpen&&!document.querySelector('dialog[open]')
    }
    if(!ready())return
    if(originalQuery&&originalQuery===filter.value.trim())clearFilter?.()
    if(!match||navigation.revealMatch(match))return
    // A file can change while its search result is on screen. Recheck the
    // opened version before switching views or trusting the old line number.
    const hit=firstMatch(literalMatch(match.query),file,current.draft.text)
    if(!hit){
      notify('这篇笔记的内容已变化，请重新搜索。')
      return
    }
    if(hit.line!==match.line){
      match={...match,line:hit.line}
      if(navigation.revealMatch(match))return
    }
    // Markup, metadata and protected text may be absent from the visual document.
    if(current.mounted?.kind!=='split'){
      await showSource()
      if(!ready())return
      if(navigation.revealMatch(match)){notify('已在 Markdown 原文中定位。');return}
    }
    notify('这篇笔记的内容已变化，请重新搜索。')
  }

  const quick=createQuickOpen({
    $,getProject:()=>context().project,index:id=>api('notePaths',id),recents,allowed,
    beforeOpen:seed=>{originFilter=seed||'';navigation.remember()},
    openNote:(file,match)=>void openNote(file,match).catch(e=>notify(e.message)),
    onReturn:showReturn,
    canReference:()=>{
      const {rel,draft,loading,failedOpen}=context()
      return Boolean(openReference&&rel&&draft&&!loading&&!failedOpen)
    },
    reference:file=>{
      const target=back.hidden?document.activeElement:back
      void openReference(context().project,file,{returnFocus:target})
    },
    search:supportsText?search:undefined,
    cancelSearch:window.notes.cancelSearch?()=>api('cancelSearch'):undefined
  })
  const trigger=$('project-search')
  trigger.hidden=!supportsText
  const fromFilter=()=>void quick.begin('text',filter.value.trim()||undefined)
  trigger.onclick=fromFilter
  function noFiles(query){
    const empty=document.createElement('div')
    empty.className='empty'
    empty.textContent=supportsText?'文件名和路径均未匹配':'没有匹配的 Markdown 笔记。'
    if(supportsText){
      const button=document.createElement('button')
      button.type='button';button.className='quick-full-switch'
      button.textContent='改搜全文'
      button.onclick=()=>{if(filter.value.trim()===query)fromFilter()}
      empty.append(button)
    }
    return empty
  }
  function shortcut(event){
    if(event.isComposing||event.keyCode===229||!(event.ctrlKey||event.metaKey)||event.altKey)return false
    const key=event.key.toLowerCase()
    const text=supportsText&&event.shiftKey&&key==='f'
    if(!text&&(event.shiftKey||key!=='p'))return false
    event.preventDefault();event.stopImmediatePropagation()
    if(!event.repeat){
      if(text&&event.target===filter)fromFilter()
      else void quick.begin(text?'text':'files')
    }
    return true
  }
  return {...quick,shortcut,noFiles}
}
