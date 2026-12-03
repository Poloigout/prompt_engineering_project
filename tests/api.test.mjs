import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { encodeAbiParameters } from 'viem';
import { createPositionReader } from '../src/chain.mjs';
import { createAppServer, startServer } from '../server.mjs';

const ADDRESS = '0x1111111111111111111111111111111111111111';

async function close(server) {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

/** Minimal JSON-RPC node standing in for Anvil, so that no Foundry install is needed. */
function createMockNode(position) {
  const result = encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint256' }],
    position
  );
  const answers = { eth_chainId: '0x7a69', eth_blockNumber: '0xa', eth_call: result };

  return http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      const { id, method } = JSON.parse(body);
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' });
      res.end(JSON.stringify({ jsonrpc: '2.0', id, result: answers[method] }));
    });
  });
}

/** Run the real API with the real viem reader against a mock node. */
async function withStack(position, run) {
  const node = createMockNode(position);
  const nodeAddress = await startServer(node, { port: 0 });
  const api = createAppServer({
    readPosition: createPositionReader({
      rpcUrl: `http://127.0.0.1:${nodeAddress.port}`,
      contractAddress: ADDRESS,
      timeoutMs: 1000
    })
  });
  const { port } = await startServer(api, { port: 0 });
  const get = async (path, init) => {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
    return { status: response.status, body: await response.json() };
  };

  try {
    await run({ get, node, nodePort: nodeAddress.port });
  } finally {
    await close(api);
    if (node.listening) await close(node);
  }
}

test('API AC1: $750.00 is At boundary and $749.99 is Below threshold on the same block', () =>
  withStack([2n, 120000n, 80n], async ({ get }) => {
    const at = await get('/api/risk?price=750.00');
    const below = await get('/api/risk?price=749.99');
    assert.equal(at.status, 200);
    assert.equal(at.body.risk.status, 'At boundary');
    assert.equal(below.body.risk.status, 'Below threshold');
    assert.equal(below.body.risk.healthFactor, '1.00');
    assert.equal(at.body.position.block, below.body.position.block);
  }));

test('API AC2: 7 tokens / $2,800.00 / 80% is At boundary at $500.00', () =>
  withStack([7n, 280000n, 80n], async ({ get }) => {
    const { body } = await get('/api/risk?price=500.00');
    assert.equal(body.risk.status, 'At boundary');
    assert.equal(body.risk.liquidationPrice, '500.00');
  }));

test('API AC3: zero debt answers No debt', () =>
  withStack([2n, 0n, 80n], async ({ get }) => {
    const { status, body } = await get('/api/risk?price=750.00');
    assert.equal(status, 200);
    assert.equal(body.risk.status, 'No debt');
    assert.equal(body.risk.healthFactor, null);
    assert.equal(body.risk.liquidationPrice, null);
  }));

test('API AC4: a missing or non-positive price is rejected with 400 on GET and POST', () =>
  withStack([2n, 120000n, 80n], async ({ get }) => {
    const responses = [await get('/api/risk')];
    for (const price of ['0', '-1', '0.00', 'abc']) {
      responses.push(await get(`/api/risk?price=${price}`));
      responses.push(await get('/api/risk', { method: 'POST', body: JSON.stringify({ price }) }));
    }
    for (const { status, body } of responses) {
      assert.equal(status, 400);
      assert.equal(body.error, 'INVALID_PRICE');
      assert.equal(body.risk, undefined);
    }
  }));

test('API AC5: a stopped RPC node gives 503, then the same server recovers', () =>
  withStack([2n, 120000n, 80n], async ({ get, node, nodePort }) => {
    assert.equal((await get('/api/position')).status, 200);

    await close(node);
    for (const path of ['/api/position', '/api/risk?price=750.00']) {
      const { status, body } = await get(path);
      assert.equal(status, 503);
      assert.equal(body.error, 'RPC_UNAVAILABLE');
      // The RPC URL (which may embed a provider key) must not leak to the client.
      assert.ok(!JSON.stringify(body).includes(String(nodePort)));
    }

    await startServer(node, { port: nodePort });
    const recovered = await get('/api/position');
    assert.equal(recovered.status, 200);
    assert.equal(recovered.body.debtCents, '120000');
  }));

test('API: malformed and oversized bodies do not crash the server', () =>
  withStack([2n, 120000n, 80n], async ({ get }) => {
    const bad = await get('/api/risk', { method: 'POST', body: '{not json' });
    assert.equal(bad.status, 400);
    await assert.rejects(() => get('/api/risk', { method: 'POST', body: 'x'.repeat(100_000) }));
    assert.equal((await get('/api/health')).status, 200);
  }));

test('SECURITY: the server listens on loopback only by default', async () => {
  const server = createAppServer({ readPosition: async () => ({}) });
  const { address } = await startServer(server, { port: 0 });
  try {
    assert.equal(address, '127.0.0.1');
  } finally {
    await close(server);
  }
});
