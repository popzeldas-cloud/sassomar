# SassOmar — structure du projet

Document technique de référence. Tout ce qui suit est mesuré sur le dépôt `D:\SassOmar locale`
(le 30/12/2026). Les chiffres (lignes de code, versions) sont à recalibrer si le projet évolue.

---

## 1. Ce que fait le projet

SassOmar est une **chaîne de vente de logiciels hors-ligne algérienne, sans backend**. Elle produit
trois choses :

| Brique | Rôle | Livrable |
|---|---|---|
| **Console admin** (`src/`) | Le poste du vendeur : clients, appareils, émission de licences, compilation | `release/SassOmar-Setup-1.0.0.exe`, `release/SassOmar-Portable-1.0.0.exe` |
| **Coquille** (`shell/`) | Conteneur Electron générique sous licence qui affiche l'écran d'activation puis le SaaS du client | intégrée dans chaque `.exe` produit par l'Usine |
| **Usine** (`factory/`) | Pipelines de protection + d'empaquetage d'un dossier HTML/JS/CSS en `.exe` ou `.apk` sous licence | `factory/dist/<slug>/…` |

Aucun serveur, aucun appel réseau : la signature Ed25519 se fait sur le PC du vendeur, les données
restent locales.

---

## 2. Arborescence commentée

