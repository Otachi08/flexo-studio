# Revisión de FlexoCalc y entrega 2.0.0

Fecha de revisión: 27 de octubre de 2026, America/Santo_Domingo.
Origen: `/home/frainel/Escritorio/flexocalc`.
Alcance: archivos HTML, JavaScript, CSS, manifiesto, service worker, icono y guía comercial. La versión recibida era una calculadora estática pequeña, no una aplicación nativa ni un servicio con backend.

## Hallazgos de la versión original

| Prioridad | Defecto o carencia | Efecto | Resolución |
|---|---|---|---|
| Alta | Cambiar campos numéricos no invalidaba el resultado | Se podía copiar o imprimir un cálculo anterior con nuevas medidas visibles | Cualquier cambio de entrada invalida resultado y ficha |
| Alta | `renderHistorial` confiaba en los objetos guardados y llamaba `toFixed` sin validación | Historial dañado podía detener la inicialización | Validación estructural, bloqueo de escritura y recuperación de datos originales |
| Alta | `sw.js` borraba toda caché cuyo nombre no coincidiera con su versión | Riesgo para otras aplicaciones del mismo origen | Limpieza limitada al prefijo propio; comprobada con prueba automática |
| Alta | K predeterminadas sin fuente técnica ni estado de validación | Podían confundirse con constantes universales | Referencias explícitamente no validadas, perfiles con procedencia y K configurable |
| Media | `guardarHistorial` ocultaba errores de almacenamiento | El usuario podía creer que había guardado | Confirmación solo tras escritura exitosa, aviso ante errores |
| Media | No se validaba espesor personalizado en el método directo | Inconsistencia de entradas y configuración incompleta | Validación uniforme para ambos métodos |
| Media | Escala asumida siempre en Y | Riesgo de aplicar en eje distinto al avance real del archivo | Selector X/Y e instrucciones en ficha |
| Media | Campos `type=number` mezclados con intento de interpretar coma | Comportamiento dependiente del navegador/idioma | Entrada decimal textual con parser explícito |
| Media | Actualizaciones `skipWaiting`/`clients.claim` incondicionales | Cambio de versión durante una sesión de trabajo | Activación de actualización solicitada desde la interfaz |
| Media | Reporte ocultaba formulario y no incluía entradas, cliente ni material | Falta de trazabilidad | Ficha dedicada e independiente de la vista activa |
| Media | Historial de solo diez resultados, sin restauración | Sin gestión documental ni transferencia entre equipos | Trabajos completos, búsqueda, estados, JSON y CSV |
| Media | Un único icono SVG con propósito mixto | Compatibilidad de instalación limitada | Iconos PNG 192 y 512, manifiesto actualizado |
| Baja | Diseño de pantalla única y funciones comerciales mínimas | Experiencia insuficiente para uso recurrente en taller | Navegación por módulos, temas, diseño adaptable y guía integrada |

Los valores K heredados no se han declarado incorrectos: no se dispone de evidencia del fabricante ni de pruebas del montaje para confirmarlos o reemplazarlos. Modificar esos números por aproximaciones genéricas habría ocultado la incertidumbre.

## Cambios entregados

- Núcleo independiente de cálculos y validación (`core.js`).
- Calculadora por desarrollo o manga, mm/pulgadas, eje X/Y, escala/reducción y longitud de diseño.
- Trabajos con cliente, fecha, notas, entradas, material y resultados recalculables.
- Biblioteca editable de materiales y referencias K, sin alterar fichas históricas.
- Ficha de preprensa imprimible, exportación CSV, respaldos JSON y restauración validada.
- Manejo visible de errores de almacenamiento, datos corruptos y cambios entre pestañas.
- Salidas textuales sin insertar HTML de usuario; CSV neutraliza fórmulas y escapa campos.
- Estilos de escritorio/móvil, navegación por teclado, etiquetas, foco y temas claro/oscuro.
- PWA con recursos locales y actualización explícita. Lanzadores Linux/Windows y servidor Python limitado a loopback.

## Verificación realizada

**15 pruebas automáticas aprobadas:** diez de cálculo/validación/CSV y cinco del service worker. Incluyen valores no finitos, K ≥ D, datos vacíos, comas, equivalencia de unidades, resultados de respaldo adulterados, duplicados, independencia de fichas, cachés ajenas y recursos precargados.

**Pruebas funcionales en navegador local:**

- Caso D = 400 mm, K = 9,89 mm: L = 390,11 mm, escala exacta 97,5275 %, diseño 100 mm → 97,5275 mm.
- Guardar trabajo, modificar desarrollo y comprobar que desaparece el resultado anterior.
- Consultar ficha histórica y comprobar que conserva D = 400 mm.
- Confirmación de revisión del taller.
- Crear perfil con coma decimal y fuente; guardar identidad del taller.
- Descargar respaldo JSON y restaurarlo mediante selección de archivo y confirmación.
- Recargar la aplicación y volver a calcular **con el servidor de prueba apagado**.
- Conversión de 400 mm a 15,7480314961 pulgadas y resultado equivalente.
- Intento de convertir `abc`: mensaje visible y unidad anterior conservada.
- Inspección visual a 1365 × 900 y 390 × 844; sin desbordamiento horizontal de documento en móvil.
- Contenido de ficha: identidad, entradas, material, fuente, eje, resultados y advertencia de producción presentes.
- Sin errores ni advertencias de consola en las comprobaciones de interfaz realizadas.

