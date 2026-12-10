import {formulaTemplates,formulaSlotLimit,buildFormula} from './formula-builder-model.mjs'
import './formula-builder.css'

function el(tag,cls='',text=''){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text)node.textContent=text
  return node
}
function button(label,cls='btn',type='button'){
  const node=el('button',cls,label)
  node.type=type
  return node
}

let instances=0
export function mountFormulaBuilder({onInserted=()=>{}}={}){
  const uid='formula-builder-'+ ++instances
  const dialog=el('dialog','formula-builder')
  const form=el('form'),header=el('header','formula-header')
  const title=el('h2','','公式手写板')
  title.id=uid+'-title'
  dialog.setAttribute('aria-labelledby',title.id)
  header.append(el('p','formula-kicker','数学工具'),title,
    el('p','formula-description','先选结构，再把表达式填进去。不用记 LaTeX 模板。'))

  const templates=el('div','formula-templates'),controls=el('div','formula-controls'),fields=el('div','formula-fields')
  templates.setAttribute('role','group')
  templates.setAttribute('aria-label','公式结构')
  const mode=el('fieldset','formula-mode')
  const inline=modeRadio('inline','行内公式')
  const block=modeRadio('block','块级公式')
  mode.append(el('legend','','插入方式'),inline.label,block.label)
  controls.append(mode)

  const preview=el('div','formula-preview')
  const previewBox=el('section','formula-preview-panel')
  const previewTitle=el('h3','','实时预览')
  const output=el('code','formula-source')
  previewTitle.id=uid+'-preview'
  previewBox.setAttribute('aria-labelledby',previewTitle.id)
  previewBox.append(previewTitle,preview,output)
  const status=el('p','formula-status')
  status.setAttribute('role','status')
  const footer=el('div','formula-footer')
  const cancel=button('取消'),submit=button('插入公式','solid','submit')
  const modeHint=el('p','formula-mode-hint')
  footer.append(modeHint,cancel,submit)
  const layout=el('div','formula-layout')
  const editor=el('div','formula-editor'),fieldTitle=el('h3','','填写表达式')
  editor.append(fieldTitle,fields)
  layout.append(editor,previewBox)
  form.append(header,templates,layout,controls,status,footer)
  dialog.append(form)
  document.body.append(dialog)

  let template,values,rows,cols,result,request
  const templateButtons=new Map()
  for(const item of formulaTemplates){
    const choice=button('','formula-template')
    const glyph=el('span','formula-glyph',item.glyph)
    glyph.setAttribute('aria-hidden','true')
    choice.append(glyph,el('span','',item.label))
    choice.addEventListener('click',()=>{
      if(template===item.id)return
      template=item.id
      renderFields()
    })
    templateButtons.set(item.id,choice);templates.append(choice)
  }

  function modeRadio(value,labelText){
    const label=el('label'),input=el('input')
    input.type='radio';input.name=uid+'-mode';input.value=value
    label.append(input,el('span','',labelText))
    return {label,input}
  }
  function dropdown(label,value,update){
    const labelEl=el('label','formula-dimension')
    labelEl.append(el('span','',label))
    const frame=el('span','formula-select-frame'),control=el('select')
    for(let i=2;i<=4;i++){
      const opt=el('option','',String(i));opt.value=String(i);control.append(opt)
    }
    control.value=String(value)
    control.addEventListener('change',()=>update(Number(control.value)))
    frame.append(control);labelEl.append(frame)
    return labelEl
  }
  function inputFor(label,placeholder,index){
    const wrap=el('label','formula-field')
    const input=el('input')
    input.type='text';input.maxLength=formulaSlotLimit
    input.spellcheck=false;input.autocomplete='off'
    input.placeholder=placeholder;input.value=values.get(template)[index]??''
    if(index===0)input.autofocus=true
    input.addEventListener('input',()=>{
      values.get(template)[index]=input.value
      refresh()
    })
    wrap.append(el('span','',label),input)
    return wrap
  }
  function readSlots(){
    const data=values.get(template)
    if(template!=='matrix')return [data[0]??'',data[1]??'']
    return Array.from({length:rows*cols},(_,i)=>data[Math.floor(i/cols)*4+i%cols]??'')
  }
  function refresh(){
    const placement=block.input.checked?'block':'inline'
    modeHint.textContent=placement==='block'?'在当前内容块之后插入，保留原文。':'插入光标处；有选中文字时替换选区。'
    result=null
    let error=''
    const slots=readSlots()
    if(slots.every((value,i)=>value.trim()||template==='root'&&i===1)){
      try{result=buildFormula(template,slots,placement,{rows,cols})}
      catch(e){error=e.message}
    }
    if(result)preview.innerHTML=result.html
    else preview.replaceChildren(el('span','formula-preview-placeholder','填完输入框后，这里会显示公式。'))
    output.textContent=result?.latex??''
    output.hidden=!result
    status.textContent=error
    submit.disabled=!result
  }
  function renderFields(focusDimension){
    for(const [id,b] of templateButtons)b.setAttribute('aria-pressed',String(id===template))
    fields.replaceChildren()
    const config=formulaTemplates.find(item=>item.id===template)
    if(template==='matrix'){
      const dims=el('div','formula-dimensions')
      dims.append(dropdown('行数',rows,n=>{rows=n;renderFields(0)}),dropdown('列数',cols,n=>{cols=n;renderFields(1)}))
      const grid=el('div','formula-grid')
      grid.style.setProperty('--formula-cols',String(cols))
      for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
        const label='第 '+(row+1)+' 行第 '+(col+1)+' 列'
        grid.append(inputFor(label,'如 1',row*4+col))
      }
      fields.append(dims,grid)
      if(focusDimension!=null)dims.querySelectorAll('select')[focusDimension]?.focus()
    }else{
      for(const [index,[label,placeholder]] of config.fields.entries())fields.append(inputFor(label,placeholder,index))
    }
    refresh()
  }
  mode.addEventListener('change',refresh)
  cancel.addEventListener('click',()=>dialog.close())
  dialog.addEventListener('close',()=>{
    if(!dialog.open){request=null;result=null;dialog.returnValue=''}
  })
  form.addEventListener('submit',e=>{
    e.preventDefault()
    if(!result||!request)return
    try{
      if(!request.apply(result)){
        status.textContent='无法在原位置插入。请关闭后，重新选择正文位置。'
        return
      }
    }catch{
      status.textContent='公式未能插入。请关闭后重试。'
      return
    }
    dialog.close('inserted')
    onInserted()
  })
  return {
    isOpen:()=>dialog.open,
    open(options){
      if(dialog.open||typeof options?.apply!=='function')return false
      request=options
      template='fraction';rows=cols=2
      values=new Map(formulaTemplates.map(({id})=>[id,[]]))
      inline.input.checked=true
      renderFields()
      options.opener?.focus()
      dialog.showModal()
      return true
    }
  }
}
