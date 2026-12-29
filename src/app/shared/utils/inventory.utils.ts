import { Product } from 'src/app/core/models/product';

export function toInventoryBool(value: any): boolean {
  const normalized = `${value ?? ''}`.trim().toUpperCase();
  return value === true || value === 1 || normalized === '1' || normalized === 'TRUE' || normalized === 'SI';
}

export function toInventoryNumber(value: any, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function hasInventoryControl(product: Partial<Product> | null | undefined): boolean {
  const item: any = product || {};
  const explicit =
    item.track_stock ??
    item.controlar_inventario ??
    item.maneja_stock ??
    item.manage_stock ??
    item.manages_stock ??
    item.stock_control;

  if (explicit !== undefined && explicit !== null && `${explicit}`.trim() !== '') {
    return toInventoryBool(explicit);
  }

  return item.stock_actual !== undefined ||
    item.available_stock !== undefined ||
    item.current_stock !== undefined ||
    item.stock !== undefined ||
    item.is_out_of_stock !== undefined;
}

export function allowNegativeStock(product: Partial<Product> | null | undefined): boolean {
  const item: any = product || {};
  return toInventoryBool(item.permitir_stock_negativo ?? item.allow_negative_stock);
}

export function getAvailableStock(product: Partial<Product> | null | undefined): number {
  const item: any = product || {};
  return toInventoryNumber(
    item.stock_actual ??
    item.available_stock ??
    item.current_stock ??
    item.stock,
    0
  );
}

/**
 * Un producto agrupador (con variantes) nunca tiene stock propio real: su
 * `current_stock` es siempre 0 porque nunca se vende directo. La
 * disponibilidad hay que mirarla en sus variantes, agregada por el backend
 * en `has_stock` (`get_productos`) para no consultar variante por variante
 * en cada tarjeta.
 */
function isVariantGrouper(product: Partial<Product> | null | undefined): boolean {
  return Number(product?.variant_count) > 0;
}

/** Porciones que alcanzan de un plato con receta (según el stock de sus insumos), o null si no aplica. */
export function recipePortions(product: Partial<Product> | null | undefined): number | null {
  const portions = (product as any)?.portions_available;
  if (!(product as any)?.has_recipe || portions === null || portions === undefined) return null;
  const value = Number(portions);
  return Number.isFinite(value) ? value : null;
}

/** Desde cuántas porciones restantes se avisa «bajo»; coincide con la pantalla Recetas. */
export const LOW_PORTIONS = 5;

export function isOutOfStockProduct(product: Partial<Product> | null | undefined): boolean {
  if (isVariantGrouper(product)) {
    const hasStock = product?.has_stock;
    // `null`/`undefined` significa "el backend todavía no informa este dato":
    // no se bloquea a ciegas, se deja pasar al selector de variantes, que sí
    // valida el stock real de la variante elegida.
    if (hasStock === null || hasStock === undefined) return false;
    return !hasStock;
  }

  const portions = recipePortions(product);
  if (portions !== null) return portions <= 0;

  if (!hasInventoryControl(product)) {
    return false;
  }

  return toInventoryBool(product?.is_out_of_stock) || getAvailableStock(product) <= 0;
}

export function isLowStockProduct(product: Partial<Product> | null | undefined): boolean {
  const item: any = product || {};

  // Un agrupador siempre tiene su propio `current_stock` en 0 (su stock real
  // vive en las variantes), así que compararlo contra su propio mínimo
  // siempre daría "bajo stock" sin importar cuánto tengan las variantes. Sin
  // una señal agregada explícita del backend, lo correcto es no adivinar.
  if (isVariantGrouper(product)) {
    return item.is_low_stock !== undefined && item.is_low_stock !== null
      ? toInventoryBool(item.is_low_stock)
      : false;
  }

  const portions = recipePortions(product);
  if (portions !== null) return portions > 0 && portions <= LOW_PORTIONS;

  if (!hasInventoryControl(product)) {
    return false;
  }

  if (item.is_low_stock !== undefined && item.is_low_stock !== null) {
    return toInventoryBool(item.is_low_stock);
  }
  return getAvailableStock(product) <= toInventoryNumber(item.stock_minimo ?? item.minimum_stock ?? item.min_stock, 0);
}

export function canSellProduct(product: Partial<Product> | null | undefined): boolean {
  return !isOutOfStockProduct(product) || allowNegativeStock(product);
}

export function canUseInventoryQuantity(product: Partial<Product> | null | undefined, quantity: number): boolean {
  // Un agrupador no tiene stock propio (aunque arrastre track_stock): el
  // selector de variantes valida la cantidad contra la variante elegida.
  if (isVariantGrouper(product)) return true;

  // Un plato con receta se limita por las porciones que alcanzan con sus insumos.
  const portions = recipePortions(product);
  if (portions !== null) return toInventoryNumber(quantity, 0) <= portions;

  if (!hasInventoryControl(product)) {
    return true;
  }

  if (allowNegativeStock(product)) {
    return true;
  }

  return toInventoryNumber(quantity, 0) <= getAvailableStock(product);
}

/** Por qué no se puede sumar una unidad más de este producto; `inCart` es lo que ya va en la venta. */
export function stockLimitMessage(product: Partial<Product> | null | undefined, inCart = 0): string {
  const item: any = product || {};
  const name = item.nombre || item.name || 'Producto';
  if (toInventoryBool(item.is_ingredient)) return `${name} es un insumo de cocina y no se vende.`;

  const portions = recipePortions(product);
  if (portions !== null) {
    if (portions <= 0) return `${name} está agotado: no alcanzan los insumos de su receta.`;
    const left = portions === 1 ? 'Solo alcanza para 1 porción' : `Solo alcanza para ${portions} porciones`;
    return inCart > 0 ? `${left} de ${name} y ya llevas ${inCart}.` : `${left} de ${name}.`;
  }
  if (!canSellProduct(product)) return `${name} está agotado y no se puede agregar.`;
  if (!hasInventoryControl(product)) return `${name} no se puede agregar.`;
  return `Stock insuficiente para ${name}. Disponible: ${getAvailableStock(product)} ${getInventoryUnit(product)}. En venta: ${inCart}.`;
}

export function getInventoryUnit(product: Partial<Product> | null | undefined): string {
  const item: any = product || {};
  return String(item.unidad_inventario || item.unidad || item.inventory_unit || item.stock_uom || '').trim() || 'und';
}

/**
 * Etiqueta de stock para tarjetas/listas de producto. En un agrupador con
 * variantes no hay un número de stock propio que mostrar (su `current_stock`
 * es siempre 0); se muestra la cantidad de variantes en su lugar.
 */
export function resolveInventoryLabel(product: Partial<Product> | null | undefined): string {
  if (isVariantGrouper(product)) {
    const count = Number(product?.variant_count) || 0;
    return `${count} ${count === 1 ? 'variante' : 'variantes'}`;
  }
  const portions = recipePortions(product);
  if (portions !== null) return `${portions} ${portions === 1 ? 'porción' : 'porciones'}`;
  if (!hasInventoryControl(product)) {
    return 'Sin control';
  }
  return `${toInventoryNumber(product?.stock_actual, 0)} ${getInventoryUnit(product)}`;
}
