# Rapport de projet - Sujet 2 : Borrowing Risk Dashboard (TD7-TD10)

## 1. Resume executif et objectifs

Le projet **Borrowing Risk Dashboard** est une application web DeFi en **lecture seule** permettant a un emprunteur d'evaluer son risque de liquidation sur un snapshot de bloc EVM fixe (nœud local Anvil, chain ID `31337`), a partir d'un prix hypothetique de collateral.

L'application ne manipule aucune cle privee cote serveur, n'envoie aucune transaction sur la blockchain et n'effectue aucun appel LLM au runtime. Elle se concentre sur trois exigences critiques :
- **Separation stricte des sources** : distinguer visuellement les donnees lues on-chain (reseau, chain ID, numero de bloc, adresse du contrat, collateral, dette, seuil) du prix hypothetique saisi par l'utilisateur.
- **Precision mathematique** : determiner le statut de risque (`Above threshold`, `At boundary`, `Below threshold`, `No debt`) **avant tout arrondi**, en arithmetique entiere `BigInt` en centimes.
- **Resilience et securite** : valider toutes les entrees utilisateur (`price > 0`), gerer la dette nulle sans division par zero, et traiter proprement les pannes RPC (HTTP `503` + bouton `Retry`, sans crash serveur).

---

## 2. Organisation de l'equipe et workflow Git

Le travail a ete reparti en 4 parties independantes, regies par les regles definies dans `GEMINI.md` et `PLAN.md` (branches dediees, Pull Requests ciblees, aucun push direct sur `main`, aucun emoji, aucun secret commite) :

