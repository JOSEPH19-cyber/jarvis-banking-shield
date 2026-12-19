# Procédure Git commune

Rien de ce qui suit n'a été exécuté. Chaque commande qui crée une branche, une étiquette ou un push doit d'abord être validée par l'équipe.

Interdits : `push --force` (y compris `--force-with-lease`), `reset --hard` sur une branche partagée, réécriture d'historique publié, fusion automatique non relue, copie d'un dossier de projet par-dessus un autre.

## 1. Version de référence

| Élément | Valeur |
|---|---|
| Dépôt de référence | `https://github.com/JOSEPH19-cyber/jarvis-banking-shield.git` (public) |
| Branche | `feat/integration-backend` |
| Commit | `f45818828ac529a58628497ea75358c05b2dae1a` |
| Arbre du commit | `e4050942e291f1deeeae2ee85c8ee3fc178c83f9` |
| Fichiers suivis | 126 |
| État au 19/12/2026 | Poussé sur GitHub (10:22). Poste local identique au commit, sans modification non commitée. |

Ancien dépôt backend : `Grace1026-bip/JARVIS-Banking-Shield` (privé), un seul commit `8c982585594b756b2692bc960c98998fe786cc5e`. Ses fichiers sont à la racine (`jarvis/`, `tests/`). Dans la référence, ils sont sous `backend/`. Leur contenu est identique.

Le dépôt contenant la version intégrée la plus récente est celui de JOSEPH19-cyber. Il est proposé comme dépôt commun, sous réserve de validation humaine. Le développeur Codex doit y obtenir les droits de collaborateur, ou travailler par fork et demande de fusion.

## 2. Mise en place (à valider, une seule fois)

Sur le poste de référence (Claude Code) :

```powershell
cd D:\jarvis-banking-shield
git fetch origin
git status                                   # doit être propre
git rev-parse HEAD                           # doit afficher f45818828ac5...
git tag -a handoff-base-2026-12-19 f45818828ac529a58628497ea75358c05b2dae1a -m "Base commune de passation"
git push origin handoff-base-2026-12-19
git switch -c integration f45818828ac529a58628497ea75358c05b2dae1a
git push -u origin integration
git switch -c claude/lot-b integration
git push -u origin claude/lot-b
```

Sur le poste Codex, dans un nouveau dossier :

```powershell
git clone https://github.com/JOSEPH19-cyber/jarvis-banking-shield.git jarvis-banking-shield-commun
cd jarvis-banking-shield-commun
git fetch --tags
git rev-parse handoff-base-2026-12-19^{commit}   # f45818828ac529a58628497ea75358c05b2dae1a
git switch -c codex/lot-a origin/integration
git push -u origin codex/lot-a
```

Ne jamais cloner dans l'ancien dossier, ni copier l'ancien dossier par-dessus le nouveau.

## 3. Sauvegarde des anciens travaux de Codex

Dans l'ancien dépôt, avant toute autre action :

```powershell
git status
git switch -c backup/codex-avant-passation-2026-12-19
git add -A
git commit -m "Sauvegarde avant passation"   # seulement s'il y a des changements, et sans secret ni .venv
git bundle create ..\codex-ancien-depot.bundle --all
git bundle verify ..\codex-ancien-depot.bundle
```

Contrôler `git status` avant `git add -A` : `.env`, `.venv`, `var/` et les bases SQLite doivent être ignorés (le `.gitignore` du backend les exclut).

Pour reporter un travail utile de l'ancien dépôt vers `codex/lot-a`, il faut tenir compte du décalage de dossier :

```powershell
# Dans l'ancien dépôt
git format-patch 8c982585594b756b2692bc960c98998fe786cc5e..backup/codex-avant-passation-2026-12-19 -o ..\patches-codex
# Dans le nouveau dépôt, sur codex/lot-a
git am --3way --directory=backend ..\patches-codex\*.patch
```

Chaque correctif est relu avant application. Une modification qui recrée une fonctionnalité déjà présente dans la référence n'est pas reportée.

## 4. Branches

| Branche | Rôle | Qui écrit |
|---|---|---|
| `main` | Versions stables présentées | Fusion depuis `integration` uniquement, après validation de l'équipe |
| `integration` | Intégration commune | Fusions relues depuis les branches de lot |
| `codex/lot-a` | Tâches A1 à A8 | Codex |
| `claude/lot-b` | Tâches B1 à B10 | Claude Code |
| `feat/integration-backend` | Historique, figée | personne |

Des branches courtes par tâche (`codex/a3-auth-operateur`) sont possibles. Elles partent de la branche de lot et y reviennent.

## 5. Commits

- Un commit par changement cohérent, avec un message en français à l'impératif et l'identifiant de tâche : `A3 : exiger un jeton opérateur pour démarrer un rejeu (opt-in)`.
- Pas de fichiers générés (`dist/`, `node_modules/`, `.venv/`, `*.sqlite3`, `*.tsbuildinfo`, `*.zip`), ni de secrets.
- Un changement de contrat API est commité avec `API_CONTRACT.md`, `openapi.json` et `docs/handoff/API_INTEGRATION.md`.

