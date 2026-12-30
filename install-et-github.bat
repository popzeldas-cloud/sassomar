@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul
title SassOmar - Installation et publication GitHub
cd /d "%~dp0"

echo ==========================================================
echo   SASOMAR - preparation du poste vendeur + upload GitHub
echo ==========================================================
echo   Dossier de travail : %CD%
echo   Ce script installe, verifie, prepare le depot git, puis
echo   demande une confirmation AVANT toute poussee sur GitHub.
echo.

:: ----------------------------------------------------------
:: [1/7] Requirements
:: ----------------------------------------------------------
echo [1/7] Verification des requirements ...

where node >nul 2>nul
if errorlevel 1 goto no_node
node -e "process.exit(parseInt(process.versions.node,10)>=22?0:1)" >nul 2>nul
if errorlevel 1 goto old_node
for /f "delims=" %%v in ('node -v') do set NODEV=%%v
echo   [OK] Node.js !NODEV!

where npm >nul 2>nul
if errorlevel 1 goto no_npm
for /f "delims=" %%v in ('npm -v') do set NPMV=%%v
echo   [OK] npm !NPMV!

where git >nul 2>nul
if errorlevel 1 goto no_git
for /f "delims=" %%v in ('git --version') do set GITV=%%v
echo   [OK] !GITV!

powershell -NoProfile -Command "exit 0" >nul 2>nul
if errorlevel 1 goto no_ps
echo   [OK] PowerShell accessible - indispensable pour le code machine

where python >nul 2>nul
if errorlevel 1 goto no_py
echo   [OK] Python present - utile pour tools\make-icon.py
goto check_gh

:no_ps
echo   [ATTENTION] PowerShell bloque : la Console ne pourra pas lire l'identite du PC.
:no_py
echo   [INFO] Python absent - normal, sauf pour regenerer les icones .ico
echo          Option : winget install Python.Python.3.12

:check_gh
where gh >nul 2>nul
if errorlevel 1 goto no_gh
echo   [OK] GitHub CLI presente - creation du depot automatique possible
goto deps

:no_gh
echo   [INFO] GitHub CLI absente - le push utilisera l'URL du depot
echo          Option : winget install GitHub.cli

goto deps

:no_node
echo   [ERREUR] Node.js 22 ou plus est obligatoire.
echo            Installez-le :  winget install OpenJS.NodeJS.LTS
echo            ou https://nodejs.org  puis relancez ce script.
pause
exit /b 1

:old_node
echo   [ERREUR] Node.js trop ancien - la version 22 ou plus est requise pour node:sqlite.
echo            Mettez-le a jour :  winget install OpenJS.NodeJS.LTS
pause
exit /b 1

:no_npm
echo   [ERREUR] npm introuvable - reinstaller Node.js.
pause
exit /b 1

:no_git
echo   [ERREUR] git introuvable - installez-le :  winget install Git.Git
pause
exit /b 1

:: ----------------------------------------------------------
:: [2/7] Dependances du projet
:: ----------------------------------------------------------
:deps
echo.
echo [2/7] npm install - Electron, electron-builder, minifieurs et obfuscateurs ...
call npm install
if errorlevel 1 goto npm_fail
if not exist "node_modules\electron\dist\electron.exe" goto electron_fail
echo   [OK] node_modules en place, Electron installe.

:: ----------------------------------------------------------
:: [3/7] Cle fabricant
:: ----------------------------------------------------------
echo.
echo [3/7] Cle Ed25519 du fabricant - restera hors depot ...
if exist "vendor\vendor-keys.json" goto keys_ok
echo   Creation de la paire. Des maintenant, copiez vendor\vendor-keys.json
echo   sur une cle USB ou un disque chiffre : sans elle, plus d'emission.
node tools\keys.cjs
if errorlevel 1 goto keys_fail
:keys_ok
if not exist "src\shared\vendor-public.json" goto pubkey_fail
echo   [OK] Cles fabricant presentes.

:: ----------------------------------------------------------
:: [4/7] Auto-tests
:: ----------------------------------------------------------
echo.
echo [4/7] Auto-tests - ils travaillent dans un dossier jetable de %%TEMP%%
echo       et ne touchent ni a la licence reelle ni au registre vendeur.
choice /c ON /M "Lancer les auto-tests Console et coquille ?"
if errorlevel 2 goto android
call npm run selftest
if errorlevel 1 echo   [ATTENTION] auto-tests Console en echec - lire le resume.
call npm run shell:selftest
if errorlevel 1 echo   [ATTENTION] auto-tests coquille en echec - lire le resume.

