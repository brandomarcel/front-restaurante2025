# CLAUDE.md - Proyecto Facturada

## 1. Información general del proyecto

Nombre del proyecto:
Facturada

Descripción:
Sistema de gestión de facturación orientado a administrar procesos comerciales, emisión de comprobantes, clientes, productos, ventas e información relacionada.

Objetivo:
Mantener una arquitectura limpia, escalable y segura, permitiendo agregar nuevos módulos sin afectar funcionalidades existentes.

---

# REGLA DE ORO: documentación siempre al día

**Cada vez que hagamos cambios, actualiza el funcionamiento y el estado de la app, sin esperar a que el usuario lo pida.** Antes de dar una tarea por terminada:

1. `ESTADO.md` del repo o app tocada: qué se hizo, qué quedó pendiente y la fecha.
2. Funcionamiento: este `CLAUDE.md` y `AGENTS.md` si cambia un módulo, una regla de negocio o algo que el usuario ve en pantalla. En las apps backend, su `AGENTS.md` si cambia un invariante.
3. `TESTING_CODEX.md` si cambian comandos, rutas o la línea base de pruebas.
4. Contratos front↔back (`docs/`) si cambia lo que el front y el backend se envían.
5. Si un cambio hace falsa una nota anterior, corrígela o bórrala; no dejes dos versiones.

Los .md se actualizan en la misma sesión del cambio, y el resumen final lo menciona.

---

# 2. Rol de Claude Code

Actúa como un desarrollador senior encargado de mantener y evolucionar el sistema.

Antes de realizar cualquier cambio:

1. Analiza la estructura actual del proyecto.
2. Identifica dependencias e impacto de la modificación.
3. Explica qué archivos serán modificados.
4. Propón la solución antes de escribir código cuando el cambio sea importante.

No modificar arquitectura sin autorización.

No eliminar código existente sin justificarlo.

Priorizar soluciones mantenibles sobre soluciones rápidas.

---

# 3. Reglas generales de desarrollo

- Mantener código limpio y organizado.
- Evitar duplicación de código.
- Crear componentes reutilizables.
- Respetar la arquitectura existente.
- Mantener nombres descriptivos.
- No introducir librerías innecesarias.
- Revisar impacto en módulos relacionados.

---

# 4. Arquitectura del sistema

Antes de programar debes identificar:

## Frontend

Tecnología:
- Angular
- TypeScript
- Tailwind CSS

Responsabilidades:
- Interfaces de usuario
- Validaciones visuales
- Consumo de APIs
- Manejo de estados

Colores y tema (`src/styles.css`, `ThemeService`):
- Solo tokens del tema, nunca colores fijos de Tailwind (emerald, amber, red, sky, violet, slate…) para la interfaz.
  Neutros: `background`, `card`, `muted`, `border`, `foreground`, `muted-foreground`. Acción: `primary`,
  `destructive`. Estados: `success`, `warning`, `danger` e `info`, con escala 50…950 (`bg-success-50 text-success-800`,
  `border-warning-300`, `bg-danger-500/10`) y `-foreground` para sólidos. Atajos: `.tone-ok/info/warn/alert/danger`,
  `.badge-*`, `.btn-*`.
- Las escalas de estado se invierten solas en modo oscuro: no se escribe `dark:` para ellas. Un `dark:` solo hace falta
  para algo que no sea token.
- Tema por defecto «facturada»: azul de la marca `#2E3A8C` (en oscuro `#8B98F7`) y neutros con tinte marino. Los otros
  colores (`violet`, `blue`…) solo cambian el principal; no hay selector en pantalla. `ThemeService` pasa una vez a
  «facturada» a quien tenía `violet` guardado (marca `theme_palette` en `localStorage`).
- Sin gráficos ApexCharts desde 2026-11-09 (el dashboard usa barras simples con tokens). La librería sigue en
  `package.json`/`angular.json` sin uso; si vuelve un gráfico, sus colores deben leer las variables del tema.
- Azul marino `#1B1F3A` y ámbar `#FFB020` fijos solo en piezas de marca: login, panel del registro, logos y la carta
  pública (que tiene su propia paleta `--pm-*`).
- Los colores fijos que quedan son a propósito: capas oscuras detrás de ventanas, encabezados oscuros, degradados de los
  iconos de reportes y texto claro sobre fondos de color.



