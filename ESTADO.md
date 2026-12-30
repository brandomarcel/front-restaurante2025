# Estado del proyecto Facturada

Última actualización: 2026-12-29.

## Objetivo Actual

Mantener una memoria breve del progreso y los pendientes sin ampliar `CLAUDE.md`.
El trabajo local observado se concentra en la configuración de desarrollo del frontend Angular y su conexión con Frappe.

## Últimos Cambios (Hecho)

- 2026-12-29 18:02: **publicado en producción** todo lo del 28 y 29 de diciembre: front `99e4016`, Core `38a3afd`, Lite `4a6d112` y
  Restaurante `076baa1`, con `migrate` y `bench restart`. El front salió antes que el backend (16:43) y, hasta reiniciar,
  Restaurante falló a ratos: publicar siempre primero el backend, con `migrate` y reinicio. Comprobado sin sesión que
  todos los procesos web cargan el código nuevo; falta probar una orden y una subcuenta con factura.
- 2026-12-29 (Claude): **Desk del contador limitado a lo suyo** (`facturada_erpnext`, sin cambios en el front). Ya no crea
  ni edita compañías ni ve lo que no usa; solo el espacio FacturADA Contabilidad. Instalado solo en el piloto.
  Detalle en el `ESTADO.md` y `docs/USO_DESK.md` de esa app.
- 2026-12-29 (Claude): **stock en vivo entre cajas para cualquier negocio, pago del Mesero y obsequios a 0** (aprobado por
  el usuario; Lite, Restaurante y front). (1) Cada movimiento de inventario avisa el saldo nuevo a los POS y a Facturar,
  que lo cambian en pantalla sin releer el catálogo; antes solo se enteraba el restaurante. (2) Crear una orden con el pago
  incluido exige `billing.create` (un Mesero podía por la API). (3) Una línea guardada a precio 0 conserva el 0 al cobrar,
  facturar, reemitir o hacer nota de crédito. Además `get_productos` con variantes pasó de 9,3 s a 0,15 s por página con
  5.000 productos. Reglas en `CLAUDE.md`. **No requiere `migrate` propio**, primero el backend,
  luego el front. Visto en Chromium con ventas desde otra sesión: ferretería (POS genérico y Facturar, 4→0→4 sin lecturas
  de catálogo) y cafetería (porciones 11→9→10→11). Pruebas: front 939 (919 OK, 20 heredadas; 26 nuevas), lint 19
  heredados; backend en los `ESTADO.md` de Lite y Restaurante. A `invoicing.behavior.spec.ts` solo se le añadió un socket
  simulado (sin tocar aserciones), porque Facturar ahora abre el canal en vivo.
- 2026-12-29 (Claude): **POS con inventario corregido** (aprobado por el usuario; Lite, Restaurante y front). Cancelar una
  orden o anular una nota POS ya no falla si el producto se vendió después (vuelve con una Entrada); cobrar dos veces una
  nota no descuenta doble (pasaba en modo Simple con terminal con bodega); POS y Facturar cargan más de 100 productos;
  el tope de un plato dice cuántas porciones quedan; el stock en pantalla se relee solo; el escáner rechaza insumos y
  limita platos. Reglas en `CLAUDE.md`. **No requiere `migrate` propio**, primero Lite y
  Restaurante juntos (Restaurante importa una función nueva de Lite), luego el front. Pruebas: front 913 (893 OK, 20
  heredadas; 45 nuevas), lint 19 heredados; backend Lite 453 (23 nuevas) y
  Restaurante 159 + 2 (12 nuevas) OK. En Chromium, con ventas desde
  otra sesión: 41→38→40→41 unidades sin recargar. POS genérico y escáner también, con el negocio
  «FERRETERIA PRUEBA POS» (612 productos): tope, agotado, cobro repetido y anular con producto inactivo.
- 2026-12-29 (Claude, aprobado por el usuario): **el cobro de una subcuenta cuenta en la caja de quien la cobra**, no de quien
  dividió la cuenta. Solo backend (Restaurante), **requiere `bench migrate`**. Pruebas en
  su `ESTADO.md` (172/172).
- 2026-12-29 (Claude, aprobado por el usuario): **«¿Cómo paga?» al cobrar una subcuenta** (front y Restaurante): «Cobrar» abre
  las formas de pago con lo elegido al dividir ya marcado; se puede cambiar, poner el número de transferencia o pagar con
  dos formas. **Primero el backend** (con uno anterior, el cambio de forma de pago se ignora sin
  avisar). Visto en Chromium a 1366 y 375 px con la emisión simulada (la cafetería no tiene firma). Pruebas: front 974 (954
  OK, 20 heredadas; 35 nuevas), Restaurante 182/182, lint 19 heredados.
- Por decidir (2026-12-29, inventario): (a) dos platos que comparten insumo no se suman en el POS (el backend rechaza);
  (b) plan sin Inventario: un producto que controla stock sale «Agotado» en el POS aunque el backend lo vende; (c)
  cancelar la orden devuelve también la merma de un producto anulado ya en preparación (ya era así); (d) si otra caja deja
  menos stock del que ya hay en el carrito, no se resalta la línea: lo dice el backend al cobrar.

- 2026-12-29 (Claude): **cancelar una orden ya no es un clic sin control** (aprobado por el usuario). Antes un Cajero podía
  cancelar una orden cobrada sin motivo y el cobro desaparecía del cierre de caja. Ahora pide confirmación; cobrada, solo
  Administrador/Gerente con motivo; facturada (o con subcuenta facturada), nunca. Tarjeta «Cobrada» con el pago guardado
  y «Corregir forma de pago», que ya no pasa el cobro a la caja de quien corrige. Reglas en `CLAUDE.md`.
  Primero backend (Core y Restaurante, **con `bench migrate`**), luego el front. Migrados
  `facturada_core_simple_test` y el piloto contable, el mismo día con respaldo previo
  (`20261229_145239-…-database.sql.gz`). Pruebas: 38 nuevas, suite 868 (848 OK, 20 heredadas),
  lint 19 heredados. Recorrido en Chromium OK (1366 px y la ventana a 375 px; el Cajero, simulando sus permisos).
- 2026-12-29: cobrar o corregir la forma de pago exige `billing.create` en el backend (Cocina ya no puede por la API).
  Por decidir: un Cajero puede corregir el pago de otro turno ya cerrado. Un
  pago «Transferencia o depósito» se guarda y se ve como «Transferencia bancaria» (nombre de Lite).
- 2026-12-28 (Claude): **pedido «Por confirmar»**: con la casilla «Sus pedidos los confirma Caja» en un mesero
  (Usuarios), sus pedidos y agregados esperan a que Caja los confirme antes de ir a cocina, imprimirse y descontar
  stock. Franja de avisos en toda la app para quien cobra, con Confirmar y Revisar. Reglas en `CLAUDE.md`.
  Primero backend (Core y Restaurante **con `bench migrate`**, sin él crear órdenes falla), luego el front.
  Pruebas: 71 nuevas. Las pruebas detectaron y se corrigió: la espera de un agregado salía con la edad de la orden (backend)
  y Cocina sonaba por un agregado que aún no veía (`isHiddenFromKitchen`). Migrados `facturada_core_simple_test` y el
  piloto contable (con respaldo previo). **Recorrido en el navegador OK** (mesero a 375 px, Caja a 1366 y 375 px, con
  Socket.IO real): la franja llega a Caja en menos de 1 s, Cocina no ve nada antes de confirmar, quitar un producto,
  confirmar (una comanda), agregado, rechazo con motivo (lo ve el mesero) y cobro bloqueado mientras espera. Corregido
  tras verlo: la ventana se cierra sola al terminar y el aviso ya no tapa los motivos en celular. **Sin probar:** el
  negocio sin función `kitchen` en el navegador (sí en pruebas), dos cajas a la vez e impresora física.
- 2026-12-28 (Claude): **Cocina y Caja en vivo rediseñadas** (`pages/orders-realtime`, aprobado por el usuario sobre un
  boceto; solo front). Reglas en `CLAUDE.md` («Órdenes en vivo y pantalla de cocina»). Defectos corregidos de
  paso: Cocina perdía «Para llevar» / «A domicilio» al cargar (`mapOne`), pestañas de etapa duplicadas en escritorio,
  mesas servidas sin cobrar contadas como «Lista» y platos listos que volvían a empezar. Órdenes olvidadas muestran días.
  Visto en Chromium: 1366, 1024, 820 y 375 px, oscuro y letra grande, sin nada fuera de pantalla.
  Suite 830, 810 OK y las 20 heredadas (55 casos nuevos); lint 19 heredados; build de producción OK (2,57 MB).
- Por decidir (2026-12-28): un mesero sin terminal asignada recibe «No tienes permiso…» al enviar; el motivo real («No
  tiene un terminal POS activo asignado») no se muestra. Un pedido ya facturado se cierra solo cuando cocina lo marca
  listo, así que no pasa por «Listos para entregar» (backend). «Vendido hoy» de esta pantalla suma también lo no cobrado;
  el del Dashboard, solo órdenes cerradas. Órdenes y Dashboard aún dicen «Ingresadas / En preparación / Listas».
- 2026-12-28 (Claude): `README.md` empieza con «Levantar en local» (comandos de front, backend, piloto y servicio SRI).

- 2026-12-28: el usuario confirma que **subió todo a producción** (front y backend, incluidos el tipo de retiro de
  Restaurante y los índices de Lite). No se comprobó desde aquí si corrió `bench migrate` ni si están en el site_config
  `facturada_signature_sales_emails` y `facturada_sri_alert_emails`.
- 2026-12-23 (Claude): **retiro de caja con destino obligatorio** (`pages/retiro-caja`, `core/utils/cash-withdrawal-types.ts`):
  «Depósito al banco», «Pago de un gasto», «Retiro del dueño» u «Otro»; motivo escrito obligatorio en gasto y otro. Se
  ve también en Gestión de cajas. **Una orden ya cobrada no se puede dividir** (Caja la contaba dos veces). En la
  contabilidad: retiros, faltantes y sobrantes generan su asiento e informe «Ventas cobradas sin factura» (ver
  `ESTADO.md` de `facturada_erpnext`). `tsc` y lint OK (19 heredados). Specs nuevos: 30 casos. Con el
  visto bueno del usuario, 4 casos antiguos de `retiro-caja.behavior.spec.ts` ya eligen destino: carpeta `retiro-caja`
  24/25 (la restante, «should create», es heredada). **Recorrido en
  el navegador OK** (Chromium, 1280 px, piloto :8004): terminal nueva, apertura $100, un retiro de cada tipo, cierre con
  faltante de $3 y Gestión de cajas. Corregido tras verlo: separación
  bajo la barra Abrir/Retiros/Cerrar (`app-caja-nav` con `block`), fecha del cierre como `23/12/2026 14:04`, Motivo y
  Nota a todo el ancho y, en celular, la tarjeta «Efectivo que debería haber en caja» completa. **Celular revisado**
  (375 px): turno completo sin nada fuera de pantalla. Venta en efectivo dentro
  del turno OK (la transferencia no suma al efectivo) y orden cobrada sin poder dividirse, en pantalla y en el backend.
  Build de producción OK (2,57 MB). Publicar el backend de
  Restaurante (con `migrate`) antes o junto con el front: sin el campo nuevo, el destino no se guarda.
- 2026-12-17 (Claude): **correo de plan por vencer** (solo backend, core `api/subscription_notice.py`, ver su ESTADO):
  a los 30, 15, 7, 3 y 1 días, el día que vence y uno al vencer, con plan, módulos, cupo usado y «Quiero renovar mi
  plan» (WhatsApp). Mismos destinatarios que el aviso de firma; ventas en copia oculta (`facturada_plan_sales_emails`
  o la lista de firmas). Sin cambios en el front: Configuración ▸ Plan y el Dashboard ya avisan con ≤ 30 días.
  Además, en planes por comprobantes, correo al usar el 80 %, 95 % y 100 % del cupo, en el momento de la autorización
  (Demo: «Usaste todos tus comprobantes de prueba», contratar un plan); uno por umbral y período.
- 2026-12-08 (Claude): **BMARC vende firmas electrónicas y avisa por correo cuando la firma va a vencer.** Backend
  en core (`api/signature_offer.py`, ver su ESTADO): correo con la marca FacturADA a los 30, 15 y 7 días, cada día de
  los últimos 5 y el día que vence, con los precios y «Quiero renovar mi firma» (WhatsApp de BMARC). Precios en el
  Desk (FacturADA Signature Price); lanzamiento: natural 7 d $7,49 · 30 d $9,99 · 1 año $15,99 · 2 años $24,99
  (recomendada) · 3 años $34,99 · 4 años $43,99 · 5 años $49,99; jurídica $8,49 · $11,49 · $19,99 · $31,99 · $41,99
  · $49,99 · $57,99 (IVA incluido). Front: `shared/components/signature-offer-card` + `services/signature-offer.service.ts`
  (`get_signature_offer`), al final de Configuración ▸ Firma (siempre) y en el Dashboard bajo «Necesita tu atención»
  en modo compacto (1, 2 y 3 años) cuando la firma venció o vence en ≤ 30 días, para `business.settings.manage`.
  Pruebas: backend `test_signature_offer` 18/18 OK; app core 118, solo la falla previa de `test_desk_setup`. Front:
  build y lint OK (19, línea base). Mismo día, a pedido del usuario: la tarjeta deja **elegir la vigencia** (radio,
  por defecto la recomendada), muestra «Elegiste … Si la emites hoy, vale hasta …» y «Pedir por WhatsApp» manda la
  vigencia, el precio, el negocio y el RUC (`get_signature_offer` suma `whatsapp_number`, `business_name`, `ruc`).
  Spec 9/9; suite 669 (20 heredadas). Pendiente: `migrate` en producción y `facturada_signature_sales_emails` en su
  site_config; capturas en el navegador (la clave guardada del usuario de pruebas ya no entra).

- 2026-12-03 (Claude): un usuario Facturación de un negocio solo con facturación recibía «No tiene un terminal POS
  activo asignado para facturar.» al emitir, aunque «Facturar» le dejaba elegir establecimiento y punto. Era el
  backend (core `resolve_pos_terminal_for_invoice` pedía terminal a todo rol que no fuera Administrador/Gerente sin
  mirar si había POS); corregido en core.
- 2026-12-03 (Claude): la tarjeta de resultado de «Facturar» ya no pone los errores internos bajo «Mensajes del SRI»:
  con estado ERROR el desplegable se llama «Detalle». Si la petición falla con 4xx (validación del backend: permiso,
  terminal, datos) el título es «No se pudo emitir la factura» y explica que no se creó ni llegó al SRI; si falla por
  red, tiempo o 5xx, avisa que no se sabe si se creó y que se revise en Facturas antes de reintentar (evita duplicar).
  Pruebas: invoicing 45/45; suite completa 660, 640 OK y las 20 heredadas; lint 19 (línea base).

- 2026-11-27 (Claude): reenvío automático con la misma clave en Lite (`facturada_sri_auto_resend`, ver ESTADO de Lite).
- 2026-11-27 (Claude, incidente SRI JBAS014559): sin cambios de código en el front. Contrato
  `frontend_electronic_states.md` suma `resend_skipped` (reenvío saltado → `resent: false` con mensaje, ya lo muestra
  el panel como «no reenviada») y `sri_lookup` (informativo). Servicio SRI y Lite corregidos (ver sus `ESTADO.md`);
  monitoreo en el Desk «Facturas SRI sin confirmar» y correos (solo System Manager / `facturada_sri_alert_emails`).
- 2026-11-27 (Claude, «Reenviar al SRI (misma clave)»): el panel de seguimiento electrónico de una factura muestra el
  bloque cuando `electronic.resend_same_key.available` y el usuario tiene `billing.resend` (Administrador y Gerente):
  explicación, «Reenvíos: X de Y», motivo obligatorio y confirmación; llama a `resend_lite_invoice_same_key`
  (`ElectronicReviewService.resendSameKey`, con `expected_modified`). Si no está disponible, muestra el motivo como nota.
  Sin el dato (respuestas antiguas) no muestra nada. Pruebas focalizadas 17/17. Pendiente: probar contra el backend real.
