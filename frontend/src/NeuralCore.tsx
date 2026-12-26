import { memo, useEffect, useId, useRef } from 'react'
import type { Mode } from './types'
import { spectrumPath, useAudioDrawing, useMotionEnabled } from './audioSignal'
import './neural-core.css'

export type JarvisNeuralCoreProps = {
  state:Mode
  audioAnalyser?:AnalyserNode|null
  intensity?:number
  size?:'responsive'|'compact'
  toolName?:string|null
  preview?:boolean
  quality?:'full'|'low'
}
const status:Record<Mode,string>={IDLE:'SYSTEM READY',LISTENING:'LISTENING',TRANSCRIBING:'TRANSCRIBING',THINKING:'PROCESSING',EXECUTING_TOOL:'EXECUTING TOOL',SPEAKING:'SPEAKING',ERROR:'SYSTEM ERROR'}
const toolLabels:Record<string,string>={
  get_weather:'FETCHING WEATHER',get_weather_forecast:'FETCHING FORECAST',
  list_unread_emails:'CHECKING GMAIL',list_recent_emails:'CHECKING GMAIL',search_emails:'SEARCHING GMAIL',read_email:'READING EMAIL',
  get_system_status:'READING SYSTEM STATUS',get_battery_status:'READING BATTERY',get_current_datetime:'CHECKING TIME',
  get_saved_notes:'SEARCHING NOTES',save_note:'SAVING NOTE',list_reminders:'READING REMINDERS',
  create_reminder:'CREATING REMINDER',open_allowed_app:'OPENING APPLICATION'
}
const point=(r:number,a:number)=>[250+r*Math.cos(a*Math.PI/180),250+r*Math.sin(a*Math.PI/180)]
function arc(r:number,a:number,b:number) {
  const p=point(r,a),q=point(r,b)
  return 'M '+p[0]+' '+p[1]+' A '+r+' '+r+' 0 '+(b-a>180?1:0)+' 1 '+q[0]+' '+q[1]
}
function sector(r:number,a:number,b:number) {
  return 'M 250 250 L '+point(r,a).join(' ')+' A '+r+' '+r+' 0 0 1 '+point(r,b).join(' ')+' Z'
}
const initialWave='M 189 250 L 199 250 203 244 207 256 212 247 217 251 223 238 229 263 234 244 239 251 244 227 250 273 255 235 260 258 265 240 270 260 275 244 280 252 285 246 291 252 297 248 303 250 311 250'
export function JarvisNeuralCore({state,audioAnalyser=null,intensity=.7,size='responsive',toolName,preview=false,quality='full'}:JarvisNeuralCoreProps) {
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,'')
  const motion=useMotionEnabled()
  const orb=useRef<SVGGElement>(null), glow=useRef<SVGCircleElement>(null)
  const wave=useRef<SVGPathElement>(null),spectrum=useRef<SVGPathElement>(null)
  const strength=Math.max(0,Math.min(1,intensity))
  const reactive=state==='LISTENING'||state==='SPEAKING'
  useEffect(()=>{
    if(orb.current) orb.current.style.transform=''
    if(glow.current) glow.current.style.opacity=''
    if(wave.current) wave.current.setAttribute('d',initialWave)
    if(spectrum.current) spectrum.current.setAttribute('d',Array.from({length:48},(_,i)=>'M'+(i*5+2.5)+' 10v4').join(' '))
  },[state,audioAnalyser,preview,motion])
  useAudioDrawing(reactive?audioAnalyser:null,state,preview&&reactive,motion,frame=>{
    const level=frame.rms*strength
    if(orb.current) orb.current.style.transform='scale('+(1+level*.13)+')'
    if(glow.current) glow.current.style.opacity=String(.23+level*.65)
    if(wave.current){
      let d=''
      for(let i=0;i<=100;i++){
        const sample=frame.waveform[Math.floor(i*(frame.waveform.length-1)/100)]
        const x=189+i*1.22, envelope=Math.sin(Math.PI*i/100)
        const y=250+sample*100*envelope*strength
        d+=(i?' L ':'M ')+x.toFixed(1)+' '+y.toFixed(1)
      }
      wave.current.setAttribute('d',d)
    }
    if(spectrum.current) spectrum.current.setAttribute('d',spectrumPath(frame.frequency,240,24,48))
  })
  const statusText=state==='EXECUTING_TOOL'&&toolName ? (toolLabels[toolName]||toolName.replaceAll('_',' ').toUpperCase()) : status[state]
  return <div className={`jarvis-core core-${state.toLowerCase()} core-${size}`} data-motion={motion?'on':'off'} data-quality={quality}>
    <svg className="core-svg" viewBox="0 0 500 500" role="img" aria-label={'Neural core '+state}>
      <defs>
        <radialGradient id={id+'h'}><stop stopColor="#168BFF" stopOpacity=".21"/><stop offset=".65" stopColor="#00BFA6" stopOpacity=".07"/><stop offset="1" stopColor="#050B14" stopOpacity="0"/></radialGradient>
        <radialGradient id={id+'orb'} cx="38%" cy="30%" r="75%"><stop stopColor="#235b76"/><stop offset=".43" stopColor="#0a3048"/><stop offset=".82" stopColor="#071b2b"/><stop offset="1" stopColor="#164459"/></radialGradient>
        <radialGradient id={id+'glow'}><stop stopColor="#35DFFF" stopOpacity=".6"/><stop offset="1" stopColor="#168BFF" stopOpacity="0"/></radialGradient>
        <linearGradient id={id+'sweep'} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#35DFFF" stopOpacity=".02"/><stop offset="1" stopColor="#35DFFF" stopOpacity=".3"/></linearGradient>
        <clipPath id={id+'clip'}><circle cx="250" cy="250" r="230"/></clipPath>
        <clipPath id={id+'orbclip'}><circle cx="250" cy="250" r="72"/></clipPath>
      </defs>
      <circle cx="250" cy="250" r="247" fill={`url(#${id}h)`}/>
      {[237,230,217,209,198,186,174,159,145,126,104,82].map((r,i)=><circle key={r} cx="250" cy="250" r={r} fill="none" stroke={i%3===0?'#287b98':'#20516c'} strokeWidth={i%3===0?1:.65} opacity=".8"/>)}
      <g className="core-scan" clipPath={`url(#${id}clip)`}><path d={sector(230,-90,-55)} fill={`url(#${id}sweep)`}/><path d="M250 250V20" stroke="#35DFFF" opacity=".45"/></g>
      <g className="core-rotor core-outer">
        {Array.from({length:quality==='low'?120:240},(_,i)=>{const angle=i*(quality==='low'?3:1.5);const a=point(i%5===0?217:222,angle),b=point(228,angle);return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#35DFFF" strokeWidth={i%5===0?1.2:.65} opacity={i%5===0?.85:.42}/>})}
        {[[0,57],[75,141],[159,218],[244,306],[324,348]].map(([a,b],i)=><path key={i} d={arc(203,a,b)} className="core-arc"/>)}
      </g>
      <g className="core-rotor core-middle">
        {Array.from({length:quality==='low'?60:120},(_,i)=>{const angle=i*(quality==='low'?6:3);const a=point(161,angle),b=point(i%4===0?171:166,angle);return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#168BFF" opacity=".65" strokeWidth=".8"/>})}
        {[[10,89],[110,181],[205,266],[289,337]].map(([a,b],i)=><path key={i} d={arc(179,a,b)} className="core-arc teal"/>)}
      </g>
      <g className="core-rotor core-inner">
        {[[0,96],[112,206],[224,280],[298,342]].map(([a,b],i)=><path key={i} d={arc(138,a,b)} className="core-arc"/>)}
        {[[10,70],[93,165],[191,253],[277,343]].map(([a,b],i)=><path key={i} d={arc(115,a,b)} className="core-arc blue"/>)}
        {Array.from({length:48},(_,i)=>{const a=point(127,i*7.5),b=point(132,i*7.5);return <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#438da6" strokeWidth=".8"/>})}
      </g>
      <g className="core-progress"><path d={arc(192,-88,38)}/><path d={arc(151,85,220)}/></g>
      <g className="core-orbit">
        {[[-90,212],[35,191],[147,153],[235,99]].map(([a,r],i)=>{const p=point(r,a);return <g key={i}><circle cx={p[0]} cy={p[1]} r="5" fill="#35DFFF" opacity=".13"/><circle cx={p[0]} cy={p[1]} r="2" fill="#C7F8FF"/></g>})}
        {Array.from({length:24},(_,i)=>{const p=point(232+(i*7%13),i*137.5);return <circle key={i} cx={p[0]} cy={p[1]} r={i%3===0?1.1:.65} fill="#35DFFF" opacity=".45"/>})}
      </g>
      <g className="core-annotations" fill="#68a9bf" fontSize="7" fontFamily="Consolas, monospace">
        <text x="30" y="112">01</text><path d="M43 115h19l10 11" stroke="#39768d" fill="none"/>
        <text x="450" y="386">08</text><path d="M447 389h-14l-9-10" stroke="#39768d" fill="none"/>
      </g>
      <circle cx="250" cy="250" r="93" className="core-halo" ref={glow} fill={`url(#${id}glow)`} opacity=".23"/>
      <g ref={orb} className="core-orb">
        <circle cx="250" cy="250" r="74" fill={`url(#${id}orb)`} stroke="#35DFFF" strokeWidth="1.7"/>
        <g clipPath={`url(#${id}orbclip)`} opacity=".24" stroke="#168BFF" fill="none">
          {[-48,-30,-15,0,15,30,48].map(y=><ellipse key={y} cx="250" cy={250+y} rx={Math.sqrt(72*72-y*y)} ry="5" strokeWidth=".7"/>)}
          {[-45,-22,0,22,45].map(x=><ellipse key={x} cx={250+x*.35} cy="250" rx={Math.max(4,Math.abs(x)*.65)} ry="72" strokeWidth=".7"/>)}
        </g>
        <path ref={wave} d={initialWave} className="core-energy-wave"/>
      </g>
    </svg>
    <div className="core-spectrum" aria-hidden="true">
      <span>−</span><svg viewBox="0 0 240 24" preserveAspectRatio="none"><path ref={spectrum} d={Array.from({length:48},(_,i)=>'M'+(i*5+2.5)+' 10v4').join(' ')}/></svg><span>+</span>
    </div>
    <div className="core-caption" role="status"><i/>{statusText}{state==='EXECUTING_TOOL'&&toolName&&<small>{toolName}</small>}{preview&&<small>PREVIEW</small>}</div>
  </div>
}
export const MemoNeuralCore=memo(JarvisNeuralCore)

