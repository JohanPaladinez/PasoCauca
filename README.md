# Paso Clínico

Prototipo académico de la Universidad del Cauca para valorar el pie en personas con diabetes. Las cuentas, los pacientes y las imágenes de la demostración pueden ser ficticios.

- [Abrir la demo web](https://paso-clinico-demo-cauca.anachaque113.chatgpt.site/)
- [Descargar APK 1.2 para Android](https://paso-clinico-demo-cauca.anachaque113.chatgpt.site/descargar/Paso-Clinico.apk)

## Recorrido de la demo

1. Crea un perfil de **Enfermería** o **Médico especialista**. Para iniciar sesión puedes usar tu nombre de usuario o correo.
2. En Enfermería, abre **Perfiles**, ponle nombre al centro y genera un código para el correo de la cuenta del médico. Cada código es de un solo uso.
3. En Medicina, abre **Mi perfil → Acceso a centros de salud** y agrega el código. Puedes consultar un centro autorizado a la vez. El centro puede retirar el permiso.
4. En una **Nueva valoración**, abre la ayuda de la etapa para consultar los videos de referencia. Las tarjetas enlazan a su fuente y requieren internet para reproducirse.

Administración usa una cuenta preconfigurada en el servidor. Para la demostración, usa exclusivamente datos e imágenes ficticios.

## Android y uso sin conexión

El APK firmado está en android/releases/Paso-Clinico.apk y admite Android 8 o posterior. Inicia sesión con conexión la primera vez en cada dispositivo. Enfermería puede guardar pacientes y valoraciones con fotos sin conexión. Los cambios se sincronizan al recuperar internet con la app abierta. Los registros del especialista requieren conexión para comprobar el acceso al centro.

## Desarrollo

Requiere Node.js 22.13 o posterior para las pruebas con SQLite integrado.

~~~sh
npm ci
npm test
npm run build
~~~

La compilación genera dist/client para la interfaz y dist/server/index.js para el servidor. El comando npm run dev sirve la interfaz local y espera la API en http://127.0.0.1:3211.

- **Servidor.** Configura las conexiones DB (Cloudflare D1) y BUCKET (Cloudflare R2) y aplica las migraciones de drizzle en orden. Para desplegar con Sites, configura el identificador de tu propio proyecto en .openai/hosting.json.
- **Administración.** Configura PASO_ADMIN_CREDENTIAL como secreto del entorno del servidor. El valor contiene la sal de 16 bytes y el resultado PBKDF2-SHA-256 de 32 bytes (100 000 iteraciones), codificados como saltHex:hashHex. Usa .env.example como referencia para el nombre de la variable.
- **APK.** Después de compilar la web, usa android/build-apk.ps1 con JDK, Android SDK Platform 35, Android Build Tools 35 y Python. Firma las actualizaciones con la clave correspondiente y conserva esa clave fuera del repositorio. Para servir el APK, colócalo en android/releases y ejecuta node scripts/build-worker.mjs.
- **Fuentes tipográficas.** Consulta THIRD_PARTY_LICENSES para las licencias de DM Sans y Manrope.

## Nota de Git

La nota de esta entrega está asociada al commit de publicación. Para verla después de clonar el repositorio, descarga la referencia de notas.

~~~sh
git fetch origin refs/notes/commits:refs/notes/commits
git log -1 --show-notes
~~~
