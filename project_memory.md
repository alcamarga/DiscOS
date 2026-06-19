# Project Memory — Seasons Club App

> Memoria técnica del estado **estable y probado** del sistema POS interno. Versión de referencia: **1.1.0**.

---

## Resumen ejecutivo

Seasons Club App es un **POS interno** para operación de discoteca: mesas con comandas, facturación con IVA, inventario, cierre de caja por jornada, historial de ventas e impresión de reportes. El stack es **Angular 21 + Flask 3 + PostgreSQL**, con **autenticación JWT** y contraseñas **bcrypt**.

---

## Arquitectura final

### Capas

| Capa | Tecnología | Responsabilidad |
|------|------------|-----------------|
| Frontend | Angular 21 (standalone) | UI táctil, guards de rol, interceptores HTTP |
| Backend | Flask 3, SQLAlchemy | API REST bajo `/api`, lógica de negocio |
| Base de datos | PostgreSQL | Mesas, pedidos, ventas, cortes, usuarios, productos |
| Auth | PyJWT + `password_utils` (bcrypt) | Login, token 24h, hash uniforme en usuarios |

### Flujo de datos (mesas)

```mermaid
flowchart LR
  subgraph UI[Angular Mesas]
    Modal[Modal comanda]
    Poll[Polling 3s]
    POST[POST agregar producto]
  end
  subgraph API[Flask]
    Consumo[GET /mesas/id/consumo]
    Agregar[POST /mesas/id/agregar]
    Factura[POST /facturas]
  end
  DB[(PostgreSQL pedido + venta)]
  Modal --> POST --> Agregar --> DB
  Poll --> Consumo --> DB
  Modal --> Factura --> DB
```

- **Comandas activas** persisten en servidor (`pedido` estado `pendiente`).
- **Polling cada 3 s** mientras el modal de mesa está abierto; `clearInterval` al cerrar.
- **Mutaciones** (agregar, cantidad, precio) usan POST al backend; el polling se pausa durante la petición para evitar condiciones de carrera.
- **Respaldo local:** `localStorage` (`mesa_consumo_{id}`) solo como fallback si falla la red.

### Autenticación y roles

| Rol | Acceso |
|-----|--------|
| **admin** | Mesas, inventario, historial de ventas, cierre de caja, control de usuarios |
| **mesero** | Solo `/mesas` (mapa y comandas) |

**Guards Angular:**

- `authGuard` — sesión JWT activa (`access_token` + usuario en `AuthService`).
- `adminGuard` — rol `admin`; si no es admin pero está logueado → redirige a `/mesas`.

**UI:** sidebar y menú del header solo visibles para admin. Rutas admin protegidas con `[authGuard, adminGuard]`.

**API usuarios** (`/api/usuarios`): CRUD protegido con JWT; solo admin. Contraseñas siempre con `hash_password()` (bcrypt).

### Rutas frontend principales

| Ruta | Componente | Guard |
|------|------------|-------|
| `/login` | Login | Público |
| `/mesas` | Mesas | authGuard |
| `/inventario` | Inventario | auth + admin |
| `/historial-ventas` | HistorialVentas | auth + admin |
| `/cierre-caja` | CierreCaja | auth + admin |
| `/usuarios` | Usuarios | auth + admin |

### Impresión

| Tipo | Mecanismo |
|------|-----------|
| Ticket de factura | Ventana emergente HTML + `window.print()` (mesas) |
| Historial de ventas / Cierre de caja | `ImpresionReporteUtil` + clase `body.modo-impresion-reporte` + `@media print` en `styles.css` |
| Contenedores | `.report-container`, `#main-content`, `.zona-reporte-impresion` |

Los estilos de impresión ocultan explícitamente header, sidebar, botones y `.no-print`; el contenido del reporte se fuerza visible con reglas dedicadas (sin ocultar `body *` global en modo reporte).

### Jornada operativa (cierre de caja)

- La jornada se delimita por el **último** registro en `corte_caja`, no por medianoche.
- `GET /api/reporte/diario` — totales desde el último corte.
- `POST /api/reporte/cierre` — snapshot y fin de jornada.
- `GET /api/reporte/cierres` — historial de cierres previos (impresión y consulta).

### IVA (Colombia 19%)

`subtotal = total / 1.19`, `iva = total - subtotal` (precio de venta con IVA incluido).

---

## Archivos clave

| Área | Archivo |
|------|---------|
| App Flask | `backend/app.py` |
| Auth | `backend/auth.py`, `backend/password_utils.py` |
| Mesas / ventas | `backend/routes/mesa_routes.py` |
| Reportes | `backend/services/reporte_service.py` |
| Usuarios admin | `backend/routes/admin_routes.py` |
| Rutas + guards | `frontend/src/app/app.routes.ts`, `guards/auth.guard.ts`, `guards/admin.guard.ts` |
| Mesas + polling | `frontend/src/app/components/mesas/mesas.component.ts` |
| HTTP mesas | `frontend/src/app/services/mesa.service.ts` |
| Auth cliente | `frontend/src/app/services/auth.service.ts` |
| Impresión | `frontend/src/styles.css`, `utils/impresion-reporte.util.ts` |

