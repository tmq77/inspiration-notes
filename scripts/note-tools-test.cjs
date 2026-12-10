async function showNoteTools(page){
  const trigger=page.locator('#more-note-tools')
  if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click()
}
module.exports={showNoteTools}
