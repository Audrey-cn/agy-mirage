import {createHash} from 'node:crypto';
import {mkdtemp, open, rename, rm} from 'node:fs/promises';
import {join} from 'node:path';

const repo = 'Audrey-cn/agy-mirage';
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
type Asset = {name:string; size?:number; digest?:string | null};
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

export class UpdateCheckError extends Error {
  constructor(readonly kind:'network'|'timeout'|'service'|'limit'|'http'|'metadata'|'tls',
              readonly code:string, readonly retry=false) {
    super('Update check: '+code);
  }
}

const transient = new Set(['ECONNRESET','ECONNREFUSED','EPIPE','EAI_AGAIN','ENOTFOUND','ENETUNREACH',
  'EHOSTUNREACH','ETIMEDOUT','UND_ERR_SOCKET','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT']);

function checkFailure(error:unknown) {
  if(error instanceof UpdateCheckError) return error;
  if(error instanceof SyntaxError) return new UpdateCheckError('metadata','INVALID_JSON');
  if(error instanceof Error && error.name==='TimeoutError') return new UpdateCheckError('timeout','TIMEOUT',true);
  const cause=(error as {cause?:{code?:unknown}})?.cause?.code;
  if(typeof cause==='string' && transient.has(cause))
    return new UpdateCheckError(cause.includes('TIME')?'timeout':'network',cause,true);
  if(typeof cause==='string' && /CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/.test(cause))
    return new UpdateCheckError('tls','TLS_VERIFY');
  return new UpdateCheckError('network','FETCH_FAILED');
}

async function fetchRelease(current:string) {
  const r=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{
    headers:{Accept:'application/vnd.github+json','User-Agent':'Mirage-Desktop/'+current,'Cache-Control':'no-cache'},
    signal:AbortSignal.timeout(6500),redirect:'error'
  });
  if(!r.ok) {
    const code='HTTP_'+r.status;
    const limited=r.status===429 || (r.status===403 && (r.headers.get('x-ratelimit-remaining')==='0' || r.headers.has('retry-after')));
    const temporary=[408,500,502,503,504].includes(r.status);
    void r.body?.cancel().catch(()=>{});
    if(limited) throw new UpdateCheckError('limit',code);
    throw new UpdateCheckError(temporary?'service':'http',code,temporary && !r.headers.has('retry-after'));
  }
  const release=await r.json() as Release;
  if(!release || release.draft || release.prerelease || typeof release.tag_name!=='string' ||
      !release.tag_name.startsWith('v') || !stable.test(release.tag_name.slice(1)) ||
      !Array.isArray(release.assets) || !release.assets.every(a=>typeof a?.name==='string'))
    throw new UpdateCheckError('metadata','INVALID_RELEASE');
  return release;
}

async function fetchReleaseViaWebRedirect(current:string, platform:string, arch:string, deb:boolean): Promise<Release> {
  const redirectRes = await fetch('https://github.com/'+repo+'/releases/latest', {
    headers: {'User-Agent':'Mirage-Desktop/'+current, 'Cache-Control':'no-cache'},
    signal: AbortSignal.timeout(6500),
    redirect: 'manual',
  });
  void redirectRes.body?.cancel().catch(()=>{});
  const loc = redirectRes.headers.get('location') ?? '';
  const match = /\/releases\/tag\/(v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:[/?#]|$)/.exec(loc);
  if (!match) {
    throw new UpdateCheckError('limit', 'HTTP_403_WEB_FALLBACK_FAILED');
  }
  const tagName = match[1]!;
  const latest = tagName.slice(1);
  if (!newer(latest, current)) {
    return { tag_name: tagName, draft: false, prerelease: false, assets: [] };
  }
  const sumsRes = await fetch('https://github.com/'+repo+'/releases/download/'+tagName+'/SHA256SUMS.txt', {
    headers: {'User-Agent':'Mirage-Desktop/'+current, 'Cache-Control':'no-cache'},
    signal: AbortSignal.timeout(8000),
  });
  if (!sumsRes.ok) {
    void sumsRes.body?.cancel().catch(()=>{});
    throw new UpdateCheckError('metadata', 'INCOMPLETE_RELEASE');
  }
  const sumsText = await sumsRes.text();
  const expectedName = installer(latest, platform, arch, deb);
  const assets: Asset[] = [{ name: 'SHA256SUMS.txt' }];
  try {
    checksum(sumsText, { name: expectedName });
    assets.push({ name: expectedName });
  } catch {
    // Expected installer missing from SHA256SUMS.txt -> caller will report INCOMPLETE_RELEASE
  }
  return { tag_name: tagName, draft: false, prerelease: false, assets };
}

export type CheckTrace = {codes:string[]; recovered:boolean};
export async function inspectRelease(current:string, platform:string, arch:string, deb=false,
                                     report?:(trace:CheckTrace)=>void) {
  const codes:string[]=[];
  const delays=[450,1200];
  for(let attempt=0;;attempt++) {
    let release:Release;
    try { release=await fetchRelease(current); }
    catch (error) {
      const failure=checkFailure(error);
      codes.push(failure.code);
      if (failure.kind === 'limit') {
        try {
          release = await fetchReleaseViaWebRedirect(current, platform, arch, deb);
        } catch {
          report?.({codes,recovered:false});
          throw failure;
        }
      } else {
        const delay=delays[attempt];
        if(!failure.retry || delay===undefined) {
          report?.({codes,recovered:false});
          throw failure;
        }
        await new Promise(resolve=>setTimeout(resolve,delay));
        continue;
      }
    }
    const latest=release.tag_name.slice(1);
    const available=newer(latest,current);
    const name=installer(latest,platform,arch,deb);
    const asset=release.assets.find(a=>a.name===name);
    if(available && (!asset || !release.assets.some(a=>a.name==='SHA256SUMS.txt'))) {
      report?.({codes:[...codes,'INCOMPLETE_RELEASE'],recovered:false});
      throw new UpdateCheckError('metadata','INCOMPLETE_RELEASE');
    }
    if(codes.length) report?.({codes,recovered:true});
    return {latest,available,asset};
  }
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

export async function downloadRelease(current:string, requested:string, downloads:string, report?:(trace:CheckTrace)=>void) {
  // Resolve again in the main process. The renderer cannot supply a URL or path.
  const {latest,available,asset}=await inspectRelease(current,process.platform,process.arch,!process.env.APPIMAGE,report);
  const maxBytes = 600*1024*1024;
  const knownSize = asset?.size !== undefined;
  if(!available || requested!==latest || !asset ||
     (knownSize && (!Number.isSafeInteger(asset.size) || asset.size!<1 || asset.size!>maxBytes))) throw Error('Invalid update');
  const limitBytes = knownSize ? asset.size! : maxBytes;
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
          if(bytes>limitBytes) throw Error('Size mismatch');
          hash.update(chunk);
          await f.writeFile(chunk);
        }
      } finally { await f.close(); }
      if((knownSize && bytes!==asset.size) || bytes<1 || hash.digest('hex')!==expected) throw Error('Integrity failure');
      await rename(tmp,dest);
      return {file:dest,version:latest,digest:expected} satisfies VerifiedDownload;
    } catch(e) {
      await rm(folder,{force:true,recursive:true});
      throw e;
    }
  } finally { clearTimeout(idle); }
}
