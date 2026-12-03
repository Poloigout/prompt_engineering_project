# Prompts cles du rapport (P1, P2, P3)

Ce document rassemble les 3 prompts cles ayant eu un impact direct et verifiable sur le code,
la securite et la reproductibilite du projet Borrowing Risk Dashboard.

| Id | Etape | Auteur | Assistant |
|---|---|---|---|
| P1 | Implementation du backend API et du moteur de calcul exact en entiers | Paul | Antigravity |
| P2 | Correction securite `npm audit` (`ws`) et compatibilite `.env` Foundry | Paul | Antigravity |
| P3 | Tests d'acceptation et revue de securite (bind loopback `127.0.0.1`) | Augustin | Claude Code |

---

## P1 : Implementation du backend API et du moteur de calcul exact en entiers

- **Auteur et assistant utilise** : Paul — Antigravity
- **Prompt exact** :
  > pour ce projet fait ma partie en lisant bien les consignes du projet pour cela lit le donc une fois
- **Contexte** : Les consignes etaient formalisees dans `GEMINI.md` et `PLAN.md` (Partie 2 - Paul : branche `feat/backend-api`, `viem@2`, calcul entier avant arrondi, gestion `debt === 0`, validation `price <= 0`, erreurs RPC `503`).
- **Resultat obtenu** :
  - Creation de `package.json`, `.env.example`, `src/risk.mjs`, `src/chain.mjs`, `server.mjs` et `tests/backend.test.mjs` sur la branche `feat/backend-api` (PR #3).
  - Comparaison exacte en `BigInt` (`quantity * priceCents * thresholdPercent` vs `debtCents * 100`) avant tout arrondi, garantissant `At boundary` a `$750.00` et `Below threshold` a `$749.99` meme si les deux affichent `1.00`.
  - Lecture on-chain figee sur `blockNumber` (`cacheTime: 0`) avec verification du `chainId` (`31337`) et conversion des `BigInt` en chaines decimales.
- **Verification effectuee** :
  - Execution de `node --test` : 6/6 tests passes (bornes `$750.00` / `$749.99`, cas `7 tokens / $2,800 / 80%`, `No debt`, rejet `price <= 0`, panne RPC `503` + recuperation, client `viem` sur serveur JSON-RPC simule).
  - Relecture et merge de la PR #3 dans `main`.
- **Ce qui a du etre corrige a la main** :
  - Aucune modification manuelle du code metier ; ajustements ulterieurs sur la configuration (voir P2).

---

## P2 : Audit de dependances (`ws`) et compatibilite `.env` avec Foundry

- **Auteur et assistant utilise** : Paul — Antigravity
- **Prompts exacts** :
  > 2 high severity vulnerabilities
  >
  > relis le code et fait
  >
  > met le
- **Resultat obtenu** :
  - Diagnostic de l'avis `GHSA-37g9-w4hg-h9qr` sur la dependance transitive `ws` (`8.0.0 - 8.22.2`) de `viem@2`, en evitant `npm audit fix --force` qui aurait retrograde `viem` en `0.2.1`.
  - Ajout de `"overrides": { "ws": "^8.23.1" }` dans `package.json` et mise a jour de `package-lock.json` (PR #7).
  - Ajout de guillemets sur `NETWORK_NAME="Anvil Local"` dans `.env.example` et `README.md` (PR #8) pour eliminer l'avertissement `invalid syntax` du parseur `.env` de Foundry (`anvil`).
  - Ajout des commandes exactes `forge create` et de la procedure de relance dans `README.md` (PR #9).
- **Verification effectuee** :
  - `npm install && npm audit` : `found 0 vulnerabilities`.
  - `node --test` : 6/6 tests passes.
  - Test reel sur Windows avec Anvil (`31337`), `forge create`, `node --env-file=.env server.mjs` et le dashboard sur `http://127.0.0.1:3000`.
- **Ce qui a du etre corrige a la main** :
  - Suppression des espaces en debut de ligne dans le `.env` local et re-synchronisation du `main` local apres un commit local non pousse.

---

## P3 : Tests d'acceptation et revue de securite assistee par IA

- **Auteur et assistant utilise** : Augustin — Claude Code
- **Prompt exact** :
  > [A coller mot pour mot par Augustin depuis son historique Claude Code avant l'export PDF final — ne pas reconstituer de memoire sans le signaler.]
- **Resultat obtenu** :
  - Ajout de `tests/risk.test.mjs`, `tests/api.test.mjs`, `docs/SECURITY_REVIEW.md`, `docs/PROMPTS.md` et `scripts/package.ps1` sur la branche `feat/tests-docs-security`.
  - Identification et correction d'une vulnerabilite reseau dans `server.mjs` : `server.listen(port)` ecoutait sur toutes les interfaces (`0.0.0.0`) sans authentification. Remplace par `startServer` qui ecoute sur `127.0.0.1` par defaut (configurable via `HOST`).
- **Verification effectuee** :
  - Reproduction avant correction (`0.0.0.0:3917` accessible via l'adresse LAN).
  - Test automatise `SECURITY: the server listens on loopback only by default` dans `tests/api.test.mjs`.
  - Suite complete `node --test` : 21/21 tests passes.
- **Ce qui a du etre corrige a la main** :
  - Verification locale du script de packaging `scripts/package.ps1` et relecture des points de vigilance documentes dans `docs/SECURITY_REVIEW.md`.
