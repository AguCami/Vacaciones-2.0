# Rumbo

Web app para organizar viajes en grupo desde el teléfono: plan por día, mapa con rutas, gastos compartidos, equipaje y clima. Se instala desde el navegador, sin tiendas de apps.

- **Login** con Google o con email y contraseña. Cualquiera puede registrarse, pero a un viaje solo se entra con su link de invitación.
- **Plan** con vuelos, alojamientos, comidas y paseos, con código de reserva y link.
- **Mapa** con las paradas numeradas de cada día, la ruta por calles en auto o a pie, y un botón "Ir con Waze".
- **Gastos** divididos entre quienes corresponda, en varias monedas a la vez, con los pagos justos para quedar a mano. Cada moneda lleva su cuenta, sin convertir.
- **Equipaje** del grupo y una lista privada por persona.
- **Sin señal** se puede ver y cargar todo, menos el fondo del mapa. Los cambios se envían al volver la conexión.

## Publicarla

Hace falta una cuenta de Google y [Node.js](https://nodejs.org) 24 o posterior. El plan gratuito de Firebase alcanza para empezar.

1. En [console.firebase.google.com](https://console.firebase.google.com), crear un proyecto.
2. En **Authentication > Método de acceso**, activar **Google** y **Correo electrónico/contraseña**.
3. En **Firestore Database**, crear la base de datos en **modo producción**. La ubicación no se puede cambiar después; para Argentina conviene `southamerica-east1`.
4. En **Configuración del proyecto > Tus apps**, agregar una app web. Copiar `.env.example` como `.env.production` y completarlo con los datos que aparecen.
5. En la carpeta del proyecto:

   ```bash
   npm install
   npx firebase login
   npx firebase use --add
   npm run deploy
   ```

Al terminar muestra la dirección de la app, del tipo `https://tu-proyecto.web.app`. Para que Google muestre un nombre claro al entrar, se puede cambiar el nombre público del proyecto en su configuración.

## Desarrollo

Los emuladores necesitan Java 25 o posterior. Usan datos de prueba, nunca los reales.

```bash
npm run emuladores
```

```bash
npm run dev
```

| Comando | Qué hace |
| --- | --- |
| `npm test` | Prueba los cálculos de gastos, fechas y rutas |
| `npm run test:reglas` | Prueba las reglas de seguridad contra el emulador |
| `npm run build` | Revisa los tipos y genera `dist/` |

## Seguridad

Los permisos están en `firestore.rules` y los aplica el servidor, no la app. Solo los miembros leen un viaje; solo quien lo creó edita sus datos, saca gente o lo borra. Al sacar a alguien cambia el link, así que no puede volver con el anterior. Cualquier cambio en ese archivo debería sumar su caso en `tests/rules`.

Como el registro es abierto, conviene activar [App Check](https://firebase.google.com/docs/app-check) antes de difundirla mucho, para que nadie use la base desde fuera de la app.

## Servicios externos

La app consulta servicios gratuitos desde el teléfono de cada persona. Son adecuados para grupos chicos y sin fines comerciales; si crece, hay que pasar a un proveedor pago o propio.

| Servicio | Para qué | A tener en cuenta |
| --- | --- | --- |
| [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/) | Fondo del mapa | No permite uso intensivo ni sin conexión. Se cambia con `VITE_TILE_URL` |
| [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) y [Photon](https://photon.komoot.io/) | Buscar lugares | No permiten buscar con cada letra; por eso está el botón "Buscar" |
| [OSRM de FOSSGIS](https://routing.openstreetmap.de/about.html) | Rutas | Se consulta de a una por vez y el resultado queda guardado en el teléfono |
| [Open-Meteo](https://open-meteo.com/en/terms) | Clima y ciudades | Gratis solo para uso no comercial |
