// @vitest-environment jsdom
import { describe,it,expect,vi,afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { createTestSignal, useCorePreviewAudio } from './corePreviewAudio'
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true
const mocks=vi.hoisted(()=>({attach:vi.fn().mockResolvedValue(true),dispose:vi.fn()}))
vi.mock('./playbackGraph',()=>({usePlaybackGraph:()=>mocks}))
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks()})
describe('local audio preview',()=>{
 it('creates a short local WAV signal',()=>{
  const blob=createTestSignal()
  expect(blob.type).toBe('audio/wav');expect(blob.size).toBe(44+67200*2)
 })
 it('stops playback and revokes the local URL',async()=>{
  const pause=vi.fn(),play=vi.fn().mockResolvedValue(undefined),revoke=vi.fn()
  class AudioStub {volume=1;onended=null;onerror=null;pause=pause;play=play}
  vi.stubGlobal('Audio',AudioStub)
  vi.stubGlobal('URL',Object.assign(class extends URL {},{createObjectURL:()=> 'blob:test',revokeObjectURL:revoke}))
  let preview:ReturnType<typeof useCorePreviewAudio>
  function Harness(){preview=useCorePreviewAudio();return null}
  const root=createRoot(document.createElement('div'));act(()=>root.render(<Harness/>))
  await act(async()=>{await preview!.play(()=>{})})
  expect(play).toHaveBeenCalled();expect(preview!.playing).toBe(true)
  act(()=>preview!.stop())
  expect(pause).toHaveBeenCalled();expect(revoke).toHaveBeenCalledWith('blob:test')
  act(()=>root.unmount())
 })
})