## Backend

Tecnología:
- Frappe Framework
-Python

Responsabilidades:
- Lógica de negocio
- Seguridad
- APIs
- Procesamiento de información

# 5. Módulos principales

El front sirve dos modalidades de negocio desde el mismo código. La modalidad activa
no se elige en el front: se deriva de las *features* que el backend devuelve para la
empresa seleccionada (`CompanyCapabilitiesService`). Un mismo negocio puede tener
ambas activas a la vez.

## FacturADA Lite (facturador)

Funciones:
- Facturación directa y notas de crédito (`invoicing`, `invoices`, `credit-notes`). Las listas de Facturas, Notas de crédito, Guías
  de remisión, Notas de venta y Órdenes usan la misma barra de filtros (`shared/components/list-filter-bar`, con
  `shared/utils/list-query.ts` y `core/constants/electronic-status-tabs.ts`); en Facturas: pestañas de estado con punto de color y conteo (`status_counts`, misma búsqueda y fechas): Todas,
  Autorizadas, En proceso (pendiente de emisión, autorización pendiente y en revisión), Rechazadas o con error («Con
  error» en celular; su conteo siempre en rojo) y Anuladas, sin Borrador ni Reemplazada; debajo, una fila con búsqueda
  (en el servidor), fecha de emisión (Todas, Hoy, Este mes, Mes pasado, «Elegir fechas…» con Desde/Hasta) y «Limpiar
  filtros». Filtros y página quedan en la dirección
  (`?estado=&q=&desde=&hasta=&pagina=`); un `?estado=` antiguo (p. ej. `Rechazada`) abre su grupo.
- Comprobante de retención electrónico (SRI 07, v2.0.0): Documentos ▸ «Retenciones» (`/dashboard/withholdings`),
  solo para agentes de retención (`ui_capabilities.modules.withholdings`) con `billing`; proveedores propios de Lite
  (`shared/components/supplier-picker`); la clave de 49 dígitos de la factura del proveedor llena sus datos; requiere
  secuencia «Comprobante de Retencion». Contrato `docs/frontend_withholdings.md`.
- Liquidación de compra electrónica (SRI 03, v1.1.0), desde 2026-11-11: Documentos ▸ «Liquidaciones»
  (`/dashboard/purchase-settlements`, `/new`, `/:id`), para comprarle a quien no tiene RUC (cédula, pasaporte o del
  exterior; con RUC se bloquea: debe dar factura). Visible con `billing` (`ui_capabilities.modules.purchase_settlements`);
  crear/emitir con `billing.create`. Líneas con descripción, cantidad, unidad, precio sin IVA, descuento $ y tarifa (por
  defecto IVA 0 %); forma de pago por defecto efectivo, con aviso si pasa de USD 1.000. No mueve inventario. Necesita
  la secuencia «Liquidacion de Compra». Autorizada y si el negocio es agente de retención: «Crear retención» abre la
  retención prellenada (documento 03; sustento 01 si tiene IVA o 02 si no, igual que la compra contable; renta 311 e
  IVA 100 %). Contrato `docs/frontend_purchase_settlements.md`.
- Anular (desde 2026-11-11), igual que «Ya la anulé en el SRI» de las facturas: en el detalle de una retención o
  liquidación autorizada, sección «Anular …» (Administrador y Gerente, `billing.void`; `shared/components/sri-annulment-
  section` + diálogo compartido `shared/components/sri-annulment-dialog`): fecha (entre la emisión y hoy), motivo,
  referencia opcional y confirmación. No envía nada al SRI; queda «Anulada en el SRI» con quién, cuándo y por qué, y
  las listas tienen pestaña «Anuladas». Una liquidación con retención vigente no se anula: primero la retención (al
  anularla, la liquidación vuelve a ofrecer «Crear retención»). Con contabilidad, el barrido cancela la retención
  contable o la compra; si la compra ya tiene pago registrado, espera a que el contador lo cancele.
- Punto de venta genérico y notas de venta (`pos-generic`, `pos-sale-notes`)
- Configuración tributaria: establecimientos, puntos de emisión, secuencias,
  certificado electrónico, terminales POS (`settings/lite/*`)
- Empresa de demostración (`business.is_demo` de `get_lite_setup`): solo Pruebas. «Producción» desactivada en
  Configuración; el backend rechaza perfil tributario, cliente API y emisión en Producción.
