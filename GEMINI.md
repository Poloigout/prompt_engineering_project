# GEMINI.md - Regles du projet (Borrowing Risk Dashboard)

Ce fichier definit les regles obligatoires pour tous les membres du groupe et pour les assistants IA travaillant sur ce depot.

## 1. Contexte du projet
- **Sujet** : Sujet 2 - Borrowing Risk Dashboard (TD7-TD10, Prompt Engineering).
- **Objectif** : Permettre a un emprunteur de tester un prix hypothetique de collateral sur un snapshot de bloc fixe et d'identifier le seuil de liquidation (`Above threshold`, `At boundary`, `Below threshold`, ou `No debt`).
- **Mode** : Lecture seule sur blockchain EVM (nœud local Anvil, chain ID `31337`). Aucun appel LLM au runtime.

## 2. Regles de style et de qualite
- **Aucun smiley / emoji** : Interdit dans le code, l'interface utilisateur, les commentaires, les messages de commit, les PRs et la documentation.
- **Clarte et sobriete** : Interface professionnelle, lisible, sans surcharge visuelle.
- **Precision mathematique** : Toujours determiner le statut de risque **avant arrondi**, en utilisant l'arithmetique entiere en centimes (`quantity * priceCents * thresholdPercent` compare a `debtCents * 100`). Ne jamais utiliser un `healthFactor` arrondi a 2 decimales pour decider du statut.
- **Separation des sources** : L'interface doit toujours distinguer visuellement les donnees lues sur la blockchain (reseau, chain ID, numero de bloc, adresse du contrat, collateral, dette, seuil) du prix de scenario saisi par l'utilisateur.

## 3. Stack technique imposee
- **Runtime** : Node.js 24 LTS (`node --env-file=.env` et `node --test`).
- **Smart Contract** : Solidity `0.8.24`, compile et teste avec Remix ou Foundry (`anvil`, `cast`).
- **Backend** : JavaScript/TypeScript (ESM `.mjs` ou `.ts`), serveur HTTP Node.js (ou Next.js route handlers), bibliotheque blockchain **`viem@2`**.
- **Frontend** : HTML/CSS/JS moderne (ou React + Vite / TypeScript), communiquant uniquement avec le backend HTTP (`/api/...`), jamais directement avec des cles privees ou des URLs RPC privees.
- **Tests** : `node --test` pour les tests unitaires et d'integration.

## 4. Regles Git et Pull Requests (PR)
- **Ne jamais pousser directement sur `main`**.
- Creer une branche par fonctionnalite ou par membre :
  - `feat/contract-...` (Partie 1 - Daphnee : Smart Contract)
  - `feat/backend-...` (Partie 2 - Paul : Backend API)
  - `feat/frontend-...` (Partie 3 - Maxime : Frontend)
  - `feat/tests-docs-...` (Partie 4 - Augustin : Tests, Securite, Docs)
- **Format des commits** : clair, concis, sans emoji (ex. `feat(backend): add integer-based risk calculation`).
- **Pull Requests** :
  - Chaque PR doit concerner une seule responsabilite.
  - Inclure dans la description : ce qui a ete fait, comment tester, et le resultat des tests (`node --test`).
  - Au moins 1 relecture par un autre membre avant merge dans `main`.

## 5. Securite et hygiene du depot
- **Ne jamais commiter** : `.env`, cles privees, phrases de recuperation, tokens RPC prives, ni `node_modules/`.
- Fournir un `.env.example` a jour sans valeurs sensibles.
- Valider toutes les entrees utilisateur cote backend (ex. `price > 0`, format des parametres) et gerer proprement les pannes RPC (message d'erreur clair + action `Retry`, jamais de crash serveur).
- Convertir les `BigInt` en chaines decimales avant la serialisation JSON.
