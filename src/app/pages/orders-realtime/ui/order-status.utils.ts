import { isUnconfirmedItem, isWaitingConfirmation } from 'src/app/core/utils/order-confirmation';
import { OrderVM } from 'src/app/services/realtime-orders.service';

/** Etapa operativa de una orden de restaurante, independiente de cómo venga escrito el estado. */
export type OrderStage = 'new' | 'prep' | 'ready' | 'closed' | 'cancelled';

export function orderStage(status?: string): OrderStage {
  const value = String(status ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  if (value.includes('cancel')) return 'cancelled';
  if (value.includes('prepar')) return 'prep';
  if (value.includes('list')) return 'ready';
  if (value.includes('cerr') || value.includes('entreg')) return 'closed';
  return 'new';
}

/** Los mismos nombres en Caja, Cocina y la ventana del pedido. */
export const ORDER_STAGE_LABEL: Record<OrderStage, string> = {
  new: 'Por preparar',
  prep: 'Preparando',
  ready: 'Listo para entregar',
  closed: 'Cerrado',
  cancelled: 'Cancelado',
};

/** Clases de la etiqueta de estado; usan opacidad para verse bien en tema claro y oscuro. */
export const ORDER_STAGE_BADGE: Record<OrderStage, string> = {
  new: 'bg-primary/10 text-primary',
  prep: 'bg-warning-500/15 text-warning-700 ',
  ready: 'bg-success-500/15 text-success-700 ',
  closed: 'bg-muted text-muted-foreground',
  cancelled: 'bg-danger-500/15 text-danger-700 ',
};

/** Minutos desde la creación de la orden (0 si la fecha no es válida). */
export function orderAgeMinutes(order: Pick<OrderVM, 'createdAt' | 'createdAtISO'> | null | undefined, now = Date.now()): number {
  const raw = order?.createdAtISO || order?.createdAt;
  const time = raw ? new Date(raw).getTime() : NaN;
  return Number.isFinite(time) ? Math.max(0, Math.floor((now - time) / 60_000)) : 0;
}

export function formatMinutes(minutes: number): string {
  if (minutes < 1) return 'Recién';
  if (minutes < 60) return `${minutes} min`;
  // Una orden olvidada de otro día: las horas exactas ya no dicen nada.
  const days = Math.floor(minutes / 1440);
  if (days) return days === 1 ? '1 día' : `${days} días`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${rest} min` : ''}`;
}

/** Desde aquí un pedido que aún no está listo va demorado: es lo único que se pinta de rojo. */
export const LATE_MINUTES = 20;

export function tableLabel(order: OrderVM | null | undefined): string {
  const row: any = order || {};
  return String(row.tableName || row.table_label || row.mesa_name || row.table || row.mesa || '').trim();
}

/** Una orden ya facturada no se vuelve a cobrar: se abre para consultarla. */
export function isInvoiced(order: OrderVM | null | undefined): boolean {
  // El enlace a la factura llega en cada evento; el estado SRI no siempre.
  if (order?.sri?.invoice) return true;
  const status = String(order?.sri?.status ?? '').toLowerCase();
  return !!status && !status.includes('sin factura');
}

/** Etapa de cocina según sus platos: por preparar, preparando o listo. */
export type KitchenStage = 'NEW' | 'PREP' | 'READY';

export function kitchenStage(order: OrderVM | null | undefined): KitchenStage {
  const norm = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const statuses = ((order?.items || []) as any[])
    .map((item) => norm(item?.kitchen_status ?? item?.kitchenStatus ?? item?.estado_cocina))
    // Lo que espera a Caja todavía no existe para cocina.
    .filter((status) => !!status && !status.includes('cancel') && !status.includes('confirmar'));
  if (statuses.some((status) => status.includes('prepar'))) return 'PREP';
  if (statuses.length && statuses.every((status) => status.includes('list') || status.includes('entreg'))) return 'READY';
  if (statuses.some((status) => status.includes('pend'))) return 'NEW';
  const stage = orderStage(order?.status);
  if (stage === 'prep') return 'PREP';
  if (stage === 'ready' || stage === 'closed') return 'READY';
  return 'NEW';
}

function itemKitchenStatus(item: any): string {
  return String(item?.kitchen_status ?? item?.kitchenStatus ?? item?.estado_cocina ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/** Platos que siguen en juego: ni anulados ni en espera de Caja. */
function sentItems(order: OrderVM | null | undefined): any[] {
  return ((order?.items || []) as any[]).filter((item) => !itemKitchenStatus(item).includes('cancel') && !isUnconfirmedItem(item));
}

/** Platos listos sobre los que faltan entregar (lo ya entregado no cuenta: Cocina tampoco lo ve). */
export function kitchenProgress(order: OrderVM | null | undefined): { done: number; total: number } {
  const items = sentItems(order).filter((item) => !itemKitchenStatus(item).includes('entreg'));
  return { done: items.filter((item) => itemKitchenStatus(item).includes('list')).length, total: items.length };
}

/** Todo se entregó pero la cuenta sigue abierta (mesa que paga al final). */
export function isServed(order: OrderVM | null | undefined): boolean {
  const items = sentItems(order);
  return items.length > 0 && items.every((item) => itemKitchenStatus(item).includes('entreg'));
}

/** Grupo de la lista de Caja. Sin la función de cocina no hay etapas: el pedido está abierto o cerrado. */
export type OrderGroup = 'CONFIRM' | KitchenStage | 'SERVED' | 'CLOSED' | 'CANCELLED';

/** De lo que pide atención primero a lo que ya terminó. */
export const ORDER_GROUPS: OrderGroup[] = ['CONFIRM', 'READY', 'PREP', 'NEW', 'SERVED', 'CLOSED', 'CANCELLED'];

export const ORDER_GROUP_TITLE: Record<OrderGroup, string> = {
  CONFIRM: 'Por confirmar',
  READY: 'Listos para entregar',
  PREP: 'Preparando',
  NEW: 'Por preparar',
  SERVED: 'Entregados, por cobrar',
  CLOSED: 'Cerrados',
  CANCELLED: 'Cancelados',
};

export function orderGroup(order: OrderVM, kitchenEnabled = true): OrderGroup {
  const stage = orderStage(order?.status);
  if (stage === 'cancelled') return 'CANCELLED';
  if (stage === 'closed') return 'CLOSED';
  if (isWaitingConfirmation(order)) return 'CONFIRM';
  if (!kitchenEnabled) return 'NEW';
  return isServed(order) ? 'SERVED' : kitchenStage(order);
}

/** Demorado: 20 minutos o más y todavía sin estar listo. Sin cocina no hay demora: es una cuenta abierta. */
export function isLateOrder(order: OrderVM, kitchenEnabled = true, now = Date.now()): boolean {
  const group = orderGroup(order, kitchenEnabled);
  return kitchenEnabled && (group === 'NEW' || group === 'PREP') && orderAgeMinutes(order, now) >= LATE_MINUTES;
}

/** «2 Encebollado, 1 Chifles»: lo pedido en una línea, sin lo anulado. */
export function itemsSummary(order: OrderVM | null | undefined): string {
  return ((order?.items || []) as any[])
    .filter((item) => !itemKitchenStatus(item).includes('cancel'))
    .map((item) => `${Number(item?.quantity ?? item?.qty ?? 1)} ${item?.item_name ?? item?.productName ?? item?.product_name ?? 'Producto'}`)
    .join(', ');
}

/** Lo que hace el siguiente toque de cocina sobre todo el pedido; el mismo texto en Caja, Cocina y el detalle. */
export const KITCHEN_NEXT_ACTION: Record<KitchenStage, string> = {
  NEW: 'Empezar a preparar',
  PREP: 'Marcar listo',
  READY: 'Entregado',
};

/** «Para llevar» y «A domicilio» cambian cómo se empaca; servirse en el local no necesita marca. */
export function orderTypeLabel(order: OrderVM | null | undefined): string {
  const value = String(order?.orderType ?? '').toLowerCase();
  if (value.includes('llevar')) return 'Para llevar';
  if (value.includes('domicilio')) return 'A domicilio';
  return '';
}

/** Cómo se reconoce el pedido en Caja: mesa (con su alias), si no el alias o el cliente. */
export function orderHeadline(order: OrderVM | null | undefined): string {
  const table = tableLabel(order);
  const alias = String(order?.alias || '').trim();
  // El POS copia el nombre de la mesa en mayúsculas como alias: no se repite.
  if (table) return alias && alias.toLowerCase() !== table.toLowerCase() ? `${table} (${alias})` : table;
  return alias || String(order?.customer?.nombre || '').trim() || 'Consumidor final';
}
