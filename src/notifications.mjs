// The last action owns the feedback. An earlier timeout must never clear it.
export function createNotifications({toast,status,icon}){
  let timer
  function clearNotice(){
    clearTimeout(timer)
    toast.hidden=true
    delete status.dataset.confirmed
  }
  function notice(message,kind='info'){
    clearNotice()
    const text=String(message)
    toast.dataset.kind=kind
    toast.replaceChildren(icon(kind==='success'?'check':kind==='error'?'alert':'info'),text)
    toast.hidden=false
    const duration=kind==='success'?2200:kind==='error'?6200:4400
    timer=setTimeout(clearNotice,Math.max(duration,Math.min(text.length*100,10000)))
  }
  function confirmSave(){
    clearNotice()
    status.dataset.confirmed='true'
    timer=setTimeout(clearNotice,1600)
  }
  return {notice,clearNotice,confirmSave}
}
