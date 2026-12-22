import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  const api = await vite.ssrLoadModule('/src/services/api.ts');
  assert.equal(api.USE_MOCK, true);
  const { COMPATIBILITY_CASES } = await vite.ssrLoadModule('/src/mocks/corridorData.ts');
  const { traceRouteProgress } = await vite.ssrLoadModule('/src/components/routeTelemetry.ts');
  const { lengthKm } = await vite.ssrLoadModule('/src/components/routeScenario.ts');
  const results = COMPATIBILITY_CASES.map(item => api.runCompatibilityCase(item).compatibility);
  assert.deepEqual(results.map(item => item.approved), [true, false, true, false]);
  assert.deepEqual(results[1].codes, ['RULE-01', 'RULE-02']);
  assert.equal(results[2].loadingSequence, 'FIRST_DROP_REAR_LOAD');
  assert.deepEqual(results[3].codes, ['RULE-02']);
  for (const corridorId of ['jeju', 'da-nang']) {
    const c = await api.getCorridorData(corridorId);
    const before = await api.getImpactMetrics(corridorId, 'optimized');
    const order = await api.createOrder({
      corridorId, cargoName: 'Sample', weightKg: 100, pallets: 1, pickup: c.pickupAreas[0],
      packaging: 'Box', temperatureZone: 'chilled', odorClass: 'neutral', doorSensitivity: 'low',
      photo: { url: '3d-pallet-scanner.jpg', alt: 'Test cargo' },
    });
    assert.ok(order.compatibility.approved);
    assert.equal(api.checkCompatibility({ ...order, pallets: 9 }, []).approved, false);
    assert.equal(api.checkCompatibility({ ...order, weightKg: 4001 }, []).approved, false);
    const after = await api.getImpactMetrics(corridorId, 'optimized');
    assert.equal(after.matchedWeightKg, before.matchedWeightKg + 100);
    assert.equal(after.matchedBackhauls, before.matchedBackhauls + 1);
    assert.equal(after.referenceOrderCount, before.referenceOrderCount);
    assert.equal(after.referencePmFreightCo2eKg, before.referencePmFreightCo2eKg);
    assert.equal(after.referencePmFreightCo2eKg, corridorId === 'jeju' ? 4.08 : null);
    console.log(corridorId, after.referenceOrderCount, '/', after.matchedBackhauls, after.referencePmFreightCo2eKg);
    for (const path of [c.outboundPath, c.optimizedReturnPath]) {
      const km = path.slice(1).map((point, i) => lengthKm(path[i], point));
      const total = km.reduce((a, b) => a + b, 0);
      for (let i = 0; i <= 100; i++) {
        const { location, traveled } = traceRouteProgress(path, i / 100);
        assert.ok(location.every(Number.isFinite));
        const traveledKm = traveled.slice(1).reduce((sum, point, j) => sum + lengthKm(traveled[j], point), 0);
        assert.ok(Math.abs(traveledKm - total * i / 100) < 0.001);
      }
    }
  }
  assert.deepEqual(traceRouteProgress([[0,0],[0,0],[0,2]], .5).location, [0,1]);
  console.log('Passed compatibility, reference emissions, capacity and 404 route positions.');
} finally {
  await vite.close();
}
