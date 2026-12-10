export const projectIdentityIcons=Object.freeze([
  ['','项目首字'],['spark','灵感'],['folder','资料夹'],['book','阅读'],['code','开发'],['star','星标'],['tag','日常']
])
export const projectIdentityColors=Object.freeze([
  ['','跟随主题'],['#6754A5','鸢尾'],['#346A9C','雾蓝'],['#37745C','松绿'],['#986E2E','柚茶'],['#A44F67','蔷薇'],['#546881','岩灰']
])
const allowedIcons=new Set(projectIdentityIcons.map(([key])=>key))
const storeKey='inspiration.project-identities.v1',limit=96,pinLimit=32
const blank=()=>({color:'',glyph:'',pins:[]})
const hex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value.trim())?value.trim().toUpperCase():null
const safeId=id=>typeof id==='string'&&id.length>0&&id.length<=180
const safePart=s=>s!=='.'&&s!=='..'&&s.length>0
const safePath=file=>typeof file==='string'&&file.length&&file.length<=2048&&!/[\x00-\x1f\\:]/.test(file)&&file.split('/').every(safePart)
const safeFile=file=>safePath(file)&&/\.md$/i.test(file)
function fromDisk(row){
  return {color:hex(row?.color)??'',glyph:allowedIcons.has(row?.glyph)?row.glyph:'',
    pins:Array.isArray(row?.pins)?[...new Set(row.pins.filter(safeFile))].slice(0,pinLimit):[]}
}
export function createProjectIdentities(storage){
  const data=new Map()
  try{
    const rows=JSON.parse(storage?.getItem(storeKey)||'[]')
    if(Array.isArray(rows))for(const row of rows.slice(-limit)){
      if(Array.isArray(row)&&safeId(row[0]))data.set(row[0],fromDisk(row[1]))
    }
  }catch{}
  const get=id=>{const row=data.get(id)??blank();return {...row,pins:[...row.pins]}}
  const save=(id,row)=>{
    data.delete(id)
    if(row.color||row.glyph||row.pins.length)data.set(id,row)
    if(data.size>limit)data.delete(data.keys().next().value)
    try{storage?.setItem(storeKey,JSON.stringify([...data]))}catch{}
  }
  const has=(id,file)=>Boolean(data.get(id)?.pins.includes(file))
  return {
    get,has,
    set(id,{color='',glyph=''}={}){
      color=color===''?'':hex(color)
      if(!safeId(id)||color===null||!allowedIcons.has(glyph))return false
      save(id,{...get(id),color,glyph});return true
    },
    toggle(id,file){
      if(!safeId(id)||!safeFile(file))return 'invalid'
      const row=get(id)
      const already=row.pins.includes(file)
      if(already)row.pins=row.pins.filter(value=>value!==file)
      else if(row.pins.length>=pinLimit)return 'limit'
      else row.pins.push(file)
      save(id,row)
      return already?'removed':'pinned'
    },
    remap(id,old,next){
      if(!safePath(old)||!safePath(next)||!data.has(id))return
      const row=get(id)
      const pins=row.pins.map(file=>file===old||file.startsWith(old+'/')?next+file.slice(old.length):file)
      if(pins.some((file,i)=>file!==row.pins[i]))save(id,{...row,pins:[...new Set(pins.filter(safeFile))]})
    }
  }
}
