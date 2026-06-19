# Seasons Club — Manual de Despliegue y Operación

[![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)](https://angular.dev/)
[![Flask](https://img.shields.io/badge/Flask-3.0-000000?logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![SQLite](https://img.shields.io/badge/SQLite-desktop-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-dev-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)

Sistema POS interno para **Seasons Club**: comandas por mesa, facturación con IVA, subcuentas, cierre de caja por jornada, inventario e historial de ventas.

> **Este documento es el manual oficial de despliegue.** Para empaquetado desktop e instalación en PC nueva, consulte también [Checklist de Auditoría](docs/CHECKLIST_AUDITORIA.md) y [Guía de Empaquetado](docs/GUIA_EMPAQUETADO.md).

---

## Tabla de contenidos

1. [Descripción general](#1-descripción-general)
2. [Requisitos previos](#2-requisitos-previos)
3. [Estructura del repositorio](#3-estructura-del-repositorio)
4. [Base de datos: SQLite y PostgreSQL](#4-base-de-datos-sqlite-y-postgresql)
5. [Despliegue en entorno de desarrollo](#5-despliegue-en-entorno-de-desarrollo)
6. [Migración PostgreSQL → SQLite](#6-migración-postgresql--sqlite)
7. [Operación diaria](#7-operación-diaria)
8. [Variables de entorno](#8-variables-de-entorno)
9. [API REST](#9-api-rest)
10. [Arquitectura resumida](#10-arquitectura-resumida)
11. [Documentación complementaria](#11-documentación-complementaria)
12. [Autor y licencia](#12-autor-y-licencia)

---

## 1. Descripción general

| Capa | Tecnología |
|------|------------|
| Frontend | Angular 21, TypeScript, Bootstrap 5 |
| Backend | Flask 3, SQLAlchemy, JWT + bcrypt |
| Base de datos | **SQLite** (`backend/data/seasons.db`) en desktop / producción local |
| Base de datos (dev) | **PostgreSQL** opcional vía `DATABASE_URL` |
| Roles | `admin` (panel completo) · `mesero` (solo mesas) |

**Capacidades principales:** 20 mesas, comandas en tiempo real (polling 3 s), facturación con IVA 19%, subcuentas (Fase C), unión de mesas, cierre de caja por jornada, inventario, CRUD usuarios, impresión de tickets y reportes.

---

## 2. Requisitos previos

### Desarrollo (máquina del desarrollador)

| Requisito | Versión mínima | Verificación |
|-----------|----------------|--------------|
| **Python** | 3.12+ | `python3 --version` |
| **Node.js** | 20+ | `node --version` |
| **npm** | 10+ | `npm --version` |
| **Git** | opcional | `git --version` |
| **PostgreSQL** | 14+ | Solo si se usa modo dev con Postgres |

### Producción / desktop (PC del cliente)

| Requisito | Notas |
|-----------|-------|
| Windows 10/11 x64 | Objetivo del instalador |
| Python / Node | **No requeridos** tras empaquetado con PyInstaller + Inno Setup |
| Puerto **5000** | Backend (API + UI empaquetada) |
| Navegador moderno | Chrome / Edge recomendado |

---

## 3. Estructura del repositorio

```
seasons-club-app/
├── backend/                          # API Flask
│   ├── app.py                        # Punto de entrada, blueprints, seed
│   ├── config.py                     # DATABASE_URL, SECRET_KEY, BASE_DIR
│   ├── database.py                   # SQLAlchemy + PRAGMAs SQLite
│   ├── data/                         # ★ SQLite local (no versionar)
│   │   ├── seasons.db                # Base de datos operativa
│   │   ├── seasons.db-wal            # WAL journal (auto)
│   │   └── seasons.db-shm            # Shared memory (auto)
│   ├── models/                       # ORM: mesa, pedido, pedido_linea, etc.
│   ├── routes/                       # mesa_routes, admin_routes, auth
│   ├── services/                     # comanda, subcuenta, grupo_mesa, reporte
│   ├── static/
│   │   ├── uploads/                  # Imágenes de productos
│   │   └── frontend/                 # Angular compilado (solo empaquetado)
│   ├── migrations/                   # SQL legacy PostgreSQL (no usar en SQLite)
│   ├── migrate_pg_to_sqlite.py       # ETL Postgres → SQLite
│   └── requirements.txt
├── frontend/                         # SPA Angular
│   ├── src/app/                      # Componentes, servicios, guards
│   ├── src/environments/             # apiUrl dev / prod
│   └── dist/frontend/browser/        # Build de producción
├── docs/
│   ├── CHECKLIST_AUDITORIA.md        # Smoke test post-instalación
│   ├── GUIA_EMPAQUETADO.md           # PyInstaller + Inno Setup
│   ├── fase_c_backend.md             # Referencia técnica subcuentas
│   └── screenshots/
├── agents-hub/                       # Memoria para agentes / orquestación
├── backups/                          # Dumps pg_dump (recomendado, local)
└── README.md                         # Este manual
```

### Carpetas críticas en operación

| Ruta | Propósito | ¿Versionar en Git? |
|------|-----------|-------------------|
| `backend/data/seasons.db` | Toda la data operativa (SQLite) | **No** |
| `backend/static/uploads/` | Imágenes de inventario | Opcional |
| `backups/` | Respaldos manuales / pg_dump | **No** |
| `frontend/dist/` | Build Angular | **No** (generar con `npm run build`) |

---

## 4. Base de datos: SQLite y PostgreSQL

El backend es **agnóstico al motor**. La selección se hace solo con variables de entorno.

| Modo | Cuándo usar | Configuración |
|------|-------------|---------------|
| **SQLite** (default) | Desktop, demo, PC del cliente | Sin `DATABASE_URL` → `backend/data/seasons.db` |
| **PostgreSQL** | Desarrollo con data histórica | `export DATABASE_URL=postgresql://...` |

### Comportamiento SQLite

- Archivo único: `backend/data/seasons.db`
- PRAGMAs activos: `foreign_keys=ON`, `journal_mode=WAL`
- Esquema creado automáticamente al arrancar (`db.create_all()`)
- Usuarios demo creados si no existen (admin + mesero)

### Backup recomendado (SQLite)

```bash
# Con backend detenido (o en horario sin operación)
cp backend/data/seasons.db backups/seasons_$(date +%Y%m%d).db
```

---

## 5. Despliegue en entorno de desarrollo

### 5.1 Clonar e instalar dependencias

```bash
git clone https://github.com/TU_USUARIO/seasons-club-app.git
cd seasons-club-app
```

### 5.2 Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Linux / macOS / WSL
# .venv\Scripts\activate           # Windows

pip install -r requirements.txt
```

**Modo SQLite (default):**

```bash
python app.py
```

**Modo PostgreSQL (dev):**

```bash
export DATABASE_URL="postgresql://postgres:TU_PASSWORD@localhost:5432/seasons_club_db"
python app.py
```

Verificar:

- Backend: [http://localhost:5000](http://localhost:5000) → *Seasons Club Backend Funcionando*
- API base: `http://localhost:5000/api`

Seed opcional (mesas + productos demo):

```bash
curl http://localhost:5000/api/seed
```

### 5.3 Frontend

```bash
cd frontend
npm install
npm start
```

- App: [http://localhost:4200](http://localhost:4200)
- Proxy dev: `/api` y `/static` → `http://localhost:5000` (`proxy.conf.json`)
- Config API: `frontend/src/environments/environment.ts`

### 5.4 Build de producción (frontend)

```bash
cd frontend
npm run build
```

Salida: `frontend/dist/frontend/browser/`

> Antes de empaquetar, actualizar `environment.prod.ts` con `apiUrl: 'http://localhost:5000/api'`.

---

## 6. Migración PostgreSQL → SQLite

Ejecutar **después** de un backup con `pg_dump`.

### 6.1 Respaldo de seguridad (obligatorio)

```bash
pg_dump -U postgres -d seasons_club_db \
  --format=custom \
  --file=backups/seasons_club_$(date +%Y%m%d).dump
```

### 6.2 Dry-run (conteo de filas)

```bash
cd backend
export DATABASE_URL="postgresql://postgres:PASSWORD@localhost:5432/seasons_club_db"
python3 migrate_pg_to_sqlite.py --dry-run
```

### 6.3 Migración real

```bash
python3 migrate_pg_to_sqlite.py -y
```

El script:

1. Recrea esquema en `backend/data/seasons.db`
2. Copia tablas en orden de FKs
3. Muestra conteo por tabla (origen vs destino)

### 6.4 Validar

```bash
unset DATABASE_URL    # fuerza SQLite
python app.py
# Ejecutar docs/CHECKLIST_AUDITORIA.md
```

---

## 7. Operación diaria

### Credenciales demo

| Rol | Email | Contraseña | Acceso |
|-----|-------|------------|--------|
| Admin | `admin@seasonsclub.com` | `admin1` | Mesas + inventario + historial + cierre + usuarios |
| Mesero | `mesero@seasonsclub.com` | `mesero1` | Solo mapa de mesas |

### Flujo POS

1. **Abrir comanda** en mesa LIBRE → estado OCUPADA.
2. **Agregar productos** del catálogo; cuenta sincronizada cada 3 s.
3. **Dividir cuenta** (opcional): pestañas por subcuenta; cobro independiente.
4. **Cobrar** (Efectivo / Transferencia) → ticket con IVA 19%.
5. **Cierre de caja** (admin): consultar jornada → **Cerrar caja** al fin del turno.

### IVA en ticket

| Concepto | Fórmula |
|----------|---------|
| Subtotal | `total ÷ 1.19` |
| IVA (19%) | `total − subtotal` |
| Total | Monto cobrado |

### Jornada operativa

La jornada **no reinicia a medianoche**. Se define por el último `corte_caja`. Ideal para turnos nocturnos que cruzan las 00:00.

---

## 8. Gestión de Impuestos Configurables

El sistema permite configurar impuestos (IVA, Impoconsumo) desde una tabla en base de datos,
sin hardcodear tasas en el código. Los cambios se reflejan al instante.

### Estrategia

| Componente | Descripción |
|------------|-------------|
| Tabla `impuesto` | Almacena nombre, tasa (%), si es global o por categoría, activo/inactivo |
| Tabla `categoria_impuesto` | Asigna impuestos a categorías específicas de productos |
| Seed automático | IVA 19% (global) + Impoconsumo 8% (Licores/Botellas/Cocteles) al iniciar |
| Admin UI | CRUD completo en `/impuestos` con PIN de seguridad |

### API

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `GET` | `/api/impuestos` | Listar todos los impuestos (admin JWT) |
| `POST` | `/api/impuestos` | Crear impuesto (admin + CSRF) |
| `PUT` | `/api/impuestos/:id` | Actualizar impuesto (admin + CSRF) |
| `DELETE` | `/api/impuestos/:id` | Eliminar impuesto (admin + CSRF) |

### Archivos involucrados

- `backend/models/impuesto.py` — modelo ORM
- `backend/services/impuesto_service.py` — cálculo dinámico, seed
- `backend/routes/impuesto_routes.py` — CRUD endpoints
- `frontend/src/app/models/impuesto.model.ts` — interfaz TypeScript
- `frontend/src/app/services/impuestos.service.ts` — servicio HTTP
- `frontend/src/app/components/impuestos/` — componente admin

### Desglose en ticket

Cuando el usuario revela el total (toggle de visibilidad), el ticket muestra:
- Subtotal (sin IVA)
- IVA (tasa configurable vía DB)
- Total (con impuestos incluidos)

---

## 9. Seguridad Reforzada — Protección CSRF

El sistema implementa **Double Submit Cookie Pattern** (OWASP recomendado para SPAs)
para proteger todas las rutas POST/PATCH/PUT/DELETE contra ataques CSRF.

### Estrategia

| Componente | Descripción |
|------------|-------------|
| Cookie `csrf_token` | Establecida por el backend en TODAS las respuestas, firmada con HMAC-SHA256 |
| Header `X-CSRF-Token` | El frontend replica la cookie aquí en cada petición mutante |
| Decorador `@csrf_required` | Backend valida que cookie === header; 403 si no |
| `SameSite=Strict` | El navegador bloquea la cookie en peticiones cross-site |

### Rutas protegidas

Todas las rutas POST/PATCH/PUT/DELETE bajo `/api/*` requieren un token CSRF válido.
Los métodos GET, HEAD y OPTIONS no se validan (no mutan datos).

### Archivos involucrados

- `backend/services/csrf_service.py` — generación, validación y decorador
- `backend/app.py` — middleware `@app.after_request` que establece la cookie
- `frontend/src/app/interceptors/csrf.interceptor.ts` — interceptor Angular que replica cookie → header

### Nota para despliegue

La cookie CSRF se establece con `secure=False` por defecto (HTTP). En producción con HTTPS,
cambiar a `secure=True` en `backend/app.py` dentro de la función `establecer_csrf_cookie()`.

---

## 9. Variables de entorno

| Variable | Default | Descripción |
|----------|---------|-------------|
| `DATABASE_URL` | SQLite en `backend/data/seasons.db` | URI SQLAlchemy (Postgres en dev) |
| `SQLITE_DEST_URL` | `sqlite:///.../seasons.db` | Destino del script de migración |
| `SECRET_KEY` | Valor en `config.py` | Firma JWT (cambiar en producción) |
| `SEASONS_DATA_DIR` | — | Carpeta de datos en empaquetado desktop |

---

## 9. API REST

Base URL: `http://localhost:5000/api`

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `POST` | `/login` | Autenticación JWT |
| `GET` | `/mesas` | Lista de mesas |
| `GET` | `/mesas/:id/consumo` | Cuenta abierta (polling) |
| `POST` | `/mesas/:id/agregar` | Agregar producto |
| `POST` | `/mesas/:id/precio` | Modificar precio de artículo (requiere `pin` en body, 403 si inválido) |
| `GET` | `/auditoria` | Historial de auditoría (admin JWT, paginado `?limite=&offset=`) |
| `POST` | `/mesas/:id/separar` | Crear subcuenta |
| `POST` | `/mesas/unir` | Unir mesas |
| `POST` | `/facturas` | Facturar (opcional `pedido_id` subcuenta; requiere cuenta principal liquidada primero) |
| `GET` | `/reporte/diario` | Totales jornada actual |
| `POST` | `/reporte/cierre` | Corte de caja |
| `GET` | `/historial-ventas` | Historial filtrable (?limite=&offset=&mesa_id=) · Exportar a Excel desde frontend con SheetJS |
| `GET/POST` | `/usuarios` | CRUD usuarios (admin) |
| `GET` | `/productos` | Catálogo / inventario |
| `DELETE` | `/mesas/:id/subcuentas/:id` | Eliminar subcuenta pendiente (Fase 2 UX) |
| `GET` | `/auditoria` | Historial de auditoría (admin JWT, paginado) |

Documentación técnica subcuentas: [docs/fase_c_backend.md](docs/fase_c_backend.md)

---

## 10. Arquitectura resumida

```mermaid
flowchart TB
    subgraph FE["Angular 21"]
        Login[Login JWT]
        Mesas[MesasComponent\npolling 3s]
        Admin[Inventario / Cierre / Historial]
    end
    subgraph BE["Flask 3"]
        Routes[routes + services]
        ORM[SQLAlchemy ORM]
    end
    subgraph DB["Persistencia"]
        SQLite[(seasons.db\nSQLite default)]
        PG[(PostgreSQL\nsolo dev)]
    end
    FE -->|HTTP /api| Routes
    Routes --> ORM
    ORM --> SQLite
    ORM -.-> PG
```

**Servicios clave:** `comanda_service`, `subcuenta_service`, `grupo_mesa_service`, `reporte_service`.

**Fuente de verdad de ítems:** tabla `pedido_linea` (UUID por línea).

---

## 11. Documentación complementaria

| Documento | Contenido |
|-----------|-----------|
| [docs/CHECKLIST_AUDITORIA.md](docs/CHECKLIST_AUDITORIA.md) | Smoke test tras instalación en PC nueva |
| [docs/GUIA_EMPAQUETADO.md](docs/GUIA_EMPAQUETADO.md) | PyInstaller + Inno Setup paso a paso |
| [docs/fase_c_backend.md](docs/fase_c_backend.md) | Subcuentas y cierre inteligente |
| [agents-hub/project_memory.json](agents-hub/project_memory.json) | Estado técnico del proyecto |

---

## 12. Autor y licencia

**Camilo Martinez Galarza** — Desarrollo full-stack (Angular + Flask)

Proyecto privado / portafolio. Consultar al autor antes de uso comercial o redistribución.

---

*Última actualización del manual: mayo 2026 · Versión app: 1.1.0*
