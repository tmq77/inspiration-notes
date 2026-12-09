const paths = {
  spark:'M12 2.5 14.6 9.4 21.5 12l-6.9 2.6L12 21.5l-2.6-6.9L2.5 12l6.9-2.6L12 2.5Z',
  file:'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6 M9 16h6',
  'file-plus':'M6 3h8l4 4v14H6z M14 3v5h4 M9 14h6 M12 11v6',
  folder:'M3 6h7l2 2h9v11H3z',
  'folder-open':'M3 18V6h7l2 2h8v3 M3 18l3-7h16l-3 7H3z',
  'folder-plus':'M3 6h7l2 2h9v11H3z M9 14h6 M12 11v6',
  root:'M4 7h16v11H4z M7 11h5',
  right:'m9 6 6 6-6 6',
  down:'m6 9 6 6 6-6',
  pen:'m4 17 10.5-10.5 3 3L7 20H4v-3z m12-12 1.5-1.5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L19 8z',
  split:'M3 5h18v14H3z M12 5v14',
  code:'m8 7-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14',
  preview:'M3 5h18v14H3z M7 10h10 M7 14h6'
}
export function icon(name,extra='') {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('class',extra?'icon '+extra:'icon')
  svg.setAttribute('aria-hidden','true')
  const p=document.createElementNS(ns,'path')
  p.setAttribute('d',paths[name])
  svg.append(p)
  return svg
}
