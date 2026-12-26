const paths = {
  plus:'M5 12h14M12 5v14',
  spark:'M10 5Q11.5 11.5 18 13Q11.5 14.5 10 21Q8.5 14.5 2 13Q8.5 11.5 10 5ZM19 2.5v5m-2.5-2.5h5',
  file:'M7 3h6.5L19 8.5V19a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM13 3.5V7a2 2 0 0 0 2 2h3.5M9 13h6m-6 4h4',
  'file-plus':'M6 3h8l4 4v14H6z M14 3v5h4 M9 14h6 M12 11v6',
  folder:'M3 7a1.6 1.6 0 0 1 1.6-1.6H9l2.4 2.5h8A1.6 1.6 0 0 1 21 9.5V18a1.6 1.6 0 0 1-1.6 1.6H4.6A1.6 1.6 0 0 1 3 18z',
  'folder-open':'M3 18V6h7l2 2h8v3 M3 18l3-7h16l-3 7H3z',
  'folder-plus':'M3 6h7l2 2h9v11H3z M9 14h6 M12 11v6',
  root:'M4 7h16v11H4z M7 11h5',
  right:'m9 6 6 6-6 6',
  down:'m6 9 6 6 6-6',
  up:'m6 15 6-6 6 6',
  close:'m7 7 10 10M17 7 7 17',
  check:'m5 12 4 4 10-9',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.3',
  alert:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7.5v5.2m0 3v.3',
  calendar:'M6 5h12q2 0 2 2v11q0 2-2 2H6q-2 0-2-2V7q0-2 2-2ZM8 3v4m8-4v4M4 10h16M8 14h1m3 0h1m-5 3h1',
  bookmark:'M7 4.5h10a1 1 0 0 1 1 1v14l-6-4-6 4v-14a1 1 0 0 1 1-1Z',
  tag:'M4 5h7l8 8-6 6-8-8-1-6Zm4 4h.01',
  more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  outline:'M9 5.5h11M9 12h8M9 18.5h11M4 5.5h.65M4 12h.65M4 18.5h.65',
  paragraph:'M3.5 5h17M3.5 9.5h11m-11 5h17m-17 4.5h11',
  undo:'m9 5-5 5 5 5m-5-5h10a5 5 0 0 1 0 10h-3',
  save:'M5 3.5h11l4.5 4.5V20.5h-17v-17H5Zm2.5 0v6h8v-6m-8 17v-7h9v7',
  'save-all':'M8 3.5h9l3.5 3.5v10H7v-13.5h1Zm2 0v5h6v-5m-6 13.5v-5h7v5M4 7v13.5h13',
  import:'M3.5 13.5h4l2 3h5l2-3h4v6h-17v-6z M12 3.5v9m-3.5-3.5 3.5 3.5 3.5-3.5',
  export:'M12 3.5v11m-4-4 4 4 4-4M5 15v5h14v-5',
  format:'M4 6h16m-8 0v13m-3 0h6M4 6v3m16-3v3',
  gear:'M9.9 3.8h4.2l.6 2.2 1.6.9 2.1-.7 2 3.6-1.6 1.6v1.8l1.6 1.6-2 3.6-2.2-.6-1.5.9-.6 2.1H9.9l-.6-2.1-1.5-.9-2.2.6-2-3.6 1.6-1.6v-1.8L3.6 9.8l2-3.6 2.2.7 1.5-.9z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  palette:'M12 3a9 9 0 1 0 0 18h1a1.6 1.6 0 0 0 1.2-2.7 1.6 1.6 0 0 1 1.2-2.7H17A4 4 0 0 0 21 12c0-5-4-9-9-9zM7.5 10h.1M10.8 7h.1M15.2 7.6h.1M17.5 11h.1',
  width:'M3 4v16m18-16v16M5 12h14M8 9l-3 3 3 3m8-6 3 3-3 3',
  focus:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 12h6',
  left:'m15 6-6 6 6 6',
  search:'M10.5 3.5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm5 12 5 5',
  star:'m12 3 2.8 5.9 6.5.9-4.7 4.6 1.1 6.5-5.7-3.1-5.8 3.1 1.1-6.5L2.7 9.8l6.5-.9z',
  external:'M12 5h7v7m0-7-8 8m6 1v5H5V7h5',
  link:'M10 13.5l4-4m-7 1-2.2 2.2a3.8 3.8 0 0 0 0 5.4 3.8 3.8 0 0 0 5.4 0l2.2-2.2m-.9-7.8 2.2-2.2a3.8 3.8 0 0 1 5.4 0 3.8 3.8 0 0 1 0 5.4l-2.2 2.2',
  shield:'M12 3 20 6v5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6z M8.6 12l2.2 2.2 4.4-4.7',
  book:'M3.5 5.5c3.2-1.2 6-.9 8.5 1 2.5-1.9 5.3-2.2 8.5-1V19c-3.2-1.2-6-.9-8.5 1-2.5-1.9-5.3-2.2-8.5-1V5.5ZM12 6.5V20',
  template:'M5 5h10l4 4v11H5V5Zm10 0v4h4M8.5 12h7m-7 4h5',
  stack:'M12 3 21.5 8 12 13 2.5 8 12 3ZM3 12l9 4.8 9-4.8M3 16.2l9 4.8 9-4.8',
  pen:'M11 4H6a2.5 2.5 0 0 0-2.5 2.5V18A2.5 2.5 0 0 0 6 20.5h11.5A2.5 2.5 0 0 0 20 18v-5M9 15l.9-4 7.4-7.4a2.2 2.2 0 0 1 3.1 3.1L13 14.1 9 15Z',
  split:'M5 4.5h4A1.5 1.5 0 0 1 10.5 6v12A1.5 1.5 0 0 1 9 19.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5ZM15 4.5h4A1.5 1.5 0 0 1 20.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 15 4.5Z',
  sidebar:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z M9 4v16',
  code:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
  preview:'M3 5h18v14H3z M7 10h10 M7 14h6'
}
const treeIcons={
  'tree-folder':[
    ['folder-outline','M2.75 7A2.25 2.25 0 0 1 5 4.75h4.2L11.7 7H19a2.25 2.25 0 0 1 2.25 2.25v8A2.25 2.25 0 0 1 19 19.5H5a2.25 2.25 0 0 1-2.25-2.25Z']
  ],
  'tree-folder-open':[
    ['folder-outline','M2.75 17V7A2.25 2.25 0 0 1 5 4.75h4.2L11.7 7H18a2.25 2.25 0 0 1 2.25 2.25V11'],
    ['folder-opening','M5 19.5h12.3c1.15 0 1.97-.6 2.34-1.65l1.86-5.13a1.25 1.25 0 0 0-1.18-1.68H7.1c-.95 0-1.59.43-1.92 1.3l-2.02 5.14c-.42 1.06.3 2.02 1.84 2.02Z']
  ]
}
export function icon(name,extra='') {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('class',extra?'icon '+extra:'icon')
  svg.setAttribute('aria-hidden','true')
  svg.setAttribute('focusable','false')
  if(Object.hasOwn(treeIcons,name)){
    svg.setAttribute('data-tree-icon',name)
    for(const [layer,d] of treeIcons[name]){
      const part=document.createElementNS(ns,'path')
      part.setAttribute('d',d)
      part.setAttribute('data-icon-layer',layer)
      svg.append(part)
    }
  }else{
    const p=document.createElementNS(ns,'path')
    p.setAttribute('d',paths[name])
    svg.append(p)
  }
  return svg
}

