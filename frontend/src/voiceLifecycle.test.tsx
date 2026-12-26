// @vitest-environment jsdom
import { describe,it,expect,vi,afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { useRecorder } from './voice'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
describe('microphone lifecycle',()=>{
 it('stops capture and releases nodes when the tab is hidden',async()=>{
  let hidden=false
  vi.spyOn(document,'hidden','get').mockImplementation(()=>hidden)
  const stopTrack=vi.fn(),disconnect=vi.fn(),close=vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop:stopTrack}]})}})
  class Recorder {static isTypeSupported(){return true} state='recording';mimeType='audio/webm';start(){}stop(){this.state='inactive'}}
  class Context {async resume(){}close=close;createAnalyser(){return {fftSize:512,disconnect}}createMediaStreamSource(){return {connect(){},disconnect}}}
  vi.stubGlobal('MediaRecorder',Recorder);vi.stubGlobal('AudioContext',Context)
  vi.stubGlobal('requestAnimationFrame',()=>1);vi.stubGlobal('cancelAnimationFrame',vi.fn())
  let recorder:ReturnType<typeof useRecorder>
  function Harness(){recorder=useRecorder();return null}
  const root=createRoot(document.createElement('div')),onError=vi.fn(),onAnalyser=vi.fn()
  act(()=>root.render(<Harness/>))
  await act(async()=>{await recorder!.start('',()=>{},()=>{},onError,onAnalyser)})
  hidden=true;act(()=>document.dispatchEvent(new Event('visibilitychange')))
  expect(stopTrack).toHaveBeenCalled();expect(close).toHaveBeenCalled()
  expect(disconnect).toHaveBeenCalledTimes(2);expect(onAnalyser).toHaveBeenLastCalledWith(null)
  expect(onError).toHaveBeenCalled()
  act(()=>root.unmount())
 })
 it('releases a pending stream when stopped during audio activation',async()=>{
  let resume!:()=>void
  const stopTrack=vi.fn(),close=vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop:stopTrack}]})}})
  class Context {state='suspended';resume(){return new Promise<void>(r=>{resume=r})}close=close}
  vi.stubGlobal('MediaRecorder',class {});vi.stubGlobal('AudioContext',Context)
  let recorder:ReturnType<typeof useRecorder>
  function Harness(){recorder=useRecorder();return null}
  const root=createRoot(document.createElement('div'));act(()=>root.render(<Harness/>))
  const started=recorder!.start('',()=>{},()=>{},()=>{})
  await Promise.resolve()
  recorder!.stop(true);resume();await started
  expect(stopTrack).toHaveBeenCalled();expect(close).toHaveBeenCalled()
  act(()=>root.unmount())
 })
})
