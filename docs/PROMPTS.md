# Prompts cles du rapport (P1, P2, P3)

Ce document rassemble les 3 prompts cles ayant eu un impact direct et verifiable sur le code,
la securite et la reproductibilite du projet Borrowing Risk Dashboard.

| Id | Etape | Auteur | Assistant |
|---|---|---|---|
| P1 | Implementation du backend API et du moteur de calcul exact en entiers | Paul | Antigravity |
| P2 | Conception du frontend dashboard, separation on-chain/scenario et gestion RPC | Maxime | [A completer par Maxime] |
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
  - Relecture et merge de la PR #3 dans `main` (suivis des correctifs `overrides` `ws` PR #7 et `.env.example` PR #8).
- **Ce qui a du etre corrige a la main** :
  - Ajout ulterieur de `"overrides": { "ws": "^8.23.1" }` pour obtenir `0 vulnerabilities` sur `npm audit`, et guillemets sur `NETWORK_NAME="Anvil Local"` pour Foundry.

---

## P2 : Conception du frontend dashboard, separation on-chain/scenario et gestion RPC

- **Auteur et assistant utilise** : Maxime — [A completer par Maxime]
- **Prompt exact** :
  > [A coller mot pour mot par Maxime depuis son historique de chat avant l'export PDF final — ne pas reconstituer de memoire sans le signaler.]
- **Resultat obtenu** :
  - Creation puis refonte de `index.html` (PR #1, PR #4 et PR #10) sans emoji/smiley, conforme a `GEMINI.md`.
  - Separation visuelle claire entre les donnees on-chain (reseau, chain ID, bloc, adresse du contrat, collateral, dette, seuil) et le scenario utilisateur (saisie du prix, boutons de reference, stress-tests `-10% / -5% / +5% / +10%`, curseur et graphique en barres).
  - Integration avec le backend (`GET /api/position` et `POST /api/risk` sur le meme snapshot de bloc) et gestion des etats d'erreur (`price <= 0`, panne RPC avec alerte et bouton `Retry`).
- **Verification effectuee** :
  - Verification visuelle et fonctionnelle dans le navigateur sur `http://127.0.0.1:3000` (statuts `Above threshold`, `At boundary`, `Below threshold`, `No debt`, panne RPC + `Retry`).
  - Relecture et merge des PR #1, #4 et #10 dans `main`.
- **Ce qui a du etre corrige a la main** :
  - [A completer par Maxime si des ajustements manuels ont ete effectues sur le style ou le branchement API.]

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
