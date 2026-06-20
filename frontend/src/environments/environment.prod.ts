// Producción: sustituir por la URL real del API desplegado | Production: replace with deployed API base URL
// Producción: nginx proxy inverso redirige /api al backend Flask en Azure
// Production: nginx reverse proxy forwards /api to the Flask backend on Azure
export const environment = {
  produccion: true,
  apiUrl: '/api',
  serverUrl: '',
  /** PIN de seguridad para operaciones críticas (cambio de precios, restar productos) */
  pinSeguridad: '1982',
};
