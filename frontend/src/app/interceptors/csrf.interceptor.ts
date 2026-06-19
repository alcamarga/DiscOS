import {
  HttpInterceptorFn,
  HttpRequest,
  HttpHandlerFn,
  HttpEvent,
} from '@angular/common/http';
import { Observable } from 'rxjs';

/**
 * Fase 2 — Seguridad Reforzada: Interceptor CSRF (Double Submit Cookie).
 *
 * Lee la cookie `csrf_token` establecida por el backend y la replica como
 * header `X-CSRF-Token` en todas las peticiones POST/PATCH/PUT/DELETE.
 *
 * Esto permite que el decorador @csrf_required del backend valide que
 * el header coincida con la cookie, protegiendo contra ataques CSRF.
 */
export const csrfInterceptor: HttpInterceptorFn = (
  req: HttpRequest<unknown>,
  next: HttpHandlerFn
): Observable<HttpEvent<unknown>> => {
  // Solo proteger peticiones mutantes a la API
  const esMutante = ['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method);
  const esPeticionApi = req.url.includes('/api/');

  if (!esMutante || !esPeticionApi) {
    return next(req);
  }

  // Leer cookie csrf_token
  const csrfToken = obtenerCookie('csrf_token');

  if (csrfToken) {
    const peticionConCsrf = req.clone({
      setHeaders: { 'X-CSRF-Token': csrfToken },
    });
    return next(peticionConCsrf);
  }

  return next(req);
};

/**
 * Lee el valor de una cookie por su nombre.
 */
function obtenerCookie(nombre: string): string | null {
  const cookies = document.cookie.split('; ');
  for (const cookie of cookies) {
    const [key, valor] = cookie.split('=', 2);
    if (key === nombre) {
      try {
        return decodeURIComponent(valor);
      } catch {
        return valor;
      }
    }
  }
  return null;
}
