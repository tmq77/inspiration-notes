import {icon} from './icons.mjs'
import {localToday,monthCells,shiftDay,shiftMonth,validDate,weekday} from './calendar-model.mjs'

export function mountNoteCalendar(dialog,input){
  const field=input.parentElement,trigger=field.querySelector('button')
  const panel=dialog.querySelector('.note-calendar')
  const [prev,title,next]=panel.querySelectorAll('header button')
  const week=panel.querySelector('.calendar-week'),grid=panel.querySelector('.calendar-grid')
  const [clear,today]=panel.querySelectorAll('.calendar-actions button')
  trigger.append(icon('calendar'));prev.append(icon('left'));next.append(icon('right'))
  title.append(document.createElement('span'),icon('down'))
  for(const day of '一二三四五六日'){
    const label=document.createElement('span');label.textContent=day;week.append(label)
  }
  let cursor,months=false
  const opened=()=>panel.matches(':popover-open')
  const focusDay=()=>grid.querySelector('[tabindex="0"]')?.focus({preventScroll:true})
  const offset=()=>months?12:1
  function position(){
    if(!opened())return
    const r=field.getBoundingClientRect(),w=panel.offsetWidth,h=panel.offsetHeight
    const top=r.bottom+7+h<=innerHeight-8?r.bottom+7:r.top-7-h>=8?r.top-7-h:innerHeight-h-8
    const left=top<r.bottom&&top+h>r.top&&r.right+7+w<=innerWidth-8?r.right+7:r.left
    panel.style.left=Math.max(8,Math.min(left,innerWidth-w-8))+'px'
    panel.style.top=Math.max(8,top)+'px'
  }
  function render(){
    const year=cursor.slice(0,4),month=Number(cursor.slice(5,7)),now=localToday()
    title.firstChild.textContent=year+'年'+(months?'':' '+month+'月')
    title.setAttribute('aria-expanded',String(months))
    prev.setAttribute('aria-label',months?'上一年':'上个月')
    next.setAttribute('aria-label',months?'下一年':'下个月')
    prev.disabled=!shiftMonth(cursor,-offset())
    next.disabled=!shiftMonth(cursor,offset())
    week.hidden=months
    grid.classList.toggle('months',months)
    const values=months?Array.from({length:12},(_,i)=>shiftMonth(cursor,i+1-month)):monthCells(cursor)
    grid.replaceChildren(...values.map(value=>{
      if(!value)return document.createElement('span')
      const b=document.createElement('button'),[y,m,d]=value.split('-')
      b.type='button';b.tabIndex=value===cursor?0:-1
      b.textContent=months?Number(m)+'月':Number(d)
      b.setAttribute('aria-label',y+'年'+Number(m)+'月'+(months?'':Number(d)+'日'))
      b.setAttribute('aria-pressed',String(months?value.slice(0,7)===input.value.slice(0,7):value===input.value))
      if(!months&&value===now)b.setAttribute('aria-current','date')
      if(!months&&Number(m)!==month)b.className='adjacent'
      b.onclick=()=>months?display(value,false):select(value)
      return b
    }))
    position()
  }
  function display(value,showMonths=months,focus=true){
    if(!value)return
    cursor=value;months=showMonths;render()
    if(focus)focusDay()
  }
  function close(){
    if(opened())panel.hidePopover()
  }
  function select(value){
    input.value=value
    input.dispatchEvent(new Event('input',{bubbles:true}))
    input.focus({preventScroll:true})
  }
  function open(focus){
    if(!opened()){
      panel.showPopover({source:trigger})
      display(validDate(input.value)?input.value:localToday(),false,false)
    }
    if(focus)focusDay()
  }
  // Retain the native invoker relationship for outside-click dismissal.
  // Measure in the same turn as showPopover, including after a window resize.
  trigger.onclick=event=>{
    event.preventDefault()
    if(opened())close();else open(true)
  }
  input.onclick=()=>open(false)
  input.oninput=close
  input.onkeydown=event=>{
    if(event.key==='ArrowDown'||event.key==='F4'){
      event.preventDefault()
      open(true)
    }
  }
  title.onclick=()=>display(cursor,!months)
  prev.onclick=()=>display(shiftMonth(cursor,-offset()),months,false)
  next.onclick=()=>display(shiftMonth(cursor,offset()),months,false)
  clear.onclick=()=>select('')
  today.onclick=()=>select(localToday())
  grid.onkeydown=event=>{
    const step=months?shiftMonth:shiftDay
    const index=months?(Number(cursor.slice(5,7))-1)%3:weekday(cursor),cols=months?3:7
    const moves={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols,Home:-index,End:cols-1-index}
    if(Object.hasOwn(moves,event.key))display(step(cursor,moves[event.key]))
    else if(event.key==='PageUp'||event.key==='PageDown')
      display(shiftMonth(cursor,(event.key==='PageUp'?-1:1)*(event.shiftKey||months?12:1)))
    else return
    event.preventDefault()
  }
  dialog.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&opened()){
      event.preventDefault();event.stopPropagation()
      close();input.focus({preventScroll:true})
    }
  })
  dialog.addEventListener('focusin',event=>{
    if(!field.contains(event.target)&&!panel.contains(event.target))close()
  })
  dialog.addEventListener('scroll',position)
  window.addEventListener('resize',position)
  return {close,disable(on){trigger.disabled=on;if(on)close()}}
}
