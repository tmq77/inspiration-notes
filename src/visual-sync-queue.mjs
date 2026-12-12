export function createVisualSyncQueue({
  current,write,onError=()=>{},blocked=()=>false,now=Date.now,
  schedule=setTimeout,cancel=clearTimeout,delay=240,maxDelay=900
}){
  let pending=null,timer=null
  function stopTimer(){
    if(timer!==null){cancel(timer);timer=null}
  }
  function cancelPending(){
    stopTimer();pending=null
  }
  function flush(){
    if(blocked())return false
    const record=current()
    cancelPending()
    if(!record)return true
    try{
      write(record)
      return true
    }catch(error){
      // Keep the editor dirty. Retry only on a new edit or an explicit flush.
      pending={record,started:now()}
      onError(record,error)
      return false
    }
  }
  function arm(){
    stopTimer()
    if(!pending||blocked())return
    const job=pending
    timer=schedule(()=>{
      timer=null
      if(pending!==job)return
      if(current()!==job.record){cancelPending();return}
      flush()
    },Math.max(0,Math.min(delay,job.started+maxDelay-now())))
  }
  return {
    note(record){
      if(!record||current()!==record)return false
      const fresh=pending?.record!==record
      if(fresh)pending={record,started:now()}
      arm()
      return fresh
    },
    has:record=>Boolean(record&&pending?.record===record),
    resume:arm,flush,cancel:cancelPending
  }
}