- 2026-11-27 (Claude, recepción SRI no confirmada): incidente de una factura en Producción cuya recepción falló con
  `SRI_CONNECTION_RESET` y quedó `PENDIENTE` sin datos más de una hora. El servicio SRI (`/home/frappe/services/sri-service`)
  ahora marca ese caso como `SRI_RECEPTION_UNCONFIRMED` en vez de `SRI_RECEIVED` (41/41 pruebas) y Lite lo trata como
  pendiente: solo consultar, no recuperar ni reemitir (45/45). El front no cambia: decide por `status=PROCESSING`.
  Falta reiniciar `sri-service` en PM2 (build hecho). El «Reenviar con la misma clave» ya está hecho (entrada de arriba).
- 2026-11-20 (Claude, formas de pago según el SRI): la lista de Facturar, POS, órdenes, abonos y reportes pasa a
  Efectivo 01, Tarjeta de débito 16, Tarjeta de crédito 19, Transferencia o depósito 20 y Cheque 20; se quitó «Otros»
  (enviaba 01 a pagos bancarios) y débito ya no sale como 19. `PaymentsService` toma `codigo_sri` (antes el código
  quedaba con el identificador CASH/CARD…); `paymentMethodKey` compara por identificador para que transferencia y cheque
  convivan en pagos combinados; `normalizeLitePayment` y `mapLitePayment` reconocen DEBIT_CARD (16) y CHECK (20). La
  casilla de número dice «N.º de transferencia o cheque». `tsc` y `eslint` sin errores; no probado en el navegador.
  Backend en Lite y Restaurante (ver `ESTADO.md` de Lite). **Para Codex:** `pos-caja.behavior.spec.ts` espera que
  «Tarjeta de débito» dé CARD 19: ahora es DEBIT_CARD 16 (cambio de regla); probar cheque, débito y el nombre antiguo
  «Tarjeta de credito/debito» (sigue 19) y `paymentMethodKey` con dos opciones de código 20. Hecho por subagentes, ver
  `TESTING_CODEX.md` (2026-11-20): 15 pruebas nuevas OK y 3 aserciones viejas actualizadas con permiso del usuario.
  Front: 649 pruebas, 629 aprobadas, solo las 20 fallas heredadas. El cierre de caja ordena los renglones por código.
  - Mismo día, **cierre de caja** (`close-caja`): renglones por código con Efectivo 01, Tarjeta de débito 16, Tarjeta de
    crédito 19 y «Transferencia, depósito o cheque» 20 (antes tres, con «Tarjeta de credito/debito»); reconoce los
    nombres guardados nuevos y viejos sin importar tildes. `tsc` y `eslint` sin errores. **Para Codex:** cierre con
    transferencia y cheque en el mismo turno (un renglón 20 con la suma) y con débito.

- 2026-11-11 (Claude, guía de remisión y liquidación según la ficha técnica del SRI v2.26): formulario de guía con
  los largos del SRI (`SRI_MAX`: direcciones/razón social/descripción 300, transportista 13, destinatario 20, código
  25, unidad 50), `maxlength` en los campos y un mensaje por campo (`fieldError`). **Placa** con los formatos de la ANT
  (tabla 29: ABC1234, moto AB023C, CD0123, ABCD0123, MAQN99999), se envía sin espacios ni guiones (`normalizePlate`);
  antes solo aceptaba ABC-1234. **Código interno opcional** (como el SRI). Unidad opcional: el SRI no la tiene en la
  guía y Lite la envía como detalle adicional «Unidad». Liquidación ya cumplía los largos. Probado en el navegador
  (AB 023-C aceptada, código vacío sin error). **Para Codex:** validadores y mensajes del formulario de guía.

- 2026-11-11 (Claude, modal de secuencias, guía de remisión y MAYÚSCULAS):
  - **Modal «Nueva secuencia»** (`lite-document-sequences`): con los tipos Retención y Liquidación el contenido pasaba
    de 90vh y `overflow-hidden` cortaba los botones. Ahora encabezado y pie fijos, cuerpo con scroll, `90dvh`.
    Probado: 1366×680 y 390×740, «Crear secuencia» visible y recibe el clic. Hay ~20 modales más con el mismo
    `overflow-hidden` (productos, clientes, usuarios, establecimientos…): pendiente medirlos con 680 px.
  - **Directiva `appUppercase`** (`shared/directives/uppercase-input.directive.ts`, ControlValueAccessor): mayúsculas
    al escribir, conserva el cursor, respeta la composición de tildes. En 27 campos: cliente (pantalla, POS, Facturar),
    proveedor (`supplier-picker`), guía de remisión (placa, transportista, direcciones, destinatario y detalle),
    liquidación (descripción y unidad) y motivo de la NC. Probado en el navegador.
  - Backend en Lite: ver su `ESTADO.md` (corrección de la guía al reintentar o consultar y mayúsculas al guardar).
  - **Para Codex:** directiva (cursor, composición, writeValue), modal de secuencias con altura baja.

- 2026-11-11 (Codex, tres agentes de pruebas): **519 backend OK** (Core 98 / Lite 312 / Restaurante 77 / API 32),
  **Angular: 634, con 614 OK / 20 fallas heredadas**, **navegador 50/50 OK**. 73 casos nuevos (34 front + 25 backend + 14 navegador),
  todos aprobados: liquidaciones03, retención desde liquidación, anulación03/07, Socket/site y contratos HTTP.
  Correcciones externas durante la sesión revalidadas con las mismas aserciones: borrador 332 conserva 0 %, calendario
  rechaza fechas imposibles y toolbar móvil permite clic normal. No quedan esos tres defectos pendientes.
  Build final OK (2,57 MB / 583,62 kB; 4 avisos CSS); lint conserva 19 problemas heredados (18 errores / 1 aviso).
  DB exclusiva/secuencial en facturada_core_simple_test, mocks/rollback y HTTP/SMTP bloqueados; navegador con HTTP
  y WebSocket interceptados. Sin cambios de runtime por este equipo, emisión real, commits ni despliegue.
  TESTING_CODEX y estados backend actualizados; contratos front/Lite sincronizados con status_counts.Anulada.
  Reporte vigente: **PRUEBAS_CODEX_2026-11-11_AGENTES.md**. Socket.IO autenticado, Node/ERPNext y hardware reales
  siguen fuera de la cobertura de esta ronda.

- 2026-11-11 (Claude, defectos del informe de Codex del 10/11): (1) `withholding-form` al reabrir un borrador
  conserva el 0 % (332 y rendimientos exentos); antes `Number(x) || null` lo volvía vacío. (2) `daysBetween`
  (`core/utils/withholding.ts`) devuelve null para fechas imposibles (30 de febrero, mes 13). (3) `app-document-actions`
  en celular se ubica sobre la navegación inferior (`bottom: env(safe-area-inset-bottom) + 3.75rem`, `z-[80]`, como
  `.mobile-emit-bar`); afecta a los detalles de factura, NC, guía, retención y liquidación. Probado en el navegador
  contra el piloto (borrador FLRET-00066 332 al 0 % muestra 0.00 en escritorio y celular; en 390 px el toque llega al
  botón de la barra). `tsc` y lint OK. Karma no corrido por Claude (Codex estaba corriendo la suite): las pruebas de
  Codex de estos casos deberían pasar sin cambios.

- 2026-11-11 (Claude, anular retenciones y liquidaciones): «Ya la anulé en el SRI» en el detalle de retención y
  liquidación (`shared/components/sri-annulment-section`, banda de constancia + sección «Anular …»). El diálogo de la
  factura se movió a `shared/components/sri-annulment-dialog` y acepta `kind` (`invoice` | `withholding` |
  `purchase-settlement`) con motivos y textos propios; la factura no cambia (`invoiceName` sigue valiendo). Servicios:
  `registerSriAnnulment` en `withholdings.service` y `purchase-settlements.service`. Pestaña «Anuladas» en ambas
  listas. Aviso en el formulario si la liquidación de origen está anulada. Probado en el navegador contra el piloto:
  liquidación con retención bloqueada; FLRET-00057 y FLLIQ-00056 anuladas, sus asientos revertidos solos; pestañas con
  conteo. `tsc` y lint OK. Codex añadió y aprobó casos de kinds del diálogo, SriAnnulmentSection y navegador para ambos documentos (11/11).

- 2026-11-11 (Claude, retención desde una liquidación): «Crear retención» pone el sustento según el IVA de la
  liquidación (01 con IVA, 02 sin IVA), el mismo que la compra que crea la contabilidad; antes quedaba 01 siempre y el
  comprobante y el ATS declaraban sustentos distintos (`patchFromSettlement` en `withholding-form`). Probado en el
  navegador contra el piloto (FLLIQ-00056, IVA 0 % → 02). `tsc` y lint OK. Codex validó el prellenado con IVA (01), sin IVA (02) y origen anulado en unitarias y navegador. Recorrido completo de retenciones/liquidaciones hacia la contabilidad: ver `ESTADO.md` de
  `facturada_erpnext`.

- 2026-11-11 (Claude, un solo front para todos los dominios): los clientes con contabilidad tendrán su propio dominio
  y sitio Frappe, con el mismo build. `environment.prod.ts` pasa a direcciones relativas (`apiUrl: '/api'`, `URL: ''`);
  para `facturada.bmarc-corp.com/portal` no cambia nada (front y `/api` ya estaban en el mismo dominio). El namespace
  de Socket.IO lo da el backend (`get_user_context.site`, nuevo en Lite) vía `CompanyCapabilitiesService.setFromResponse`
  → `FrappeSocketService.setSite` (reconecta si cambió y conserva listeners/rooms; se recuerda en
  `localStorage['facturada.frappe_site']`); `frappeSiteNamespace` queda de respaldo. Nuevo `src/proxy.conf.pilot.json`
  (piloto con contabilidad, `:8004`). Comprobado: `get_user_context` devuelve `site`; `tsc`, lint de lo tocado y
  `npm run build` OK, sin el dominio fijo en el bundle. Sin push. **Para Codex:** `setSite` (mismo sitio no
  reconecta; sitio distinto recrea el socket, re-engancha listeners y re-suscribe rooms/documentos; sin socket solo
  guarda) y que `setFromResponse` lo llame con `message.site`. Pendiente: probar el tiempo real en el navegador contra el
  piloto y, al publicar, ver en producción que el socket conecta a `/facturada_main`.

- 2026-11-11 (Claude + agentes, liquidaciones de compra): lista, formulario y detalle (`pages/purchase-settlements`,
  `pages/purchase-settlement-form`, `pages/purchase-settlement-detail`), `services/purchase-settlements.service.ts`,
  clase `'purchase-settlement'` en `electronic-document-kinds.ts`, menú «Liquidaciones» (`uiVisibilityKey:
  'purchase_settlements'`), secuencia «Liquidación de compra» en Configuración ▸ Secuencias (selector de 3 columnas),
  `supplier-picker` con tipos permitidos y tipo por defecto, y en la retención `?liquidacion=<name>` que prellena
  sustento 03, renta 311 e IVA 100 %. Backend Lite/Core y servicio Node (XML 1.1.0 validado contra el XSD; 38 pruebas
  OK). Probado en el navegador con el usuario de pruebas de CAFETERIA DEMO: FLLIQ-01063 emitida desde el formulario y
  **autorizada por el SRI de Pruebas**; retención sobre FLLIQ-01061 creada con «Crear retención» y autorizada
  (FLRET-01064); el detalle muestra «Ya tiene retención». Build OK, lint 19 (sin nuevos).

- 2026-11-10 (Codex, tres agentes de pruebas): **494 backend OK** (Core 96/Lite 289/Restaurante 77/API 32),
  **Angular 600: 578 OK/22 fallas** (20 heredadas y 2 nuevas), **navegador 33 OK/3 fallas** de 36.
  Se añadieron 32 casos frontend, 22 backend y 10 de navegador, centrados en retenciones/proveedores.
  Defectos reales que encontró (corregidos el 2026-11-11, ver arriba): editar borrador 332 al 0 % perdía el porcentaje;
  daysBetween aceptaba fechas imposibles; acciones móviles de documento quedaban bajo la navegación inferior.
  Build actual OK (2,57 MB/583,35 kB; 4 avisos CSS), lint conserva 19 problemas heredados.
  Pruebas aisladas/mocks, un solo agente ejecutó DB secuencialmente; ningún runtime fue editado por este equipo.
  Ediciones externas de liquidaciones 03 compilan, sin cobertura funcional propia. Lite se repitió con huellas estables.
  Actualizados TESTING_CODEX.md y estados backend. Reporte vigente: **PRUEBAS_CODEX_2026-11-10_AGENTES.md**.
  Sin SRI, correo/impresión reales, commits ni despliegue.

- 2026-11-10 (Claude + agentes, retenciones electrónicas): a pedido del usuario (retención primero, pantallas para
  todos, consume cupo). Front: lista, formulario y detalle de «Retenciones» (`pages/withholdings`,
  `pages/withholding-form`, `pages/withholding-detail`), `services/withholdings.service.ts`,
  `services/lite-suppliers.service.ts`, `shared/components/supplier-picker`, mapa por clase de documento
  `core/utils/electronic-document-kinds.ts` (el panel de estado, la consulta en vivo y la revisión manual ya no
  dependen de un booleano «guía»), menú con `uiVisibilityKey: 'withholdings'`, secuencia «Comprobante de Retencion»
  en Configuración ▸ Secuencias (selector de 4 columnas). Backend en Lite/Core y servicio Node (XML 2.0.0 validado
  contra el XSD oficial). Probado: retención FLRET-01052 **autorizada por el SRI de Pruebas** desde el backend; build OK,
  lint 19 (sin nuevos). Contrato `docs/frontend_withholdings.md`. Después: catálogo de conceptos de renta en el
  formulario (lista con descripción y % vigente, aviso si se cambia, 0 % permitido para 332), preselección de
  establecimiento/punto con secuencia de retención y **prueba en el navegador con sesión** (usuario de pruebas de
  CAFETERIA DEMO): retención FLRET-01056 emitida desde el formulario y autorizada por el SRI de Pruebas; 390 px OK.

- 2026-11-10 (Codex, pruebas): **472 backend OK** (Core 94, Lite 269, Restaurante 77, API 32),
  **Angular 568: 548 OK / 20 fallas heredadas**, navegador **26 OK** (login 16 + Desk 10).
  Se añadieron **55 pruebas unitarias/integración** (25 frontend + 30 backend) y 3 casos netos de navegador;
  filtros compartidos/listas, anulación registrada en SRI, suscripciones, cupos, historial y permisos.
  Se actualizaron specs del contrato anterior (estados técnicos, enlace del dashboard y «Aplicar plan»).
  Build de producción OK (2,57 MB; 4 advertencias CSS); lint conserva 19 problemas heredados (18 errores/1 aviso).
  Solo sitio `facturada_core_simple_test`, migrado; datos ficticios/rollback, proveedor/HTTP/SMTP bloqueados,
  navegador con APIs simuladas. Sin cambios de lógica de negocio, impresión física, commits, push ni despliegue.
  Actualizados TESTING_CODEX.md y los estados backend. Reporte **PRUEBAS_CODEX_2026-11-10.md**;
  allí figuran la cobertura parcial y las verificaciones manuales pendientes.

- 2026-11-10 (Claude, filtros en todas las listas): a pedido del usuario, la barra de Facturas pasa a componente
  compartido (`shared/components/list-filter-bar/`, utilidades `shared/utils/list-query.ts` y
  `core/constants/electronic-status-tabs.ts`) y se usa en Facturas, Notas de crédito, Guías de remisión, Notas de venta y
  Órdenes, con conteos por pestaña (decisión del usuario).
  - Fallas encontradas y corregidas de paso: Guías, Notas de venta y Órdenes solo buscaban en lo cargado; Notas de
    venta no paginaba (solo traía 50) y Órdenes contaba los estados solo de la página visible.
  - Backend Lite: `api/list_filters.py` (búsqueda escapada, fechas, grupos); `list_remission_guides` con búsqueda
    (número, clave, transportista, placa, destinatario), grupos, fechas y `status_counts`; `list_pos_sale_notes` con
    búsqueda, `total`/`has_next` y `status_counts`; NC con `status_counts` y búsqueda por factura relacionada.
    Restaurante: `get_all_orders` con `search` (número, alias, cliente o cédula), `fiscal_status`, fechas por día
    completo y `status_counts`.
  - Front: Notas de venta pagina (20) y pierde el botón «Actualizar» (cada filtro recarga); Órdenes pierde los
    contadores de la cabecera (eran de la página) y la vista de Mesero/Cajero usa las mismas pestañas, sin fecha.
  - Verificado en el piloto (búsquedas, grupos, fechas y conteos de cada lista). Build OK; lint 19 heredados. Codex actualizó y ejecutó los specs de NC, Guías, Facturas y dashboard conforme al contrato de grupos; ver reporte del 10/11.