```
D:\SassOmar locale\
├─ package.json                  Console (main = src/main/index.js) + scripts npm
├─ electron-builder.client.yml   Build de la Console elle-même (Setup + Portable)
├─ .gitignore                    exclut node_modules/, vendor/, artefacts, logs
├─ README.md                     mode d'emploi commercial (vendeur + client)
├─ STRUCTURE-PROJET.md           ce document
├─ PROMPT-RECREATION.md          prompt « reconstruis le projet » à copier-coller
├─ install-et-github.bat         installation dépendances + publication GitHub
├─ SassOmar Console.lnk          raccourci de lancement en dev (electron.exe .)
│
├─ src\                          ─── CONSOLE ADMIN ───
│  ├─ main\
│  │  ├─ index.js        (151 l.) boot Electron, fenêtre, isolation --selftest, recontrôle 6 h
│  │  ├─ ipc.js          (118 l.) canaux ipcMain, garde-fou « licence valide »
│  │  ├─ license-manager.js (242 l.) scellement AES-GCM, facteurs machine, marqueur miroir
│  │  ├─ store.js        (319 l.) SQLite (node:sqlite) + repli JSON, clients/appareils/journal
│  │  ├─ keygen.js        (78 l.) émission : charge le module vendeur paresseusement
│  │  ├─ factory.js      (154 l.) pilote la CLI de l'Usine comme processus Node enfant
│  │  └─ selftest.js     (102 l.) 21 contrôles de bout en bout
│  ├─ shared\
│  │  ├─ license.js      (169 l.) format SASSO1, PLANS, vérif/ signatures, seal/open, dates
│  │  ├─ machine.js       (87 l.) facteurs Windows via PowerShell, code machine, dérive
│  │  ├─ vendor.js       (214 l.) registre vendeur : create/bind/issue/revoke/remove/summary
│  │  └─ vendor-public.json  clé PUBLIQUE fabricant (embarquée, elle est publique)
│  ├─ preload\index.js    (58 l.) pont window.sass (contextBridge, sandbox)
│  └─ renderer\
│     ├─ index.html      (321 l.) écran licence + console à 8 onglets
│     ├─ app.js         (1150 l.) toute l'interface (recherche instantanée, usine, émission)
│     └─ styles.css     (338 l.) thème papier/sable + or
│
├─ shell\                        ─── COQUILLE CLIENT ───
│  ├─ package.json               nom de l'app régénéré par l'Usine (slug, productName)
│  ├─ src\
│  │  ├─ main\index.js  (242 l.) 2 fenêtres : gate (activation) puis app (payload)
│  │  ├─ main\ipc.js     (35 l.) licence:status, licence:activate, app:info, app:enter
│  │  ├─ main\license-manager.js (243 l.) même contrat que la Console, dossier = dataDir du payload
│  │  ├─ main\selftest.js (90 l.) 12 contrôles de la coquille
│  │  ├─ shared\ (license.js, machine.js, vendor-public.json) copies autonomes
│  │  ├─ preload\index.js (22 l.) window.sass = { licence, app, onLicenceChange }
│  │  └─ renderer\ écran d'activation (code machine, collage de clé)
│  └─ payload\                   SaaS de démonstration embarqué en dev (Facturo)
│     ├─ manifest.json   { name, mark, dataDir, entry, version }
│     └─ index.html / app.js / styles.css
│
├─ factory\                      ─── USINE ───
│  ├─ build.cjs                  CLI d'assemblage : --input --name --entry --mark --targets
│  │                           (nsis,portable,apk) --app-version --out --no-obfuscate --skip-package
│  ├─ protect.cjs                minification + obfuscation du payload (terser, javascript-obfuscator,
│  │                           clean-css, html-minifier-terser) + détection des refs externes
│  ├─ android\build-apk.cjs      APK sans Android Studio : aapt2 → d8 → zipalign → apksigner
│  ├─ android\setup.cjs          télécharge JDK 17 Temurin + build-tools 34 + platform 35
│  ├─ android\MainActivity.java  WebView + écran de blocage + lecture de clé signée
│  ├─ android\gate\ (html/css/js) écran d'activation natif
│  ├─ android\nacl-fast.min.js   vérification Ed25519 côté navigateur (tweetnacl)
│  ├─ .build\                    staging de compilation (jetable, ignoré par git)
│  └─ dist\                      .exe / .apk produits (ignorés par git)
│
├─ tools\
│  ├─ keys.cjs                   npm run keys:init → vendor/vendor-keys.json + clé publique
│  ├─ keygen-cli.cjs             new / bind / unbind / slots / list / trial / revoke / keys
│  ├─ make-icon.py               PNG → build/icon.ico
│  ├─ capture-window.ps1         capture PNG d'une fenêtre (tests d'interface)
│  ├─ smoke-packaged.ps1         smoke test des .exe produits
│  └─ android\                   chaine downloaded (JDK, build-tools, platform) — jamais commitée
│
├─ vendor\                       ⚠️ PRIVÉ, ignoré par git
│  ├─ vendor-keys.json           Clé PRIVÉE Ed25519 du fabricant
│  ├─ licences.json              Registre des émissions (noms + téléphones clients)
│  ├─ android-keystore.jks / .json  signature des APK
│
├─ demo-saas\                    payload « Mémo » minimal (3 fichiers)
├─ saas-courrier\                payload réel plus riche (+ vendor/html2pdf.bundle.min.js)
├─ docs\                         manuel-console.html + Manuel-Console-SassOmar.pdf
├─ build\icon.ico
└─ dist\ pkg\ pkg2\ release\ shots\ *.log   artefacts de build, tous ignorés par git
```

**Volume de code source** (hors `node_modules`, hors artefacts, hors chaines binaires) : **6 078 lignes**
dont 1 150 dans l'interface de la Console.

---

## 3. La chaîne de licence (le cœur du produit)

### 3.1 Format de clé

```
SASSO1.<base64url(payload canonique)>.<base64url(signature Ed25519)>
```

* `src/shared/license.js` : `canonical()` (JSON trié par clés) → signature déterministe, vérifiée
  avec `src/shared/vendor-public.json`.
* Le payload signé contient : `v, kid, lid, customer, plan, slots, bindings[{machine,label,at}],
  issued, expires, features, limits, nonce`.
* `lid` = `SO-XXXX-XXXX-XXXX` (alphabet sans `IOQ0`/`1`), `KEY_PREFIX = 'SASSO1'`,
  sel applicatif `APP_SALT`.
