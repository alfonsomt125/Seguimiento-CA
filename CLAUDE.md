# Bitácora de Seguimiento — Colegio Americano de Barranquilla (Servicios Generales)

App de una sola página (`index.html`, JS vanilla, sin build). Se publica con GitHub Pages desde `main`.
Datos: Supabase, tabla `app_storage` (`key`, `value` JSON, `updated_at`); si no hay red, cae a `localStorage`.
Dueño: Alfonso Monserrat. Idioma de trabajo: español.

## Cuidado con los datos
- La URL y la llave de Supabase están dentro de `index.html` (bloque `supabase`, ~línea 4550). Abrir el archivo guarda en la base REAL.
- Para pruebas: usar un proyecto Supabase aparte (misma tabla `app_storage`) o probar solo con `tools/smoke.js`, que bloquea la red.
- `index.html` pesa ~1,9 MB (tiene imágenes en base64; la foto de fondo está una sola vez en `--foto-fondo`). No hacer grep/cat del archivo completo; usar `grep -n ... | cut -c1-200` y `sed -n 'a,bp'`.

## Flujo de trabajo
1. Editar con cambios parciales (no reescribir el archivo).
2. `node tools/check-syntax.js` → debe imprimir `SYNTAX OK`.
3. Probar en navegador a 1300 px y 390 px (`node tools/smoke.js`; ver patrón: ocultar `#loginScreen`, `openModule('inventario'|'mantenimiento'|'espacios')`).
4. Subir versión: `sed -i "s/^const APP_VERSION = '[^']*'/const APP_VERSION = '$(date +%Y-%m-%d-%H%M)'/" index.html`
5. `git commit` y `git push` a `main` (publica la página). Para algo experimental, trabajar en otra rama.

## Diseño
Azul marino `#011632`, azul `#03459B`, naranja `#F29622`, fuente Poppins, tarjetas blancas redondeadas. Antes de cambios grandes de interfaz, mostrar propuesta (mockup) y esperar aprobación. Clases reutilizables: `.rd`, `.rd-side`, `.rd-main`, `.rd-c`, `.year-pills`, `.ent` (layout de entrada), `.mod-tabs` (pestañas en cápsula).
Los modales deben ir al nivel superior del HTML (antes del comentario `<!-- Modal: nueva/editar reserva de espacio -->`); dentro de contenedores ocultos no se ven.

## Íconos (toda la app)
Íconos de línea SVG al inicio del script principal: `ICONOS_SVG` (categorías), `ICONOS_UI` (resto), `iconoSvg(k,n)`. Los emojis que se pintan en pantalla se cambian solos por su ícono (`EMOJI_IC` + `iconizar` + `MutationObserver`); para un emoji nuevo basta agregarlo a `EMOJI_IC`. No aplica en `<option>`, campos de texto, PDF/impresión ni dentro de `[data-noic]`. Pestañas `nav.tabs` y tarjetas de módulos usan SVG en CSS (activa en naranja: `nav.tabs button.active.active::before`). Tipos de extintor: puntos de color `.dot-tipo`. Las páginas del celular (registro, confirmar, autorizar) tienen su propio `IC`/`ic(k,n)` (huella, ok, x) con los mismos trazos.

## Persistencia
Diagnóstico de rendimiento: `DIAG` (descarga y tamaño por clave en `prefetch`, tiempos de `set`, tareas largas, GPU) y `diagTexto()`, visible en Configuración › Rendimiento con «Copiar diagnóstico».
`storageAPI.get/set(key, JSON)`. Las claves nuevas se agregan a `CLAVES_A_MIGRAR` y se cargan en el loader (~línea 4700). `customConfirm(msg)` devuelve promesa (botón `#btnConfirmOk`).

## Inventario (módulo `inventario`)
- Insumos: `insumos`, `movimientos` (`tipo` entrada/salida, `entregaId`, `cuadreId`), `entregas` (con `firma` o `confirmacion`; firmada = bloqueada, ver `entregaFirmada`/`movBloqueado`).
- Firmas de entregas: cada una en su propia fila `firmaEntrega_<id>`; la entrega guarda `firma:'ext'` (`FIRMA_EXT`). Se migran al arrancar (`moverFirmasFuera`) y se cargan solo al ver el historial (`cargarFirmasExt`). El arranque (`prefetch`) no baja filas `firmaEntrega_%` ni `confirma_%`.
- Stock bajo: `cantidad<=0 || cantidad<stockMin`. Stock mínimo automático = 30 % del consumo mensual redondeado hacia arriba (no en Biblioteca), editable.
- Promedio real (`consPorMes`): total entregado ÷ meses con entregas; columna "Último mes"; detalle mes a mes con picos (> 1,5× promedio). Los movimientos "Ajuste de inventario…" no cuentan como consumo.
- Movimientos: columna "Saldo después" (`saldosMovimientos`, reconstruido hacia atrás desde el stock actual), filtros fecha/grupo.
- Cuadre de inventario (`cuadreInv`: conteos, nuevos, historial): ajusta stock a lo contado, crea movimientos "Ajuste de inventario (cuadre físico …)" con `cuadreId`, reporte con PDF, correcciones posteriores, eliminar reporte revierte movimientos.