- 2026-11-10 (Claude, filtros de Facturas 3, `/frontend-design`): barra de filtros más profesional (opción elegida
  por el usuario). Pestañas de estado con punto de color y conteo pegadas a la tabla (conteo de «Rechazadas o con
  error» siempre en rojo; «Con error» en celular) y una fila de búsqueda + fecha con íconos + «Limpiar filtros». Lite
  devuelve `status_counts` (ALL, Autorizada, EN_PROCESO, CON_ERROR, Anulada) en `get_all_invoices` con la misma
  búsqueda y fechas (`count_source_scoped_invoices`). Revisado con capturas de una maqueta con el CSS compilado (1280 y
  390 px, claro y oscuro). Hallazgo: una regla sin capa (`[type="date"] … { width: 100% }`) le gana a las utilidades
  de ancho; por eso los Desde/Hasta usan `sm:!w-[140px]`. Build OK; lint 19 heredados.

- 2026-11-10 (Claude, filtros de Facturas 2): a pedido del usuario, filtros en una sola fila (buscar con ícono ·
  estado · fecha · «Limpiar»; en celular se acomodan en varias líneas) y estados agrupados (decisión del usuario):
  Autorizadas, En proceso, Rechazadas o con error, Anuladas; sin Borrador (no existe) ni Reemplazada (original técnica).
  Fecha como selector (Todas, Hoy, Este mes, Mes pasado, «Elegir fechas…» que muestra Desde/Hasta en la misma fila).
  Backend Lite: `status` acepta `EN_PROCESO` y `CON_ERROR`. «Ver rechazadas» del Dashboard abre `con-error` del mes.
  Codex actualizó y aprobó las expectativas de Facturas y dashboard según esta regla. Build OK; lint 19 heredados.

- 2026-11-10 (Claude, filtros de Facturas): revisión pedida por el usuario.
  - Fallas corregidas: el buscador solo filtraba la página visible (el backend ignoraba `search`), así que una factura
    vieja no aparecía; y «Autorizada» incluía las anuladas con nota de crédito (salían también en «Anulada»).
  - Backend Lite: `list_invoices` acepta `search` (número, cliente, cédula/RUC, clave, ID; comodines escapados),
    `from_date`/`to_date` (fecha de emisión, rango invertido rechazado), antes de contar y paginar; `Autorizada` de
    facturas excluye `cancelled_invoice_condition`. `get_all_invoices` y `get_all_credit_notes` los reciben (las NC ya
    enviaban `search`: también quedó arreglado ahí).
  - Front: Desde/Hasta con atajos (Hoy, Este mes, Mes pasado, Todas las fechas), filtros y página en la dirección
    (`?estado=&q=&desde=&hasta=&pagina=`, `replaceUrl`), utilidad `shared/utils/date-presets.ts`; «Ver rechazadas» del
    Dashboard abre las del mes en curso (el panel cuenta ese mes). A pedido del usuario no se agregaron «Por cobrar»
    ni Pruebas/Producción.
  - Verificado en el piloto (búsqueda de una factura de la página 2, cliente, comodines, fechas, estados sin
    repetidos). Build OK; lint 19 heredados. La expectativa de dashboard se actualizó y pasó con fecha simulada y `con-error` + `desde`/`hasta`.

- 2026-11-10 (Claude, anulación en el SRI): registrar en el sistema una factura autorizada que el negocio ya anuló
  en el portal del SRI (pedido de clientes; decisiones del usuario: solo autorizadas ya anuladas en el SRI,
  Administrador y Gerente, la orden queda cerrada).
  - Backend: Lite `api/invoice_annulment.py` + `register_lite_invoice_sri_annulment`; campos nuevos en la factura
    (fecha y referencia del SRI, motivo, quién, cuándo, inventario devuelto); `get_lite_invoice_detail` trae
    `sri_annulment` (disponible, permitido, motivo de bloqueo, lo que vuelve al inventario). Core: permiso
    `billing.void` (Gerente; Administrador por `*`). Detalle en el `ESTADO.md` de Lite.
  - Front: `pages/invoice-detail-page/sri-annulment-dialog/` (fecha, motivo, referencia, inventario y confirmación),
    la tarjeta lateral «Anular factura» es el único lugar para anular (con nota de crédito o «Ya la anulé en el SRI»;
    a pedido del usuario se quitó el botón «Anular» del encabezado y su ventana de elegir, que confundían),
    aviso «Factura anulada en el SRI» con motivo, quién, cuándo, referencia e inventario; etiqueta «Anulada en el SRI»
    (`invoiceCancellationLabel`). `InvoicesService.registerSriAnnulment`.
  - Verificado en el piloto con script y rollback (validaciones, Cajero bloqueado, stock devuelto a la bodega, NC y no
    autorizada bloquean, factura de orden sin stock que devolver). Build de desarrollo OK; lint 19 heredados, sin
    nuevos. Pruebas pendientes para Codex (`TESTING_CODEX.md`). Producción: desplegar Lite y Core con `migrate`.

- 2026-11-10 (Claude, planes): renovar, cambiar de plan e historial de la suscripción, a pedido del usuario.
  - Backend (Core, detalle en su `ESTADO.md`): catálogo editable `FacturADA Plan`, historial `FacturADA Subscription
    Movement`, `api/subscriptions.py` (renovar hoy o programado, cambiar plan con la misma vigencia, tarea diaria que
    aplica lo programado y marca Vencido) y Desk con botones, línea de tiempo, colores y «Por vencer (30 días)».
  - Front: nuevo `services/subscription.service.ts` y `pages/company/plan-overview/` dentro de Configuración ▸ Plan:
    módulos incluidos, aviso de vencimiento (≤ 30 días), cambio programado, historial (5 visibles, «Ver todo») y
    «Renovar o cambiar de plan» por WhatsApp (o «Solicitar un plan» sin plan). Si el backend no responde o el rol no
    tiene `business.settings.manage`, solo queda la tarjeta de siempre y el botón.
  - `company.component` solo importa y coloca el componente. Build de desarrollo OK; lint 19 avisos heredados, sin
    nuevos. Sin pruebas nuevas: pendientes para Codex (`TESTING_CODEX.md`). En producción, desplegar el backend y
    migrar antes o junto con el front.

- 2026-11-09 (Codex, pruebas): 46 casos nuevos (23 frontend y 23 backend). Front: estación QZ sin conexiones reales, permisos/Normal/fallback/deduplicación/reporte; atención y métricas/caja del dashboard; decimales y guards de empresa demo en Configuración. Backend: demo (Core/Lite/API), ESC/POS sin precios y lote adicional, firma RSA SHA-512 y certificado ficticio, permisos y reporte/consulta de equipos por negocio. Angular completo 543: 523 OK/20 fallas heredadas (baseline inicial 520: 500 OK/20); lint 19 avisos heredados, sin nuevos. Backend Core 83 + Lite 253 + Restaurante 74 + API 32 = 442 OK; sitio de pruebas migrado, HTTP/SMTP bloqueados y rollback. Navegador login 16 + Desk 7 = 23 OK. Build optimizado OK (2,57 MB, 4 advertencias CSS). No hay impresión física ni escritura de certificados reales; QZ/USB/red/corte/PC850 requiere prueba manual. Reporte PRUEBAS_CODEX_2026-11-09.md; pendientes restantes en TESTING_CODEX.md. No se hicieron cambios funcionales de producción como parte de las pruebas ni despliegue.

- 2026-11-09 (Claude, 4): a pedido del usuario se arreglaron las specs del POS de Caja que dejaron de compilar al sumar
  `PrintStationService` al constructor de `PosCajaComponent` (trabajo de impresión de comandas en curso, de otra
  sesión): `pos-caja.behavior.spec.ts` y `pos-caja.component.spec.ts` pasan un doble `{ configured: false }` (sin
  estación de impresión, el flujo de siempre). Solo se ajustó el fixture, no las aserciones. Corridas: POS de Caja,
  dashboard, facturas y decimales = 81 pruebas, 80 OK; la que falla es `DashboardComponent should create`, ya en la
  lista de fallas heredadas (sin providers de HttpClient).

- 2026-11-09 (Claude, impresora de cocina): comandas directo a la térmica de cocina con QZ Tray, a pedido del usuario
  (descartó el modo kiosco de Chrome; certificado propio, sin pagar licencia de QZ).
  - Por qué: el kiosco solo imprime en la impresora predeterminada y Cocina no podía abrir `/printview` (no tiene rol
    del Desk: `PermissionError`, comprobado en el piloto). El PDF mide 297 mm y gastaría papel.
  - Nuevo: `services/print-station.service.ts`, `shared/components/print-station-settings/` (abre el layout desde el
    menú del perfil), `src/types/qz-tray.d.ts`, dependencia `qz-tray` 2.3.0 (carga diferida; en
    `allowedCommonJsDependencies`).
  - Cambiado: `NewOrderAlertService` (sin el interruptor del kiosco; imprime también lo propio y en equipos de Cocina),
    botones de comanda de POS Caja (`pos-print-modal` con `kitchenSent`), POS en modo agregar, Órdenes en vivo, detalle
    y lista de órdenes. Quitado `PrintService.printComandaHidden` (era del kiosco).
  - Backend Restaurante: `get_kitchen_ticket_escpos`, `get_test_ticket_escpos`, `api/qz_tray.py` (certificado y firma).
    Piloto: certificado generado en su `site_config`.
  - Verificado: build de desarrollo OK; lint sin avisos nuevos; en el piloto, la firma de Cocina se valida con el
    certificado, se rechaza texto libre y otro negocio, la comanda no lleva precios y la adicional solo trae el lote.
  - Después, a pedido: «Impresoras de este equipo» empieza con «Normal / Directo a cocina con QZ Tray» (`enabled`). Antes
    no se podía volver a la forma normal con impresora USB (Guardar quedaba desactivado). Build y lint OK.
  - Después, a pedido: Desk ▸ negocio ▸ «Impresora de cocina (QZ Tray)» con el certificado y los equipos que imprimen
    (DocType nuevo `FacturADA Restaurant Print Station`, migrado en el piloto). El front informa al guardar, al iniciar
    y en cada comanda; «Nombre de este equipo» en la ventana. Probado en el piloto con rollback: reporte de Cocina,
    rechazo de otro negocio, del Mesero y de datos malos; solo System Manager ve el resumen.
  - Después, a pedido: en el Desk el grupo «Impresora de cocina (QZ Tray)» en «FacturADA Configuración» y la lista de
    equipos con «Certificado del servidor» y «Cómo funciona». Corregido «No permitido» al abrir la ventana del negocio
    (las lecturas son solo GET y `frappe.xcall` manda POST; ahora `frappe.call` con `type: "GET"`).
  - Pendiente: probar con QZ Tray y la RPT006 reales (tildes PC850, corte, IP); generar el certificado en producción
    (Desk ▸ negocio ▸ «Impresora de cocina» ▸ «Generar certificado», o `bench … execute
    facturada_restaurante.api.qz_tray.generate_qz_certificate`), `bench migrate` por el DocType nuevo y reiniciar;
    pruebas automatizadas de Codex aprobadas según la entrada de hoy; falta hardware real. Fase 2 opcional: recibo y factura directo a la impresora de Caja.

- 2026-11-09 (Claude, 3): dashboard rediseñado, a pedido del usuario («hazlo todo»; propuesta aprobada antes).
  - Antes: tres bloques de indicadores apilados, la caja repetida en cinco lugares y el plan en dos; texto de 10–11 px
    con etiquetas en mayúsculas; gráficos de ApexCharts que con un día sin ventas ocupaban media pantalla (página de
    2200 px); calificaciones engañosas: «Ritmo bajo» contaba las horas desde la medianoche, «Ticket bajo» si era menor
    a $8 en cualquier negocio, «Alta dependencia» en rojo. Ventas y caja sin centavos. Avisos sin botón.
  - Ahora: cabecera sobria (logo, negocio, de qué trata el panel, caja y firma) y «Necesita tu atención», una lista
    con botón por punto que reemplaza los avisos sueltos (`dashboard-attention.ts`). Le siguen «Vendido hoy» y tres
    cifras en una franja, «Tu caja» como ticket con el cuadre (`cash-ticket`, borde dentado como el ticket del login),
    «Lo más vendido hoy» con barras simples y «Órdenes de hoy» por etapa. Los comprobantes del mes van en una sección
    con selector de mes, cinco cifras y el plan en una fila; Lite suma «Últimas facturas» clicables con su estado.
  - Arreglos de datos: el ticket promedio de restaurante dividía la venta (solo órdenes cerradas) entre todas las
    órdenes, incluidas las abiertas; ahora divide entre las cerradas (`soldCount`). Montos con centavos.
  - Facturas acepta `?estado=<estado conocido>` (el dashboard enlaza «Ver rechazadas»).
  - Borrados: `dashboard-charts.ts`, `dashboard-alerts.ts` (+ su spec), plantilla del hero, `plan-usage-card.html`,
    `dashboard-home.scss`, `TONE_CLASSES`; en `operations-metrics.ts` las calificaciones (ritmo, ticket, mix,
    `buildOperationsInsights`). La spec de métricas de Codex: se quitaron los bloques de esas funciones y lo esperado
    suma `total` (producto) y `code` (forma de pago).
  - Hallazgos del backend, sin cambiar: `efectivo_sistema` = `expected_cash` siempre, así que el antiguo
    «Sobrante/Faltante» nunca podía salir (el cuadre real es el cierre de caja). La caja del dashboard es la de quien
    mira: un Administrador que no abrió caja ve «No tienes una caja abierta» aunque un cajero sí la tenga. En Lite,
    `out_of_stock_items` trae los productos en o bajo el mínimo, no solo los agotados.
  - Verificado: `tsc` app y specs, `ngc --noEmit`, lint sin avisos nuevos (19). **Visto en navegador** con
    cafeteria@gmail.com (CAFETERIA DEMO) a 1440 px claro y oscuro y a 390 px: datos reales (día sin ventas) y datos de
    ejemplo interceptados en el navegador (caja abierta, productos, facturas rechazadas); panel Lite forzando
    `billing_overview` en la respuesta de contexto. **Sin ver**: panel API, Mesero y Cajero reales.
  - Segunda vuelta de estilo (el usuario pidió «que se vea profesional», sin cambiar el contenido): ícono por tipo de
    aviso en un círculo del color de su gravedad (en lugar de la barra lateral); «Vendido hoy» y «Facturado» con fondo
    suave de marca; «Lo más vendido» con posición 1–5, barras finas y el primero resaltado; «Órdenes de hoy» como etapas
    conectadas con los colores de la pantalla de cocina (resaltadas si tienen órdenes); «Ver órdenes» bajo «En curso».
    Revisado en claro, oscuro y 390 px.
  - Pendiente propuesto: quitar `apexcharts`/`ng-apexcharts` de `package.json` y `angular.json` (ya nada los usa y el
    script global carga en todas las pantallas); hora de apertura de la caja («Abierta desde 08:02») y comparación con
    ayer requieren cambios en el backend. Cobertura automatizada parcial y pendientes en `TESTING_CODEX.md`.

