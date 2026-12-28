# Jugando a las finanzas

App familiar para que los chicos aprendan a manejar su plata: la mensualidad sube o baja según premios y costos, se ajusta por inflación (IPC) y crece al aprobar módulos de finanzas. La idea y el diseño original son de Daniel Rosales.

## Qué hace

- **Mensualidad**: base ajustada por IPC, más premios y menos costos del mes anterior. Si el mes queda en rojo, la deuda pasa al siguiente.
- **Transferencias**: un adulto marca cada una como hecha. Ese monto queda fijo y cualquier cambio posterior se compensa en la siguiente.
- **Aprendé finanzas**: 5 módulos con 25 lecciones y un examen por módulo. Hay un intento por día, corrige el servidor y el premio se suma cuando un adulto lo confirma.
- **Cronómetro y simulador**: cuánto trabajo cuesta cada peso y qué le hace la inflación al ahorro.
- **Tareas y estrellas**: los adultos arman la lista de tareas. Cada una da estrellas que hacen crecer a la mascota del chico y acercan una meta de toda la familia. No se cambian por plata.
- **Usuarios**: los adultos entran con clave y los chicos con un PIN de 6 números. Cada chico ve solo lo suyo.
- **Link de los chicos**: uno solo para todos. Lo abren, tocan su nombre y ponen el PIN. Un adulto lo crea, lo cambia o lo desactiva desde **Familia**.
- **Celular**: una sección por vez con una barra abajo. Se puede agregar a la pantalla de inicio como una app.

## Publicarla en Cloudflare (sin usar la terminal)

1. En Cloudflare, entrá a **Workers & Pages → Create → Import a repository** y elegí este repo. Dejá los valores que propone y apagá **Enable Preview builds**, para que las versiones de prueba no usen los datos reales. La base ya está indicada en `wrangler.jsonc`; para publicar en otra cuenta, creá una base D1 ahí y cambiá su id en ese archivo.
2. En el Worker creado, abrí **Settings → Variables and Secrets** y agregá un secreto llamado `SETUP_CODE` con un código largo inventado por vos.
3. Abrí la dirección `…workers.dev` del Worker. La primera vez pide ese código y crea la cuenta del primer adulto.
4. En **Familia**, creá un link de invitación para el otro adulto, que elige su propio usuario y clave, y agregá a los chicos. Después creá el **link de los chicos** y mandáselo.

### Dirección propia (opcional)

Las direcciones gratuitas siempre llevan un agregado (`…workers.dev`). Para usar solo el nombre hace falta un dominio propio:

1. En Cloudflare, abrí **Domain Registration → Register Domains** y comprá el dominio.
2. En el Worker, entrá a **Settings → Domains & Routes → Add → Custom domain** y escribí el dominio. Cloudflare se ocupa del DNS y del certificado.
3. Entrá por la dirección nueva y creá ahí los links: los de la anterior apuntan a la anterior. Cuando todo funcione, en la misma pantalla podés apagar `workers.dev`.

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
| `public/lessons.js` | Lecciones |
| `public/stars.js` | Etapas de la mascota, días de cada tarea y lista sugerida |
| `public/pets.js` | Dibujos de las mascotas |
| `public/app.js` | Interfaz |
| `public/manifest.js` | Nombre e íconos al agregarla a la pantalla de inicio |
| `src/api.js` | Rutas y permisos |
| `src/auth.js` | Claves, sesiones y bloqueo por intentos |
| `src/exam.js`, `src/quiz.js` | Exámenes y respuestas |

## Límites conocidos

- El calendario está fijo en 2027 (`YEAR` en `public/calc.js`).
- El IPC y el dólar se cargan a mano.
- No hay recuperación de clave por correo: la cambia otro adulto desde **Familia**. Conviene tener dos adultos cargados.
- Las respuestas de los exámenes están en `src/quiz.js`. La app no las muestra, pero al ser público el repo, un chico que lo encuentre puede leerlas.
