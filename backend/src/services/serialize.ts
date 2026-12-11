/**
 * JSON-safe conversion for on-chain values.
 *
 * Soroban u64 ids/deadlines and i128 amounts arrive as bigint. Values
 * within Number.MAX_SAFE_INTEGER are serialized as numbers (the shape
 * the frontend types expect: pool/application ids, deadlines, votes,
 * and ordinary amounts); larger values (very large i128 amounts) stay
 * strings so no precision is silently lost, and the frontend coerces
 * those with Number() where it does arithmetic/display.
 */
export function serializeBigInts(obj: unknown): unknown {
  return JSON.parse(
    JSON.stringify(obj, (_key, value) => {
      if (typeof value !== 'bigint') return value;
      const max = BigInt(Number.MAX_SAFE_INTEGER);
      return value <= max && value >= -max ? Number(value) : value.toString();
    })
  );
}

/** Positive integer id from a route/body value, or null when invalid. */
export function positiveIntId(value: unknown): number | null {
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
