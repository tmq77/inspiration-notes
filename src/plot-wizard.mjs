import {plotTemplates,getPlotTemplate,defaultWizard,buildWizardPlot,readWizardPlot,prepareWizard} from './plot-wizard-model.mjs'
import './plot-wizard.css'

const ns='http://www.w3.org/2000/svg'
let instances=0
function element(tag,cls='',text=''){
  const el=document.createElement(tag)
  if(cls)el.className=cls
  if(text)el.textContent=text
  return el
}
function button(text,cls='btn'){
  const b=element('button',cls,text)
  b.type='button'
  return b
}
function glyph(path){
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 40 30')
  svg.setAttribute('aria-hidden','true')
  const grid=document.createElementNS(ns,'path'),curve=document.createElementNS(ns,'path')
  grid.setAttribute('d','M3 15h34M20 3v24')
  grid.setAttribute('class','wizard-icon-axis')
  curve.setAttribute('d',path)
  curve.setAttribute('class','wizard-icon-curve')
  svg.append(grid,curve)
  return svg
}

export function createPlotWizard({host,onChange=()=>{}}){
  let wizard=defaultWizard(),source='',active='form',showMore=false,confirmReset=false
  let latest=null,axisHints=[],validation,focusTarget
  const uid='plot-wizard-'+ ++instances
  const root=element('div','plot-wizard'),tabs=element('div','plot-wizard-tabs'),panel=element('div','plot-wizard-panel')
  tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','函数图输入方式')
  panel.setAttribute('role','tabpanel');panel.id=uid+'-panel'
  const formTab=button('绘图向导','btn'),sourceTab=button('源码','btn')
  const tab=new Map([['form',formTab],['source',sourceTab]])
  for(const [type,b] of tab){
    b.id=uid+'-'+type;b.setAttribute('role','tab')
    b.setAttribute('aria-controls',panel.id);tabs.append(b)
  }
  root.append(tabs,panel);host.replaceChildren(root)

  function report(){
    let error=''
    if(active==='form'){
      try{
        latest=buildWizardPlot(wizard)
        const {suggested}=prepareWizard(wizard)
        for(const [input,key,i] of axisHints){input.placeholder=String(suggested[key][i])}
      }catch(e){latest=null;error=e?.message||'请检查参数。'}
    }else latest=source
    if(validation){validation.textContent=error;validation.hidden=!error}
    onChange(latest,error)
  }

  function setActive(next,fromKeyboard=false){
    if(next!==active){
      if(next==='form'){
        const restore=readWizardPlot(source)
        if(!restore){confirmReset=true;render();sourceTab.focus();return}
        wizard=restore;showMore=getPlotTemplate(wizard.id)?.group==='more'
      }else{
        if(latest===null){
          validation.textContent='请先修正参数，再切换到源码。'
          validation.hidden=false
          return
        }
        source=latest
      }
      active=next;confirmReset=false;render()
    }
    if(fromKeyboard)tab.get(active).focus()
  }
  formTab.addEventListener('click',()=>setActive('form'))
  sourceTab.addEventListener('click',()=>setActive('source'))
  tabs.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
    e.preventDefault()
    setActive(e.key==='Home'?'form':e.key==='End'?'source':active==='form'?'source':'form',true)
  })

  function showSource(){
    const guide=element('p','plot-wizard-help','每行一条 y = 表达式，最多 3 条；坐标轴范围可省略。')
    const area=element('textarea','plot-wizard-source')
    area.id=uid+'-raw';area.value=source;area.rows=6;area.spellcheck=false;area.maxLength=2400
    const title=element('label','plot-wizard-source-label','函数与坐标轴')
    title.htmlFor=area.id
    area.addEventListener('input',()=>{source=area.value;report()})
    panel.append(guide,title,area)
    focusTarget=area
    if(confirmReset){
      const warning=element('div','plot-wizard-warning')
      warning.append(element('p','plot-wizard-help','这段源码不是由现有模板生成的。改用模板会替换当前配置，未插入或保存前不会改动笔记。'))
      const replace=button('改用模板')
      replace.addEventListener('click',()=>{
        wizard=defaultWizard();active='form';showMore=false;confirmReset=false;render();focusTarget?.focus()
      })
      const keep=button('保留源码','btn')
      keep.addEventListener('click',()=>{confirmReset=false;render();focusTarget?.focus()})
      warning.append(replace,keep);panel.append(warning)
    }
  }

  function addInputs(template){
    const holder=element('div','plot-wizard-params')
    for(const field of template.fields){
      const cell=element('div','plot-wizard-field')
      const label=element('label','',field.label)
      label.htmlFor=uid+'-p-'+field.key
      const input=element(field.type==='select'?'select':'input','plot-wizard-control')
      input.id=label.htmlFor
      if(field.type==='select'){
        for(const [value,name] of field.options){const option=element('option','',name);option.value=value;input.append(option)}
      }else{
        input.type='number';input.step='any';input.min=field.min??-1e6;input.max=1e6
        input.inputMode='decimal'
      }
      input.value=String(wizard.params[field.key])
      cell.append(label,input)
      let slider
      if(field.range){
        slider=element('input','plot-wizard-slider');slider.type='range'
        ;[slider.min,slider.max,slider.step]=field.range
        slider.value=input.value;slider.setAttribute('aria-label',field.label+'（滑块）')
        slider.addEventListener('input',()=>{input.value=slider.value;wizard.params[field.key]=input.value;report()})
        cell.append(slider)
      }
      if(field.help){
        const note=element('small','plot-wizard-help',field.help)
        note.id=input.id+'-help';input.setAttribute('aria-describedby',note.id);cell.append(note)
      }
      input.addEventListener('input',()=>{
        wizard.params[field.key]=input.value
        if(slider&&input.value!=='')slider.value=input.value
        report()
      })
      holder.append(cell)
    }
    return holder
  }

  function addAxes(){
    const details=element('details','plot-wizard-axes')
    if(wizard.axes.x||wizard.axes.y)details.open=true
    const summary=element('summary','','坐标轴范围（可选）')
    const hint=element('p','plot-wizard-help','留空让模板自动选范围；填写后使用手动范围。')
    const grid=element('div','plot-wizard-axes-grid')
    for(const [key,name] of [['x','横轴'],['y','纵轴']]){
      const axis=[]
      for(const [i,end] of ['最小值','最大值'].entries()){
        const label=element('label','',name+end),input=element('input','plot-wizard-control')
        input.id=uid+'-'+key+i;label.htmlFor=input.id
        input.type='number';input.step='any';input.min=-1e6;input.max=1e6;input.inputMode='decimal'
        input.value=wizard.axes[key]?.[i]??''
        axis.push(input);axisHints.push([input,key,i])
        cellOf(label,input,grid)
      }
      function update(){
        const [left,right]=axis.map(input=>input.value)
        wizard.axes[key]=left===''&&right===''?null:[left,right]
        report()
      }
      for(const input of axis)input.addEventListener('input',update)
    }
    details.append(summary,hint,grid)
    return details
  }
  function cellOf(label,input,holder){
    const wrap=element('div','plot-wizard-field')
    wrap.append(label,input);holder.append(wrap)
  }

  function showWizard(){
    const description=element('p','plot-wizard-help','先选曲线样式，再填数值；不需要写 Markdown。')
    const common=element('div','plot-template-grid'),more=element('div','plot-template-grid')
    const details=element('details','plot-wizard-more')
    details.open=showMore
    details.addEventListener('toggle',()=>{showMore=details.open})
    const summary=element('summary','','更多模板')
    const template=getPlotTemplate(wizard.id)
    const addTemplate=item=>{
      const tile=button('','btn plot-template-tile')
      tile.setAttribute('aria-pressed',String(item.id===wizard.id))
      tile.dataset.plotTemplate=item.id
      tile.append(glyph(item.icon))
      const title=element('span','plot-template-name',item.title)
      tile.setAttribute('aria-label',item.title)
      tile.append(title)
      tile.title=item.subtitle
      if(item.id===wizard.id)focusTarget=tile
      tile.addEventListener('click',()=>{
        if(item.id===wizard.id)return
        if(item.group==='more')showMore=true
        wizard=defaultWizard(item.id)
        render()
        focusTarget?.focus()
      })
      ;(item.group==='common'?common:more).append(tile)
    }
    plotTemplates.forEach(addTemplate)
    details.append(summary,more)
    const selected=element('p','plot-wizard-selection',template.title+' · '+template.subtitle)
    panel.append(description,common,details,selected,addInputs(template),addAxes())
    validation=element('p','plot-wizard-error');validation.setAttribute('role','status')
    panel.append(validation)
  }

  function render(){
    panel.replaceChildren();axisHints=[];validation=null
    for(const [type,b] of tab){
      b.setAttribute('aria-selected',String(type===active))
      b.tabIndex=type===active?0:-1
    }
    panel.setAttribute('aria-labelledby',tab.get(active).id)
    if(active==='form')showWizard();else showSource()
    report()
  }
  function open(existing){
    confirmReset=false
    if(typeof existing==='string'){
      const restored=readWizardPlot(existing)
      source=existing
      if(restored){wizard=restored;active='form'}
      else{wizard=defaultWizard();active='source'}
    } else{wizard=defaultWizard();source='';active='form'}
    showMore=wizard.id&&getPlotTemplate(wizard.id)?.group==='more'
    render()
  }
  return {open,value:()=>latest,focus:()=>focusTarget?.focus(),mode:()=>active}
}