- 2026-11-09 (Claude, 2): pendientes chicos, a pedido del usuario («hagamos el 5»).
  - **Montos con dos decimales:** `appDecimalInput` muestra «5.50» en vez de «5.5» en todo campo con `step="0.01"`
    (al cargar y al salir del campo), sin recortar decimales que el valor ya tenga (1.2345 queda igual) y sin tocar lo
    que se está escribiendo. Porcentajes (`step="1"`) y cantidades (`step="any"`: guía de remisión, transferencia de
    inventario) no se rellenan. «Fondo inicial» de Apertura de caja ganó `step="0.01"`. El modelo sigue siendo
    `number`. Funciones nuevas `minDecimalsFromStep` y `formatDecimalForInput` en `shared/utils/decimal.utils.ts`.
  - **Toasts:** ya no tapan el menú lateral ni la barra inferior del celular. `LayoutComponent` marca
    `<html data-shell="sidebar-open|sidebar-collapsed|pos">` y `styles.css` corre Sonner a la derecha del menú
    (218/238/62 px) en `xl` y arriba de la barra inferior debajo de `xl`. En el POS no cambia.
  - **Lint arreglado:** `npm run lint` corre `eslint` directo con `eslint.config.js` (ESLint 9, configuración plana);
    se borró `.eslintrc.json` (ESLint 9 no lo lee). No se usa `ng lint` porque el builder de `angular-eslint` 22 pide
    Angular 22. Mismas reglas de antes, menos `prefer-inject` y `prefer-control-flow` (2000 avisos de migración de
    estilo). Quedan 19 avisos heredados, sin corregir: métodos de ciclo de vida vacíos, salidas con nombre de evento del
    DOM (`close`…), selectores sin prefijo `app` (uikit, `clickOutside`) y dos `==` en plantillas.
  - **Borrado `NavbarMobileComponent`** (carpeta `navbar/navbar-mobile`, con sus specs): nadie lo usaba.
  - README: la ruta del proxy ya era `src/proxy.conf.json`; no hubo que cambiarla.
  - Verificado: `tsc` app y specs OK, `ngc --noEmit` OK, `npm run lint` corre (19 avisos), funciones de formato
    probadas con script. **Sin ver en navegador** (pide sesión): toasts junto al menú abierto/contraído y en celular,
    y los montos en POS, Facturar, Caja y detalle de orden. Cobertura automatizada parcial y pendientes en `TESTING_CODEX.md`.

- 2026-11-09 (Claude): empresa de demostración bloqueada en Pruebas, a pedido del usuario («si la empresa es demo no
  debe dejar cambiar a producción»). Usa el campo existente `is_demo` de FacturADA Business (solo System Manager).
  Backend: `ensure_production_allowed` en Core `license.py`, llamado por `enforce_document_limit` (toda emisión en
  Producción: facturas, NC, guías, Restaurante, API, gym) y por la validación del perfil tributario y del cliente API;
  marcar demo un negocio que ya está en Producción también se rechaza. `get_lite_setup` devuelve `business.is_demo`.
  Front (`company.component`): «Producción» desactivada con nota «Empresa de demostración», y los dos caminos de
  guardado (Lite y clásico) se niegan. Verificado con script contra el piloto (rollback): demo → Producción rechazado
  en perfil, emisión y cliente API; demo en Pruebas y negocio real en Producción permitidos; marcar demo en Producción
  rechazado. `ngc --noEmit` OK. **Sin ver en navegador** (pide sesión). Ninguna demo del piloto estaba en Producción;
  **en producción revisar antes de desplegar** que ninguna demo esté en Producción (al guardar su perfil fallaría hasta
  volverla a Pruebas). Despliegue: backend (`bench restart`, sin migrate) y luego front. Pruebas para Codex en
  `TESTING_CODEX.md`.

- 2026-11-08 (Codex, validación): 30 pruebas nuevas de login/selección de negocio (13), tema (4), ticket/identidad del login (6) y etapas/etiquetas de cocina (7), todas aprobadas. Angular completo: 531 ejecutadas, 510 OK y 21 fallas heredadas (checkout inicial: 480 OK/21 fallas, sin regresiones nuevas). Backend: Core 79 + Lite 251 + Restaurante 59 + API 30 = 419 OK, solo facturada_core_simple_test migrado, Redis disponible y HTTP/SMTP reales bloqueados. Desk 7 pruebas navegador OK; login 16 casos responsive con API simulada y captura claro/oscuro. Build optimizado OK (2,57 MB inicial); 4 advertencias de selectores CSS. El fallo DNS inicial de fuentes se resolvió al verificar el build fuera del sandbox de red. No se cambiaron funcionalidades ni se desplegó. Reporte PRUEBAS_CODEX_2026-11-08.md. Pendientes: fixtures heredados y cobertura de componentes/acciones de cocina, anulaciones y catálogo digital que TESTING_CODEX.md aún enumera.

- 2026-11-08 (Claude): paleta de colores de toda la app, a pedido del usuario («hazlo lo más recomendable»).
  - Base única en `styles.css`: neutros con tinte marino compartidos por todos los temas, y cada tema cambia solo el
    principal, con texto legible. Se arreglaron amarillo/verde/azul/naranja (texto blanco ilegible) y el
    `card-foreground` oscuro en modo oscuro.
  - Tema por defecto «facturada»: azul de marca `#2E3A8C`; en oscuro `#8B98F7`, porque con ámbar como principal todos
    los encabezados salían ámbar. `ThemeService` migra una vez el `violet` guardado (no había selector, nadie lo
    eligió; marca `theme_palette`). `index.html` arranca con `data-theme="facturada"` y `lang="es"`.
  - Nuevos tokens de estado `success`/`warning`/`danger`/`info` con escala 50…950 que se invierte sola en modo oscuro.
  - Migración automática en 93 archivos (unas 900 clases):
    - emerald/green → success; amber/yellow/orange → warning; red/rose → danger; sky/blue/cyan → info;
    - violet/indigo → `primary`; grises claros → neutros;
    - 122 `dark:` sobrantes quitados.
    - Se dejaron a propósito: capas y encabezados oscuros, degradados de iconos de reportes y texto claro (≤ 400) sobre
      fondos de color.
  - Clases compartidas pasadas a tokens: `.badge-*`, `.tone-*`, `.btn-success/warn/danger`, `.tabs`, `.field-error`,
    tabla compacta, borde por defecto, `app-button`.
  - Gráficos del dashboard leen el tema (`themeColor`), con tooltip oscuro en modo oscuro.
  - Spinners globales en ámbar (antes azul oscuro sobre negro).
  - Registro: panel de marca en azul marino fijo con el logo SVG (en oscuro quedaba lavado), sin foto de stock, y
    «Para tiendas, servicios, restaurantes y cualquier negocio».
  - Login: el ticket muestra cada vez un negocio distinto (ferretería, boutique, servicio técnico, minimarket,
    cafetería), con subtotal e IVA calculados; el sello pasó al borde de abajo.
  - Verificado: `tsc` app y specs OK, `ng build` dev OK. Página de muestra con el CSS compilado en claro y oscuro
    (botones, insignias, tonos, tabla, pestañas). Registro y login revisados con Playwright.
  - **Sin ver**: pantallas internas con sesión (no hubo credenciales de prueba). Conviene recorrer POS, Facturar,
    Órdenes, Caja y Dashboard en claro y oscuro antes de subir.
  - `NavbarMobileComponent` no se usaba en ninguna pantalla: borrado el 2026-11-09.

- 2026-11-08 (Claude): login rediseñado y corregido, a pedido del usuario. Marca FacturADA (azul marino `#1B1F3A` y
  ámbar `#FFB020`, logos SVG de `assets/brand/`) en vez del morado del tema y el PNG viejo; panel izquierdo (≥ 1024 px)
  con un ticket de factura dibujado y el sello «Autorizada por el SRI» (única animación, respeta movimiento reducido); en
  celular, logo pequeño y formulario directo, sin tarjeta. Sigue el modo oscuro del panel (`.dark`). Arreglos: el logo ya
  no enlaza a `href="/"` (en producción salía de `/portal/`); ya no muestra el logo del último negocio del equipo
  (`localStorage.logo`, quedaba a la vista en equipos compartidos) ni hace `console.log`; errores junto al formulario
  (contraseña incorrecta, sin conexión, demasiados intentos) en vez de toast, y uno por campo en vez de tres; un solo
  indicador de carga (se quitó el spinner a pantalla completa); campos de 16 px (iOS no hace zoom); aviso de Bloq Mayús;
  cursor en el usuario solo con ratón; elegir negocio con botones en vez de select. «¿Olvidaste tu contraseña?» muestra
  «Pide al administrador de tu negocio que te asigne una nueva desde Usuarios» (no hay recuperación por correo).
  Borradas las pantallas de plantilla en inglés sin función (sign-up, forgot-password, new-password, two-steps) y sus
  rutas: cualquier `/auth/*` va al login. Quitados 91 KB de CSS sin uso de `auth.component.css`. `tsc` OK; revisado con
  Playwright a 1440/1024/390 px, claro y oscuro, campos vacíos y 401 simulado. **Sin ver**: el paso «Elige el negocio»
  (pide un usuario con varios negocios) y el inicio de sesión real. Pendiente: recuperación de contraseña por correo
  (requiere correo saliente de Frappe en producción).

- 2026-11-08 (Claude): carta / catálogo pública: el encabezado ocupaba ~280 px antes de la carta (logo grande, nombre,
  mensaje y botón «Compartir» apilados). Ahora es una sola fila de ~70 px: logo 48 px, nombre (una línea), mensaje
  (hasta 2 líneas) y compartir como botón de ícono con `aria-label`. Revisado con Playwright a 390 px claro y oscuro.

- 2026-11-08 (Claude): carta digital abierta a todo tipo de negocio, a pedido del usuario. Nueva función de plan
  `digital_menu` (Core) en todos los planes; ya no depende de `restaurant`. Se administra con `products.manage`
  (Administrador y Gerente). Restaurante la ve como «Carta digital»; el resto como «Catálogo digital»: el backend manda
  `menu_type` («Carta»/«Catalogo») y los textos salen de `menuWords` (`public-menu.service.ts`), con género. Menú lateral:
  `featureKey: 'digital_menu'`, `permissionKey: 'products.manage'` y `labelOutsideRestaurant` (nuevo en `SubMenuItem`,
  resuelto en `menu.service.ts`); misma regla en la ruta. «No disponible» ahora dice «Este enlace no está disponible»
  (sin saber si es carta o catálogo) con ícono de enlace roto. `CompanyFeatureKey` suma `digital_menu`. Build dev y
  `tsc` de specs OK; página pública revisada con Playwright como carta y como catálogo (respuesta interceptada).
  **Sin ver**: la pantalla de administración como catálogo (pide sesión de un negocio sin restaurante). Despliegue:
  primero backend (`migrate` + `restart`), después el front; si el front sale antes, la opción desaparece del menú.

- 2026-11-08 (Claude): carta digital pública (`/menu/:token`) rediseñada a pedido del usuario, en estilo sobrio (segunda
  vuelta: el usuario pidió algo más conservador y un mensaje genérico). Encabezado claro con logo/iniciales, nombre,
  mensaje y «Compartir carta» (`navigator.share` o copia el enlace); fotos en tarjetas y, con varias, barra de páginas fija
  que resalta la visible (`IntersectionObserver`); PDF en tarjeta con «Ver carta» / «Descargar PDF»; «no disponible» con
  ícono. Paleta propia en `public-menu.component.css` (no depende del tema del panel), modo oscuro del teléfono,
  `prefers-reduced-motion`. Al final de toda carta, recuadro discreto de FacturADA «¿Tienes un negocio?» con texto para
  cualquier tipo de negocio: «Escríbenos» (WhatsApp 593998885652, el mensaje nombra la carta de origen) y «Conocer más»
  (bmarc-corp.com); datos en `core/constants/brand.constants.ts`. Revisado con Playwright a 390 px (claro, oscuro, no
  disponible) con la carta del piloto (una foto). **Sin ver**: barra de páginas con varias fotos y la tarjeta PDF. Además,
  el error «El enlace de la carta no es valido» en producción era el backend sin reiniciar tras el pull (`bench restart`).
  Pendiente: decidir si un plan pagado puede ocultar el recuadro.

- 2026-11-08 (Claude): Órdenes en vivo / Cocina revisada a pedido del usuario. Errores: en Caja «Enviar a cocina»
  cambiaba solo la orden (el pedido ya estaba en cocina y sus platos seguían «Pendiente») y «Cerrar orden» sobre una
  orden en preparación la sacaba de la pantalla de cocina sin estar hecha; el modal mostraba «Cerrada» para una orden
  Lista y usaba fondos claros fijos; el tipo de pedido podía salir como «Nota Venta» (estado fiscal). Ahora: mismo
  vocabulario y mismo endpoint en Caja, Cocina y modal («Empezar a preparar» / «Marcar lista» / «Entregado»,
  `toPreparacion`/`toLista`/`toEntregado` → `update_kitchen_order_status`); etapa por platos compartida (`kitchenStage`,
  `orderHeadline`, `orderTypeLabel`, `KITCHEN_NEXT_ACTION` en `order-status.utils.ts`); `OrderVM.orderType`. Caja: por
  orden, siguiente paso + «Cobrar»/«Ver orden» + imprimir comanda; «Vendido hoy» en texto. Cocina: «En curso | Entregadas
  hoy», columnas siempre visibles en escritorio y una a la vez en celular (`mobileColumn`), «Solo demorados», «Esperan en
  promedio N min» (antes «ESPERA PROM.»), marca «Para llevar»/«A domicilio», íconos FontAwesome en lugar de emojis, sin
  mayúsculas sostenidas, botón principal con contraste AA. Se quitaron código muerto (`kitchenFilter`,
  `applyKitchenFilter`, `headerSubtitle`, `toggleModoCocina`, etc.). `ngc --noEmit` OK. **Sin revisar en navegador**
  (pide sesión). Cobertura automatizada parcial y pendientes en `TESTING_CODEX.md`.

- 2026-11-08 (Claude): detalle de la orden revisado a pedido del usuario. (1) Los productos ya no se editan ahí: se
  quitaron el buscador «+ Agregar producto», cantidades, precio y papelera (editaban por `update_order_for_invoice`, sin
  cocina, stock, comanda ni registro; un cajero podía bajar o borrar platos ya enviados en una orden sin inventario).
  Sumar: «+ Agregar productos»; quitar: «Anular…». Ya no se carga el catálogo completo al abrir la orden (la foto llega
  con la orden). (2) «Iniciar preparación» / «Marcar lista» mueven los platos (`advanceKitchen` →
  `update_kitchen_order_status`); antes solo cambiaban la orden y cocina seguía viendo los platos «Pendiente» (la
  captura del usuario mostraba «Preparación» y «Cocina: pendiente» a la vez). (3) Fuera la barra de progreso (repetía y
  contradecía los chips de Cocina y Cuenta). (4) Cobrar: «¿Cómo paga?» con botones que quedan marcados (un toque = total),
  «Paga con dos formas» abre filas con monto; sin el desplegable «▼ Forma de pago». Etiquetas sin mayúsculas sostenidas;
  meta sin «·». `ngc --noEmit` OK. **Sin revisar en navegador** (no hay usuario de prueba con contraseña en la sesión).
  Cobertura automatizada parcial y pendientes en `TESTING_CODEX.md`.

- 2026-11-08 (Claude): en producción la app Angular vive bajo `/portal` (`baseHref: /portal/`): la carta es
  `https://facturada.bmarc-corp.com/portal/menu/<código>` y `facturada_app_url` debe incluir `/portal`. El enlace de
  respaldo del front usa `document.baseURI` (respeta el prefijo) y `get_menu_qr` acepta cualquier ruta que termine en
  `/menu/<código>`. Verificado con script (con y sin configuración).

- 2026-11-07 (Claude): el enlace de la carta desde el Desk apuntaba al host de Frappe (`:8002/menu/...`, 404): el Desk
  armaba el enlace con su propio dominio y la carta la sirve Angular. Nueva clave `facturada_app_url` en site_config
  (`public_menu_url`, `public_url` en la respuesta, QR siempre con ella); sin configurar, el Desk avisa en rojo. Piloto
  configurado con `http://192.168.100.195:4200` (`bench set-config`). Verificado con Playwright la carta real de CAFETERIA
  DEMO en esa dirección. **Producción:** `bench --site <sitio> set-config facturada_app_url https://facturada.bmarc-corp.com/portal` (la app vive bajo `/portal`).

