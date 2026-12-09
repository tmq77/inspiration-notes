export const templateVariables=Object.freeze(['标题','日期','星期'])
export const builtInTemplates=Object.freeze([
  {key:'diary',title:'每日手账',glyph:'spark',hint:'今日计划 · 复盘',text:'# {{标题}}\n\n> {{日期}} · {{星期}}\n\n## 今天想做的事\n- [ ] 最重要的一件事\n- [ ] 给自己留一点时间\n\n## 今天值得记下的事\n写下一个不想忘的小瞬间。\n\n## 明天可以这样做\n- '},
  {key:'books',title:'读书摘记',glyph:'book',hint:'摘录 · 想法',text:'# {{标题}}\n\n> 阅读日期：{{日期}}\n\n## 读到哪儿了\n- 书名：\n- 章节：\n\n## 喜欢的一段\n> 记下一段想再读一次的话。\n\n## 我的想法\n- 这段话让我想到什么？'},
  {key:'meeting',title:'会议记录',glyph:'outline',hint:'议题 · 决议 · 待办',text:'# {{标题}}\n\n> {{日期}} · {{星期}}\n\n## 本次议题\n- 对齐本周目标和进度\n- 讨论尚未确定的事项\n\n## 决议\n- 记录谁决定了什么\n\n## 后续行动\n- [ ] 待办事项'},
  {key:'todo',title:'待办事项',glyph:'check',hint:'优先处理 · 稍后处理 · 已完成',text:'# {{标题}}\n\n> {{日期}} · {{星期}}\n\n## 优先处理\n- [ ] 写下今天最重要的一项\n\n## 稍后处理\n- [ ] 记录一项可以稍后处理的事\n\n## 已完成'}
].map(x=>Object.freeze({...x,builtIn:true})))
export const templateTitle=name=>name.replace(/\.md$/i,'')
export function expandTemplate(source,{title,date,parse}){
  const normalized=source.replace(/\r\n?/g,'\n')
  const lines=normalized.split('\n'),literal=new Uint8Array(lines.length),unknown=new Set()
  for(const token of parse(normalized))if((token.type==='fence'||token.type==='code_block')&&token.map)literal.fill(1,...token.map)
  const pad=n=>String(n).padStart(2,'0')
  const vars=new Map([
    ['标题',templateTitle(title).replace(/[\\`*_~\[\]#!]/g,ch=>'\\'+ch)||'未命名笔记'],
    ['日期',date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())],
    ['星期','星期'+'日一二三四五六'[date.getDay()]]
  ])
  const text=lines.map((line,i)=>literal[i]?line:line.replace(/\{\{\s*([^{}]+?)\s*\}\}/g,(full,name)=>{
    if(vars.has(name))return vars.get(name)
    unknown.add(name);return full
  })).join('\n')
  return {text,unknown:[...unknown]}
}
