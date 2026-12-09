import {expect, it, vi, afterEach} from 'vitest';
import {checksum, installer, newer, downloadRelease} from '../../../apps/desktop/src/updates';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
afterEach(()=>vi.unstubAllGlobals());
it('only upgrades to a newer stable version',()=>{
  expect(newer('0.10.0','0.9.9')).toBe(true);
  expect(newer('0.3.0','0.3.1')).toBe(false);
  expect(newer('0.3.1','0.3.1')).toBe(false);
  expect(()=>newer('0.4.0-beta','0.3.1')).toThrow();
});
it('selects the right architecture and matches historical Windows names',()=>{
  expect(installer('1.2.3','darwin','arm64')).toBe('Mirage-1.2.3-arm64.dmg');
  expect(installer('1.2.3','darwin','x64')).toBe('Mirage-1.2.3.dmg');
  expect(installer('1.2.3','linux','x64')).toBe('Mirage-1.2.3-linux-x86_64.AppImage');
  expect(installer('1.2.3','linux','x64',true)).toBe('Mirage-1.2.3-linux-amd64.deb');
  const asset={name:installer('1.2.3','win32','x64'),size:10};
  const line='a'.repeat(64)+'  Mirage Setup 1.2.3.exe';
  expect(checksum(line,asset)).toBe('a'.repeat(64));
  expect(()=>checksum(line+'\n'+line,asset)).toThrow();
  expect(()=>checksum(line,{...asset,digest:'sha256:bad'})).toThrow();
});
it('verifies before exposing a download and removes corrupt files',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'mirage-update-'));
  try {
    const name=installer('1.0.1',process.platform,process.arch,!process.env.APPIMAGE);
    const hash=createHash('sha256').update('good').digest('hex');
    let body='evil';
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>url.endsWith('/latest')
      ?Response.json({tag_name:'v1.0.1',assets:[{name,size:4},{name:'SHA256SUMS.txt'}]})
      :new Response(url.endsWith('.txt')?hash+'  '+name:body)));
    await expect(downloadRelease('1.0.0','1.0.2',dir)).rejects.toThrow();
    await expect(downloadRelease('1.0.0','1.0.1',dir)).rejects.toThrow();
    expect(await readdir(dir)).toEqual([]);
    body='good';
    expect(await readFile((await downloadRelease('1.0.0','1.0.1',dir)).file,'utf8')).toBe('good');
  } finally {await rm(dir,{recursive:true,force:true});}
});

it.each([false,true])('uses inactivity instead of total download time (stalled=%s)',async stalled=>{
  const dir=await mkdtemp(join(tmpdir(),'mirage-slow-'));
  const name=installer('1.0.1',process.platform,process.arch,!process.env.APPIMAGE);
  const hash=createHash('sha256').update('abcdef').digest('hex');
  vi.useFakeTimers();
  try {
    vi.stubGlobal('fetch',async (url:string,{signal}:{signal:AbortSignal})=>{
      if(url.endsWith('/latest')) return Response.json({tag_name:'v1.0.1',assets:[{name,size:6},{name:'SHA256SUMS.txt'}]});
      if(url.endsWith('.txt')) return new Response(hash+'  '+name);
      return {ok:true,body:(async function*(){
        for(const letter of 'abcdef') {
          vi.advanceTimersByTime(stalled && letter==='c'?91_000:60_000);
          signal.throwIfAborted();
          yield Buffer.from(letter);
        }
      })()};
    });
    const download=downloadRelease('1.0.0','1.0.1',dir);
    if(stalled) {
      await expect(download).rejects.toMatchObject({name:'AbortError'});
      expect(await readdir(dir)).toEqual([]);
    } else {
      expect(await readFile((await download).file,'utf8')).toBe('abcdef');
    }
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
    await rm(dir,{recursive:true,force:true});
  }
});
