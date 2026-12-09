import {MAX_INPUT,MAX_COPY,MAX_INSERT,MAX_EDIT,normalizeArea,frameFor,cropArea,readRasterSize,validateRasterSize} from './screenshot-annotator-model.mjs'
import './screenshot-annotator.css'

const modes={
  frame:{name:'画框',hint:'拖出矩形来突出区域。'},
  number:{name:'编号',hint:'点击添加编号，按添加顺序递增。'},
  mosaic:{name:'马赛克',hint:'拖出打码区域，可调像素格大小；敏感信息请用实色遮盖。'},
  cover:{name:'实色遮盖',hint:'拖出要完全遮住的区域。建议用于账号、密钥等敏感信息。'},
  crop:{name:'裁剪',hint:'拖出要保留的区域。可以撤销。'}
}
const ink='#c42c51'
const element=(tag,attrs={},content='')=>{
  const e=document.createElement(tag)
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v)
  if(content)e.textContent=content
  return e
}
const button=(text,cls='')=>element('button',{type:'button',class:'btn '+cls},text)
function pngBlob(canvas){
  return new Promise((ok,fail)=>canvas.toBlob(blob=>blob?.size?ok(blob):fail(new Error('无法生成 PNG。')),'image/png'))
}
function dataUrl(blob){
  return new Promise((ok,fail)=>{
    const reader=new FileReader()
    reader.onload=()=>ok(reader.result)
    reader.onerror=()=>fail(new Error('无法读取输出 PNG。'))
    reader.readAsDataURL(blob)
  })
}
function paintOperation(base,temp,op){
  const ctx=base.getContext('2d')
  const {type,rect,size,n}=op
  const {x,y,w,h}=rect
  if(type==='crop')return
  if(type==='cover'){
    ctx.fillStyle='#121212';ctx.fillRect(x,y,w,h)
  }else if(type==='frame'){
    ctx.lineWidth=Math.max(1,Math.min(size,Math.floor(Math.min(w,h)/2)))
    ctx.strokeStyle=ink
    const offset=ctx.lineWidth/2
    ctx.strokeRect(x+offset,y+offset,w-offset*2,h-offset*2)
  }else if(type==='number'){
    ctx.fillStyle=ink
    ctx.beginPath();ctx.arc(x,y,size,0,2*Math.PI);ctx.fill()
    ctx.font='700 '+Math.max(10,Math.round(size*1.06))+'px sans-serif'
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(String(n),x,y+size/22)
  }else if(type==='mosaic'){
    temp.width=Math.max(1,Math.ceil(w/size));temp.height=Math.max(1,Math.ceil(h/size))
    const small=temp.getContext('2d')
    small.imageSmoothingEnabled=true
    small.drawImage(base,x,y,w,h,0,0,temp.width,temp.height)
    ctx.clearRect(x,y,w,h)
    ctx.imageSmoothingEnabled=false
    ctx.drawImage(temp,0,0,temp.width,temp.height,x,y,w,h)
    ctx.imageSmoothingEnabled=true
    temp.width=temp.height=1
  }
}
export function mountScreenshotAnnotator({copyPng,canInsert=()=>false,insertPng,onInserted,opener}={}){
  const dialog=element('dialog',{class:'shot-dialog','aria-labelledby':'shot-title'})
  const header=element('div',{class:'shot-head'})
  header.append(element('p',{class:'shot-kicker'},'离线小工具 / IMAGE'),
    element('h2',{id:'shot-title'},'截图标注'),
    element('p',{},'粘贴或选择一张截图。改动只留在此窗口，输出为一张新 PNG。'))
  const board=element('div',{class:'shot-board',tabindex:'0','aria-label':'截图画板'},'')
  const empty=element('div',{class:'shot-empty'})
  empty.append(element('strong',{},'在这里粘贴截图'),element('p',{},'Ctrl / ⌘ + V，也可以拖入或选择 PNG、JPEG 图片。'))
  const frame=element('div',{class:'shot-frame'})
  const canvas=element('canvas',{'aria-label':'截图编辑预览'})
  const ghost=element('span',{class:'shot-ghost','aria-hidden':'true',hidden:''})
  frame.append(canvas,ghost);frame.hidden=true;board.append(empty,frame)
  const panel=element('aside',{class:'shot-panel','aria-label':'标注工具'})
  const picker=element('input',{type:'file',accept:'.png,.jpg,.jpeg,image/png,image/jpeg',hidden:''})
  const choose=button('选择图片','shot-choose')
  panel.append(picker,choose)
  const palette=element('div',{class:'shot-palette','aria-label':'工具方式',role:'group'})
  const toolButtons={}
  for(const [type,tool] of Object.entries(modes)){
    toolButtons[type]=button(tool.name)
    toolButtons[type].setAttribute('aria-pressed','false');palette.append(toolButtons[type])
  }
  panel.append(palette)
  const hint=element('p',{class:'shot-hint'})
  const sizeRow=element('label',{class:'shot-size'})
  const tile=element('input',{type:'range',min:'4',max:'64',step:'1',value:'14','aria-label':'马赛克粗细'})
  const tileLabel=element('span',{},'马赛克粗细 · 14 px')
  sizeRow.append(tileLabel,tile)
  panel.append(sizeRow,hint)
  const details=element('details',{class:'shot-coordinate'})
  details.append(element('summary',{},'键盘输入位置'))
  const position=element('div',{class:'shot-position'})
  const fields={}
  for(const [key,label] of [['x','横坐标'],['y','纵坐标'],['w','宽度'],['h','高度']]){
    const labelNode=element('label',{},label)
    fields[key]={label:labelNode,input:element('input',{type:'number',min:key==='w'||key==='h'?'1':'0',step:'1',value:key==='w'||key==='h'?'100':'0'})}
    labelNode.append(fields[key].input);position.append(labelNode)
  }
  const applyByPosition=button('按位置应用')
  details.append(position,applyByPosition);panel.append(details)
  const history=element('div',{class:'shot-history'})
  const undo=button('撤销一步'), reset=button('清空图片')
  history.append(undo,reset);panel.append(history)
  const body=element('div',{class:'shot-main'});body.append(board,panel)
  const notice=element('p',{class:'shot-status',role:'status','aria-live':'polite'})
  const footer=element('div',{class:'actions shot-actions'})
  const close=button('关闭'),copy=button('复制 PNG','shot-copy'),insert=button('插入笔记','solid btn-primary')
  footer.append(close,copy,insert)
  dialog.append(header,body,notice,footer);document.body.append(dialog)
  const base=document.createElement('canvas'),sample=document.createElement('canvas')
  let decoded=null,source=null,ops=[],mode='frame',working=false,moving=null,inserted=false
  const read=()=>source?cropArea(source,ops):null
  function say(text){notice.textContent=text}
  function controls(){
    const area=read()
    for(const [type,b] of Object.entries(toolButtons)){
      b.disabled=working||!source||ops.length>=MAX_EDIT
      b.setAttribute('aria-pressed',String(type===mode))
    }
    choose.disabled=working;close.disabled=working
    undo.disabled=working||!ops.length;reset.disabled=working||!source
    copy.disabled=working||!source||typeof copyPng!=='function'
    insert.disabled=working||!source||typeof insertPng!=='function'||!canInsert()
    insert.title=insert.disabled&&!canInsert()?'打开笔记后即可插入。':'保存笔记时会写入 PNG 附件。'
    sizeRow.hidden=mode!=='mosaic'||!source
    details.hidden=!source
    fields.w.label.hidden=fields.h.label.hidden=mode==='number'
    applyByPosition.disabled=working||!source||ops.length>=MAX_EDIT
    hint.textContent=source?modes[mode].hint:'先粘贴或选择图片，再进行标注。'
    if(area){
      fields.x.input.max=String(area.w-1);fields.y.input.max=String(area.h-1)
      fields.w.input.max=String(area.w);fields.h.input.max=String(area.h)
    }
  }
  function render(rebuild=false){
    const area=read()
    frame.hidden=!area;empty.hidden=Boolean(area)
    if(!area){base.width=base.height=canvas.width=canvas.height=1;controls();return}
    if(rebuild){base.getContext('2d').clearRect(0,0,source.w,source.h);base.getContext('2d').drawImage(decoded,0,0)
      for(const op of ops)paintOperation(base,sample,op)}
    canvas.width=area.w;canvas.height=area.h
    canvas.getContext('2d').drawImage(base,area.x,area.y,area.w,area.h,0,0,area.w,area.h)
    frame.style.aspectRatio=area.w+' / '+area.h
    frame.style.setProperty('--shot-ratio',String(area.w/area.h))
    controls()
  }
  const saySize=()=>{const a=read();say(a?'输出尺寸：'+a.w+' × '+a.h+' 像素 · '+ops.length+' 项操作':'')}
  function add(rect){
    if(!read()||!rect||ops.length>=MAX_EDIT||working)return
    const a=read()
    const op={type:mode,rect,size:mode==='mosaic'?Number(tile.value):mode==='number'?Math.max(13,Math.min(70,Math.round(Math.max(a.w,a.h)/68))):Math.max(3,Math.round(Math.max(a.w,a.h)/330))}
    if(mode==='number')op.n=1+ops.filter(x=>x.type==='number').length
    ops.push(op);paintOperation(base,sample,op);render();saySize()
    if(ops.length===MAX_EDIT)say('已达 100 项操作上限，可以撤销后继续，或导出当前结果。')
  }
  for(const [type,b] of Object.entries(toolButtons))b.onclick=()=>{mode=type;controls()}
  tile.oninput=()=>{tileLabel.textContent='马赛克粗细 · '+tile.value+' px'}
  undo.onclick=()=>{ops.pop();render(true);saySize()}
  reset.onclick=()=>{decoded?.close();decoded=source=null;ops=[];picker.value='';render();say('已清空，可以粘贴或选择另一张图。');board.focus()}
  applyByPosition.onclick=()=>{
    const a=read();if(!a)return
    const [x,y,w,h]=Object.values(fields).map(field=>field.input.valueAsNumber)
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=a.w||y>=a.h){
      say('横纵坐标必须是当前画板内的整数像素。');return
    }
    if(mode==='number'){add({x:x+a.x,y:y+a.y,w:0,h:0});return}
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||x+w>a.w||y+h>a.h){
      say('宽高须为正整数，末端不能超出当前画板。');return
    }
    add({x:x+a.x,y:y+a.y,w,h})
  }
  function point(event){
    const bounds=canvas.getBoundingClientRect()
    return frameFor(bounds.width,bounds.height,read(),(event.clientX-bounds.left)/bounds.width,(event.clientY-bounds.top)/bounds.height)
  }
  function dragArea(event){
    const end=point(event),a=read()
    return normalizeArea(moving.start.x,moving.start.y,end.x,end.y,a)
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0||!source||working||ops.length>=MAX_EDIT||moving)return
    e.preventDefault()
    const start=point(e)
    if(mode==='number'){const a=read();add({x:Math.min(start.x,a.x+a.w-1),y:Math.min(start.y,a.y+a.h-1),w:0,h:0});return}
    moving={start,id:e.pointerId};canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove=e=>{
    if(moving?.id!==e.pointerId)return
    const a=read(),rect=dragArea(e)
    ghost.hidden=!rect
    if(!rect)return
    for(const [k,value] of Object.entries({left:(rect.x-a.x)/a.w,top:(rect.y-a.y)/a.h,width:rect.w/a.w,height:rect.h/a.h}))
      ghost.style[k]=(value*100)+'%'
  }
  canvas.onpointerup=e=>{
    if(moving?.id!==e.pointerId)return
    const rect=dragArea(e);moving=null;ghost.hidden=true;add(rect)
  }
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{moving=null;ghost.hidden=true}
  async function load(file){
    if(working||!file)return
    if(ops.length){say('已有未清空的标注。请先复制结果或清空，再选择新图片。');return}
    working=true;controls();say('正在读取图片…')
    try{
      if(file.size>MAX_INPUT)throw new Error('原图不能超过 12 MiB。')
      const header=readRasterSize(new Uint8Array(await file.arrayBuffer()))
      validateRasterSize(header)
      const picture=await createImageBitmap(file)
      try{validateRasterSize(picture)}catch(error){picture.close();throw error}
      decoded?.close();decoded=picture;source={x:0,y:0,w:picture.width,h:picture.height}
      base.width=source.w;base.height=source.h;ops=[]
      render(true);saySize();board.focus()
    }catch(error){say(error.message||'无法打开图片。')}
    finally{working=false;controls();picker.value=''}
  }
  const checkTransfer=type=>{
    const name=String(type||'').toLowerCase()
    return name.startsWith('image/')
  }
  dialog.addEventListener('paste',event=>{
    if(!dialog.open)return
    const dt=event.clipboardData
    const file=[...(dt?.files??[])].find(f=>checkTransfer(f.type))||
      [...(dt?.items??[])].find(i=>i.kind==='file'&&checkTransfer(i.type))?.getAsFile()
    if(file){event.preventDefault();event.stopPropagation();void load(file)}
    else if(event.target===board){event.preventDefault();say('剪贴板里没有可粘贴的截图。也可以选择 PNG 或 JPEG。')}
  })
  board.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault()})
  board.addEventListener('drop',event=>{if(event.dataTransfer?.files?.length){event.preventDefault();event.stopPropagation();void load(event.dataTransfer.files[0])}})
  choose.onclick=()=>picker.click()
  picker.onchange=()=>void load(picker.files[0])
  async function output(kind){
    if(working||!source)return
    working=true;controls();say('正在生成 PNG…')
    try{
      const blob=await pngBlob(canvas)
      if(kind==='copy'){
        if(blob.size>MAX_COPY)throw new Error('要复制的 PNG 不能超过 8 MiB，请先裁剪。')
        await copyPng(await dataUrl(blob));say('已复制标注后的 PNG。')
      }else{
        if(blob.size>MAX_INSERT)throw new Error('要插入的 PNG 不能超过 6 MiB，请先裁剪。')
        await insertPng(new File([blob],'标注截图.png',{type:'image/png'}))
        say('已插入笔记草稿。');inserted=true;dialog.close()
      }
    }catch(error){say(error.message||'未完成当前操作。')}
    finally{working=false;controls()}
  }
  copy.onclick=()=>void output('copy')
  insert.onclick=()=>void output('insert')
  close.onclick=()=>{if(!working)dialog.close()}
  dialog.addEventListener('cancel',event=>{if(working)event.preventDefault()})
  dialog.addEventListener('keydown',event=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='z'&&!event.shiftKey&&event.target?.tagName!=='INPUT'&&ops.length&&!working){
      event.preventDefault();undo.click()
    }
  })
  let restoreFocus=null
  dialog.addEventListener('close',()=>{
    if(inserted){inserted=false;onInserted?.()}
    else if(restoreFocus?.isConnected)restoreFocus.focus()
    restoreFocus=null
  })
  controls()
  return {
    open(){
      if(dialog.open)return
      restoreFocus=opener??document.activeElement
      controls();dialog.showModal();board.focus()
    },
    working:()=>working,isOpen:()=>dialog.open
  }
}
