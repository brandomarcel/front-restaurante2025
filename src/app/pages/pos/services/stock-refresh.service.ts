import { Injectable } from '@angular/core';
import { Observable, debounceTime, filter, fromEvent, map, merge } from 'rxjs';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { FrappeSocketService } from 'src/app/services/frappe-socket.service';
import { hasInventoryControl, recipePortions } from 'src/app/shared/utils/inventory.utils';
import { StockBalance } from 'src/app/shared/utils/live-stock.utils';

/** Pasado este tiempo, el stock en pantalla se vuelve a consultar al regresar a la pestaña o al cobrar. */
export const STOCK_MAX_AGE_MS = 60_000;
/** Varios avisos seguidos (una ronda, un lote) se atienden con una sola consulta. */
const REALTIME_DEBOUNCE_MS = 1_500;

/**
 * Mantiene al día el stock de las pantallas de venta (POS y Facturar) de cualquier negocio: el backend
 * avisa el saldo nuevo después de cada movimiento, de esta caja o de otra. El backend siempre decide si
 * alcanza el inventario.
 */
@Injectable({ providedIn: 'root' })
export class StockRefreshService {
  constructor(private socket: FrappeSocketService, private capabilities: CompanyCapabilitiesService) {}

  /**
   * Emite cuando la pantalla debe volver a leer su catálogo. Los saldos avisados se entregan a `apply`,
   * que los pone en pantalla y devuelve `false` si no le bastan (p. ej. cambió un insumo de un plato).
   * `loadedAt` devuelve cuándo se leyó el stock por última vez (ms).
   */
  changes(loadedAt: () => number, apply: (balances: StockBalance[]) => boolean): Observable<void> {
    const backToTab$ = fromEvent(document, 'visibilitychange').pipe(
      filter(() => !document.hidden && this.isStale(loadedAt()))
    );
    return merge(this.unresolvedChanges(apply).pipe(debounceTime(REALTIME_DEBOUNCE_MS)), backToTab$)
      .pipe(map(() => undefined));
  }

  isStale(loadedAt: number): boolean {
    return Date.now() - loadedAt > STOCK_MAX_AGE_MS;
  }

  /** Sin inventario en el plan, o sin productos con stock ni recetas, no hay nada que refrescar. */
  isNeeded(products: any[]): boolean {
    return this.capabilities.isEnabled('inventory')
      && (products || []).some((product) => hasInventoryControl(product) || recipePortions(product) !== null || Number(product?.variant_count) > 0);
  }

  /** Avisos del negocio activo que no se resolvieron con los saldos, y reconexiones (pudo perderse alguno). */
  private unresolvedChanges(apply: (balances: StockBalance[]) => boolean): Observable<void> {
    return new Observable<void>((subscriber) => {
      const business = this.capabilities.activeBusinessId;
      if (!business) return undefined;
      const channel = `facturada_stock:business:${business}`;
      const receive = (event: any) => {
        if (event?.business !== business || business !== this.capabilities.activeBusinessId) return;
        // Demasiados cambios juntos (carga masiva): el backend no los detalla.
        if (!Array.isArray(event.items)) { subscriber.next(); return; }
        const warehouse = this.capabilities.activeWarehouse?.name ?? null;
        const balances = event.items.filter((balance: StockBalance) => (balance.warehouse ?? null) === warehouse);
        if (balances.length && !apply(balances)) subscriber.next();
      };
      this.socket.connect();
      this.socket.on(channel, receive);
      let wasConnected = false;
      const connection = this.socket.connected$.subscribe((connected) => {
        if (!connected) return;
        if (wasConnected) subscriber.next();
        wasConnected = true;
      });
      return () => {
        connection.unsubscribe();
        this.socket.off(channel, receive);
      };
    });
  }
}