## Límites y aceptación pendientes

1. Validar con **al menos tres casos reales de cada montaje/material que se vaya a ofrecer**. La aprobación de software no certifica la precisión industrial de una K.
2. Revisar una impresión/PDF real en la impresora y navegador objetivo. Se comprobó el contenido de ficha y se definieron estilos A4; no se certifica la paginación de todas las combinaciones de notas/impresoras.
3. Ejecutar aceptación en Windows/macOS y en el navegador que usará cada cliente. Se verificó en el navegador local disponible de este equipo Linux.
4. Probar instalación/desinstalación PWA en el sistema objetivo; el modo offline fue comprobado, la instalación por cada navegador no.
5. Definir titular comercial, precio, soporte y condiciones de venta. No se han publicado ofertas ni cobrado pagos.
6. No hay DRM, clave de activación, firma de instalador ni control de licencias. Los archivos pueden copiarse. Un sistema de licencias offline firmadas requeriría infraestructura de emisión privada fuera del programa distribuido.
7. Persistencia local de navegador, sin cifrado de base de datos ni colaboración multiusuario. Exportar respaldos es parte necesaria del flujo de operación.

**Conclusión:** versión funcional reforzada para demostraciones y pilotos comerciales de pago único. La liberación industrial definitiva depende de validar los parámetros reales del cliente y la instalación de destino; no sería honesto declararla certificada o garantizada sin esas pruebas.

---

# Actualización 2.3.1 — 28 de octubre de 2026

Esta sección sustituye los límites de 2.0 relativos a ausencia de usuarios y almacenamiento exclusivo del navegador. La auditoría anterior se conserva como historial.

## Implementación

- Autenticación local real en Python/SQLite. Administrador inicial elegido por el propietario, sin credenciales predeterminadas.
- Usuarios administrador, supervisor y operador. Comprobación de permisos en servidor, creación/desactivación, cambio de contraseña y recuperación por mantenimiento local autorizado.
- PBKDF2-HMAC-SHA256 con 600.000 iteraciones y sal aleatoria. Sesiones con tokens aleatorios, almacenados por digest, cookies HttpOnly/SameSite y vigencia máxima de ocho horas. Intentos fallidos limitados.
- API con comprobaciones de Host, Origin, JSON y CSRF; datos privados no cacheados. La lista de archivos HTTP permitidos excluye base de datos, código Python y pruebas.
- Escrituras transaccionales con revisión para evitar sobrescrituras entre ventanas.
- Materiales: borrador → pendiente → aprobado/rechazado. Aprobación con prueba y tolerancia; edición revoca aprobación; historial de eventos con identidad y fecha. Respaldo importado no puede falsificar aprobaciones.
- Trabajos conservan la aprobación y el autor; solo supervisor/administrador puede revisarlos y se exige material aprobado al crear la ficha.
- Temas blanco, oscuro y personalizado, persistencia por usuario, colores, densidad, texto y bordes, con verificación de contraste.

## Evidencia

Pruebas de núcleo, worker, backend y HTTP incluidas en `tests/`. Cubren autorización, sesiones, revocación, intentos fallidos, origen/Host/CSRF, no exposición de SQLite, conflicto de revisión, falsificación de aprobación, tolerancia, edición, restauración, apariencias personales y cálculo.

En navegador se verificaron inicio de sesión, expiración tras retomar la sesión, salida, aprobación fuera de tolerancia bloqueada, aprobación válida con responsable/fecha/evidencia, uso del material aprobado en una ficha y revisión de trabajo. Se comprobaron tema oscuro y personalizado, persistencia al salir/entrar y adaptación móvil sin desbordamiento horizontal.

Los datos de estas pruebas son simulados y se almacenan en un directorio de QA separado, no en la base del taller entregada.

## Límites vigentes

- No es un servicio de autenticación para internet ni protege frente al dueño/administrador del sistema operativo. SQLite y los respaldos no están cifrados.
- El modo sin internet requiere el lanzador local en ejecución. La interfaz cacheada por sí sola no permite acceder a la base autenticada.
- La aprobación interna registra evidencia aportada por el taller; no certifica automáticamente la física del proceso ni valida la veracidad de una medición escrita.
- Restaurar JSON reinicia aprobaciones y no restaura cuentas/preferencias. Para recuperación completa se respalda `data` con el servidor cerrado.
- No hay instalador nativo firmado ni activación anticopia. La aceptación industrial y la instalación Windows/macOS siguen pendientes de los equipos de destino.

Referencia de almacenamiento de contraseñas: [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

Resultado final de pruebas 2.3.1: **38 aprobadas** (10 de núcleo, 6 de service worker, 14 de backend y 8 de HTTP). Comprobadas también sintaxis JavaScript/Python, etiquetas e IDs del HTML. La recuperación local revoca las sesiones anteriores.
