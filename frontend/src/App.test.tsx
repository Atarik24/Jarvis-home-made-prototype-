// @vitest-environment jsdom
import { describe,it,expect,vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import * as api from './api'
vi.mock('./api',()=>({
 initApi:vi.fn().mockResolvedValue('token'),getToken:()=> 'token',
 json:vi.fn(async(path:string)=>path==='/config/status'?{
  groq:false,fish:false,voice_enabled:true,wake_word:'jarvis',gmail:{enabled:false,credentials:false,connected:false},
  preferences:{demo:true,tts:false,memory:false,hands_free:false,volume:.8}
 }:[]),
 post:(body:unknown)=>({method:'POST',body:JSON.stringify(body)}),
 api:vi.fn(),
 streamChat:vi.fn(async(_text:string,_session:string,_id:string,_signal:AbortSignal,emit:(e:any)=>void)=>{
  emit({type:'tool_start',name:'get_weather'});emit({type:'tool_result',name:'get_weather',result:{demo:true}})
  emit({type:'text',text:'Contoh demo cuaca.'});emit({type:'done'})
 })
}))
describe('dashboard',()=>{
 it('renders demo chat and tool results',async()=>{
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
  class WS {onopen:()=>void=()=>{};onclose=()=>{};onmessage=()=>{};constructor(){queueMicrotask(()=>this.onopen())}close(){}}
  vi.stubGlobal('WebSocket',WS)
  if(!crypto.randomUUID) vi.stubGlobal('crypto',{randomUUID:()=>String(Math.random())})
  Element.prototype.scrollIntoView=()=>{}
  const el=document.createElement('div');document.body.append(el)
  const root=createRoot(el)
  await act(async()=>{root.render(<App/>);await Promise.resolve()})
  const preview=Array.from(el.querySelectorAll('button')).find(b=>b.textContent==='LISTENING')!
  act(()=>preview.click())
  expect(el.querySelector('.core-caption')?.textContent).toContain('LISTENING')
  expect(el.querySelector('.core-caption')?.textContent).toContain('PREVIEW')
  const tool=Array.from(el.querySelectorAll('button')).find(b=>b.textContent==='EXECUTING_TOOL')!
  act(()=>tool.click())
  expect(el.querySelector('.core-caption')?.textContent).toContain('get_weather')
  act(()=>Array.from(el.querySelectorAll('button')).find(b=>b.textContent==='Close preview')!.click())
  const button=Array.from(el.querySelectorAll('button')).find(b=>b.textContent?.includes('Cek cuaca besok'))
  expect(button).toBeTruthy()
  await act(async()=>{button!.click();await Promise.resolve()})
  expect(api.streamChat).toHaveBeenCalled()
  expect(el.textContent).toContain('Contoh demo cuaca.')
  expect(el.textContent).toContain('Hasil get_weather')
  act(()=>root.unmount());el.remove();vi.unstubAllGlobals()
 })
})