## 6. Synchronisation régulière

Au moins à chaque début de session, et après chaque fusion dans `integration` :

```powershell
git fetch origin
git switch codex/lot-a          # ou claude/lot-b
git merge --no-ff origin/integration
```

On fusionne au lieu de rebaser, ce qui n'exige jamais de push forcé. En cas de conflit, voir la section 9.

## 7. Revue et fusion

1. Pousser la branche de lot et ouvrir une demande de fusion vers `integration`.
2. Remplir dans la description : tâches couvertes, fichiers touchés, contrat modifié (oui/non), commandes exécutées et résultats réels.
3. L'autre développeur relit. Il vérifie en particulier qu'aucun fichier de son lot n'est touché.
4. Fusion manuelle, en commit de fusion (pas de fusion automatique, pas de squash d'un historique partagé).
5. Annoncer le SHA fusionné à l'autre développeur.

## 8. Tests de régression avant chaque fusion

Depuis un état propre de la branche à fusionner, déjà synchronisée avec `integration` :

```powershell
cd backend;  .\.venv\Scripts\python.exe -m pytest
cd ..\frontend; npm ci; npm run typecheck; npm run build
npm test                          # dès que B4 est fusionné
```

Ensuite, recette manuelle courte en mode `api` :

- `/health` répond `ok` ;
- un rejeu de secours va jusqu'à `complete` ;
- avec un secret SOC : une demande, Valider, état `executed` ;
- les 11 pages s'ouvrent sans erreur dans la console du navigateur.

Une fusion avec un test en échec est refusée, sauf si l'échec est documenté, préexistant et accepté par l'équipe.

## 9. Résolution des conflits

- Le propriétaire du fichier (PARALLEL_WORK_PLAN.md section 2) résout le conflit. Si le fichier appartient à l'autre lot, s'arrêter et le contacter.
- Ne jamais garder en bloc « la version de l'autre » ou « la mienne » pour un fichier entier. Résoudre bloc par bloc, puis relancer les tests de la section 8.
- `backend/openapi.json` en conflit : ne pas fusionner à la main. Régénérer depuis l'application fusionnée, puis vérifier le diff.
- `package-lock.json` en conflit : garder la version de `integration`, puis lancer `npm install` sur la branche de B (seul propriétaire).
- Si un doute subsiste, abandonner la fusion (`git merge --abort`) et en discuter.

## 10. Retour à une version stable

- À chaque état démontrable de `integration` : `git tag -a demo-stable-N <sha> -m "..."`, puis `git push origin demo-stable-N`.
- Pour annuler une fusion déjà publiée : `git revert -m 1 <sha-de-fusion>`, puis une nouvelle demande de fusion. Pas de `reset` sur une branche partagée.
- Pour une démonstration en urgence : `git switch --detach demo-stable-N` dans un clone séparé.

## 11. Transfert sans GitHub

Ordre de préférence : clone GitHub, puis bundle Git, puis ZIP.

**Bundle**, qui conserve l'historique, les branches et les étiquettes :

```powershell
git bundle create jarvis-reference.bundle feat/integration-backend main   # ajouter handoff-base-2026-12-19 si l'étiquette existe
git bundle verify jarvis-reference.bundle
Get-FileHash jarvis-reference.bundle -Algorithm SHA256   # transmettre l'empreinte par un autre canal
# Réception
git clone jarvis-reference.bundle jarvis-banking-shield-commun
git -C jarvis-banking-shield-commun rev-parse feat/integration-backend   # f45818828ac529a58628497ea75358c05b2dae1a
```

**ZIP**, en dernier recours. Il est produit par Git et ne contient que les 126 fichiers suivis : aucun secret, aucun `.venv`, aucun `node_modules`, aucun cache, aucune base SQLite, ni `elites.zip`.

```powershell
git archive --format=zip --prefix=jarvis-banking-shield/ -o jarvis-f458188.zip f45818828ac529a58628497ea75358c05b2dae1a
Get-FileHash jarvis-f458188.zip -Algorithm SHA256
```

Vérification à la réception. L'arbre doit valoir `e4050942e291f1deeeae2ee85c8ee3fc178c83f9`, ce qui a été vérifié pendant l'audit sur un aller-retour ZIP.

```powershell
Expand-Archive jarvis-f458188.zip -DestinationPath verif
cd verif\jarvis-banking-shield
git init
git -c core.autocrlf=false add -A
git -c core.autocrlf=false -c user.name=verif -c user.email=verif@local commit -m verif
git rev-parse HEAD^{tree}
```

Ne jamais compresser le dossier de travail à la main. Il contient `elites.zip` (24,7 Mo, avec un `.git` et deux `.venv`), `backend/.venv`, `backend/var/dev.sqlite3` (26 Mo), `node_modules` et `dist`.

Si le poste de référence a des modifications non commitées au moment du transfert, ce qui n'était pas le cas le 19/12, il faut les commiter sur une branche dédiée et transférer cette branche. Le stash et la copie de fichiers sont exclus.
