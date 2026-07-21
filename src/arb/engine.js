const DEFAULT_MAX_HOPS = 4;

function normalizePool(pool) {
  const required = ['address', 'dex', 'tokenA', 'tokenB', 'reserveA', 'reserveB'];
  for (const key of required) {
    if (pool[key] === undefined || pool[key] === null || pool[key] === '') {
      throw new Error(`Pool is missing required field: ${key}`);
    }
  }

  const reserveA = Number(pool.reserveA);
  const reserveB = Number(pool.reserveB);
  const fee = Number(pool.fee ?? 0);

  if (!Number.isFinite(reserveA) || reserveA <= 0) {
    throw new Error(`Pool ${pool.address} has an invalid reserveA`);
  }
  if (!Number.isFinite(reserveB) || reserveB <= 0) {
    throw new Error(`Pool ${pool.address} has an invalid reserveB`);
  }
  if (!Number.isFinite(fee) || fee < 0 || fee >= 1) {
    throw new Error(`Pool ${pool.address} has an invalid fee`);
  }

  return {
    ...pool,
    reserveA,
    reserveB,
    fee,
    liquidity: Number(pool.liquidity ?? Math.sqrt(reserveA * reserveB)),
    slotUpdated: Number(pool.slotUpdated ?? 0),
  };
}

class PoolCache {
  constructor() {
    this.pools = new Map();
  }

  upsert(pool) {
    const normalized = normalizePool(pool);
    const previous = this.pools.get(normalized.address);
    if (previous && previous.slotUpdated > normalized.slotUpdated) {
      return previous;
    }
    this.pools.set(normalized.address, normalized);
    return normalized;
  }

  values() {
    return Array.from(this.pools.values());
  }
}

function poolToEdges(pool) {
  return [
    {
      from: pool.tokenA,
      to: pool.tokenB,
      poolAddress: pool.address,
      dex: pool.dex,
      fee: pool.fee,
      reserveIn: pool.reserveA,
      reserveOut: pool.reserveB,
      liquidity: pool.liquidity,
      slotUpdated: pool.slotUpdated,
    },
    {
      from: pool.tokenB,
      to: pool.tokenA,
      poolAddress: pool.address,
      dex: pool.dex,
      fee: pool.fee,
      reserveIn: pool.reserveB,
      reserveOut: pool.reserveA,
      liquidity: pool.liquidity,
      slotUpdated: pool.slotUpdated,
    },
  ];
}

function buildGraph(pools) {
  const graph = new Map();
  for (const pool of pools) {
    for (const edge of poolToEdges(normalizePool(pool))) {
      if (!graph.has(edge.from)) {
        graph.set(edge.from, []);
      }
      graph.get(edge.from).push(edge);
    }
  }
  return graph;
}

function findCycles(graph, startToken, maxHops = DEFAULT_MAX_HOPS) {
  const cycles = [];

  function visit(token, route, visitedTokens) {
    if (route.length >= maxHops) {
      return;
    }

    for (const edge of graph.get(token) ?? []) {
      const nextRoute = [...route, edge];
      if (edge.to === startToken && nextRoute.length >= 2) {
        cycles.push(nextRoute);
        continue;
      }

      if (!visitedTokens.has(edge.to)) {
        visit(edge.to, nextRoute, new Set([...visitedTokens, edge.to]));
      }
    }
  }

  visit(startToken, [], new Set([startToken]));
  return cycles;
}

function getAmountOut(amountIn, reserveIn, reserveOut, fee) {
  if (amountIn <= 0) {
    return 0;
  }
  const amountInWithFee = amountIn * (1 - fee);
  return (reserveOut * amountInWithFee) / (reserveIn + amountInWithFee);
}

function simulateRoute(route, inputAmount, costs = {}) {
  const hops = [];
  let amount = inputAmount;

  for (const edge of route) {
    const outputAmount = getAmountOut(amount, edge.reserveIn, edge.reserveOut, edge.fee);
    hops.push({
      ...edge,
      inputAmount: amount,
      outputAmount,
    });
    amount = outputAmount;
  }

  const totalCosts = Object.values(costs).reduce((sum, value) => sum + Number(value ?? 0), 0);
  return {
    inputAmount,
    outputAmount: amount,
    grossProfit: amount - inputAmount,
    totalCosts,
    netProfit: amount - inputAmount - totalCosts,
    hops,
  };
}

function rankOpportunities({ graph, startToken, inputSizes, costs = {}, maxHops = DEFAULT_MAX_HOPS, minNetProfit = 0 }) {
  const cycles = findCycles(graph, startToken, maxHops);
  const opportunities = [];

  for (const route of cycles) {
    for (const inputAmount of inputSizes) {
      const simulation = simulateRoute(route, inputAmount, costs);
      if (simulation.netProfit > minNetProfit) {
        opportunities.push({ route, ...simulation });
      }
    }
  }

  return opportunities.sort((left, right) => right.netProfit - left.netProfit);
}

module.exports = {
  PoolCache,
  buildGraph,
  findCycles,
  getAmountOut,
  rankOpportunities,
  simulateRoute,
};
