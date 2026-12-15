import { describe, expect, it, vi } from 'vitest';
import { runWhiteboardHitInWorker, type WhiteboardHitWorker } from '../whiteboard-hit-worker.js';
class FakeWorker extends EventTarget {
  postMessage = vi.fn(); terminate = vi.fn();
  reply(value: unknown) { this.dispatchEvent(new MessageEvent('message',{data:value})); }
}
const worker = (value: FakeWorker) => value as unknown as WhiteboardHitWorker;
describe('host-created whiteboard hit worker',()=>{
  it('returns boolean and terminates once, ignoring late messages',async()=>{
    const w=new FakeWorker(), signal=new AbortController().signal;const pending=runWhiteboardHitInWorker(()=>worker(w),{task:'ellipse'},signal);expect(w.postMessage).toHaveBeenCalledWith({task:'ellipse'});w.reply({hit:true});w.reply({hit:false});expect(await pending).toBe(true);expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('aborts an active worker and ignores late messages',async()=>{
    const w=new FakeWorker(), controller=new AbortController();const pending=runWhiteboardHitInWorker(()=>worker(w),{},controller.signal);controller.abort();w.reply({hit:true});await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('does not construct a worker after cancellation',async()=>{
    const c=new AbortController();c.abort();const factory=vi.fn(()=>worker(new FakeWorker()));await expect(runWhiteboardHitInWorker(factory,{},c.signal)).rejects.toMatchObject({name:'AbortError'});expect(factory).not.toHaveBeenCalled();
  });
  it('rejects invalid results and worker failures without false success',async()=>{
    const w=new FakeWorker();const p=runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal);w.reply({hit:'true'});await expect(p).rejects.toThrow(/boolean/);expect(w.terminate).toHaveBeenCalledTimes(1);
    const w2=new FakeWorker();const p2=runWhiteboardHitInWorker(()=>worker(w2),{},new AbortController().signal);w2.dispatchEvent(new Event('messageerror'));await expect(p2).rejects.toThrow(/messageerror/);expect(w2.terminate).toHaveBeenCalledTimes(1);
  });
  it('terminates if the signal is aborted during worker creation',async()=>{
    const controller=new AbortController(), w=new FakeWorker();const pending=runWhiteboardHitInWorker(()=>{controller.abort();return worker(w);},{},controller.signal);await expect(pending).rejects.toMatchObject({name:'AbortError'});expect(w.postMessage).not.toHaveBeenCalled();expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects an undefined postMessage failure and still terminates',async()=>{
    const w=new FakeWorker();w.postMessage.mockImplementation(()=>{throw undefined;});
    const outcome=await runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal).then(()=>({resolved:true}),error=>({resolved:false,error}));
    expect(outcome).toEqual({resolved:false,error:undefined});expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('does not report success if a reentrant message precedes a postMessage failure',async()=>{
    const w=new FakeWorker();const failure=new Error('postMessage failed');w.postMessage.mockImplementation(()=>{w.reply({hit:true});throw failure;});
    await expect(runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal)).rejects.toBe(failure);expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('accepts a reentrant message when postMessage returns normally',async()=>{
    const w=new FakeWorker();w.postMessage.mockImplementation(()=>w.reply({hit:true}));expect(await runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal)).toBe(true);expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects a throwing hit getter and terminates the worker',async()=>{
    const w=new FakeWorker();const failure=new Error('invalid result');const pending=runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal);
    w.reply({get hit(){throw failure;}});await expect(pending).rejects.toBe(failure);expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('rejects an undefined getter failure rather than resolving',async()=>{
    const w=new FakeWorker();const pending=runWhiteboardHitInWorker(()=>worker(w),{},new AbortController().signal).then(()=>({resolved:true}),error=>({resolved:false,error}));
    w.reply({get hit(){throw undefined;}});expect(await pending).toEqual({resolved:false,error:undefined});expect(w.terminate).toHaveBeenCalledTimes(1);
  });
  it('cleans every listener when an adapter emits during registration',async()=>{
    const live=new Set<string>();const post=vi.fn(),terminate=vi.fn();
    const w={addEventListener(type:string,cb:(event:unknown)=>void){live.add(type);if(type==='message')cb({data:{hit:true}});},removeEventListener(type:string){live.delete(type);},postMessage:post,terminate};
    expect(await runWhiteboardHitInWorker(()=>w as unknown as WhiteboardHitWorker,{},new AbortController().signal)).toBe(true);
    expect(post).not.toHaveBeenCalled();expect(terminate).toHaveBeenCalledTimes(1);expect([...live]).toEqual([]);
  });
  it('prioritizes cancellation over a synchronous result during postMessage',async()=>{
    const w=new FakeWorker(), c=new AbortController();w.postMessage.mockImplementation(()=>{w.reply({hit:true});c.abort();});
    await expect(runWhiteboardHitInWorker(()=>worker(w),{},c.signal)).rejects.toMatchObject({name:'AbortError'});expect(w.terminate).toHaveBeenCalledTimes(1);
  });
});
