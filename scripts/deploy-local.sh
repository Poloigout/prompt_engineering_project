#!/usr/bin/env bash
# Deploie les deux positions sur Anvil (chain ID 31337).
# Prerequis : "anvil --chain-id 31337" tourne dans un autre terminal.
set -euo pipefail

RPC_URL="${RPC_URL:-http://127.0.0.1:8545}"
# Cle publique de test Anvil (compte 0). Ne jamais utiliser sur un vrai reseau.
PRIVATE_KEY="${PRIVATE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}"

echo "Chain ID : $(cast chain-id --rpc-url "$RPC_URL")"

echo "Deploiement du contrat principal (2, 120000, 80)"
forge create contracts/BorrowingPosition.sol:BorrowingPosition \
  --rpc-url "$RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args 2 120000 80

echo "Deploiement du contrat de recuperation (2, 0, 80)"
forge create contracts/BorrowingPosition.sol:BorrowingPosition \
  --rpc-url "$RPC_URL" --private-key "$PRIVATE_KEY" --broadcast \
  --constructor-args 2 0 80
