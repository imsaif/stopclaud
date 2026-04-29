// USD per 1M tokens. Edit these as Anthropic pricing changes.
// Cache write 5m = 1.25× input, cache write 1h = 2× input, cache read = 0.1× input.
export type ModelPricing = {
  input: number;
  output: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
};

const opus: ModelPricing = {
  input: 15,
  output: 75,
  cacheWrite5m: 18.75,
  cacheWrite1h: 30,
  cacheRead: 1.5,
};

const sonnet: ModelPricing = {
  input: 3,
  output: 15,
  cacheWrite5m: 3.75,
  cacheWrite1h: 6,
  cacheRead: 0.3,
};

const haiku: ModelPricing = {
  input: 1,
  output: 5,
  cacheWrite5m: 1.25,
  cacheWrite1h: 2,
  cacheRead: 0.1,
};

export function pricingFor(model: string): ModelPricing {
  const m = model.toLowerCase();
  if (m.includes("opus")) return opus;
  if (m.includes("haiku")) return haiku;
  return sonnet;
}

export type Usage = {
  input_tokens?: number;
  output_tokens?: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  cache_creation?: {
    ephemeral_5m_input_tokens?: number;
    ephemeral_1h_input_tokens?: number;
  };
};

export function costUSD(model: string, u: Usage): number {
  const p = pricingFor(model);
  const eph5 = u.cache_creation?.ephemeral_5m_input_tokens ?? 0;
  const eph1h = u.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  // Fall back to top-level cache_creation_input_tokens when ephemeral split missing.
  const cacheWriteFallback =
    eph5 + eph1h === 0 ? u.cache_creation_input_tokens ?? 0 : 0;
  const inputT = u.input_tokens ?? 0;
  const outputT = u.output_tokens ?? 0;
  const cacheReadT = u.cache_read_input_tokens ?? 0;

  return (
    (inputT * p.input +
      outputT * p.output +
      eph5 * p.cacheWrite5m +
      eph1h * p.cacheWrite1h +
      cacheWriteFallback * p.cacheWrite5m +
      cacheReadT * p.cacheRead) /
    1_000_000
  );
}
