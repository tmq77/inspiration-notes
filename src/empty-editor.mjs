import {icon} from './icons.mjs'
import {allowOnboarding} from './release-100-model.mjs'

export function compactProjectPath(root){
  const separator=root.includes('\\')?'\\':'/'
  const folders=root.replace(/^[A-Za-z]:/,'').split(separator).filter(Boolean)
  return folders.length<=2?root:['…',...folders.slice(-2)].join(separator)
}

export function projectLocation(root,folder,otherRoots){
  const current=folder.split('/').slice(-2).join(' / ')
  if(!otherRoots.length)return current||'项目根目录'
  // A custom display name may also identify two differently named roots.
  const separator=root.includes('\\')?'\\':'/'
  const parts=path=>path.split(/[\\/]/).filter(Boolean)
  const own=parts(root),others=otherRoots.map(parts)
  if(others.some(path=>path.at(-1)===own.at(-1))){
    own.pop()
    for(const path of others)path.pop()
  }
  let depth=1
  while(depth<own.length&&others.some(path=>path.slice(-depth).join('/')===own.slice(-depth).join('/')))depth++
  const location=own.slice(-depth).join(separator)||compactProjectPath(root)
  return [location,current].filter(Boolean).join(' · ')
}

export function recoveryProjectName(projects,id){
  const project=projects.find(p=>p.id===id)
  if(!project)return ''
  const others=projects.filter(p=>p.id!==id&&p.name===project.name)
  if(!others.length)return project.name
  return project.name+'（'+projectLocation(project.root,'',others.map(p=>p.root))+'）'
}

function element(tag,klass,text){
  const el=document.createElement(tag)
  if(klass)el.className=klass
  if(text)el.textContent=text
  return el
}

function paperMark(){
  const mark=element('span','welcome-paper')
  mark.setAttribute('aria-hidden','true')
  const logo=element('img')
  logo.src=new URL('./brand.svg',import.meta.url).href
  logo.alt=''
  mark.append(logo)
  return mark
}

function createButton(label,action){
  const button=element('button','solid start-note')
  button.type='button'
  button.onclick=action
  button.setAttribute('aria-keyshortcuts','Control+N Meta+N')
  const key=element('kbd','',navigator.platform.includes('Mac')?'⌘N':'Ctrl+N')
  key.setAttribute('aria-hidden','true')
  button.append(icon('pen'),label,key)
  return button
}

function folderAction(title,caption,glyph,action){
  const button=element('button','release-welcome-card')
  button.type='button'
  button.onclick=action
  button.append(icon(glyph),element('strong','',title),element('small','',caption),icon('right','welcome-arrow'))
  return button
}

export async function recentNotes(paths,probe){
  const found=[]
  for(const rel of paths){
    try{await probe(rel)}catch{continue}
    found.push(rel)
    if(found.length===3)break
  }
  return found
}

function showRecent(section,entries,openNote){
  section.classList.add('resume-writing')
  const recent=element('div','recent-notes')
  for(const rel of entries){
    const path=rel.split('/'),file=path.pop()
    const button=element('button','recent-note')
    button.type='button';button.title=rel
    button.append(icon('file'),element('strong','',file.replace(/\.md$/i,'')),
      element('small','',path.join(' / ')||'项目根目录'),icon('right'))
    button.onclick=()=>openNote(rel)
    recent.append(button)
  }
  section.querySelector('h2').textContent='继续写作'
  section.querySelector('p').replaceWith(recent)
}

export function createEmptyEditor({project,projects,newNote,firstNote,openFolder,intake,jot,recent,openNote,tour}){
  const section=element('section','empty-state')
  if(project){
    section.append(paperMark(),element('h2','','打开或新建笔记'),
      element('p','','从左侧打开已有笔记，或者新建一篇。'),createButton('新建笔记',newNote))
    if(recent)void recent().then(paths=>{
      if(paths.length&&section.isConnected)showRecent(section,paths,openNote)
    })
    return section
  }
  if(!allowOnboarding({projects,launched:false})){
    const mark=element('span','empty-mark')
    mark.append(icon('folder-open'))
    const open=element('button','solid','打开文件夹')
    open.type='button'
    open.onclick=openFolder
    section.append(mark,element('h2','','打开你的笔记文件夹'),
      element('p','','选一个本地文件夹，里面的 Markdown 文件会出现在左侧。'),open)
    return section
  }

  section.classList.add('release-welcome')
  const actions=element('div','release-welcome-actions')
  actions.append(folderAction('打开已有文件夹','按原目录打开，不移动文件','folder-open',openFolder))
  if(intake)actions.append(folderAction('收录零散 Markdown','预览后复制，保留原文件','import',intake))
  section.append(paperMark(),element('h2','','从一页空白开始'),
    element('p','','先选一个本地文件夹，笔记会以 Markdown 文件保存在那里。'),
    createButton('写下第一篇灵感',firstNote),actions)
  const links=element('div','welcome-links')
  if(jot){
    const capture=element('button','empty-jot')
    capture.type='button';capture.append(icon('pen'),'先记一句 · 随手记')
    capture.onclick=jot
    links.append(capture)
  }
  const guide=element('button','empty-guide')
  guide.type='button';guide.append(icon('book'),'快速上手')
  guide.onclick=tour
  links.append(guide)
  section.append(links)
  return section
}
