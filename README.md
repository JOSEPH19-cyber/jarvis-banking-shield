# JARVIS Banking Shield

Prototype de cyber-résilience bancaire sur données entièrement synthétiques.

| Dossier | Contenu |
|---|---|
| [backend/](backend/) | API FastAPI : simulateur, détection, Predictive Shield et agent JARVIS ([README](backend/README.md), [contrat API](backend/API_CONTRACT.md)) |
| [frontend/](frontend/) | Console SOC React aux couleurs Rawbank ([README](frontend/README.md)) |

## Lancer l'ensemble en local (PowerShell)

**1. Backend** (Python 3.11 ou ultérieur), depuis `backend/` :

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -e '.[test]'
$env:JARVIS_CORS_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173'
# Facultatif, pour la validation SOC : $env:JARVIS_SOC_TOKEN = Read-Host -MaskInput 'Secret SOC (24 caractères min.)'
.\.venv\Scripts\python.exe -m uvicorn jarvis.api:app --host 127.0.0.1 --port 8000
```

**2. Frontend**, depuis `frontend/` :

```powershell
npm install
$env:VITE_DATA_MODE = 'api'
npm run dev
```

Ouvrir l'adresse affichée par Vite, puis cliquer sur **Démarrer**. Si Vite choisit un autre port que 5173,
ajouter cette origine exacte à `JARVIS_CORS_ORIGINS` avant de démarrer le backend. Le mode de données peut
aussi être changé dans **Paramètres → État des connexions**.

## Tests

- Backend : `.\.venv\Scripts\python.exe -m pytest` dans `backend/`, et la recette [MANUAL_TESTS.md](backend/MANUAL_TESTS.md).
- Frontend : `npm run typecheck` et `npm run build` dans `frontend/`.