- Integración por API para negocios que facturan desde un sistema externo (modo "API-only")

## FacturADA Restaurante (POS de salón)

Funciones:
- Mesas y órdenes (`tables`, `orders`, `pos` con variantes Mesero/Cajero)
- Pantalla de cocina en tiempo real vía Socket.IO (`orders-realtime`)
- Caja: apertura, retiro y cierre (`caja/apertura`, `caja/retiro`, `caja/cierre`,
  `caja/gestion`). El retiro exige elegir a dónde va el dinero (`withdrawal_type`: Deposito, Gasto, Propietario, Otro;
  `core/utils/cash-withdrawal-types.ts`); el motivo escrito es obligatorio en gasto y otro.
- División de cuentas (order splits): no se divide una orden ya cobrada ni se guarda un pago en una orden dividida.
  El dinero de una subcuenta cuenta en la caja de quien la cobra (la factura), no de quien dividió la cuenta. Al «Cobrar» una subcuenta se
  confirma o cambia cómo paga (`components/split-charge`): lo elegido al dividir, a menudo por el mesero, solo llega marcado.

## Usuarios y permisos

Funciones:
- Login contra Frappe por cookie de sesión (sin JWT). Pantalla `/auth/sign-in` con la marca FacturADA (no el color del
  tema ni el logo del último negocio); el ticket de ejemplo muestra cada vez un negocio distinto (tienda, ferretería,
  servicio técnico, cafetería…) porque el sistema es para cualquier negocio; errores junto al formulario. Sin recuperación por correo: «¿Olvidaste tu
  contraseña?» indica pedir una nueva al administrador (pantalla Usuarios). Con varios negocios, «Elige el negocio».
- Roles Frappe (ADMINISTRADOR, GERENTE, CAJERO, FACTURACION, USUARIO, MESERO)
- Autorización combinada de tres ejes evaluados por `RoleAccessGuard`: feature del
  plan, permiso del contexto de negocio y rol
- Selección y cambio de empresa activa (multi-negocio por usuario)

## Clientes

Funciones:
- Registro y actualización de clientes
- Historial de compras
- Texto de clientes, proveedores y comprobantes en MAYÚSCULAS (desde 2026-11-11): nombre o razón social,
  identificación, dirección, placa, códigos, descripciones, unidades y motivos. Lo convierte el backend al guardar
  (Lite `api/text_case.py`, también desde la API) y el front lo muestra así mientras se escribe (directiva
  `appUppercase`, `shared/directives/uppercase-input.directive.ts`). No se tocan correos, teléfonos, notas internas,
  campos adicionales ni el catálogo de productos; lo que ya tiene clave de acceso no cambia.

## Productos e inventario

Funciones:
- Catálogo, precios y categorías
- Control de stock (módulo Inventario)
- El saldo de un producto solo cambia con movimientos (Entrada, Salida, Ajuste). La ficha del
  producto no ajusta stock: «Stock inicial» al crear (en todo negocio con Inventario, también Lite) y «Ajustar en
  Inventario →» al editar. Un plato con receta muestra «Inventario por receta» en vez del control de stock.
- Variantes (u «opciones» en restaurante) solo con POS o Inventario: un negocio que solo factura crea el
  producto directo, sin el paso «Simple / Con variantes» ni el botón «Variantes». Un producto que ya tiene
  variantes conserva el botón. Es orientativo; el backend no lo restringe.
- Cancelar una orden o anular una nota POS devuelve el inventario con una **Entrada** nueva (la Salida queda en el
  historial), aunque el producto se haya vendido después o ya esté inactivo. Cobrar dos veces una nota no descuenta dos veces.
- POS y Facturar cargan el catálogo completo (`ProductsService.getAll` sin `limit` lee todas las páginas de 500).
- El stock en pantalla de los POS (restaurante y genérico) y de Facturar se actualiza en vivo en cualquier negocio con
  Inventario: tras cada movimiento (venta, anulación, entrada, ajuste; de esta caja o de otra) el backend avisa el saldo
  nuevo (`facturada_stock:business:<negocio>`, Lite `api/stock_events.py`) y se cambia en pantalla sin releer el catálogo
  (`pages/pos/services/stock-refresh.service.ts`, `shared/utils/live-stock.utils.ts`). Relee solo si cambió un insumo de
  un plato, un producto que no está en la lista o más de 50 a la vez; y, de respaldo, al reconectar, al volver a la
  pestaña o al cobrar con datos de más de 1 minuto, y cuando el backend rechaza la venta. Solo cuenta la bodega activa.
