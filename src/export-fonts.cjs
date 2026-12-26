const fs=require('node:fs/promises')
const path=require('node:path')
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads')

// IPC selects a bundled face, never a path, stylesheet or user-supplied font.
const faces=new Map([
  ['Inspiration Sans',['SourceHanSansCN-Regular','OFL-Source-Han-Sans-CN.txt']],
  ['Inspiration WenKai',['LXGWWenKai-Regular','OFL-LXGW-WenKai.txt']],
  ['Inspiration Yuan',['LXGW975YuanSC-400W','OFL-975-Yuan-SC.txt']],
  ['Inspiration Song',['SourceHanSerifCN-Regular','OFL-Source-Han-Serif-CN.txt']],
  ['Inspiration Mono',['JetBrainsMono-Regular','OFL-JetBrains-Mono.txt']]
])
const invalid=message=>Object.assign(new Error(message),{code:'INVALID'})
function validateFonts(plan){
  if(plan==null)return
  if(!Array.isArray(plan.families)||!plan.families.length||plan.families.length>faces.size||
    plan.families.some(name=>!faces.has(name))||new Set(plan.families).size!==plan.families.length||
    typeof plan.text!=='string'||plan.text.length>262144)throw invalid('导出字体信息无效。')
}
async function subset({families,text}){
  const subsetFont=require('subset-font')
  const dir=path.join(__dirname,'../dist/assets')
  const assets=await fs.readdir(dir)
  const rules=[]
  for(const family of families){
    const [stem,license]=faces.get(family)
    const file=assets.find(name=>name.startsWith(stem+'-')&&/\.(?:ttf|otf|woff2)$/.test(name))
    if(!file)throw Error('Missing bundled face')
    const bytes=await fs.readFile(path.join(dir,file))
    const font=await subsetFont(bytes,text,{targetFormat:'woff2',preserveNameIds:[0,13,14]})
    const notice=await fs.readFile(path.join(dir,license),'utf8')
    rules.push('/* '+notice.replaceAll('*/','* /').replaceAll('<','\\3c ')+' */\n'+
      '@font-face{font-family:"'+family+'";src:url(data:font/woff2;base64,'+font.toString('base64')+') format("woff2");font-display:block}')
  }
  return rules.join('\n')
}
if(!isMainThread&&workerData?.noteFonts){
  subset(workerData.noteFonts).then(css=>parentPort.postMessage(css)).catch(()=>parentPort.postMessage(null))
}
// Keep the font engine off the main thread and release its WASM heap after each export.
function embedFonts(html,plan){
  if(!plan)return Promise.resolve(html)
  return new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{noteFonts:plan}})
    const timer=setTimeout(fail,45000)
    let finished=false
    function finish(){
      finished=true;clearTimeout(timer)
      void worker.terminate()
    }
    function fail(){
      if(finished)return
      finish();reject(invalid('内置字体嵌入失败，请重试或改用通用排版。'))
    }
    worker.once('error',fail)
    worker.once('exit',fail)
    worker.once('message',css=>{
      if(finished)return
      if(!css)return fail()
      finish()
      resolve(html.replace('<style>',()=>'<style>'+css+'\n'))
    })
  })
}
module.exports={validateFonts,embedFonts}
