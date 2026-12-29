import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { OrdersService, OrdersListResponse } from './orders.service';
import { isHiddenFromKitchen } from '../core/utils/order-confirmation';
import { RestaurantRealtimeEvent, RestaurantRealtimeService } from './restaurant-realtime.service';

/* ================================
   MODELOS EXACTOS SEGÚN TU RAW
================================ */

export interface CustomerVM {
  nombre: string;
  num_identificacion: string;
  correo: string;
  telefono: string;
  direccion: string;
}

export interface OrderItemVM {
  productId: string;
  productName: string;
  quantity: number;
  price: number;
  tax_rate?: number;
  subtotal?: number;
  iva?: number;
  total?: number;
  /** 0 = pedido original; 1, 2… = productos agregados después. */
  addition_batch?: number;
}

export interface SriVM {
  status: string;
  authorization_datetime?: string;
  access_key?: string;
  invoice?: string;
  number?: string;
  grand_total?: number;
}

export interface OrderVM {
  name: string;
  status: 'Ingresada' | 'Preparación' | 'Cerrada' | string;
  type: string;
  /** Servirse, Llevar o Domicilio (lo que cocina necesita para empacar); `type` mezcla esto con el estado fiscal. */
  orderType?: string;
  table?: string;
  tableName?: string;
  notes?: string;

  createdAt: string;
  createdAtISO?: string;

  subtotal: number;
  iva: number;
  total: number;

  customer: CustomerVM;
  sri: SriVM;
  usuario?: string;
  alias?: string;

  items: OrderItemVM[];
  payments: any[];

  _flash?: boolean;
  _flashType?: 'insert' | 'update' | 'delete';
  _ts?: number;
}

/* ================================= */

@Injectable({ providedIn: 'root' })
export class RealtimeOrdersService {

  private orders$ = new BehaviorSubject<OrderVM[]>([]);
  private newCount$ = new BehaviorSubject<number>(0);
  private total$ = new BehaviorSubject<number>(0);

  private firstLoadDone = false;
  private isInitialLoading = false;
  private lastLoadKey = '';
  private recentRealtimeEvents = new Map<string, number>();
  private readonly REALTIME_DEDUPE_MS = 1000;
  private activeRealtimeBusiness: string | null = null;

  private readonly STATUS_ORDER: Record<string, number> = {
    'Ingresada': 0,
    'Preparación': 1,
    'Lista': 2,
    'Cerrada': 3
  };

  constructor(
    private api: OrdersService,
    private restaurantRealtime: RestaurantRealtimeService
  ) {
    // La suscripción se limita al canal privado del negocio activo. El servicio
    // central se encarga de limpiar el canal anterior al cambiar de empresa.
    this.restaurantRealtime.activate();
    this.activeRealtimeBusiness = this.restaurantRealtime.activeBusiness;
    this.restaurantRealtime.events$.subscribe((event) => this.handleRestaurantEvent(event));
    this.restaurantRealtime.activeBusiness$.subscribe((business) => {
      const next = String(business || '').trim() || null;
      if (next === this.activeRealtimeBusiness) return;
      this.activeRealtimeBusiness = next;
      // Nunca conservar órdenes del negocio anterior mientras se cambia el
      // canal. La pantalla volverá a cargar el catálogo del nuevo negocio.
      this.clearOrders();
    });
  }

  private handleRestaurantEvent(event: RestaurantRealtimeEvent): void {
    if (!['order.created', 'order.updated', 'order.pending'].includes(event.event_type)) {
      if (event.event_type.startsWith('order_split.')) {
        window.dispatchEvent(new CustomEvent('facturada:restaurant-split-changed', { detail: event }));
      }
      return;
    }

    const data = event.data || {};
    if (this.activeRealtimeBusiness && String(event.business).trim() !== this.activeRealtimeBusiness) return;
    if (data?.business && String(data.business).trim() !== String(event.business).trim()) return;
    const name = String(data.name || '').trim();
    if (!name) return;
    const action = String(event.action || '').toLowerCase();
    const previous = this.orders$.value.find((order) => order.name === name);
    const merged = previous ? {
      ...previous,
      ...data,
      // `customer` llega como id en el evento; los datos del cliente vienen en `customer_data`.
      customer: [data.customer_data, data.cliente, data.customer].find((c) => c && typeof c === 'object') ?? previous.customer,
      items: data.items ?? previous.items,
      payments: data.payments ?? previous.payments,
      electronic: data.electronic ?? data.sri ?? previous.sri
    } : data;
    const normalizedStatus = String(this.normalizeStatus(data.status))
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    if (action === 'delete' || normalizedStatus.includes('CANCEL')) {
      // Las órdenes canceladas siguen siendo parte del historial; no se eliminan
      // del store salvo que el backend publique explícitamente un delete.
      if (action === 'delete') this.remove(name);
      else this.upsert(this.mapOne(merged), true, false);
      return;
    }

    const vm = this.mapOne(merged);
    const exists = !!previous;
    if (this.isDuplicatedRealtimeEvent({ ...data, name, data }, action === 'insert' ? 'insert' : 'update')) return;
    if (event.event_type === 'order.pending' || action === 'items_pending' || action === 'items_rejected') {
      // Espera a Caja (o Caja no lo aceptó): se ve en su lista, pero no cuenta como nueva (el contador hace sonar a Cocina).
      if (!exists) this.total$.next(this.total$.value + 1);
      this.upsert(vm, true, false);
      return;
    }
    if (previous && (action === 'confirmed' || data.confirmed_by) && isHiddenFromKitchen(previous)) {
      // Recién confirmada: Cocina no la tenía en pantalla, para ella es un pedido nuevo.
      this.upsert(vm, true, true);
      this.newCount$.next(this.newCount$.value + 1);
      return;
    }
    this.upsert(vm, true, !exists);
  }

