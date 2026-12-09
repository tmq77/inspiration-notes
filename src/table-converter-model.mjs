const delimiters={tab:'\t',comma:',',semicolon:';'}
const limits={chars:50000,rows:150,columns:24,cell:4000}
function decode(input,sep){
  const value=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  const records=[]
  let row=[],cell='',quoted=false,closed=false,line=1,start=1
  function field(){
    if(cell.length>limits.cell)throw new Error('第 '+start+' 行的单元格超过 '+limits.cell+' 个字符。')
    row.push(cell);cell='';closed=false
  }
  function finish(){
    field()
    records.push({row,line:start})
    if(records.length>limits.rows)throw new Error('最多支持 '+limits.rows+' 行。')
    row=[];start=line
  }
  for(let i=0;i<value.length;i++){
    const ch=value[i]
    if(quoted){
      if(ch==='"'){
        if(value[i+1]==='"'){cell+='"';i++}
        else{quoted=false;closed=true}
      }else{cell+=ch;if(ch==='\n')line++}
      continue
    }
    if(ch===sep){field();continue}
    if(ch==='\n'){line++;finish();continue}
    if(closed)throw new Error('第 '+line+' 行的引号后应是分隔符或换行。')
    if(ch==='"'&&!cell){quoted=true;continue}
    cell+=ch
  }
  if(quoted)throw new Error('第 '+start+' 行的引号没有闭合。')
  if(row.length||cell||closed||!records.length)finish()
  return records
}
function rectangular(records){
  const n=records[0].row.length
  if(n>limits.columns)throw new Error('最多支持 '+limits.columns+' 列。')
  for(const {row,line} of records){
    if(row.length!==n)throw new Error('第 '+line+' 行有 '+row.length+' 列，应是 '+n+' 列。请检查分隔符或原始数据。')
  }
}
export function parseTable(input,mode='auto'){
  if(typeof input!=='string'||!input.trim())throw new Error('请粘贴要转换的数据。')
  if(input.length>limits.chars)throw new Error('数据超过 '+limits.chars.toLocaleString('zh-CN')+' 个字符。')
  if(/[\x00-\x08\x0B-\x0C\x0E-\x1F\x7F]/.test(input))throw new Error('数据含有不支持的控制字符。')
  let hint=mode
  if(mode==='auto'){
    // Explicit tabs are the strongest indication that this came from Excel.
    let counts={tab:0,comma:0,semicolon:0},inside=false,fieldStart=true
    for(let i=0;i<input.length;i++){
      const c=input[i]
      if(inside){
        if(c==='"'){if(input[i+1]==='"')i++;else inside=false}
        continue
      }
      if(c==='"'&&fieldStart){inside=true;fieldStart=false;continue}
      if(c==='\t')counts.tab++
      if(c===',')counts.comma++
      if(c===';')counts.semicolon++
      fieldStart=/[\t;,\n\r]/.test(c)
    }
    hint=counts.tab?'tab':counts.comma>=counts.semicolon?'comma':'semicolon'
  }
  if(!Object.hasOwn(delimiters,hint))throw new Error('不支持的分隔符。')
  const records=decode(input,delimiters[hint])
  rectangular(records)
  return {rows:records.map(x=>x.row),delimiter:hint}
}
function markdownCell(value){
  // GFM consumes the final pipe escape before inline Markdown parsing; emit
  // literal text rather than interpreting the incoming cell as Markdown.
  return value.replace(/\s*\n\s*/g,' ').replace(/\t| {2,}/g,' ').replace(/[\\|\x60*_[\]<>~^=$&!]/g,'\\$&').trim()
}
function rowMarkdown(row){return '| '+row.map(markdownCell).join(' | ')+' |'}
export function textTableMarkdown(rows,hasHeader=false){
  if(!rows?.length)throw new Error('请先粘贴数据。')
  const headings=hasHeader?rows[0]:rows[0].map((_,i)=>'列 '+(i+1))
  const cells=[rowMarkdown(headings),'| '+headings.map(()=>'---').join(' | ')+' |',...rows.slice(hasHeader?1:0).map(rowMarkdown)]
  return cells.join('\n')
}
export function textTableCSV(rows){
  return rows.map(row=>row.map(value=>/[",\r\n]/.test(value)?'"'+value.replaceAll('"','""')+'"':value).join(',')).join('\r\n')
}
