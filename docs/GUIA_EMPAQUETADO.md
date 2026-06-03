# Guía de empaquetado desktop — Seasons Club App

Plan paso a paso para generar un instalador Windows **todo en uno** (Backend Flask + Frontend Angular + SQLite), usando **PyInstaller** e **Inno Setup**.

**Estado:** listo para ejecutar cuando el cliente apruebe · **Fecha:** mayo 2026  
**Plataforma objetivo:** Windows 10/11 (64 bits)

---

## Visión general

```mermaid
flowchart LR
    subgraph Build["Fase de compilación"]
        A[ng build production] --> B[Static files dist/]
        C[PyInstaller app.py] --> D[seasons-backend.exe]
    end
    subgraph Bundle["Instalador Inno Setup"]
        B --> E[Carpeta instalación]
        D --> E
        F[seasons.db template] --> E
        E --> G[SeasonsClubSetup.exe]
    end
    subgraph Runtime["PC del cliente"]
        G --> H[Backend :5000]
        H --> I[Sirve API + Angular static]
        I --> J[Navegador / WebView]
    end
```

**Decisión de arquitectura:** Flask sirve el frontend compilado como archivos estáticos y la API bajo `/api`. Una sola aplicación, un solo puerto (**5000**), base de datos SQLite en carpeta de datos del usuario.

---

## Requisitos en la máquina de build

| Herramienta | Versión mínima | Uso |
|-------------|----------------|-----|
| Windows 10/11 x64 | — | Entorno de compilación |
| Python | 3.12+ | Backend + PyInstaller |
| Node.js | 20+ | Compilar Angular |
| Inno Setup | 6.x | Generar instalador `.exe` |
| Git | opcional | Clonar repositorio |

---

## Fase 0 — Preparación del repositorio

### 0.1 Ajustar `environment.prod.ts` para desktop

Antes del build de producción, la API debe apuntar al backend local:

```typescript
// frontend/src/environments/environment.prod.ts
export const environment = {
  produccion: true,
  apiUrl: 'http://localhost:5000/api',
  serverUrl: 'http://localhost:5000',
};
```

### 0.2 Servir Angular desde Flask (cambio único en backend)

Añadir en `backend/app.py` (después de registrar blueprints):

```python
import os
from flask import send_from_directory

FRONTEND_DIST = os.path.join(
    os.path.dirname(__file__), 'static', 'frontend'
)

@app.route('/', defaults={'path': ''})
@app.route('/<path:path>')
def servir_frontend(path):
    if path.startswith('api/') or path.startswith('static/uploads'):
        return jsonify({'error': 'Not found'}), 404
    if path and os.path.isfile(os.path.join(FRONTEND_DIST, path)):
        return send_from_directory(FRONTEND_DIST, path)
    return send_from_directory(FRONTEND_DIST, 'index.html')
```

> Ejecutar este cambio **antes** del empaquetado. No afecta la lógica de negocio.

### 0.3 Ruta SQLite en desktop (recomendado)

En `config.py`, para modo empaquetado usar `%APPDATA%`:

```python
def _default_sqlite_uri() -> str:
    if os.getenv('SEASONS_DATA_DIR'):
        data_dir = Path(os.environ['SEASONS_DATA_DIR'])
    elif getattr(sys, 'frozen', False):
        data_dir = Path(os.environ.get('APPDATA', BASE_DIR)) / 'SeasonsClub'
    else:
        data_dir = BASE_DIR / 'data'
    data_dir.mkdir(parents=True, exist_ok=True)
    return f'sqlite:///{(data_dir / "seasons.db").as_posix()}'
```

---

## Fase 1 — Compilar frontend

```powershell
cd frontend
npm ci
npm run build
```

Salida esperada: `frontend/dist/frontend/browser/`

### Copiar al backend

```powershell
cd ..
Remove-Item -Recurse -Force backend\static\frontend -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force backend\static\frontend
Copy-Item -Recurse frontend\dist\frontend\browser\* backend\static\frontend\
```

Verificar que exista `backend/static/frontend/index.html`.

---

## Fase 2 — Empaquetar backend con PyInstaller

### 2.1 Instalar dependencias de build

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
pip install pyinstaller
```

> `psycopg2-binary` es opcional en desktop; puede excluirse del spec si no migráis desde Postgres en el cliente.

### 2.2 Crear `backend/seasons-backend.spec`

```python
# -*- mode: python ; coding: utf-8 -*-
import os
from PyInstaller.utils.hooks import collect_submodules

block_cipher = None
backend_dir = os.path.abspath('.')

datas = [
    (os.path.join(backend_dir, 'static', 'frontend'), 'static/frontend'),
    (os.path.join(backend_dir, 'static', 'uploads'), 'static/uploads'),
]

hiddenimports = collect_submodules('sqlalchemy') + [
    'engineio.async_drivers.threading',
    'bcrypt',
    'jwt',
]

