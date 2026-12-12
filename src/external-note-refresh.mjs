const isMissing=error=>['ENOENT','ENOTDIR'].includes(error?.code)

// Only the current project's open tabs are candidates. Check the active tab
// first and one other per tick; leave larger collections to the round robin.
export function createExternalNoteRefresh({
  getScope,probe,read,syncActive=()=>{},onClean,onConflict,onAvailable=()=>{},
  delay=3000,auditDelay=60000,now=()=>Date.now(),
  visible=()=>typeof document==='undefined'||document.visibilityState!=='hidden'
}){
  const states=new WeakMap()
  let timer=null,pending=null,rotation=0,lastProject=null,generation=0
  const statusFor=(tab,draft,file)=>{
    const current=states.get(tab)
    if(current?.draft===draft&&current.file===file)return current
    const next={draft,file,checkedAt:null,fingerprint:null,warning:null,missing:false,dirty:draft.dirty}
    states.set(tab,next)
    return next
  }
  function sameCurrent(projectId,tab,draft,file,version,identity,ticket){
    if(generation!==ticket||!visible()||draft.identity!==identity)return null
    const scope=getScope()
    if(scope?.projectId!==projectId||!scope.tabs.includes(tab)||tab.rel!==file||tab.draft!==draft||draft.version!==version)return null
    return scope
  }
  async function examine(projectId,tab,ticket){
    const {draft,rel:file}=tab,base=draft.version,identity=draft.identity
    const state=statusFor(tab,draft,file)
    const scopeNow=()=>sameCurrent(projectId,tab,draft,file,base,identity,ticket)
    if(!scopeNow())return
    const started=now()
    let result,error,fingerprint=null
    try{
      if(probe){
        fingerprint=(await probe(projectId,file))?.fingerprint??null
        if(!scopeNow())return
        if(fingerprint&&fingerprint===state.fingerprint&&state.checkedAt!==null&&started-state.checkedAt<auditDelay&&!(state.warning&&state.dirty&&!draft.dirty))return
      }
      result=await read(projectId,file)
    }catch(e){error=e}
    let scope=scopeNow()
    if(!scope)return
    // The current editor can hold a newer selection/document than the Draft
    // until its next paint or update callback. Flush before deciding to replace.
    if(scope.active===tab&&syncActive()===false)return
    scope=scopeNow()
    if(!scope)return
    state.checkedAt=started
    state.fingerprint=fingerprint
    state.dirty=draft.dirty
    const active=scope.active===tab, details={projectId,tab,active}
    function warn(kind,data={}){
      const key=kind+'\0'+(data.result?.version??data.error?.code??'')+'\0'+(data.result?.identity??'')
      if(state.warning===key)return
      state.warning=key
      onConflict({...details,kind,...data})
    }
    if(error){
      if(isMissing(error)){state.missing=true;warn('missing',{error});return}
      // A file growing during a read is transient: a new probe/audit will run.
      if(error.code==='CONFLICT'){state.fingerprint=null;return}
      warn('unreadable',{error})
      return
    }
    if(!result||result.rel!==file){
      state.missing=true;warn('missing');return
    }
    // A vanished path does not prove identity after reappearance, even with the same bytes.
    if(state.missing){warn('replaced',{result});return}
    const replaced=identity&&result.identity&&identity!==result.identity
    if(result.version===base&&!replaced){
      if(state.warning)onAvailable({...details,result})
      state.warning=null;state.missing=false
      return
    }
    if(draft.dirty){warn(replaced&&result.version===base?'replaced':'changed',{result});return}
    // Clear a stale notice (e.g. temporarily unreadable or a draft undid to
    // clean) only after handing the exact fetched version to the renderer.
    await onClean({...details,result})
    if(tab.draft===draft&&draft.version===result.version&&(!result.identity||draft.identity===result.identity)){
      if(state.warning)onAvailable({...details,result})
      state.warning=null
    }else state.fingerprint=null // The renderer declined a refresh; retry safely next tick.
  }
  function scan(){
    if(pending)return pending
    if(!visible())return Promise.resolve()
    const scope=getScope()
    if(!scope?.tabs.length)return Promise.resolve()
    if(scope.projectId!==lastProject){lastProject=scope.projectId;rotation=0}
    const others=scope.tabs.filter(t=>t!==scope.active)
    const batch=scope.active?[scope.active]:[]
    if(others.length){batch.push(others[rotation%others.length]);rotation++}
    const ticket=generation
    pending=(async()=>{for(const tab of batch)await examine(scope.projectId,tab,ticket)})().finally(()=>{pending=null})
    return pending
  }
  const scheduled=()=>{void scan().catch(()=>{})}
  const onVisible=()=>{if(visible())scheduled()}
  function start(){
    if(timer!==null)return
    timer=setInterval(scheduled,delay)
    if(typeof document!=='undefined')document.addEventListener('visibilitychange',onVisible)
    if(typeof window!=='undefined')window.addEventListener('focus',onVisible)
    scheduled()
  }
  function stop(){
    if(timer!==null)clearInterval(timer)
    timer=null;generation++
    if(typeof document!=='undefined')document.removeEventListener('visibilitychange',onVisible)
    if(typeof window!=='undefined')window.removeEventListener('focus',onVisible)
  }
  return {start,stop,scan}
}