* Formules : `Standard 1 · Pro 2 · Business 3 · Entreprise 4` machine(s) ; `months = 0` ⇒ illimité ;
  une `binding` avec `machine: '*'` = licence d'évaluation.

### 3.2 Identité machine (`src/shared/machine.js`)

Facteurs lus en PowerShell : `MachineGuid`, `UUID BIOS`, `numéro de série carte mère`,
`ProcessorId`, `numéro de série disque`, `volume serial C:`, build Windows, nom d'hôte, utilisateur.
Le **code machine** affiché (`ABCD-EFGH-IJKL-MNOP`) est un hash des 5 facteurs « cœur »
(`guid, bios, board, cpu, disk`). Tolérance : il faut ≥ 3 facteurs cœur identiques et
**`guid` + `bios` doivent correspondre** — sinon « le matériel de ce PC a trop changé ».
Si PowerShell est bloqué, repli sur le code mis en cache (`degraded: true`).

### 3.3 Scellement local (`src/main/license-manager.js`, idem `shell/`)

* `licence.dat` = AES-256-GCM, clé dérivée (scrypt) de `APP_SALT` + facteurs machine ⇒ **illisible
  sur un autre PC**, même en copiant tout le dossier de données.
* `state.json` = `installId`, `boundCode`, `factors`, `lastRun` (plancher d'horloge : **reculer la
  date ne gagne pas de temps**), `machineDrift`, compteur d'activations.
* Marqueur miroir HMAC dans `%APPDATA%\SassOmarTwin\marker` (dev : `SassOmarDevTwin`, portable :
  `~/.sassomar`) : il détecte la copie du dossier de données et rend caduque toute réémission ancienne.
* Recontrôle toutes les **6 h** (`RECHECK_MS`) pendant l'utilisation, plus à chaque démarrage.
* `requestSingleInstanceLock` : deux fenêtres du même produit = refus.

### 3.4 Émission (`src/shared/vendor.js` + `src/main/keygen.js`)

Le module vendeur (clé privée) est **chargé paresseusement** : absent d'une installation livrée,
l'onglet Émission affiche « Module vendeur absent de cette installation » et reste en lecture.
`summary(row)` expose au rendu : `lid, name, phone, plan, slots, used, machines[], issued,
expires, expiresAt, revoked, trial, note, lastKey`.

### 3.5 Ce qui ne doit JAMAIS être publié

`vendor/vendor-keys.json` (clé privée), `vendor/licences.json` (données clients),
`vendor/android-keystore.jks`, `tools/android/**`, `node_modules/`, `release/`, `dist/`, `pkg*/`,
`shots/`, `factory/.build/`, `factory/dist/`, `*.log`. Le `.gitignore` du dépôt couvre tout cela ;
`install-et-github.bat` le vérifie avant de pousser.

⚠️ Régénérer la clé fabricant (`node tools/keys.cjs --force`) **invalide toutes les clés déjà livrées**.

---

## 4. Console admin — détails

### 4.1 Écrans (navigation à onglets, `src/renderer/index.html`)

| Onglet | `data-view` | Contenu |
|---|---|---|
| Tableau de bord | `dash` | cartes (clients, appareils, blocs & alertes, événements 7 j), derniers événements, répartition par formule, état de licence |
| Clients | `clients` | recherche insensible aux accents et au téléphone, formulaire inline, export CSV |
| Appareils | `devices` | recherche instantanée client (nom ou téléphone), liste clients en **accordéon** : un clic déplie les machines sous la ligne ; colonne **Licence** (`activée` / `non activée`, cause en infobulle) ; actions **Modifier** / **Retirer** ; bouton « + Attacher des machines » avec masque adjacent pour empiler plusieurs machines |
| Usine | `factory` | dossier source, nom produit, lettre logo, point d'entrée, version, cases Setup/Portable/APK, obfuscation, console de build en direct, artefacts cliquables |
| Émission | `keygen` | recherche instantanée client, machine (listées **sans licence déjà active**, avec code + libellé + système), formule, slots, durée, clé générée (copier / `.txt`), tableau « Licences émises » : Client · Formule · Machines · Expiration · Statut · Actions |
| Journal | `log` | 80 / 300 / 1000 dernières lignes |
| Licence | `licence` | détail, machines attachées, sécurité, copier code machine, saisir une nouvelle clé, désactiver |
| Réglages | `settings` | identité boutique, sauvegarde `.db`, effacement local |

