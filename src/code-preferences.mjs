import {EditorState,Prec} from '@codemirror/state'
import {EditorView,keymap} from '@codemirror/view'
import {getIndentation,indentUnit} from '@codemirror/language'
import {indentLess,indentMore,indentSelection} from '@codemirror/commands'
import {codeBlockConfig} from '@milkdown/kit/component/code-block'
import {isHistoryTransaction} from '@milkdown/kit/prose/history'
import {Plugin} from '@milkdown/kit/prose/state'
import {Decoration,DecorationSet} from '@milkdown/kit/prose/view'
import {Mapping} from '@milkdown/kit/prose/transform'
import {$prose} from '@milkdown/kit/utils'
import {createFontMenu} from './settings-controls.mjs'
import {icon} from './icons.mjs'
import {visualCodeLineHighlights} from './code-line-highlight-editor.mjs'
import {parseHighlightLines} from './code-line-highlights.mjs'

export const codePreferenceKey='inspiration.code-block.v1'
export const codeIndentSizes=Object.freeze([2,4,8])
export const codeLanguages=Object.freeze([
  ['','纯文本（不指定）'],['javascript','JavaScript'],['typescript','TypeScript'],
  ['python','Python'],['json','JSON'],['html','HTML'],['css','CSS'],['shell','Shell'],
  ['sql','SQL'],['java','Java'],['go','Go'],['rust','Rust'],['cpp','C++'],
  ['c','C'],['csharp','C#'],['yaml','YAML'],['markdown','Markdown']
].map(pair=>Object.freeze(pair)))
const allowedLanguage=new Set(codeLanguages.map(([value])=>value))
const bool=(value,fallback)=>typeof value==='boolean'?value:fallback
const chooseLanguage=value=>{
  const selected=typeof value==='string'?value.trim().toLowerCase():''
  return allowedLanguage.has(selected)?selected:''
}

export function normalizeCodePreferences(value={}){
  return {
    lineNumbers:bool(value?.lineNumbers,true),
    wrap:bool(value?.wrap,false),
    autoAdjustIndent:bool(value?.autoAdjustIndent,false),
    indentSize:codeIndentSizes.includes(value?.indentSize)?value.indentSize:2,
    defaultLanguage:chooseLanguage(value?.defaultLanguage)
  }
}
function availableStorage(storage){
  if(storage!==undefined)return storage
  try{return globalThis.localStorage}catch{return null}
}
export function readCodePreferences(storage){
  try{return normalizeCodePreferences(JSON.parse(availableStorage(storage)?.getItem(codePreferenceKey)??'null'))}
  catch{return normalizeCodePreferences()}
}
export function writeCodePreferences(storage,value){
  const next=normalizeCodePreferences(value)
  try{availableStorage(storage)?.setItem(codePreferenceKey,JSON.stringify(next))}catch{}
  return next
}

export function codeTabBinding(prefs){
  const {autoAdjustIndent}=normalizeCodePreferences(prefs)
  return {
    key:'Tab',run:indentMore,
    shift(target){
      if(autoAdjustIndent&&target.state.selection.ranges.some(range=>!range.empty&&
        getIndentation(target.state,target.state.doc.lineAt(range.from).from)!=null))
        return indentSelection(target)
      return indentLess(target)
    }
  }
}

export function codeExtensions(value){
  const prefs=normalizeCodePreferences(value)
  // Crepe includes basicSetup, including line numbers and its own Tab binding.
  // Scope hide/show to the nested view; win key precedence without replacing its basicSetup or history.
  return [
    Prec.highest(indentUnit.of(' '.repeat(prefs.indentSize))),
    Prec.highest(EditorState.tabSize.of(prefs.indentSize)),
    EditorView.editorAttributes.of({class:prefs.lineNumbers?'notes-code-editor':'notes-code-editor notes-code-no-numbers'}),
    ...(prefs.wrap?[EditorView.lineWrapping]:[]),
    visualCodeLineHighlights,
    Prec.highest(keymap.of([codeTabBinding(prefs)]))
  ]
}

