import './styles.css';
import { generate, type Key } from './css/css';
import { assess } from './verify/verify';
import { extrapolate } from './attack/rate';
import type { Search } from './attack/divide';
import { followStrip } from './strip';
import { mountDvdScrambleChallenge } from './student-challenge';

const root=document.querySelector<HTMLElement>('#exhibit')!;
const hex=(n:number,width=2)=>n.toString(16).padStart(width,'0').toUpperCase();
const secret=():Key=>{const bytes=crypto.getRandomValues(new Uint8Array(5));return {s1:bytes[0]|bytes[1]<<8,s2:bytes[2]|bytes[3]<<8|bytes[4]<<16}};
let key=secret(), stepKey=secret(), order=false, step=0, worker:Worker|null=null, profileWorker:Worker|null=null, runId=0, profileRun=0, current:Search|null=null, lastInputs='6|';
root.innerHTML=`
<section aria-labelledby="intro"><h2 id="intro">A small register gives the other away</h2><p>DVD's Content Scrambling System used a 40-bit key. A trillion possible keys sounds daunting, but the book's generator has two registers that add their bytes. If you guess the 16-bit register, subtraction determines the other 24 bits. Try the real bit arithmetic below.</p><p class="warn card"><strong>Scope:</strong> This is Boneh and Shoup's CSS teaching variant. It does not process DVDs, sector substitution, player authentication, or the deployed key hierarchy. No published test vector exists for this book variant; independent implementations are compared in the tests.</p></section>
<nav class="exhibit-strip" aria-label="Exhibits"><ol role="list"><li><a class="exhibit-strip-item" href="#exhibit-1"><span class="exhibit-strip-num" aria-hidden="true">01</span> Watch two registers</a></li><li><a class="exhibit-strip-item" href="#exhibit-2"><span class="exhibit-strip-num" aria-hidden="true">02</span> Recover the 40-bit key</a></li><li><a class="exhibit-strip-item" href="#exhibit-3"><span class="exhibit-strip-num" aria-hidden="true">03</span> Why the subtraction works</a></li><li><a class="exhibit-strip-item" href="#exhibit-4"><span class="exhibit-strip-num" aria-hidden="true">04</span> Compare the work</a></li><li><a class="exhibit-strip-item" href="#challenge"><span class="exhibit-strip-num" aria-hidden="true">05</span> Challenge</a></li></ol></nav>
<section id="exhibit-1" aria-labelledby="registers"><h2 id="registers">1 · Watch two registers</h2><p>The left register has 17 cells and taps 14, 0; the right has 25 and taps 12, 4, 3, 0. The top bit of each starting register is forced to 1. Each clock outputs its low bit, XORs the tapped bits into the top, and shifts right. Eight clocks make one byte, low bit first.</p><button id="clock">Clock eight times</button><button id="step-reset">New sample key</button><output id="step-out" aria-live="polite"></output></section>
<section id="exhibit-2" aria-labelledby="break"><h2 id="break">2 · Recover the 40-bit key</h2><p>The generated key stays hidden. Only the first known bytes go to the attacker. Its 65,536 guesses derive the other register through subtraction modulo 2²⁴ and check the remaining bytes. Only a unique public candidate is checked against the private continuation. Private bytes never select a candidate.</p><label for="known-count">Known keystream bytes: <strong id="known-value">6</strong></label><input id="known-count" type="range" min="3" max="8" value="6"><details><summary>Supply public bytes by hand</summary><label for="manual-bytes">Known bytes in hexadecimal (3–64 bytes; blank uses the generated sample)</label><textarea id="manual-bytes" rows="3" placeholder="E5 1C 5B …"></textarea><p>Manual samples have no private continuation. A matching candidate is not labelled a recovered secret.</p></details><p>Observed: <span id="observed" class="mono"></span></p><button id="break-button">Break this sample</button><button id="new-key">Generate another secret key</button><button id="cancel" disabled>Cancel search</button><p><label for="search-progress">Search progress</label><progress id="search-progress" max="65536" value="0"></progress> <span id="tested-count">0</span> candidates tried.</p><output id="attack-out" aria-live="polite">Ready. No key has been recovered.</output></section>
<section id="exhibit-3" aria-labelledby="mechanism"><h2 id="mechanism">3 · Why the subtraction works</h2><p>For the first three bytes, the carried byte addition is one integer addition modulo 2²⁴. Read the little-endian triple as a number: <code>Y = (Z − X) mod 2²⁴</code>. The first 24 bits from the big register are its seed bits. For three observed bytes, every small-register guess determines some large-register seed: 65,536 survivors, not a unique break. Each extra known byte rejects most guesses.</p><div id="subtraction" class="output mono" aria-live="polite"></div><button id="profile">Count survivors for eight fresh keys</button><button id="profile-cancel" disabled>Cancel counts</button><output id="profile-out" aria-live="polite">No survivor histogram yet.</output></section>
<section id="exhibit-4" aria-labelledby="cost"><h2 id="cost">4 · Compare the work</h2><div id="rate" class="output" aria-live="polite">Run the search to measure this browser's candidate rate.</div><p>The time estimate assumes each full-key trial costs as much as one candidate in this experiment. The page measures only the latter. The ratio compares candidate counts. This exhibit enumerates all 2¹⁶ guesses to measure ambiguity. The book’s expected 2¹⁵ figure describes stopping when an external check recognises the true key. The exhaustive count here is measured, not an early-stop estimate.</p></section>
<section aria-labelledby="real"><h2 id="real">What this does and does not show</h2><p>According to Boneh and Shoup's textbook, the deployed CSS generator inserted its forced bits at different positions and discarded early output bytes. Those changes do not remove the guess-and-determine weakness in the historical analyses, but this page implements the book variant only. The byte adder propagates carry from the full x+y+incoming-carry sum. The printed book pseudocode omits that incoming carry when updating it; that contradicts its own 24-bit subtraction identity. This lab retains the consistent full-carry rule. It uses session-only keys from <code>crypto.getRandomValues</code>. Not production crypto — a teaching demo.</p><details><summary>Sources and related labs</summary><ul><li><a href="https://toc.cryptobook.us/">Boneh &amp; Shoup, A Graduate Course in Applied Cryptography, v0.6 §3.8</a></li><li><a href="https://github.com/systemslibrarian/crypto-lab-lfsr-forge">LFSR Forge</a> — a statistical attack on a different combiner</li><li><a href="https://github.com/systemslibrarian/crypto-lab-export-grade">Export Grade</a> — another short-key system</li><li><a href="https://github.com/systemslibrarian/crypto-lab-air-stream">Air Stream</a> — LFSR-based designs in deployment</li><li><a href="https://github.com/systemslibrarian/crypto-lab-wep-crack">WEP Crack</a> — the following RC4 case study</li></ul></details></section>`;