- Una línea ya guardada a precio 0 (obsequio) conserva el 0 en la nota de venta, su factura y su nota de crédito, aunque
  después el producto reciba precio. Solo una línea nueva toma el precio del producto.
- El escáner no agrega insumos y limita los platos por sus porciones (`get_producto_by_barcode.can_sell`).

### Insumos y recetas (solo restaurante)

- Un **insumo** (`is_ingredient`) lleva stock y no se vende. Un **plato** tiene receta (insumo +
  cantidad por porción, merma, «el cliente puede pedirlo sin») y no lleva stock propio.
- Al crear la orden de restaurante se descuentan los insumos de la receta, no el plato.
  Cancelar la orden los devuelve. Una nota de crédito no los devuelve.
- Pantallas: pestañas **Insumos** y **Recetas** de Inventario (no van en el menú lateral; `/dashboard/inventory/ingredients` y
  `/recipes`, `pages/kitchen-supplies/`). El formulario de producto no crea insumos ni recetas.
- Requieren las funciones `restaurant` e `inventory`; el backend lo exige.
- El POS muestra las porciones que alcanzan (estimación) y el backend decide al crear la orden. Al llegar al tope dice el
  motivo: «Solo alcanza para 3 porciones de X y ya llevas 3». Dos platos que comparten un insumo no se suman en pantalla
  (el backend sí rechaza).
- Lenguaje según el negocio: restaurante dice «opciones» y propone «Sabor»; comercio dice
  "variantes" y propone Color/Talla. Un restaurante en inventario Simple no ve bodegas.

## Barra de filtros de las listas

- Facturas, Notas de crédito, Guías de remisión, Notas de venta y Órdenes comparten `app-list-filter-bar`: pestañas de
  estado con punto de color y conteo (`status_counts` del backend, con la misma búsqueda, tipo y fechas), y una fila
  con búsqueda (en el servidor), controles propios (Órdenes: tipo Factura / Nota de venta), fecha (Todas, Hoy, Este
  mes, Mes pasado, «Elegir fechas…») y «Limpiar filtros». Filtros y página quedan en la dirección
  (`?estado=&q=&desde=&hasta=&pagina=`, Órdenes además `tipo`).
- Pestañas: comprobantes electrónicos = Todas, Autorizadas, En proceso, Rechazadas o con error (conteo en rojo),
  Anuladas (las guías no tienen Anuladas); Notas de venta = Todas, Cobradas, Facturadas, Sin cobrar, Anuladas;
  Órdenes = Todas, Ingresadas, En preparación, Listas, Cerradas, Canceladas.
- Mesero y Cajero ven en Órdenes solo el día de hoy: sin filtro de fecha. Notas de venta ahora pagina (20 por página).

## Agregar productos a una orden abierta

- «+ Agregar productos» (detalle de la orden → POS `?agregar=<orden>`) llama a `add_order_items`: solo suma renglones
  (lote `addition_batch`), cocina los ve «Agregado», comanda adicional solo del último lote.
- El detalle de la orden no edita productos (sin buscador, cantidades, precio ni quitar): sumar es «+ Agregar
  productos», quitar es «Anular…». `update_order_for_invoice` no pasa por cocina ni stock; el detalle solo lo usa para
  cliente y pago y le reenvía los ítems sin cambios. «Empezar a preparar»/«Marcar listo» usan `update_kitchen_order_status`.

## Sin cocina y «Mis órdenes»

- Sin `kitchen` no se ofrece «Enviar a cocina»/«Empezar a preparar». El mesero puro ve solo sus órdenes de hoy en
  «Órdenes» (`get_all_orders(mine=1)`, filtro de pantalla, no de seguridad).

## Pedidos sin mesa

- Se listan en la sección «Pedidos sin mesa» de Mesas y en «Órdenes» (visible al mesero por `restaurant.orders.create`).

## Cierre administrativo de órdenes

- «Cerrar manualmente…» (detalle de la orden; permiso `restaurant.orders.force_close`, Administrador y
  Gerente): motivo obligatorio, mesa libre, sin factura ni stock; no cobrada = no cuenta como venta.

