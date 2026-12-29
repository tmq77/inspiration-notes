// Changing selection, saving or typing should not recreate thousands of buttons.
// The variant covers anything captured by a button's label and event handlers.
export function createNoteList(host,{key,variant,build,update}){
  let scope,previous=new Map()
  function render(project,entries){
    const next=new Map()
    const nodes=[]
    let changed=scope!==project||entries.length!==previous.size
    for(const entry of entries){
      const id=key(entry),shape=variant(entry)
      const cached=scope===project?previous.get(id):null
      const record=cached&&cached.shape===shape?cached:{node:build(entry),shape}
      if(record!==cached||record.index!==nodes.length)changed=true
      record.index=nodes.length
      update(record.node,entry)
      next.set(id,record)
      nodes.push(record.node)
    }
    if(changed)host.replaceChildren(...nodes)
    previous=next
    scope=project
  }
  function clear(message){
    previous.clear()
    scope=undefined
    host.replaceChildren(message)
  }
  return {render,clear}
}

export function markerOffset(from,to,limit){
  return Math.min(limit,Math.max(-limit,from-to))
}

// Keep both feet visible, but never scroll back and forth for an almost full-width tab.
export function tabScrollDelta(tab,strip,curve){
  const free=strip.right-strip.left-(tab.right-tab.left)
  const inset=Math.max(0,Math.min(curve,Math.floor(free/2)))
  if(tab.left<strip.left+inset)return Math.floor(tab.left-strip.left-inset)
  if(tab.right>strip.right-inset)return Math.ceil(tab.right-strip.right+inset)
  return 0
}

// Move only the small marker. Labels, hit targets and the caret stay still.
export function positionMarker(previous,current,vertical=false){
  if(!current||previous===current)return
  let offset=0
  if(previous?.isConnected&&matchMedia('(prefers-reduced-motion: no-preference)').matches){
    offset=vertical?markerOffset(previous.offsetTop,current.offsetTop,36):
      markerOffset(previous.offsetLeft,current.offsetLeft,64)
  }
  current.style.setProperty('--mark-from',offset+'px')
}
