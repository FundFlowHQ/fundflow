import re

# 1. Patch Smart Contract (lib.rs)
lib_file = "contract/fundflow-contract/src/lib.rs"
with open(lib_file, "r") as f:
    lib_content = f.read()

top_up_code = """    pub fn top_up(
        env: Env,
        contributor: Address,
        pool_id: u64,
        amount: i128,
    ) {
        contributor.require_auth();

        let mut pool: GrantPool = env
            .storage()
            .instance()
            .get(&DataKey::Pool(pool_id))
            .expect("Pool not found");

        assert!(pool.is_active, "Pool is not active");
        assert!(env.ledger().timestamp() < pool.deadline, "Deadline reached");

        let token_client = token::Client::new(&env, &pool.token);
        token_client.transfer(&contributor, &env.current_contract_address(), &amount);

        pool.total_amount += amount;
        pool.remaining_amount += amount;

        env.storage().instance().set(&DataKey::Pool(pool_id), &pool);
    }

    pub fn apply("""

lib_content = lib_content.replace("    pub fn apply(", top_up_code)

test_code = """
    #[test]
    fn test_top_up() {
        let env = Env::default();
        env.mock_all_auths();

        let admin = Address::generate(&env);
        let creator = Address::generate(&env);
        let contributor = Address::generate(&env);

        let (token_client, token_id) = create_mock_token(&env, &admin);
        let client = deploy_contract(&env);

        token_client.mint(&creator, &1000);
        token_client.mint(&contributor, &500);

        let pool_id = client.create_pool(
            &creator,
            &String::from_str(&env, "Pool"),
            &String::from_str(&env, "Desc"),
            &token_id,
            &1000,
            &2000,
        );

        client.top_up(&contributor, &pool_id, &500);

        let pool = client.get_pool(&pool_id);
        assert_eq!(pool.total_amount, 1500);
        assert_eq!(pool.remaining_amount, 1500);
        assert_eq!(token_client.balance(&contributor), 0);
        assert_eq!(token_client.balance(&client.address), 1500);
    }
}"""
lib_content = re.sub(r"\}\s*$", test_code, lib_content)

with open(lib_file, "w") as f:
    f.write(lib_content)
print("[+] Patched lib.rs")


# 2. Patch Backend Transaction Builder (stellar.ts)
stellar_file = "backend/src/services/stellar.ts"
with open(stellar_file, "r") as f:
    stellar = f.read()

old_build = """export async function buildContributeTransaction(params: {
  donor: string; recipient: string; amountXlm: number; poolId: number;
}) {
  const account = await server.getAccount(params.donor);
  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(StellarSdk.Operation.payment({
      destination: params.recipient,
      asset: StellarSdk.Asset.native(),
      amount: params.amountXlm.toFixed(7),
    }))
    .addMemo(StellarSdk.Memo.text(`FundFlow pool #${params.poolId}`.slice(0, 28)))
    .setTimeout(60)
    .build();
  return tx.toXDR();
}"""

new_build = """export async function buildContributeTransaction(params: {
  donor: string; recipient: string; amountXlm: number; poolId: number;
}) {
  const cid = getContractId();
  const contract = new StellarSdk.Contract(cid);
  const account = await server.getAccount(params.donor);
  const amountStroops = BigInt(Math.round(params.amountXlm * 10000000));

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(
      contract.call(
        'top_up',
        StellarSdk.nativeToScVal(params.donor, { type: 'address' }),
        StellarSdk.nativeToScVal(params.poolId, { type: 'u64' }),
        StellarSdk.nativeToScVal(amountStroops, { type: 'i128' })
      )
    )
    .setTimeout(60)
    .build();
  return tx.toXDR();
}"""
stellar = stellar.replace(old_build, new_build)
with open(stellar_file, "w") as f:
    f.write(stellar)
print("[+] Patched stellar.ts")


# 3. Patch Backend Route (funding.ts)
funding_file = "backend/src/routes/funding.ts"
with open(funding_file, "r") as f:
    funding = f.read()

funding = funding.replace(
    "note:'Direct payment to pool creator; contract has no top-up entrypoint yet.'",
    "note:'Top-up transaction built.'"
)
with open(funding_file, "w") as f:
    f.write(funding)
print("[+] Patched funding.ts")


# 4. Patch Frontend UI (PoolFunding.tsx)
pool_funding = "frontend/components/PoolFunding.tsx"
with open(pool_funding, "r") as f:
    pf = f.read()

pf = re.sub(
    r"\*\s*Honest scope: the contract has no top-up entrypoint, so a\n\s*\*\s*contribution is a real direct XLM payment to the pool creator\n\s*\*\s*\(signed in Freighter\) — it does not raise the contract balance\.",
    "* Honest scope: Matching is an estimate from recorded contributions; no matching\n * fund is held.",
    pf,
    flags=re.MULTILINE
)
with open(pool_funding, "w") as f:
    f.write(pf)
print("[+] Patched PoolFunding.tsx")


# 5. Patch README.md
readme = "README.md"
with open(readme, "r") as f:
    rm = f.read()

rm = re.sub(r"Honest limitation: the Soroban contract.*?on-chain pool balance\.", "", rm, flags=re.DOTALL)
with open(readme, "w") as f:
    f.write(rm)
print("[+] Patched README.md")
