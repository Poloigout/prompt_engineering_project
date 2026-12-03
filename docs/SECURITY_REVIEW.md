# Revue de securite assistee par IA (Partie 4)

- Assistant utilise : Claude Code.
- Perimetre : `server.mjs`, `src/chain.mjs`, `src/risk.mjs`, `index.html`.
- Methode : lecture du code, puis reproduction du point principal sur la machine locale.

## 1. Vulnerabilite : API exposee sur tout le reseau local

### Constat
`server.mjs` appelait `server.listen(port)` sans preciser d'hote. Node.js ecoute alors sur
toutes les interfaces, alors que le message de demarrage affichait `http://127.0.0.1:3000`.
L'API n'a pas d'authentification : toute machine du meme reseau (salle de cours, Wi-Fi public)
pouvait lire la position et declencher des appels RPC.

### Preuve (avant correction, port 3917)
    Borrowing Risk Dashboard server listening on http://127.0.0.1:3917
    TCP    0.0.0.0:3917    0.0.0.0:0    LISTENING
    TCP    [::]:3917       [::]:0       LISTENING

    curl http://<adresse-LAN-de-la-machine>:3917/api/health
    {"status":"ok"}    (HTTP 200)

La requete a ete faite depuis la machine elle-meme, via son adresse reseau. L'acces depuis une
seconde machine depend aussi du pare-feu et n'a pas ete teste.

### Correction
Nouvelle fonction `startServer` dans `server.mjs` : ecoute sur `127.0.0.1` par defaut. Une
exposition reseau doit etre demandee explicitement avec la variable `HOST`.

### Verification
Test `SECURITY: the server listens on loopback only by default` dans `tests/api.test.mjs`.

## 2. Points de vigilance non corriges

1. `POST /api/risk` et `GET /api/risk` acceptent des valeurs de position fournies par le client
   et les renvoient sous la cle `position` (y compris `address`, `network`, `block` en POST).
   La reponse ne prouve donc pas que les donnees viennent de la blockchain. Acceptable pour un
   simulateur en lecture seule ; ne pas s'en servir pour une decision automatisee.
2. `index.html` lit `r.adjustedValue` ou `r.adjustedCollateralUsd`, mais l'API renvoie
   `adjustedCollateralValue`. La valeur ajustee affichee est donc recalculee dans le navigateur
   en nombres flottants. Le statut vient bien de l'API. A traiter avec le responsable du frontend.
3. La cle privee presente dans le README et `scripts/deploy-local.sh` est la cle publique de test
   du compte 0 d'Anvil. Elle ne doit jamais servir sur un reseau reel.

## 3. Verifications sans anomalie relevee
- Le corps des requetes est limite a 16 Ko.
- Les erreurs RPC renvoient un message fixe, sans l'URL RPC (teste dans `tests/api.test.mjs`).
- `.env` et `node_modules/` sont ignores par Git.
- `npm ci` signale 0 vulnerabilite connue au moment de la revue.
