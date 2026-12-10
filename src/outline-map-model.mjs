const cardWidth=196,rootWidth=204,cardHeight=44,gutter=56,rowGap=22
export function buildOutlineMap(label,items){
  const root={label,children:[],descendants:0}
  const stack=[root]
  for(const item of items){
    while(stack.length>1&&stack.at(-1).item.depth>=item.depth)stack.pop()
    const node={item,label:item.label,children:[],descendants:0}
    stack.at(-1).children.push(node)
    for(const ancestor of stack)ancestor.descendants++
    stack.push(node)
  }
  return root
}
export function layoutOutlineMap(root,toggles=new Map()){
  const nodes=[],links=[]
  let nextRow=0,maxRight=0
  function visit(node,level=0,parent=null){
    const branch=node.children.length>0
    const expanded=branch&&(!level||(toggles.get(node.item.index)??level<2))
    const width=level?cardWidth:rootWidth
    const x=parent?parent.x+parent.width+gutter:0
    const record={node,expanded,x,y:0,width,height:cardHeight}
    nodes.push(record)
    if(parent)links.push({from:parent,to:record})
    maxRight=Math.max(maxRight,x+width)
    if(expanded){
      let first=null,last
      for(const child of node.children){
        last=visit(child,level+1,record)
        first??=last
      }
      record.y=(first.y+last.y)/2
    }else{
      record.y=nextRow
      nextRow+=cardHeight+rowGap
    }
    return record
  }
  visit(root)
  return {nodes,links,width:maxRight,height:nextRow-rowGap}
}
export function fitOutlineMap(layout,viewport,padding=24){
  const scale=Math.max(.001,Math.min(1,(viewport.width-padding*2)/layout.width,(viewport.height-padding*2)/layout.height))
  return {scale,x:(viewport.width-layout.width*scale)/2,y:(viewport.height-layout.height*scale)/2}
}
