/**
 * Competitor-inspired funding features (Gitcoin/Giveth/Drips/Optimism):
 * contributions, recurring pledges, impact updates, retro nominations,
 * dependency splits.
 *
 * Honest scope: persisted to Postgres when DATABASE_URL is set
 * (services/storage); otherwise in-memory and reset on restart. There is
 * also no wallet-signature auth, so the API trusts the address sent;
 * the UI only acts for the connected wallet. Quadratic matching is an
 * ESTIMATE computed from recorded contributions — no matching fund is
 * held or paid out by this code. Recurring support is a pledge/
 * reminder, not an automatic payment. Splits are configuration only;
 * on-chain enforcement needs contract work.
 */
import { isValidAddress } from './community';
import { persistStore, registerStore } from './storage';

export interface Contribution { id:number; poolId:number; donor:string; amountXlm:number; txHash:string|null; createdAt:string }
export interface Pledge { id:number; poolId:number; supporter:string; amountXlm:number; cadence:'weekly'|'monthly'; note:string; createdAt:string }
export interface ImpactUpdate { id:number; appId:number; author:string; title:string; body:string; createdAt:string }
export interface RetroNomination { id:number; nominator:string; title:string; description:string; link:string; beneficiary:string; createdAt:string }
export interface SplitEntry { address:string; label:string; percent:number }
export interface SplitConfig { poolId:number; owner:string; entries:SplitEntry[]; updatedAt:string }

const contributions: Contribution[] = [];
const pledges: Pledge[] = [];
const updatesByApp = new Map<number, ImpactUpdate[]>();
const retro: RetroNomination[] = [];
const splitsByPool = new Map<number, SplitConfig>();
let nextId = 1;

registerStore('funding', (snapshot) => {
  const s = snapshot as any;
  const load = (arr: unknown, target: any[]) => {
    // Merge by id so re-hydrating never duplicates records.
    if (!Array.isArray(arr)) return;
    const seen = new Set(target.map((x) => x?.id));
    for (const item of arr) {
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      target.push(item);
    }
  };
  load(s?.contributions, contributions);
  load(s?.pledges, pledges);
  load(s?.retro, retro);
  if (Array.isArray(s?.updates)) {
    const seen = new Set(
      Array.from(updatesByApp.values()).flat().map((u) => u.id)
    );
    for (const u of s.updates) {
      if (!u || seen.has(u.id)) continue;
      seen.add(u.id);
      const list = updatesByApp.get(u.appId) ?? [];
      list.push(u);
      updatesByApp.set(u.appId, list);
    }
  }
  if (Array.isArray(s?.splits)) {
    for (const cfg of s.splits) if (cfg?.poolId) splitsByPool.set(cfg.poolId, cfg);
  }
  const maxId = [
    ...contributions,
    ...pledges,
    ...retro,
    ...Array.from(updatesByApp.values()).flat(),
  ].reduce(
    (m, x) => Math.max(m, x.id ?? 0), 0);
  nextId = Math.max(nextId, maxId + 1, Number.isInteger(s?.nextId) ? s.nextId : 1);
});

function persistFunding(): void {
  persistStore('funding', {
    contributions,
    pledges,
    updates: Array.from(updatesByApp.values()).flat(),
    retro,
    splits: Array.from(splitsByPool.values()),
    nextId,
  });
}

const pos = (v:unknown) => typeof v==='number' && Number.isFinite(v) && v>0 && v<=1_000_000;
const str = (v:unknown,max:number) => typeof v==='string' ? v.trim().slice(0,max) : '';

