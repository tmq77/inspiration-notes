export const paperChoices=[['','跟随应用'],['light','浅色'],['dark','深色'],['system','跟随系统']]
export const defaultSwatches=['#B3C8DA','#CEBFF2','#EBB4A6']
export const isProjectHex=value=>/^#[\da-f]{6}$/i.test(value)
const gradient=(colors,fallback)=>{
  const stops=colors.length?colors:[fallback]
  return 'linear-gradient(135deg,'+(stops.length===1?[stops[0],stops[0]]:stops).join(',')+')'
}
export function paintProjectBackdrop(target,colors){
  if(!target)return
  if(colors.length){
    target.style.setProperty('--project-backdrop',softBackdrop(colors))
    target.dataset.projectBackdrop=''
  }else{
    target.style.removeProperty('--project-backdrop')
    delete target.dataset.projectBackdrop
  }
}
const softBackdrop=colors=>gradient(colors.map(color=>'color-mix(in srgb,'+color+' 18%,var(--paper))'),'var(--desk)')
export function paintProjectPaper(target,config){
  if(!target)return
  const {paper,colors,translucency,grain}=config
  if(!colors.length&&!paper&&!grain){
    delete target.dataset.projectPaper;delete target.dataset.projectGradient;delete target.dataset.projectGrain
    for(const key of ['--project-desk','--project-sheet','--project-tint-amount'])target.style.removeProperty(key)
    return
  }
  target.dataset.projectPaper=paper||'inherit'
  target.dataset.projectGradient=String(Boolean(colors.length))
  target.dataset.projectGrain=String(Boolean(grain))
  target.style.setProperty('--project-desk',softBackdrop(colors))
  target.style.setProperty('--project-sheet',gradient(colors.map(color=>'color-mix(in srgb,'+color+' var(--project-tint-amount),var(--paper))'),'var(--paper)'))
  target.style.setProperty('--project-tint-amount',(translucency*.14)+'%')
}