- 2026-11-07 (Claude): la función pasa a llamarse **«Carta digital»** en pantalla (menú lateral, administración,
  página del cliente «Ver carta», tarjeta «Escanea para ver la carta»); código, ruta `/dashboard/digital-menu` y enlace
  `/menu/...` no cambian. Límite de fotos 10 → 20. Gestión desde el **Desk** para System Manager (cualquier negocio): botón
  «Carta digital» en FacturADA Business y formulario de la carta con subir fotos/PDF, ver como cliente, QR y cambiar
  enlace. Verificado el backend del Desk con script temporal (subidas, reemplazo, quitar fila borra el archivo, reglas,
  sin restos en disco); `ngc --noEmit` OK. **Sin ver el formulario del Desk en el navegador** (no había credenciales).

- 2026-11-07 (Claude): menú digital por QR, modo archivo (el usuario eligió solo este modo; el menú armado desde el
  catálogo queda para después). Catálogo ▸ «Menú digital» (`DigitalMenuComponent`, Administrador/Gerente): subir fotos
  (hasta 10) o un PDF, ordenar y quitar fotos, mensaje para el cliente, publicar, copiar enlace, QR descargable, tarjeta
  A6 imprimible, «Cambiar enlace». Página pública `/menu/:token` (`PublicMenuComponent`, sin sesión). Backend nuevo en
  Restaurante (`api/public_menu.py`, DocTypes `FacturADA Restaurant Public Menu` y `... Public Menu File`; migrado en el
  piloto). Ícono nuevo `assets/icons/tablericons/qrcode.svg`. Arreglado antes de entregar: la página pública no hacía
  scroll (los estilos globales ponen `overflow: hidden` en `html`/`body`). Verificado: backend con scripts temporales
  (subidas, validaciones, reemplazo, publicación, QR, enlace nuevo, endpoint sin sesión, archivos en disco) y la página
  pública con Playwright (390 px claro y oscuro, 1280 px, PDF, enlace inválido) sobre un menú de prueba de CAFETERIA DEMO
  que luego se borró. `ngc --noEmit` OK. **Sin probar en navegador la pantalla de administración** (pide sesión y no había
  credenciales). Producción: `bench migrate` y que nginx sirva `index.html` en `/menu/*`. Pruebas para Codex en
  `TESTING_CODEX.md`. Hallazgo: `frappe.utils.file_manager.save_file` escribe el archivo dos veces y deja una copia
  huérfana en disco; el menú usa `File` directo, pero las fotos de productos de Lite (`upload_item_image`) siguen así.

- 2026-11-07 (Claude): flujo de mesa, fase 3, anular un producto ya enviado. Detalle de la orden: icono «Anular…»
  por producto para Administrador/Gerente (`restaurant.orders.void_item`), diálogo `VoidItemDialogComponent`
  (cantidad parcial, motivo, detalle; dice si el inventario vuelve). Los anulados se listan aparte, tachados, con
  motivo, quién y cuándo, y no suman (`voidedItems`; `orderItems` y las comparaciones de cambios usan solo lo vigente).
  Encabezado: chips separados «Cocina: …» y «Cuenta: …»; cada producto muestra su estado de cocina; la barra de
  progreso ya no incluye «Facturada». Cocina recibe un aviso al anularse algo y Caja otro con el nuevo total
  (`NewOrderAlertService`). Se quitó `emitItemCancel` (sin uso) y `Cancelado` de los tipos de cambio de cocina.
  Backend: `void_order_item` en Restaurante, permiso nuevo en Core, campos nuevos en el renglón (migrado en el piloto).
  Arreglado de paso: un renglón en «Cancelado» seguía sumando en el total y salía en la factura.
  Verificado: backend con script temporal sobre el piloto (rollback): total, devolución parcial de insumos, merma en
  preparación, factura sin anulados, bloqueos y cancelación posterior de la orden; `ngc --noEmit` OK. **Sin probar en
  navegador** (no había credenciales de prueba en la sesión). Pruebas para Codex: `canVoidItems`/`canVoidItem`,
  `voidedItems` fuera de totales y del payload de guardado, `kitchenSummary`/`accountSummary`, diálogo (cantidad,
  «Otro» exige detalle), avisos `item_voided` en Cocina y Caja.

- 2026-11-06 (Claude, 13): Productos, revisión por tipo de negocio. «Stock inicial» al crear también en Lite (antes
  obligaba a ir a Inventario → Entrada; el front ya registraba la Entrada en cualquier modo). Plato con receta y sin
  stock propio: aviso «Inventario por receta» con «Ver recetas» en lugar del interruptor. Textos según negocio (sin POS
  no se menciona el POS; «platos» solo en restaurante; ejemplo de nombre por negocio). Modo oscuro con `tone-*`.
  «Carga masiva» del estado vacío exige permiso. Títulos de sección sin mayúsculas espaciadas. Visto en navegador
  (cafetería, claro/oscuro). Categoría fantasma corregida: el alias heredado `categoria` de Lite
  (`legacy_item_dict`) cae a `item_type` («Producto») si el ítem no tiene categoría; el front lo tomaba como categoría
  (la lista mostraba «PRODUCTO», al editar el select salía vacío y guardar fallaba en el backend). `ProductsService`
  ahora usa `category` primero. Backend sin tocar; conviene quitar ese fallback en Lite cuando se acuerde.
  Queda: un producto con categoría desactivada muestra el select vacío y el backend rechaza guardar hasta elegir otra. Pruebas para Codex: stock inicial en Lite,
  `stockFromRecipe`, «Carga masiva» sin permiso.
- 2026-11-06 (Claude, 12): Productos: las variantes solo aparecen con POS o Inventario (`variantsEnabled` en
  `products.component.ts`). Solo facturación → «Nuevo producto» abre el formulario directo, sin «Simple / Con
  variantes», sin «← Cambiar tipo» ni botón «Variantes»; un producto que ya tenga variantes conserva el botón.
  Backend sin cambios. Pruebas para Codex: negocio sin `pos` ni `inventory` (sin paso de tipo, sin botón; con
  `variant_count > 0` sí) y con cualquiera de los dos (como hoy).
- 2026-11-06 (Claude, 11): Configuración de la empresa reorganizada como pantalla de ajustes de SaaS. Cada sección
  tiene su título y descripción (`activeSettingsTitle`/`activeSettingsDescription`); la tarjeta de la empresa queda
  solo en Resumen. Datos tributarios y Firma en filas «qué es · campos» (Logo, Identidad, Información tributaria, Datos
  del RUC, Ambiente / Estado, Archivo, Contraseña). Los datos que define el backend (RUC, tipo de operación,
  contribuyente especial, tipo de emisión, RUC del proveedor) son una ficha de solo lectura, no campos deshabilitados.
  Plan con barra de consumo (`planUsagePercent`). La barra de guardado en Lite aparece solo con cambios sin guardar
  (`hasUnsavedChanges`: campos editables, logo, firma o contraseña) y trae «Descartar» (`discardChanges`, vuelve a lo
  cargado sin llamar al backend); en celular queda sobre la navegación inferior. En Lite «Quitar logo/archivo» solo
  aparece con un archivo nuevo pendiente («Descartar logo/archivo nuevo»): antes se mostraba sin efecto. Arreglado:
  tras subir el logo no se limpiaba `logoFile`, así que cada guardado lo volvía a subir. Mismo payload y mismos
  endpoints. Verificado en navegador (claro, oscuro, 390 px): sin barra al cargar, aparece al editar, «Descartar»
  restaura y la oculta. Para Codex: `hasUnsavedChanges`/`discardChanges`/`markSaved`, `planUsagePercent`, `logoFile`
  limpio tras subir, texto «Datos tributarios» (prueba existente).

- 2026-11-06 (Claude, 10): Configuración de la empresa (`pages/company`, Resumen / Datos tributarios / Firma / Plan)
  revisada en navegador y corregida, sin cambiar lógica ni textos de negocio. Modo oscuro: paso pendiente del Resumen,
  aviso de firma sin cargar, avisos de ambiente y plan, y etiquetas de estado (`certificateStatusClasses`,
  `getPlanStatusClasses` en el TS) pasan a tonos `.tone-*`. Campos de solo lectura (RUC, Tipo de operación,
  Contribuyente especial, Tipo de emisión, RUC del proveedor) ahora se distinguen de los editables (el `.input` global
  pisaba su `bg-muted`); el select de Tipo de operación ya no muestra flecha. En celular la zona del logo era un cuadrado
  de ~350 px: ahora 144 px de alto (cuadrada desde `lg`). Menú interno: activo con fondo suave (como el lateral), sin
  «→». Sin la etiqueta «CONFIGURACIÓN» repetida en la cabecera; texto mínimo 12 px, sin mayúsculas sostenidas ni
  `font-mono`. Se conserva el texto «Datos tributarios» que verifica la prueba de Codex. Verificado en navegador
  (claro, oscuro, 390 px).

- 2026-11-06 (Claude, 9): Puntos de emisión (`pages/lite-emission-points`) revisada en navegador y corregida. En el
  formulario el campo Código (`.input` global fija `md:w-80`) se montaba sobre Nombre: campos con `!w-full`. Modo
  oscuro: «Secuencia configurada», «Activo», el aviso del formulario y los avisos ámbar eran cajas claras; ahora tonos
  `.tone-*`. «Desactivar» (rojo oscuro ilegible en oscuro) con su variante; confirmación con el diálogo de la app
  (`AlertService.confirm`, explica que se conserva el historial y que se reactiva desde Editar) en vez de
  `window.confirm`. Texto mínimo 12 px, sin etiquetas en mayúsculas ni «→». Lógica y textos de negocio sin cambios.
  Global: `.tone-ok/info/warn/alert/danger` pasan a `styles.css` (componentes) para reutilizarlos; se quitaron del CSS
  de Facturar. Verificado en navegador (claro, oscuro, 390 px, errores de validación). Pendiente: la cabecera
  compartida `app-fiscal-setup-header` sigue con su etiqueta en mayúsculas y 10 px.

- 2026-11-06 (Claude, 8): «Nueva factura», a pedido del usuario: los descuentos vuelven a estar siempre en la fila (se
  quitó «+ Aplicar descuentos» y `showDiscounts`/`discountsVisible`/`toggleDiscounts`) y cada línea muestra el valor
  de su IVA (`item.iva`, ya calculado por `computeLineTotals`; no se recalcula nada). Las líneas usan container
  queries sobre el ancho de la hoja: ≥700 px tabla (Producto · Cantidad · Precio · Desc. % · Desc. $ · IVA · Total),
  ≥480 px los cuatro campos en una fila con etiqueta, y en celular dos filas con el IVA bajo el total. Arreglado de
  paso: las etiquetas de celular se veían en escritorio y a 1280 px desaparecía el nombre del producto. Verificado en
  navegador a 1440, 1280 (oscuro) y 390 px. Reemplaza la nota de «columnas de descuento a pedido» de la entrada 4.
  Después: el control de cantidad se veía con una cajita interna (estilos de `@tailwindcss/forms` sobre el input
  numérico); ahora es un solo control `− n +` con foco en todo el stepper. A pedido del usuario se quitó «IVA 15 %»
  bajo el nombre del producto (y `lineTaxLabel`, sin otro uso): el IVA queda solo en su columna.

- 2026-11-06 (Claude, 7): menú lateral reorganizado por tarea (el usuario delegó la decisión). Grupos: Dashboard ·
  Vender · Caja y cobros · Documentos · Catálogo · Administración; «Infraestructura fiscal» pasa a submenú de
  Configuración; Insumos y Recetas salen del menú (siguen como pestañas de Inventario, mismas condiciones). Las
  condiciones que vivían en el grupo (`billing`, `restaurant`, roles de Principal, permiso de Configuración,
  `hideInApiOnly` de Reportes, `hideWhenFeature` de Documentos API) se bajaron a cada opción, así que la visibilidad no
  cambia. Etiquetas sin «Lista …» y en minúscula inicial (Facturas, Órdenes, Notas de crédito, Categorías corregida);
  el título de página sale de ellas. Nuevo `exactMatch` en `SubMenuItem` (Configuración → General no se marca en las
  subpáginas). Aspecto: títulos de grupo 11 px sin mayúsculas, opciones 13 px, activa con fondo suave + barra izquierda
  (sin borde ni sombra), sin líneas punteadas; contraído, una línea corta separa grupos; versión como texto discreto.
  Logo: el menú muestra siempre FacturADA; se quitó el logo del negocio del menú (una foto a 36 px no se leía y
  ocultaba la marca; sigue en el Dashboard). `proxy.conf.json` reenvía `/files` en desarrollo (las imágenes subidas
  salían rotas). Verificado en navegador como Administrador (mismas opciones que antes salvo Insumos/Recetas), claro,
  oscuro, contraído y celular. Para Codex: visibilidad del menú por rol (Cajero, Mesero, Cocina, Facturación, Usuario)
  y por plan (FACTURADOR, RESTO_BASICO, solo API) contra la versión anterior; `exactMatch`.

- 2026-11-06 (Claude, 6): logo del menú lateral. Antes: PNG antiguo (`only_logo_FA.png`) en un cuadrado violeta + texto
  «FacturADA» de 12 px, y nada con el menú contraído. Ahora el logo oficial del paquete de marca (copias en
  `src/assets/brand/`, `viewBox` recortado al contenido; originales intactos en `brand/`): completo con el menú abierto
  y en el menú de celular, versión «sobre oscuro» en tema oscuro (`dark:`), y el símbolo con el menú contraído, que
  además lo expande. Si el negocio subió su logo (`localStorage.logo`) se sigue mostrando ese, contenido y sin el
  cuadrado (luego retirado del menú, ver entrada 7). Verificado en navegador (claro/oscuro, abierto/contraído,
  celular). Pendiente: login, registro de empresa y navbar móvil siguen con `only_logo_FA.png`.

- 2026-11-06 (Claude, 5): elegir la terminal POS desde «Facturar» (opción C acordada). Con `pos_terminal` (billing + pos)
  la factura sale de la terminal activa; antes el encabezado solo la mostraba y había que cambiarla en la barra
  superior. Ahora el chip es el selector global reutilizado (`app-pos-terminal-switcher`, nuevas entradas `variant="chip"`,
  `disabled` y `beforeChange`), visible también sin terminal elegida («Elegir terminal»). Cambiar recarga la página: con
  productos en el carrito pide confirmación (`confirmTerminalChange`) y el navegador avisa antes de recargar o cerrar
  con una factura a medio armar (`beforeunload`, cubre el cambio desde la barra superior). Sin terminal elegida ya no se
  muestra «Serie …» engañosa. Selector con colores para modo oscuro. Se quitaron `terminalAssignmentLabel` y
  `posTerminalLabel` de Facturar (sin uso). Sin cambios de backend: Cajero/Facturación siguen necesitando terminal;
  Administrador/Gerente podrían facturar sin terminal según el backend, pero la pantalla sigue exigiéndola (decisión:
  la terminal define bodega y caja). Verificado en navegador (cafetería, 2 terminales, claro y oscuro); `ngc` OK.
  Para Codex: `beforeChange` cancela/confirma en el selector, chip con y sin terminal, confirmación solo con carrito.

