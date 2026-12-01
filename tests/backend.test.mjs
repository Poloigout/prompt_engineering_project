import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { encodeAbiParameters } from 'viem';
import { calculateRisk, parsePriceToCents, ValidationError } from '../src/risk.mjs';
import { createPositionReader, RpcUnavailableError } from '../src/chain.mjs';
import { createAppServer } from '../server.mjs';

async function startServer(server) {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return `http://127.0.0.1:${port}`;
}

async function stopServer(server) {
  await new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

test('risk calculation: $750.00 is At boundary and $749.99 is Below threshold despite both rounding to 1.00', () => {
  const atBoundary = calculateRisk({
    collateralQuantity: '2',
    debtCents: '120000',
    thresholdPercent: '80',
    scenarioPrice: '750.00'
  });

  assert.equal(atBoundary.status, 'At boundary');
  assert.equal(atBoundary.healthFactor, '1.00');
  assert.equal(atBoundary.liquidationPrice, '750.00');
  assert.equal(atBoundary.adjustedCollateralValue, '1200.00');

  const below = calculateRisk({
    collateralQuantity: '2',
    debtCents: '120000',
    thresholdPercent: '80',
    scenarioPrice: '749.99'
  });

  assert.equal(below.status, 'Below threshold');
  assert.equal(below.healthFactor, '1.00');
  assert.equal(below.liquidationPrice, '750.00');

  const above = calculateRisk({
    collateralQuantity: '2',
    debtCents: '120000',
    thresholdPercent: '80',
    scenarioPrice: '800.00'
  });

  assert.equal(above.status, 'Above threshold');
  assert.equal(above.healthFactor, '1.07');
  assert.equal(above.liquidationPrice, '750.00');
});

test('risk calculation: 7 tokens, $2,800.00 debt, 80% threshold has exact boundary at $500.00', () => {
  const exact = calculateRisk({
    collateralQuantity: 7,
    debtCents: 280000,
    thresholdPercent: 80,
    scenarioPrice: '500.00'
  });

  assert.equal(exact.status, 'At boundary');
  assert.equal(exact.liquidationPrice, '500.00');
  assert.equal(exact.healthFactor, '1.00');

  const below = calculateRisk({
    collateralQuantity: 7,
    debtCents: 280000,
    thresholdPercent: 80,
    scenarioPrice: '499.99'
  });
  assert.equal(below.status, 'Below threshold');

  const above = calculateRisk({
    collateralQuantity: 7,
    debtCents: 280000,
    thresholdPercent: 80,
    scenarioPrice: '500.01'
  });
  assert.equal(above.status, 'Above threshold');
});

test('risk calculation: zero debt returns No debt with null healthFactor and liquidationPrice', () => {
  const result = calculateRisk({
    collateralQuantity: '2',
    debtCents: '0',
    thresholdPercent: '80',
    scenarioPrice: '750.00'
  });

  assert.equal(result.status, 'No debt');
  assert.equal(result.healthFactor, null);
  assert.equal(result.liquidationPrice, null);
  assert.equal(result.liquidationPriceCents, null);
  assert.equal(result.adjustedCollateralValue, '1200.00');
});

test('validation rejects non-positive or malformed scenario prices and invalid position parameters', () => {
  for (const invalidPrice of ['', '0', '0.00', '-10', '-0.01', 'abc', '750.123', 0, -5, null, undefined]) {
    assert.throws(() => parsePriceToCents(invalidPrice), ValidationError);
  }

  assert.throws(
    () =>
      calculateRisk({
        collateralQuantity: '0',
        debtCents: '120000',
        thresholdPercent: '80',
        scenarioPrice: '750.00'
      }),
    ValidationError
  );

  assert.throws(
    () =>
      calculateRisk({
        collateralQuantity: '2',
        debtCents: '120000',
        thresholdPercent: '101',
        scenarioPrice: '750.00'
      }),
    ValidationError
  );
});

test('HTTP server serves dashboard, /api/position, /api/risk, validation errors, and RPC 503 recovery', async () => {
  let rpcAvailable = true;
  let readCalls = 0;

  const mockSnapshot = {
    network: 'Anvil Local',
    chainId: 31337,
    address: '0x1111111111111111111111111111111111111111',
    block: '42',
    collateralQuantity: '2',
    debtCents: '120000',
    thresholdPercent: '80'
  };

  const server = createAppServer({
    readPosition: async () => {
      readCalls += 1;
      if (!rpcAvailable) {
        throw new RpcUnavailableError('Local EVM node unreachable.');
      }
      return mockSnapshot;
    }
  });

  const baseUrl = await startServer(server);
  try {
    // Root serves HTML
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type') || '', /text\/html/);

    // GET /api/position
    const posRes = await fetch(`${baseUrl}/api/position`);
    assert.equal(posRes.status, 200);
    const posJson = await posRes.json();
    assert.deepEqual(posJson, mockSnapshot);

    // GET /api/risk?price=750.00 vs 749.99
    const risk750 = await (await fetch(`${baseUrl}/api/risk?price=750.00`)).json();
    assert.equal(risk750.risk.status, 'At boundary');
    assert.equal(risk750.risk.healthFactor, '1.00');

    const risk749 = await (await fetch(`${baseUrl}/api/risk?price=749.99`)).json();
    assert.equal(risk749.risk.status, 'Below threshold');
    assert.equal(risk749.risk.healthFactor, '1.00');

    // POST /api/risk with explicit snapshot does not call RPC
    const callsBeforePost = readCalls;
    const postRes = await fetch(`${baseUrl}/api/risk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        price: '500.00',
        block: '42',
        collateralQuantity: '7',
        debtCents: '280000',
        thresholdPercent: '80'
      })
    });
    assert.equal(postRes.status, 200);
    const postJson = await postRes.json();
    assert.equal(postJson.risk.status, 'At boundary');
    assert.equal(readCalls, callsBeforePost);

    // Invalid price returns 400 without calling RPC
    const invalidRes = await fetch(`${baseUrl}/api/risk?price=0`);
    assert.equal(invalidRes.status, 400);
    const invalidJson = await invalidRes.json();
    assert.equal(invalidJson.error, 'INVALID_PRICE');

    // RPC outage returns 503, then recovers cleanly
    rpcAvailable = false;
    const failRes = await fetch(`${baseUrl}/api/position`);
    assert.equal(failRes.status, 503);
    const failJson = await failRes.json();
    assert.equal(failJson.error, 'RPC_UNAVAILABLE');

    rpcAvailable = true;
    const recoverRes = await fetch(`${baseUrl}/api/position`);
    assert.equal(recoverRes.status, 200);
  } finally {
    await stopServer(server);
  }
});

test('viem position reader verifies chainId, reads blockNumber, and pins eth_call to that block', async () => {
  let chainIdHex = '0x7a69'; // 31337
  const observedCallBlockTags = [];

  const encodedPosition = encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint256' }],
    [2n, 120000n, 80n]
  );

  const mockRpcServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const handleSingle = (rpcReq) => {
        if (rpcReq.method === 'eth_chainId') {
          return { jsonrpc: '2.0', id: rpcReq.id, result: chainIdHex };
        }
        if (rpcReq.method === 'eth_blockNumber') {
          return { jsonrpc: '2.0', id: rpcReq.id, result: '0xa' }; // block 10
        }
        if (rpcReq.method === 'eth_call') {
          observedCallBlockTags.push(rpcReq.params[1]);
          return { jsonrpc: '2.0', id: rpcReq.id, result: encodedPosition };
        }
        return {
          jsonrpc: '2.0',
          id: rpcReq.id,
          error: { code: -32601, message: 'Method not found' }
        };
      };

      const response = Array.isArray(payload) ? payload.map(handleSingle) : handleSingle(payload);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(response));
    });
  });

  const rpcUrl = await startServer(mockRpcServer);
  try {
    const readPosition = createPositionReader({
      rpcUrl,
      contractAddress: '0x1111111111111111111111111111111111111111',
      expectedChainId: 31337,
      networkName: 'Anvil Local'
    });

    const snapshot = await readPosition();
    assert.deepEqual(snapshot, {
      network: 'Anvil Local',
      chainId: 31337,
      address: '0x1111111111111111111111111111111111111111',
      block: '10',
      collateralQuantity: '2',
      debtCents: '120000',
      thresholdPercent: '80'
    });
    assert.deepEqual(observedCallBlockTags, ['0xa']);

    // Chain ID mismatch returns RpcUnavailableError (503)
    chainIdHex = '0x1';
    await assert.rejects(() => readPosition(), (err) => {
      assert.ok(err instanceof RpcUnavailableError);
      assert.equal(err.code, 'CHAIN_ID_MISMATCH');
      assert.equal(err.statusCode, 503);
      return true;
    });
  } finally {
    await stopServer(mockRpcServer);
  }
});