## Cancelar una orden y orden cobrada

- `CancelOrderDialogComponent` + `OrdersService.cancelOrder` → `set_order_status` (`Cancelada`, `reason`, `comment`). Con
  pago guardado exige `restaurant.orders.cancel_paid` (Administrador y Gerente) y motivo; facturada, o con subcuenta
  facturada, no se cancela. `setOrderStatus` del detalle ya no acepta `Cancelada`: no volver a cancelar sin el diálogo.
- Orden cobrada: la tarjeta de cobro muestra los pagos guardados; el selector solo sale con «Corregir forma de pago».
- Cobrar, corregir un pago o crear una orden con el pago incluido exige `billing.create` también en el backend.

## Anular un producto ya enviado

- Detalle de la orden, «Anular…» por producto (permiso `restaurant.orders.void_item`, Administrador y Gerente;
  `VoidItemDialogComponent`, `OrdersService.voidItem` → `void_order_item`). Cantidad parcial, motivo obligatorio. El
  renglón queda `kitchen_status = Cancelado` con `void_reason`/`voided_by`/`voided_at`/`stock_returned`: no suma ni se
  factura. Insumos vuelven solo si estaba Pendiente. Bloqueado con factura, pagos, subcuentas o último producto.
  El front separa los anulados (`voidedItems`) de lo editable (`orderItems`) y no los compara al guardar.
- Cocina no anula (`update_kitchen_item_status` rechaza `Cancelado`); recibe el aviso `item_voided`. Caja también.

## Carta / catálogo digital por QR (en código: «menu»)

- Feature `digital_menu` (todos los planes, no depende de `restaurant`), permiso `products.manage`. Restaurante dice
  «carta», el resto «catálogo»: usar `menuWords(menu_type)` / `PublicMenuService.wordsFor()` (género incluido), no
  escribir «carta» a mano. Sin `menu_type` (backend anterior) la página pública asume «Carta». El menú lateral cambia la
  etiqueta con `labelOutsideRestaurant` (`SubMenuItem`, resuelto en `menu.service.ts`).
- `DigitalMenuComponent` (`/dashboard/digital-menu`, feature `digital_menu`, permiso `products.manage`) y
  `PublicMenuComponent` (`/menu/:token`, ruta pública fuera del layout, sin sesión) con `PublicMenuService` →
  `facturada_restaurante.api.public_menu`. Fotos (hasta 20) o un PDF; pasar de uno a otro reemplaza con confirmación
  (`replace=1`). El QR (PNG) lo genera el backend con `pyqrcode` para el enlace público (ver abajo).
- La página pública tiene su propio contenedor con scroll (`h-[100dvh] overflow-y-auto`): `html` y `body` tienen
  `overflow: hidden` en toda la app. Producción: nginx debe servir `index.html` para `/menu/*` (como el resto de rutas).
- La página pública usa su propia paleta sobria (`public-menu.component.css`, variables `--pm-*` en `:host`) y el modo
  oscuro del teléfono (`prefers-color-scheme`), no el tema del panel. Termina siempre con un recuadro discreto de
  FacturADA, con mensaje genérico (no solo restaurantes);
  contacto y sitio en `core/constants/brand.constants.ts` (`BRAND`, `brandWhatsappUrl`), no repetirlos a mano.
- System Manager la gestiona también desde el Desk (formulario `FacturADA Restaurant Public Menu`, botón «Carta / catálogo
  digital» en FacturADA Business, sin grupo). Enlace y QR: `public_url` del backend (`facturada_app_url` en site_config, con prefijo:
  producción `https://facturada.bmarc-corp.com/portal`); sin configurar, `document.baseURI` de cada pantalla (respeta
  `baseHref`).

## Aviso de pedidos a Caja

- `NewOrderAlertService` avisa (sonido + toast con «Imprimir comanda») a quien cobra cuando otra persona
  crea una orden; también hay «Imprimir comanda» en cada orden abierta de Órdenes en vivo.
