import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import poolsRouter from './routes/pools';
import applicationsRouter from './routes/applications';
import leaderboardRouter from './routes/leaderboard';
import pricesRouter from './routes/prices';
import escrowRouter from './routes/escrow';
import notificationsRouter from './routes/notifications';
import communityRouter from './routes/community';
import fundingRouter from './routes/funding';
import moderationRouter from './routes/moderation';
import passkeyRouter from './routes/passkey';
import authRouter from './routes/auth';
import { initPersistence, storageMode } from './services/storage';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Routes
app.use('/auth', authRouter);
app.use('/pools', poolsRouter);
app.use('/applications', applicationsRouter);
app.use('/leaderboard', leaderboardRouter);
app.use('/prices', pricesRouter);
app.use('/escrow', escrowRouter);
app.use('/notifications', notificationsRouter);
app.use('/community', communityRouter);
app.use('/funding', fundingRouter);
app.use('/moderation', moderationRouter);
app.use('/passkey', passkeyRouter);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), storage: storageMode() });
});

// Load persisted records BEFORE accepting traffic, so early requests
// cannot read empty stores or overwrite the saved snapshot with a
// partial one. No-op without DATABASE_URL; falls back to in-memory on
// any database error (initPersistence never throws, but guard anyway).
async function start(): Promise<void> {
  try {
    await initPersistence();
  } catch (e) {
    console.error('Persistence init failed:', e);
  }
  app.listen(PORT, () => {
    console.log(`FundFlow API listening on port ${PORT}`);
  });
}

void start();

export default app;