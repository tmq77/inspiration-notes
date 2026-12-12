async function showNoteTools(page){
  const trigger=page.locator('#more-note-tools')
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click()
}
async function showEditorModes(page){
  const trigger=page.locator('#editor-mode')
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click()
}
module.exports={showNoteTools,showEditorModes}
