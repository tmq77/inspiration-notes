async function showNoteTools(page){
  const trigger=page.locator('#more-note-tools')
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click()
}
async function showEditorModes(page){
  const trigger=page.locator('#editor-mode')
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click()
}
async function assertDanger(button,expected=true){
  const style=await button.evaluate(el=>{
    if(matchMedia('(forced-colors:active)').matches)return null
    const s=getComputedStyle(el)
    return {fill:s.backgroundColor,text:s.color,label:el.textContent}
  })
  if(!style)return
  const [r,g,b,a=1]=style.fill.match(/[\d.]+/g).map(Number)
  const assert=require('node:assert/strict')
  assert.equal(a===1&&r>g*2&&r>b*2,expected,style.label+' background '+style.fill)
  if(expected)assert.equal(style.text,'rgb(255, 255, 255)')
}
module.exports={showNoteTools,showEditorModes,assertDanger}
