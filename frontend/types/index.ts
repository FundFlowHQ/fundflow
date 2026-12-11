export interface GrantPool {
  id: number;
  creator: string;
  name: string;
  description: string;
  // Stroops. Numbers normally; strings only for i128 amounts beyond
  // Number.MAX_SAFE_INTEGER (coerce with Number() before arithmetic).
  total_amount: number | string;
  remaining_amount: number | string;
  token: string;
  deadline: number;
  is_active: boolean;
}

export interface Application {
  id: number;
  pool_id: number;
  applicant: string;
  proposal: string;
  votes: number;
  is_approved: boolean;
  amount_requested: number | string;
  ipfs_hash?: string;
}

export interface LeaderboardEntry {
  address: string;
  totalReceived: number;
  grantCount: number;
}

export interface WalletState {
  address: string | null;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
}
export interface ContributorProfile {
  address: string;
  name: string;
  github: string;
  bio: string;
  updatedAt: string;
}

export interface ApplicationComment {
  id: number;
  appId: number;
  author: string;
  body: string;
  createdAt: string;
}
