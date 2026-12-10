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

export const blankAppearance=()=>({name:'',...blank(),colors:[],paper:'',translucency:24,grain:false})
export function createPortableProjectIdentities(storage,api){
  const data=new Map(), queues=new Map()
  const readLegacy=()=>{
    try{const rows=JSON.parse(storage?.getItem(storeKey)||'[]');return Array.isArray(rows)?rows.filter(row=>Array.isArray(row)&&safeId(row[0])):[]}
    catch{return []}
  }
  const removeLegacy=id=>{
    try{const rows=readLegacy();if(rows.some(row=>row[0]===id))storage?.setItem(storeKey,JSON.stringify(rows.filter(row=>row[0]!==id)))}catch{}
  }
  function queue(id,fn){
    const next=(queues.get(id)??Promise.resolve()).catch(()=>{}).then(fn)
    queues.set(id,next)
    const clean=()=>{if(queues.get(id)===next)queues.delete(id)}
    next.then(clean,clean)
    return next
  }
  async function call(key,...args){
    if(!api)throw new Error('无法读写项目外观配置。')
    return api(key,...args)
  }
  const get=id=>{
    const config=data.get(id)?.config??blankAppearance()
    return {...config,pins:[...config.pins],colors:[...config.colors]}
  }
  async function load(id){
    return queue(id,async()=>{
      const state=await call('projectAppearanceRead',id)
      data.set(id,state)
      const legacyRow=readLegacy().find(row=>row[0]===id)
      if(state.config){if(legacyRow)removeLegacy(id);return}
      if(!legacyRow)return
      const config={...blankAppearance(),...fromDisk(legacyRow[1])}
      config.pins=config.pins.filter(file=>file.split('/').every(part=>!part.startsWith('.')&&part.length<=255&&!/[<>"|?*]/.test(part)&&!/[. ]$/.test(part)&&!/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part)))
      if(!config.color&&!config.glyph&&!config.pins.length)return
      try{data.set(id,await call('projectAppearanceWrite',id,null,config))}
      catch(error){data.set(id,{config,version:null});throw error}
      removeLegacy(id)
    })
  }
  async function change(id,patch){
    return queue(id,async()=>{
      const current=get(id)
      const update=patch(current)
      if(!update)return false
      data.set(id,await call('projectAppearanceWrite',id,data.get(id)?.version??null,update))
      removeLegacy(id)
      return true
    })
  }
  return {get,load,change,has:(id,file)=>get(id).pins.includes(file),
    toggle(id,file){
      if(!safeId(id)||!safeFile(file))return 'invalid'
      let result
      return change(id,row=>{
        const pins=row.pins
        if(pins.includes(file)){result='removed';return {...row,pins:pins.filter(x=>x!==file)}}
        if(pins.length>=pinLimit){result='limit';return}
        result='pinned';return {...row,pins:[...pins,file]}
      }).then(()=>result)
    },
    remap(id,old,next){
      if(!safeId(id)||!safePath(old)||!safePath(next))return
      return change(id,row=>{
        const pins=row.pins.map(file=>file===old||file.startsWith(old+'/')?next+file.slice(old.length):file)
        if(pins.some((file,i)=>file!==row.pins[i]))return {...row,pins:[...new Set(pins.filter(safeFile))]}
      })
    }
  }
}
