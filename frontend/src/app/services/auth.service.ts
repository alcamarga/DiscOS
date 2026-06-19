// Servicio de autenticación JWT con persistencia en localStorage.
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, tap } from 'rxjs';
import {
  Usuario,
  LoginCargaUtil,
  RegistroCargaUtil,
  RespuestaAutenticacion,
  SesionActiva
} from '../models/usuario.model';
import { environment } from '../../environments/environment';

const CLAVE_TOKEN: string = 'access_token';
const CLAVE_USUARIO: string = 'usuario';
const API_URL: string = environment.apiUrl;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  
  // PIN de seguridad: centralizado en environments/environment.ts
  private readonly PIN_MAESTRO = environment.pinSeguridad;

  public _sesion$: BehaviorSubject<SesionActiva | null> =
    new BehaviorSubject<SesionActiva | null>(this.cargarSesionGuardada());

  readonly sesionActiva$: Observable<SesionActiva | null> = this._sesion$.asObservable();

  // --- MÉTODOS DE SEGURIDAD (PIN) ---
  verificarPin(pin: string): boolean {
    return pin === this.PIN_MAESTRO;
  }

  // --- MÉTODOS DE AUTENTICACIÓN ---

  estaAutenticado(): boolean {
    return this._sesion$.getValue() !== null;
  }

  obtenerUsuarioActual(): Usuario | null {
    return this._sesion$.getValue()?.usuario ?? null;
  }

  iniciarSesion(credenciales: LoginCargaUtil): Observable<RespuestaAutenticacion> {
    return this.http.post<RespuestaAutenticacion>(`${API_URL}/login`, credenciales).pipe(
      tap((resp) => this.registrarSesionLocal(resp))
    );
  }

  registrarUsuario(datos: RegistroCargaUtil): Observable<RespuestaAutenticacion> {
    return this.http.post<RespuestaAutenticacion>(`${API_URL}/registro`, datos).pipe(
      tap((resp) => this.registrarSesionLocal(resp))
    );
  }

  cerrarSesion(): void {
    this.http.post(`${API_URL}/logout`, {}).subscribe({
      complete: () => this.limpiarSesion(),
      error: () => this.limpiarSesion()
    });
  }

  public limpiarSesion(): void {
    localStorage.removeItem(CLAVE_TOKEN);
    localStorage.removeItem(CLAVE_USUARIO);
    localStorage.removeItem('user_role');
    localStorage.removeItem('role_user');
    localStorage.removeItem('email_user');
    this._sesion$.next(null);
  }

  private registrarSesionLocal(respuesta: RespuestaAutenticacion): void {
    const usuario = respuesta.usuario;
    localStorage.setItem(CLAVE_TOKEN, respuesta.access_token);
    localStorage.setItem(CLAVE_USUARIO, JSON.stringify(usuario));
    if (usuario.rol) {
      const rol = usuario.rol.toLowerCase();
      localStorage.setItem('user_role', rol);
      localStorage.setItem('role_user', rol);
    }
    if (usuario.email) {
      localStorage.setItem('email_user', usuario.email);
    }
    this._sesion$.next({ usuario, accessToken: respuesta.access_token });
  }

  private cargarSesionGuardada(): SesionActiva | null {
    const token = localStorage.getItem(CLAVE_TOKEN);
    const usuarioCrudo = localStorage.getItem(CLAVE_USUARIO);
    if (!token || !usuarioCrudo) return null;
    try {
      return { usuario: JSON.parse(usuarioCrudo), accessToken: token };
    } catch {
      return null;
    }
  }

  private obtenerRolActual(): string | null {
    return (
      this.obtenerUsuarioActual()?.rol?.toLowerCase() ??
      localStorage.getItem('role_user')?.toLowerCase() ??
      null
    );
  }

  isAdmin(): boolean {
    return this.obtenerRolActual() === 'admin';
  }

  isMesero(): boolean {
    return this.obtenerRolActual() === 'mesero';
  }
}