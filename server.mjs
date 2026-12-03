import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPositionReader, RpcUnavailableError } from './src/chain.mjs';
import { calculateRisk, parsePriceToCents, ValidationError } from './src/risk.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const INDEX_HTML_PATH = path.join(__dirname, 'index.html');
const MAX_BODY_BYTES = 16 * 1024;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new ValidationError('Request body is too large.', 'BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          reject(new ValidationError('JSON body must be an object.', 'INVALID_JSON'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(new ValidationError('Request body must be valid JSON.', 'INVALID_JSON'));
      }
    });

    req.on('error', () => {
      reject(new ValidationError('Failed to read request body.', 'INVALID_BODY'));
    });
  });
}

function hasExplicitPositionParams(source) {
  return (
    source.collateralQuantity !== undefined ||
    source.debtCents !== undefined ||
    source.thresholdPercent !== undefined
  );
}

/**
 * Listen on the loopback interface unless HOST explicitly says otherwise, so the
 * unauthenticated API is not reachable from other machines on the network.
 */
export function startServer(server, { port = 3000, host = '127.0.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve(server.address());
    });
  });
}

/**
 * Create the HTTP server for the Borrowing Risk Dashboard.
 * Accepts an injectable readPosition dependency to simplify testing.
 */
export function createAppServer({ readPosition } = {}) {
  const positionReader =
    readPosition ??
    createPositionReader({
      rpcUrl: process.env.RPC_URL || 'http://127.0.0.1:8545',
      contractAddress: process.env.CONTRACT_ADDRESS,
      expectedChainId: Number(process.env.CHAIN_ID || 31337),
      networkName: process.env.NETWORK_NAME || 'Anvil Local'
    });

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const { pathname } = url;

      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        try {
          const html = await readFile(INDEX_HTML_PATH, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
          });
          res.end(html);
        } catch {
          sendJson(res, 500, {
            error: 'INDEX_UNAVAILABLE',
            message: 'Dashboard frontend file could not be loaded.'
          });
        }
        return;
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { status: 'ok' });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/position') {
        const snapshot = await positionReader();
        sendJson(res, 200, snapshot);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/risk') {
        const rawPrice = url.searchParams.get('price');
        // Validate scenario price before touching RPC
        const priceCents = parsePriceToCents(rawPrice);

        const querySnapshot = {
          collateralQuantity: url.searchParams.get('collateralQuantity') ?? undefined,
          debtCents: url.searchParams.get('debtCents') ?? undefined,
          thresholdPercent: url.searchParams.get('thresholdPercent') ?? undefined
        };

        let position;
        if (hasExplicitPositionParams(querySnapshot)) {
          position = {
            block: url.searchParams.get('block') ?? null,
            collateralQuantity: querySnapshot.collateralQuantity,
            debtCents: querySnapshot.debtCents,
            thresholdPercent: querySnapshot.thresholdPercent
          };
        } else {
          position = await positionReader();
        }

        const risk = calculateRisk({
          collateralQuantity: position.collateralQuantity,
          debtCents: position.debtCents,
          thresholdPercent: position.thresholdPercent,
          scenarioPriceCents: priceCents
        });

        sendJson(res, 200, { position, risk });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/risk') {
        const body = await readJsonBody(req);
        const rawPrice = body.price ?? body.scenarioPrice;
        // Validate scenario price before touching RPC
        const priceCents = parsePriceToCents(rawPrice);

        let position;
        if (hasExplicitPositionParams(body)) {
          position = {
            network: body.network ?? null,
            chainId: body.chainId ?? null,
            address: body.address ?? null,
            block: body.block !== undefined && body.block !== null ? String(body.block) : null,
            collateralQuantity: body.collateralQuantity,
            debtCents: body.debtCents,
            thresholdPercent: body.thresholdPercent
          };
        } else {
          position = await positionReader();
        }

        const risk = calculateRisk({
          collateralQuantity: position.collateralQuantity,
          debtCents: position.debtCents,
          thresholdPercent: position.thresholdPercent,
          scenarioPriceCents: priceCents
        });

        sendJson(res, 200, { position, risk });
        return;
      }

      sendJson(res, 404, {
        error: 'NOT_FOUND',
        message: 'Route not found.'
      });
    } catch (error) {
      if (error instanceof ValidationError) {
        sendJson(res, error.statusCode, {
          error: error.code,
          message: error.message
        });
        return;
      }

      if (error instanceof RpcUnavailableError) {
        sendJson(res, error.statusCode, {
          error: error.code,
          message: error.message
        });
        return;
      }

      sendJson(res, 500, {
        error: 'INTERNAL_ERROR',
        message: 'An unexpected server error occurred.'
      });
    }
  });
}

const isMainModule =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const port = Number(process.env.PORT || 3000);
  const { address } = await startServer(createAppServer(), {
    port,
    host: process.env.HOST || undefined
  });
  console.log(`Borrowing Risk Dashboard server listening on http://${address}:${port}`);
}