---

## Credenciales de desarrollo (seed automático)

| Rol | Email | Contraseña |
|-----|-------|------------|
| Admin | `admin@seasonsclub.com` | `admin1` |
| Mesero | `mesero@seasonsclub.com` | `mesero1` |

---

## Configuración local

- Backend: `backend/config.py` o `DATABASE_URL` — PostgreSQL `seasons_club_db`.
- Frontend: `frontend/src/environments/environment.ts` — `apiUrl: http://localhost:5000/api`.
- Proxy dev: `frontend/proxy.conf.json` reenvía `/api` y `/static` al puerto 5000.

---

## Fase 1 — Seguridad y Control (v2 — ajuste post-cliente)

### Regla definitiva: Subcuentas libres, cuenta principal bloqueada hasta que estén pagadas

**Contexto del ajuste (v2):**
El cliente aclaró la operativa real del club:
- Los clientes en subcuentas pagan sus consumos individuales primero.
- La cuenta principal (consumo del anfitrión/mesa) se cierra al final.
- La mesa se libera solo cuando la cuenta principal se paga.

**Reglas de negocio:**
1. ✅ Subcuentas → se pagan en cualquier momento, sin restricción del padre.
2. ❌ Cuenta principal → NO se puede pagar si existen subcuentas pendientes.
3. ✅ Mesa → pasa a `LIBRE` ÚNICAMENTE cuando se paga la cuenta principal.

**Cambio técnico en backend:**

`resolver_pedido_para_factura()` (subcuenta_service.py):
- Subcuentas: se devuelven sin validación adicional (pago libre).
- Cuenta principal: nueva función `_validar_sin_subcuentas_pendientes()` lanza error 400
  si hay subcuentas pendientes asociadas.

`aplicar_cierre_mesa_tras_factura()`:
- Ahora recibe `pedido_facturado` como parámetro.
- Solo libera la mesa si el pedido facturado es de tipo `individual` o `maestra`.
- Si es subcuenta → la mesa sigue `OCUPADA`.
- Se eliminó `cuenta_mesa_totalmente_saldada()` (ya no es necesaria).

**Cambio técnico en frontend (`mesas.component`):**
- Eliminada propiedad `cuentaPrincipalLiquidada`.
- Nueva propiedad `tieneSubcuentasPendientes` → true si `consumoActual.subcuentas.length > 0`.
- `puedePagarCuentaActiva` ahora retorna:
  - `true` en pestaña de subcuenta (siempre).
  - `!tieneSubcuentasPendientes` en pestaña principal.
- Aviso visual ⚠️ naranja en pestaña principal si hay subcuentas pendientes.
- Mensajes de error alineados con el copy del cliente.

### PIN de seguridad para modificar precios

**Motivación:** Restringir la edición de precios en comandas a personal autorizado,
reutilizando el mismo PIN maestro `'1982'` que ya protegía otras operaciones (restar productos, gestión de usuarios).

**Cambio técnico en backend:**
- `config.py`: Nueva constante `PIN_SEGURIDAD = '1982'`.
- `mesa_routes.py` → `modificar_precio_articulo()`: Ahora lee el campo `pin` del body.
  Si no coincide con `PIN_SEGURIDAD`, retorna 403 Forbidden.

**Cambio técnico en frontend:**
- `mesa.service.ts` → `modificarPrecioMesa()`: Nuevo parámetro `pin` que se envía al backend.
- `mesas.component.ts` → `cambiarPrecioTrago()`: Ahora:
  1. Pide el PIN vía `prompt()` (reutilizando `authSrv.verificarPin()`).
  2. Si el PIN es incorrecto → toast de error y aborta.
  3. Si el PIN es correcto → pide el nuevo precio y envía el PIN al backend.
  4. En caso de error 403 del backend → toast con el mensaje.

**Arquitectura de defensa en profundidad:**
- Capa 1 (UX): Frontend valida PIN localmente con `verificarPin()` antes de mostrar el prompt de precio.
- Capa 2 (Seguridad): Backend valida el PIN de nuevo, impidiendo peticiones maliciosas directas a la API.

---

---

## Fase 2 — Seguridad Reforzada: Protección CSRF (Double Submit Cookie)

### Motivación

Proteger las rutas POST/PATCH/PUT/DELETE contra ataques Cross-Site Request Forgery.
Aunque el sistema usa JWT en header `Authorization: Bearer` (lo que reduce el riesgo CSRF
significativamente frente a cookies de sesión), la defensa en profundidad es una buena práctica
para un POS en producción.

### Estrategia: Double Submit Cookie

El token CSRF viaja en **cookie + header** sin estado en servidor:

| Componente | Rol |
|------------|-----|
| Cookie `csrf_token` | Establecida por el backend en TODAS las respuestas (`@app.after_request`) |
| Header `X-CSRF-Token` | El frontend lo replica desde la cookie en cada petición mutante |
| Decorador `@csrf_required` | Compara cookie vs header; 403 si no coinciden |
| `SameSite=Strict` | El navegador no envía la cookie en peticiones cross-site |

### Archivos creados

| Archivo | Propósito |
|---------|-----------|
| `backend/services/csrf_service.py` | `generar_csrf_token()` (HMAC-SHA256 firmado), `validar_csrf_token()`, decorador `@csrf_required` |
| `frontend/src/app/interceptors/csrf.interceptor.ts` | Interceptor Angular que replica la cookie en header `X-CSRF-Token` |

### Archivos modificados

| Archivo | Cambio |
|---------|--------|
| `backend/app.py` | `@app.after_request` establece cookie `csrf_token` en TODAS las respuestas; CORS con `expose_headers=['X-CSRF-Token']` |
| `backend/routes/mesa_routes.py` | `@csrf_required` en todas las rutas POST/PATCH/DELETE (12 decoradores) |
| `backend/routes/admin_routes.py` | `@csrf_required` en usuarios, insumos, pizzas, recetas |
| `backend/routes/producto_routes.py` | `@csrf_required` en CRUD, stock, imagen |
| `backend/auth.py` | `@csrf_required` en login y logout |
| `frontend/src/app/app.config.ts` | Registro de `csrfInterceptor` en `withInterceptors([authInterceptor, csrfInterceptor])` |

### Flujo completo

```
1. Usuario carga la app → GET /index.html → respuesta incluye Set-Cookie: csrf_token=<token>
2. Usuario hace login → POST /api/login con cookie csrf_token + header X-CSRF-Token
3. Backend @csrf_required compara cookie vs header → coinciden → login exitoso
4. Usuario agrega producto → POST /api/mesas/1/agregar con X-CSRF-Token
5. Backend @csrf_required valida → 200 OK
6. Atacante externo intenta POST sin cookie ni header → 403 Forbidden
```

### Configuración de la cookie

| Propiedad | Valor | Razón |
|-----------|-------|-------|
| `httponly` | `False` | El frontend (JS) necesita leerla para replicarla en header |
| `samesite` | `Strict` | El navegador no la envía en peticiones cross-site |
| `secure` | `False` (dev) / `True` (prod) | Solo HTTPS en producción |
| `max_age` | 3600 (1 hora) | Rotación periódica del token |
| `path` | `/` | Disponible en toda la app |

### Rutas protegidas por blueprint

| Blueprint | Rutas protegidas |
|-----------|-----------------|
| `mesa_bp` | `POST /mesas/unir`, `POST /mesas/:id/separar`, `DELETE /mesas/:id/subcuentas/:id`, `PATCH /mesas/:id/estado`, `POST /mesas/:id/cantidad`, `POST /mesas/:id/precio`, `POST /mesas/:id/agregar`, `POST /grupos/:id/pagar`, `POST /facturas`, `POST /reporte/cierre` |
| `auth_bp` | `POST /login`, `POST /logout` |
| `admin_bp` | `POST /usuarios`, `PUT /usuarios/:id`, `DELETE /usuarios/:id`, `POST /usuarios/:id/reset-password`, `PATCH /usuarios/:id/rol`, `POST /insumos`, `PUT /insumos/:id`, `DELETE /insumos/:id`, `POST /pizzas`, `PUT /pizzas/:id`, `DELETE /pizzas/:id`, `POST /pizzas/:id/receta` |
| `producto_blueprint` | `POST /productos`, `PUT /productos/:id`, `DELETE /productos/:id`, `PATCH /productos/:id/stock`, `POST /productos/:id/imagen` |

### Rutas NO protegidas (GET y OPTIONS nunca se validan)

El decorador `@csrf_required` salta automáticamente los métodos `GET`, `HEAD` y `OPTIONS`.
Esto es intencional: estas peticiones no mutan datos y el preflight CORS (OPTIONS)
no tiene cookie disponible (SameSite bloquea el envío cross-site).

---

## Roadmap (mejoras futuras, no bloqueantes)

- Migraciones versionadas (Alembic).
- Paginación en historial de ventas.
- Export PDF/CSV de cierres.
- Pantalla barman / métricas por mesero.
- Docker Compose para despliegue unificado.

---

## Cómo retomar el proyecto

1. PostgreSQL en ejecución con la BD configurada.
2. `cd backend && source .venv/bin/activate && python app.py`
3. `cd frontend && npm install && npm start`
4. Login admin → verificar mesas, inventario, historial, cierre, usuarios.
5. Login mesero → solo mesas; menú admin oculto.

---

**Autor:** Camilo Martinez Galarza  
**Última actualización:** Mayo 2026 — sistema estable con RBAC, sincronización de mesas en servidor, impresión de reportes y documentación alineada.
