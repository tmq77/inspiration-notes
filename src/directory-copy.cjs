const path=require('node:path')
const safe=name=>name.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/gu,char=>'\\u'+char.charCodeAt(0).toString(16).padStart(4,'0'))
const CLIP_LIMIT=49000,ROW_LIMIT=2500,DEPTH_LIMIT=40
async function directoryMarkdown(workspace,id,rel=''){
  const absolute=await workspace.resolve(id,rel,'dir')
  const project=workspace.projects().find(p=>p.id===id)
  const root=safe(path.basename(absolute)||project?.name||'项目')+'/'
  const lines=[root]
  let count=1,width=3,length=root.length+1,truncated=false
  async function visit(folder,prefix,depth){
    if(depth>DEPTH_LIMIT){truncated=true;return}
    const rows=await workspace.list(id,folder)
    for(let i=0;i<rows.length;i++){
      const item=rows[i],last=i===rows.length-1
      const line=prefix+(last?'└── ':'├── ')+safe(item.name)+(item.type==='dir'?'/':'')
      if(++count>ROW_LIMIT||length+line.length+1>CLIP_LIMIT){truncated=true;return}
      lines.push(line);length+=line.length+1
      if(item.type==='dir')await visit(item.rel,prefix+(last?'    ':'│   '),depth+1)
      if(truncated)return
    }
  }
  await visit(rel,'',0)
  if(truncated)lines.push('…（目录较大，已截断）')
  for(const run of root.matchAll(/`+/g))width=Math.max(width,run[0].length+1)
  const fence='`'.repeat(width)
  return {text:fence+'text\n'+lines.join('\n')+'\n'+fence,truncated}
}
module.exports={directoryMarkdown}