export function updateCodeExtensions(ctx,previousBundle,value){
  const next=codeExtensions(value)
  ctx.update(codeBlockConfig.key,config=>{
    let found=false
    const extensions=config.extensions.map(extension=>{
      if(extension!==previousBundle)return extension
      found=true
      return next
    })
    return found?{...config,extensions}:config
  })
  return next
}

export function appendDefaultCodeFence(edit,language){
  language=chooseLanguage(language)
  if(!edit||!language)return edit
  const opening=/^`+\n/.exec(edit.insert)
  if(!opening)return edit
  const at=opening[0].length-1,offset=edit.from+at
  const move=pos=>typeof pos==='number'&&pos>=offset?pos+language.length:pos
  return {...edit,insert:edit.insert.slice(0,at)+language+edit.insert.slice(at),anchor:move(edit.anchor),head:move(edit.head)}
}

export function defaultCodeBlockPosition(transactions,oldState,state){
  if(!transactions.some(tr=>tr.docChanged)||transactions.some(tr=>tr.getMeta('paste')||['paste','drop','cut'].includes(tr.getMeta('uiEvent'))||isHistoryTransaction(tr)))return null
  const prev=oldState.selection.$from,next=state.selection.$from
  if(!prev.depth||!next.depth||!prev.parent.isTextblock||prev.parent.type.name==='code_block'||
    next.parent.type.name!=='code_block'||next.parent.attrs.language)return null
  const mapping=new Mapping()
  for(const tr of transactions)mapping.appendMapping(tr.mapping)
  const pos=next.before()
  if(mapping.map(prev.before(),-1)!==pos)return null
  const existing=oldState.doc.nodeAt(mapping.invert().map(pos,-1))
  return existing?.type.name==='code_block'?null:pos
}

export function codeBlockDefaultPlugin(read){
  return $prose(()=>new Plugin({
    state:{
      init:()=>DecorationSet.empty,
      apply(tr,decorations,oldState,state){
        if(!tr.docChanged)return decorations
        const previous=oldState.selection.$cursor
        const typedFence=previous&&previous.parentOffset===previous.parent.content.size&&/^`{3}[a-z]*$/i.test(previous.parent.textContent)
        const pos=typedFence?defaultCodeBlockPosition([tr],oldState,state):null
        if(pos==null)return decorations.map(tr.mapping,tr.doc)
        return DecorationSet.create(tr.doc,[Decoration.node(pos,pos+tr.doc.nodeAt(pos).nodeSize,{class:'notes-code-fresh'})])
      }
    },
    props:{decorations(state){return this.getState(state)}},
    appendTransaction(transactions,oldState,state){
      const language=chooseLanguage(read())
      if(!language)return null
      const pos=defaultCodeBlockPosition(transactions,oldState,state)
      return pos===null?null:state.tr.setNodeAttribute(pos,'language',language)
    }
  }))
}

let instances=0
function dom(tag,className,text){
  const el=document.createElement(tag)
  if(className)el.className=className
  if(text)el.textContent=text
  return el
}

