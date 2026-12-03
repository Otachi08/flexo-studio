# Flexo Studio 2.4 · Gestión de preprensa

La interfaz incorpora un panel de actividad, un acceso renovado y una paleta azul tinta y violeta. El módulo **Preprensa** conserva los cálculos anteriores, los materiales, las aprobaciones y las fichas.

## Facturación interna (DOP)

Administradores y supervisores pueden crear facturas desde **Facturación** o con **Facturar** en un trabajo guardado. Incluye cliente, identificación opcional, emisión y vencimiento, hasta 50 conceptos, descuentos e impuesto configurable. El impuesto se calcula sobre el subtotal descontado; cada concepto y el impuesto se redondean a centavos. La tasa inicial es 0: selecciona la que corresponda.

La numeración FS es automática. Las facturas pendientes pueden marcarse pagadas o anuladas; no se borran ni se cambian sus importes. Para corregir una pendiente, anúlala y crea otra. Los operadores pueden consultar e imprimir. La impresión permite guardar PDF desde el navegador. Son comprobantes internos, sin NCF ni integración de emisión fiscal electrónica.

Las facturas se conservan en la misma base local y están incluidas en el respaldo JSON. Restaurar un respaldo reemplaza también la facturación; los respaldos anteriores no contienen facturas. Guarda un respaldo reciente antes de restaurar. El nombre del lanzador se conserva como `Iniciar-FlexoCalc` por compatibilidad.

---

# FlexoCalc Pro 2.3.1

Aplicación local de preprensa con usuarios, roles, materiales con aprobación y temas personales. No necesita internet ni suscripción. Requiere Python 3.8+ y un navegador moderno. **Mantén el lanzador abierto:** el inicio de sesión y los datos se validan en el servidor local del equipo.

## Abrir y crear tu cuenta

En Linux, desde la carpeta del programa:

```sh
./Iniciar-FlexoCalc.sh
```

También puedes ejecutar `python3 iniciar.py`. La dirección es `http://127.0.0.1:8765/index.html?v=2.2`. En Windows, con Python 3 instalado, utiliza `Iniciar-FlexoCalc.bat`; en macOS utiliza `python3 iniciar.py`.

1. En la primera apertura, crea tu cuenta de administrador: nombre, usuario y contraseña de 12 a 128 caracteres. No hay contraseña predeterminada.
2. En Configuración puedes añadir cuentas para tu equipo.
3. Si hay datos de la versión 2.0 en el mismo navegador, aparecerá **Importar datos anteriores**. Respáldalos primero. Importar reemplaza el espacio actual y reinicia las aprobaciones; conserva la copia anterior en el navegador.
4. Al terminar, pulsa **Cerrar sesión**. Las sesiones duran hasta ocho horas y las contraseñas no se guardan en texto plano.

La cuenta inicial la crea el propietario. Las cuentas utilizadas durante las pruebas no forman parte del paquete distribuido.

## Datos de empresa y comprobante

El nombre y correo se registran una vez. Para modificarlos, un administrador pulsa **Modificar datos de empresa** y confirma su contraseña actual. Restaurar un respaldo no reemplaza la identidad ya registrada.

En Trabajos, **Revisar ficha** abre el comprobante completo. El supervisor o administrador confirma la revisión y pulsa **Aceptar y aprobar**. La ficha muestra **Aprobado**, responsable y fecha; también permite imprimir o guardar PDF.

En este equipo Zorin OS, abre **FlexoCalc** desde el Escritorio. Mantén abierta la terminal del lanzador mientras usas el programa. Un segundo inicio abre la instancia existente.

## Roles

| Acción | Operador | Supervisor | Administrador |
|---|---|---|---|
| Calcular, guardar trabajos y exportar datos del taller | Sí | Sí | Sí |
| Crear/editar materiales y solicitar aprobación | Sí | Sí | Sí |
| Aprobar/rechazar materiales y revisar trabajos | No | Sí | Sí |
| Eliminar materiales o trabajos revisados | No | Sí | Sí |
| Restaurar/importar datos e identidad comercial | No | No | Sí |
| Crear/desactivar usuarios | No | No | Sí |
| Cambiar contraseña y apariencia propia | Sí | Sí | Sí |

Los usuarios trabajan sobre la misma base local del taller. No son espacios privados separados. Los permisos se comprueban en el servidor; ocultar botones no es la única protección. Las fichas guardadas conservan sus entradas originales: usa una copia para cambiar un trabajo.

## Aprobación de materiales

1. Crea el material con nombre, espesor, K y procedencia técnica. El estado inicial es **Borrador**.
2. Pulsa **Solicitar aprobación** e introduce una justificación. El material queda **Pendiente de revisión**.
3. Un supervisor o administrador puede **Rechazar** con motivo o **Aprobar con prueba**.
4. La tolerancia permitida es de 0 a 4,9 mm inclusive. La aprobación exige máquina/montaje, referencia de la prueba, medida objetivo, medida obtenida y tolerancia en mm. El servidor rechaza medidas fuera de tolerancia.
5. Quedan registrados responsable, fecha, observaciones y evidencia. El historial permite seguir solicitudes, decisiones y cambios.
6. Editar nombre, espesor, K o fuente reinicia la aprobación a borrador; el historial se conserva. Restaurar un JSON también reinicia las aprobaciones para evitar confiar automáticamente en datos importados.

