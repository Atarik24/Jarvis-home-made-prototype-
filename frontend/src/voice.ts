import { useCallback, useEffect, useRef } from 'react'
export function useRecorder() {
  const current=useRef<{stream:MediaStream; recorder:MediaRecorder; context:AudioContext; analyser:AnalyserNode; source:MediaStreamAudioSourceNode; onAnalyser?:(a:AnalyserNode|null)=>void; cleanup:()=>void; frame:number; discard:boolean}|null>(null)
  const generation=useRef(0)
  const pending=useRef<{stream:MediaStream;context?:AudioContext}|null>(null)
  const stop=useCallback((discard=false)=>{
    generation.current++
    const waiting=pending.current
    pending.current=null
    if(waiting){waiting.stream.getTracks().forEach(t=>t.stop());if(waiting.context && waiting.context.state!=='closed')void waiting.context.close().catch(()=>{})}
    const c=current.current
    if (!c) return
    c.discard=discard
    cancelAnimationFrame(c.frame)
    c.cleanup()
    if (c.recorder.state!=='inactive') c.recorder.stop()
    c.onAnalyser?.(null)
    c.source.disconnect();c.analyser.disconnect()
    c.stream.getTracks().forEach(t=>t.stop())
    void c.context.close().catch(()=>{})
    current.current=null
  },[])
  const start=useCallback(async (device:string,onDone:(blob:Blob)=>void,onLevel:(v:number[])=>void,onError:(s:string)=>void,onAnalyser?:(a:AnalyserNode|null)=>void)=>{
    const gen=++generation.current
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder==='undefined') throw new Error('Microphone tidak tersedia di browser ini.')
    let stream:MediaStream
    try { stream=await navigator.mediaDevices.getUserMedia({audio:{...(device?{deviceId:{exact:device}}:{}),echoCancellation:true,noiseSuppression:true}}) }
    catch { throw new Error('Izin microphone ditolak atau perangkat tidak tersedia.') }
    if (gen!==generation.current) { stream.getTracks().forEach(t=>t.stop()); return }
    if(document.hidden){stream.getTracks().forEach(t=>t.stop());throw new Error('Microphone memerlukan tab aktif.')}
    const waiting:{stream:MediaStream;context?:AudioContext}={stream}
    pending.current=waiting
    let context:AudioContext
    try { context=new AudioContext();waiting.context=context;await context.resume() }
    catch {
      stream.getTracks().forEach(t=>t.stop())
      if(waiting.context && waiting.context.state!=='closed') void waiting.context.close().catch(()=>{})
      if(pending.current===waiting)pending.current=null
      if(gen!==generation.current)return
      throw new Error('Audio tidak dapat diaktifkan.')
    }
    if(gen!==generation.current){stream.getTracks().forEach(t=>t.stop());if(context.state!=='closed')void context.close().catch(()=>{});return}
    pending.current=null
    const type=['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
    let recorder:MediaRecorder
    try { recorder=type?new MediaRecorder(stream,{mimeType:type}):new MediaRecorder(stream) }
    catch { stream.getTracks().forEach(t=>t.stop()); void context.close(); throw new Error('Perekam audio tidak tersedia.') }
    let analyser:AnalyserNode,source:MediaStreamAudioSourceNode
    try {
      analyser=context.createAnalyser();analyser.fftSize=512;analyser.smoothingTimeConstant=.78
      source=context.createMediaStreamSource(stream);source.connect(analyser)
    } catch {
      stream.getTracks().forEach(t=>t.stop());void context.close().catch(()=>{})
      throw new Error('Analisis microphone tidak tersedia.')
    }
    onAnalyser?.(analyser)
    const data=new Uint8Array(analyser.fftSize), chunks:BlobPart[]=[]
    const onVisibility=()=>{if(document.hidden){stop(true);onError('Microphone dihentikan saat tab tidak aktif.')}}
    document.addEventListener('visibilitychange',onVisibility)
    const c={stream,recorder,context,analyser,source,onAnalyser,cleanup:()=>document.removeEventListener('visibilitychange',onVisibility),frame:0,discard:false}
    current.current=c
    recorder.ondataavailable=e=>{ if(e.data.size) chunks.push(e.data) }
    recorder.onstop=()=>{
      if(c.discard) return
      const blob=new Blob(chunks,{type:recorder.mimeType.split(';')[0]})
      if(blob.size) onDone(blob); else onError('Rekaman kosong.')
    }
    recorder.onerror=()=>{ stop(true); onError('Perekaman gagal.') }
    try { recorder.start() } catch {
      stop(true);throw new Error('Perekam audio gagal dimulai.')
    }
    const begin=performance.now()
    let lastVoice=0, voiced=false, lastPaint=0
    const tick=(t:number)=>{
      if(current.current!==c) return
      analyser.getByteTimeDomainData(data)
      let energy=0
      for(const n of data) energy+=((n-128)/128)**2
      if(Math.sqrt(energy/data.length)>.018) { voiced=true;lastVoice=t }
      if(t-lastPaint>80) { onLevel(Array.from({length:80},(_,i)=>(data[Math.floor(i*data.length/80)]-128)/128));lastPaint=t }
      if(t-begin>25000 || (voiced && t-lastVoice>1300) || (!voiced && t-begin>8000)) {
        if(!voiced) { stop(true);onError('Suara tidak terdeteksi.') } else stop()
        return
      }
      c.frame=requestAnimationFrame(tick)
    }
    c.frame=requestAnimationFrame(tick)
  },[stop])
  useEffect(()=>()=>stop(true),[stop])
  return {start,stop}
}

