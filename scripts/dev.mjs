import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { encodeAbiParameters } from 'viem';

const RPC_URL = 'http://127.0.0.1:8545';
const ANVIL_DEFAULT_PK = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const DEFAULT_ADDRESS = '0x5FbDB2315678afecb367f032d93F642f64180aa3';

function ensureEnvFile() {
  if (existsSync('.env')) return;
  const content = [
    'PORT=3000',
    `RPC_URL=${RPC_URL}`,
    'CHAIN_ID=31337',
    'NETWORK_NAME="Anvil Local"',
    `CONTRACT_ADDRESS=${DEFAULT_ADDRESS}`,
    ''
  ].join('\n');
  writeFileSync('.env', content, 'utf8');
  console.log('[dev] Created .env with default local Anvil configuration.');
}

function hasCommand(cmd) {
  const res = spawnSync(cmd, ['--version'], { stdio: 'ignore' });
  return res.status === 0;
}

async function waitForRpc(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(RPC_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] })
      });
      if (res.ok) return true;
    } catch {
      // Wait and retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function startFallbackRpcServer() {
  const encodedPosition = encodeAbiParameters(
    [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint256' }],
    [2n, 120000n, 80n]
  );

  const rpcServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const handleSingle = (rpcReq) => {
          if (rpcReq.method === 'eth_chainId') {
            return { jsonrpc: '2.0', id: rpcReq.id, result: '0x7a69' };
          }
          if (rpcReq.method === 'eth_blockNumber') {
            return { jsonrpc: '2.0', id: rpcReq.id, result: '0x1' };
          }
          if (rpcReq.method === 'eth_call') {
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
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid JSON-RPC payload' }));
      }
    });
  });

  return new Promise((resolve, reject) => {
    rpcServer.once('error', reject);
    rpcServer.listen(8545, '127.0.0.1', () => resolve(rpcServer));
  });
}

async function main() {
  ensureEnvFile();

  let anvil = null;
  let fallbackRpc = null;

  if (hasCommand('anvil') && hasCommand('forge')) {
    console.log('[dev] Starting Anvil local node on chain 31337...');
    anvil = spawn('anvil', ['--chain-id', '31337'], { stdio: ['ignore', 'pipe', 'pipe'] });

    const ready = await waitForRpc();
    if (!ready) {
      console.error('[dev] Anvil did not respond on http://127.0.0.1:8545 in time.');
      anvil.kill();
      process.exit(1);
    }
    console.log('[dev] Anvil is ready.');

    console.log('[dev] Deploying BorrowingPosition (2 tokens, $1,200.00 debt, 80% threshold)...');
    const deploy = spawnSync(
      'forge',
      [
        'create',
        'contracts/BorrowingPosition.sol:BorrowingPosition',
        '--rpc-url',
        RPC_URL,
        '--private-key',
        ANVIL_DEFAULT_PK,
        '--broadcast',
        '--constructor-args',
        '2',
        '120000',
        '80'
      ],
      { stdio: 'inherit' }
    );

    if (deploy.status !== 0) {
      console.error('[dev] Contract deployment failed.');
      anvil.kill();
      process.exit(deploy.status ?? 1);
    }
  } else {
    console.log('[dev] Foundry (anvil/forge) not found on PATH.');
    console.log('[dev] Starting built-in local JSON-RPC node on http://127.0.0.1:8545 (chain 31337, 2 tokens / $1,200.00 / 80%).');
    fallbackRpc = await startFallbackRpcServer();
  }

  console.log('[dev] Starting backend server on http://127.0.0.1:3000/ ...');
  const server = spawn(process.execPath, ['--env-file=.env', 'server.mjs'], {
    stdio: 'inherit'
  });

  const shutdown = () => {
    console.log('\n[dev] Stopping server and local node...');
    server.kill();
    if (anvil) anvil.kill();
    if (fallbackRpc) fallbackRpc.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('exit', (code) => {
    if (anvil) anvil.kill();
    if (fallbackRpc) fallbackRpc.close();
    process.exit(code ?? 0);
  });
}

main();
