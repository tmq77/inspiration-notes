const paths = {
  spark:'M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6L12 2.5Z',
  file:'M7 3.5h6.2L18.5 9v10a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5ZM13 3.8V9h5.2m-9.1 4.2h5.8m-5.8 3.4h5.8',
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
  bookmark:'M7 4.5h10a1 1 0 0 1 1 1v14l-6-4-6 4v-14a1 1 0 0 1 1-1Z',
  tag:'M4 5h7l8 8-6 6-8-8-1-6Zm4 4h.01',
  more:'M5 12h.1m6.9 0h.1m6.9 0h.1',
  outline:'M9 6h10M9 12h10M9 18h10M5 6h.1M5 12h.1M5 18h.1',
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
  search:'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.4 10.4 4.6 4.6',
  star:'m12 3 2.8 5.9 6.5.9-4.7 4.6 1.1 6.5-5.7-3.1-5.8 3.1 1.1-6.5L2.7 9.8l6.5-.9z',
  external:'M12 5h7v7m0-7-8 8m6 1v5H5V7h5',
  link:'M10 13.5l4-4m-7 1-2.2 2.2a3.8 3.8 0 0 0 0 5.4 3.8 3.8 0 0 0 5.4 0l2.2-2.2m-.9-7.8 2.2-2.2a3.8 3.8 0 0 1 5.4 0 3.8 3.8 0 0 1 0 5.4l-2.2 2.2',
  shield:'M12 3 20 6v5c0 5-3.6 8.5-8 10-4.4-1.5-8-5-8-10V6z M8.6 12l2.2 2.2 4.4-4.7',
  book:'M3.5 5.5c3.2-1.2 6-.9 8.5 1 2.5-1.9 5.3-2.2 8.5-1V19c-3.2-1.2-6-.9-8.5 1-2.5-1.9-5.3-2.2-8.5-1V5.5ZM12 6.5V20',
  template:'M5 5h10l4 4v11H5V5Zm10 0v4h4M8.5 12h7m-7 4h5',
  stack:'M7 3h8l4 4v12H7z M15 3v5h4M4 6v15h12M10 12h6m-6 3h6',
  pen:'m4 17 10.5-10.5 3 3L7 20H4v-3z m12-12 1.5-1.5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L19 8z',
  split:'M3 5h18v14H3z M12 5v14',
  code:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
  preview:'M3 5h18v14H3z M7 10h10 M7 14h6'
}
const treeIcons={
  'tree-folder':[
    ['surface','M3.5 7a1.75 1.75 0 0 1 1.75-1.75h4.1l2 2h7.4A1.75 1.75 0 0 1 20.5 9v8.25A1.75 1.75 0 0 1 18.75 19H5.25a1.75 1.75 0 0 1-1.75-1.75Z'],
    ['detail','M3.75 10.5h16.5']
  ],
  'tree-folder-open':[
    ['surface','M3.5 16.75V7a1.75 1.75 0 0 1 1.75-1.75h4.1l2 2h6.15A1.75 1.75 0 0 1 19.25 9v2.35'],
    ['accent','M5.25 19a1.75 1.75 0 0 1-1.65-2.35l1.65-4.5A1.7 1.7 0 0 1 6.85 11h12.8a1.35 1.35 0 0 1 1.27 1.82l-1.8 5A1.8 1.8 0 0 1 17.45 19Z']
  ],
  'tree-markdown':[
    ['surface','M6.65 3.75h6.7l4.45 4.45v10.3a1.75 1.75 0 0 1-1.75 1.75h-9.4A1.75 1.75 0 0 1 4.9 18.5v-13a1.75 1.75 0 0 1 1.75-1.75Z'],
    ['detail','M13.15 4v4.4h4.4'],
    ['mark','M7.55 16.25v-4l1.9 2.15 1.9-2.15v4m2.7-4.05v4.05m-1.55-1.45 1.55 1.45 1.55-1.45']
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