- 2026-11-06 (Claude, 4): rediseño de «Nueva factura» (`pages/invoicing`), sin cambiar reglas ni llamadas al backend.
  Cliente, productos e información adicional van en una sola hoja con pasos separados por líneas (antes, tarjetas
  sueltas); solo el panel de Pago se eleva, con el acento del tema arriba y los totales como pie del comprobante (total
  grande, cifras tabulares). Modo oscuro corregido: todos los avisos/estados usaban fondos claros fijos (`*-50`); ahora
  tonos translúcidos `.tone-*` en el nuevo `invoicing.component.css`. Texto mínimo 12 px (antes 10-11 px), etiquetas sin
  mayúsculas sostenidas, controles de 36-40 px, foco visible en botones de icono. Las columnas de descuento se ocultan
  por defecto (`showDiscounts`, `discountsVisible`, «+ Aplicar descuentos»); no se pueden ocultar con un descuento
  cargado. Textos del buscador más claros (`productSearchHelpText`). Se conservaron todos los textos que verifican las
  pruebas de Codex. `ngc --noEmit` y `ng serve` OK. Para Codex: alternar descuentos, columna oculta con descuento
  cargado, reinicio al «+ Nueva factura».
  Revisado en navegador (Playwright, usuario cafeteria, 1440 px y 390 px, claro y oscuro) y corregido: en celular la
  barra fija de emitir quedaba tapada por la navegación inferior (visible bajo `xl`; ahora `.mobile-emit-bar` la sube);
  con descuentos la cantidad desaparecía (los descuentos pasan a una segunda fila con etiqueta visible); cantidad y
  precio con el mismo fondo. Global (`styles.css`): `.ng-select-tailwind .ng-select-container` ahora centra el valor
  verticalmente (antes quedaba pegado arriba en todos los selectores de la app).
  Pendiente propuesto: foco automático al buscador de productos tras elegir cliente y atajo para emitir; estilos globales `.input` duplicado y `badge-*` solo tema claro.

- 2026-11-06 (Claude, 3): avisos del panel (`shared/components/avisos`, «Caja», «Firma»…) ilegibles en modo oscuro:
  fondo fijo claro (`bg-yellow-50`) con texto `text-foreground` (casi blanco en oscuro). Ahora tinte translúcido
  (`bg-amber-500/10`, igual para error/info/success) con texto e icono de su color y variante `dark:`, mismo patrón
  que `.notice-info` del detalle de orden. Botón cerrar con `aria-label`. Solo HTML; `ngc --noEmit` OK; sin revisar en
  navegador.

- 2026-11-06 (Claude, 2): al iniciar sesión, Administrador y Gerente (rol de negocio) entran al panel
  (`/dashboard/main`) en lugar del POS. Primera regla de `CompanyCapabilitiesService.getLandingRoute`; el resto de
  roles no cambia (Cajero/Facturación siguen al POS o a Facturar, Mesero al POS, Cocina a Órdenes en vivo). También
  afecta el rebote del `RoleAccessGuard` (usa la misma ruta). `ngc --noEmit` OK; sin probar en navegador. Para Codex:
  ruta inicial por rol (Administrador/Gerente → panel; Cajero con POS → POS).

- 2026-11-06 (Claude): «Facturar» (`/dashboard/invoicing`) vuelve a aparecer en el menú cuando el POS genérico está
  activo. Se ocultaba por `hideWhenFeature: 'generic_pos'` en `core/constants/menu.ts`; la ruta nunca lo bloqueaba
  (exige `billing` + `direct_invoice` y `billing.create`, y el backend da `direct_invoice` = `billing`). Ahora conviven
  «Facturar» y «Punto de venta». Los accesos rápidos de Gerente/Facturación ya priorizaban `/dashboard/invoicing`.
  `ngc --noEmit` OK; sin probar en navegador. Para Codex: menú con `generic_pos` + `direct_invoice` muestra ambas
  entradas; sin `billing.create` no sale ninguna. Se quitó de `CLAUDE.md` la nota obsoleta «recetas sin commit».

- 2026-11-01 (Claude, 11): regla unificada «lo cobrado no cambia». Antes, una orden con pago bloqueaba la ronda nueva
  (`add_order_items`) pero dejaba corregir productos y montos desde la tarjeta (`update_order_for_invoice`), lo que
  alteraba un cobro que ya contaba en Caja. Backend Restaurante: `_ensure_items_unchanged_after_stock` pasa a
  `_ensure_items_unchanged(order, items, reason)` y se aplica también cuando la orden ya tiene pagos guardados
  (mensaje «La orden ya fue cobrada…»). Front: `itemsLockedByPayment` en `canEditItems`, aviso «Ya se cobró $X…» en la
  lista (y sin el aviso duplicado de la cabecera). Cliente, notas y forma de pago siguen editables; cobrar al final una
  cuenta abierta (sin pago previo) sigue permitiendo corregir productos en el mismo guardado. Python y `ngc --noEmit`
  OK; sin navegador ni tests backend (Codex: orden con pago + cambio de cantidad → rechazo; solo cambio de forma de
  pago → OK; cuenta sin pago → corrige y cobra en un guardado). Puede requerir reiniciar el backend.

- 2026-11-01 (Claude, 10): detalle de orden. (1) El buscador «+ Agregar producto» salía vacío («No items found»):
  `ProductsService.getAll` sin `limit` devuelve el arreglo directo y `loadProducts` leía `message.data`. Ahora acepta
  ambos y filtra como Facturar (activos, sin insumos). (2) En órdenes aún corregibles para facturar (lista editable) ya
  no sale «No se pueden agregar productos…», que contradecía al buscador; la regla de `canAddItems` no cambia
  (`addItemsBlocker` privado, `addItemsBlockedReason` solo decide si se muestra). `ngc --noEmit` OK; sin navegador.

- 2026-11-01 (Claude, 9): lista de productos del detalle de orden como tabla de columnas alineadas (`.items-row`,
  CSS grid): Producto · Cantidad · Precio unit. · Total · Quitar, con encabezado desde tablet; en celular el producto va
  en una línea y cantidad/precio/total en la siguiente. Miniatura 36 px, filas más bajas, stepper compacto
  (`.stepper-sm`), precio unitario como columna (antes repetido en «c/u»), totales alineados a la derecha (máx. 20rem)
  desde tablet, aviso de inventario más corto. Solo HTML/CSS. `ngc --noEmit` OK; sin probar en navegador.

- 2026-11-01 (Claude, 8): Fase 1 del flujo de mesa. Antes Administrador/Gerente/Cajero solo tenían «Cobrar» en el POS de
  Caja, así que toda orden nacía con pago y no admitía «+ Agregar productos». Ahora, con mesa elegida,
  `pos-caja` muestra «Enviar a cocina» / «Abrir cuenta» (`openTableTab`, sin pagos) como acción principal y
  «Cobrar ahora» como secundaria; sin mesa no cambia nada. Refactor: `buildBaseOrderPayload` compartido con
  `buildOrderPayload`. Sin cambios de backend (`create_order_v2` ya acepta Nota Venta sin pagos). `ngc --noEmit` OK;
  sin probar en navegador. Próximas fases propuestas: precuenta y «Cobrar» desde la tarjeta de la mesa; anular
  producto con motivo y autorización; separar en pantalla estado de cocina y estado de la cuenta.

- 2026-11-01 (Claude, 7): «+ Agregar productos» en el detalle de orden. Si no se puede (pagos, subcuentas o orden
  cerrada) ahora se explica bajo la línea de datos (`addItemsBlockedReason`, mismas reglas que `add_order_items`), y si hay
  cambios sin guardar pide confirmar antes de ir al POS (se perderían). Refactor: `isActiveOrder` y `canCreateOrders`
  compartidos por `canAddItems` y `canForceClose`. `ngc --noEmit` OK; sin probar en navegador.
  El motivo con pagos ahora dice cuánto se cobró («ya se cobró $13.81»). Verificado en el sitio piloto (FRO-00998): el pago
  se registra en el mismo instante que la orden (cobro en el POS de Caja), por eso «Lista» no permite agregar.
  Pendiente de decisión: permitir agregar a una orden ya cobrada cobrando la diferencia (requiere backend y Caja).

- 2026-11-01 (Claude, 6): revisión del detalle de orden. Verificado por lectura: `stock_consumed` llega a la pantalla
  (`normalizeRestaurantOrder` conserva el resto de campos); el guardado con inventario consumido es compatible con el
  backend (reenvía fila, cantidad y precio sin cambios; solo cliente/notas/pagos cambian). Ajustes: campo tipado en
  `OrderDTO` y relleno inferior de la página con `ngClass` (evita choque `pb-4`/`pb-28`). `ngc --noEmit` OK; sin
  pruebas Angular existentes para esta pantalla y sin probar en navegador.

- 2026-11-01 (Claude, 5): pulido del detalle de orden (solo HTML/CSS). La barra de cambios ya no tapa los totales
  (la página reserva espacio mientras está visible); la tarjeta de productos se ajusta al contenido (sin hueco
  interno); el bloqueo por inventario es un aviso `notice-info` sobre la lista; el modificador se ajusta al texto y
  cantidad + «Precio $» van en una línea; «Ir a Mesas» y «Nueva orden» pasan a enlaces en la línea de datos; en
  «Cobrar» el formulario de pago es un `<details>` que se pliega cuando no se puede facturar (el aviso queda arriba).
  Compila con `ngc --noEmit`; sin probar en navegador. (El precio `5.5` y los toasts sobre el menú se
  resolvieron el 2026-11-09.)

- 2026-11-01 (Claude, 4): en el detalle de orden, con el inventario ya descontado el front dejaba editar
  cantidad/precio y el backend rechazaba al guardar («La orden ya consumio inventario…»). Backend Restaurante
  (`api/frontend.py`, `get_order_with_details`) ahora devuelve `stock_consumed` (campo aditivo, solo en el detalle) y el
  front (`itemsLockedByStock`, `canEditItems`) oculta stepper, precio, quitar y «Agregar producto», con un aviso que
  indica cancelar o cierre manual. Cliente, notas y pagos siguen editables. Python y `ngc --noEmit` OK; sin probar en
  navegador ni con tests backend (los hace Codex). Un backend sin el campo se comporta como antes.

- 2026-11-01 (Claude, 3): detalle de orden más automático. (1) Con un único pago, su monto sigue al total al
  cambiar cantidad, precio o productos (`onItemsEdited`), así que ya no sale «Faltan $X para cuadrar»; el aviso solo
  aparece con 2+ pagos que no cuadran y se quitó el de «los pagos cuadran». (2) El select de forma de pago salía
  vacío cuando la orden guardaba el método por descripción/código: `resolvePaymentMethodName` lo iguala con `name`
  (al cargar la orden y al llegar el catálogo). (3) Se quitó el texto «Los cambios pendientes se guardan
  automáticamente al facturar» (la barra inferior ya lo cubre). Compila con `ngc --noEmit`; sin probar en navegador.
  Sigue pendiente: sin ningún pago elegido, guardar productos exige elegir forma de pago (regla del backend).

- 2026-11-01 (Claude, 2): barra «cambios sin guardar» del detalle de orden. Antes decía solo «Cambios en productos o
  pagos sin guardar» y «Guardar cambios» fallaba con un toast si no había forma de pago (el backend
  `update_order_for_invoice` exige pagos que sumen el total incluso al guardar solo productos). Ahora la barra dice
  qué cambió (`pendingChangesSummary`: productos editados/agregados/quitados, forma de pago), la fila modificada se
  marca (`isItemChanged`, clase `.is-changed`) y muestra la razón cuando no se puede guardar (`saveBlockReason`:
  falta elegir forma de pago o el pago no cuadra) con el botón deshabilitado. `hasUnsavedInvoiceChanges` se refactorizó
  en `isItemChanged` / `pendingItemChanges` / `paymentsChanged` sin cambiar su resultado. Compila con `ngc --noEmit`;
  sin probar en navegador. Pendiente de decidir con backend: permitir guardar productos sin exigir pagos.

- 2026-11-01 (Claude): refinamiento visual del detalle de orden, sin cambiar el sistema de diseño ni la lógica
  (solo `order-detail-page.component.html/.css`). Columna de productos estirada con los totales al fondo; cantidad y
  precio agrupados bajo el nombre de cada producto; modificadores en `.item-note` (más legibles); stepper de progreso
  con pasos pendientes más visibles y etapa actual en negrita; en «Cobrar» el aviso «No se puede facturar…» va justo
  sobre «Facturar» y todo `.btn-main:disabled` se ve gris bloqueado; placeholder «Seleccionar forma de pago»; «Cambiar»
  cliente a la altura estándar de botones. Compila con `ngc --noEmit`; sin probar en navegador (pendiente revisar
  móvil, modo oscuro y orden con subcuentas). Sin pruebas nuevas: no cambia comportamiento.

- 2026-10-30: corregido consumo HTTP del catálogo de planes del Desk en Core (GET, antes POST implícito). Aplicación del plan sigue POST. Nueva prueba tests-e2e/desk-plans.spec.ts; suite de asistentes Desk 7 OK con APIs simuladas, sin código Angular modificado. No se aplicó ningún plan real ni hubo despliegue.

- 2026-10-29: limpieza de facturas/NC/guías de Pruebas solo en Desk Business, con vista previa, frase y controles de referencias, sin acceso desde Angular. Documentado en docs/MIGRACION_RESTAURANTE.md y guía backend docs/LIMPIEZA_PRUEBAS_DESK.md. Core 79 OK + Lite 251 OK; 6 pruebas navegador Desk OK. Sin cambios de código Angular ni repetir build/Karma, sin borrado real o despliegue.

- 2026-10-29 (Claude): al abrir «Cobrar pedido/venta» en el POS de Caja el foco va al campo «Efectivo recibido»
  (`abrirModalPago`, `cashReceivedInput`). Si la forma de pago inicial no es efectivo el campo no existe y no se enfoca
  nada. Compila con `ngc --noEmit`; sin probar en navegador.

- 2026-10-29 (Claude): POS sin imagen de producto. En lugar del cuadro «Sin imagen», el recuadro de la foto muestra el
  nombre del producto (negrita, hasta 3 líneas, `title` con el nombre completo) y se quita el nombre repetido de debajo;
  con foto no cambia. Tarjeta de Caja (general y retail, `pos-product-card.component.ts`) y de Mesero
  (`pos-mesero.component.html`). Compila con `ngc --noEmit`; sin probar en navegador ni con nombres muy largos/modo oscuro.
  El recuadro es un solo componente, `shared/components/product-thumb` (`app-product-thumb`), usado por las tres tarjetas.

- 2026-10-29: contrato de migración actualizado: se admiten históricos sin número de autorización con advertencia, estado declarado de origen y constancia de autorización no acreditada; no cambian las protecciones Migrado/solo lectura. Lite 238 OK, sin cambios de código Angular ni nueva ejecución de sus pruebas. Guía docs/MIGRACION_RESTAURANTE.md actualizada. No se importó el ZIP real ni se desplegó.

- 2026-10-29: migración administrativa movida exclusivamente al Desk: Business → Migración → Importar desde Restaurante, y lista FacturADA Legacy Import. Retiradas pantalla, ruta, enlace y pruebas de carga Angular. Conservadas marcas/bloqueos de históricos. API exige System Manager/Administrator y administrador del negocio. Diagnóstico descargable, identificación recuperada del nombre Legacy solo cuando falta y coincide exactamente, duplicados explícitos; autorización solo recuperada desde XML autorizado local coincidente. No se inventan datos ni se fusionan personas. Lite 234 OK, asistente Desk 3 pruebas de navegador OK, Angular 479 OK/25 fallas heredadas (504); fixture de Company corregido. Build sin optimización OK. Guía docs/MIGRACION_RESTAURANTE.md y reporte PRUEBAS_MIGRACION_DESK_2026-10-29.md. Pendiente publicación/cache destino y validación del ZIP real; no se importó empresa real ni se desplegó producción.

- 2026-10-28 (Claude, 8): dos pendientes cerrados. (1) Sin cocina habilitada ya no sale «Enviar a cocina»: en
  Órdenes en vivo (tarjeta y tabla, `kitchenEnabled`) el pedido nuevo muestra «Imprimir comanda» y «Ver y cobrar»,
  y el detalle de la orden no ofrece «Iniciar preparación»; las órdenes se cierran al cobrarse (`_is_served`).
  (2) El mesero puro (`CompanyCapabilitiesService.isWaiterOnly`: crea órdenes, sin `billing.create` ni
  `restaurant.manage`) ve en «Lista Órdenes» solo sus órdenes de hoy (`get_all_orders(mine=1)`, chip «Solo tus
  órdenes de hoy»). El plano de Mesas sigue cargando todas para mostrar la ocupación. Es un filtro de pantalla, no
  una restricción de seguridad: la API sigue permitiendo leer todas con `restaurant.orders.read`.
  Compila con `ngc --noEmit`; backend verificado con script temporal (59 OK). Sin probar en navegador.

