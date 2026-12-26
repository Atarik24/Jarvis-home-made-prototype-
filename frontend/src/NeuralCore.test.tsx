// @vitest-environment jsdom
import { describe,it,expect,vi,afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { JarvisNeuralCore } from './NeuralCore'
import { useAudioDrawing, useMotionEnabled } from './audioSignal'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})
describe('cinematic core',()=>{
 it('renders every state and names the current tool',()=>{
  const el=document.createElement('div'),root=createRoot(el)
  const states=['IDLE','LISTENING','TRANSCRIBING','THINKING','EXECUTING_TOOL','SPEAKING','ERROR'] as const
  const captions=['SYSTEM READY','LISTENING','TRANSCRIBING','PROCESSING','FETCHING WEATHER','SPEAKING','SYSTEM ERROR']
  states.forEach((state,i)=>{
   act(()=>root.render(<JarvisNeuralCore state={state} toolName="get_weather" preview/>))
   expect(el.querySelector('.core-caption')?.textContent).toContain(captions[i])
   expect(el.querySelector('.core-caption')?.textContent).toContain('PREVIEW')
  })
  act(()=>root.unmount())
 })
 it('draws real analyser data and cancels frames on unmount',()=>{
  const callbacks=new Map<number,FrameRequestCallback>();let id=0
  vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>{callbacks.set(++id,cb);return id})
  const cancel=vi.fn((n:number)=>callbacks.delete(n));vi.stubGlobal('cancelAnimationFrame',cancel)
  const analyser={frequencyBinCount:256,fftSize:512,
   getByteFrequencyData:(v:Uint8Array)=>v.fill(140),getByteTimeDomainData:(v:Uint8Array)=>v.fill(150)} as unknown as AnalyserNode
  const draw=vi.fn()
  function Harness(){useAudioDrawing(analyser,'SPEAKING',false,true,draw);return null}
  const root=createRoot(document.createElement('div'))
  act(()=>root.render(<Harness/>))
  const first=callbacks.get(1)!;callbacks.delete(1);first(16)
  expect(draw).toHaveBeenCalled()
  expect(draw.mock.calls[0][0].rms).toBeGreaterThan(0)
  expect(draw.mock.calls[0][0].frequency[0]).toBeGreaterThan(0)
  act(()=>root.unmount())
  expect(cancel).toHaveBeenCalled();expect(callbacks.size).toBe(0)
 })
 it('honors reduced motion without scheduling frames',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener(){},removeEventListener(){}}))
  const raf=vi.fn();vi.stubGlobal('requestAnimationFrame',raf)
  const el=document.createElement('div'),root=createRoot(el)
  function Harness(){const motion=useMotionEnabled();useAudioDrawing(null,'LISTENING',true,motion,()=>{});return <span>{String(motion)}</span>}
  act(()=>root.render(<Harness/>))
  expect(el.textContent).toBe('false');expect(raf).not.toHaveBeenCalled()
  act(()=>root.unmount())
 })
})

