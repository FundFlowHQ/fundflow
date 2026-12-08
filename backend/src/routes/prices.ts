import { Router, Request, Response } from 'express';
import { getXlmPriceUsd } from '../services/reflector';

const router = Router();

// GET /prices/xlm — latest XLM/USD from the Reflector oracle.
// 503 with priceUsd: null when the oracle cannot be read, so the
// frontend can simply hide USD estimates instead of erroring.
router.get('/xlm', async (req: Request, res: Response) => {
  const price = await getXlmPriceUsd();
  if (!price) {
    return res
      .status(503)
      .json({ asset: 'XLM', priceUsd: null, source: 'Reflector' });
  }
  res.json(price);
});

export default router;
