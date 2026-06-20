# Seasons Club — Manual de Despliegue y Operación

[![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)](https://angular.dev/)
[![Flask](https://img.shields.io/badge/Flask-3.0-000000?logo=flask&logoColor=white)](https://flask.palletsprojects.com/)
[![SQLite](https://img.shields.io/badge/SQLite-desktop-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)

Sistema POS interno para **Seasons Club**: comandas por mesa, subcuentas, unión/desunión de mesas, cierre de caja por jornada, inventario, historial de ventas, impresión de tickets y apertura automática de cajón monedero.

> **Este documento es el manual oficial de despliegue.** Para empaquetado desktop e instalación en PC nueva, consulte también [Checklist de Auditoría](docs/CHECKLIST_AUDITORIA.md) y [Guía de Empaquetado](docs/GUIA_EMPAQUETADO.md).

---

## Tabla de contenidos

1. [Descripción general](#1-descripción-general)
2. [Requisitos previos](#2-requisitos-previos)
3. [Estructura del repositorio](#3-estructura-del-repositorio)
4. [Base de datos: SQLite](#4-base-de-datos-sqlite)
5. [Despliegue en entorno de desarrollo](#5-despliegue-en-entorno-de-desarrollo)
6. [Operación diaria](#6-operación-diaria)
7. [Seguridad CSRF](#7-seguridad-csrf)
8. [Variables de entorno](#8-variables-de-entorno)
9. [API REST](#9-api-rest)
10. [Arquitectura resumida](#10-arquitectura-resumida)
11. [Documentación complementaria](#11-documentación-complementaria)
12. [Autor y licencia](#12-autor-y-licencia)

---

## 1. Descripción general

| Capa | Tecnología |
|------|------------|
| Frontend | Angular 21, TypeScript |
| Backend | Flask 3, SQLAlchemy, JWT + bcrypt |
| Base de datos | **SQLite** (`backend/data/seasons.db`) — producción local |
| Roles | `admin` (panel completo) · `mesero` (solo mesas) |

**Capacidades principales:** 20 mesas, comandas en tiempo real (polling 3 s), facturación sin IVA, subcuentas (división de cuentas), unión y desunión de mesas, cierre de caja por jornada, inventario con alertas de stock bajo, CRUD usuarios, impresión de tickets, apertura automática de cajón monedero (ESC/POS), y protección CSRF.

### Novedades de este ciclo

| Feature | Descripción |
|---------|-------------|
| 🧾 **Sin IVA** | Eliminación total del módulo de impuestos. Las facturas solo muestran el total. |
| 🔓 **Liberación automática de mesa** | Al pagar la última subcuenta o cuenta principal, la mesa pasa a `LIBRE` automáticamente. |
| 🔗 **Desunión de mesas** | Botón "Separar mesas" dentro del modal de una mesa agrupada. Los items vuelven a su mesa de origen por `mesa_origen_id`. |
| 🏧 **Cajón monedero** | Apertura manual (dashboard + modal mesa) y automática al pagar. Comando ESC/POS `\x1B\x70\x00\x19\xFA` con detección de impresora. |
| 🛡️ **CSRF** | Double Submit Cookie Pattern protegiendo todas las rutas mutantes. |

---

## 2. Requisitos previos

### Desarrollo (máquina del desarrollador)

| Requisito | Versión mínima | Verificación |
|-----------|----------------|--------------|
| **Python** | 3.12+ | `python3 --version` |
| **Node.js** | 20+ | `node --version` |
| **npm** | 10+ | `npm --version` |
| **Git** | opcional | `git --version` |

### Producción / desktop (PC del cliente)

| Requisito | Notas |
|-----------|-------|
| Windows 10/11 x64 | Objetivo del instalador |
| Python / Node | **No requeridos** tras empaquetado con PyInstaller + Inno Setup |
| Puerto **5000** | Backend (API + UI empaquetada) |
| Navegador moderno | Chrome / Edge recomendado |
| Impresora térmica | USB o red, compatible con ESC/POS (para cajón monedero) |

---

## 3. Estructura del repositorio

```
seasons-club-app/
├── backend/                          # API Flask
│   ├── app.py                        # Punto de entrada, blueprints, seed
│   ├── config.py                     # SECRET_KEY, DATABASE_URL, PIN_SEGURIDAD
│   ├── database.py                   # SQLAlchemy + PRAGMAs SQLite
│   ├── data/                         # ★ SQLite local (no versionar)
│   │   └── seasons.db                # Base de datos operativa
│   ├── models/                       # ORM: mesa, pedido, pedido_linea, venta, etc.
│   ├── routes/                       # mesa_routes, admin_routes, auth
│   ├── services/                     # comanda, subcuenta, grupo_mesa, reporte, cajon, csrf
│   ├── static/uploads/               # Imágenes de productos
│   ├── migrations/                   # SQL legacy PostgreSQL (no usar)
│   └── requirements.txt
├── frontend/                         # SPA Angular
│   ├── src/app/                      # Componentes, servicios, guards, interceptors
│   ├── src/environments/             # apiUrl dev / prod
│   └── dist/frontend/browser/        # Build de producción
├── docs/
│   ├── CHECKLIST_AUDITORIA.md        # Smoke test post-instalación
│   ├── GUIA_EMPAQUETADO.md           # PyInstaller + Inno Setup
│   └── fase_c_backend.md             # Referencia técnica subcuentas
├── agents-hub/                       # Memoria para agentes / orquestación
└── README.md                         # Este manual
```

### Carpetas críticas en operación

| Ruta | Propósito | ¿Versionar en Git? |
|------|-----------|-------------------|
| `backend/data/seasons.db` | Toda la data operativa (SQLite) | **No** |
| `backend/static/uploads/` | Imágenes de inventario | Opcional |
| `frontend/dist/` | Build Angular | **No** (generar con `npm run build`) |

---

## 4. Base de datos: SQLite

El sistema usa **SQLite** como base de datos principal para desktop/producción local.

- Archivo único: `backend/data/seasons.db`
- PRAGMAs activos: `foreign_keys=ON`, `journal_mode=WAL`
- Esquema creado automáticamente al arrancar (`db.create_all()`)
- Usuarios demo creados si no existen (admin + mesero)

### Backup recomendado

```bash
# Con backend detenido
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
- Proxy dev: `/api` → `http://localhost:5000` (`proxy.conf.json`)

### 5.4 Build de producción

```bash
cd frontend
npm run build
```

Salida: `frontend/dist/frontend/browser/`

---

## 6. Operación diaria

### Credenciales demo

| Rol | Email | Contraseña | Acceso |
|-----|-------|------------|--------|
| Admin | `admin@seasonsclub.com` | `admin1` | Mesas + inventario + historial + cierre + usuarios |
| Mesero | `mesero@seasonsclub.com` | `mesero1` | Solo mapa de mesas |

### Flujo POS completo

```
1. ABRIR COMANDA
   Mesa LIBRE → click → "🚀 ABRIR COMANDA" → estado OCUPADA

2. AGREGAR PRODUCTOS
   Catálogo de licores (grid 3 columnas) → click para agregar
   Cantidad ajustable con botones +/- (requiere PIN para restar)
   Precio editable con PIN de seguridad ('1982')

3. DIVIDIR CUENTA (opcional)
   "✂️ Dividir cuenta" → seleccionar líneas → crear subcuenta
   Cada subcuenta se paga independientemente

4. COBRAR
   "Pagar Directo" → confirma → imprime ticket
   ✅ El cajón monedero se abre automáticamente
   ✅ La mesa se libera (LIBRE) al pagar la última cuenta

5. UNIR / SEPARAR MESAS
   "🔗 Unir mesas" → seleccionar 2+ mesas OCUPADAS → elegir anfitriona
   "🔗 Separar mesas" (dentro del modal) → items vuelven a su origen

6. CIERRE DE CAJA (admin)
   Reporte diario → "Cerrar Caja" al fin del turno
```

### PIN de seguridad

| Operación | PIN | Propósito |
|-----------|-----|-----------|
| Restar productos | `1982` | Evita restar accidentalmente |
| Modificar precio | `1982` | Solo personal autorizado |
| Eliminar subcuenta | Confirmación visual | Evita pérdida de datos |

### Jornada operativa

La jornada **no reinicia a medianoche**. Se define por el último `corte_caja`. Ideal para turnos nocturnos que cruzan las 00:00.

---

## 7. Seguridad CSRF

El sistema implementa **Double Submit Cookie Pattern** (OWASP recomendado para SPAs).

| Componente | Descripción |
|------------|-------------|
| Cookie `csrf_token` | Establecida por el backend en TODAS las respuestas, firmada con HMAC-SHA256 |
| Header `X-CSRF-Token` | El frontend replica la cookie aquí en cada petición mutante |
| Decorador `@csrf_required` | Backend valida que cookie === header; 403 si no |
| `SameSite=Lax` | Compatible con proxy de desarrollo |

Todas las rutas POST/PATCH/PUT/DELETE bajo `/api/*` requieren token CSRF válido. La ruta `POST /api/login` está exenta (chicken-and-egg problem).

Para producción con HTTPS, cambiar `secure=False` → `secure=True` en `backend/app.py` dentro de `establecer_csrf_cookie()`.

---

## 8. Variables de entorno

| Variable | Default | Descripción |
|----------|---------|-------------|
| `DATABASE_URL` | SQLite en `backend/data/seasons.db` | URI SQLAlchemy |
| `SECRET_KEY` | Valor en `config.py` | Firma JWT (cambiar en producción) |
| `SEASONS_DATA_DIR` | — | Carpeta de datos en empaquetado desktop |

---

## 9. API REST

Base URL: `http://localhost:5000/api`

### Autenticación

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `POST` | `/login` | Login JWT (sin CSRF) |
| `POST` | `/logout` | Cerrar sesión |

### Mesas y comandas

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `GET` | `/mesas` | Lista de mesas |
| `PATCH` | `/mesas/:id/estado` | Cambiar estado (LIBRE/OCUPADA) |
| `GET` | `/mesas/:id/consumo` | Cuenta abierta con subcuentas (polling) |
| `POST` | `/mesas/:id/agregar` | Agregar producto a comanda |
| `POST` | `/mesas/:id/cantidad` | Modificar cantidad (+/-) |
| `POST` | `/mesas/:id/precio` | Modificar precio (requiere PIN) |
| `POST` | `/mesas/unir` | Unir mesas en grupo |
| `POST` | `/mesas/desunir` | Separar grupo (vuelve items a origen) |
| `POST` | `/mesas/:id/separar` | Crear subcuenta |
| `DELETE` | `/mesas/:id/subcuentas/:id` | Eliminar subcuenta pendiente |

### Facturación y pagos

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `POST` | `/facturas` | Facturar (cuenta principal o subcuenta vía `pedido_id`) |
| `POST` | `/grupos/:id/pagar` | Pagar grupo completo de mesas unidas |
| `POST` | `/abrir-cajon` | Abrir cajón monedero (ESC/POS) |

### Reportes y cierres

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `GET` | `/reporte/diario` | Totales jornada actual |
| `POST` | `/reporte/cierre` | Corte de caja |
| `GET` | `/reporte/cierres` | Historial de cierres |
| `GET` | `/historial-ventas` | Historial paginado (`?limite=&offset=&mesa_id=`) |

### Administración

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| `GET/POST` | `/usuarios` | CRUD usuarios (admin) |
| `GET/POST` | `/productos` | Catálogo / inventario |
| `GET` | `/auditoria` | Historial de auditoría (admin JWT, paginado) |
| `GET` | `/productos-barra` | Menú de licores para POS |
| `GET` | `/productos/bajo-stock` | Alertas de inventario bajo |

---

## 10. Arquitectura resumida

```
Browser (Angular 21)
    │  HTTP /api (proxy dev: localhost:4200 → localhost:5000)
    ▼
Flask 3 — routes + services
    │
    ▼
SQLAlchemy ORM
    │
    ▼
SQLite (backend/data/seasons.db)
```

**Servicios clave:**
- `comanda_service` — lógica de pedidos, líneas, agregar/quitar productos
- `subcuenta_service` — división de cuentas, cierre inteligente de mesa
- `grupo_mesa_service` — unión/desunión de mesas
- `reporte_service` — reporte diario, cierre de caja
- `cajon_service` — apertura de cajón monedero (ESC/POS)
- `csrf_service` — protección CSRF Double Submit Cookie
- `auditoria_service` — registro de operaciones críticas

**Fuente de verdad de ítems:** tabla `pedido_linea` (UUID por línea).

---

## 11. Documentación complementaria

| Documento | Contenido |
|-----------|-----------|
| [docs/CHECKLIST_AUDITORIA.md](docs/CHECKLIST_AUDITORIA.md) | Smoke test tras instalación en PC nueva |
| [docs/GUIA_EMPAQUETADO.md](docs/GUIA_EMPAQUETADO.md) | PyInstaller + Inno Setup paso a paso |
| [docs/fase_c_backend.md](docs/fase_c_backend.md) | Subcuentas y cierre inteligente |
| [.cursor-rules/instrucciones-sistema.md](.cursor-rules/instrucciones-sistema.md) | Instrucciones para agentes IA |

---

## 12. Autor y licencia

**Camilo Martinez Galarza** — Desarrollo full-stack (Angular + Flask)

Proyecto privado / portafolio. Consultar al autor antes de uso comercial o redistribución.

---

*Última actualización del manual: junio 2026 · Versión app: 1.5.0 — Ciclo final de funcionalidades operativas*