export function listContributions(poolId?:number){ return poolId?contributions.filter(c=>c.poolId===poolId):[...contributions]; }
export function recordContribution(i:{poolId:unknown;donor:unknown;amountXlm:unknown;txHash?:unknown}){
  if(!Number.isInteger(i.poolId)||(i.poolId as number)<=0) return {error:'Valid pool id required'};
  if(!isValidAddress(i.donor)) return {error:'Valid Stellar address required'};
  if(!pos(i.amountXlm)) return {error:'Valid amount required'};
  const c:Contribution={id:nextId++,poolId:i.poolId as number,donor:i.donor,amountXlm:i.amountXlm as number,txHash:str(i.txHash,128)||null,createdAt:new Date().toISOString()};
  contributions.push(c); persistFunding(); return {contribution:c};
}
/** QF estimate: (sum sqrt(contribution))^2 - sum(contribution), per donor aggregated. Estimate only. */
export function quadraticEstimate(poolId:number){
  const byDonor=new Map<string,number>();
  for(const c of contributions.filter(x=>x.poolId===poolId)) byDonor.set(c.donor,(byDonor.get(c.donor)??0)+c.amountXlm);
  const amounts=[...byDonor.values()];
  const total=amounts.reduce((a,b)=>a+b,0);
  const qf=Math.pow(amounts.reduce((a,b)=>a+Math.sqrt(b),0),2);
  return { poolId, distinctBackers:amounts.length, totalContributedXlm:total,
    estimatedMatchingXlm:Math.max(0,qf-total), isEstimate:true,
    note:'Estimate from recorded contributions only. No matching fund is held or guaranteed.' };
}
export function listPledges(poolId?:number){ return poolId?pledges.filter(p=>p.poolId===poolId):[...pledges]; }
export function addPledge(i:{poolId:unknown;supporter:unknown;amountXlm:unknown;cadence:unknown;note?:unknown}){
  if(!Number.isInteger(i.poolId)||(i.poolId as number)<=0) return {error:'Valid pool id required'};
  if(!isValidAddress(i.supporter)) return {error:'Valid Stellar address required'};
  if(!pos(i.amountXlm)) return {error:'Valid amount required'};
  if(i.cadence!=='weekly'&&i.cadence!=='monthly') return {error:'Cadence must be weekly or monthly'};
  const p:Pledge={id:nextId++,poolId:i.poolId as number,supporter:i.supporter,amountXlm:i.amountXlm as number,cadence:i.cadence,note:str(i.note,280),createdAt:new Date().toISOString()};
  pledges.push(p); persistFunding(); return {pledge:p};
}
export function listImpactUpdates(appId:number){ return updatesByApp.get(appId)??[]; }
export function addImpactUpdate(i:{appId:number;author:unknown;title:unknown;body:unknown}){
  if(!Number.isInteger(i.appId)||i.appId<=0) return {error:'Valid application id required'};
  if(!isValidAddress(i.author)) return {error:'Valid Stellar address required'};
  const title=str(i.title,120), body=str(i.body,2000);
  if(!title||!body) return {error:'Title and update are required'};
  const u:ImpactUpdate={id:nextId++,appId:i.appId,author:i.author,title,body,createdAt:new Date().toISOString()};
  const list=updatesByApp.get(i.appId)??[]; list.push(u); updatesByApp.set(i.appId,list); persistFunding();
  return {update:u};
}
export function listRetro(){ return [...retro].reverse(); }
export function addRetro(i:{nominator:unknown;title:unknown;description:unknown;link?:unknown;beneficiary:unknown}){
  const beneficiary=typeof i.beneficiary==='string'?i.beneficiary.trim():i.beneficiary;
  if(!isValidAddress(i.nominator)||!isValidAddress(beneficiary)) return {error:'Valid Stellar addresses required'};
  const title=str(i.title,120), description=str(i.description,1000), link=str(i.link,300);
  if(!title||!description) return {error:'Title and description are required'};
  if(link && !/^https?:\/\//.test(link)) return {error:'Link must start with http:// or https://'};
  const n:RetroNomination={id:nextId++,nominator:i.nominator,title,description,link,beneficiary,createdAt:new Date().toISOString()};
  retro.push(n); persistFunding(); return {nomination:n};
}
export function getSplits(poolId:number){ return splitsByPool.get(poolId)??null; }
export function saveSplits(i:{poolId:unknown;owner:unknown;entries:unknown}){
  if(!Number.isInteger(i.poolId)||(i.poolId as number)<=0) return {error:'Valid pool id required'};
  if(!isValidAddress(i.owner)) return {error:'Valid Stellar address required'};
  if(!Array.isArray(i.entries)||i.entries.length===0||i.entries.length>20) return {error:'1-20 split entries required'};
  const entries:SplitEntry[]=[];
  for(const e of i.entries as any[]){
    if(!isValidAddress(e?.address)) return {error:'Every split entry needs a valid Stellar address'};
    if(typeof e?.percent!=='number'||!(e.percent>0)||e.percent>100) return {error:'Every percent must be between 0 and 100'};
    entries.push({address:e.address,label:str(e.label,60),percent:e.percent});
  }
  const total=entries.reduce((a,e)=>a+e.percent,0);
  if(Math.abs(total-100)>0.001) return {error:`Split percentages must total 100% (currently ${total}%)`};
  const cfg:SplitConfig={poolId:i.poolId as number,owner:i.owner,entries,updatedAt:new Date().toISOString()};
  splitsByPool.set(cfg.poolId,cfg); persistFunding(); return {splits:cfg};
}
