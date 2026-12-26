import { useEffect, useRef, useState } from 'react'
import type { Mode } from './types'

export function useMotionEnabled() {
  const [enabled,setEnabled]=useState(()=>!document.hidden && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  useEffect(()=>{
    const media=window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update=()=>setEnabled(!document.hidden && !media?.matches)
    update()
    document.addEventListener('visibilitychange',update)
    media?.addEventListener('change',update)
    return()=>{document.removeEventListener('visibilitychange',update);media?.removeEventListener('change',update)}
  },[])
  return enabled
}

export type AudioFrame = { rms:number; frequency:Float32Array; waveform:Float32Array }
export function useAudioDrawing(analyser:AnalyserNode|null, state:Mode, preview:boolean, motion:boolean, draw:(frame:AudioFrame)=>void) {
  const drawRef=useRef(draw)
  drawRef.current=draw
  useEffect(()=>{
    if(!motion || (!analyser && !preview)) return
    let frame=0,phase=0,smoothed=0
    const bins=new Uint8Array(analyser?.frequencyBinCount || 128)
    const samples=new Uint8Array(analyser?.fftSize || 512)
    const frequency=new Float32Array(bins.length), waveform=new Float32Array(samples.length)
    const tick=()=>{
      if(document.hidden) return
      if(analyser) {
        analyser.getByteFrequencyData(bins)
        analyser.getByteTimeDomainData(samples)
      } else {
        // A labelled preview signal. No microphone or audio context is created.
        phase+=.07
        const active=state==='LISTENING'||state==='SPEAKING'
        for(let i=0;i<bins.length;i++) bins[i]=active ? Math.max(0,Math.min(255,(85+70*Math.sin(phase*2))*Math.exp(-i/35)*(0.7+0.3*Math.sin(i*.7+phase*3)))) : 0
        for(let i=0;i<samples.length;i++) samples[i]=128+(active?Math.round((15+12*Math.sin(phase*2))*Math.sin(i*.13+phase*5)):0)
      }
      let energy=0
      for(let i=0;i<samples.length;i++){
        const v=(samples[i]-128)/128
        energy+=v*v
        waveform[i]+=(v-waveform[i])*.35
      }
      const rms=Math.min(1,Math.sqrt(energy/samples.length)*4)
      smoothed+=(rms-smoothed)*(rms>smoothed?.28:.12)
      for(let i=0;i<bins.length;i++) frequency[i]+=(bins[i]/255-frequency[i])*.25
      drawRef.current({rms:smoothed,frequency,waveform})
      frame=requestAnimationFrame(tick)
    }
    frame=requestAnimationFrame(tick)
    return()=>cancelAnimationFrame(frame)
  },[analyser,state,preview,motion])
}

export function spectrumPath(bins:Float32Array, width:number, height:number, count:number) {
  let d=''
  for(let i=0;i<count;i++){
    // Logarithmic spacing keeps the voice range visible.
    const index=Math.min(bins.length-1,Math.floor(Math.pow(i/count,1.7)*bins.length))
    const h=Math.max(2,Math.min(height,bins[index]*height*1.35))
    const x=(i+.5)*width/count
    d+='M'+x.toFixed(1)+' '+((height-h)/2).toFixed(1)+'v'+h.toFixed(1)
  }
  return d
}

