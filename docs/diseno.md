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

## Tareas y estrellas

- **Las estrellas no se convierten en plata.** Pagar cada tarea de la casa convierte la ayuda en una negociación. La plata sigue dependiendo de las reglas de la mensualidad, y las estrellas dan una mascota que crece y una salida en familia.
- **La meta es de todos.** Suma las estrellas de los hermanos, así colaboran en lugar de competir. Cada chico ve el total, pero no el detalle de los demás.
- **La mascota no se enferma ni retrocede.** Un día sin tareas no castiga.
- **Se marca solo el día de hoy** y sin aprobación de un adulto, que puede ver todo y desmarcar. Pedir permiso por cada cepillado de dientes haría que se deje de usar.
- **Es opcional.** Hasta que un adulto carga tareas o una meta, los chicos no ven la sección.

## Seguridad

- Claves y PIN con PBKDF2 y sal propia. Sesión en cookie `HttpOnly`, `Secure`, `SameSite=Strict`; en la base solo queda su hash.
- Tras 5 errores seguidos el usuario se bloquea 30 segundos, y la espera se duplica hasta 1 hora. Un adulto lo destraba cambiando el PIN.
- Los adultos entran por invitación: un link de un solo uso que vence a los 7 días. No hay registro abierto, porque la dirección es pública y un adulto ve los datos de todos los chicos.
- Los chicos entran con un link común a toda la familia, que muestra sus nombres y pide el PIN. Es reutilizable y no vence, así que el PIN sigue siendo lo que protege: se bloquea a los cinco errores. Sin el link, la app no muestra ningún nombre. Ese link se guarda legible en la base para poder volver a copiarlo; el de los adultos no, porque da permisos por sí solo.
- Abrir un link con otra sesión iniciada pregunta qué hacer en vez de entrar a esa cuenta.
- La clave de un adulto pide solo 4 caracteres, porque hoy es un juego familiar y no mueve plata. El bloqueo por intentos cubre lo básico; si la app crece, hay que subir esa exigencia.
- La primera cuenta exige `SETUP_CODE`, para que nadie se adueñe de una instalación recién publicada.
