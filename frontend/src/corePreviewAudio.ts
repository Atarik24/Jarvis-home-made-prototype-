import { useCallback, useEffect, useRef, useState } from 'react'
import { usePlaybackGraph } from './playbackGraph'

// A quiet, speech-shaped noise signal for local analyser verification.
export function createTestSignal() {
  const rate=24000, count=Math.floor(rate*2.8), buffer=new ArrayBuffer(44+count*2)
  const view=new DataView(buffer)
  const word=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i))}
  word(0,'RIFF');view.setUint32(4,36+count*2,true);word(8,'WAVE');word(12,'fmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true)
  view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true)
  word(36,'data');view.setUint32(40,count*2,true)
  let seed=12345,filtered=0
  for(let i=0;i<count;i++){
    seed=(1664525*seed+1013904223)>>>0
    filtered+=((seed/4294967296*2-1)-filtered)*.16
    const t=i/rate, envelope=Math.min(1,t*8,(2.8-t)*8)*Math.pow(Math.max(0,Math.sin(t*9)),2)
    view.setInt16(44+i*2,Math.round(filtered*envelope*5000),true)
  }
  return new Blob([buffer],{type:'audio/wav'})
}

export function useCorePreviewAudio() {
  const [analyser,setAnalyser]=useState<AnalyserNode|null>(null)
  const [playing,setPlaying]=useState(false)
  const graph=usePlaybackGraph(setAnalyser)
  const player=useRef<HTMLAudioElement|null>(null),url=useRef(''),generation=useRef(0)
  const stop=useCallback(()=>{
    generation.current++
    if(player.current){player.current.onended=null;player.current.onerror=null;player.current.pause();player.current=null}
    graph.dispose()
    if(url.current){URL.revokeObjectURL(url.current);url.current=''}
    setPlaying(false)
  },[graph.dispose])
  const play=useCallback(async (ended:()=>void)=>{
    stop()
    const gen=generation.current
    const src=URL.createObjectURL(createTestSignal());url.current=src
    const audio=new Audio(src);player.current=audio;audio.volume=.5
    try {
      const attached=await graph.attach(audio)
      if(gen!==generation.current)return
      if(!attached)throw new Error('Web Audio tidak tersedia untuk preview.')
      audio.onended=()=>{stop();ended()}
      audio.onerror=()=>{stop();ended()}
      await audio.play()
      if(gen===generation.current)setPlaying(true)
    } catch(e) {
      if(gen===generation.current){stop();throw e}
    }
  },[graph.attach,stop])
  useEffect(()=>()=>stop(),[stop])
  return {analyser,playing,play,stop}
}