- 2026-10-28 (Claude, 7): «Agregar productos» a una orden abierta (el cliente pidió algo más). Detalle de
  la orden → «+ Agregar productos» (con `restaurant.orders.create`, orden Ingresada/Preparación/Lista, sin
  factura, pagos ni subcuentas) abre el POS en modo agregar (`/dashboard/pos?agregar=<orden>`, usa el POS de
  mesero con cualquier rol): sin mesa ni alias, botón «Agregar a la orden». `OrdersService.addItems` →
  `add_order_items`. Cocina ve lo nuevo como Pendiente con la marca «Agregado» y suena un aviso; Caja recibe
  «Pedido ampliado · Mesa 5 · +2 productos» con «Imprimir comanda adicional» (o impresión automática con
  `PrintService.getComandaAdicional`, solo el último lote). Quien agrega no recibe el aviso de su propio
  cambio; si tiene `billing.create` el toast de éxito ofrece imprimir la comanda adicional. Compila con
  `ngc --noEmit`; sin probar en navegador.
  Pendiente: quitar o cambiar lo ya enviado a cocina (se usa cancelar/cierre manual); editar una cantidad ya
  agregada; probar con mesero + cajero + cocina a la vez.

- 2026-10-28 (Claude, 6): el mesero no veía los pedidos sin mesa. Causa: «Lista Órdenes» exigía
  `restaurant.orders.read` **y** `update` y el Mesero solo tiene `read`/`create`, así que el menú no
  aparecía, y el plano de Mesas solo muestra órdenes ligadas a una mesa. Arreglo: el menú se muestra con
  `update` o `create` (`anyPermissionKeys` en `menu.ts`; Cocina sigue oculta por `hideForRoles`) y Mesas
  tiene la sección «Pedidos sin mesa» (para llevar/domicilio, activos, con estado, mesero y tiempo; en
  vivo; sin importe para el mesero). Compila con `ngc --noEmit`; sin probar en navegador.

- 2026-10-28 (Claude, 5): cierre administrativo de órdenes. Detalle de la orden → menú «⋯» →
  «Cerrar manualmente…» (solo con `restaurant.orders.force_close`: Administrador y Gerente), sobre
  órdenes Ingresada/Preparación/Lista. Diálogo `shared/components/force-close-dialog` con motivo
  obligatorio (se fue sin pagar, cobrada fuera del sistema, duplicado/prueba, otro con detalle);
  `OrdersService.forceClose`. La orden queda Cerrada, la mesa Libre, sin factura ni devolución de stock;
  si no estaba cobrada se marca «Cierre manual» y no cuenta como venta en el panel. Detalle con
  chip «Cierre manual» y motivo. El cierre normal de Caja («Cerrar orden» = servida, se factura
  después) no cambió. Compila con `ngc --noEmit`; sin probar en navegador.
  Pendiente: acceso desde Órdenes en vivo (hoy solo desde el detalle); listar/filtrar cierres manuales
  en un reporte; las subcuentas sin facturar de una orden cerrada manualmente quedan como están.

- 2026-10-28 (Claude, 4): aviso de pedido nuevo para Caja. `NewOrderAlertService`
  (`services/new-order-alert.service.ts`, iniciado por el layout): al llegar `order.created` de otra
  persona (mesero) suena un aviso de tres tonos, sale un toast «Nuevo pedido · Mesa 5» con mesero y
  cantidad de productos y un botón «Imprimir comanda» (30 s), y la pestaña muestra «(n) Nuevo pedido»
  si no se está mirando. Solo para quien cobra (`billing.create`) con `orders` y
  `restaurant.orders.read`; Mesero y Cocina no lo reciben; lo creado por el propio usuario no avisa.
  `PrintService.openComanda` abre la comanda lista para imprimir. En «Órdenes en vivo» (Caja) las
  tarjetas «Nuevas» tienen «Imprimir comanda» junto a «Enviar a cocina» (tarjeta y tabla).
  Backend Restaurante: `serialize_order` ahora trae `table_name` y `waiter_name` (reiniciar workers).
  Compila con `ngc --noEmit`; Restaurante 59 OK. Sin probar en navegador ni con dos usuarios.
  La impresión automática por Chrome `--kiosk-printing` se reemplazó el 2026-11-09 por QZ Tray (ver arriba).

- 2026-10-28 (Claude, 3): planes por módulos (el trabajo está en Core, ver su ESTADO). El front no
  cambió: ya oculta Mesas (`tables`) y Cocina (`kitchen`) por `featureKey` y el POS Mesero no exige
  mesa sin `tables`. Un restaurante pequeño se configura aplicando un plan en el Desk
  (Suscripción → «Aplicar plan»). Pendiente: probarlo en pantalla (RESTO_BASICO: sin mesas ni cocina;
  revisar POS, Lista de órdenes y cobro desde Caja sin la pantalla de cocina).

- 2026-10-28 (Claude, 2): «Ajustar stock» sale de la ficha del producto. La edición ya no crea
  movimientos; la ficha muestra «Cambiar la cantidad» con el botón «Ajustar en Inventario →»
  (`irAjustarStock`) que navega a `/dashboard/inventory?adjust=<producto>`; Inventario abre el
  movimiento con ese producto elegido y limpia la URL (`openPendingAdjust`). Si el inventario se
  acaba de activar en la misma edición, avisa que primero se guarde. Se conserva «Stock
  inicial» al crear (Entrada tras crear; Por Bodega usa la elegida/predeterminada). También:
  la unidad «Unidad» de Lite ahora se muestra como «und» y una unidad no listada (kg…) ya no
  deja el selector en blanco. Reemplaza la nota anterior del ajuste dentro de la ficha. Suite:
  503 pruebas, mismas 26 heredadas; se retiró la prueba heredada del ajuste en la ficha.

- 2026-10-28 (Claude): «Ajustar stock» (editar) y «Stock inicial» (crear) del formulario de
  producto no hacían nada en negocios no-Lite: `ProductsService.toLiteProductPayload` descarta
  `stock_actual`/`stock_ajuste`/`stock_inicial` porque el saldo solo cambia por movimientos, y el
  componente nunca los creaba. Ahora `ProductsComponent` registra el movimiento tras guardar el
  producto: «dejar en N» = Ajuste (acepta 0), «sumar/restar» = Entrada/Salida, stock inicial =
  Entrada; en Por Bodega usa la bodega elegida en Inventario o la predeterminada. Si el
  movimiento falla, el producto queda guardado y se avisa el motivo. Modo Lite sin cambios
  (sigue mandando a Inventario). 10 pruebas nuevas; suite 501 con las mismas 26 heredadas.
  No probado en el navegador contra datos reales (alteraría stock).

- 2026-10-27 (Claude, 9): bodegas según el tipo de negocio. `CompanyCapabilitiesService`:
  `isRestaurantBusiness` y `warehouseUiVisible` (restaurante en inventario Simple no ve
  bodegas; con Por Bodega o en comercio sí). Se oculta «Bodegas y modo» + «Modo: Simple» en
  la navegación de Inventario y «Bodegas» en el menú lateral (`hideUnlessWarehouseUi`). Insumos y
  Recetas: selector `app-kitchen-warehouse-picker` (solo en Por Bodega) y, solo para
  administradores en Simple, un enlace discreto «Activa el manejo por bodegas» (texto: «¿Tienes más de un local, o una cocina central que abastece a otros locales?»; ajustado tras revisar cómo lo usan los restaurantes). La pantalla
  `/settings/lite/warehouses` sigue accesible por URL y desde ese enlace. 11 pruebas nuevas;
  suite 491 con las mismas 26 heredadas. El spec de navegación de Codex ahora simula
  `warehouseUiVisible`.

- 2026-10-27 (Claude, 8): variantes según el tipo de negocio. Restaurante (`restaurant` activo
  y POS no retail) habla de «opciones»: formulario de producto, lista, ejemplo «Jugo natural →
  Mora, Naranja», atributo inicial «Sabor» y stock propio apagado con aviso hacia Recetas.
  Boutique/retail conserva «variantes», Color/Talla y stock activado. Tarjetas del POS Caja y
  Mesero dicen «opciones» en restaurante. Textos en `VariantCopy` de `products.component.ts`.
  Los fixtures de `products.behavior.spec.ts` (Codex) ahora representan un comercio sin
  `restaurant`; 6 pruebas nuevas cubren ambos lenguajes. Suite: 482 pruebas, mismas 26 heredadas.
  Pendiente: el selector de variantes del POS usa los atributos tal cual vienen.

- 2026-10-27 (Claude, 7): simplificación de Insumos y Recetas tras revisarlas en pantalla
  (Playwright con las librerías de `~/.cache/facturada-test-libs`). Insumos: una sola barra
  «Todos / Por reponer / Agotados» + búsqueda; filas con «+ Compra» y «Editar» (contar y
  «se dañó» van dentro de Compra); unidades planas (kg, g, lb, lt, ml, und). Recetas: pestañas
  «Con / Sin receta / Por agotarse»; el editor muestra por línea insumo + cantidad + «el cliente
  puede pedirlo sin»; la merma sigue en datos/backend pero ya no se edita en pantalla. En el
  POS, «Quitar del plato» va antes de las notas genéricas. Suite del front: 476 pruebas, las
  mismas 26 fallas heredadas.

- 2026-10-27 (Claude, 6): pruebas de recetas a pedido del usuario (coordinadas con las de
  Codex, que ya cubrían servicio, utilidades de porciones, Recetas y navegación). Nuevas en el
  front: `ingredients.component.spec.ts` (alta, «guardar y otro», movimientos, desactivar,
  permisos, bodega), `pos/services/cart.service.spec.ts` (líneas con insumos quitados, límite
  por porciones), `pos/ui/line-note-editor.component.spec.ts` («Sin X»),
  `recipes.preview.spec.ts` (porciones con decimales). Suite completa: 476 pruebas, 450
  aprobadas y 26 fallidas, todas de la lista heredada («should create»). Sin regresiones.

- 2026-10-27 (Claude, 5): pantallas «Insumos» y «Recetas» (Inventario → pestañas nuevas, solo
  con `restaurant` + `inventory`), sin commit y sin probar en navegador (compila con
  `ngc --noEmit`). Rutas `/dashboard/inventory/ingredients` y `/recipes`
  (`pages/kitchen-supplies/`, `KitchenSuppliesService`). Insumos: resumen filtrable
  (disponibles / por reponer / agotados), alta rápida con «Guardar y otro», compra / salida /
  conteo con vista previa del stock resultante, desactivar. Recetas: con / sin receta / pocas
  porciones, editor con porciones disponibles en vivo e insumo limitante, opciones «sin» y
  merma plegadas por línea, quitar receta. Guía de primer uso, estados de carga/error/vacío,
  tarjetas en móvil. El formulario de producto enlaza a estas pantallas. Arreglado antes:
  `TaxesService` ya no usa `/resource/taxes` (daba «Sin permiso para DocType» en restaurante).
  Para Codex: ambas pantallas (alta, compra, conteo, salida mayor al stock, editor de receta,
  plato con stock propio, sin insumos, modo Por Bodega sin bodega, permisos).

- 2026-10-27 (Claude, 4): recetas fase 2, sin commit y sin probar en navegador (compila con
  `ngc --noEmit`). Editor de receta: «El cliente puede pedirlo sin» y «Merma %» por insumo.
  El editor de nota de cocina del POS (Mesero y Caja) muestra chips «Sin <insumo>» para los
  insumos quitables; el carrito guarda `removed_ingredients` (separa líneas con distintos
  quitados) y `create_order_v2` los recibe por línea. Quitar la nota limpia los quitados.
  Para Codex: chips «Sin X», líneas separadas por quitados, payload de la orden.

- 2026-10-27 (Codex): pruebas ejecutadas sobre el estado actual. Backend del sitio
  exclusivo facturada_core_simple_test migrado: 292 aprobadas (75 Core, 144 Lite,
  43 Restaurante, 30 API). Nueve pruebas nuevas de recetas con stock/cancelación/
  deduplicación/aislamiento y cinco Angular de recetas y terminal ocupada. Front:
  400 aprobadas de 426, con las 26 fallas heredadas. Mock de caja actualizado.
  Build sin optimización aprobado; normal bloqueado por DNS de Google Fonts.
  PWA validada solo en artefactos estáticos, no en móvil; sin E2E ni despliegues.
  Detalle y límites: PRUEBAS_CODEX_2026-10-27.md. Implementación del usuario intacta.

- 2026-10-27 (Claude, 3): recetas e insumos para restaurante (fase 1), sin commit y sin probar en
  navegador (compila con `ngc --noEmit`). Formulario de producto: switch «Es insumo» y editor de
  «Receta por porción» (insumo + cantidad, con porciones disponibles) solo con features
  `restaurant` + `inventory`; badges «Insumo»/«Receta · n» en la lista. POS Mesero/Caja y
  Facturación ocultan insumos. `ProductsService.getRecipe`. Para Codex: alta/edición de insumo
  y de plato con receta, quitar receta, insumos ocultos en POS, payload `is_ingredient`/`recipe`.

- 2026-10-27 (Claude, 2): mejoras posteriores a la PWA, todo sin commit y sin probar en
  navegador (solo compilan con `ngc --noEmit`).
  - Instalación: botón «Instalar app» en el menú de perfil y en el login (`PwaService`:
    `canShowInstall`, `install()`); en iOS muestra los pasos de Safari. Accesos directos
    del manifest (Mesas, Órdenes, Cocina, POS).
  - Actualización: además del aviso, se aplica sola al llegar a una pantalla segura
    (`SAFE_UPDATE_ROUTES`: /auth, dashboard, mesas, lista de órdenes) y solo con el carrito
    vacío; nunca en POS, detalle de orden ni Cocina. Pendiente a futuro: modal obligatorio
    solo si el backend declara una versión mínima incompatible.
  - Cocina (KDS): pantalla encendida con `WakeLockService`; pestaña «Entregadas hoy»
    (solo lectura, sin precios, consulta `get_kitchen_delivered_orders` (backend Restaurante, sin precios), máx. 100). Menú del rol
    Cocina sin «Lista Órdenes» ni «Mesas» (`hideForRoles`); la ruta `/dashboard/orders`
    ahora bloqueada para Cocina con `deniedPrimaryRoles` en el guard (rol de negocio) y su
    ruta inicial es `/dashboard/orders-realtime`; `/dashboard/orders`, `orders/:id` y `tables`
    quedan denegadas. Pendiente: `get_kitchen_orders` aún devuelve precios (el front los oculta).
  - Mesero: sin campo de escáner ni refocus en el POS (abría el teclado en tablet); el POS
    de Caja lo conserva. Al crear la orden con mesas habilitadas vuelve a Mesas. Botón «←
    Mesas» en el POS y «Mesas»/«Nueva orden» en el detalle de orden; «Orden sin mesa» en
    Mesas abre el POS con `sin_mesa=1` (pos-shell no redirige). `goBack()` del detalle iba a
    `/orders` (no existe), ahora `/dashboard/orders`.
  - Mesas: mesas con «Listo» primero y filtro «Listas»; el mesero no ve «Cuentas abiertas $»
    ni «Inactivas».
  - Para Codex: `PwaService` (instalación, actualización en pantalla segura/carrito),
    `WakeLockService`, pestaña «Entregadas hoy», `hideForRoles` (Cocina sola vs Cocina +
    otro rol), orden y filtro de Mesas, vista de mesero en Mesas, `sin_mesa`, navegación a
    Mesas tras crear la orden, botón «← Mesas» del POS.
  - Pendiente: impresión desde celular/tablet (idea: Network Printer Settings de Frappe +
    CUPS + endpoint propio; depende de si el servidor está en el mismo local o en la nube y
    de las impresoras); fase 2 de Cocina (guardar quién preparó cada orden y mostrar «Mi
    producción»); nginx sin caché para `ngsw.json`.

