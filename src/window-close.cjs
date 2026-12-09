async function closeDecision(request,show){
  const state=await request()
  if(!state||state.blocked){
    await show({type:'info',message:state?'请等当前编辑或保存完成，再关闭窗口。':'暂时无法确认草稿状态，请稍后再关闭窗口。',buttons:['返回编辑']})
    return false
  }
  if(!state.dirty.length)return true
  const max=8
  const detail=state.dirty.slice(0,max).join('\n')+(state.dirty.length>max?'\n另有 '+(state.dirty.length-max)+' 篇未保存。':'')
  const {response}=await show({type:'warning',message:'以下笔记还有未保存的改动。确定退出？',detail,buttons:['返回编辑','放弃并退出'],defaultId:0,cancelId:0})
  return response===1
}
module.exports={closeDecision}
