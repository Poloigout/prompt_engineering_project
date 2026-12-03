# Partie 1 - Smart contract et environnement blockchain

Branche : `feat/contract-position`

## Contenu
- `contracts/BorrowingPosition.sol` : contrat Solidity 0.8.24
- `test/BorrowingPosition.t.sol` : tests Foundry (7 tests)
- `abi/BorrowingPosition.json` : ABI pour le backend (viem)
- `scripts/deploy-local.sh` : deploiement des deux positions sur Anvil

## Contrat
Constructeur `(collateralQuantity, debtCents, thresholdPercent)` :
- revert `InvalidCollateralQuantity()` si `collateralQuantity == 0`
- revert `InvalidThresholdPercent()` si `thresholdPercent == 0` ou `> 100`
- la dette peut etre 0

Lecture : `position() external view returns (uint256, uint256, uint256)`
retourne `(collateralQuantity, debtCents, thresholdPercent)`.

## Positions de reference
| Usage | Arguments | Resultat de position() |
|---|---|---|
| Principal | 2, 120000, 80 | 2, 120000, 80 |
| Recuperation (dette nulle) | 2, 0, 80 | 2, 0, 80 |
| Verification 7 tokens | 7, 280000, 80 | 7, 280000, 80 |

## Lecture de verification
    cast call <ADRESSE> "position()(uint256,uint256,uint256)" --rpc-url http://127.0.0.1:8545

## Adresses de deploiement local (Anvil, chain ID 31337)
- Contrat principal (2, 120000, 80) : 0x5FbDB2315678afecb367f032d93F642f64180aa3
- Contrat de recuperation (2, 0, 80) : 0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512
