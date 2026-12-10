async function closeDecision(request,show,discard=async()=>true){
  const state=await request()
  if(!state||state.blocked){
    await show({type:'info',message:state?'请等当前编辑或保存完成，再关闭窗口。':'暂时无法确认草稿状态，请稍后再关闭窗口。',buttons:['返回编辑']},{kind:state?'blocked':'unknown',actions:['back']})
    return false
  }
  if(!state.dirty.length)return true
  const max=8
  const detail=state.dirty.slice(0,max).join('\n')+(state.dirty.length>max?'\n另有 '+(state.dirty.length-max)+' 篇未保存。':'')
  const buttons=state.backupReady?['返回编辑','保留草稿并退出','放弃并退出']:['返回编辑','放弃并退出']
  const actions=state.backupReady?['back','keep','discard']:['back','discard']
  const {response}=await show({type:'warning',message:'以下笔记还有未保存的改动。确定退出？',detail,buttons,defaultId:0,cancelId:0},{
    kind:state.backupReady?'dirty':'unbacked',actions,paths:state.dirty.slice(0,max),remaining:Math.max(0,state.dirty.length-max)
  })
  if(state.backupReady&&response===1)return true
  if(response!==(state.backupReady?2:1))return false
  return discard(state.records??[])
}
module.exports={closeDecision}