const badgeTones=['lavender','plum','lagoon','blue','leaf','berry']
export function noteBadgeInfo(title){
  const stem=String(title??'').replace(/\.md$/i,'').normalize('NFKC')
  const first=stem.match(/[\p{L}\p{N}]/u)?.[0]
  const glyph=first?([...first.toUpperCase()].length===1?first.toUpperCase():first):'•'
  let hash=0x811c9dc5
  for(const char of stem.toLowerCase())hash=Math.imul(hash^char.codePointAt(0),0x01000193)
  return {glyph,tone:badgeTones[(hash>>>0)%badgeTones.length]}
}
export function noteBadge(title){
  const badge=document.createElement('span'),{glyph,tone}=noteBadgeInfo(title)
  badge.className='file-icon note-file-badge'
  badge.dataset.noteTone=tone
  badge.setAttribute('aria-hidden','true')
  badge.textContent=glyph
  return badge
}

// Keep the actual name and extension in the DOM even during appearance previews.
export function noteLabel(title,klass='',tag='span'){
  const label=document.createElement(tag)
  label.className=klass
  if(title.length>3&&/\.md$/i.test(title)){
    const suffix=document.createElement('span')
    suffix.className='note-extension'
    suffix.textContent=title.slice(-3)
    label.append(title.slice(0,-3),suffix)
  }else label.textContent=title
  return label
}
