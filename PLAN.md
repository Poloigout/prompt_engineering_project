# Plan de projet - Sujet 2 : Borrowing Risk Dashboard

## 1. Objectif et perimetre
Construire une application DeFi en lecture seule permettant a un emprunteur d'explorer son risque de liquidation a partir d'une position lue sur un nœud EVM local (Anvil, chain ID `31337`) a un bloc donne.

### User stories et criteres d'acceptation
- **Parcours principal** : En tant qu'emprunteur, je veux saisir un prix hypothetique pour mon collateral afin de voir la valeur ajustee, le health factor, le prix de liquidation et le statut de risque sur un meme snapshot de bloc.
  - *Given* : 2 tokens de collateral, une dette de `$1,200.00` et un seuil de liquidation de `80%`.
  - *When* : Je saisis `$750.00`, puis `$749.99`.
  - *Then* : Le statut affiche `At boundary` pour `$750.00` et `Below threshold` pour `$749.99`, meme si les deux health factors affichent `1.00` apres arrondi.
- **Scenario de recuperation (dette nulle)** :
  - *Given* : Une position avec une dette de `$0`.
  - *When* : Je charge la position et saisis un prix positif.
  - *Then* : L'interface affiche `No debt`, ne fait aucune division par zero, et laisse le health factor et le prix de liquidation vides.
- **Autres verifications** :
  - `7 tokens`, `$2,800.00` de dette, `80%` -> borne exacte a `$500.00`.
  - `Scenario price <= 0` -> message demandant un prix positif et effacement du statut precedent.
  - Nœud RPC indisponible -> message d'erreur clair et bouton `Retry`.

---

## 2. Repartition du travail en 4 parties

### Partie 1 - Membre 1 : Smart Contract & Environnement Blockchain
- **Branche** : `feat/contract-position`
- **Responsabilites** :
  - Ecrire `contracts/BorrowingPosition.sol` (Solidity `0.8.24`) :
    - Constructeur avec `collateralQuantity` (> 0), `debtCents` (>= 0), `thresholdPercent` (1 a 100).
    - Rejet (revert) si `collateralQuantity == 0` ou `thresholdPercent == 0 || thresholdPercent > 100`.
    - Fonction `position() external view returns (uint256, uint256, uint256)`.
  - Documenter le deploiement local sur Anvil (`anvil --chain-id 31337`) pour :
    - Contrat principal : `(2, 120000, 80)`.
    - Contrat de recuperation (dette nulle) : `(2, 0, 80)`.
  - Fournir l'ABI, les commandes de deploiement et les preuves de tests de revert du constructeur.

### Partie 2 - Membre 2 : Backend API & Logique de calcul
- **Branche** : `feat/backend-api`
- **Responsabilites** :
  - Initialiser le projet Node.js 24 LTS (`package.json`, `viem@2`, `.env.example`).
  - Creer un module pur de calcul de risque (`src/risk.mjs`) :
    - Comparaison exacte en entiers (`quantity * priceCents * thresholdPercent` vs `debtCents * 100`).
    - Gestion explicite de `debt === 0` (`No debt`) et `price <= 0` (erreur de validation).
  - Creer le serveur HTTP (`server.mjs`) :
    - `GET /api/position` : verifie le `chainId`, lit `blockNumber` (`cacheTime: 0`) et `position()` sur ce bloc, renvoie les valeurs en chaines decimales.
    - `GET /api/risk?price=...` (ou `POST /api/risk`) : calcule le risque a partir du snapshot ou du prix fourni.
    - Gestion propre des erreurs RPC (HTTP `503`, JSON clair).

### Partie 3 - Membre 3 : Frontend Dashboard
- **Branche** : `feat/frontend-dashboard`
- **Responsabilites** :
  - Construire l'interface web (`index.html`, CSS, JS) sans emoji/smiley.
  - Afficher clairement deux zones distinctes :
    1. **Donnees on-chain** : reseau, chain ID, bloc, adresse du contrat, collateral, dette, seuil.
    2. **Scenario utilisateur** : saisie du prix hypothetique (avec comparaison rapide sur le meme bloc, sans recharger la blockchain).
  - Afficher : valeur ajustee du collateral (`$`), prix de liquidation (`$`), health factor (2 decimales), et statut (`Above threshold`, `At boundary`, `Below threshold`, `No debt`).
  - Gerer tous les etats UI : chargement, erreur de saisie (`price <= 0`, effacement de l'ancien statut), erreur RPC + bouton `Retry`.

### Partie 4 - Augustin : Tests automatises, Securite, Documentation & Packaging
- **Branche** : `feat/tests-docs-security`
- **Responsabilites** :
  - Ecrire la suite de tests automatises (`tests/risk.test.mjs`, `tests/api.test.mjs`) avec `node --test` couvrant tous les criteres d'acceptation :
    - `$750.00` (`At boundary`) vs `$749.99` (`Below threshold`)
    - `7 tokens / $2,800 / 80%` -> borne exacte `$500.00`
    - `Debt = $0` -> `No debt`
    - `Price <= 0` -> rejet
    - Panne RPC -> erreur `503` + recuperation
  - Mener et documenter la **revue de securite assistee par IA** (1 vulnerabilite ou point de vigilance identifie, preuve, correction ou verification par test).
  - Rediger le `README.md` (installation, configuration `.env`, lancement Anvil/serveur, execution des tests) et verifier la reproductibilite complete.
  - Coordonner la selection des 2-3 prompts cles (`P1`, `P2`, `P3`) pour le rapport et preparer l'archive finale (`GroupName.zip` contenant le rapport + `code.zip`, sans `node_modules` ni `.env`).

---

## 3. Jalons (TD7 - TD10)
- **TD7 (Plan & Connexion)** : Valider le plan, merger `GEMINI.md` + `PLAN.md`, deployer `BorrowingPosition.sol` sur Anvil, obtenir une premiere lecture reelle via `/api/position`.
- **TD8 (Logique metier)** : Implementer et tester `src/risk.mjs` et les endpoints API, verifier a la main `$750.00` vs `$749.99`.
- **TD9 (Interface)** : Connecter le dashboard au backend, verifier les ecrans succes/erreur/recuperation sur le meme bloc.
- **TD10 (Tests, Securite & Rapport)** : Lancer toute la suite `node --test`, finaliser la revue de securite, assembler le rapport et le ZIP final.
