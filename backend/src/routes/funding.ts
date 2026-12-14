import { Router, Request, Response } from 'express';
import { getPool, buildContributeTransaction, txBuildErrorResponse } from '../services/stellar';
import * as f from '../services/funding';
import { addNotification } from '../services/inAppNotifications';
import { requireAuth, actor } from '../services/auth';
const router = Router();
// Funding-feature data is persisted to Postgres when DATABASE_URL is
// set; otherwise in-memory. See services/funding.ts for scope notes.

// POST /funding/pools/:id/contribute { donor, amountXlm }
// The Soroban contract has no contribute/top-up entrypoint, so this
// builds a real classic Stellar payment from donor to the pool
// CREATOR (labelled as such in the UI). It does not increase the
// contract pool balance; contract support is future work.
router.post('/pools/:id/contribute', async (req:Request,res:Response)=>{
  try{
    const poolId=Number(req.params.id); const {donor,amountXlm}=req.body??{};
    if(!donor||typeof amountXlm!=='number'||!(amountXlm>0)) return res.status(400).json({error:'donor and positive amountXlm required'});
    const pool:any=await getPool(poolId);
    if(!pool?.creator) return res.status(404).json({error:'Pool not found'});
    const xdr=await buildContributeTransaction({donor,recipient:pool.creator,amountXlm,poolId});
    res.json({xdr,recipient:pool.creator,note:'Direct payment to pool creator; contract has no top-up entrypoint yet.'});
  }catch(e){ console.error('contribute error:',e); const {status,body}=txBuildErrorResponse(e,'Failed to build contribution transaction'); res.status(status).json(body); }
});
router.get('/contributions',(req,res)=>res.json(f.listContributions(req.query.poolId?Number(req.query.poolId):undefined)));
router.post('/contributions',requireAuth,async(req,res)=>{const r=f.recordContribution({...(req.body??{}),donor:actor(req)}); if('error' in r) return res.status(400).json({error:r.error});
  try{ const pool:any=await getPool(Number(req.body?.poolId));
    if(pool?.creator && pool.creator!==actor(req)) addNotification({address:pool.creator,type:'contribution',
      title:'New contribution to your pool',body:`${req.body?.amountXlm} XLM was contributed to "${pool.name ?? req.body?.poolId}".`,
      link:`/pools/${req.body?.poolId}`});
  }catch{ /* best-effort */ }
  res.status(201).json(r.contribution);});
router.get('/pools/:id/quadratic-estimate',(req,res)=>res.json(f.quadraticEstimate(Number(req.params.id))));
router.get('/pledges',(req,res)=>res.json(f.listPledges(req.query.poolId?Number(req.query.poolId):undefined)));
router.post('/pledges',requireAuth,(req,res)=>{const r=f.addPledge({...(req.body??{}),supporter:actor(req)}); if('error' in r) return res.status(400).json({error:r.error}); res.status(201).json(r.pledge);});
router.get('/impact/:appId',(req,res)=>res.json(f.listImpactUpdates(Number(req.params.appId))));
router.post('/impact/:appId',requireAuth,(req,res)=>{const r=f.addImpactUpdate({appId:Number(req.params.appId),author:actor(req),title:req.body?.title,body:req.body?.body}); if('error' in r) return res.status(400).json({error:r.error}); res.status(201).json(r.update);});
router.get('/retro',(_req,res)=>res.json(f.listRetro()));
router.post('/retro',requireAuth,(req,res)=>{const r=f.addRetro({...(req.body??{}),nominator:actor(req)}); if('error' in r) return res.status(400).json({error:r.error}); res.status(201).json(r.nomination);});
router.get('/pools/:id/splits',(req,res)=>{const s=f.getSplits(Number(req.params.id)); if(!s) return res.status(404).json({error:'No splits configured'}); res.json(s);});
router.post('/pools/:id/splits',requireAuth,(req,res)=>{const r=f.saveSplits({poolId:Number(req.params.id),owner:actor(req),entries:req.body?.entries}); if('error' in r) return res.status(400).json({error:r.error}); res.json(r.splits);});
export default router;
