// Exercise the renderer-facing preload contract in browser UI tests without a native window.
const attachNativeTools=page=>page.addInitScript(()=>{
  const install=notes=>{
    if(!notes)return
    notes.onNativeTool=callback=>{window.testNativeTool=callback}
    notes.setNativeToolsAvailable=async commands=>{window.testNativeToolsAvailable=commands;return {ok:true,value:true}}
  }
  let notes=window.notes
  install(notes)
  Object.defineProperty(window,'notes',{configurable:true,get:()=>notes,set:value=>{notes=value;install(value)}})
})
async function invokeNativeTool(page,id){
  await page.waitForFunction(key=>window.testNativeToolsAvailable?.includes(key)&&typeof window.testNativeTool==='function',id)
  await page.evaluate(key=>window.testNativeTool(key),id)
}
module.exports={attachNativeTools,invokeNativeTool}
