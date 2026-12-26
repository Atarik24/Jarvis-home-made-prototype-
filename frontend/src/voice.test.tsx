// @vitest-environment jsdom
import { describe,it,expect,vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { useRecorder } from './voice'
describe('microphone',()=>{
 it('stops tracks on cancellation',async()=>{
  const stop=vi.fn(),stream={getTracks:()=>[{stop}]}
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn().mockResolvedValue(stream)}})
  class Recorder { static isTypeSupported(){return true} state='recording'; mimeType='audio/webm'; start(){} stop(){this.state='inactive'} }
  class Context { async resume(){} async close(){} createAnalyser(){return {fftSize:512,disconnect(){}}} createMediaStreamSource(){return {connect(){},disconnect(){}}} }
  vi.stubGlobal('MediaRecorder',Recorder);vi.stubGlobal('AudioContext',Context)
  vi.stubGlobal('requestAnimationFrame',()=>1);vi.stubGlobal('cancelAnimationFrame',()=>{})
  let recorder:ReturnType<typeof useRecorder>
  function Harness(){recorder=useRecorder();return null}
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  const root=createRoot(document.createElement('div'))
  act(()=>root.render(<Harness/>))
  const analyser=vi.fn()
  await recorder!.start('',()=>{},()=>{},()=>{},analyser)
  expect(analyser).toHaveBeenCalledWith(expect.anything())
  recorder!.stop(true)
  expect(stop).toHaveBeenCalled()
  expect(analyser).toHaveBeenLastCalledWith(null)
  act(()=>root.unmount());vi.unstubAllGlobals()
 })
})