export function createCodePreferences({host,storage,onChange=()=>{}}){
  const root=dom('div','code-preferences')
  const uid='code-prefs-'+(++instances)+'-'
  const controls={}
  const stops=[]
  let prefs=readCodePreferences(storage)
  function change(value){
    const next=normalizeCodePreferences({...prefs,...value})
    if(Object.keys(next).every(k=>next[k]===prefs[k]))return {...prefs}
    prefs=writeCodePreferences(storage,next)
    sync()
    onChange({...prefs})
    return {...prefs}
  }
  function sync(){
    for(const [key,set] of Object.entries(controls))set(prefs[key])
  }
  function field(key,title,description,choices=null){
    const row=dom('div','code-preference-row')
    const copy=dom('div','code-preference-copy')
    const label=dom('label','code-preference-label',title)
    const detail=dom('small','code-preference-desc',description)
    copy.append(label,detail);row.append(copy);root.append(row)
    if(choices){
      const wrap=dom('div','code-preference-choice')
      const trigger=dom('button','paper-control code-preference-select'),value=dom('span')
      const arrow=dom('span','control-chevron'),list=dom('ul','paper-options')
      trigger.type='button';trigger.id=uid+key;label.id=trigger.id+'-label'
      list.id=trigger.id+'-options';list.hidden=true;list.setAttribute('role','listbox')
      trigger.setAttribute('role','combobox');trigger.setAttribute('aria-labelledby',label.id)
      trigger.setAttribute('aria-controls',list.id);trigger.setAttribute('aria-expanded','false')
      detail.id=trigger.id+'-desc';trigger.setAttribute('aria-describedby',detail.id)
      arrow.append(icon('down'));trigger.append(value,arrow);wrap.append(trigger,list);row.append(wrap)
      const picker=createFontMenu({wrap,trigger,value,list,kinds:[],options:choices.map(([id,name])=>({id:String(id),name})),
        onChange:id=>change({[key]:key==='indentSize'?Number(id):id})})
      controls[key]=picked=>picker.set(String(picked))
      return
    }
    const input=dom('input','code-preference-check')
    input.type='checkbox';input.id=uid+key;label.htmlFor=input.id
    detail.id=input.id+'-desc';input.setAttribute('aria-describedby',detail.id)
    const decide=()=>change({[key]:input.checked})
    input.addEventListener('change',decide)
    stops.push(()=>input.removeEventListener('change',decide))
    row.append(input)
    controls[key]=value=>{input.checked=value}
  }
  field('lineNumbers','显示行号','显示代码块自己的行号，不改变双栏左侧 Markdown 的行号。')
  field('wrap','自动换行','遇到长代码在可用宽度内折行，不增减源码的换行符。')
  field('autoAdjustIndent','Shift+Tab 自动调整所选代码缩进','选择代码时按语言规则对齐；未选择代码时仍是减少一级缩进。')
  field('indentSize','缩进宽度','Tab 使用指定数量的空格。',codeIndentSizes.map(size=>[size,size+' 个空格']))
  field('defaultLanguage','默认代码块语言','仅用于新建且未明确指定语言的代码块，不改已有代码。',codeLanguages)
  host.replaceChildren(root)
  sync()
  return {get:()=>({...prefs}),set:change,destroy(){for(const stop of stops)stop();root.remove()}}
}

/**
 * Number code lines in already-sanitized Markdown output, using plain DOM text;
 * retain the raw text including line endings for selecting and copying.
 */
export function applyCodePresentation(root,value){
  const prefs=normalizeCodePreferences(value)
  let budget=6000,omitted=0
  for(const code of root.querySelectorAll('pre > code')){
    const pre=code.parentElement
    pre.dataset.notesCodeWrap=String(prefs.wrap)
    pre.dataset.notesCodeNumbers='false'
    const highlights=new Set(parseHighlightLines(code.dataset.noteCodeHighlight??'')??[])
    if(highlights.size)pre.dataset.notesCodeMarked='true'
    if(!prefs.lineNumbers&&!highlights.size)continue
    if(code.querySelector(':scope > .notes-code-line')){
      pre.dataset.notesCodeNumbers=String(prefs.lineNumbers)
      continue
    }
    const original=code.textContent
    if(!original)continue
    const parts=original.split('\n'),final=parts.at(-1)===''
    if(final)parts.pop()
    if(parts.length>3000||parts.length>budget){omitted++;continue}
    if(code.childElementCount)continue
    const doc=code.ownerDocument,fragment=doc.createDocumentFragment()
    parts.forEach((line,i)=>{
      const span=doc.createElement('span')
      span.className='notes-code-line'
      if(highlights.has(i+1))span.classList.add('code-line-highlighted')
      span.dataset.notesCodeLine=String(i+1)
      span.textContent=line+(i+1<parts.length||final?'\n':'')
      fragment.append(span)
    })
    code.replaceChildren(fragment)
    pre.dataset.notesCodeNumbers=String(prefs.lineNumbers)
    budget-=parts.length
  }
  return {omitted}
}