- Impresora de comandas (`PrintStationService`, QZ Tray): configuración por equipo en «Impresoras de este equipo»
  (layout, `PrintStationSettingsComponent`), con modo «Normal» o «Directo» (`enabled`; `configured` exige `enabled` y
  destino válido; lo guardado antes sin `enabled` sigue en directo si tenía impresora). Con «Imprimir comandas solas» imprime pedidos nuevos y lotes agregados,
  también los propios, una sola vez por equipo (Web Locks + marca en `localStorage`). Todo botón de comanda pasa por
  `printStation.printComanda(nombre, adicional, fallback)`: QZ si hay impresora, si no la ventana de siempre.
  `qz-tray` se carga solo al usarse. La firma la hace el backend; nunca poner la llave privada en el front.
  Cada equipo informa su estado al Desk (`report_print_station`: al guardar, al iniciar y en cada comanda; si falla no
  afecta la impresión). El identificador del equipo vive en `facturada.printstation.device`.

## Planes y módulos por negocio

- El front deriva módulos de `features`. Catálogo de planes en el DocType `FacturADA Plan` (Desk, editable); se
  renueva o cambia de plan en el Desk (Suscripción ▸ «Renovar» / «Cambiar plan (misma vigencia)») y cada cambio
  queda en `FacturADA Subscription Movement`. Renovar reinicia el cupo. Mesas y cocina son independientes de `restaurant`.
- Configuración ▸ Plan (`pages/company/plan-overview/`, `SubscriptionService` →
  `facturada_core.api.subscriptions.get_subscription_overview`): módulos, vencimiento, programado, historial y
  botón de WhatsApp para pedir la renovación. Solo lectura.
- Correo de plan por vencer (desde 2026-12-17, solo backend, core `api/subscription_notice.py`, 8:00): 30, 15, 7, 3 y
  1 días, el día que vence y uno al vencer (hasta 3 días después). Al negocio y sus Administradores; ventas en copia
  oculta (`facturada_plan_sales_emails` o la lista de firmas). Uno por fecha de fin; renovar los reinicia; no avisa
  con renovación programada ni sin fecha de fin (Demo). Planes por comprobantes: correo al usar el 80 %, 95 % y 100 % del cupo, en el momento en que se autoriza el
  comprobante (uno por umbral y período; mes nuevo, renovación o cambio de cupo reinician; Demo: «contrata un plan»).

## Ventas

Funciones:
- Registro de venta (POS restaurante y POS genérico)
- Detalle de productos por venta/orden
- Estados de la orden y de la caja

## Facturación electrónica

Funciones:
- Generación de comprobantes autorizados por el SRI (facturas, notas de crédito)
- Manejo explícito de estados de emisión: AUTHORIZED, PROCESSING, REJECTED,
  PROVIDER_ERROR, ERROR (`lite-invoice-emission.ts`)
- Regla crítica: ante códigos SRI 43/70 solo se permite *consultar*, nunca reemitir
  el mismo comprobante (`lite-invoice-actions.ts`)
- Anular una factura autorizada que el negocio **ya anuló en el portal del SRI** (desde 2026-11-10): detalle de la
  factura ▸ tarjeta lateral «Anular factura» (único lugar para anular: «Anular con nota de crédito» y «Ya la anulé en el
  SRI», con su explicación y el motivo si está bloqueado; el encabezado no tiene botón «Anular»). Fecha de la anulación en el
  SRI (entre la emisión y hoy), motivo, referencia opcional y la casilla «Confirmo que ya está anulada en el portal del
  SRI». No envía nada al SRI: la factura queda «Anulada en el SRI», sale de ventas y reportes, conserva su autorización
  y muestra quién, cuándo y por qué. Solo Administrador y Gerente (`billing.void`). Vuelve al inventario lo que salió
  con la propia factura; una factura de orden o nota POS no devuelve nada y la orden o nota sigue cerrada (no se vuelve
  a facturar; si hace falta otra factura se emite desde «Facturar»). Bloqueada con nota de crédito o abonos (se
  anulan primero), en migradas, reemplazadas, de origen protegido o no autorizadas. El dinero no se mueve solo (si se
  devolvió efectivo, retiro de caja) y el cupo del plan no vuelve. Backend `facturada_lite.api.invoice_annulment`.