- 2026-10-27 (Claude): PWA instalable, ya desplegada en producción (commit a `main`).
  - Manifest `src/manifest.webmanifest` (scope/start_url `/portal/`, standalone, colores
    `#1B1F3A`), service worker de Angular (`ngsw-config.json`, `provideServiceWorker` solo en
    producción, registro a los 30 s). Solo cachea el shell y los assets; no hay `dataGroups`,
    así que ninguna llamada a la API se cachea. Sin modo offline real.
  - `src/app/core/services/pwa.service.ts`: toasts de sin conexión/restablecida y de nueva
    versión con botón Actualizar; consulta versión nueva cada hora y al volver a la pestaña.
  - Iconos de `src/assets/pwa/` (192, 512, apple-touch 180) tomados del paquete de marca;
    el maskable 512 lo generé yo (símbolo al 80 % sobre fondo azul tinta). `favicon.ico`
    reemplazado por el de marca. Paquete de marca completo en `brand/FacturADA-marca/`
    (fuera de `src` para que no entre al build).
  - Comprobado por el usuario: la app se instala en Chrome de escritorio con el icono y
    el color correctos. Sin Lighthouse, sin probar en Android/iOS.
  - Para Codex: pruebas de `PwaService` (toasts online/offline, `VERSION_READY`, chequeo
    periódico sin red); revisar el build de producción con `ngsw.json`.
  - Pendiente: confirmar que nginx sirve `ngsw-worker.js`, `ngsw.json` y
    `manifest.webmanifest` sin caché; comprobar el aviso de actualización en el próximo
    deploy; probar instalación en Android/iOS (desinstalar y reinstalar si ya estaba
    instalada, por el icono); correr Lighthouse. Cambio de `package-lock.json` por
    `@angular/service-worker` aún sin revisar a fondo.

- 2026-10-26 (Claude, 6): reporte «Cobros de restaurante» corregido en backend (ver ESTADO de
  Restaurante) y textos de `frappe-report-definitions.ts` ajustados (fecha de cobro, incluye
  subcuentas y órdenes abiertas ya pagadas). Sin probar en navegador.

- 2026-10-26 (Claude, 5): revisión de `orders-realtime`. Eventos en vivo: la deduplicación
  ya no descarta cambios sucesivos de una orden (firma con `modified`); el merge conserva
  mesa y datos del cliente; `isInvoiced` usa `sri.invoice`. Caja sin socket consulta cada
  10 s (antes solo Cocina). «Ventas hoy» excluye canceladas. Las pestañas de Caja ya
  responden al clic (faltaba `trackBy`: se recreaban los botones entre pointerdown y click).
  Caja aplica la respuesta del servidor en vez de cambiar el estado antes de tiempo.
  «Deshacer» de Cocina restaura el estado de cada ítem (`item_statuses` en
  `update_kitchen_order_status`). Mesero ya no ve la pestaña Cocina. Quitado código
  muerto (`refreshOne`, `refetchTrigger`). Sin probar en navegador. Para Codex: dedupe con
  `modified`, merge de mesa/cliente, `isInvoiced`, `totalSales`, polling de Caja, clic en
  pestañas, deshacer con ítems en estados distintos (endpoint con `item_statuses`).
  Rol de Cocina/Caja: manda `businessRole` (coincidencia exacta; los roles Frappe solo si no hay
  rol de negocio) y las acciones de estado exigen `restaurant.orders.update`/`manage`, no
  «no ser Mesero». Para Codex: Usuario/Facturación sin botones de estado.
  Pendiente: decidir si una orden Lista sin cobrar se cierra desde Caja; «Ventas hoy» limitado
  a 80 órdenes del día; dividir el componente; reiniciar workers.

- 2026-10-26 (Claude, 4): Cocina usa `update_kitchen_order_status` (una sola operación por
  pedido) en lugar de una petición por ítem; un fallo a mitad ya no deja ítems en
  estados distintos. Deshacer reutiliza el mismo endpoint. Para Codex: pruebas del
  endpoint (ítems entregados/cancelados no cambian, estado inválido, sin ítems activos).

- 2026-10-26 (Claude, 3): Gestión de cajas rediseñada. Filas desplegables: aperturas
  con terminal por nombre, duración y, si siguen abiertas, cobros por forma de pago,
  retiros y efectivo esperado; cierres con contado vs sistema por forma de pago (el
  efectivo se compara contra fondo + ventas − retiros). «Diferencia acumulada» ya no
  queda en $0 (la clave del resumen no coincidía). El rango de fechas ya se consulta
  en el backend (hasta 500 registros por tipo); usuario y estado filtran en el front.
  Para Codex: totales del turno abierto, desglose del cierre, diferencia acumulada.

- 2026-10-26 (Claude, 2): Cocina, Usuarios, dashboard y subcuentas. Sin pruebas propias.
  - Cocina: rol y acceso salen del contexto ya cargado (antes una llamada fallida
    dejaba al usuario Cocina en la vista de Caja con totales).
  - Usuarios: el Gerente no ve Editar/Quitar acceso en filas Administrador/Gerente
    (`canChange`); el backend lo valida y exige conservar un Administrador activo.
    El catálogo de roles ya trae `label` y `description` (Usuario = solo consulta).
  - Dashboard: el rol sin panel (Usuario) muestra accesos del menú en vez de un
    callejón sin salida; la alerta de stock Retail también la ven Admin/Gerente.
    Limitación: con Restaurante + POS genérico las cifras cuentan solo órdenes.
  - Subcuenta: diálogo reorganizado (más ancho, cabecera compacta, paneles de
    productos desde `lg`, pagos y resumen lado a lado, total en el pie).
  - Para Codex: `canChange`, `resolveDashboardLayout` por rol/negocio, accesos del
    rol sin panel, acceso a Cocina sin llamada extra. Revisar el diálogo en móvil.

- 2026-10-26 (Claude): caja, menú y Cocina. Sin pruebas propias; pendientes para Codex abajo.
  - Caja: `CajaAbiertaGuard` obliga a abrir caja solo al Cajero; Administrador/Gerente
    reciben un aviso con botón «Abrir caja» y pasan; Mesero y otros roles no se validan.
    Manda el rol de negocio sobre los roles Frappe. Permisos de caja en una sola
    constante `CASH_OPERATOR_PERMISSIONS` (`restaurant.cash.manage`, `restaurant.manage`);
    `billing.*` ya no da acceso a caja (Facturación recibía 403).
  - Apertura: aviso y botón bloqueado si otro usuario tiene abierta la terminal
    (endpoint nuevo `get_terminal_cash_holder`). Una terminal, un turno a la vez.
  - Menú: quitados duplicados (Órdenes en vivo, POS/POS Restaurante vía
    `hideWhenPermission`), retirado el console.log de permisos, Mesas en accesos
    rápidos del Mesero.
  - Cocina (KDS): franja para activar el sonido (el navegador exige un gesto), modo
    texto grande por dispositivo, «Deshacer» 8 s al empezar/terminar. Entregado no
    se deshace (el backend puede cerrar la orden).
  - Para Codex: pruebas del guard (3 modos), filtrado del menú por rol, bloqueo por
    terminal ocupada, deshacer/audio/modo grande del KDS. Backend: apertura en
    terminal ocupada y `get_terminal_cash_holder`.
  - Pendiente: reiniciar workers del bench; probar a mano los flujos de caja y KDS.
    Dividir `orders-realtime` (905 líneas) en Caja y Cocina; usar `ui_capabilities`
    en vez de detectar rol/permisos a mano en Cocina.

- 2026-10-26: validacion segun TESTING_CODEX.md. Backend del sitio exclusivo
  facturada_core_simple_test migrado: 282 pruebas aprobadas entre Core/Lite/
  Restaurante/API. Agregadas 53 pruebas Angular y dos regresiones Jinja; fixtures
  de importacion, facturacion y POS actualizados sin cambiar logica de produccion.
  Front completo: 395 aprobadas de 421; quedan las 26 fallas heredadas de plantilla.
  Build sin optimizacion aprobado; build normal bloqueado por DNS de Google Fonts
  y Prettier por incompatibilidad ESM existente. E2E revisados, no ejecutados.
  Detalle y comandos en PRUEBAS_CODEX_2026-10-26.md; sin commits ni despliegues.

- Dashboard: período mensual en una barra compacta con nombre, fechas y marca «Mes actual»; mes/año y flechas agrupados en una fila, con vuelta al mes actual para períodos históricos. Adaptación móvil comprobada visualmente con los estilos reales y tema oscuro, sin desbordamiento. Al cargar otro mes oculta las cifras anteriores; la selección solo afecta comprobantes, no caja, actividad reciente ni consumo del plan, cuya tarjeta lo aclara. Once pruebas Chromium aprobadas (selectores, bisiesto, límites y respuestas atrasadas); compilación sin optimización aprobada, con aviso de tamaño del bundle. No cambia los filtros de estado/tipo/ambiente del endpoint de métricas; esa revisión sigue pendiente.
- 2026-10-20: configuración de firma muestra fecha y hora de vigencia en Ecuador continental. El aviso de firma aún no vigente indica cuándo empieza, y el texto de contraseña aclara su almacenamiento cifrado en el servidor. Core unifica la validación de estas fechas en UTC.
- Corregida mezcla de NC en la lista Facturas: Lite filtra por Factura antes de
  contar/paginar; Angular descarta NC conocidas de respuestas antiguas. Enlaces
  antiguos de factura que apuntan a NC redirigen a su detalle correcto, con enlace
  visible a la factura original. La NC conserva Autorizada; la compensación se
  muestra en la factura. Build y 28 pruebas Angular/6 backend aprobados.

- 2026-10-18: lista y detalle distinguen anulación documental y compensación total
  mediante NC autorizadas. Indicador rojo, filas diferenciadas en móvil/escritorio,
  aviso en detalle y enlaces a las NC; se conservan consultas/descargas históricas.
  Una NC pendiente o parcial no se presenta como anulación completa. Lite expone
  el resumen de NC y amplía el filtro Anulada sin cambiar el estado fiscal original.
  Publicar Angular y Lite juntos para obtener el resumen y sus enlaces.
  Validado: build de producción, 19 pruebas Angular en Chromium y cinco pruebas
  backend; filtro y detalle comprobados con MariaDB y transacción revertida.

- Creado `ESTADO.md` con el formato acordado; se actualizará al cierre de cada sesión cuando se solicite.
- Revisadas las instrucciones de `AGENTS.md` y `CLAUDE.md`, el estado de Git y las diferencias locales.
- Cambios existentes observados, todavía sin commit y sin validación funcional registrada en esta conversación:
  - `src/environments/environment.ts`: `URL` vacía y `apiUrl: '/api'` para usar rutas relativas; configuración anterior conservada en comentarios.
  - `src/proxy.conf.json`: API dirigida a `127.0.0.1:8002` y Socket.IO a `127.0.0.1:9000`, con `changeOrigin: true`.
  - `src/proxy.conf_local.json`: archivo nuevo con la configuración alternativa hacia el backend en la red local; todavía sin seguimiento en Git.
  - `package.json`: agregada la dependencia `@tailwindcss/oxide-linux-x64-gnu`; `package-lock.json` también presenta cambios.
  - `README.md`: agregado un comando para iniciar Angular en el puerto 4200 y escuchar en todas las interfaces.

## Problemas o Bugs Pendientes

- `npm run lint` muestra 19 avisos heredados (ver 2026-11-09); corregirlos cuando se toque cada archivo.
- Falta validar la conexión con Frappe, las cookies de sesión y Socket.IO tras los cambios de proxy y entorno.
- Revisar el impacto de la dependencia específica de Linux y los cambios amplios en `package-lock.json` sobre instalación y compilación en otros entornos.
- No se ejecutaron build, pruebas unitarias ni E2E en esta sesión de documentación. No hay historial conversacional previo disponible para atribuir otros trabajos o confirmar su resultado.

## Siguientes Pasos (To-Do)

### Mejoras futuras: comandas de cocina (2026-11-09)

- Propuestas sin decidir: comanda impresa de **anulación** («ANULADO: 1 x … · Mesa 4 · motivo») y **recuperar
  comandas perdidas** (al volver la conexión o prender el equipo, imprimir las de hoy que no salieron).

### Retomar aquí: flujo de restaurante (sesión 2026-11-01, Claude)

Hecho y sin probar en navegador: refinamiento del detalle de orden, barra de cambios, bloqueo por inventario
(`stock_consumed`), motivo de «no se pueden agregar productos», «Enviar a cocina / Abrir cuenta» sin cobro en el POS
de Caja con mesa (Fase 1), lista de productos en columnas. Falta que el usuario revise la lista nueva en el navegador
(nombre largo, celular, modo oscuro, modo editable como Administrador).

**Siguiente tarea acordada (propuesta, falta el «sí» del usuario para implementar):** corregir una orden **Ingresada**
antes de que la cocina empiece.
- Hoy no se puede: el inventario se descuenta al crear la orden y desde ahí el backend bloquea productos/cantidades/
  precios; además el único guardado (`update_order_for_invoice`) exige forma de pago, y una orden con pago ya no admite
  cambios (círculo).
- Diseño: endpoint nuevo en Restaurante, solo productos (sin pagos). Permitido si la orden está Ingresada, todos los
  renglones en `kitchen_status` «Pendiente», sin pagos, factura ni subcuentas. En una sola transacción:
  `cancel_order_stock_movements` → reemplazar renglones → `create_order_stock_movements` (rechaza si no hay stock).
  Publicar `order.updated` para que cocina se actualice y Caja reciba «Pedido modificado» con «Reimprimir comanda».
- Front: en Ingresada vuelven cantidad, precio (Gerente/Administrador), quitar y agregar producto; «Guardar cambios»
  sin exigir pago. En Preparación/Lista sigue el aviso actual.
- Actualizar la regla en `CLAUDE.md` («Cliente en el detalle de la orden» / inventario consumido) y pedir pruebas a
  Codex: receta, falta de stock, plato ya iniciado, orden con pago.

**Menú digital (pendiente):** modo «desde el catálogo» (categorías, precios con IVA, «Agotado» automático), QR por
mesa para pedir desde la mesa, limpiar las copias huérfanas de las fotos de productos de Lite.

**Fases siguientes del flujo de mesa (propuestas):**
- Fase 2: «Imprimir precuenta» en el detalle y en Mesas; «Cobrar» claro desde la tarjeta de la mesa y para nota de
  venta sin factura (hoy: chip de pago → «Guardar cambios» → «Cerrar orden», poco obvio).
- Fase 3: hecha el 2026-11-07 (ver «Últimos cambios»). Queda: anular en una orden ya cobrada (devolver dinero en
  Caja), PIN de supervisor para que el cajero pida la autorización sin cambiar de sesión, reporte de anulaciones.
- Riesgo del buscador de la tarjeta (editaba por `update_order_for_invoice` sin cocina ni stock): resuelto el
  2026-11-08, el detalle ya no edita productos.
- Otros: permitir agregar a una orden ya cobrada cobrando la diferencia (decidido no hacerlo por ahora).

- Confirmar qué configuración de backend se usará para la próxima validación: localhost o red local.
- Revisar las diferencias de dependencias y lockfile antes de consolidarlas.
- Ejecutar `npm run build` y validar manualmente login, selección de empresa y actualizaciones en tiempo real contra el backend elegido.
- Actualizar este archivo al cierre de la próxima sesión con resultados comprobados y pendientes vigentes.

Recordatorio operativo: un push a `main` despliega directamente a producción, sin staging intermedio.

## 2026-11-01 — Cliente en detalle de orden
- Detalle de orden: «Cambiar» cliente reemplaza el ng-select por `app-pos-customer-picker` (búsqueda en servidor + crear cliente).
- Backend restaurante: `update_order_for_invoice` ya no rechaza órdenes con inventario consumido si productos/cantidades/precios no cambian (antes: «No se puede actualizar una orden que ya consumio inventario»).
- Pendiente (Codex): pruebas del front y del endpoint; `tsc` del front compila sin errores, sin probar en navegador.
- 2026-11-01 (2): cliente se guarda al elegirlo (endpoint nuevo `update_order_customer`); tarjeta de cliente rediseñada; chips de pago rápido; «Facturar» autoguarda cambios pendientes. Compila (`ng build` dev); sin probar en navegador. Pruebas pendientes para Codex.