:: ----------------------------------------------------------
:: [5/7] Chaine Android
:: ----------------------------------------------------------
:android
echo.
choice /c ON /M "Telecharger la chaine Android - JDK 17, build-tools 34, platform 35, environ 560 Mo ?"
if errorlevel 2 goto gitignore
call npm run android:setup
if errorlevel 1 echo   [ATTENTION] telechargement Android incomplet - relancer : npm run android:setup

:: ----------------------------------------------------------
:: [6/7] Git : ignore, index, commit
:: ----------------------------------------------------------
:gitignore
echo.
echo [6/7] Preparation du depot git ...
if not exist ".gitignore" goto write_ignore
findstr /i /r /c:"^vendor" .gitignore >nul 2>nul
if errorlevel 1 goto patch_ignore
echo   [OK] .gitignore protege deja vendor\
goto gitinit

:patch_ignore
echo   .gitignore ne couvrait pas vendor\ : lignes ajoutees.
(
echo vendor/
echo tools/android/
echo factory/.build/
echo factory/dist/
) >> .gitignore
goto gitinit

:write_ignore
echo   .gitignore absent : creation.
(
echo node_modules/
echo vendor/
echo tools/android/
echo factory/.build/
echo factory/dist/
echo dist/
echo pkg/
echo pkg2/
echo release/
echo shots/
echo *.log
echo .scratch*
) > .gitignore

:gitinit
git check-ignore -q "vendor/vendor-keys.json"
if errorlevel 1 goto not_ignored
if exist ".git" goto gitadd
git init -b main >nul 2>nul
if errorlevel 1 git init
echo   Depot git cree sur la branche main.

:gitadd
git add -A >nul 2>nul
for /f %%c in ('git ls-files --cached ^| find /c /v ""') do set FILECOUNT=%%c
echo   Fichiers suivis : !FILECOUNT!

set MISSING=
for %%f in (README.md STRUCTURE-PROJET.md PROMPT-RECREATION.md install-et-github.bat) do (
    git ls-files --cached --error-unmatch "%%f" >nul 2>nul || set MISSING=!MISSING! %%f
)
if not "!MISSING!"=="" goto missing

echo   [OK] README.md, STRUCTURE-PROJET.md, PROMPT-RECREATION.md et install-et-github.bat sont suivis.

git ls-files --cached | findstr /i /c:"vendor-keys.json" >nul
if not errorlevel 1 goto secrets
git ls-files --cached | findstr /i /c:"licences.json" >nul
if not errorlevel 1 goto secrets
git ls-files --cached | findstr /i /c:"android-keystore" >nul
if not errorlevel 1 goto secrets
git ls-files --cached | findstr /i /c:"tools/android/" >nul
if not errorlevel 1 goto secrets
echo   [OK] rien de sensible dans l'index : cle privee, registre clients, keystore, outils.

git config user.email >nul 2>nul
if errorlevel 1 goto ask_id
goto do_commit

:ask_id
echo.
echo Git a besoin d'une identite pour signer le commit.
set GITNAME=
set /p GITNAME=  Nom affiche, ex. SassOmar :
set GITEMAIL=
set /p GITEMAIL=  Adresse e-mail, ex. vente@sassomar.dz :
git config user.name "!GITNAME!"
git config user.email "!GITEMAIL!"

:do_commit
git commit -m "SassOmar : Console admin, coquille sous licence, usine exe et apk, docs structure + prompt + installateur" >nul 2>nul
if errorlevel 1 goto commit_note
echo   [OK] Commit cree.
goto github

:commit_note
echo   Rien a commiter - l'index est identique au dernier commit.
git status --short
goto github

:missing
echo   [ATTENTION] fichiers attendus absents de l'index : !MISSING!
echo             Verifiez leur presence dans %CD% puis relancez ce script.
pause
exit /b 1

:not_ignored
echo   [ERREUR] vendor\vendor-keys.json ne serait pas ignore - arret avant tout push.
echo            Corrigez .gitignore avec la ligne : vendor/
pause
exit /b 1