Un operador puede calcular borradores con materiales no aprobados. Para marcar un trabajo como revisado se necesita un supervisor/administrador y una ficha creada con un perfil aprobado. La ficha guarda una copia de la aprobación utilizada; modificaciones posteriores no reescriben la historia del trabajo.

La aprobación registra la verificación del taller, no una certificación externa. El supervisor define una tolerancia técnicamente adecuada. Los valores iniciales heredados no están validados por fabricante. La prueba física y la fuente real siguen siendo responsabilidad del taller.

## Temas y personalización

En **Configuración → Apariencia personal**:

- Blanco, oscuro o personalizado.
- Color principal, fondo, tarjetas, texto y barra lateral.
- Espaciado cómodo/compacto, redondeado y tamaño del texto.
- Vista previa, guardar, restablecer valores y descartar vista previa.

Las preferencias pertenecen a cada usuario. Se verifican contrastes mínimos para el texto y el color principal; una combinación ilegible no se puede guardar. Restablecer cambia la vista previa; pulsa Guardar para hacerlo permanente.

## Cálculos y fichas

- `L = D − K`.
- `Escala = (L / D) × 100`.
- `Reducción = (K / D) × 100`.
- En manga: `D = π × (Ø exterior + 2 × cinta + 2 × cliché)`.

Las entradas del trabajo aceptan mm o pulgadas. K y espesor del cliché siempre se especifican en mm; resultados dimensionales en mm. Selecciona el eje X o Y según la dirección de avance. El diseño puede tener una longitud distinta de la repetición: el campo opcional calcula esa longitud compensada. No aplicar de nuevo la compensación en el RIP.

