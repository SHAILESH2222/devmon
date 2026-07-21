const {
  PoolCache,
  buildGraph,
  findCycles,
  getAmountOut,
  rankOpportunities,
  simulateRoute,
} = require('./engine');

describe('deterministic arbitrage engine', () => {
  test('uses the constant-product formula with fees', () => {
    expect(getAmountOut(100, 10000, 2050000, 0.0025)).toBeCloseTo(20246.788286838782, 6);
  });

  test('keeps the newest pool state in the cache', () => {
    const cache = new PoolCache();
    cache.upsert({ address: 'pool-1', dex: 'Raydium', tokenA: 'SOL', tokenB: 'USDC', reserveA: 10, reserveB: 2000, fee: 0.0025, slotUpdated: 10 });
    cache.upsert({ address: 'pool-1', dex: 'Raydium', tokenA: 'SOL', tokenB: 'USDC', reserveA: 9, reserveB: 1800, fee: 0.0025, slotUpdated: 9 });

    expect(cache.values()[0].reserveA).toBe(10);
  });

  test('finds and ranks profitable cycles after execution costs', () => {
    const pools = [
      { address: 'ray-sol-usdc', dex: 'Raydium', tokenA: 'SOL', tokenB: 'USDC', reserveA: 10000, reserveB: 2050000, fee: 0.0025, slotUpdated: 1 },
      { address: 'orca-sol-usdc', dex: 'Orca', tokenA: 'USDC', tokenB: 'SOL', reserveA: 2000000, reserveB: 10300, fee: 0.003, slotUpdated: 1 },
      { address: 'jup-sol-bonk', dex: 'Meteora', tokenA: 'SOL', tokenB: 'BONK', reserveA: 1000, reserveB: 1000000, fee: 0.002, slotUpdated: 1 },
    ];
    const graph = buildGraph(pools);
    const cycles = findCycles(graph, 'SOL', 4);

    expect(cycles.some((cycle) => cycle.map((edge) => edge.dex).join('>') === 'Raydium>Orca')).toBe(true);

    const directRoute = cycles.find((cycle) => cycle.map((edge) => edge.dex).join('>') === 'Raydium>Orca');
    const simulation = simulateRoute(directRoute, 100, { priorityFee: 0.005, computeBudgetFee: 0.001, jitoTip: 0.002 });
    expect(simulation.netProfit).toBeGreaterThan(0.7);

    const opportunities = rankOpportunities({
      graph,
      startToken: 'SOL',
      inputSizes: [0.1, 1, 10, 100],
      costs: { priorityFee: 0.005, computeBudgetFee: 0.001, jitoTip: 0.002 },
      minNetProfit: 0.02,
    });

    expect(opportunities[0].netProfit).toBeGreaterThan(opportunities[opportunities.length - 1].netProfit);
    expect(opportunities[0].hops[0].from).toBe('SOL');
  });
});
