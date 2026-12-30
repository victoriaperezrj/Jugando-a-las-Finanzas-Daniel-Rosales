# Jugando a las finanzas

App familiar para que los chicos aprendan a manejar su plata: la mensualidad sube o baja según premios y multas, se ajusta por inflación (IPC) y crece al aprobar módulos de finanzas. La idea y el diseño original son de Daniel Rosales.

## Qué hace

- **Varias familias**: con el mismo link, cualquier adulto toca **Crear mi familia**, elige un usuario y su clave, y tres pasos después tiene todo armado: sus hijos con su clave, qué reciben por mes y los premios y multas. Cada familia ve solo lo suyo.
- **Plata u otra cosa**: la mensualidad puede ser plata o, por ejemplo, minutos de pantalla, puntos o figuritas. Si no es plata, la app no muestra dólares, inflación ni horas de trabajo.
- **Premiar o multar en dos toques**: apenas entran, los adultos ven a cada hijo con sus botones **Premiar** y **Multar**. Un toque muestra las reglas de la casa y otro la aplica, con opción de deshacer. También sirve para algo que no está en las reglas.
- **Dólar MEP al día**: se actualiza solo y cada chico puede ver la cuenta completa de lo que le toca, en pesos y en dólares, para hacerla con su calculadora.
- **Mensualidad**: base ajustada por IPC, más premios y menos multas del mes anterior. Si el mes queda en rojo, la deuda pasa al siguiente.
- **Transferencias**: un adulto marca cada una como hecha. Ese monto queda fijo y cualquier cambio posterior se compensa en la siguiente.
- **Aprendé jugando**: un camino de 5 niveles y 25 temas. Cada lección son 5 ejercicios con respuesta y explicación al instante, y lo que sale mal vuelve al final. La dificultad se adapta a cada chico: preguntas de base si el tema es nuevo o le cuesta, desafíos si ya lo sabe. Hay racha de días, racha en equipo con los hermanos y un repaso que arranca por lo que más le cuesta. La primera lección del día da estrellas para la mascota.
- **Examen por nivel**: un intento por día. Corrige el servidor y el premio se suma cuando un adulto lo confirma. Al aprobar hay festejo con música, y cada chico puede tener su canción de YouTube o Spotify.
- **Cómo vienen aprendiendo**: apenas entran, los adultos ven cuánto practicó cada hijo, cuántos temas ya maneja, cuál le cuesta más y una idea para charlarlo en casa. En el detalle está cada tema, con la pregunta en la que se confundió.
- **Cronómetro y simulador**: cuánto trabajo cuesta cada peso y qué le hace la inflación al ahorro.
- **Una mascota propia**: cada chico elige la suya, le pone nombre y la viste con accesorios que se abren al responder bien.
- **Tareas y estrellas**: los adultos arman la lista de tareas. Cada una da estrellas que hacen crecer a la mascota del chico y acercan una meta de toda la familia. No se cambian por plata.
- **Entrar con el usuario de la familia y una clave**: el usuario es uno para toda la casa y se escribe la primera vez en cada celular; después alcanza con la clave. La primera familia de la instalación entra sin usuario, y puede ponerse uno. Un adulto da de alta a cada persona desde **Familia** y le pone la clave que quiera, con números o letras y sin largo máximo, en el momento o más tarde. El link es el mismo para todos: cada persona escribe su clave una vez y su celular la recuerda. Dos familias pueden usar la misma clave. Cada adulto puede cambiar la suya cuando quiera. Cada chico ve solo lo suyo.
- **Control de la app**: quien administra ve en su inicio cuánto la usa cada persona de su familia por día, los totales de las demás familias, sin nombres, cuánto tarda en abrir, en qué pantalla se ve y los errores, que se anotan solos.
- **Celular**: una sección por vez con una barra abajo. Se puede agregar a la pantalla de inicio como una app.

## Publicarla en Cloudflare (sin usar la terminal)

1. En Cloudflare, entrá a **Workers & Pages → Create → Import a repository** y elegí este repo. Dejá los valores que propone y apagá **Enable Preview builds**, para que las versiones de prueba no usen los datos reales. La base ya está indicada en `wrangler.jsonc`; para publicar en otra cuenta, creá una base D1 ahí, cambiá su id en ese archivo y borrá `MAIN_URL`.
2. En el Worker creado, abrí **Settings → Variables and Secrets** y agregá un secreto llamado `SETUP_CODE` con un código largo inventado por vos.
3. Abrí la dirección `…workers.dev` del Worker. La primera vez pide ese código, y ahí elegís tu nombre y tu clave. Esa cuenta es la que administra la app: ningún otro adulto la puede cambiar.
4. En **Familia → Agregar persona**, sumá al otro adulto y a los chicos, y pasale a cada uno la dirección de la app y su clave.
5. Para sumar a otra familia, compartí la dirección: se crea sola desde **Crear mi familia**.