L es una repetición compensada, no una instrucción de corte/junta. El modelo geométrico no incluye compresión, presión ni paso del engranaje. La interfaz redondea a tres decimales; escala y reducción redondeadas pueden sumar 100,001 %. La fuente técnica de referencia es [MacDermid Tech Tip 112](https://macdermidgraphics.com/sites/default/files/2025-02/Tech-Tip-112%20Distortion%20Correction%20Factors.pdf).

**Ficha / PDF** utiliza la impresión del navegador. Selecciona “Guardar como PDF” si necesitas un archivo. Las fichas incluyen entradas, material, autor y aprobación utilizada.

## Datos, respaldo y recuperación

- Base de datos: `data/flexocalc.sqlite3`, dentro de la carpeta del programa. Se crea en el primer inicio; no se distribuye una base con usuarios de prueba.
- El JSON descargable incluye trabajos, materiales y configuración del taller. No incluye contraseñas, sesiones, cuentas ni preferencias personales. La restauración exige administrador y reinicia aprobaciones.
- Para un respaldo completo que conserve usuarios, historial de auditoría y preferencias, **cierra el lanzador y copia la carpeta `data` completa** a un lugar seguro. No la compartas públicamente.
- CSV es una exportación de consulta, no permite restaurar el taller.
- Límites: 2.000 trabajos, 200 perfiles, 100 usuarios y archivos JSON de hasta 10 MB.
- Las revisiones de datos evitan que una ventana sobrescriba silenciosamente cambios de otra. Ante un conflicto, conserva las medidas pendientes y recarga.

Si olvidaste una contraseña, el responsable autorizado del equipo puede recuperarla desde la terminal de esa carpeta:

```sh
python3 iniciar.py --reset-password nombre-de-usuario
```

La nueva contraseña se introduce de forma oculta y debe repetirse. La operación requiere permisos sobre la base local, queda registrada y cierra las sesiones del usuario. No existe un endpoint web de recuperación sin autenticar.

## Alcance de seguridad y modo offline

Contraseñas con PBKDF2-HMAC-SHA256, 600.000 iteraciones y sal aleatoria; cookies de sesión HttpOnly/SameSite, expiración, límite de intentos, validación de origen y token CSRF. La base y los archivos Python no se sirven por HTTP. El servidor solo escucha en `127.0.0.1`.

Esto controla el acceso en la aplicación; **no cifra la base de datos ni protege frente a alguien con control de tu cuenta del sistema operativo o acceso al archivo SQLite**. Protege el usuario del equipo y sus copias. No publiques este servidor directamente en internet ni lo conviertas en servicio de red sin una arquitectura específica para ello.

El paquete funciona sin internet, con su lanzador en ejecución. Abrir `index.html` directamente o alojarlo como sitio estático ya no da acceso a los módulos protegidos. La PWA conserva los recursos de interfaz, pero no cachea respuestas privadas ni sustituye al servidor local. Instalar la PWA depende del navegador. Windows/macOS y cada impresora necesitan su prueba de aceptación.

## Actualizar

1. Exporta JSON y respalda `data` con el lanzador cerrado.
2. Sustituye los archivos del programa, **conservando `data`**.
3. Abre el lanzador nuevo y la dirección con `?v=2.2`. Cierra pestañas antiguas o acepta la actualización cuando aparezca.
4. Verifica acceso y trabajos. Si vienes de 2.0, crea administrador e importa el respaldo anterior.

## Pruebas para desarrollo

```sh
node tests/core.test.cjs
node tests/worker.test.cjs
python3 tests/backend_test.py
python3 tests/http_test.py
```

Node solo se requiere para las pruebas JavaScript, no para utilizar el producto. El servidor y las pruebas Python usan la biblioteca estándar.

Los trabajos guardados antes de aprobar el material se pueden aprobar desde **Revisar y aprobar trabajo** cuando el perfil original ya está aprobado y conserva nombre, fuente, espesor y K idénticos. La aprobación se incorpora a la ficha con responsable y fecha.

Al guardar un cálculo personalizado se crea automáticamente una ficha base en Materiales, vinculada al trabajo y pendiente de aprobación. Conserva espesor, K y referencia; se puede seleccionar para nuevos cálculos. Solo un Supervisor puede aprobar estas fichas, incluso si las edita un administrador. El trabajo conserva su comprobante completo y requiere su aprobación por separado.


## Facturación 2.5

- Crea una factura con cliente, identificación opcional, trabajo vinculado, conceptos, cantidades, descuento e impuesto. Los importes se calculan en DOP y se validan también en el servidor.
- **Guardar factura** asigna el número y abre el documento registrado. **Guardar e imprimir** guarda primero y luego abre la impresión: selecciona tu impresora o Guardar como PDF.
- **Ver detalle / pagos** muestra el documento, su saldo y los pagos. Registra abonos por efectivo, transferencia, tarjeta u otro medio, con fecha y referencia. El saldo se actualiza y, cuando se completa el total, la factura pasa a pagada.
- Los pagos guardados no se editan ni se eliminan. Las facturas emitidas conservan sus importes e identidad de empresa. **Usar como nueva** copia los conceptos a un borrador con fecha actual y nueva numeración al guardar.
- Anula una factura pendiente sin pagos indicando un motivo. Se conserva el documento y la fecha y persona que lo anuló. Las facturas con pagos no se anulan desde este módulo; no incluye un flujo de devoluciones o notas de crédito.
- Busca por cliente, número o identificación y filtra por estado o fecha de emisión. El historial muestra 10 registros por página. **Exportar CSV** descarga todas las coincidencias, no solo la página visible, con importes, cobrado y saldo.
- Las facturas y pagos se guardan en la base SQLite local y se incluyen en el respaldo de Configuración. El CSV sirve para consulta; usa el respaldo JSON para restaurar datos. Los registros anteriores siguen siendo compatibles; las antiguas facturas pagadas se muestran sin desglose de pagos.
- La facturación genera comprobantes internos. No emite NCF ni comprobantes fiscales electrónicos. Administradores y supervisores gestionan facturas; operadores pueden consultarlas e imprimirlas.

Después de actualizar, cierra y vuelve a abrir el lanzador local y actualiza la aplicación para cargar la versión 2.5.0.

Pruebas: `node --test tests/*.test.cjs` y `python3 -m unittest discover -s tests -p '*_test.py'`.
La prueba de navegador `tests/billing-browser.cjs` requiere Playwright, un navegador Chromium y un servidor **de prueba** en el puerto 8797 con `--data-dir` apuntando a una carpeta temporal. No se debe ejecutar sobre datos reales. Se pueden configurar `PLAYWRIGHT_MODULE` y `BROWSER_PATH`.


## Acceso después de varios días (2.5.1)

Las contraseñas no vencen por inactividad. La sesión normal dura ocho horas; al entrar puedes marcar **Mantener sesión 30 días en este equipo**. Usa esta opción solo en tu equipo de confianza. Cerrar sesión, cambiar la contraseña o desactivar la cuenta invalida el acceso guardado.

Si aparece «Usuario o contraseña incorrectos», comprueba el nombre de usuario, Bloq Mayús y la contraseña con **Mostrar contraseña**. Si necesitas recuperar la cuenta, abre `Recuperar-acceso.desktop` o ejecuta `./Recuperar-acceso.sh` desde esta carpeta. También puedes ejecutar `python3 iniciar.py --recover-access`. La recuperación es local: muestra los usuarios, pide una nueva contraseña dos veces y conserva la base de trabajos/facturas. No envíes contraseñas por chat. No habilita cuentas desactivadas.

Un error de conexión es distinto: inicia el lanzador local. Los cambios se cargan después de reiniciar el lanzador y actualizar la aplicación.
