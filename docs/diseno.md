# Decisiones de diseño

**Objetivo.** Pasar la app original, que funcionaba dentro de Claude, a una versión independiente para una sola familia, sin que el uso dependa de tener cuenta en Claude.

**Fuera de alcance.** Varias familias, mover plata de verdad y traer datos de la versión anterior (no tenía movimientos ni exámenes cargados).

## Alternativas

| Opción | A favor | En contra |
| --- | --- | --- |
| **Cloudflare Worker + D1 (elegida)** | Página, servidor y base en un solo lugar. Se publica desde GitHub | Hay que mantener el manejo de usuarios propio |
| Firebase | Usuarios y tiempo real resueltos | Los chicos necesitarían un correo, real o inventado, y corregir exámenes en el servidor exige el plan pago |
| Supabase | Postgres y usuarios resueltos | El plan gratis limita los proyectos y los pausa por inactividad |

## Diferencias con la original

| Antes | Ahora | Por qué |
| --- | --- | --- |
| Examen con reintentos ilimitados y respuestas a la vista | Un intento por día, corregido en el servidor, sin mostrar cuáles estaban mal | Se podía aprobar todo por descarte en minutos |
| El premio se sumaba solo | Lo confirma un adulto | Suma todos los meses del año |
| Modo hijos guardado en el navegador | Permisos en el servidor | Se salía borrando los datos del navegador |
| Un movimiento atrasado se perdía o cambiaba el pasado | La transferencia hecha queda fija y la diferencia pasa a la próxima | Lo que muestra la app tiene que coincidir con lo transferido |
| Nombres en el código | Se cargan desde la app | El repo es público |

## Práctica y seguimiento

- **La práctica y el examen no se mezclan.** Las lecciones muestran la respuesta en el momento, porque así se aprende. Por eso no dan plata y sus preguntas no son las del examen.
- **El nivel de un tema sale de las últimas cinco respuestas**, no de todas. Si un chico aprendió algo que antes no le salía, se nota enseguida.
- **Los adultos ven el error, no solo el porcentaje.** “Respondió esto y era esto otro” sirve para ayudar; un 60% no. Al chico se le muestra qué tema repasar, sin la pregunta ni la respuesta del examen.
- **Se adapta sin IA.** El repaso se arma con las respuestas de cada chico. No tiene costo, no manda datos de menores a otro servicio y siempre explica lo mismo de la misma forma. Un tutor que converse sería un paso aparte.
- **Las respuestas esperan en el celular** hasta que el servidor confirma que las recibió. Quedarse sin internet no borra una lección.
- **La canción no se guarda en la app.** Una grabación tiene dueño y este repositorio es público, así que se guarda solo el link y suena en el reproductor oficial, cuando el chico toca el botón. El ritmo que arranca solo es propio.

## Tareas y estrellas

- **Las estrellas no se convierten en plata.** Pagar cada tarea de la casa convierte la ayuda en una negociación. La plata sigue dependiendo de las reglas de la mensualidad, y las estrellas dan una mascota que crece y una salida en familia.
- **La meta es de todos.** Suma las estrellas de los hermanos, así colaboran en lugar de competir. Cada chico ve el total, pero no el detalle de los demás.
- **La mascota no se enferma ni retrocede.** Un día sin tareas no castiga.
- **Se marca solo el día de hoy** y sin aprobación de un adulto, que puede ver todo y desmarcar. Pedir permiso por cada cepillado de dientes haría que se deje de usar.
- **Es opcional.** Hasta que un adulto carga tareas o una meta, los chicos ven solo su mascota, que eligen al entrar por primera vez.

## Seguridad

- **Se entra solo con una clave**, sin usuario: es un juego familiar y un ingreso largo hace que se deje de usar. Sirve cualquier texto o número, sin largo máximo, y no se repite, porque también es lo que identifica a la persona. No distingue mayúsculas, y si son solo números ignora puntos, guiones y espacios: un teléfono se puede escribir de cualquier forma.
- **El único piso son 4 caracteres**, sin 0000, 1234 ni parecidos: la dirección es pública y con menos entraría cualquiera. Se puede usar un teléfono o un cumpleaños, pero el formulario avisa que los conoce toda la familia, y al entrar por primera vez cada adulto puede elegir una que sepa solo él.
- **Límite de intentos.** Una clave corta tiene pocas combinaciones, así que lo que protege es no dejar probarlas. Desde el décimo error, cada conexión espera 30 segundos, y la espera se duplica hasta 1 hora. Con 200 errores en un día entre todas las conexiones, la entrada queda en pausa hasta que se vencen; quien ya está adentro no lo nota. El costo es que alguien podría provocar esa pausa a propósito.
- **Entrar bien no borra los errores anteriores**: si no, con una clave propia se podrían probar las demás sin límite.
- **El link personal trae la clave** después de `#`, que el navegador no manda al servidor, y se borra de la barra al entrar. Quien tenga el link entra como esa persona.
- **Sesión de 180 días desde el último uso**, en una cookie `HttpOnly`, `Secure`, `SameSite=Strict`. En la base quedan solo los hash de sesiones y claves. El de la clave usa PBKDF2 con una sal común, porque hay que encontrar a la persona a partir de ella; si se filtra la base, eso no protege a una clave corta.
- **Cambiar una clave** anula la anterior y cierra las sesiones de esa persona, salvo la que hace el cambio.
- **Solo los adultos dan de alta**, y confirman que son mayores de 18 años. No hay registro abierto, porque la dirección es pública y un adulto ve los datos de todos los chicos. Se puede cargar a alguien sin clave: aparece en la lista y no puede entrar hasta que se le ponga una.
- **La primera cuenta es la que administra**: se muestra aparte de la familia y ningún otro adulto le puede cambiar el nombre ni la clave. En lo demás, todos los adultos pueden lo mismo.
- **Abrir el link de otra persona con una sesión iniciada pregunta** qué hacer en vez de cambiar de cuenta.
- La tabla `users`, de la versión con usuario y contraseña, se copia a `people` al arrancar y queda sin uso. Así las dos versiones conviven mientras se publica y se puede volver atrás.
- La primera cuenta exige `SETUP_CODE`, para que nadie se adueñe de una instalación recién publicada.

## Entrada y bienvenida

- **La entrada es una camiseta**: azul de punta a punta y una franja dorada donde están paradas las mascotas del juego. Es lo único llamativo; el resto queda quieto. El encabezado repite azul y franja en toda la app.
- **La bienvenida aparece una vez por persona en cada dispositivo.** Los chicos eligen su mascota y ven en tres líneas de qué se trata. A los adultos les ofrece cambiar la clave que les dieron.
- **"Para arrancar"** les muestra a los adultos qué falta (chicos, claves, tareas) y desaparece cuando está todo.
