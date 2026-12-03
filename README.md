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
- **Git**, **Node.js 24 LTS** (`node --version` >= 22) and **npm**
- **Foundry** (`anvil`, `forge`, `cast`) for the local EVM node, deployment and contract tests
- **Remix IDE** (or `forge` / `cast`) to compile and deploy `BorrowingPosition.sol`

## 4. Installation and Configuration
1. Clone with the `forge-std` submodule, then install the locked dependencies:
   ```bash
   git clone --recurse-submodules https://github.com/Poloigout/prompt_engineering_project.git
   cd prompt_engineering_project
   npm ci
   ```
2. Create your local `.env` file from `.env.example`:
   ```bash
   cp .env.example .env
   ```
3. Edit `.env` and set `CONTRACT_ADDRESS` after deploying the contract on Anvil:
   ```env
   PORT=3000
   HOST=127.0.0.1
   RPC_URL=http://127.0.0.1:8545
   CHAIN_ID=31337
   NETWORK_NAME="Anvil Local"
   CONTRACT_ADDRESS=0xREPLACE_WITH_DEPLOYED_CONTRACT_ADDRESS
   ```
   Never commit `.env`, private keys, or `node_modules/`. The server listens on `127.0.0.1` by default; the API has no authentication, so do not change `HOST` on a shared network.

   The private key used below is the public Anvil test key (account 0). Never use it on a real network.

## 5. Run Locally
1. Start the local EVM node (leave this terminal open):
   ```bash
   anvil --chain-id 31337
   ```
2. In a second terminal, deploy `contracts/BorrowingPosition.sol` to `http://127.0.0.1:8545` (chain ID `31337`) with Foundry:
   - Standard classroom position (`2` tokens, `$1,200.00` debt, `80%` threshold):
     ```bash
     forge create contracts/BorrowingPosition.sol:BorrowingPosition --rpc-url http://127.0.0.1:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 --broadcast --constructor-args 2 120000 80
     ```
   - Zero-debt recovery position (`2` tokens, `$0.00` debt, `80%` threshold, optional):
     ```bash
     forge create contracts/BorrowingPosition.sol:BorrowingPosition --rpc-url http://127.0.0.1:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 --broadcast --constructor-args 2 0 80
     ```
   *(On a fresh Anvil instance using default account 0, the first deployed contract address is `0x5FbDB2315678afecb367f032d93F642f64180aa3`.)*
3. Copy the `Deployed to:` contract address into `.env` (`CONTRACT_ADDRESS`).
4. Start the backend and web interface:
   ```bash
   node --env-file=.env server.mjs
   ```
5. Open `http://127.0.0.1:3000/` in your browser.

### Restarting after closing the terminals
Anvil runs in memory, so stopping it clears deployed contracts. To restart later, you do not need to edit `.env` again (the first deployment on a fresh Anvil instance always reuses the same address):
1. Terminal 1: `anvil --chain-id 31337`
2. Terminal 2: re-run the `forge create ...` command above, then `node --env-file=.env server.mjs`.

## 6. Automated Tests
Run the full Node.js test suite (no running Anvil node required, a mock RPC node is used):
```bash
node --test
```

| File | Scope |
|---|---|
| `tests/risk.test.mjs` | Pure risk engine: acceptance criteria and edge cases |
| `tests/api.test.mjs` | HTTP API with the real viem reader: acceptance criteria, RPC outage and recovery, loopback binding |
| `tests/backend.test.mjs` | Backend unit and integration tests |

Contract tests (Foundry):
```bash
forge test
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

## 8. Security Review and Packaging
- AI-assisted security review: [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md).
- Key prompts for the report: [docs/PROMPTS.md](docs/PROMPTS.md).
- Final archive (PowerShell, from a clean working tree):
  ```powershell
  powershell -File scripts/package.ps1 -GroupName <GroupName> -Report <path-to-report.pdf>
  ```
