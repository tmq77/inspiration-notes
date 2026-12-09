const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
export function hexToHsl(hex){
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
  const top=Math.max(r,g,b),bottom=Math.min(r,g,b),d=top-bottom,l=(top+bottom)/2
  if(!d)return [0,0,l*100]
  const sector=top===r?(g-b)/d:top===g?(b-r)/d+2:(r-g)/d+4
  return [((sector*60)+360)%360,100*d/(1-Math.abs(2*l-1)),l*100]
}
export function hslToHex([h,s,l]){
  const n=((h%360)+360)%360/60,sat=clamp(s,0,100)/100,light=clamp(l,0,100)/100
  const c=(1-Math.abs(2*light-1))*sat,x=c*(1-Math.abs(n%2-1)),m=light-c/2
  const sectors=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]]
  return '#'+sectors[Math.floor(n)].map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('').toUpperCase()
}
export function rangeProgress(value,min,max){
  if(!(max>min))return 0
  return Math.round(clamp((value-min)/(max-min),0,1)*10000)/100
}
export function paintSlider(input){
  input.style.setProperty('--range-fill',rangeProgress(input.valueAsNumber,Number(input.min),Number(input.max))+'%')
}