### Dirección más corta, gratis (opcional)

La dirección `…workers.dev` incluye el nombre de la cuenta. Cloudflare Pages da una sin ese nombre, `<proyecto>.pages.dev`, y la carpeta `pages/` publica ahí la misma app con la misma base:

1. Abrí [la creación de Pages con GitHub](https://dash.cloudflare.com/?to=/:account/pages/new/provider/github). El menú **Create application** del panel ya no la muestra: desde ahí se crea otro Worker.
2. Elegí este repo y completá: **Project name** `jugandoalasfinanzas`, **Production branch** `main`, **Build command** `npm run build`, **Build output directory** `dist` y, en las opciones avanzadas, **Root directory** `pages`.
3. Poné la dirección nueva en `MAIN_URL`, en `wrangler.jsonc`: quien abra la de `workers.dev` pasa a la nueva, también con los links ya enviados. La sesión no pasa: hay que volver a poner la clave.

Las versiones de prueba de Pages no tienen base, así que no tocan los datos reales. Para una dirección sin ningún agregado hace falta comprar un dominio, desde la pestaña **Domains** del Worker.

`SETUP_CODE` se usa una sola vez. Después de crear la primera cuenta se puede borrar.

> Este repo es público. Nombres, claves y movimientos viven solo en la base de datos: no los escribas en el código, en los commits ni en los issues.

## Desarrollo

Requiere Node 22.13 o superior.

```bash
npm install
```

```bash
echo 'SETUP_CODE=codigo-local' > .dev.vars
```

```bash
npm run dev
```

```bash
npm test
```

| Archivo | Contenido |
| --- | --- |
| `public/calc.js` | Cálculo de la mensualidad, compartido por el navegador y el servidor |
| `public/lessons.js` | Explicación de cada tema |
| `public/practice.js` | Ejercicios y desafíos, nivel de cada tema, lección a medida, repaso y consejos para los adultos |
| `public/lesson.js` | Lección a pantalla completa |
| `public/party.js` | Festejo de nivel y ritmo de cuarteto generado por código |
| `public/report.js` | Aviso de errores del navegador |
| `public/control.js` | Control de la app, para quien administra |
| `public/theme.js` | Modo claro, oscuro o automático |
| `public/song.js` | Lectura de links de YouTube y Spotify |
| `public/stars.js` | Etapas y accesorios de la mascota, días de cada tarea y lista sugerida |
| `public/pets.js` | Dibujos de las mascotas y sus accesorios |
| `public/letras/` | Tipografías y sus licencias |
| `public/app.js` | Interfaz |
| `public/start.js` | Primeros pasos de una familia nueva |
| `public/code.js` | Formato de la clave y del usuario de la familia |
| `public/manifest.webmanifest` | Nombre e íconos al agregarla a la pantalla de inicio |
| `src/api.js` | Rutas y permisos |
| `src/dolar.js` | Cotización del dólar MEP |
| `src/monitor.js` | Uso, velocidad y errores guardados |
| `src/auth.js` | Claves, sesiones, altas y bloqueo por intentos |
| `src/schema.js` | Tablas y sus cambios, que se aplican solos |
| `pages/` | Publicación en Cloudflare Pages |
| `src/exam.js`, `src/quiz.js` | Exámenes y respuestas |

## Límites conocidos

- El alta de familias es abierta: entran hasta 60, 10 por día desde una misma conexión y 20 personas en cada una (`src/api.js`).
- El calendario está fijo en 2027 (`YEAR` en `public/calc.js`).
- El IPC se carga a mano. El dólar MEP sale de dos páginas gratuitas, dolarapi.com y criptoya.com; si ninguna responde queda el último valor, y desde **Reglas** se puede cargar a mano.
- No hay recuperación por correo: si alguien olvida su clave, un adulto le pone otra desde **Familia → Cambiar**. La de quien creó la familia no la puede cambiar otro adulto: conviene guardarla.
- La app pide confirmar que quien da de alta es mayor de 18 años, pero no puede comprobarlo.
- El ícono de la pantalla de inicio no se actualiza solo: hay que quitarlo y volver a agregarlo.
- En iPhone, el ícono de la pantalla de inicio puede pedir la clave una vez más, porque puede no compartir la sesión con Safari.
- Las respuestas de los exámenes están en `src/quiz.js`. La app no las muestra, pero al ser público el repo, un chico que lo encuentre puede leerlas.