### 4.2 Persistance (`src/main/store.js`)

`node:sqlite` (`DatabaseSync`) si disponible, sinon **repli JSON** transparent (`sassomar.json`).
Tables : `clients`, `devices` (`UNIQUE(client_id, code)`), `access_log` (plafonné à 5 000 lignes),
`settings`. Index sur `devices(client_id)` et `access_log(ts DESC)`.
`csv()` exporte en `;` avec BOM UTF-8 (Excel FR). `Store.close()` est appelé par l'auto-test avant
de supprimer son dossier temporaire.

### 4.3 Pont `window.sass` (`src/preload/index.js`)

```
licence : status | activate | deactivate | refresh
app     : info | openDir
store   : stats | clients | saveClient | deleteClient | devices | addDevice | updateDevice
          | deviceStatus | deleteDevice | logs | setting | setSetting | export
factory : status | pickInput | pickRoot | build | cancel | openDist | onProgress | onDone
keygen  : status | list | create | bind | revoke | remove | saveKey
onLicenceChange(cb)
```

Règle : **toute réponse IPC est `{ ok, data }` ou `{ ok:false, error }`** ; le `call()` du preload
transforme l'erreur en `throw`. Canaux non gardés (`guarded = false`) : `licence:*`, `app:info`,
`app:openDir`, `keygen:status` — ils doivent fonctionner derrière le portail d'activation.
Tous les autres exigent une licence valide (`requireLicence()` dans `src/main/ipc.js`).
La limite de clients de la formule est appliquée dans `store:saveClient`.

---

## 5. Usine (`factory/`) — contrat et pipeline

### 5.1 Ce qu'on lui donne en entrée

Un dossier avec au minimum le point d'entrée (`index.html`), plus `app.js`, `styles.css`,
et éventuellement des sous-dossiers. Les fichiers sous `vendor/` ou finissant par `.min.js` sont
**copiés tels quels** (pas de double obfuscation).

### 5.2 Les 4 étapes (`factory/build.cjs`)

1. **Protection** (`protect.cjs`) : terser → `javascript-obfuscator` (preset `controlFlowFlattening
   0.4`, `stringArray base64 0.6`, `renameGlobals:false`, `selfDefending:false`, cible `browser`),
   CSS via clean-css niveau 2, HTML via html-minifier-terser (les `<script>` inline sont d'abord
   obfusqués). Les modules ES sont minifiés **sans** obfuscation (l'obfuscateur casse
   `import`/`export`). Une **alerte** est émise pour toute référence `http(s)://` (hors w3.org,
   example, localhost) : un SaaS compilé doit être 100 % hors-ligne.
   Puis écriture de `payload/manifest.json` (`name, mark, dataDir, entry, version`) — erreur si le
   point d'entrée est absent.
