import './close-prompt.css'

const headings={
  dirty:['退出前，处理未保存的笔记','保留草稿可以下次继续，不会改写 Markdown 原文件。'],
  unbacked:['退出前，处理未保存的笔记','草稿未能备份。返回编辑并保存，或放弃这次改动。'],
  jot:['随手记还没保存到本机','请返回重试或复制文字，窗口会保持打开。'],
  conversion:['最新修改尚未保存','请点击右下角的“转换失败”取回文字，或撤销最近的修改后再保存。'],
  blocked:['操作还没完成','等当前编辑或保存完成后，再关闭窗口。'],
  unknown:['暂时无法确认草稿状态','为避免丢失改动，窗口会保持打开。'],
  discardFailed:['没有删除草稿备份','窗口仍保持打开。你可以返回编辑并保存。']
}
const labels={back:'返回编辑',keep:'保留草稿并退出',discard:'放弃并退出'}

export function createClosePrompt($){
  const panel=$('close-prompt'),title=$('close-prompt-title'),description=$('close-prompt-desc')
  const details=$('close-prompt-files'),more=$('close-prompt-more'),form=$('close-prompt-actions')
  return {
    show({kind,paths=[],remaining=0,actions=['back']}={}){
      if(!Object.hasOwn(headings,kind)||panel.open)return 0
      ;[title.textContent,description.textContent]=headings[kind]
      details.replaceChildren(...paths.map(name=>{
        const item=document.createElement('li')
        item.textContent=name
        return item
      }))
      details.hidden=!paths.length
      more.hidden=!remaining
      more.textContent=remaining?'另有 '+remaining+' 篇未保存笔记。':''
      const warning=actions.includes('discard')
      panel.dataset.kind=warning?'dirty':'info'
      form.replaceChildren(...actions.map((action,index)=>{
        const button=document.createElement('button')
        button.type='submit';button.value=String(index);button.dataset.closeAction=action
        button.className=action==='keep'?'solid':action==='discard'?'solid danger close-prompt-discard':'btn'
        button.textContent=labels[action];button.autofocus=index===0
        return button
      }))
      panel.returnValue=''
      return new Promise(resolve=>{
        const closed=()=>{
          const response=Number(panel.returnValue)
          panel.returnValue=''
          resolve(Number.isInteger(response)&&response>=0&&response<actions.length?response:0)
        }
        panel.addEventListener('close',closed,{once:true})
        try{panel.showModal()}catch{panel.removeEventListener('close',closed);resolve(0)}
      })
    },
    dismiss(){if(panel.open)panel.close()}
  }
}
