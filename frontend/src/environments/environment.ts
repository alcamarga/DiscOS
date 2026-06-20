// Configuración de desarrollo: proxy de ng serve reenvía /api al backend Flask
// Usamos ruta RELATIVA para que el tráfico pase por el proxy (same-origin)
// Esto permite que las cookies CSRF funcionen correctamente (mismo origen para el navegador)
export const environment = {
  produccion: false,
  apiUrl: '/api',
  /** Base del servidor Flask para imágenes en /static/uploads */
  serverUrl: '',
  /** PIN de seguridad para operaciones críticas (cambio de precios, restar productos) */
  pinSeguridad: '1982',
};