2. **Assemblage** : copie de `shell/src` → staging, suppression du `selftest.js` de la coquille,
   `package.json` réécrit (slug, productName, version, même version d'Electron), jonction
   `node_modules` créée.
3. **Empaquetage** :
   * Windows : `electron-builder` programmatically → `nsis` (Setup, raccourcis, `allowElevation:false`)
     et/ou `portable`, asar, `electronDist = node_modules/electron/dist`, `npmRebuild:false`.
   * Android : `android/build-apk.cjs` — `aapt2` compile/link, `javac` + `d8` (classes.dex),
     packaging du payload dans `assets`, `zipalign`, `apksigner` avec `vendor/android-keystore.jks`.
4. **Artefacts** : liste des fichiers, puis ligne `== TERMINE : <dossier>` que la Console parse pour
   afficher les boutons « Ouvrir le dossier ».

`--skip-package` s'arrête après l'étape 2 (idéal pour valider un payload sans produire 100 Mo).

### 5.3 Coquille au démarrage

`shell/src/main/index.js` lit `payload/manifest.json`, ouvre une fenêtre **gate** (activation :
code machine + collage de clé), puis, licence validée (`app:enter`), une fenêtre **app** qui charge
`payload/<entry>`. Recontrôle 6 h : si la licence tombe, le gate revient. Données du produit :
`%ProgramData%\<dataDir>\` (installé) ou `<dossier de l'exe>\<dataDir>-Data\` (portable).
Le payload a accès à `window.sass = { licence, app, onLicenceChange }` (lecture seule de son état de
licence) — utile pour afficher « Licence active · Pro » dans l'application compilée.

### 5.4 Exemple de payload de démonstration

`C:\Users\popze\Desktop\Demo-Caisse-SassOmar\` (`index.html`, `app.js`, `styles.css`) : suivi de
caisse hors-ligne, `localStorage`, cartes de synthèse, filtres, export CSV, pilule de licence lisible
via `window.sass.licence.status()`. Validé en `--skip-package` : 3 fichiers protégés, assemblage prêt.

---

## 6. Exécution et tests

| Commande | Effet |
|---|---|
| `npm install` | installe les 6 devDependencies (Electron, electron-builder, terser, javascript-obfuscator, clean-css, html-minifier-terser) |
| `npm start` | Console en dev (`%ProgramData%\SassOmarDev`) |
| `npm run selftest` | 21 contrôles ; **isolé dans `%TEMP%\sassomar-selftest-<pid>`** via `SASSOMAR_LICENCE_DIR` + `SASSOMAR_VENDOR_DIR` : ne touche jamais la vraie licence ni le registre vendeur |
| `npm run shell` / `npm run shell:selftest` | coquille en dev (payload Facturo) / 12 contrôles |
| `npm run keys:init` | crée la paire fabricant (une seule fois) |
| `npm run keygen:cli` | émission en ligne de commande |
| `npm run build:app -- --input <dossier> --name <Nom>` | Usine en CLI |
| `npm run dist` | icônes + `release/SassOmar-Setup-1.0.0.exe` + `SassOmar-Portable-1.0.0.exe` |
| `npm run android:setup` | télécharge JDK 17 + build-tools 34 + platform 35 dans `tools/android` |
| `electron . --activate="SASSO1…"` | activation sans saisie (déploiement en série) |

**Prérequis machine** : Windows 10+, Node.js **≥ 22** (`node:sqlite` est utilisé par la Console et
par la CLI de build), PowerShell accessible (facteurs machine), antivirus coopératif (exceptions de
dossier). Pour les APK : la chaîne `tools/android` (≈ 560 Mo téléchargés) et `curl`.

**Vérification d'interface** : la Console se pilote à distance avec
`electron.exe . --remote-debugging-port=9333` puis le protocole CDP (`Runtime.evaluate`,
`Input.dispatchMouseEvent`) ; les captures passent par `tools/capture-window.ps1`.

---

## 7. Limites assumées

* Pas de TPM, pas de signature de code : un ingénieur qui débogue le processus peut contourner la
  vérification. Niveau visé : « difficile pour un utilisateur normal, impossible sans
  rétro-ingénierie ». Durcissement éventuel : certificat de signature (~100-400 €/an, enlève aussi
  l'alerte SmartScreen), `bytenode`, agent lié à la TPM 2.0.
* `node:sqlite` est marqué expérimental : le bruit est filtré dans `src/main/index.js` et le repli
  JSON prend le relais s'il manque.
* La limite de slots est appliquée **à l'émission** (le registre vendeur fait foi) ; une clé signée
  ne peut pas être modifiée par le client.
* Un poste dont le BIOS/MachineGuid change (réinstallation Windows) doit être **réémis** : `unbind`
  puis `bind` du nouveau code, la place est gratuite.