- Pestaña "👥 Personal" (`data-invview="personal"`, `renderPersonal`): lista con KPIs, filtros y verificación (huella/rostro/PIN). La ventana `trabModalBg` (`abrirPersona(id)`, `pintarVerifTrab`) crea/edita: nombre, `cedula`, `celular`, cargo, área, `grupo` ('man'/'adm', `trabEsMantFn`), `inactivo` (oculta de Salida de Insumos), y desde ahí registra huella, rostro, PIN o elimina.
- Íconos de categoría: SVG de línea en `ICONOS_SVG` (`iconoSvg(k,n)`, `iconoCategoria(cat)`). Automático por el nombre (`ICONOS_PALABRAS`, si no: `caja`); el elegido en "Categorías" se guarda en `iconosCategoria` (clave nueva). Las pestañas del módulo usan `mask` con SVG en CSS (activa en naranja). En `<option>` no van íconos. Botones: `<span data-ic="...">` se llena al arrancar con `ICONOS_UI` (cuadre, buscar, ajustes, descargar, excel, correo, enlace). Tarjetas de trabajadores (`.tc-ic`: ícono `persona` para todos, `personaMas` en "Otra persona"), tarjetas de producto (`.tc-ic`) y filas del listado (`.row-ic`) muestran el ícono de su categoría.

## Resumen de mantenimiento: Proyección
Barra superior del Resumen `.res-bar`: vistas `.res-vt` (activa en azul marino, ícono naranja), el filtro de año `#resYrWrap` se mueve en cada render a `#resYrSlot` (oculto en Proyección, donde va `.res-chip`) y «Personalizar» es `.res-ib`. El menú lateral (Resumen, Reportes, Actividades, Cronograma) no se toca. Recibidos (`#rsRD`, título `.res-tit` + año) y Espacios (`.esp-top.res-bar`, filtro `#espFiltro.res-vt` + botones) también. En Inventario: `#invPanelTabs` es `.res-vt` dentro de `.res-bar`; los filtros de Salida y Movimientos van en `.res-box` (tarjeta blanca). Aires (`renderAireRD`) usa la misma `.res-bar`: período (`data-arsem`) a la izquierda y año (`data-aryear`) a la derecha.
Tercera opción del switch del Resumen (`resTab='proy'`, `proySem()`/`proyCalc()`): próximo semestre (desde julio → 1.er sem. del año siguiente; antes → 2.º del mismo año). Usa el plan anual de ese año o, si no existe, las semanas del año anterior; cumplimiento por grupo del mismo semestre del año anterior; pendientes = `getOrdenEstado(a)==='Abierta'` por área (`proyArea`); correctivos = promedio por mes de años anteriores. Avisos: mes pico (>30 %), grupos <60 % y botón "Crear plan {año} desde {año-1}" (copia sin cumplimientos). Con el plan creado, "Pasar N inspecciones…" (`proyMoverPico`) mueve del mes pico solo inspecciones/revisiones (`PROY_MOVIBLE`, nunca `PROY_FIJO`: pintura, sillas, cubiertas) a la semana con menos carga de los 2 meses más livianos. En la lista de pendientes, «Culminada» (`data-proyfin`) deja la actividad Finalizado/100 %.

