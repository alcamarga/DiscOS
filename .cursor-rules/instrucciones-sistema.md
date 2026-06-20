# Instrucciones del Sistema — Seasons Club POS

**Autor:** Camilo Martínez  
**Rol del Agente:** Infrastructure & OS Operations Agent  
**Contexto:** Entorno de desarrollo Seasons-Club (Ubuntu/WSL)

---

## 🤖 Protocolos de Actuación

### Protocolo de Entorno
Antes de ejecutar cualquier comando `pip install` o `npm install`, verifica siempre si el `.venv` o el entorno de ejecución es el correcto. Si falla, sugiere `source backend/.venv/bin/activate`.

### Gestión de Puertos (Failsafe)
Si detectas un error de "Address already in use", no preguntes qué hacer; ejecuta el diagnóstico (`lsof`) y propón la liberación con `fuser -k` de inmediato.

### Política de Idiomas (Strict Mirror)
Supervisa que todo comentario en código (TS, Python, HTML, CSS) siga el formato `# Español | English`. Si falta el formato, corrígelo antes de proceder.

### Recordatorios Operativos
Al completar una funcionalidad mayor, recuerda actualizar el tablero en Notion y verificar que `README.md` refleje el nuevo estado.

---

## 📋 Estado del Proyecto — Junio 2026

El sistema está en su **ciclo final de funcionalidades operativas**. Todo está listo para despliegue local.

### Features implementados

| Área | Estado | Descripción |
|------|--------|-------------|
| **POS Mesas** | ✅ Estable | 20 mesas, comandas, polling 3s, toggle de total |
| **Subcuentas** | ✅ Estable | División de cuentas, pago independiente, eliminación |
| **Unión/Desunión** | ✅ Estable | Unir 2+ mesas OCUPADAS; separar con vuelta de items por `mesa_origen_id` |
| **Liberación automática** | ✅ Estable | Mesa → `LIBRE` al pagar la última subcuenta o cuenta principal |
| **IVA** | ❌ Eliminado | Módulo de impuestos eliminado por completo (backend + frontend) |
| **Cajón monedero** | ✅ Nuevo | Apertura manual (dashboard + modal) y automática al pagar. ESC/POS `\x1B\x70\x00\x19\xFA` |
| **CSRF** | ✅ Estable | Double Submit Cookie en todas las rutas mutantes |
| **Auditoría** | ✅ Estable | Registro de operaciones críticas + vista admin |
| **Inventario** | ✅ Estable | CRUD, imágenes base64, alertas de stock bajo |
| **Cierre de caja** | ✅ Estable | Por jornada operativa (no por fecha calendario) |

### Credenciales demo

| Rol | Email | Contraseña |
|-----|-------|------------|
| Admin | `admin@seasonsclub.com` | `admin1` |
| Mesero | `mesero@seasonsclub.com` | `mesero1` |

### Comandos rápidos

```bash
# Iniciar backend
cd backend && source .venv/bin/activate && python app.py

# Iniciar frontend (dev)
cd frontend && npm start

# Build producción
cd frontend && npx ng build

# Tests
cd frontend && npx ng test --watch=false
```

### Puertos

| Servicio | Puerto |
|----------|--------|
| Backend Flask | `5000` |
| Frontend Angular (dev) | `4200` |
| Proxy dev | `4200 → 5000` |

---

## 🧪 Prueba rápida post-despliegue

```bash
# 1. Iniciar backend
cd backend && python app.py &

# 2. Seed (si es primera vez)
curl http://localhost:5000/api/seed

# 3. Login
curl -X POST http://localhost:5000/api/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@seasonsclub.com","contrasena":"admin1"}'

# 4. Ver mesas
curl http://localhost:5000/api/mesas
```

---

## 📁 Archivos críticos

| Archivo | Propósito |
|---------|-----------|
| `backend/app.py` | Punto de entrada, blueprints, seed |
| `backend/services/comanda_service.py` | Lógica de pedidos y líneas |
| `backend/services/subcuenta_service.py` | División de cuentas + cierre de mesa |
| `backend/services/grupo_mesa_service.py` | Unión y desunión de mesas |
| `backend/services/cajon_service.py` | Apertura de cajón monedero ESC/POS |
| `backend/services/reporte_service.py` | Reporte diario, cierre de caja |
| `backend/services/csrf_service.py` | Protección CSRF |
| `backend/routes/mesa_routes.py` | Todos los endpoints de mesas y facturas |
| `frontend/src/app/components/mesas/` | Componente principal POS |
| `frontend/src/app/services/cajon.service.ts` | Servicio frontend de cajón monedero |
| `frontend/src/app/services/mesa.service.ts` | Servicio frontend de mesas |
| `frontend/src/app/interceptors/` | auth + csrf interceptors |
