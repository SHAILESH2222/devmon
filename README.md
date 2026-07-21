# Deterministic Solana Arbitrage Engine

This repository now starts with a deterministic arbitrage engine rather than an AI-first workflow. The goal is to create ground truth in simulation: maintain pool state, build a token graph, search bounded cycles, simulate actual swap math, subtract execution costs, and rank only opportunities that clear a safety threshold.

## Architecture

```text
Yellowstone Geyser / pool feeds
          |
          v
   Pool State Cache
          |
          v
 Token Graph Builder
          |
          v
  2-4 Hop Route Search
          |
          v
Swap Simulation + Costs
          |
          v
Opportunity Ranking
          |
          v
Transaction Builder / Jito Bundle
```

## Implemented First Step

The initial JavaScript engine in `src/arb/engine.js` provides the deterministic core that can be fed by a future Yellowstone Geyser listener or any other pool update stream.

### Pool cache

Each pool update is normalized and stored by address. Older slot updates are ignored so late messages cannot roll back newer reserve data. Cached fields include:

- pool address
- DEX identifier
- token pair
- reserves
- fee
- liquidity
- slot updated

### Graph builder

Pools are converted into directed graph edges in both swap directions. Each edge stores the active reserves, fee, liquidity, DEX, and pool address needed for deterministic route simulation.

### Route search

`findCycles` performs bounded DFS from a start token and returns simple cycles with a configurable hop limit. The default maximum is four hops to keep the search space controlled.

### Swap simulation

`getAmountOut` implements the constant-product AMM formula:

```text
amountInWithFee = amountIn * (1 - fee)
amountOut = reserveOut * amountInWithFee / (reserveIn + amountInWithFee)
```

`simulateRoute` applies that formula hop-by-hop, then subtracts configurable execution costs such as priority fee, compute budget fee, and Jito tip.

### Opportunity ranking

`rankOpportunities` tests every route against a list of trade sizes, filters by minimum net profit, and sorts profitable opportunities by descending net profit.

## Example

```js
const { buildGraph, rankOpportunities } = require('./src/arb/engine');

const graph = buildGraph([
  {
    address: 'ray-sol-usdc',
    dex: 'Raydium',
    tokenA: 'SOL',
    tokenB: 'USDC',
    reserveA: 10000,
    reserveB: 2050000,
    fee: 0.0025,
    slotUpdated: 1,
  },
  {
    address: 'orca-sol-usdc',
    dex: 'Orca',
    tokenA: 'USDC',
    tokenB: 'SOL',
    reserveA: 2000000,
    reserveB: 10300,
    fee: 0.003,
    slotUpdated: 1,
  },
]);

const opportunities = rankOpportunities({
  graph,
  startToken: 'SOL',
  inputSizes: [0.1, 0.5, 1, 2, 5, 10, 20],
  costs: { priorityFee: 0.005, computeBudgetFee: 0.001, jitoTip: 0.002 },
  minNetProfit: 0.02,
});
```

## Next Milestones

1. Add Yellowstone Geyser ingestion and DEX-specific pool decoders.
2. Replace static pool fixtures with real-time account updates.
3. Add DEX-specific simulator modules for concentrated liquidity, order books, and non-constant-product curves.
4. Add incremental graph invalidation so only routes affected by changed pools are recomputed.
5. Add transaction construction, pre-send account verification, compute budgeting, and Jito bundle submission.
6. Only after profitable deterministic simulation exists, add AI-assisted trade selection and risk controls.

## Available Scripts

### `npm test -- --watchAll=false`

Runs the deterministic engine unit tests once.

### `npm start`

Runs the React development server if a web UI is added.

### `npm run build`

Builds the React app for production if a web UI is added.
