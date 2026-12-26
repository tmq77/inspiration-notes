import {palette,themeStyles} from './theme-model.mjs'
import {fontFamily,resolveTypography} from './typography.mjs'

const system='"Segoe UI","Microsoft YaHei","PingFang SC",sans-serif'
const mono='"Cascadia Code",Consolas,monospace'
const stack=(id,fallback)=>fontFamily(id)?'"'+fontFamily(id)+'",'+fallback:fallback

// Build CSS exclusively from validated preferences. Never copy document styles,
// workspace paths or project background images into a shared file.
export function exportAppearance(prefs,paper){
  const style=themeStyles.find(item=>item.id===prefs.style)??themeStyles[0]
  const type=resolveTypography(prefs.typography,style.id)
  const colors=palette(prefs.current.seed,style.id)
  if(paper==='dark'||paper==='light'){
    const dark=paper==='dark'
    Object.assign(colors,{
      paper:dark?'#22242a':'#fff',ink:dark?'#f3f5f8':'#232630',
      accent:dark?colors['paper-accent-dark']:colors['paper-accent'],
      muted:dark?'#c6ccd4':'#5f6470',line:dark?'#52565f':'#dfe3e8',
      source:dark?'#292c33':'#f8f9fa',wash:dark?'#303338':'#f4f5f7'
    })
  }
  const props={
    ...Object.fromEntries(['paper','ink','accent','muted','line','source','wash','control-edge'].map(key=>[key,colors[key]])),
    'note-font':stack(type.font,system),'heading-font':stack(type.heading,system),
    'note-mono':stack(type.code,mono),'quote-family':stack('song','SimSun,serif'),
    'note-size':type.size+'px','note-leading':type.lineHeight
  }
  const vars=Object.entries(props).map(([name,value])=>'--'+name+':'+value).join(';')
  return {style:style.id,label:style.name,type,vars}
}

export function exportFonts(root,{type}){
  const roles=[type.font,type.heading]
  if(root.querySelector('pre,code,.note-math-source'))roles.push(type.code)
  if(root.querySelector('blockquote:not([data-note-callout])'))roles.push('song')
  const families=[...new Set(roles.map(fontFamily).filter(Boolean))]
  if(!families.length)return null
  // Include generated numbering and typographic punctuation, even in a chapter.
  const chars=new Set(' 0123456789.()[]-–—…“”‘’☐☑')
  for(const char of root.textContent)chars.add(char)
  return {families,text:[...chars].join('')}
}
