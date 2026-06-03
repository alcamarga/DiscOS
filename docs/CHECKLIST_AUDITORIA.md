# Checklist de auditoría — Seasons Club App

Verificación final (smoke test) tras instalación en una PC nueva, migración de datos o empaquetado desktop.

**Versión del documento:** 1.0 · **Fecha:** mayo 2026  
**Responsable sugerido:** administrador del local o técnico de despliegue

---

## Antes de empezar

| # | Verificación | ☐ |
|---|--------------|---|
| 0.1 | Python 3.12+ instalado (`python --version`) | |
| 0.2 | Node.js 20+ instalado (`node --version`) — solo si se compila frontend | |
| 0.3 | Puerto **5000** libre (backend) | |
| 0.4 | Puerto **4200** libre — solo en modo desarrollo con `ng serve` | |
| 0.5 | Existe `backend/data/seasons.db` (SQLite) o migración ejecutada | |
| 0.6 | Backup reciente de `seasons.db` o dump Postgres (si aplica) | |

---

## 1. Infraestructura y arranque

| # | Prueba | Comando / acción | Resultado esperado | ☐ |
|---|--------|------------------|-------------------|---|
| 1.1 | Backend responde | Abrir `http://localhost:5000` | Página HTML: *Seasons Club Backend Funcionando* | |
| 1.2 | API accesible | `curl http://localhost:5000/api/mesas` (con token) o login desde UI | Respuesta JSON (401 sin token es aceptable) | |
| 1.3 | Frontend carga | Abrir `http://localhost:4200` (dev) o URL empaquetada | Pantalla de login visible | |
| 1.4 | Sin errores CORS | Login desde frontend | No hay errores CORS en consola del navegador (F12) | |
| 1.5 | Proceso único backend | `netstat` / Administrador de tareas | Un solo proceso escuchando en 5000 | |

---

## 2. Base de datos (SQLite)

| # | Prueba | Acción | Resultado esperado | ☐ |
|---|--------|--------|-------------------|---|
| 2.1 | Archivo presente | Verificar `backend/data/seasons.db` | Archivo existe y tamaño > 0 bytes | |
| 2.2 | No bloqueada | Arrancar backend + abrir mesas | Sin error *database is locked* en consola | |
| 2.3 | Usuarios demo | Login admin y mesero | Ambos acceden correctamente | |
| 2.4 | Mesas inicializadas | GET `/api/mesas` autenticado | 20 mesas en estado LIBRE u OCUPADA | |
| 2.5 | WAL activo | Tras operación, existe `seasons.db-wal` (opcional) | Escrituras concurrentes sin bloqueo prolongado | |
| 2.6 | Permisos escritura | Crear pedido y facturar | Cambios persisten tras reiniciar backend | |

---

## 3. Autenticación y roles

| # | Prueba | Credenciales | Resultado esperado | ☐ |
|---|--------|--------------|-------------------|---|
| 3.1 | Login admin | `admin@seasonsclub.com` / `admin1` | Redirección a `/mesas` + menú lateral completo | |
| 3.2 | Login mesero | `mesero@seasonsclub.com` / `mesero1` | Solo mapa de mesas, sin menú admin | |
| 3.3 | Ruta protegida mesero | Mesero intenta `/inventario` | Redirección a `/mesas` | |
| 3.4 | Token JWT | Tras login, peticiones API incluyen `Authorization: Bearer` | Respuestas 200 en endpoints protegidos | |
| 3.5 | Cierre sesión | Logout | Vuelve a login; rutas protegidas inaccesibles | |

---

## 4. Operación POS — mesas y comandas

| # | Prueba | Pasos | Resultado esperado | ☐ |
|---|--------|-------|-------------------|---|
| 4.1 | Abrir comanda | Mesa LIBRE → Abrir comanda | Mesa pasa a OCUPADA | |
| 4.2 | Agregar producto | Añadir ítem del catálogo | Total actualizado en modal | |
| 4.3 | Polling consumo | Mantener modal abierto 6 s | Cuenta se refresca (polling 3 s) | |
| 4.4 | Modificar cantidad | +/- en línea | Total recalculado | |
| 4.5 | Facturar efectivo | Cobrar mesa | Ticket impreso; mesa LIBRE si saldo cero | |
| 4.6 | Facturar transferencia | Cobrar con transferencia | Venta registrada con método correcto | |
| 4.7 | IVA en ticket | Revisar ticket | Subtotal = total ÷ 1.19; IVA 19% coherente | |

