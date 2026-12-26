import { icon } from './icons.mjs'
import { hexToHsl,hslToHex,paintSlider } from './colour-controls.mjs'

export function createFontMenu({wrap,trigger,value,list,options,onChange,kinds=[],fitWithin}){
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
    list.hidden=false;trigger.setAttribute('aria-expanded','true')
    if(fitWithin){
      trigger.scrollIntoView({block:'nearest'})
      list.style.removeProperty('--menu-room')
      const bounds=fitWithin.getBoundingClientRect(),box=trigger.getBoundingClientRect()
      const below=bounds.bottom-box.bottom-8,above=box.top-bounds.top-8
      list.classList.toggle('opens-up',below<list.offsetHeight&&above>below)
      list.style.setProperty('--menu-room',Math.max(0,above,below)+'px')
    }
    setActive(index)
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

export function createTypographyMenu(container,{key,name,faces},onChange){
  const wrap=document.createElement('div'),label=document.createElement('label'),trigger=document.createElement('button')
  const value=document.createElement('span'),badge=document.createElement('small'),list=document.createElement('ul')
  wrap.className='type-font-wrap'
  label.textContent=name;label.htmlFor=trigger.id='type-'+key
  list.id=trigger.id+'-options';list.className='paper-options';list.hidden=true
  list.setAttribute('role','listbox');list.setAttribute('aria-label',name+'字体')
  trigger.type='button';trigger.className='paper-control font-trigger'
  trigger.setAttribute('role','combobox');trigger.setAttribute('aria-label',name+'字体')
  trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-controls',list.id)
  trigger.setAttribute('aria-expanded','false')
  badge.textContent='跟随主题'
  trigger.append(value,badge,icon('down','control-chevron'))
  wrap.append(label,trigger,list);container.append(wrap)
  const menu=createFontMenu({
    wrap,trigger,value,list,options:[{id:'theme',name:'跟随主题'},...faces],kinds:['默认'],
    fitWithin:container.closest('.settings-scroll'),onChange
  })
  return {
    close:menu.close,
    set(selected,preset){
      const face=faces.find(f=>f.id===preset)
      list.querySelector('small').textContent=face.name
      menu.set(selected)
      badge.hidden=selected!=='theme'
      if(selected==='theme')value.textContent=face.name
    }
  }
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