  /* ================= API PÚBLICA ================= */

  // ⚠️ IMPORTANTE: YA NO retorna observable
  loadInitial(limit = 50, offset = 0, createdFrom?: any, createdTo?: any, status?: string, force = false): void {
    const loadKey = `${limit}|${offset}|${createdFrom ?? ''}|${createdTo ?? ''}|${status ?? ''}`;
    if (this.isInitialLoading) return;
    if (!force && this.firstLoadDone && this.lastLoadKey === loadKey && this.orders$.value.length > 0) return;

    this.isInitialLoading = true;
    this.lastLoadKey = loadKey;

    this.api.getAll(limit, offset, createdFrom, createdTo, 'desc', status)
      .subscribe((res: OrdersListResponse) => {
        const list = this.mapList(res);
        this.orders$.next([...list]);
        this.total$.next((res as any)?.message?.total ?? list.length);
        this.firstLoadDone = true;
      }).add(() => {
        this.isInitialLoading = false;
      });
  }

  streamOrders() { return this.orders$.asObservable(); }
  streamNewCount() { return this.newCount$.asObservable(); }
  streamTotal() { return this.total$.asObservable(); }
  markNewSeen() { this.newCount$.next(0); }

  /** Reemplaza la cola cuando cocina consume get_kitchen_orders. */
  replaceOrders(rows: any[]): void {
    const list = Array.isArray(rows) ? rows.map((row) => this.mapOne(row)) : [];
    this.orders$.next(list);
    this.total$.next(list.length);
    this.newCount$.next(0);
  }

  /** Reemplaza una orden con la respuesta completa de una operación HTTP. */
  replaceOrder(row: any): void {
    const mapped = this.mapOne(row);
    if (!mapped?.name) return;
    const list = [...this.orders$.value];
    const index = list.findIndex((item) => item.name === mapped.name);
    if (index >= 0) {
      list[index] = { ...list[index], ...mapped, _flash: true, _flashType: 'update' };
    } else {
      list.unshift({ ...mapped, _flash: true, _flashType: 'insert' });
    }
    this.orders$.next(list);
    this.total$.next(list.length);
  }

  /** Limpia explícitamente la cola al cambiar de negocio o cerrar sesión. */
  clearOrders(): void {
    this.orders$.next([]);
    this.total$.next(0);
    this.newCount$.next(0);
  }

  /* ================= Internos ================= */

  private upsert(row: OrderVM, flash = false, isNew = false) {
    const list = [...this.orders$.value];
    const index = list.findIndex(o => o.name === row.name);

    row._ts = this.getTs(row);

    if (index >= 0) {
      const prev = list[index];

      if (prev._ts && row._ts && row._ts < prev._ts) return;

      list[index] = {
        ...prev,
        ...row,
        _flash: flash,
        _flashType: isNew ? 'insert' : 'update'
      };
    } else {
      list.unshift({
        ...row,
        _flash: flash,
        _flashType: 'insert'
      });

      if (isNew) {
        this.newCount$.next(this.newCount$.value + 1);
        this.total$.next(this.total$.value + 1);
      }
    }

    list.sort((a, b) => {
      const ra = this.STATUS_ORDER[a.status] ?? 99;
      const rb = this.STATUS_ORDER[b.status] ?? 99;
      if (ra !== rb) return ra - rb;
      return (b._ts ?? 0) - (a._ts ?? 0);
    });

    this.orders$.next([...list]); // 🔥 nueva referencia
  }

  private remove(name: string) {
    const filtered = this.orders$.value.filter(o => o.name !== name);
    this.orders$.next([...filtered]);
    this.total$.next(Math.max(0, this.total$.value - 1));
  }

  private mapList(res: OrdersListResponse): OrderVM[] {
    const arr = (res as any)?.message?.data ?? [];
    return Array.isArray(arr) ? arr.map(o => this.mapOne(o)) : [];
  }

