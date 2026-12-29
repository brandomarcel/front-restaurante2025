/** Pedidos de un mesero que Caja debe confirmar: la espera se marca en cada producto (`kitchen_status`). */
export const UNCONFIRMED_STATUS = 'Por confirmar';

export function isUnconfirmedItem(item: any): boolean {
  return String(item?.kitchen_status ?? item?.kitchenStatus ?? '').trim() === UNCONFIRMED_STATUS;
}

function isVoidedItem(item: any): boolean {
  return !!item?.voided || String(item?.kitchen_status ?? item?.kitchenStatus ?? '').trim() === 'Cancelado';
}

function isOpenOrder(order: any): boolean {
  return !/cerrad|cancel/i.test(String(order?.status ?? ''));
}

/** Productos que esperan a Caja; vacío si la orden ya se cerró o canceló. */
export function unconfirmedItems(order: any): any[] {
  if (!order || !isOpenOrder(order) || !Array.isArray(order.items)) return [];
  return order.items.filter(isUnconfirmedItem);
}

/** Nada del pedido se envió todavía: ni cocina lo ve ni hay comanda que imprimir. */
export function isWaitingConfirmation(order: any): boolean {
  if (!unconfirmedItems(order).length) return false;
  return order.items.every((item: any) => isUnconfirmedItem(item) || isVoidedItem(item));
}

/** Cocina no la tiene en pantalla: todo espera a Caja, está anulado o ya se entregó. */
export function isHiddenFromKitchen(order: any): boolean {
  return Array.isArray(order?.items) && order.items.every((item: any) =>
    isUnconfirmedItem(item) || isVoidedItem(item) || String(item?.kitchen_status ?? item?.kitchenStatus ?? '').trim() === 'Entregado');
}

/** Cómo se nombra el pedido en avisos: mesa, alias o «Sin mesa». */
export function orderPlace(order: any): string {
  const table = String(order?.table_name || order?.tableName || '').trim();
  if (table) return /^mesa/i.test(table) ? table : `Mesa ${table}`;
  return String(order?.alias || '').trim() || 'Sin mesa';
}

/** Cuándo se pidió lo más antiguo que sigue en espera (ms); `NaN` si no hay fecha. */
export function waitingSince(order: any): number {
  const times = unconfirmedItems(order)
    .map((item) => new Date(String(item?.requested_at || order?.creation || '').replace(' ', 'T')).getTime())
    .filter((time) => Number.isFinite(time));
  return times.length ? Math.min(...times) : NaN;
}
