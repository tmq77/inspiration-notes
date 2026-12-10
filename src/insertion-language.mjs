import {shallowRef} from 'vue'
import './insertion-language.css'

const key='inspiration.insertion-language.v1'
const locales={
  'zh-CN':{name:'简体中文',groups:['文本','列表','进阶'],text:'正文',heading:'标题',quote:'引用',divider:'分割线',
    bulletList:'无序列表',orderedList:'有序列表',taskList:'待办列表',image:'图片',codeBlock:'代码块',table:'表格',math:'公式'},
  en:{name:'English',groups:['Text','List','Advanced'],text:'Paragraph',heading:'Heading',quote:'Quote',divider:'Divider',
    bulletList:'Bulleted list',orderedList:'Numbered list',taskList:'Task list',image:'Image',codeBlock:'Code block',table:'Table',math:'Equation'},
  ja:{name:'日本語',groups:['テキスト','リスト','その他'],text:'段落',heading:'見出し',quote:'引用',divider:'区切り線',
    bulletList:'箇条書き',orderedList:'番号付きリスト',taskList:'タスクリスト',image:'画像',codeBlock:'コードブロック',table:'表',math:'数式'}
}
const language=value=>Object.hasOwn(locales,value)?value:'zh-CN'

export function createInsertionLanguage({storage,host}){
  let saved
  try{saved=storage?.getItem(key)}catch{}
  const active=shallowRef(language(saved)),buttons=new Map()
  const updateButtonStates=()=>{
    for(const [id,button] of buttons)button.setAttribute('aria-pressed',String(id===active.value))
  }
  for(const [id,{name}] of Object.entries(locales)){
    const button=document.createElement('button')
    button.type='button';button.className='btn';button.lang=id;button.textContent=name
    button.onclick=()=>{
      active.value=id
      try{storage?.setItem(key,id)}catch{}
      updateButtonStates()
    }
    buttons.set(id,button);host.append(button)
  }
  updateButtonStates()
  // Keep labels reactive to the choice without recreating the editor or its undo history.
  const copy=()=>locales[active.value]
  const entry=name=>({get label(){return copy()[name]}})
  const group=(index,items)=>Object.defineProperty(items,'label',{enumerable:true,get:()=>copy().groups[index]})
  const headings=Object.fromEntries(Array.from({length:6},(_,i)=>{
    const level=i+1
    return ['h'+level,{get label(){return copy().heading+' '+level}}]
  }))
  return {
    get current(){return active.value},
    blockEdit:{
      textGroup:group(0,{text:entry('text'),...headings,quote:entry('quote'),divider:entry('divider')}),
      listGroup:group(1,{bulletList:entry('bulletList'),orderedList:entry('orderedList'),taskList:entry('taskList')}),
      advancedGroup:group(2,{image:entry('image'),codeBlock:entry('codeBlock'),table:entry('table'),math:entry('math')})
    }
  }
}
