import { spawn, spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';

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

async function main() {
  ensureEnvFile();

  console.log('[dev] Starting Anvil local node on chain 31337...');
  const anvil = spawn('anvil', ['--chain-id', '31337'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32'
  });

  anvil.on('error', (err) => {
    console.error('[dev] Failed to start anvil. Make sure Foundry is installed and on PATH.');
    console.error(err.message);
    process.exit(1);
  });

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
    {
      stdio: 'inherit',
      shell: process.platform === 'win32'
    }
  );

  if (deploy.status !== 0) {
    console.error('[dev] Contract deployment failed.');
    anvil.kill();
    process.exit(deploy.status ?? 1);
  }

  console.log('[dev] Starting backend server on http://127.0.0.1:3000/ ...');
  const server = spawn(process.execPath, ['--env-file=.env', 'server.mjs'], {
    stdio: 'inherit'
  });

  const shutdown = () => {
    console.log('\n[dev] Stopping server and Anvil...');
    server.kill();
    anvil.kill();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  server.on('exit', (code) => {
    anvil.kill();
    process.exit(code ?? 0);
  });
}

main();