| Partie | Membre | Perimetre | Branches / PRs principales |
|---|---|---|---|
| Partie 1 | Daphnee | Smart contract Solidity `0.8.24`, tests Foundry, ABI, script de deploiement local | `feat/contract-position` (PR #6) |
| Partie 2 | Paul | Backend HTTP Node.js, lecteur `viem@2`, moteur de calcul exact `BigInt`, audit `ws`, doc `.env`/`forge` | `feat/backend-api` (PR #3), `fix/backend-ws-override` (PR #7), `fix/env-example-quotes` (PR #8), `docs/add-forge-deploy-commands` (PR #9) |
| Partie 3 | Maxime | Interface web dashboard (`index.html`), separation on-chain/scenario, graphique de risque, stress-tests | `feat/frontend-dashboard` (PR #1), `feat/frontend-banking-ui` (PR #4), `feat/frontend-brokerage-ui` (PR #10) |
| Partie 4 | Augustin | Suite de tests d'acceptation (`tests/risk.test.mjs`, `tests/api.test.mjs`), revue de securite IA, documentation, packaging | `feat/tests-docs-security` |

---

## 3. Architecture technique

```text
Navigateur (index.html)
   |  HTTP (GET /, GET /api/position, GET/POST /api/risk)
   v
Serveur HTTP Node.js (server.mjs)
   |-- src/risk.mjs   : calcul de risque pur en BigInt (sans effet de bord)
   |-- src/chain.mjs  : lecteur blockchain en lecture seule (viem@2)
   |  JSON-RPC (eth_chainId, eth_blockNumber cacheTime: 0, eth_call @ blockNumber)
   v
Noeud EVM local Anvil (chain ID 31337, 127.0.0.1:8545)
   |
   v
Contrat BorrowingPosition.sol (Solidity 0.8.24)
```

### 3.1 Smart contract (`contracts/BorrowingPosition.sol`)
- Variables `immutable` : `_collateralQuantity` (> 0), `_debtCents` (>= 0), `_thresholdPercent` (1 a 100).
- Rejets explicites dans le constructeur : `InvalidCollateralQuantity()` si `collateralQuantity == 0`, `InvalidThresholdPercent()` si `thresholdPercent == 0 || thresholdPercent > 100`.
- Lecture unique en vue : `position() external view returns (uint256, uint256, uint256)`.
- Positions de reference deployees sur Anvil :
  - Position principale : `(2, 120000, 80)` (`0x5FbDB2315678afecb367f032d93F642f64180aa3`).
  - Position de recuperation (dette nulle) : `(2, 0, 80)` (`0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512`).

### 3.2 Backend API et moteur de calcul (`server.mjs`, `src/chain.mjs`, `src/risk.mjs`)
- **Lecture blockchain (`src/chain.mjs`)** : verifie que `eth_chainId` vaut `31337`, lit `blockNumber` avec `cacheTime: 0`, appelle `position()` fige sur ce `blockNumber` exact, puis convertit tous les `BigInt` en chaines decimales avant la serialisation JSON.
- **Calcul exact avant arrondi (`src/risk.mjs`)** :
  - On compare directement en entiers `BigInt` :
    - `lhs = collateralQuantity * priceCents * thresholdPercent`
    - `rhs = debtCents * 100`
  - Si `debtCents === 0n` : statut `No debt`, `healthFactor = null`, `liquidationPrice = null` (aucune division par zero).
  - Sinon : `lhs > rhs` -> `Above threshold`, `lhs === rhs` -> `At boundary`, `lhs < rhs` -> `Below threshold`.
  - L'arrondi a 2 decimales du health factor et du prix de liquidation est effectue ensuite en `BigInt` pour l'affichage uniquement.
- **Endpoints HTTP (`server.mjs`)** :
  - `GET /` : sert `index.html`.
  - `GET /api/position` : retourne le snapshot on-chain (ou `503 RPC_UNAVAILABLE` si le nœud est indisponible).
  - `GET /api/risk?price=...` et `POST /api/risk` : valide le prix (`400 INVALID_PRICE` si `<= 0` ou mal forme) et calcule le risque sur le snapshot fourni ou lu on-chain.

### 3.3 Interface utilisateur (`index.html`)
- Affiche deux zones distinctes : **donnees on-chain** (reseau, chain ID, bloc, adresse, collateral, dette, seuil) et **scenario utilisateur** (prix hypothetique, boutons rapides, stress-tests `-10%/-5%/+5%/+10%`, curseur, graphique de risque).
- Conserve le bloc source fige lors des changements de prix.
- Gere les etats de chargement, les erreurs de saisie (effacement du statut precedent), et la panne RPC (alerte + bouton `Retry`).

---

## 4. Verification des criteres d'acceptation et tests automatises

### 4.1 Tests Smart Contract (`forge test`)
7/7 tests passes dans `test/BorrowingPosition.t.sol` (`docs/forge-test-output.txt`) :
- `test_MainPosition`, `test_RecoveryPositionZeroDebt`, `test_SevenTokensPosition`, `test_AcceptsThresholdBounds`
- `test_RevertWhenCollateralIsZero`, `test_RevertWhenThresholdIsZero`, `test_RevertWhenThresholdAbove100`

### 4.2 Tests Node.js (`node --test`)
Tous les criteres d'acceptation sont couverts par les tests automatises (6 tests dans `tests/backend.test.mjs`, completes a **21/21 tests passes** avec `tests/risk.test.mjs` et `tests/api.test.mjs` sur `feat/tests-docs-security`) :

| Critere d'acceptation | Entree de test | Resultat attendu et verifie |
|---|---|---|
| Borne exacte | `2` tokens, `$1,200.00`, `80%`, prix `$750.00` | `At boundary`, health factor `1.00`, liquidation `$750.00` |
| Piege d'arrondi | `2` tokens, `$1,200.00`, `80%`, prix `$749.99` | `Below threshold`, meme si le health factor affiche `1.00` |
| Seconde position | `7` tokens, `$2,800.00`, `80%`, prix `$500.00` | `At boundary`, prix de liquidation exact `$500.00` |
| Dette nulle | `2` tokens, `$0.00`, `80%`, prix `$750.00` | `No debt`, health factor et prix de liquidation vides (`null`/`--`) |
| Prix invalide | `0`, `-10`, `abc`, `750.123` | HTTP `400` (`INVALID_PRICE`), effacement du statut precedent |
| Panne RPC + reprise | Arret puis relance du nœud RPC | HTTP `503` (`RPC_UNAVAILABLE`), puis reprise propre en `200` |
| Grands entiers | Valeurs depassant `Number.MAX_SAFE_INTEGER` | Comparaison exacte preservee grace a `BigInt` |

---

## 5. Revue de securite assistee par IA

Deux actions de securite concretes ont ete identifiees, prouvees, corrigees et verifiees :

1. **Exposition reseau non intentionnelle du serveur HTTP (Partie 4 - `docs/SECURITY_REVIEW.md`)** :
   - *Constat* : `server.listen(port)` ecoutait sur `0.0.0.0` (toutes les interfaces) sans authentification, exposant l'API sur le reseau local.
   - *Correction* : ajout de `startServer` dans `server.mjs` ecoutant par defaut sur `127.0.0.1` (`HOST=127.0.0.1`).
   - *Verification* : test automatise `SECURITY: the server listens on loopback only by default` dans `tests/api.test.mjs`.
2. **Vulnerabilite transitive `ws` signalee par `npm audit` (Partie 2 - PR #7)** :
   - *Constat* : `npm audit` signalait 2 vulnerabilites `high` liees a `GHSA-37g9-w4hg-h9qr` dans `ws` (`8.0.0 - 8.22.2`), dependance transitive de `viem@2`.
   - *Correction* : ajout de `"overrides": { "ws": "^8.23.1" }` dans `package.json` sans casser `viem@2`.
   - *Verification* : `npm audit` renvoie `found 0 vulnerabilities` et `node --test` passe entierement.

Points de vigilance documentes :
- Corps JSON limite a `16 Ko` dans `server.mjs`.
- Messages d'erreur RPC generiques sans fuite d'URL privee ni de stack trace.
- `.env` et `node_modules/` exclus par `.gitignore` et jamais commites.
- La cle privee presente dans `README.md` et `scripts/deploy-local.sh` est uniquement la cle publique de test du compte 0 d'Anvil.

---

## 6. Prompts cles (P1, P2, P3)

Les prompts detailles, leurs resultats et les verifications associees sont documentes dans `docs/PROMPTS.md` :
- **P1 (Paul)** : Implementation du backend HTTP, lecteur `viem@2` et moteur de calcul exact `BigInt` a partir de `GEMINI.md` et `PLAN.md`.
- **P2 (Maxime)** : Conception du dashboard frontend (`index.html`), separation visuelle on-chain / scenario, stress-tests et gestion de la panne RPC + `Retry`. *(Prompt exact a coller par Maxime dans `docs/PROMPTS.md` avant export PDF final.)*
- **P3 (Augustin)** : Suite de tests d'acceptation et revue de securite ayant conduit au durcissement loopback (`127.0.0.1`). *(Prompt exact a coller par Augustin dans `docs/PROMPTS.md` avant export PDF final.)*

---

## 7. Reproductibilite et packaging final

### Lancement local
```bash
npm ci
cp .env.example .env
# Terminal 1
anvil --chain-id 31337
# Terminal 2 : deployer BorrowingPosition(2, 120000, 80)
forge create contracts/BorrowingPosition.sol:BorrowingPosition --rpc-url http://127.0.0.1:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 --broadcast --constructor-args 2 120000 80
# Copier l'adresse Deployed to dans .env (CONTRACT_ADDRESS), puis :
node --env-file=.env server.mjs
```

### Generation de l'archive finale (`<GroupName>.zip`)
Une fois toutes les branches mergees dans `main` et ce rapport exporte en PDF :
```powershell
powershell -File scripts/package.ps1 -GroupName <GroupName> -Report <chemin-vers-rapport.pdf>
```
Le script utilise `git archive` sur `HEAD`, garantissant que `code.zip` ne contient ni `node_modules/` ni `.env`.