followStrip();

const challenge = document.getElementById('challenge');
if (challenge) {
  mountDvdScrambleChallenge(challenge);

  // Earlier Challenge links in the Crypto Lab catalog used these two names.
  const openOldLinks = (): void => {
    if (location.hash !== '#student-adversary' && location.hash !== '#attack-challenge') return;
    history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
    challenge.scrollIntoView({ block: 'start' });
  };
  openOldLinks();
  addEventListener('hashchange', openOldLinks);
}

const value=(id:string)=>document.getElementById(id)!;
const manual=()=>(value('manual-bytes') as HTMLTextAreaElement).value.trim();
const known=()=>{
 const input=manual();if(!input)return generate(key,Number((value('known-count') as HTMLInputElement).value),order).map(f=>f.z);
 const tokens=input.split(/\s+/);if(tokens.some(t=>! /^[0-9a-fA-F]{2}$/.test(t)))throw Error('Use two hexadecimal digits per byte, separated by spaces');
 return tokens.map(t=>parseInt(t,16));
};
function progress(tested:number){(value('search-progress') as HTMLProgressElement).value=tested;value('tested-count').textContent=tested.toLocaleString()}

function showStep(){
 const frames=generate(stepKey,step+1,order), f=frames[step];
 value('step-out').textContent=`Byte ${step+1}: ${hex(f.register1,5)} [taps 14,0] → x = ${hex(f.x)}; ${hex(f.register2,7)} [taps 12,4,3,0] → y = ${hex(f.y)}\n${f.x} + ${f.y} + carry ${f.carryIn} = ${f.z} (mod 256); carry to next byte = ${f.carryOut}.`;
}
function retire(){
 runId++;profileRun++;worker?.terminate();worker=null;profileWorker?.terminate();profileWorker=null;current=null;
 (value('break-button') as HTMLButtonElement).disabled=false;
 (value('cancel') as HTMLButtonElement).disabled=true;
 progress(0);value('attack-out').textContent='Retired: inputs changed. Run a new search.';
 value('attack-out').className='';value('rate').textContent='Run the search to measure this browser’s candidate rate.';
 (value('profile') as HTMLButtonElement).disabled=false;(value('profile-cancel') as HTMLButtonElement).disabled=true;
 value('profile-out').textContent='Retired: inputs changed. Count again.';
}
function update(){
 value('known-value').textContent=(value('known-count') as HTMLInputElement).value;
 try{value('observed').textContent=known().map(x=>hex(x)).join(' ')}catch{value('observed').textContent='Invalid hexadecimal input'}
 const f=generate(stepKey,3,order);
 const x=f[0].x|(f[1].x<<8)|(f[2].x<<16);
 const z=f[0].z|(f[1].z<<8)|(f[2].z<<16);
 value('subtraction').textContent=`Observed Z = 0x${hex(z,6)}; for the current sample's small register, X = 0x${hex(x,6)}.\n(0x${hex(z,6)} − 0x${hex(x,6)}) mod 2²⁴ = 0x${hex((z-x)&0xffffff,6)} = the other seed.`;
}
value('clock').addEventListener('click',()=>{showStep();step=(step+1)%16});
value('step-reset').addEventListener('click',()=>{stepKey=secret();step=0;value('step-out').textContent='New in-memory demonstration key loaded.';update()});
function inputChanged(){const signature=(value('known-count') as HTMLInputElement).value+'|'+manual();if(signature===lastInputs)return;lastInputs=signature;retire();update()}
value('known-count').addEventListener('input',inputChanged);value('manual-bytes').addEventListener('input',inputChanged);
value('new-key').addEventListener('click',()=>{key=secret();step=0;retire();update()});
value('cancel').addEventListener('click',()=>{runId++;worker?.terminate();worker=null;(value('cancel') as HTMLButtonElement).disabled=true;(value('break-button') as HTMLButtonElement).disabled=false;value('attack-out').className='warn';value('attack-out').textContent='Cancelled: '+value('tested-count').textContent+' candidates tried. Partial counts are not a recovered key.'});
value('profile-cancel').addEventListener('click',()=>{profileRun++;profileWorker?.terminate();profileWorker=null;(value('profile') as HTMLButtonElement).disabled=false;(value('profile-cancel') as HTMLButtonElement).disabled=true;value('profile-out').textContent='Cancelled: partial counts are not a histogram.'});
value('profile').addEventListener('click',()=>{
 const id=++profileRun;
 const samples=Array.from({length:8},()=>generate(secret(),8).map(f=>f.z));
 (value('profile') as HTMLButtonElement).disabled=true;(value('profile-cancel') as HTMLButtonElement).disabled=false;
 value('profile-out').textContent='Counting actual survivors for eight independent keys…';
 profileWorker=new Worker(new URL('./attack/profile.worker.ts',import.meta.url),{type:'module'});
 profileWorker.onmessage=(event:MessageEvent<{progress?:number;counts?:number[][];error?:string}>)=>{
  if(id!==profileRun)return;
  if(event.data.progress){value('profile-out').textContent=`Completed ${event.data.progress} / 8 samples…`;return}
  profileWorker?.terminate();profileWorker=null;
  (value('profile') as HTMLButtonElement).disabled=false;(value('profile-cancel') as HTMLButtonElement).disabled=true;
  if(event.data.error){value('profile-out').textContent=`Count failed: ${event.data.error}`;return}
  const rows=event.data.counts!;value('profile-out').dataset.samples=JSON.stringify(samples);value('profile-out').dataset.counts=JSON.stringify(rows);
  value('profile-out').textContent='Actual surviving 16-bit guesses (eight independent secret keys):\n'+
    Array.from({length:6},(_,i)=>`k=${i+3}: ${rows.map(r=>r[i].toLocaleString()).join(' · ')} | mean ${(rows.reduce((sum,r)=>sum+r[i],0)/8).toFixed(1)}`).join('\n');
 };
 profileWorker.onerror=()=>{if(id===profileRun){value('profile-out').textContent='Worker failed; no counts claimed.';(value('profile') as HTMLButtonElement).disabled=false;(value('profile-cancel') as HTMLButtonElement).disabled=true}};
 profileWorker.postMessage({publicSamples:samples});
});
value('break-button').addEventListener('click',()=>{
 let observations:number[];try{observations=known();if(observations.length<3||observations.length>64)throw Error('Supply 3 to 64 known output bytes')}catch(e){value('attack-out').className='warn';value('attack-out').textContent='Search refused: '+String(e);return}
 const id=++runId, continuation=manual()?null:generate(key,observations.length+32,order).slice(observations.length).map(f=>f.z), start=performance.now();progress(0);
 current=null;(value('break-button') as HTMLButtonElement).disabled=true;(value('cancel') as HTMLButtonElement).disabled=false;
 value('attack-out').textContent='Searching 65,536 first-register states…';
 worker=new Worker(new URL('./attack/search.worker.ts',import.meta.url),{type:'module'});
 worker.onmessage=(event:MessageEvent<{progress?:number;answer?:Search;error?:string}>)=>{
  if (id!==runId)return;
  if(event.data.progress!==undefined){progress(event.data.progress);value('attack-out').textContent=`Tried ${event.data.progress.toLocaleString()} / 65,536 candidates.`;return}
  (value('break-button') as HTMLButtonElement).disabled=false;(value('cancel') as HTMLButtonElement).disabled=true;
  worker?.terminate();worker=null;
  if(event.data.error){value('attack-out').textContent=`Search refused: ${event.data.error}`;return}
  current=event.data.answer!;
  progress(current.tested);
  const elapsed=Math.max(1,performance.now()-start), result=assess(current.candidates,observations,continuation,order);
  if(result.kind==='recovered'){
    const found=result.key, predicted=generate(found,observations.length+32,order).slice(observations.length).map(f=>f.z);
    value('attack-out').className='alarm';
    value('attack-out').textContent=`⚠ 40-BIT KEY — 16-BIT WORK\n${current.tested.toLocaleString()} tried; ${current.candidates.length} survived the known bytes; the unique public candidate passed the next 32 private bytes.\nRecovered key: s₁=0x${hex(found.s1,4)}, s₂=0x${hex(found.s2,6)}.\nPredicted next 32: ${predicted.map(x=>hex(x)).join(' ')}\nIndependent generator: ${continuation!.map(x=>hex(x)).join(' ')}.`;
  }else{
    value('attack-out').className='warn';
    const lead=result.kind==='none'?'Zero survivors — no key produces these known bytes.':result.kind==='mismatch'?'Verification failed — the unique public candidate does not match the private continuation.':result.kind==='candidate'?'One public candidate — no private continuation was supplied.':`Undetermined — ${current.candidates.length.toLocaleString()} candidates agree with ${observations.length} public bytes.`;
    value('attack-out').textContent=`${lead} No recovered key is claimed. ${current.tested.toLocaleString()} tried.`;
  }
  const rate=extrapolate(current.tested,elapsed);
  value('rate').textContent=`Measured ${current.tested.toLocaleString()} candidates in ${elapsed.toFixed(1)} ms (${rate.perSecond.toFixed(0)} candidates/s). Brute-force 2⁴⁰ at this measured rate: ${(rate.bruteSeconds/86400).toFixed(3)} days (extrapolated, not run). Candidate-count ratio: ${rate.factor.toLocaleString()}×. The runtime speedup was not measured.`;
 };
 worker.onerror=()=>{if(id===runId){value('attack-out').textContent='Worker failed; no key claimed.';(value('break-button') as HTMLButtonElement).disabled=false;(value('cancel') as HTMLButtonElement).disabled=true}};
 worker.postMessage({bytes:observations,msbFirst:order});
});
update();
