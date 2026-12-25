// Calendar values are civil dates. Only "today" depends on the local clock.
const pad=n=>String(n).padStart(2,'0')
export function localToday(now=new Date()){
  return [String(now.getFullYear()).padStart(4,'0'),pad(now.getMonth()+1),pad(now.getDate())].join('-')
}
function dayKey(day){
  if(day.getUTCFullYear()<1||day.getUTCFullYear()>9999)return null
  return day.toISOString().slice(0,10)
}
export function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false
  const day=new Date(value)
  return Number.isFinite(day.valueOf())&&dayKey(day)===value
}
export function shiftDay(value,delta){
  const day=new Date(value)
  day.setUTCDate(day.getUTCDate()+delta)
  return dayKey(day)
}
export function shiftMonth(value,delta){
  const day=new Date(value),original=day.getUTCDate()
  day.setUTCMonth(day.getUTCMonth()+delta+1,0)
  day.setUTCDate(Math.min(original,day.getUTCDate()))
  return dayKey(day)
}
export const weekday=value=>(new Date(value).getUTCDay()+6)%7
export function monthCells(value){
  const first=value.slice(0,8)+'01',start=weekday(first)
  return Array.from({length:42},(_,i)=>shiftDay(first,i-start))
}
