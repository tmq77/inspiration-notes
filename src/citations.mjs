const keyPattern=/^[A-Za-z0-9_][A-Za-z0-9_.:+/-]{0,159}$/
const maxGroup=15
const citationScope=Symbol('citationScope')
const refuse=/[(\[]/
const referenceId=key=>'note-ref-'+key

export function hasCitationTokens(tokens){
  return tokens.some(t=>t.type==='note_citation'||t.children&&hasCitationTokens(t.children))
}

function citeRule(state,silent){
  const {src,pos,posMax}=state
  if(src[pos]!=='['||src[pos+1]!=='@'||state.linkLevel>0)return false
  const span=src.slice(pos+2,Math.min(posMax,pos+2049)).indexOf(']')
  if(span<0)return false
  const end=pos+2+span
  if(refuse.test(src[end+1]??''))return false
  const raw=src.slice(pos+1,end)
  const pieces=raw.split(/\s*;\s*/)
  if(pieces.length>maxGroup||!pieces.every(p=>p[0]==='@'&&keyPattern.test(p.slice(1))))return false
  // A reference definition with the same label takes precedence.
  if(state.env.references?.[raw.trim().replace(/\s+/g,' ').toLowerCase().toUpperCase()])return false
  if(!silent){
    const t=state.push('note_citation','span',0)
    t.content='['+raw+']';t.meta={keys:pieces.map(p=>p.slice(1))}
  }
  state.pos=end+1
  return true
}

export function citationMarkdown(md){
  md.inline.ruler.before('link','inspiration_citations_inline',citeRule)
  md.inline.ruler2.push('inspiration_citations_image_alt',state=>{
    const literal=t=>{
      if(t.type==='note_citation'){t.type='text';t.tag='';t.meta=null}
      else t.children?.forEach(literal)
    }
    for(const token of state.tokens)if(token.type==='image')token.children?.forEach(literal)
  })
  // The footnote parser inherits the render environment for inner Markdown
  // and leaves those tokens attached to the outer footnote section.
  md.core.ruler.before('block','inspiration_citations_scope',state=>{
    state[citationScope]=Boolean(state.env[citationScope])
    if(!state[citationScope])state.env[citationScope]=true
  })
  md.core.ruler.push('inspiration_citations_bibliography',state=>{
    if(state[citationScope])return
    delete state.env[citationScope]
    if(!hasCitationTokens(state.tokens))return
    const library=new Map((Array.isArray(state.env.noteBibliography)?state.env.noteBibliography:[]).filter(e=>keyPattern.test(e?.key)).map(e=>[e.key,e]))
    const order=new Map()
    const visit=t=>{
      if(t.type==='note_unused_footnote')return
      if(t.type==='note_citation'){
        t.meta.numbered=t.meta.keys.map(key=>{
          if(!library.has(key))return {key,number:null}
          if(!order.has(key))order.set(key,order.size+1)
          return {key,number:order.get(key)}
        })
      }else t.children?.forEach(visit)
    }
    state.tokens.forEach(visit)
    if(order.size&&!state.inlineMode){
      const token=new state.Token('note_bibliography','section',0)
      token.block=true;token.meta={entries:[...order.keys()].map(key=>library.get(key))}
      state.tokens.push(token)
    }
  })
  const escape=md.utils.escapeHtml
  md.renderer.rules.note_citation=(tokens,i)=>{
    const list=tokens[i].meta.numbered??tokens[i].meta.keys.map(key=>({key,number:null}))
    const content=list.map(({key,number})=>number
      ?'<a href="#'+escape(encodeURIComponent(referenceId(key)))+'">'+number+'</a>'
      :'<span class="note-cite-missing" title="找不到此参考文献">@'+escape(key)+'</span>').join(', ')
    return '<span class="note-citation">['+content+']</span>'
  }
  md.renderer.rules.note_bibliography=(tokens,i)=>{
    const items=tokens[i].meta.entries.map(e=>{
      const issue=e.volume?(e.volume+(e.number?'('+e.number+')':'')):(e.number?'第 '+e.number+' 期':'')
      const text=[e.author,e.title,e.journal||e.booktitle||e.publisher,e.year,issue,e.pages?.replace(/--+/g,'–'),e.doi?'DOI: '+e.doi:''].filter(Boolean).join(' · ')
      return '<li id="'+escape(referenceId(e.key))+'">'+escape(text||e.key)+'</li>'
    }).join('')
    return '<section class="note-bibliography" aria-label="参考文献"><h2>参考文献</h2><ol>'+items+'</ol></section>\n'
  }
}
const folded=text=>String(text??'').normalize('NFKC').toLocaleLowerCase()
export function searchBibliography(entries,query){
  const words=folded(query).trim().split(/\s+/).filter(Boolean)
  return entries.filter(e=>{
    const hay=[e.key,e.author,e.title,e.year].map(folded).join(' ')
    return words.every(word=>hay.includes(word))
  })
}
const element=(name,label,cls)=>{
  const node=document.createElement(name)
  if(label!==undefined)node.textContent=label
  if(cls)node.className=cls
  return node
}

export function mountCitationDialog({api,getProject,onInsert,onChange=()=>{}}){
  const dialog=element('dialog',undefined,'citation-dialog')
  const heading=element('h2','学术引用')
  heading.id='citation-dialog-title'
  dialog.setAttribute('aria-labelledby',heading.id)
  const hint=element('p','在项目文献库里选一条，插入正文后会自动编号并生成文末参考文献。','citation-hint')
  const summary=element('p',undefined,'citation-status')
  summary.setAttribute('role','status')
  const toolbar=element('div',undefined,'citation-toolbar')
  const search=element('input')
  search.type='search';search.placeholder='作者、标题、年份或引用键'
  search.setAttribute('aria-label','查找参考文献')
  const button=(name)=>{const x=element('button',name,'btn');x.type='button';return x}
  const importButton=button('导入 BibTeX')
  const manualButton=button('手动录入')
  toolbar.append(search,importButton,manualButton)
  const list=element('ul',undefined,'citation-list')
  list.setAttribute('aria-label','项目参考文献')
  const form=element('form',undefined,'citation-entry')
  form.hidden=true
  const controls={}
  const fields=[['key','引用键',160],['author','作者',2048],['title','标题',2048],['year','年份',16],
    ['journal','刊名',2048],['volume','卷',2048],['number','期',2048],['pages','页码',2048]]
  for(const [key,label,len] of fields){
    const lab=element('label',label)
    const x=element('input')
    x.name=key;x.required=true;x.maxLength=len
    if(key==='key')x.placeholder='例如 notes2025'
    if(key==='year')x.placeholder='例如 2025'
    lab.append(x);form.append(lab);controls[key]=x
  }
  const save=button('保存条目')
  save.type='submit'
  const formTitle=element('h3','录入参考文献','citation-form-title')
  form.prepend(formTitle)
  const formActions=element('div',undefined,'citation-form-actions')
  const cancelEdit=button('取消编辑')
  formActions.append(cancelEdit,save)
  form.append(formActions)
  const actions=element('div',undefined,'actions')
  const closeButton=button('关闭')
  actions.append(closeButton)
  dialog.append(heading,hint,toolbar,form,list,summary,actions)
  document.body.append(dialog)
  let entries=[],active=null,working=false,seq=0,editing=null
  const matches=()=>getProject()===active
  const says=value=>{summary.textContent=value}
  const setBusy=value=>{
    working=value
    importButton.disabled=manualButton.disabled=value||!form.hidden
    save.disabled=closeButton.disabled=cancelEdit.disabled=value
    for(const x of list.querySelectorAll('button'))x.disabled=value||!form.hidden
  }
  function paint(){
    list.replaceChildren()
    const found=searchBibliography(entries,search.value)
    if(!found.length){list.append(element('li',entries.length?'没有匹配的文献。':'文献库还没有条目。'));return}
    for(const e of found.slice(0,80)){
      const row=element('li'),details=element('div')
      details.append(element('strong',e.title||e.key),element('small',[e.author,e.year,'@'+e.key].filter(Boolean).join(' · ')))
      const insert=button('插入引用')
      insert.setAttribute('aria-label','插入引用 '+e.key)
      insert.disabled=working||!form.hidden
      insert.onclick=async()=>{
        if(!matches()||working)return
        setBusy(true)
        try{
          const result=await onInsert(e.key)
          if(result!==false)dialog.close()
          else says('还没有可插入的位置。请先打开笔记，并把光标放在正文中。')
        }catch(err){says(err.message||'无法插入引用。')}
        finally{setBusy(false)}
      }
      const rowActions=element('div',undefined,'citation-row-actions')
      if(e.revision){
        const edit=button('编辑')
        edit.disabled=working||!form.hidden
        edit.setAttribute('aria-label','编辑参考文献 '+e.key)
        edit.onclick=()=>showForm(e)
        rowActions.append(edit)
      }
      rowActions.append(insert);row.append(details,rowActions);list.append(row)
    }
    if(found.length>80)list.append(element('li','还有 '+(found.length-80)+' 条，继续输入缩小范围。'))
  }
  function setEntries(value){
    entries=Array.isArray(value)?value:[]
    paint()
    onChange(entries,active)
  }
  async function action(fn){
    if(working||!matches())return
    const token=seq
    setBusy(true)
    try{await fn(()=>token===seq&&matches())}
    catch(err){if(token===seq&&matches())says(err.message||'无法读取或更新文献库。')}
    finally{if(token===seq)setBusy(false)}
  }
  async function refresh(){
    if(!dialog.open||!matches())return
    await action(async current=>{
      const value=await api('citationList',active)
      if(current())setEntries(value)
    })
  }
  search.oninput=paint
  closeButton.onclick=()=>dialog.close()
  dialog.addEventListener('cancel',event=>{if(working)event.preventDefault()})
  function showForm(entry=null){
    editing=entry
    form.reset()
    formTitle.textContent=entry?'编辑参考文献':'录入参考文献'
    save.textContent=entry?'保存修改':'保存条目'
    controls.key.readOnly=Boolean(entry)
    for(const [key,input] of Object.entries(controls)){
      input.value=entry?.[key]??''
      input.required=key==='key'||(!entry&&['author','title','year'].includes(key))
    }
    form.hidden=false
    cancelEdit.textContent=entry?'取消编辑':'取消录入'
    says(entry?'引用键保持不变，笔记里的引用不用重新插入。':'')
    setBusy(false)
    ;(entry?controls.title:controls.key).focus()
  }
  function closeForm(){
    form.reset();form.hidden=true;editing=null
    setBusy(working)
  }
  manualButton.onclick=()=>showForm()
  cancelEdit.onclick=()=>{closeForm();says('');search.focus()}
  form.onsubmit=event=>{
    event.preventDefault()
    const entry=Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.value]))
    const target=editing
    void action(async current=>{
      const {key,...changes}=entry
      const value=target?await api('citationUpdate',active,{key:target.key,revision:target.revision,changes}):
        await api('citationAdd',active,{...entry,type:'misc'})
      if(!current())return
      closeForm();setEntries(value)
      says(target?'参考文献已更新，引用键未修改。':'条目已保存到项目文献库。')
      search.focus()
    })
  }
  importButton.onclick=()=>void action(async current=>{
    const result=await api('citationImport',active)
    if(!current()||!result)return
    setEntries(result.entries)
    says('导入 '+result.added+' 条'+(result.skipped?.length?'，跳过 '+result.skipped.length+' 个重复引用键（保留原条目）':'')+'。')
  })
  return {
    isOpen:()=>dialog.open,
    working:()=>working,
    async open(){
      if(dialog.open)return
      active=getProject()
      if(!active)return
      seq++;entries=[];search.value='';closeForm();says('');paint()
      dialog.showModal();search.focus();await refresh()
    },
    close(){if(dialog.open&&!working)dialog.close()},
    refresh,
  }
}