:secrets
echo   [ERREUR] un fichier sensible est suivi par git - arret avant le push.
echo            Le retirer de l'index sans le supprimer du disque :
echo              git rm --cached vendor/vendor-keys.json
echo              git rm --cached vendor/licences.json
echo            puis relancez ce script.
pause
exit /b 1

:: ----------------------------------------------------------
:: [7/7] Publication GitHub
:: ----------------------------------------------------------
:github
echo.
echo [7/7] Publication GitHub
where gh >nul 2>nul
if errorlevel 1 goto github_plain
gh auth status >nul 2>nul
if errorlevel 1 goto gh_login
set REPONAME=
set /p REPONAME=  Nom du depot a creer, ex. sassomar :
if "!REPONAME!"=="" goto no_repo_name
choice /c PN /M "Depot PRIVE (P) ou PUBLIC (N) ?"
if errorlevel 2 goto make_public
set VIS=--private
goto create_repo
:make_public
echo   Rappel : un depot PUBLIC expose le code de protection. Prive recommande.
set VIS=--public
:create_repo
echo   Creation et push vers https://github.com/.../!REPONAME! avec !VIS!
gh repo create "!REPONAME!" !VIS! --source . --remote origin --push
if errorlevel 1 goto push_fail
echo   [OK] Depot cree et pousse.
goto done

:gh_login
echo   GitHub CLI non connectee. Lancez d'abord :  gh auth login
goto github_plain

:github_plain
echo.
echo   1) Creez un depot VIDE sur https://github.com/new - type Prive,
echo      sans README, sans licence, sans .gitignore : tout vient d'ici.
echo   2) Collez son URL ci-dessous.
set REPOURL=
set /p REPOURL=  URL du depot, ex. https://github.com/utilisateur/sassomar.git :
if "!REPOURL!"=="" goto skip_push
git remote remove origin >nul 2>nul
git remote add origin "!REPOURL!"
git branch -M main
echo.
echo   Fichiers encore visibles contenant vendor ou keystore - la liste doit etre vide :
git ls-files --cached | findstr /i /c:"vendor" /c:"keystore"
choice /c ON /M "Pousser maintenant vers GitHub ?"
if errorlevel 2 goto skip_push
git push -u origin main
if errorlevel 1 goto push_fail
echo   [OK] Pousse sur !REPOURL!
goto done

:skip_push
echo   [SKIP] Poussee annulee. Le commit est pret ici. Plus tard :
echo          git remote add origin ^<URL^>
echo          git push -u origin main
goto done

:no_repo_name
echo   [ERREUR] nom de depot vide.
pause
exit /b 1

:push_fail
echo   [ERREUR] la poussee a echoue. Causes frequentes : identifiants GitHub,
echo            depot deja peuple, reseau bloque. Le travail local est preserve.
echo            Relancez simplement : git push -u origin main
pause
exit /b 1

:npm_fail
echo   [ERREUR] npm install a echoue - voir le message ci-dessus - reseau, proxy, antivirus.
pause
exit /b 1

:electron_fail
echo   [ERREUR] node_modules\electron\dist\electron.exe absent - le telechargement
echo            d'Electron a echoue. Relancez npm install en autorisant l'antivirus.
pause
exit /b 1

:keys_fail
echo   [ERREUR] node tools\keys.cjs a echoue.
pause
exit /b 1

:pubkey_fail
echo   [ERREUR] src\shared\vendor-public.json absent - lancez : npm run keys:init
pause
exit /b 1

:done
echo.
echo ==========================================================
echo   TERMINE
echo     - Ne perdez jamais vendor\vendor-keys.json : sans elle, aucune cle
echo       ne sera valable pour les versions deja livrees. Copie chiffre exigee.
echo     - vendor\licences.json contient noms et telephones de vos clients :
echo       ce fichier reste sur ce PC, il ne va pas sur GitHub.
echo     - Console :  npm start   - ou le raccourci "SassOmar Console" du Bureau
echo     - Usine CLI : npm run build:app -- --input "C:\chemin\du\saas" --name "Caisse"
echo     - Console emballee : npm run dist
echo       puis release\SassOmar-Setup-1.0.0.exe et SassOmar-Portable-1.0.0.exe
echo ==========================================================
pause
endlocal
