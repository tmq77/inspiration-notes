import {icon} from './icons.mjs'
const groups=[
  ['标题与段落',[
    ...['一','二','三','四','五','六'].map((n,i)=>['h'+(i+1),n+'级标题','Ctrl+'+(i+1)]),
    ['h0','普通段落','Ctrl+0'],['heading-up','提升标题级别','Ctrl+='],['heading-down','降低标题级别','Ctrl+-'],
    ['para-before','在上方插入段落','Ctrl+Shift+Enter'],['para-after','在下方插入段落','Ctrl+Enter']
  ]],
  ['插入区块',[
    ['table','插入表格','Ctrl+T'],['embed-note','引用另一篇正文…'],['note-stamp','插入手账印章…'],['formula-block','公式块','Ctrl+Shift+M'],['formula-builder','公式手写板…'],['code','代码块','Ctrl+Shift+K'],
    ['quote','引用','Ctrl+Shift+Q'],['rule','水平分割线'],
    ['table/row-add','在下方插入表格行'],['table/column-add','在右侧插入表格列'],
    ['table/row-delete','删除当前表格行'],['table/column-delete','删除当前表格列'],
    ['table/left','当前列左对齐'],['table/center','当前列居中'],['table/right','当前列右对齐'],
    ['table/column-move-left','当前列左移'],['table/column-move-right','当前列右移'],['table/transpose','行列互换'],['table-chart','表格一键出图…']
  ]],
  ['提示与警告框',[
    ['alert-note','备注 · Note',null,'note'],['alert-tip','提示 · Tip',null,'tip'],['alert-important','重要 · Important',null,'important'],
    ['alert-warning','警告 · Warning',null,'warning'],['alert-caution','谨慎 · Caution',null,'caution']
  ]],
  ['列表与任务',[
    ['ordered','有序列表','Ctrl+Shift+['],['bullet','无序列表','Ctrl+Shift+]'],['task','任务列表','Ctrl+Shift+X'],
    ['task-toggle','切换任务状态'],['task-done','标记为已完成'],['task-todo','标记为未完成'],
    ['list-indent','增加列表缩进','Tab'],['list-outdent','减少列表缩进','Shift+Tab']
  ]],
  ['文档结构',[
    ['reference-link','链接引用'],['citation','学术引用…'],['footnote','脚注'],['toc','内容目录 [TOC]'],['front-matter','YAML Front Matter']
  ]],
  ['代码工具',[
    ['code-copy','复制当前代码'],['code-language','更改代码语言…'],['code-lines','高亮代码行…'],['code-settings','行号、换行与缩进…']
  ]]
]
function node(tag,klass,label){
  const n=document.createElement(tag);if(klass)n.className=klass;if(label)n.textContent=label;return n
}
export function initParagraphMenu({trigger,panel,invoke,context,beforeOpen}){
  const header=node('header','paragraph-menu-head')
  header.append(icon('format'),node('div','paragraph-menu-title','段落与结构'),node('small','','点击插入，右侧显示快捷键'))
  const grid=node('div','paragraph-menu-grid')
  const choices=new Map()
  for(const [title,rows] of groups){
    const group=node('section','paragraph-menu-group')
    group.setAttribute('role','group');group.setAttribute('aria-label',title)
    group.append(node('h3','',title))
    for(const [id,label,key,tone] of rows){
      const item=node('button','paragraph-menu-item')
      item.type='button'
      item.setAttribute('role','menuitem')
      if(tone)item.append(node('span','paragraph-alert-dot '+tone))
      item.append(node('span','',label))
      if(key){
        const hint=node('kbd','',key);hint.setAttribute('aria-hidden','true');item.append(hint)
        item.setAttribute('aria-keyshortcuts',key.replaceAll('Ctrl','Control'))
      }
      item.onclick=()=>{close();invoke(id)}
      group.append(item);choices.set(id,item)
    }
    grid.append(group)
  }
  panel.append(header,grid)
  function close(returnFocus=false){
    if(panel.hidden)return
    panel.hidden=true;trigger.setAttribute('aria-expanded','false')
    if(returnFocus)trigger.focus({preventScroll:true})
  }
  function layout(){
    const r=trigger.getBoundingClientRect()
    panel.style.left=Math.max(8,Math.min(r.left,innerWidth-panel.offsetWidth-8))+'px'
    panel.style.top=Math.max(8,Math.min(r.bottom+6,innerHeight-panel.offsetHeight-8))+'px'
  }
  function open(){
    if(trigger.disabled||beforeOpen?.()===false)return
    const {table=null,code=null}=context()
    for(const [id,item] of choices){
      if(id.startsWith('table/')){
        const action=id.slice(6)
        item.disabled=!table||action==='row-delete'&&!table.rowDelete||action==='column-delete'&&!table.columnDelete||
          action==='column-move-left'&&!table.columnMoveLeft||action==='column-move-right'&&!table.columnMoveRight||action==='transpose'&&!table.transpose
        item.title=item.disabled?'在可视表格中选择单元格后可用。':''
      }
      if(id==='table-chart'){item.disabled=!table?.chart;item.title=item.disabled?'请选择有数据的表格。':''}
      if(id==='code-copy'||id==='code-language'||id==='code-lines'){
        item.disabled=!code
        item.title=code?'':'把光标放进代码块后可用。'
      }
    }
    panel.hidden=false;panel.scrollTop=0;trigger.setAttribute('aria-expanded','true');layout()
    choices.get('h1').focus({preventScroll:true})
  }
  trigger.onclick=()=>{if(panel.hidden)open();else close(true)}
  panel.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);return}
    if(e.key==='Tab'){close(true);return}
    if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key))return
    e.preventDefault()
    const rows=[...choices.values()].filter(el=>!el.disabled)
    const i=rows.indexOf(document.activeElement)
    const index=e.key==='Home'?0:e.key==='End'?rows.length-1:(i+(e.key==='ArrowUp'?-1:1)+rows.length)%rows.length
    rows[index]?.focus()
  })
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!trigger.contains(e.target))close()})
  window.addEventListener('resize',()=>{if(!panel.hidden)layout()})
  return {close,open}
}
