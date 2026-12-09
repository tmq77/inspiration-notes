import {isolateHistory} from '@codemirror/commands'
import {serializerCtx} from '@milkdown/kit/core'
import {closeHistory} from '@milkdown/kit/prose/history'
import {literalChanges,uniformMarks,confirmationMatches} from './find-replace-model.mjs'
import './find-replace.css'

const maxBytes=8*1024*1024
const encoder=new TextEncoder()
const add=(tag,label)=>{
  const el=document.createElement(tag)
  if(label)el.textContent=label
  return el
}
function action(label){
  const button=add('button',label)
  button.type='button'
  button.className='btn find-replace-action'
  return button
}

export function mountFindReplace({bar,anchor,context,pmView,read,refresh,canEdit,onEdit}){
  const show=action('替换')
  show.setAttribute('aria-expanded','false')
  show.setAttribute('aria-controls','find-replace-controls')
  anchor.before(show)
  const panel=add('section');panel.id='find-replace-controls';panel.hidden=true
  panel.className='find-replace-controls'
  panel.setAttribute('aria-label','文内替换')
  const label=add('label','替换为')
  const input=add('input')
  input.type='text';input.maxLength=4096;input.autocomplete='off';input.spellcheck=false
  input.placeholder='留空可删除'
  label.append(input)
  const individual=action('替换当前'),batch=action('全部替换')
  const feedback=add('p')
  feedback.className='find-replace-feedback'
  feedback.setAttribute('role','status')
  panel.append(label,individual,batch,feedback);bar.append(panel)
  let pending=null
  function say(text){feedback.textContent=text}
  function resetConfirmation(text=''){
    pending=null;batch.textContent='全部替换';say(text)
  }
  function setOpen(on){
    panel.hidden=!on;bar.classList.toggle('find-replace-open',on)
    show.setAttribute('aria-expanded',String(on));resetConfirmation()
    if(!on)input.value=''
  }
  const snapshot=()=>{
    const {mounted:record,loading}=context()
    if(!record||loading||!canEdit())return null
    const {query,hits,index,capped}=read()
    const replacement=input.value
    const view=record.kind==='visual'?pmView(record):record.editor
    if(!view)return null
    return {record,view,doc:view.state.doc,query,replacement,count:hits.length,hits,index,capped}
  }
  const update=()=>{
    if(panel.hidden)return
    const data=snapshot()
    if(pending&&!confirmationMatches(pending,data))resetConfirmation()
    const busy=!data||!data.count
    individual.disabled=Boolean(busy)
    batch.disabled=Boolean(busy||data?.capped)
    if(data?.capped&&feedback.textContent==='')say('命中超过 5,000 处，请缩小查找范围后再全部替换。')
  }
  function apply(data,hits){
    const {view,doc,replacement,record}=data
    if(record.kind==='split'){
      const text=doc.toString()
      const changes=literalChanges(text.length,hits,replacement)
      const difference=encoder.encode(replacement).length*changes.length-changes.reduce((n,{from,to})=>n+encoder.encode(text.slice(from,to)).length,0)
      if(difference>0&&encoder.encode(text).length+difference>maxBytes)throw new Error('替换结果超过 8 MiB，原文未更改。')
      view.dispatch({changes,annotations:isolateHistory.of('full'),userEvent:'input.replace'})
    }else{
      if(encoder.encode(replacement).length*hits.length>maxBytes+encoder.encode(doc.textContent).length)
        throw new Error('替换结果超过 8 MiB，原文未更改。')
      let tr=closeHistory(view.state.tr)
      for(const {from,to,marks} of hits.toReversed()){
        if(!replacement)tr.delete(from,to)
        else tr.replaceWith(from,to,view.state.schema.text(replacement,marks))
      }
      if(!tr.docChanged)return 0
      const source=record.editor.editor.action(ctx=>ctx.get(serializerCtx)(tr.doc))
      if(encoder.encode(source).length>maxBytes)throw new Error('替换结果超过 8 MiB，原文未更改。')
      // Prevent typing immediately after this command from joining its undo item.
      view.dispatch(tr)
      view.dispatch(closeHistory(view.state.tr).setMeta('addToHistory',false))
    }
    onEdit()
    return hits.length
  }
  function replace(all){
    // Do not use stale highlights if the debounce has not run yet.
    refresh()
    const data=snapshot()
    if(!data?.count)return resetConfirmation('没有可替换的匹配项。')
    if(all&&data.capped)return resetConfirmation('命中超过 5,000 处，请缩小查找范围。')
    const chosen=all?data.hits:[data.hits[data.index]]
    let mixed=0
    const changes=[]
    for(const range of chosen){
      if(!range)continue
      if(data.record.kind==='split'){
        if(data.doc.sliceString(range.from,range.to)!==data.replacement)changes.push(range)
      }else{
        const marks=uniformMarks(data.doc,range)
        if(!marks){mixed++;continue}
        if(data.doc.textBetween(range.from,range.to)!==data.replacement)changes.push({...range,marks})
      }
    }
    if(!changes.length)return resetConfirmation(mixed?'匹配项跨过不同格式，已跳过。可切到双栏替换原文。':'匹配文字与替换内容相同，无需更改。')
    const skip=mixed?'；'+mixed+' 处跨格式，不替换':''
    if(all&&!confirmationMatches(pending,data)){
      pending=data;batch.textContent='确认替换全部'
      say('将替换当前笔记 '+changes.length+' 处'+skip+'。')
      return
    }
    try{
      const count=apply(data,changes)
      const after=all?null:changes[0].from+data.replacement.length
      refresh({after,scroll:!all})
      resetConfirmation('已替换 '+count+' 处'+skip+'。')
      input.focus()
    }catch(error){resetConfirmation(error.message||'无法替换，原文未更改。')}
  }
  show.onclick=()=>{
    const open=panel.hidden
    setOpen(open)
    if(open){update();input.focus()}
  }
  input.oninput=()=>{resetConfirmation();update()}
  input.onkeydown=event=>{
    if(event.key==='Enter'&&!event.isComposing&&event.keyCode!==229){
      event.preventDefault()
      if(!individual.disabled)replace(false)
    }
  }
  individual.onclick=()=>replace(false)
  batch.onclick=()=>replace(true)
  return {update,close:()=>setOpen(false)}
}