a = Analysis(
    ['app.py'],
    pathex=[backend_dir],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['psycopg2'],  # opcional en desktop puro SQLite
    noarchive=False,
)
pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)
exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name='seasons-backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=True,  # False cuando estabilice; True ayuda a depurar
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
```

### 2.3 Compilar

```powershell
pyinstaller seasons-backend.spec --clean --noconfirm
```

Salida: `backend/dist/seasons-backend.exe`

### 2.4 Probar el ejecutable

```powershell
cd dist
.\seasons-backend.exe
```

Abrir `http://localhost:5000` → debe cargar login Angular y responder API.

---

## Fase 3 — Instalador con Inno Setup

### 3.1 Crear `packaging/SeasonsClubSetup.iss`

```iss
#define MyAppName "Seasons Club POS"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "Seasons Club"
#define MyAppExeName "seasons-backend.exe"

[Setup]
AppId={{A1B2C3D4-E5F6-7890-ABCD-EF1234567890}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={autopf}\SeasonsClub
DefaultGroupName={#MyAppName}
OutputDir=..\dist-installer
OutputBaseFilename=SeasonsClubSetup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=admin
ArchitecturesInstallIn64BitMode=x64

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"

[Tasks]
Name: "desktopicon"; Description: "Crear acceso directo en el escritorio"; GroupDescription: "Accesos directos:"

[Files]
Source: "..\backend\dist\seasons-backend.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\backend\static\uploads\*"; DestDir: "{app}\static\uploads"; Flags: ignoreversion recursesubdirs createallsubdirs skipifsourcedoesntexist

[Dirs]
Name: "{userappdata}\SeasonsClub"; Permissions: users-modify

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Iniciar Seasons Club ahora"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
  begin
    { Datos del usuario: SQLite vive fuera del Program Files }
    SetEnvironmentVariable('SEASONS_DATA_DIR', ExpandConstant('{userappdata}\SeasonsClub'));
  end;
end;
```

### 3.2 Compilar instalador

1. Abrir **Inno Setup Compiler**.
2. Abrir `packaging/SeasonsClubSetup.iss`.
3. Menú **Build → Compile**.
4. Salida: `dist-installer/SeasonsClubSetup.exe`

---

## Fase 4 — Script de arranque (opcional)

Para abrir el navegador automáticamente, crear `packaging/iniciar-seasons.bat`:

```bat
@echo off
set SEASONS_DATA_DIR=%APPDATA%\SeasonsClub
start "" "%~dp0seasons-backend.exe"
timeout /t 3 /nobreak >nul
start "" "http://localhost:5000"
```

Referenciar este `.bat` en el acceso directo de Inno Setup en lugar del `.exe` directo.

---

## Fase 5 — Migración de datos (PC con Postgres existente)

Solo si el cliente ya tiene data en PostgreSQL:

```powershell
$env:DATABASE_URL = "postgresql://postgres:PASSWORD@localhost:5432/seasons_club_db"
cd backend
python migrate_pg_to_sqlite.py -y
Copy-Item data\seasons.db $env:APPDATA\SeasonsClub\seasons.db
```

Antes: `pg_dump` de seguridad (ver README).

---

## Orden de ejecución rápido (cheat sheet)

```text
1. Ajustar environment.prod.ts → localhost:5000
2. (Opcional) Patch Flask para servir static frontend
3. cd frontend && npm ci && npm run build
4. Copiar dist → backend/static/frontend
5. cd backend && pyinstaller seasons-backend.spec
6. Probar dist/seasons-backend.exe
7. Compilar SeasonsClubSetup.iss en Inno Setup
8. Instalar en VM limpia Windows
9. Ejecutar docs/CHECKLIST_AUDITORIA.md
```

---

## Solución de problemas frecuentes

| Síntoma | Causa probable | Solución |
|---------|----------------|----------|
| Pantalla en blanco en `/` | Frontend no copiado al bundle | Verificar `static/frontend/index.html` en datas del spec |
| `database is locked` | Dos instancias del backend | Cerrar procesos duplicados; WAL ya activo en `database.py` |
| API 404 en `/api/*` | Ruta catch-all captura API | Catch-all debe excluir prefijo `api/` |
| CORS en desktop | Origen distinto a localhost | Servir front y API desde mismo puerto 5000 |
| Antivirus bloquea `.exe` | PyInstaller sin firma | Firmar código o whitelist temporal en pruebas |
| Imágenes rotas | `uploads` no incluido | Añadir carpeta a `datas` en spec |

---

## Mejoras futuras (post v1 desktop)

- Firmar ejecutable con certificado de código (Authenticode).
- `console=False` en PyInstaller para ocultar ventana CMD.
- WebView2 embebido (Tauri / Electron) en lugar de navegador externo.
- Actualizador automático (Inno Setup + versión en JSON remoto).
- Backup programado de `%APPDATA%\SeasonsClub\seasons.db`.

---

*Documentos relacionados: [Manual de Despliegue](../README.md) · [Checklist de Auditoría](./CHECKLIST_AUDITORIA.md)*
