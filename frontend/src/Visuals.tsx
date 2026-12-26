import { memo, useRef } from 'react'
import { spectrumPath, useAudioDrawing, useMotionEnabled } from './audioSignal'
import type { Mode } from './types'
export function Icon({name,size=20}:{name:string;size?:number}) {
  const paths:Record<string,string>={
    mic:'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6',
    settings:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM10 3h4l1 3 3 1 3 2-1 4 1 3-3 2-3 1-1 2h-4l-1-2-3-1-3-2 1-3-1-4 3-2 3-1Z',
    send:'M3 4l18 8-18 8 4-8-4-8ZM7 12h14',
    stop:'M6 6h12v12H6z',
    pulse:'M2 12h4l2-6 4 13 3-10 2 3h5',
    chevron:'M9 6l6 6-6 6',
    clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l3 2',
    shield:'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z',
    close:'M6 6l12 12M18 6L6 18',
    terminal:'M4 7l5 5-5 5M12 17h8',
    volume:'M3 9h4l5-4v14l-5-4H3zM16 8a6 6 0 0 1 0 8M19 5a10 10 0 0 1 0 14'
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.pulse}/></svg>
}
export function Wave({values,active,analyser=null,state='IDLE'}:{values:number[];active:boolean;analyser?:AnalyserNode|null;state?:Mode}) {
  const path=useRef<SVGPathElement>(null),motion=useMotionEnabled()
  useAudioDrawing(analyser,state,false,motion,frame=>{
    path.current?.setAttribute('d',spectrumPath(frame.frequency,480,42,96))
  })
  if(analyser) return <div className="wave live-wave" aria-hidden="true">
    <svg viewBox="0 0 480 42" preserveAspectRatio="none"><path ref={path} d="M0 21H480"/></svg>
  </div>
  return <div className={'wave '+(active?'active':'')} aria-hidden="true">
    {Array.from({length:96},(_,i)=>{
      const h=active&&values.length ? Math.max(3,Math.min(42,Math.abs(values[i%values.length])*150)) : 3+Math.abs(Math.sin(i*.16)*Math.cos(i*.055))*20
      return <i key={i} style={{height:h,opacity:.35+(i%7)/12}}/>
    })}
  </div>
}
export const MemoWave=memo(Wave)
