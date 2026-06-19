// Configuración de desarrollo: el proxy de ng serve reenvía /api al backend Flask | Dev config: dev server proxy forwards /api to Flask backend
export const environment = {
  produccion: false,
  apiUrl: 'http://localhost:5000/api',
  /** Base del servidor Flask para imágenes en /static/uploads */
  serverUrl: 'http://localhost:5000',
  /** PIN de seguridad para operaciones críticas (cambio de precios, restar productos) */
  pinSeguridad: '1982',
};
