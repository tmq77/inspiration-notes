export function createWordStats(output){
  let worker=null,broken=false,serial=0,pending=null,running=null,timer=null
  let documentKey,lastText,lastPlain,lastSelected
  let currentLabel=''
  const countFmt=new Intl.NumberFormat('zh-CN')
  function show(label,title){
    if(currentLabel!==label){output.textContent=label;currentLabel=label}
    output.title=title
  }
  function pump(){
    if(!pending||running||timer)return
    const data=pending;pending=null
    if(broken){show('字数不可用','无法启动离线统计');return}
    if(!worker){
      try{
        worker=new Worker(new URL('./word-stats-worker.mjs',import.meta.url),{type:'module'})
        worker.onmessage=({data:{id,result}})=>{
          if(running?.id!==id)return
          const {selected}=running
          running=null
          if(id===serial&&documentKey){
            const label=selected?'已选':'全文'
            if(result)show(label+' '+countFmt.format(result.total)+' 字',result.han+' 个汉字、'+result.words+' 个词或数字组（不计代码、格式标记和裸网址）')
            else show('字数不可用','当前文档无法统计')
          }
          pump()
        }
        worker.onerror=()=>{worker?.terminate();worker=null;broken=true;running=null;if(documentKey)show('字数不可用','无法启动离线统计')}
      }catch{broken=true;show('字数不可用','无法启动离线统计');return}
    }
    running=data;worker.postMessage(data)
  }
  return {
    update(key,text,opts={}){
      const selected=Boolean(opts.selected),plain=Boolean(opts.plain)
      if(documentKey===key&&lastText===text&&selected===lastSelected&&plain===lastPlain)return
      if(documentKey!==key||selected!==lastSelected)show(key?(selected?'统计选区…':'统计全文…'):'','')
      documentKey=key;lastText=text;lastSelected=selected;lastPlain=plain
      output.hidden=!key
      clearTimeout(timer);timer=null
      const id=++serial
      pending=key?{id,text,plain,selected}:null
      if(key)timer=setTimeout(()=>{timer=null;pump()},selected?130:260)
    }
  }
}
