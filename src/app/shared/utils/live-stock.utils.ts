import { hasInventoryControl, toInventoryNumber } from './inventory.utils';

/** Saldo que el backend avisa después de cada movimiento (`facturada_lite.api.stock_events`). */
export interface StockBalance {
  item: string;
  /** Producto agrupador, si el que cambió es una variante. */
  variant_of?: string | null;
  /** Vacío en inventario Simple. */
  warehouse: string | null;
  stock: number;
}

/**
 * Pone los saldos nuevos en las listas ya cargadas, sin volver a leer el catálogo. `flat` trae cada
 * variante como fila; `products`, el agrupador. Devuelve `false` si algún cambio no se puede resolver
 * así (insumo de un plato, producto nuevo, última variante sin la lista plana) y hay que releer.
 */
export function applyStockBalances(balances: StockBalance[], products: any[], flat: any[] = []): boolean {
  let complete = true;
  for (const balance of balances) {
    const rows = [...(products || []), ...(flat || [])].filter((row) => row?.name === balance.item);
    rows.forEach((row) => setStock(row, balance.stock));
    const known = balance.variant_of ? updateGrouper(balance, products || [], flat || []) : rows.length > 0;
    complete = complete && known;
  }
  return complete;
}

function setStock(row: any, stock: number): void {
  const tracked = hasInventoryControl(row);
  row.stock_actual = stock;
  row.current_stock = stock;
  row.stock = stock;
  row.is_out_of_stock = tracked && stock <= 0;
  row.is_low_stock = tracked && stock <= toInventoryNumber(row.stock_minimo ?? row.minimum_stock, 0);
}

/** Un agrupador tiene stock si alguna de sus variantes tiene. */
function updateGrouper(balance: StockBalance, products: any[], flat: any[]): boolean {
  const grouper = products.find((row) => row?.name === balance.variant_of);
  if (!grouper) return false;
  const variants = flat.filter((row) => row?.variant_of === balance.variant_of);
  const listed = variants.some((row) => row.name === balance.item);
  if (balance.stock > 0) {
    grouper.has_stock = true;
    // Con la lista plana cargada, una variante que no está en ella es nueva.
    return listed || !flat.length;
  }
  if (!listed) return false;
  grouper.has_stock = variants.some((row) => !hasInventoryControl(row) || toInventoryNumber(row.stock_actual, 0) > 0);
  return true;
}

/**
 * Saldos avisados mientras se lee el catálogo: la respuesta puede venir con el stock de antes del
 * aviso, así que se vuelven a poner encima al llegar.
 */
export class LiveStock {
  private readonly recent = new Map<string, StockBalance>();

  readStarted(): void {
    this.recent.clear();
  }

  receive(balances: StockBalance[], products: any[], flat: any[] = []): boolean {
    for (const balance of balances) this.recent.set(balance.item, balance);
    return applyStockBalances(balances, products, flat);
  }

  reapply(products: any[], flat: any[] = []): void {
    applyStockBalances([...this.recent.values()], products, flat);
  }
}