## Logística / horas extra
Cronograma y catálogo en constantes `LOG_CATALOGO` / `LOG_CRONOGRAMA`. Liquidación solo para personal con turnos rotativos (Miguel M., Milton A., Manuel H., Bryan Pérez, Omar M., Wilson J.); Carmenza S. y Miguel J. quedan fuera. Turno 06:00–14:00 = 7,5 h netas. El H2 de enero (antes 8,5 h) se corrige a 7,5 h con una migración única (`logData.fixH2Enero`).
Horario automático: botón «Crear horario de {mes}» (`btnLogAuto`, `logMesParaCrear` = mes siguiente al último con turnos, `logGenerarMes(dest)`): por persona detecta el ciclo de los 2 meses anteriores (6, 7, 8, 14, 21 o 28 días; la rotación es de 6) y lo continúa; en ciclos semanales los festivos son descanso; no copia vacaciones (`marca`) ni pisa días con turno; el código se elige por tipo de día (L-V, sábado, domingo, festivo = 0) entre los códigos que ocupan el mismo puesto del ciclo en el mes anterior (`codigoPara`); copia el catálogo del mes anterior si el nuevo no tiene. Los turnos creados llevan `auto:true` y se pueden borrar con `btnLogAutoDel`. Rotativos (Miguel M., Milton A., Manuel H.: 2 tardes, 2 noches, 2 descansos) con reglas fijas en `logTurnoRotativo`: tarde 11:00–21:00 en día hábil (`logDiaHabil`: L-V sin festivo) y 06:00–14:00 sábado, domingo o festivo; noche 21:00–07:00 si amanece en día de clases (`logDiaClases`: hábil y fuera de `logData.sinClases`, por el portón de 6 a 7) y 21:00–06:00 si no. El cronograma y «Horas del mes» solo muestran las personas con turnos en ese mes (`logPersonasMes`; un mes solo con vacaciones cuenta si trabajó el mes anterior o el siguiente; mes vacío → las del mes anterior; personas nuevas sin turnos siempre). Cada persona puede tener `retiro` (último día en Logística; se edita tocando su nombre, modal `heLogPersonaModalBg`/`logAbrirPersona`): el horario automático no la programa después de esa fecha y deja de mostrarse. Semilla única `logData.retirosIni`: Wilson 24/02/2026, Omar 31/01/2026, Bryan 11/06/2026, Walberto 31/12/2025. «Días sin clases» se edita bajo el cronograma (`#heLogSinClases`, se marcan en azul claro). Festivos 2027–2030 calculados con `logFestivosAno(y)` (Ley Emiliani) dentro de `LOG_FESTIVOS_2026`.

## Confirmación con huella (WebAuthn)
- Función de Supabase `supabase/functions/huella/index.ts` (se pega en el panel, con "Verify JWT" desactivado) y tabla privada `huella_privado` (`supabase/huella.sql`, RLS sin políticas: solo la función la usa).
- Acciones: `reg-crear` (requiere sesión de la app), `reg-opciones`/`reg-verificar` (`registro.html?r=`), `conf-opciones`/`conf-verificar` (`confirmar.html?t=`), `estado`, `registrados`.
- La app solo acepta una confirmación con huella si `estado` la devuelve con el mismo `trabajadorId` de la entrega. El PIN sigue como respaldo.
- Prueba de punta a punta sin red: Playwright con autenticador virtual (CDP `WebAuthn.addVirtualAuthenticator`), sirviendo las páginas bajo `https://alfonsomt125.github.io` con `route.fulfill`.
- Cambios en entregas bloqueadas: "Solicitar cambio" (anular o modificar + motivo) guarda `entrega.cambio`; nada cambia hasta que el trabajador autoriza. Con huella: fila pública `cambio_<token>` + `autorizar.html?t=` + acciones `camb-opciones`/`camb-verificar`/`estado-cambios` (`sincronizarCambios`). Sin huella: firma en la tableta (`cambioFirmaId`, se puede "Firmar después"). `aplicarCambio` revierte los movimientos de la entrega y crea los nuevos; resultado en `entrega.anulada` (fila tachada) o `entrega.modificada`. Rechazo: `cambio.estado='rechazado'`.

## Verificación por rostro (tableta)
- face-api (`@vladmandic/face-api@1.7.15` desde jsdelivr, ~8 MB la primera vez): `cargarFaceApi`, `registrarRostro(t)` (5 muestras + casilla de habeas data), `verificarRostro(t)` (solo comparación, sin parpadeo); registro con 4 s por muestra (3 tomas promediadas, `rfTomas`/`rfPromedio`); verificación: 1,2 s de calentamiento, 5 tomas y 2 comparaciones por intento; detector a 320 (a 416 detecta peor caras cercanas); botón "🔄 Cambiar cámara" (`rfCambiarCamara`, `rfFacing`). No se guardan fotos.
- La función `huella` guarda `face_<trabajadorId>` (descriptores) y compara (`rostro-verificar`, umbral 0,55, mejor de varias tomas `descriptores`; deja `rostroOk_<id>` y guarda en `extra` las 5 últimas verificaciones buenas); `rostro-registrar` y `rostros` exigen sesión.
- En la ventana de firma, `prepararRostroEnFirma` muestra "🙂 Verificar rostro" y lo inicia solo (entrega nueva sin huella en el celular, firma pendiente o cambio). Resultado: `confirmacion.metodo = 'Rostro verificado en la tableta'`; cambios con `metodo:'rostro'`.
- Prueba: `getUserMedia` reemplazado por `canvas.captureStream()` con una cara de `node_modules/@vladmandic/face-api/demo/sample*.jpg`.