- Formas de pago (`get_payments` de Lite, misma lista en Facturar, POS, órdenes, abonos y reportes), desde 2026-11-20:
  Efectivo (SRI 01), Tarjeta de débito (16), Tarjeta de crédito (19), Transferencia o depósito (20) y Cheque (20). El 01
  es solo efectivo: cheque y transferencia pasan por un banco. «Otros» se quitó (enviaba 01); su alias `OTHER` sigue
  aceptándose para datos antiguos. El front lee el código en `codigo_sri`; dos opciones con el mismo código se
  distinguen por su identificador (`paymentMethodKey`). En reportes, «Cheque» se filtra por nombre y «Transferencia o
  depósito» por el código 20 sin los cheques. El RIDE muestra el nombre y el código SRI de cada pago; el cierre de caja
  cuenta por código (Efectivo, Débito, Crédito y «Transferencia, depósito o cheque»).
- Datos tributarios: RUC, régimen, agente de retención, obligado a llevar contabilidad
- Firma electrónica por vencer y venta de firmas (desde 2026-12-08): el backend (core `api/signature_offer.py`) manda
  cada día a las 8:00 un correo con la marca FacturADA a los 30, 15 y 7 días, cada día de los últimos 5 y el día que
  vence (al correo del negocio y sus Administradores; copia oculta a `facturada_signature_sales_emails`). Cada aviso
  sale una vez por firma; al subir una nueva se reinician. BMARC vende firmas: precios en el Desk (FacturADA Signature
  Price, natural o jurídica según el RUC; el costo del proveedor nunca llega al front). La tarjeta
  `app-signature-offer-card` muestra los precios y «Quiero renovar mi firma» (WhatsApp) al final de Configuración ▸
  Firma y, compacta, en el Dashboard cuando la firma venció o vence en ≤ 30 días (`business.settings.manage`).
- Largos y formatos del SRI (ficha técnica v2.26) en la guía de remisión y la liquidación: el front los limita en
  cada campo y Lite los vuelve a validar antes de emitir (`api/sri_limits.py`). Placa con los formatos de la ANT
  (ABC1234, moto AB023C, MAQN99999…), guardada sin espacios ni guiones; código interno de la guía opcional; la unidad
  de la guía va como detalle adicional «Unidad» (el SRI no tiene unidad en la guía).

## Dashboard (`/dashboard/main`)

- Responde en orden: cómo va el día, qué necesita atención y el detalle. Cabecera con logo y nombre del negocio, de qué
  trata el panel y el estado de caja y firma (texto con punto de color, sin banda con degradado).
- «Necesita tu atención» (`dashboard-attention.ts`): una sola lista, cada punto con su botón según permiso: firma
  (falta, vencida, vence en ≤ 30 días), plan (sin plan, inactivo, agotado, vence en ≤ 7 días), facturas rechazadas y en
  proceso del **mes en curso** («Ver rechazadas» abre Facturas con `?estado=con-error&desde=<1 del mes>&hasta=<hoy>`), caja sin abrir e inventario
  bajo. Sin pendientes: «Todo en orden», solo cuando terminó de cargar.
- Restaurante/POS: «Vendido hoy» en grande (restaurante: solo órdenes cerradas, como suma el backend), pedidos, ticket
  promedio (restaurante: venta ÷ órdenes cerradas) y en curso (POS: con factura). «Tu caja» es un ticket con el cuadre
  de la caja **de quien mira**: fondo + cobrado en efectivo (código `01`) − retiros = debe haber (`expected_cash`), las
  otras formas de pago aparte y botones Abrir / Registrar retiro / Cerrar caja. «Lo más vendido hoy» (5, barras) y
  por tipo de pedido; «Órdenes de hoy» por etapa. No hay calificaciones automáticas (ritmo, ticket bajo, mix).
- Facturación: «Comprobantes electrónicos del mes» con selector de mes, Facturado / Cobrado / Autorizadas / En proceso /
  Rechazadas y una fila del plan; Lite y API suman «Últimas facturas» (cada una abre su detalle).

## Reportes

Funciones:
- Reportes nativos de Frappe embebidos (`frappe-reports`)
- Órdenes, productos más vendidos, ventas por forma de pago, comprobantes electrónicos
- Cierre de caja

---

# 6. Reglas para cambios de código

Cuando implementes una funcionalidad:

Antes:

Explica:
- Qué archivos modificarás.
- Qué lógica agregarás.
- Posibles riesgos.

Después:

Indica:
- Archivos modificados.
- Cómo probar la funcionalidad.
- Posibles mejoras futuras.

---

# 7. Seguridad

Considerar siempre:

- Validación de datos.
- Protección de información sensible.
- Manejo correcto de errores.
- Control de permisos.
- No exponer claves o variables privadas.

---

# 8. Testing

Toda nueva funcionalidad debe considerar:

- Pruebas unitarias cuando sea posible.
- Pruebas de integración si afecta APIs.
- Validación manual del flujo completo.

---

# 9. Estilo de trabajo

No asumir información faltante.

Si falta contexto:

Preguntar antes de implementar.

Cuando existan varias soluciones:

Comparar ventajas y desventajas.

Priorizar:
1. Correctitud.
2. Seguridad.
3. Mantenibilidad.
4. Rendimiento.
5. Rapidez.

---

# 10. Comandos del proyecto

Instalación:
```
npm install
```

Desarrollo (usa el proxy de `src/proxy.conf.json` hacia el backend Frappe):
```
npm start
```

Build de producción:
```
npm run build
```

Pruebas unitarias (Karma/Jasmine):
```
npm test
```

Pruebas E2E (Playwright):
```
npm run test:e2e
```

Formateo:
```
npm run prettier
npm run prettier:verify
```

Lint (`eslint.config.js`, ESLint 9 directo; no `ng lint`, porque el builder de `angular-eslint` 22 pide Angular 22):
```
npm run lint
```
Reglas recomendadas de angular-eslint, sin `prefer-inject` ni `prefer-control-flow` (el proyecto usa constructor y
`*ngIf`). Línea base 2026-11-09: 19 avisos heredados (18 errores, 1 advertencia); un cambio no debe sumar nuevos.

Despliegue: cualquier `push` a `main` dispara `.github/workflows/deploy.yml`, que
compila y despliega automáticamente por SSH a producción. No hay ambiente de staging
intermedio: un push a `main` es un despliegue real.

Un solo build para todos los dominios (desde 2026-11-11): `environment.prod.ts` usa direcciones relativas (`/api`), así
que la app habla con el dominio desde el que se abrió. Hoy solo existe `facturada.bmarc-corp.com/portal` (sitio
compartido `facturada_main`); cada cliente con contabilidad tendrá su dominio y su sitio, con la misma carpeta `portal`
servida por nginx. El namespace de Socket.IO sale de `get_user_context.site` (`FrappeSocketService.setSite`,
recordado por dominio en `localStorage`); `frappeSiteNamespace` queda de respaldo. No volver a escribir un dominio fijo.

---

# 11. Pruebas (responsabilidad de Codex)

Codex es el responsable de **crear y ejecutar** las pruebas del frontend y del backend.
Antes de hacerlo, lee y sigue [TESTING_CODEX.md](TESTING_CODEX.md): sitio de pruebas,
mocks obligatorios del SRI, comandos verificados, línea base y formato del reporte.

## Migración desde Restaurante (2026-10-29)

La carga administrativa se hace exclusivamente en el Desk: abrir FacturADA
Business → Migración → Importar desde Restaurante, o buscar FacturADA Legacy
Import → Importar desde Restaurante. Requiere System Manager/Administrator y
permiso Administrador del negocio en backend. Angular no tiene pantalla, enlace
ni ruta company-migration. Conserva las marcas Migrado y bloqueos de operación
en las listas/detalles de históricos. Destino vacío salvo consumidor final y
mismo RUC; revisión antes de confirmación atómica/idempotente. Stock actual por
entradas únicas; historial de movimientos conservado en ZIP. No traslada usuarios,
firmas, planes ni configuración fiscal. Ver docs/MIGRACION_RESTAURANTE.md.

En la migración histórica se permite número de autorización ausente con
advertencia: estado declarado del origen, número vacío, notas/mensaje de
autorización no acreditada, estados técnicos UNKNOWN y recepción no confirmada.
No cambia el carácter Migrado/solo lectura ni habilita reemisión o cobro.

La eliminación administrativa de comprobantes de Pruebas por negocio está solo
en Desk: FacturADA Business → Mantenimiento → Eliminar documentos de Pruebas.
No ofrecerla desde Angular. Requiere superadministración, revisión y confirmación;
no borra Producción ni operaciones vinculadas, no reinicia secuencias ni cupos.
Backend: facturada_lite.api.sandbox_cleanup; guía en Lite docs/LIMPIEZA_PRUEBAS_DESK.md.