  /* ================= MAPEO EXACTO A TU RAW ================= */

  mapOne(o: any): OrderVM {
    const createdAt = o.createdAt ?? o.creation ?? o.posting_date ?? o.date ?? '';
    const createdISO = o.createdAtISO || this.toIsoLike(createdAt);
    const status = this.normalizeStatus(o.status);
    const type = this.normalizeType(o.type ?? o.type_orden ?? o.estado);
    const customer = o.customer && typeof o.customer === 'object' ? o.customer : {};
    const electronic = o.electronic ?? o.sri ?? {};

    return {
      name: o.name,
      alias: o.alias ?? '',
      table: typeof o.table === 'object' ? (o.table?.name ?? o.table?.id ?? '') : (o.table ?? o.mesa ?? o.table_name ?? ''),
      tableName: typeof o.table === 'object' ? (o.table?.table_name ?? o.table?.label ?? '') : (o.table_name ?? o.mesa_name ?? o.table_label ?? o.tableName ?? ''),
      notes: o.notes ?? o.observaciones ?? '',
      status,
      type,
      // `orderType` primero: la cola de Cocina vuelve a pasar por aquí ya convertida y perdía «Para llevar».
      orderType: String(o.order_type ?? o.orderType ?? o.type_orden ?? '').trim(),
      createdAt,
      createdAtISO: createdISO,

      subtotal: Number(o.subtotal ?? o.totals?.subtotal ?? 0),
      iva: Number(o.iva ?? o.totals?.iva ?? 0),
      total: Number(o.total ?? o.grand_total ?? o.totals?.grand_total ?? 0),

      customer: {
        nombre: customer.nombre ?? customer.customer_name ?? o.customer_name ?? 'Consumidor Final',
        num_identificacion: customer.num_identificacion ?? customer.identification_number ?? o.customer_identification_number ?? '',
        correo: customer.correo ?? customer.email ?? '',
        telefono: customer.telefono ?? customer.phone ?? '',
        direccion: customer.direccion ?? customer.address ?? ''
      },

      sri: {
        status: electronic.status ?? electronic.provider_status ?? o.provider_status ?? '',
        authorization_datetime: electronic.authorization_datetime ?? '',
        access_key: electronic.access_key ?? '',
        invoice: o.lite_invoice ?? electronic.invoice ?? '',
        number: electronic.document_number ?? electronic.number ?? '',
        grand_total: Number(electronic.grand_total ?? o.grand_total ?? 0)
      },

      usuario: o.waiter ?? o.usuario ?? '',
      items: Array.isArray(o.items) ? o.items : [],
      payments: Array.isArray(o.payments) ? o.payments : [],

      _ts: createdISO ? new Date(createdISO).getTime() : Date.now()
    };
  }

  private getTs(o: OrderVM): number {
    const d = o.createdAtISO || this.toIsoLike(o.createdAt);
    const t = d ? new Date(d).getTime() : NaN;
    return Number.isFinite(t) ? t : Date.now();
  }

  private toIsoLike(s?: string): string {
    if (!s) return '';
    return s.includes('T') ? s : s.replace(' ', 'T');
  }

  private normalizeStatus(raw: any): OrderVM['status'] {
    const source = String(raw ?? '').trim();
    const value = source.toLowerCase();

    if (value.includes('ingres')) return 'Ingresada';
    if (value.includes('prepar')) return 'Preparación';
    if (value.includes('list')) return 'Lista';
    if (value.includes('cerr') || value.includes('entreg')) return 'Cerrada';

    return source || 'Ingresada';
  }

  private normalizeType(raw: any): string {
    const source = String(raw ?? '').trim();
    const value = source.toLowerCase();

    if (!value) return 'Nota Venta';
    if (value.includes('factura')) return 'Factura';
    if (value.includes('nota') || value.includes('venta')) return 'Nota Venta';

    return source;
  }

  private isDuplicatedRealtimeEvent(evt: any, action: 'insert' | 'update' | 'delete'): boolean {
    const signature = [
      action,
      evt?.name ?? '',
      evt?.data?.status ?? '',
      // `modified` distingue cambios sucesivos (p. ej. ítems de cocina) que no alteran el estado de la orden.
      evt?.data?.modified ?? evt?.data?.createdAtISO ?? evt?.data?.createdAt ?? ''
    ].join('|');

    const now = Date.now();
    const prev = this.recentRealtimeEvents.get(signature);
    this.recentRealtimeEvents.set(signature, now);

    for (const [key, ts] of this.recentRealtimeEvents) {
      if (now - ts > this.REALTIME_DEDUPE_MS * 4) {
        this.recentRealtimeEvents.delete(key);
      }
    }

    return prev !== undefined && now - prev <= this.REALTIME_DEDUPE_MS;
  }
}
