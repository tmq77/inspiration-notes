import {parseTable,textTableMarkdown,textTableCSV} from './table-converter-model.mjs'
import './table-converter.css'

const elt=(tag,cls,text)=>{
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text)el.textContent=text
  return el
}
const btn=(id,text)=>{
  const el=elt('button','btn',text);el.type='button'
  if(id)el.id=id
  return el
}
const sepNames={tab:'制表符',comma:'逗号',semicolon:'分号'}

function createPanel(prefix){
  const wrap=elt('section','tc-panel'),options=elt('div','tc-options')
  const data=elt('textarea','tc-data')
  data.id=prefix+'-data'; data.rows=5;data.spellcheck=false
  data.placeholder='粘贴从 Excel 复制的单元格，或粘贴 CSV 文本'
  const dataLabel=elt('label',null,'表格数据');dataLabel.htmlFor=data.id
  const delimiter=elt('fieldset','tc-delimiter')
  const legend=elt('legend','tc-legend','分隔符');delimiter.append(legend)
  const choices=[['auto','自动'],...Object.entries(sepNames)]
  const radios=new Map()
  for(const [value,label] of choices){
    const option=elt('input')
    option.type='radio';option.name=prefix+'-delimiter';option.value=value
    option.id=prefix+'-delimiter-'+value
    option.checked=value==='auto'
    const pick=elt('label',null,label);pick.htmlFor=option.id
    radios.set(value,option);delimiter.append(option,pick)
  }
  const hasHeader=elt('input')
  hasHeader.type='checkbox';hasHeader.id=prefix+'-header'
  const headerLabel=elt('label','tc-checkbox')
  headerLabel.htmlFor=hasHeader.id;headerLabel.append(hasHeader,'首行作为表头')
  options.append(delimiter,headerLabel)
  const preview=elt('div','tc-preview'),status=elt('p','tc-status')
  preview.tabIndex=0;preview.setAttribute('role','region');preview.setAttribute('aria-label','表格预览')
  status.setAttribute('role','status')
  wrap.append(dataLabel,data,options,status,preview)
  let current=null
  function read(){
    current=null
    preview.replaceChildren();preview.hidden=true
    status.classList.remove('tc-error')
    if(!data.value.trim()){status.textContent='尚未粘贴数据。';return}
    try{
      const {rows,delimiter:detected}=parseTable(data.value,[...radios].find(([,radio])=>radio.checked)?.[0]??'auto')
      current={rows,detected}
      const header=hasHeader.checked?rows[0]:rows[0].map((_,i)=>'列 '+(i+1))
      const body=rows.slice(hasHeader.checked?1:0)
      const table=elt('table'),thead=table.createTHead().insertRow(),tbody=table.createTBody()
      for(const cell of header.slice(0,12))thead.append(elt('th',null,cell))
      for(const row of body.slice(0,12)){
        const tr=tbody.insertRow()
        for(const cell of row.slice(0,12))tr.insertCell().textContent=cell
      }
      const showPartial=body.length>12||header.length>12
      const multiline=rows.some(row=>row.some(cell=>cell.includes('\n')))
      const spaces=rows.some(row=>row.some(cell=>/^[ \t]|[ \t]$|\t| {2,}/.test(cell)))
      const notes=[]
      if(showPartial)notes.push('仅预览前 12 行、12 列，输出保留全部数据')
      if(multiline)notes.push('Markdown 将单元格内换行折成一行，CSV 保留')
      if(spaces)notes.push('Markdown 会整理单元格边缘和连续空白')
      status.textContent=rows.length+' 行 × '+header.length+' 列 · '+sepNames[detected]+(notes.length?' · '+notes.join('；'):'')
      preview.hidden=false;preview.append(table)
    }catch(err){
      status.textContent=err.message||'找不到有效表格数据。'
      status.classList.add('tc-error')
    }
  }
  for(const [el,type] of [[data,'input'],[delimiter,'change'],[hasHeader,'change']])el.addEventListener(type,read)
  return {wrap,data,
    reset(){data.value='';radios.get('auto').checked=true;hasHeader.checked=false;read()},
    markdown(){if(!current)throw new Error('请先粘贴有效的 CSV 或 Excel 表格数据。');return textTableMarkdown(current.rows,hasHeader.checked)},
    csv(){if(!current)throw new Error('请先粘贴有效的 CSV 或 Excel 表格数据。');return textTableCSV(current.rows)},
    status}
}

export function mountTableConverter({host,blank,clipboard,notify=()=>{}}){
  const existing=[...host.children]
  const visual=createPanel('edit-tc')
  visual.wrap.id='edit-tc-paste'
  const modes=elt('div','tc-tabs')
  modes.setAttribute('role','tablist');modes.setAttribute('aria-label','表格来源')
  const buttons=[btn('edit-tc-blank-tab','新建空表'),btn('edit-tc-paste-tab','从数据粘贴')]
  const fields=elt('div','tc-fields');fields.id='edit-tc-blank'
  for(const node of existing)fields.append(node)
  for(const [i,button] of buttons.entries()){
    button.setAttribute('role','tab')
    const panel=i?visual.wrap:fields
    panel.setAttribute('role','tabpanel')
    panel.setAttribute('aria-labelledby',button.id)
    button.setAttribute('aria-controls',panel.id)
    button.onclick=()=>select(i)
    button.onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
      event.preventDefault()
      const target=event.key==='Home'?0:event.key==='End'?1:1-i
      select(target);buttons[target].focus()
    }
    modes.append(button)
  }
  host.append(modes,fields,visual.wrap)
  let mode=0
  function select(next){
    mode=next
    fields.hidden=Boolean(next);visual.wrap.hidden=!next
    for(const el of fields.querySelectorAll('input'))el.disabled=Boolean(next)
    for(const [i,button] of buttons.entries()){
      button.setAttribute('aria-selected',String(i===next));button.tabIndex=i===next?0:-1
    }
  }
  select(0)

  const dialog=elt('dialog','tc-dialog'),title=elt('h2',null,'表格转换器')
  title.id='tc-title';dialog.setAttribute('aria-labelledby',title.id)
  const standalone=createPanel('standalone-tc')
  const actions=elt('div','actions tc-actions')
  const close=btn('', '关闭'),md=btn('', '复制 Markdown'),csv=btn('', '复制 CSV')
  const copied=elt('span','tc-copied');copied.setAttribute('role','status')
  actions.append(copied,close,md,csv);dialog.append(title,standalone.wrap,actions);document.body.append(dialog)
  close.onclick=()=>dialog.close()
  async function copy(which){
    try{
      const value=which==='CSV'?standalone.csv():standalone.markdown()
      if(value.length>50000)throw new Error('复制内容超过 50,000 个字符。请分批转换。')
      await clipboard(value)
      copied.textContent='已复制 '+which
      notify(copied.textContent+'。')
    }catch(e){copied.textContent=e?.message||'复制失败。'}
  }
  md.onclick=()=>void copy('Markdown');csv.onclick=()=>void copy('CSV')
  return {
    reset(){visual.reset();select(0)},
    markdown(){return mode?visual.markdown():blank()},
    isOpen:()=>dialog.open,
    open(){if(dialog.open)return;standalone.reset();copied.textContent='';dialog.showModal();standalone.data.focus()}
  }
}
