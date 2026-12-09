import { icon } from './icons.mjs'
import { hexToHsl,hslToHex,paintSlider } from './colour-controls.mjs'

export function createFontMenu({wrap,trigger,value,list,options,onChange,kinds=['系统','圆体','宋体']}){
  let selected=0,active=0,search='',lastKey=0
  const rows=options.map((item,i)=>{
    const row=document.createElement('li'),copy=document.createElement('span')
    row.id=list.id+'-'+item.id;row.setAttribute('role','option');row.className='paper-option'
    const name=document.createElement('strong');name.textContent=item.name
    copy.append(name)
    if(kinds[i]){const kind=document.createElement('small');kind.textContent=kinds[i];copy.append(kind)}
    row.append(copy,icon('check','option-check'))
    row.addEventListener('pointerdown',e=>e.preventDefault())
    row.addEventListener('click',()=>commit(i))
    return row
  })
  list.append(...rows)
  function setActive(next){
    active=Math.max(0,Math.min(rows.length-1,next))
    for(const [i,row] of rows.entries())row.dataset.active=String(i===active)
    if(list.hidden)return
    trigger.setAttribute('aria-activedescendant',rows[active].id)
    const row=rows[active]
    if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop
    else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight
  }
  function set(id){
    selected=Math.max(0,options.findIndex(o=>o.id===id))
    value.textContent=options[selected].name
    for(const [i,row] of rows.entries())row.setAttribute('aria-selected',String(i===selected))
    setActive(selected)
  }
  function close(){
    list.hidden=true;trigger.setAttribute('aria-expanded','false');trigger.removeAttribute('aria-activedescendant')
    search=''
  }
  function open(index=selected){
    list.hidden=false;trigger.setAttribute('aria-expanded','true');setActive(index)
  }
  function commit(index){
    set(options[index].id);close();trigger.focus({preventScroll:true});onChange(options[index].id)
  }
  trigger.addEventListener('click',()=>{if(list.hidden)open();else close()})
  trigger.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return
    const key=e.key,showing=!list.hidden
    let handled=true
    if(key==='Escape'&&showing)close()
    else if(key==='ArrowDown'||key==='ArrowUp'){
      if(showing)setActive(active+(key==='ArrowDown'?1:-1));else open()
    }else if(key==='Home'||key==='End'){
      const next=key==='Home'?0:rows.length-1
      if(showing)setActive(next);else open(next)
    }else if((key==='Enter'||key===' ')&&showing)commit(active)
    else if(key.length===1&&key!==' '){
      if(performance.now()-lastKey>650)search=''
      lastKey=performance.now()
      search+=key.toLowerCase()
      const match=options.findIndex(o=>o.name.toLowerCase().startsWith(search))
      if(match>=0){if(showing)setActive(match);else open(match)}
    }else handled=false
    if(handled){e.preventDefault();e.stopPropagation()}
  })
  trigger.addEventListener('blur',close)
  document.addEventListener('pointerdown',e=>{if(!wrap.contains(e.target))close()})
  set(options[0].id)
  return {set,close}
}

export function createColorPanel({trigger,panel,swatch,chip,inputs,outputs,onChange}){
  let colors=[0,0,0]
  function paint(hex){
    const [h,s,l]=colors
    for(const [i,input] of inputs.entries()){
      input.value=String(Math.round(colors[i]))
      outputs[i].value=input.value+(i?'%':'°')
      paintSlider(input)
    }
    inputs[1].style.setProperty('--slider-gradient','linear-gradient(90deg,'+hslToHex([h,0,l])+','+hslToHex([h,100,l])+')')
    inputs[2].style.setProperty('--slider-gradient','linear-gradient(90deg,#000,'+hslToHex([h,s,50])+',#fff)')
    trigger.dataset.hex=hex;swatch.style.backgroundColor=hex;chip.textContent=hex
    chip.style.setProperty('--chip-color',hex)
  }
  function set(hex){colors=hexToHsl(hex);paint(hex)}
  function close(focus=false){
    panel.hidden=true;trigger.setAttribute('aria-expanded','false')
    if(focus)trigger.focus({preventScroll:true})
  }
  trigger.addEventListener('click',()=>{
    if(!panel.hidden){close();return}
    panel.hidden=false;trigger.setAttribute('aria-expanded','true')
    inputs[0].focus({preventScroll:true})
    panel.scrollIntoView({block:'nearest'})
  })
  for(const [i,input] of inputs.entries())input.addEventListener('input',()=>{
    colors[i]=input.valueAsNumber
    const hex=hslToHex(colors);paint(hex);onChange(hex)
  })
  function escape(e){
    if(e.key==='Escape'&&!panel.hidden){
      e.preventDefault();e.stopPropagation();close(true)
    }
  }
  trigger.addEventListener('keydown',escape);panel.addEventListener('keydown',escape)
  document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!trigger.contains(e.target))close()})
  return {set,close}
}
