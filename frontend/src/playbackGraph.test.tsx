// @vitest-environment jsdom
import { describe,it,expect,vi,afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { usePlaybackGraph } from './playbackGraph'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
afterEach(()=>vi.unstubAllGlobals())
describe('playback analyser',()=>{
 it('disconnects nodes and closes the context when stopped',async()=>{
  const disconnect=vi.fn(),close=vi.fn().mockResolvedValue(undefined),resume=vi.fn().mockResolvedValue(undefined)
  const analyser={connect:vi.fn(),disconnect}
  const source={connect:vi.fn(),disconnect}
  class Context {destination={};createAnalyser(){return analyser}createMediaElementSource(){return source}close=close;resume=resume}
  vi.stubGlobal('AudioContext',Context)
  const changed=vi.fn()
  let graph:ReturnType<typeof usePlaybackGraph>
  function Harness(){graph=usePlaybackGraph(changed);return null}
  const root=createRoot(document.createElement('div'));act(()=>root.render(<Harness/>))
  await act(async()=>{expect(await graph!.attach({} as HTMLAudioElement)).toBe(true)})
  expect(changed).toHaveBeenCalledWith(analyser)
  act(()=>graph!.active(false));expect(changed).toHaveBeenLastCalledWith(null)
  act(()=>graph!.dispose());expect(disconnect).toHaveBeenCalledTimes(2);expect(close).toHaveBeenCalledTimes(1)
  act(()=>root.unmount())
 })
})