---

## 5. Subcuentas y cierre inteligente (Fase C)

| # | Prueba | Pasos | Resultado esperado | ☐ |
|---|--------|-------|-------------------|---|
| 5.1 | Dividir cuenta | 5 ítems → separar 2 a subcuenta | Padre con 3; pestaña subcuenta con 2 | |
| 5.2 | Cobrar subcuenta | Facturar subcuenta con `pedido_id` | Mesa sigue OCUPADA (padre con saldo) | |
| 5.3 | Cobrar padre | Facturar cuenta principal | Mesa pasa a LIBRE | |
| 5.4 | Unir mesas | Modo unir 2 mesas libres | Grupo activo; consumo consolidado | |

---

## 6. Módulos administrativos

| # | Prueba | Módulo | Resultado esperado | ☐ |
|---|--------|--------|-------------------|---|
| 6.1 | Inventario | Listar / editar producto | Cambios guardados y visibles en catálogo mesas | |
| 6.2 | Historial ventas | Listar y filtrar por mesa | Facturas del día visibles | |
| 6.3 | Impresión historial | Botón Imprimir | Vista limpia sin sidebar (preview impresión) | |
| 6.4 | Cierre de caja | Ver jornada actual | Totales efectivo + transferencia coherentes | |
| 6.5 | Cerrar caja | POST cierre | Nuevo corte en historial; jornada reinicia en $0 | |
| 6.6 | Usuarios CRUD | Crear mesero de prueba | Usuario nuevo puede iniciar sesión | |

---

## 7. Resiliencia post-instalación

| # | Prueba | Acción | Resultado esperado | ☐ |
|---|--------|--------|-------------------|---|
| 7.1 | Reinicio backend | Detener y volver a `python app.py` | Datos intactos; mesas conservan estado | |
| 7.2 | Reinicio PC | Reiniciar Windows/Linux | Tras arrancar servicios, app operativa | |
| 7.3 | Backup manual | Copiar `seasons.db` a carpeta segura | Archivo copiable sin error | |
| 7.4 | Restauración | Reemplazar `seasons.db` por backup | Sistema vuelve al estado del backup | |
| 7.5 | Imágenes producto | Producto con imagen en inventario | Imagen visible en `/static/uploads/...` | |

---

## 8. Empaquetado desktop (cuando aplique)

| # | Prueba | Acción | Resultado esperado | ☐ |
|---|--------|--------|-------------------|---|
| 8.1 | Instalador | Ejecutar `.exe` de Inno Setup | Instalación sin errores | |
| 8.2 | Acceso directo | Abrir *Seasons Club* desde menú Inicio | Backend + UI arrancan | |
| 8.3 | Datos persistentes | Instalar → operar → desinstalar parcial | `seasons.db` en `%APPDATA%` o ruta documentada se conserva | |
| 8.4 | Firewall Windows | Primera ejecución | Permitir acceso local si lo solicita | |
| 8.5 | Sin PostgreSQL | PC sin Postgres instalado | App funciona solo con SQLite | |

---

## Registro de la auditoría

| Campo | Valor |
|-------|-------|
| Fecha | |
| Equipo / PC | |
| Versión app | |
| Modo BD | SQLite / PostgreSQL |
| Ejecutado por | |
| Resultado global | ☐ Aprobado · ☐ Con observaciones · ☐ Rechazado |

**Observaciones:**

```
(Espacio libre para incidencias, capturas o tickets)
```

---

## Criterio de aprobación

El sistema se considera **operativo** cuando:

- Todos los ítems de las secciones **1, 2, 3 y 4** están marcados.
- Al menos **5.3** (cierre inteligente) pasa en entornos con subcuentas habilitadas.
- Sección **6** completa si el rol admin estará en uso.
- Sección **8** completa solo tras empaquetado desktop.

---

*Documento relacionado: [Manual de Despliegue](../README.md) · [Guía de Empaquetado](./GUIA_EMPAQUETADO.md)*
