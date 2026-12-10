import {markdownComments} from './markdown-comments.mjs'
import {anchorLine,anchorTag,isStableHeadingId} from './stable-anchors.mjs'
const footnotes=Symbol('inspiration.footnote-registry')
const nestedNote=Symbol('inspiration.footnote-body')
const word=/^[\p{L}\p{N}_][\p{L}\p{N}_.:-]{0,63}$/u
const definition=/^\[\^([^\]\n]{1,64})\]:[ \t]*(.*)$/
const reference=/^\[\^([^\]\n]{1,64})\]/
const yamlOpener=/^\uFEFF?---[ \t]*\r?\n/
const yamlEnd=/^(?:---|\.\.\.)[ \t]*$/
const yamlKey=/^(?:[\p{L}\p{N}_][\p{L}\p{N}_ .-]*|"[^"]+"|'[^']+')[ \t]*:(?:[ \t]|$)/u

function findFrontMatter(text){
  const open=yamlOpener.exec(text)
  if(!open)return null
  let start=open[0].length,line=1,hasKey=false
  const max=Math.min(text.length,32768)
  while(start<=max&&line<=250){
    let end=text.indexOf('\n',start)
    if(end===-1)end=text.length
    if(end>max)return null
    const row=text.slice(start,end).replace(/\r$/,'')
    if(yamlEnd.test(row)){
      if(!hasKey)return null
      return {from:0,to:end<text.length?end+1:end,body:text.slice(open[0].length,start).replace(/\r?\n$/,''),lines:line+1}
    }
    // Recognize mapping-shaped metadata, not arbitrary Markdown between rulers.
    // The content is never interpreted as executable YAML.
    if(yamlKey.test(row))hasKey=true
    else if(!/^[ \t]*(?:#.*)?$/.test(row)&&(!hasKey||!/^[ \t]+\S/.test(row)))return null
    if(end===text.length)return null
    start=end+1;line++
  }
  return null
}
export function frontMatterRange(text){
  const range=findFrontMatter(text)
  return range?{from:range.from,to:range.to}:null
}
export function hasDocumentBlocks(tokens,{includeFootnotes=true}={}){
  return tokens.some(t=>t.type==='note_frontmatter'||t.type==='note_document_toc'||
    includeFootnotes&&(t.type==='note_footnote_section'||t.type==='note_unused_footnote'))
}

function frontMatter(state,start,_end,silent){
  if(start!==0||state.level!==0||state.env[nestedNote])return false
  const metadata=findFrontMatter(state.src)
  if(!metadata)return false
  if(silent)return true
  const token=state.push('note_frontmatter','section',0)
  token.content=metadata.body
  token.map=[0,metadata.lines]
  state.line=metadata.lines
  return true
}
const key=id=>id.normalize('NFC').toLowerCase()
function footnoteDefinition(state,start,end,silent){
  if(state.level!==0||state.blkIndent!==0||state.sCount[start]>=4||state.env[nestedNote])return false
  const at=state.bMarks[start]+state.tShift[start]
  if(state.src[at]!=='['||state.src[at+1]!=='^')return false
  const match=definition.exec(state.src.slice(at,state.eMarks[start]))
  if(!match||!word.test(match[1]))return false
  if(silent)return true
  let finish=start+1
  for(let line=finish;line<end;line++){
    if(state.isEmpty(line))continue
    if(state.sCount[line]<4)break
    finish=line+1
  }
  const first=match[2]
  const rest=finish>start+1?'\n'+state.getLines(start+1,finish,4,false):''
  const defs=state.env[footnotes].definitions
  const label=key(match[1])
  if(!defs.has(label))defs.set(label,first+rest)
  state.line=finish
  // Keep a structural marker even when a definition is not referenced.
  const token=state.push('note_footnote_definition','',0)
  token.map=[start,finish]
  return true
}

function footnoteReference(state,silent){
  const data=state.env[footnotes]
  if(silent||!data||data.inner||state.linkLevel>0||state.src[state.pos]!=='['||state.src[state.pos+1]!=='^')return false
  const found=reference.exec(state.src.slice(state.pos,Math.min(state.pos+67,state.posMax)))
  if(!found||!word.test(found[1]))return false
  const label=key(found[1])
  if(!data.definitions.has(label))return false
  const token=state.push('note_footnote_ref','sup',0)
  token.meta={label}
  token.content=found[0]
  state.pos+=found[0].length
  return true
}
function plainHeading(children){
  const parts=[]
  for(const token of children||[]){
    if(token.type==='text'||token.type==='code_inline')parts.push(token.content)
    else if(token.type==='image')parts.push(plainHeading(token.children)||token.content)
    else if(token.type==='softbreak'||token.type==='hardbreak')parts.push(' ')
    else if(token.type==='math_inline'||token.type==='note_math_inline')parts.push(token.content)
  }
  return parts.join('').trim().replace(/\s+/g,' ')||'无标题'
}
function slug(label){
  return label.normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,100)||'section'
}
function makeId(seed,seen,serial){
  const prefix='note-heading-'+seed
  let n=serial.get(prefix)||1,id=n===1?prefix:prefix+'-'+n
  while(seen.has(id))id=prefix+'-'+(++n)
  seen.add(id);serial.set(prefix,n+1)
  return id
}
const footnoteId=n=>'note-footnote-'+n
const footnoteRefId=(n,count)=>'note-footnote-ref-'+n+(count>1?'-'+count:'')
function normalizeImageAlt(tokens){
  for(const token of tokens||[]){
    if(token.type==='note_footnote_ref')token.type='text'
    if(token.children)normalizeImageAlt(token.children)
  }
}
function parseDefinition(state,source){
  const env={...state.env,[nestedNote]:true,references:Object.create(state.env.references??null)}
  return state.md.parse(source,env)
}
// Recognize only the app-owned empty tag at the top level. Whether it is
// attached is determined from the real heading token, not guessed from text.
function fixedAnchor(state,start,_end,silent){
  if(state.level!==0||state.blkIndent!==0||state.sCount[start]!==0||state.env[nestedNote])return false
  const id=anchorLine(state.src.slice(state.bMarks[start],state.eMarks[start]))
  if(!id)return false
  if(silent)return true
  const token=state.push('note_stable_anchor','a',0)
  token.content=id
  token.map=[start,start+1]
  state.line=start+1
  return true
}
export function documentFootnoteDefinitions(env){return new Map(env[footnotes]?.definitions)}

function collect(state){
  if(state.inlineMode||state.env[nestedNote])return
  const data=state.env[footnotes],headings=[],seen=new Set(),serial=new Map(),usedSlugs=new Set(),nextSlug=new Map(),parents=[],tokens=state.tokens
  const chapter=state.env.chapterExport
  const anchorCounts=new Map()
  for(let i=0;i<tokens.length;i++){
    const t=tokens[i],next=tokens[i+1]
    if(t.type!=='note_stable_anchor'||next?.type!=='heading_open'||next.level!==0)continue
    const gap=next.map[0]-t.map[1]
    if(gap!==0&&gap!==1)continue
    t.meta={attached:true}
    anchorCounts.set(t.content,(anchorCounts.get(t.content)??0)+1)
  }
  for(let i=0;i<tokens.length;i++){
    const token=tokens[i]
    if(token.type==='heading_open'&&tokens[i+1]?.type==='inline'){
      const label=plainHeading(tokens[i+1].children),depth=Number(token.tag.at(1))
      const base=slug(label),id=makeId(base,seen,serial)
      let n=nextSlug.get(base)??0, fragment=n?base+'-'+n:base
      while(usedSlugs.has(fragment))fragment=base+'-'+(++n)
      usedSlugs.add(fragment);nextSlug.set(base,n+1)
      while(parents.length&&parents.at(-1).depth>=depth)parents.pop()
      const original=chapter?.headings.get(token.map[0])
      const row={label,depth,id,slug:fragment,line:token.map[0],parents:parents.map(x=>x.label),canPin:token.level===0}
      if(chapter){
        // Keep aliases from the full host note; copied excerpt headings cannot claim them.
        row.id=original?.id??'chapter-excerpt-'+id
        row.slug=original?.slug??null
      }
      const pin=tokens[i-1]
      if(pin?.type==='note_stable_anchor'&&pin.meta?.attached){
        if(anchorCounts.get(pin.content)===1&&(!chapter||original?.anchor===pin.content)){
          pin.meta.valid=true;row.anchor=pin.content
        }else row.anchorConflict=true
      }
      parents.push(row)
      token.attrSet('id',row.id)
      if(row.slug)token.attrSet('data-note-heading',row.slug)
      token.meta={...token.meta,noteHeading:row}
      headings.push(row)
    }
    if(token.type==='inline'){
      for(const child of token.children||[]){
        if(child.type==='image'){normalizeImageAlt(child.children);continue}
        if(child.type!=='note_footnote_ref')continue
        const label=child.meta.label
        let entry=data.used.get(label)
        if(!entry){entry={num:data.used.size+1,count:0,label};data.used.set(label,entry)}
        child.meta={num:entry.num,count:++entry.count}
      }
    }
  }
  // Build once instead of splicing a large note for every marker.
  const output=[]
  let tocCount=0
  for(let i=0;i<tokens.length;i++){
    const open=tokens[i],inline=tokens[i+1],close=tokens[i+2]
    if(open.type==='paragraph_open'&&open.level===0&&inline?.type==='inline'&&close?.type==='paragraph_close'&&
      /^\[toc\]$/i.test(inline.content.trim())&&inline.children?.length===1&&inline.children[0].type==='text'){
      const item=new state.Token('note_document_toc','nav',0)
      item.map=open.map
      item.block=true
      item.meta={headings:tocCount++===0?(chapter?headings.filter(h=>h.slug):headings):null}
      output.push(item)
      i+=2
    }else{
      if(open.type==='note_footnote_definition')open.type='note_unused_footnote'
      output.push(open)
    }
  }
  state.tokens=output
  const entries=[]
  for(const [label,source] of data.definitions){
    const entry=data.used.get(label)
    if(chapter&&!entry)continue
    const children=parseDefinition(state,source)
    if(entry)entries[entry.num-1]={...entry,children}
    else if(children.length){
      const unused=new state.Token('note_unused_footnote','',0)
      unused.children=children
      output.push(unused)
    }
  }
  if(entries.length){
    const section=new state.Token('note_footnote_section','section',0)
    section.block=true
    section.children=entries.flatMap(x=>x.children)
    section.meta={entries}
    output.push(section)
  }
}

export function headingChoices(tokens){
  return tokens.filter(t=>t.type==='heading_open'&&t.meta?.noteHeading).map(t=>t.meta.noteHeading)
}
export function findHeading(rows,fragment){
  if(isStableHeadingId(fragment))return rows.find(row=>row.anchor===fragment)
  return rows.find(row=>row.slug===fragment)||rows.find(row=>row.id===fragment)
}

export function documentBlocks(md){
  md.use(markdownComments)
  // All state is per source render; renders may reuse the caller's env.
  md.core.ruler.before('block','inspiration_document_init',state=>{
    state.env[footnotes]={definitions:new Map(state.env.chapterExport?.footnotes),used:new Map(),inner:Boolean(state.env[nestedNote])||state.inlineMode}
  })
  md.block.ruler.before('hr','inspiration_frontmatter',frontMatter)
  md.block.ruler.before('html_block','inspiration_stable_anchor',fixedAnchor,{alt:['paragraph']})
  md.block.ruler.before('reference','inspiration_footnote_definition',footnoteDefinition,{alt:['paragraph']})
  md.inline.ruler.before('link','inspiration_footnote_ref',footnoteReference)
  md.core.ruler.after('inline','inspiration_document_collect',collect)
  const esc=md.utils.escapeHtml
  md.renderer.rules.note_stable_anchor=(tokens,i)=>tokens[i].meta?.valid
    ?'<a id="'+esc(tokens[i].content)+'" class="note-stable-anchor"></a>\n'
    :'<p>'+esc(anchorTag(tokens[i].content))+'</p>\n'
  md.renderer.rules.note_frontmatter=(tokens,i)=>
    '<section class="note-frontmatter" aria-label="YAML Front Matter"><div class="note-frontmatter-label">YAML Front Matter</div><pre><code>'+esc(tokens[i].content)+'</code></pre></section>\n'
  md.renderer.rules.note_document_toc=(tokens,i)=>{
    const headings=tokens[i].meta.headings
    if(!headings)return '<p><a href="#note-document-toc">跳转到目录</a></p>\n'
    const items=headings.map(({id,depth,label})=>'<li class="note-toc-depth-'+depth+'"><a href="#'+esc(id)+'">'+esc(label)+'</a></li>').join('')
    const body=items?'<ul>'+items+'</ul>':'<p>正文中还没有标题。</p>'
    return '<nav class="note-toc" aria-label="目录" id="note-document-toc"><div class="note-toc-label">目录</div>'+body+'</nav>\n'
  }
  md.renderer.rules.note_footnote_ref=(tokens,i)=>{
    const {num,count}=tokens[i].meta
    if(!num)return esc(tokens[i].content)
    return '<sup class="note-footnote-ref"><a href="#'+footnoteId(num)+'" id="'+footnoteRefId(num,count)+'">'+num+'</a></sup>'
  }
  md.renderer.rules.note_unused_footnote=()=> ''
  md.renderer.rules.note_footnote_section=(tokens,i,options,env,self)=>{
    const notes=tokens[i].meta.entries.map(({num,count,children})=>{
      const links=Array.from({length:count},(_,n)=>'<a href="#'+footnoteRefId(num,n+1)+'" aria-label="返回脚注 '+num+' 的第 '+(n+1)+' 处引用">↩︎'+(count>1?' '+(n+1):'')+'</a>').join(' ')
      return '<li id="'+footnoteId(num)+'">'+self.render(children,options,env)+'<span class="note-footnote-backlinks">'+links+'</span></li>'
    }).join('\n')
    return '<section class="note-footnotes" aria-label="脚注"><div class="note-footnotes-label">脚注</div><ol>'+notes+'</ol></section>\n'
  }
}
