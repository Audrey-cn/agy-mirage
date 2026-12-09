import {createHash} from 'node:crypto';
import {mkdtemp, open, rename, rm} from 'node:fs/promises';
import {join} from 'node:path';

const repo = 'Audrey-cn/agy-mirage';
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
type Asset = {name:string; size:number; digest?:string | null};
type Release = {tag_name:string; draft:boolean; prerelease:boolean; assets:Asset[]};

export function newer(latest:string,current:string) {
  if (!stable.test(latest) || !stable.test(current)) throw Error('Version format');
  const old = current.split('.').map(BigInt);
  for (const [i,n] of latest.split('.').map(BigInt).entries()) {
    if (n !== old[i]) return n > old[i]!;
  }
  return false;
}

export function installer(version:string,platform:string,arch:string,deb=false) {
  if (platform==='darwin' && ['x64','arm64'].includes(arch))
    return 'Mirage-'+version+(arch==='arm64'?'-arm64':'')+'.dmg';
  if (arch==='x64' && platform==='win32') return 'Mirage.Setup.'+version+'.exe';
  if (arch==='x64' && platform==='linux') return 'Mirage-'+version+'-linux-'+(deb?'amd64.deb':'x86_64.AppImage');
  throw Error('Platform unavailable');
}

export async function inspectRelease(current:string, platform:string, arch:string, deb=false) {
  const r=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{
    headers:{Accept:'application/vnd.github+json','User-Agent':'Mirage-Desktop/'+current},
    signal:AbortSignal.timeout(15000),redirect:'error'
  });
  if(!r.ok) throw Error('Release unavailable');
  const release=await r.json() as Release;
  if(release.draft || release.prerelease || !release.tag_name.startsWith('v')) throw Error('Not stable');
  const latest=release.tag_name.slice(1);
  const available=newer(latest,current);
  const name=installer(latest,platform,arch,deb);
  const asset=release.assets.find(a=>a.name===name);
  if(available && (!asset || !release.assets.some(a=>a.name==='SHA256SUMS.txt'))) throw Error('Incomplete release');
  return {latest,available,asset};
}

export function checksum(sums:string,asset:Asset) {
  const lines=sums.split(/\r?\n/).map(l=>l.match(/^([a-fA-F0-9]{64}) [ *](.+)$/))
    .filter(m=>m && m[2]!.replaceAll(' ','.')===asset.name);
  if(lines.length!==1) throw Error('Missing or ambiguous checksum');
  const hash=lines[0]![1]!.toLowerCase();
  if(asset.digest && asset.digest!=='sha256:'+hash) throw Error('GitHub digest mismatch');
  return hash;
}

export type VerifiedDownload={file:string;version:string;digest:string};

export async function downloadRelease(current:string, requested:string, downloads:string) {
  // Resolve again in the main process. The renderer cannot supply a URL or path.
  const {latest,available,asset}=await inspectRelease(current,process.platform,process.arch,!process.env.APPIMAGE);
  if(!available || requested!==latest || !asset || !Number.isSafeInteger(asset.size) ||
     asset.size<1 || asset.size>600*1024*1024) throw Error('Invalid update');
  const base='https://github.com/'+repo+'/releases/download/v'+latest+'/';
  const sums=await fetch(base+'SHA256SUMS.txt',{signal:AbortSignal.timeout(20000)});
  if(!sums.ok) throw Error('No checksums');
  const expected=checksum(await sums.text(),asset);
  // A slow connection can still be making progress after several minutes.
  const controller=new AbortController();
  const idle=setTimeout(()=>controller.abort(),90_000);
  try {
    const r=await fetch(base+asset.name,{signal:controller.signal});
    if(!r.ok || !r.body) throw Error('No download');
    const folder=await mkdtemp(join(downloads,'Mirage-'));
    try {
      const tmp=join(folder,'update.part'),dest=join(folder,asset.name);
      const f=await open(tmp,'wx',0o600);
      const hash=createHash('sha256');
      let bytes=0;
      try {
        for await(const chunk of r.body) {
          if(chunk.length) idle.refresh();
          bytes+=chunk.length;
          if(bytes>asset.size) throw Error('Size mismatch');
          hash.update(chunk);
          await f.writeFile(chunk);
        }
      } finally { await f.close(); }
      if(bytes!==asset.size || hash.digest('hex')!==expected) throw Error('Integrity failure');
      await rename(tmp,dest);
      return {file:dest,version:latest,digest:expected} satisfies VerifiedDownload;
    } catch(e) {
      await rm(folder,{force:true,recursive:true});
      throw e;
    }
  } finally { clearTimeout(idle); }
}
