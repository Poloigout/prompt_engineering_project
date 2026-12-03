# Borrowing Risk Dashboard (Subject 2 - TD7-TD10)

A read-only DeFi web application that lets a borrower evaluate liquidation risk on a fixed on-chain block snapshot using a hypothetical collateral price.

## 1. Team and Responsibilities
- **Part 1 - Daphnee**: Smart Contract (`contracts/BorrowingPosition.sol`), local Anvil deployment, ABI, and constructor boundary checks.
- **Part 2 - Paul**: HTTP Backend (`server.mjs`), blockchain reader (`src/chain.mjs` with `viem@2`), exact integer risk engine (`src/risk.mjs`), and backend tests.
- **Part 3 - Maxime**: Frontend Dashboard (`index.html`), on-chain vs. scenario separation, interactive price simulator, and liquidation bar chart.
- **Part 4 - Augustin**: Automated acceptance tests (`node --test`), AI-assisted security review, documentation, and final ZIP packaging.

## 2. Architecture
```text
Browser (index.html)  <-- HTTP -->  Node.js API (server.mjs)  <-- JSON-RPC (viem) -->  Local EVM Node (Anvil, chain 31337)
                                                                                            |
                                                                                            v
                                                                                 BorrowingPosition.sol
```

- **Exact status before rounding**: Risk status (`Above threshold`, `At boundary`, `Below threshold`) is computed using exact `BigInt` integer arithmetic in cents (`quantity * priceCents * thresholdPercent` vs `debtCents * 100`) before rounding the displayed health factor to two decimal places.
- **Zero-debt recovery**: When `debt === 0`, the dashboard displays `No debt`, skips division, and leaves the health factor and liquidation boundary price blank.
- **Fixed block snapshot**: Changing the scenario price keeps the collateral quantity, debt, threshold, and source block fixed.

## 3. Prerequisites
- **Node.js 24 LTS** (`node --version` >= 22) and **npm**
- **Foundry** (`anvil` and `cast`) for running the local EVM node
- **Remix IDE** (or `forge` / `cast`) to compile and deploy `BorrowingPosition.sol`

## 4. Installation and Configuration
1. Install dependencies:
   ```bash
   npm install
   ```
2. Create your local `.env` file from `.env.example`:
   ```bash
   cp .env.example .env
   ```
3. Edit `.env` and set `CONTRACT_ADDRESS` after deploying the contract on Anvil:
   ```env
   PORT=3000
   RPC_URL=http://127.0.0.1:8545
   CHAIN_ID=31337
   NETWORK_NAME="Anvil Local"
   CONTRACT_ADDRESS=0xREPLACE_WITH_DEPLOYED_CONTRACT_ADDRESS
   ```
   Never commit `.env`, private keys, or `node_modules/`.

## 5. Run Locally
1. Start the local EVM node (leave this terminal open):
   ```bash
   anvil --chain-id 31337
   ```
2. Deploy `contracts/BorrowingPosition.sol` to `http://127.0.0.1:8545` (chain ID `31337`) using Remix (`Custom - External Http Provider`) or Foundry:
   - Standard classroom position: `collateralQuantity = 2`, `debtCents = 120000` (`$1,200.00`), `thresholdPercent = 80`.
   - Zero-debt recovery position (optional): `collateralQuantity = 2`, `debtCents = 0`, `thresholdPercent = 80`.
3. Copy the deployed contract address into `.env` (`CONTRACT_ADDRESS`).
4. Start the backend and web interface:
   ```bash
   node --env-file=.env server.mjs
   ```
5. Open `http://127.0.0.1:3000/` in your browser.

## 6. Automated Tests
Run the full automated test suite (no running Anvil node required):
```bash
node --test
```

### Key Acceptance Checks Covered
- `$750.00` -> `At boundary` (displayed health factor `1.00`).
- `$749.99` -> `Below threshold` (displayed health factor still rounds to `1.00`).
- `7 tokens`, `$2,800.00` debt, `80%` threshold -> exact boundary at `$500.00`.
- `Debt = $0` -> `No debt` (division skipped, health factor and boundary price blank).
- `Scenario price <= 0` -> rejected (`400 INVALID_PRICE`), previous status cleared.
- Node unavailable -> `503 RPC_UNAVAILABLE` with clear error message and `Retry` action.

## 7. API Endpoints
- `GET /` : Serves the frontend dashboard (`index.html`).
- `GET /api/position` : Reads `chainId`, `blockNumber` (`cacheTime: 0`), and `position()` pinned to that block.
- `GET /api/risk?price=<usd>` : Reads the on-chain position and computes the risk for `<usd>`.
- `POST /api/risk` : Computes the risk for `{ price, block, collateralQuantity, debtCents, thresholdPercent }` on a fixed snapshot without extra RPC calls.
