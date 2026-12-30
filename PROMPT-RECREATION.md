# Prompt de recréation du projet SassOmar

Comment l'utiliser : copier **tout le bloc** ci-dessous dans une nouvelle session d'agent (Qoder,
Claude, Cursor, etc.) travaillant dans un dossier vide. Le prompt est autoportant : il ne suppose
aucune connaissance du dépôt existant. Pour un travail incrémental, ajouter à la fin
« ne supprime rien de l'existant, ajoute seulement ».

Variante courte, si vous voulez seulement un morceau : garder les sections 1, 2, 3 + la section
ciblée (4 Console, 5 Usine/coquille, 6 interface) et l'appel à la fin.

---

```text
Tu es l'ingénieur qui construit « SassOmar », une chaîne de vente de logiciels hors-ligne pour un
vendeur algérien (Alger). Tu écris le code, tu le testes, tu ne le déploies pas : le propriétaire
compile lui-même les .exe et .apk depuis l'interface.

## 0. Contraintes non négociables
- Aucun backend, aucun appel réseau, aucune base distante. Tout vit sur le PC du vendeur ou du client.
- Langue de toute l'interface et de tous les messages : FRANÇAIS (accents corrects, étapes numérotées).
- Le vendeur n'a pas de certificat de signature : assume une alerte SmartScreen.
- Windows 10+ uniquement ; Node.js >= 22 ; Electron ; pas de Docker, pas de serveur de licence.
- Ne JAMAIS écrire la clé privée fabricant ailleurs que dans `vendor/vendor-keys.json` (ignorée par git).
- L'auto-test (`--selftest`) ne doit jamais toucher la licence réelle, le registre vendeur ni la base
  de la Console : il travaille dans un dossier jetable de `%TEMP%` et le supprime à la fin.
- Les fichiers `vendor/**`, `node_modules/**`, `release/**`, `dist/**`, `pkg*/**`, `shots/**`,
  `tools/android/**`, `factory/.build/**`, `factory/dist/**`, `*.log` sont hors dépôt (`.gitignore`).

## 1. Les trois briques à produire
1. **Console admin** (`src/`) : l'application du vendeur (clients, appareils, émission, compilation).
2. **Coquille** (`shell/`) : conteneur Electron générique sous licence qui affiche l'écran
   d'activation, puis le SaaS du client.
3. **Usine** (`factory/`) : pipeline qui prend un dossier HTML/JS/CSS et produit un
   `Setup.exe`, un `Portable.exe` et un `APK` sous licence.

## 2. Chaîne de licence (cœur du produit)
- Clé au format `SASSO1.<base64url(payload)>.<base64url(signature Ed25519)>`.
- Payload signé, sérialisé en JSON **canonique** (clés triées) : `v, kid, lid, customer{name,phone,
  city,ref}, plan, slots, bindings[{machine,label,at}], issued, expires, features, limits, nonce`.
- `lid` = `SO-XXXX-XXXX-XXXX` sur un alphabet sans `I O Q 0 1`. Formules : Standard 1, Pro 2,
  Business 3, Entreprise 4 machines ; durée en mois, `0` = illimitée ; binding `machine:"*"` = évaluation.
- Identité machine : lire en PowerShell `MachineGuid` (HKLM\SOFTWARE\Microsoft\Cryptography),
  `Win32_ComputerSystemProduct.UUID`, `Win32_BaseBoard.SerialNumber`, `Win32_Processor.ProcessorId`,
  1er `Win32_DiskDrive.SerialNumber`, volume serial C:, build Windows, hostname, username.
  Code machine affiché = hash (base32-like, groupes de 4 caractères × 4) des 5 facteurs cœur
  `guid, bios, board, cpu, disk`. Tolérance : >= 3 facteurs cœur égaux ET `guid`+`bios` obligatoires ;
  sinon « le matériel de ce PC a trop changé ». Si PowerShell échoue, réutiliser le code caché.
- Scellement local : `licence.dat` chiffré AES-256-GCM avec une clé dérivée (scrypt) d'un sel
  applicatif + facteurs machine => copier le fichier sur un autre PC ne sert à rien.
  `state.json` conserve `installId`, `boundCode`, `facteurs`, `lastRun` (plancher d'horloge :
  reculer la date ne doit pas prolonger la licence), `machineDrift`.
- Marqueur miroir HMAC dans un second répertoire (`%APPDATA%\<Produit>Twin\marker`) pour détecter
  la copie du dossier de données ; une réémission (nouveau `nonce`) invalide l'ancienne clé.
- Contrôle à chaque démarrage + toutes les 6 h pendant l'usage ; `requestSingleInstanceLock`.
- Registre vendeur (`vendor/licences.json`) : c'est LUI qui compte les places. Émettre = créer la
  ligne, `bind` d'un code machine, `issue` de la clé signée. `revoke` marque révoquée (plus
  ré-émisible), `remove` supprime une ligne créée par erreur, `unbind` libère une place,
  `setSlots` augmente les places (jamais en dessous de l'usage). Le module qui signe (clé privée)
  est chargé paresseusement : absent du poste, l'émission affiche un message clair et le reste de
  l'application fonctionne.
- CLI équivalente (`tools/keygen-cli.cjs`) : `list | new | bind | unbind | slots | trial | revoke | keys`.

## 3. Socle technique
- `package.json` (Console) scripts : `start`, `selftest`, `shell`, `shell:selftest`, `build:app`,
  `icons`, `keys:init`, `keygen:cli`, `dist:client`, `dist`, `android:setup`.
- devDependencies : electron ^38, electron-builder ^26, terser, javascript-obfuscator, clean-css,
  html-minifier-terser (+ Python/Pillow pour les icônes, optionnel).
- Persistance Console : `node:sqlite` (`DatabaseSync`) avec **repli JSON transparent** si indisponible.
  Tables : `clients`, `devices` avec `UNIQUE(client_id, code)`, `access_log` (plafonné 5000 lignes),
  `settings` ; index sur `devices(client_id)` et `access_log(ts DESC)` ; export CSV en `;` avec BOM.
  Fournir `Store.close()`.
- Fenêtre Electron : `sandbox:true`, `contextIsolation:true`, `nodeIntegration:false`, CSP
  `default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:;`, pont
  `contextBridge` nommé `window.sass`.
- Convention IPC : chaque handler renvoie `{ ok:true, data }` ou `{ ok:false, error }` ; le pont
  convertit l'erreur en `throw`. Les canaux `licence:*` et `app:info` doivent répondre même licence
  invalide ; tout le reste est bloqué tant que la licence n'est pas valide.
- Emplacements de données : installé `%ProgramData%\<Produit>\` (dev : `<Produit>Dev`), portable
  `<dossier de l'exe>\<Produit>-Data\` (via `PORTABLE_EXECUTABLE_DIR`).

## 4. Console admin — écrans (navigation à onglets, un seul fichier HTML + app.js + styles.css)
Écran d'abord : si la licence du vendeur n'est pas valable, afficher un **portail** (code machine,
collage de clé, bouton Activer) ; sinon la console.
1. **Tableau de bord** : cartes (clients, appareils, blocs & alertes, événements des 7 derniers
   jours), derniers événements, répartition par formule, bloc licence.
2. **Clients** : recherche insensible aux accents et au téléphone, formulaire inline
   (nom*, téléphone, ville, formule, statut, note), export CSV, suppression avec confirmation.
3. **Appareils** : PAS de liste déroulante de clients. Un champ de **recherche instantanée**
   (nom ou téléphone) qui affiche les résultats juste en dessous, sélection au clic ou sur Entrée,
   un « × » dans le champ pour tout vider, aucun historique de saisie conservé (le champ se vide en
   quittant l'onglet, `autocomplete="off"`). La liste montre SEULEMENT les clients ; un clic sur une
   ligne déplie les machines de ce client sous la ligne (accordéon, une seule ouverture à la fois),
   la colonne « code machine » disparaît de la liste principale. Colonnes de la sous-liste :
   Code machine · Libellé · Système · **Licence** · Dernière activité · Actions. La colonne Licence
   affiche `activée` si une licence non révoquée et non expirée du registre couvre le code machine,
   sinon `non activée` (infobulle : expirée / révoquée / aucune licence). Actions = **Modifier**
   (ligne d'édition inline : code, libellé, système ; Entrée = enregistrer, Échap = annuler, refus
   d'un code déjà utilisé par le même client) et **Retirer**. Le bouton « + Attacher des machines »
   ouvre une carte à gauche (largeur ~50 % de la page) montrant le client choisi avec son téléphone
   dessous, et un petit bouton « + » qui ouvre un **masque adjacent** pour empiler plusieurs
   machines avant de tout attacher.
4. **Usine** : choix du dossier source, nom du produit, lettre du logo, point d'entrée (défaut
   `index.html`), version, cases Installateur / Portable / Android (APK), obfuscation, bouton
   Compiler, journal de compilation en direct (progression par étapes), liste des artefacts
   produits + « Ouvrir le dossier de sortie », bouton Annuler pendant le build. Si la chaîne
   d'outils n'est pas trouvée, bouton « Indiquer le dossier du dépôt ».
5. **Émission** : client = champ de recherche instantanée (nom ou téléphone) ; la sélection remplit
   téléphone, ville et formule ; la liste des machines propose uniquement code + libellé + système
   des machines **sans licence active** ; nombre de slots (avec rappel du nombre d'appareils réels du
   client) ; durée en mois (0 = illimitée) ; sortie = clé `SASSO1…` copiable + export `.txt`.
   Tableau « Licences émises » : Client · Formule · Machines · Expiration · Statut · Actions
   (PAS de colonne clé complète), avec Révoquer / Supprimer / Copier la clé.
6. **Journal** : 80 / 300 / 1000 dernières lignes, actualisation manuelle.
7. **Licence** : détail de la licence du poste, machines attachées, sécurité (horloge, marqueur,
   dérive matérielle), copier le code machine, saisir une nouvelle clé, désactiver ce poste.
8. **Réglages** : identité de la boutique, sauvegarde `.db`, effacement des données locales.
Plus : journal de bord `#toasts`, gains de clavier, `esc()` systématique sur toute insertion HTML.

## 5. Usine et coquille
- `factory/build.cjs --input <dossier> --name <Nom> [--entry index.html] [--mark C] [--app-version]
  [--targets nsis,portable,apk] [--out] [--no-obfuscate] [--skip-package]`, sortie finale marquée
  par la ligne `== TERMINE : <dossier>` que la Console parse.
- Étape 1 `factory/protect.cjs` : terser puis javascript-obfuscator (controlFlowFlattening 0.4,
  stringArray base64 0.6, `renameGlobals:false`, `selfDefending:false`, cible navigateur) ;
  clean-css niveau 2 ; html-minifier (les `<script>` inline sont obfusqués d'abord). Les modules ES
  sont minifiés sans obfuscation. Les fichiers sous `vendor/` ou `*.min.js` sont copiés tels quels.
  Alerter sur toute référence `http(s)://` (le SaaS compilé doit rester 100 % hors-ligne).
  Écrire `payload/manifest.json` = `{ name, mark, dataDir, entry, version }` ; erreur si l'entrée manque.
- Étape 2 : copier `shell/src` dans un dossier de staging, retirer son `selftest.js`, réécrire le
  `package.json` (slug, productName, version, même version d'Electron), créer une jonction
  `node_modules`.
- Étape 3 Windows : electron-builder programmatically (asar, `npmRebuild:false`,
  `electronDist: node_modules/electron/dist`) -> `nsis` (raccourcis bureau/Démarrer,
  `allowElevation:false`, `perMachine:false`) et/ou `portable`, noms
  `<Nom>-Setup-<version>.exe` et `<Nom>-Portable-<version>.exe`.
- Étape 3 Android : sans Android Studio. Chaîne dans `tools/android` (JDK 17 Temurin, build-tools 34,
  platform 35, téléchargées par `factory/android/setup.cjs`) ; `aapt2` compile/link, `javac` + `d8`
  -> `classes.dex`, payload copié dans `assets/`, `MainActivity.java` = WebView + écran de blocage
  natif (`gate/`) + vérification Ed25519 en JS via `nacl-fast.min.js`, puis `zipalign` + `apksigner`
  avec le keystore du vendeur.
- `factory.js` de la Console lance `build.cjs` avec le **Node système** en processus enfant, relaie
  chaque ligne de sortie au rendu (`factory:progress`), puis `factory:done` avec code, artefacts
  (.exe/.apk listés dans le dossier de sortie) et la fin du journal.
- Coquille : fenêtre **gate** (code machine + collage de clé + bouton Activer) puis fenêtre **app**
  qui charge `payload/<entry>`. Pont `window.sass = { licence:{status,activate}, app:{info,enter},
  onLicenceChange }`. Recontrôle 6 h : si la licence tombe, le gate revient. `--activate="<clé>"`
  en ligne de commande pour l'activation sans saisie.

## 6. Exigences d'interface
- Thème « papier » : fond crème, panneaux blancs, accents vert profond et or, coins arrondis 10-14 px,
  ombres discrètes, typographie système (aucune police en ligne).
- Densité : les formulaires tiennent sur la moitié de la page ; les listes sont des tableaux
  compacts ; jamais de modale bloquante pour une action simple.
- Toute saisie filtrée côté rendu est échappée ; aucune injection HTML depuis les données.
- Recherche instantanée : résultats sous le champ, max 8 lignes, libellé + téléphone, message
  explicite « Aucun client trouvé » / « Aucun client enregistré ».

## 7. Tests à écrire et à faire passer
- `npm run selftest` : ~21 contrôles couvrant clé publique chargée, émission + signature, machine
  comptée, vérification, clé falsifiée rejetée, contenu modifié rejeté, format invalide rejeté,
  scellement d'une autre machine illisible, scellement local relisible, activation, relecture,
  identités affichées, machine reconnue « ici », clé expirée refusée, quota appliqué, création
  client, machine ajoutée une seule fois, journal écrit, CSV généré, suppression en cascade,
  désactivation nettoie. Bilan affiché `== RESULTAT : N OK / M FAIL ==`, code de sortie 0 si tout passe.
- `npm run shell:selftest` : ~12 contrôles de la coquille (manifest, gate, scellement, payload).
- Vérification d'interface réelle : lancer `electron . --remote-debugging-port=9333` et piloter en
  CDP (`Runtime.evaluate`, `Input.dispatchMouseEvent`, `Input.dispatchKeyEvent`) pour prouver les
  clics, la recherche instantanée, l'accordéon, l'édition d'appareil, l'émission. Les données de
  test créées pendant la vérification sont supprimées après.
- Captures : script PowerShell de capture de la fenêtre du produit pour preuve visuelle.

## 8. Ordre d'exécution proposé
1. `.gitignore`, `package.json`, outillage (`tools/keys.cjs`, `tools/keygen-cli.cjs`).
2. `src/shared/` : license.js, machine.js, vendor.js + test CLI de signature/vérification.
3. `src/main/` : license-manager.js, store.js, ipc.js, index.js, selftest.js -> faire passer l'auto-test.
4. `src/renderer/` : portail licence, puis les 8 onglets, dans l'ordre Clients → Appareils →
   Émission → Usine → Journal → Licence → Réglages → Tableau de bord.
5. `factory/protect.cjs` puis `factory/build.cjs` (`--skip-package` d'abord), `electron-builder`.
6. `shell/` : gate + chargement du payload + `selftest`, puis un payload de démonstration
   (`index.html`, `app.js`, `styles.css`) 100 % hors-ligne qui lit `window.sass.licence.status()`.
7. `factory/android/` : setup de la chaîne puis build APK.
8. `electron-builder.client.yml` pour la Console elle-même (Setup + Portable dans `release/`).
9. Docs : README commercial (préparer une fois, émettre, installer, protéger, données, reconstruire,
   dépannage) + manuel utilisateur.

## 9. Critères d'acceptation
- Une clé émise pour le code machine X fonctionne sur X, échoue sur Y avec un message français clair.
- Copier le dossier de données sur un autre PC ne débloque rien ; reculer l'horloge ne prolonge pas.
- Le quota de slots est bloquant à l'émission ; révoquer empêche toute nouvelle émission.
- `--selftest` laisse la licence réelle et le registre vendeur intacts (à prouver).
- Un dossier HTML/JS/CSS quelconque devient un `Setup.exe`, un `Portable.exe` et un `APK` qui
  demandent la licence avant d'afficher l'application, avec le nom et le logo demandés.
- `npm install` puis `npm start` sur un poste neuf suffit à ouvrir la Console.

Écris un code sobre, sans dépendance inutile, sans commentaire superflu, sans abstraction
prématurée. Signale honnêtement les limites (absence de TPM, pas de signature de code) au lieu de
sur-promettre. Termine par la liste des commandes à lancer pour vérifier.
```

---

## Points de vigilance lors de la recréation

| Risque | Garde-fou |
|---|---|
| L'auto-test efface la licence du poste | variables d'environnement `SASSOMAR_LICENCE_DIR` / `SASSOMAR_VENDOR_DIR` + dossier temporaire + `Store.close()` avant suppression |
| Obfuscation d'un module ES qui casse l'app | détecter `import`/`export` et ne pas obfusquer ces fichiers |
| Payload qui charge une police/CDN | avertissement explicite à la compilation, le client final est hors-ligne |
| Deux builds en parallèle sur la même sortie | verrou : une compilation à la fois dans `factory.js` |
| `EPERM`/`EBUSY` sur `win-unpacked` | fermer les Electron ouverts, builder dans un dossier de sortie vierge |
| Publication de la clé privée sur GitHub | `.gitignore` + contrôle avant `git push` (voir `install-et-github.bat`) |
