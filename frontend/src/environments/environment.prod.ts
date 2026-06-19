// Producción: sustituir por la URL real del API desplegado | Production: replace with deployed API base URL
export const environment = {
  produccion: true,
  apiUrl: 'https://pizzaos-api-hxd3bbddgwcugnd2.canadaeast-01.azurewebsites.net/api',
  serverUrl: 'https://pizzaos-api-hxd3bbddgwcugnd2.canadaeast-01.azurewebsites.net',
  /** PIN de seguridad para operaciones críticas (cambio de precios, restar productos) */
  pinSeguridad: '1982',
};
