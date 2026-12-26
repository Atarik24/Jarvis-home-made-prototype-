import { useCallback, useEffect, useRef } from 'react'
export function usePlaybackGraph(onAnalyser:(a:AnalyserNode|null)=>void) {
  const graph=useRef<{context:AudioContext;source:MediaElementAudioSourceNode;analyser:AnalyserNode}|null>(null)
  const dispose=useCallback(()=>{
    const g=graph.current
    graph.current=null
    onAnalyser(null)
    if(g){g.source.disconnect();g.analyser.disconnect();void g.context.close().catch(()=>{})}
  },[onAnalyser])
  const attach=useCallback(async (player:HTMLAudioElement)=>{
    dispose()
    if(typeof AudioContext==='undefined') return false
    let context:AudioContext|undefined
    let timer:ReturnType<typeof setTimeout>|undefined
    try {
      context=new AudioContext()
      const analyser=context.createAnalyser()
      analyser.fftSize=512
      analyser.smoothingTimeConstant=.78
      const source=context.createMediaElementSource(player)
      source.connect(analyser);analyser.connect(context.destination)
      const current={context,source,analyser}
      graph.current=current
      await Promise.race([
        context.resume(),
        new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Audio context suspended')),1200)})
      ])
      if(graph.current!==current) return false
      onAnalyser(analyser)
      return true
    } catch {
      if(graph.current?.context===context) dispose()
      else if(context && context.state!=='closed') void context.close().catch(()=>{})
      return false
    } finally {clearTimeout(timer)}
  },[dispose,onAnalyser])
  const active=useCallback((playing:boolean)=>{
    const g=graph.current
    onAnalyser(playing && g ? g.analyser : null)
    if(playing&&g) void g.context.resume().catch(()=>{})
  },[onAnalyser])
  useEffect(()=>()=>dispose(),[dispose])
  return {attach,dispose,active}
}

