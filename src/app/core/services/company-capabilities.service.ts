import { Injectable, inject, signal } from '@angular/core';
import { frappeData } from '../utils/frappe-response';
import { FiscalDocumentType } from '../utils/fiscal-setup';
import { UtilsService } from './utils.service';
import { FrappeSocketService } from 'src/app/services/frappe-socket.service';

export type BusinessMode = 'RESTAURANTE' | 'FACTURADOR' | 'FACTURADA_LITE';
export type CompanyFeatureKey =
  | 'orders'
  | 'tables'
  | 'kitchen'
  | 'cash_register'
  | 'direct_invoice'
  | 'credit_note'
  | 'customers'
  | 'products'
  | 'additional_fields'
  | 'inventory'
  | 'restaurant'
  | 'pos'
  | 'restaurant_pos'
  | 'generic_pos'
  | 'pos_terminal'
  | 'billing'
  | 'api'
  | 'gym'
  /** Carta (restaurante) o catálogo (otros negocios) por QR. Va en todos los planes; no depende de `restaurant`. */
  | 'digital_menu';

export type CompanyFeatures = Record<CompanyFeatureKey, boolean>;

export interface CompanyPlan {
  subscription?: string;
  plan?: string;
  plan_name?: string;
  code?: string;
  status?: 'ACTIVO' | 'PRUEBA' | 'VENCIDO' | 'SUSPENDIDO' | 'CANCELADO' | string;
  active?: boolean | number | string;
  auto_renew?: boolean | number | string | null;
  start_date?: string | null;
  end_date?: string | null;
  allow_restaurant_mode?: boolean;
  allow_invoice_mode?: boolean;
  unlimited_authorized_vouchers?: boolean | number | string;
  purchased_authorized_vouchers?: number;
  used_authorized_vouchers?: number;
  remaining_authorized_vouchers?: number | null;
  unlimited_documents?: boolean | number | string;
  max_authorized_documents?: number;
  used_authorized_documents?: number;
  remaining_authorized_documents?: number | null;
}

export interface CompanyCapabilitiesConfig {
  businessMode: BusinessMode;
  features: CompanyFeatures;
  plan: CompanyPlan | null;
  business: any | null;
  activeBusiness?: any | null;
  businesses: any[];
  roles: string[];
  businessRole?: string | null;
  permissions?: Record<string, any> | string[] | null;
  certificateStatus?: string | null;
  certificateLastError?: string | null;
  liteSetupReady?: boolean | null;
  liteSetupMissing: string[];
  establishments?: any[];
  emissionPoints?: any[];
  sequences?: any[];
  posTerminals?: any[];
  terminalAccessRequired?: boolean;
  requiresTerminalSelection?: boolean;
  hasTerminalAccess?: boolean;
  terminal?: any | null;
  /** Configuración de integración API devuelta por get_user_context. */
  apiConfiguration?: any | null;
  /** "Simple" (stock global) o "Por Bodega" (stock independiente por local). */
  inventoryMode?: 'Simple' | 'Por Bodega';
  warehouses?: any[];
  /**
   * Preferencia de presentación del POS ("General" | "Retail" | "Restaurante"),
   * configurada fuera del frontend (administración del sistema). Solo se lee
   * de `get_user_context` para adaptar la UI; nunca se edita desde acá.
   */
  posExperience?: 'General' | 'Retail' | 'Restaurante';
  /**
   * `response.message.ui_capabilities` de `get_user_context`: fuente
   * preferida de navegación/acciones para pantallas nuevas. `features` y
   * `permissions` se conservan intactos para pantallas antiguas; esto no los
   * reemplaza, solo se prioriza cuando está presente.
   */
  uiCapabilities?: any | null;
  loaded: boolean;
}

const RESTAURANT_FALLBACK: CompanyFeatures = {
  orders: true,
  tables: true,
  kitchen: true,
  cash_register: true,
  direct_invoice: true,
  credit_note: true,
  customers: true,
  products: true,
  additional_fields: true,
  inventory: true,
  restaurant: false,
  pos: false,
  restaurant_pos: false,
  generic_pos: false,
  pos_terminal: false,
  billing: false,
  api: false,
  gym: false,
  digital_menu: false
};

@Injectable({ providedIn: 'root' })
export class CompanyCapabilitiesService {
  private readonly storageKey = 'company_capabilities';
  private readonly state = signal(this.readStored());
  private readonly utilsService = inject(UtilsService);
  private readonly realtimeSocket = inject(FrappeSocketService);

  readonly config = this.state.asReadonly();

  get businessMode(): BusinessMode { return this.state().businessMode; }
  get features(): CompanyFeatures { return this.state().features; }
  get plan(): CompanyPlan | null { return this.state().plan; }
  get business(): any | null { return this.state().business; }
  /**
   * El selector del menú, el contexto y todas las solicitudes usan el mismo
   * identificador persistido. Solo se toma del storage si aún pertenece al
   * catálogo cargado; así una selección antigua no puede desalinear la UI.
   */
  get activeBusinessId(): string | null {
    const current = this.state();
    const persisted = String(localStorage.getItem('active_business') || localStorage.getItem('businessId') || '').trim();
    const currentId = String(current.activeBusiness?.name || current.activeBusiness?.business || current.business?.name || current.business?.business || '').trim();
    const belongsToList = persisted && current.businesses.some((item: any) =>
      String(item?.name || item?.business || '').trim() === persisted
    );
    if (persisted && (belongsToList || persisted === currentId)) return persisted;
    return currentId || null;
  }

  /** Negocio seleccionado actualmente, enriquecido con el contexto recibido. */
  get activeBusiness(): any | null {
    const current = this.state();
    const id = this.activeBusinessId;
    const listed = id ? current.businesses.find((item: any) => String(item?.name || item?.business || '').trim() === id) : null;
    const contextual = current.activeBusiness ?? current.business;
    return listed ? { ...listed, ...(contextual || {}) } : contextual;
  }
  get businesses(): any[] { return this.state().businesses; }
  get roles(): string[] { return this.state().roles; }
  get businessRole(): string | null { return this.state().businessRole || null; }
  get permissions(): Record<string, any> | string[] | null { return this.state().permissions || null; }
  get certificateStatus(): string | null { return this.state().certificateStatus || null; }
  get certificateLastError(): string | null { return this.state().certificateLastError || null; }
  get liteSetupReady(): boolean | null { return this.state().liteSetupReady ?? null; }
  get liteSetupMissing(): string[] { return this.state().liteSetupMissing || []; }
  get establishments(): any[] { return this.state().establishments || []; }
  get emissionPoints(): any[] { return this.state().emissionPoints || []; }
  get sequences(): any[] { return this.state().sequences || []; }
  get posTerminals(): any[] { return this.state().posTerminals || []; }
  get apiConfiguration(): any | null { return this.state().apiConfiguration ?? null; }

  /**
   * `response.message.ui_capabilities` de `get_user_context`. Fuente
   * preferida para pantallas nuevas (navegación, acciones, dashboard,
   * reportes); `features`/`permissions` no se tocan y siguen siendo la
   * fuente de las pantallas existentes.
   */
  get uiCapabilities(): any | null { return this.state().uiCapabilities ?? null; }

  private uiModule(key: string): any | null {
    return this.uiCapabilities?.modules?.[key] ?? null;
  }

  /** Regla 1: visibilidad de un módulo del sidebar. Sin `ui_capabilities` para ese módulo, cae al feature legado indicado. */
  isUiModuleVisible(key: string, fallbackFeature?: CompanyFeatureKey): boolean {
    const module = this.uiModule(key);
    if (module && typeof module.visible === 'boolean') return module.visible === true;
    return fallbackFeature ? this.isEnabled(fallbackFeature) : false;
  }

  /** Regla 2: `can_create`/`can_manage` por módulo, con permiso legado de respaldo. */
  canCreateInModule(key: string, fallbackPermission?: string): boolean {
    const module = this.uiModule(key);
    if (module && typeof module.can_create === 'boolean') return module.can_create === true;
    return fallbackPermission ? this.hasPermission(fallbackPermission) : false;
  }

  canManageInModule(key: string, fallbackPermission?: string): boolean {
    const module = this.uiModule(key);
    if (module && typeof module.can_manage === 'boolean') return module.can_manage === true;
    return fallbackPermission ? this.hasPermission(fallbackPermission) : false;
  }

  /**
   * Preferencia de PRESENTACIÓN del POS. Prioriza `ui_capabilities.modules.pos`
   * (regla 3); sin ese dato, cae al `business.pos_experience` legado.
   */
  get posExperience(): 'General' | 'Retail' | 'Restaurante' {
    const fromCapabilities = this.uiModule('pos')?.experience;
    if (fromCapabilities === 'Retail' || fromCapabilities === 'Restaurante' || fromCapabilities === 'General') return fromCapabilities;
    return this.state().posExperience === 'Retail' || this.state().posExperience === 'Restaurante'
      ? this.state().posExperience!
      : 'General';
  }
  /**
   * La licencia POS en sí. Prioriza `ui_capabilities.modules.pos.visible`;
   * sin ese dato cae a `features.pos`/`generic_pos`/`restaurant_pos` (estos
   * últimos, compatibilidad temporal mientras el backend termina de poblar
   * `features.pos` en todos los negocios existentes).
   */
  get canUsePos(): boolean { return this.isUiModuleVisible('pos', 'pos'); }
  /** `pos_experience "Retail"` solo tiene efecto si el negocio tiene la licencia POS. */
  get isRetailPos(): boolean { return this.canUsePos && this.posExperience === 'Retail'; }
  /** Requiere además el módulo `restaurant` activo: "Restaurante" no es una licencia por sí sola. */
  get isRestaurantPos(): boolean { return this.canUsePos && this.isEnabled('restaurant') && this.posExperience === 'Restaurante'; }
  /** Regla 3: exige terminal seleccionado/asignado antes de vender cuando el backend lo marca explícitamente. */
  get posRequiresTerminal(): boolean { return this.uiModule('pos')?.requires_terminal === true; }

  /**
   * Un Cajero no es un solo perfil: distinguir de restaurante/genérico exige
   * el contexto completo (rol + `features.restaurant` + `pos_experience` +
   * `ui_capabilities.modules.restaurant.visible`), nunca solo comparar
   * `business_role === 'Cajero'`.
   */
  get isCashier(): boolean { return this.normalize(this.businessRole || '') === 'CAJERO'; }

  /** Cajero de un negocio con módulo Restaurante activo y `pos_experience` en modo Restaurante. */
  get isRestaurantCashier(): boolean {
    return this.isCashier
      && this.isEnabled('restaurant')
      && this.posExperience === 'Restaurante'
      && this.isUiModuleVisible('restaurant', 'restaurant');
  }

  /** Cajero con licencia POS que no es de restaurante (POS genérico: General o Retail). */
  get isGenericCashier(): boolean { return this.isCashier && this.canUsePos && !this.isRestaurantCashier; }

  get isRetailCashier(): boolean { return this.isGenericCashier && this.posExperience === 'Retail'; }

  get isGeneralCashier(): boolean { return this.isGenericCashier && this.posExperience === 'General'; }

  /** Regla 4: pantalla de dashboard a cargar. `null` cuando el backend no envía este dato todavía (la pantalla decide su propio respaldo). */
  get dashboardScreen(): 'business_overview' | 'cashier_shift' | 'billing_overview' | 'restaurant_service' | 'kitchen_board' | 'none' | null {
    const value = this.uiCapabilities?.dashboard;
    const valid = ['business_overview', 'cashier_shift', 'billing_overview', 'restaurant_service', 'kitchen_board', 'none'];
    return valid.includes(value) ? value : null;
  }

  /** Regla 5: módulo Reportes. */
  get reportsVisible(): boolean { return this.isUiModuleVisible('reports', undefined) || (!this.uiModule('reports') && this.hasPermission('reports.view')); }
  /** `null` cuando el backend no envía este dato todavía. */
  get reportScope(): 'global' | 'billing' | 'operational' | 'none' | null {
    const value = this.uiCapabilities?.report_scope;
    const valid = ['global', 'billing', 'operational', 'none'];
    return valid.includes(value) ? value : null;
  }

  /** Mesero puro: crea órdenes pero no cobra ni administra el restaurante. Sus listas se limitan a lo suyo. */
  get isWaiterOnly(): boolean {
    return this.hasPermission('restaurant.orders.create') && !this.hasPermission('billing.create') && !this.hasPermission('restaurant.manage');
  }

  /** Regla 6: submódulos de Restaurante — nunca se muestran si su `visible` explícito es `false`. */
  get restaurantOrdersVisible(): boolean { return this.isUiModuleVisible2('restaurant', 'orders', 'orders'); }
  get restaurantTablesVisible(): boolean { return this.isUiModuleVisible2('restaurant', 'tables', 'tables'); }
  get restaurantKitchenVisible(): boolean { return this.isUiModuleVisible2('restaurant', 'kitchen', 'kitchen'); }

  /** Mesero marcado en Usuarios: su pedido espera a Caja antes de ir a cocina o imprimirse. */
  get ordersNeedConfirmation(): boolean { return this.uiModule('restaurant')?.orders_need_confirmation === true; }
  /** Quién confirma o rechaza esos pedidos (cobra y mueve órdenes). Sin el dato del backend, nadie. */
  get canConfirmOrders(): boolean { return this.uiModule('restaurant')?.can_confirm_orders === true; }

  private isUiModuleVisible2(moduleKey: string, subKey: string, fallbackFeature: CompanyFeatureKey): boolean {
    const module = this.uiModule(moduleKey);
    const value = module?.[subKey];
    if (typeof value === 'boolean') return value;
    return this.isEnabled(fallbackFeature);
  }

  /** Regla 7: visibilidad del módulo Usuarios. */
  /**
   * Retenciones: solo con `ui_capabilities.modules.withholdings.visible` (billing + billing.read + «Agente de
   * retención» en el perfil tributario). Sin ese dato no hay forma de saber si es agente: no se muestra.
   */
  get withholdingsVisible(): boolean { return this.isUiModuleVisible('withholdings', undefined); }

  /**
   * Liquidaciones de compra: solo con `ui_capabilities.modules.purchase_settlements.visible` (billing + billing.read).
   * Sin respaldo por feature: un backend que no lo informa todavía no tiene el módulo.
   */
  get purchaseSettlementsVisible(): boolean { return this.isUiModuleVisible('purchase_settlements', undefined); }

  get usersModuleVisible(): boolean { return this.isUiModuleVisible('users', undefined) || (!this.uiModule('users') && this.hasPermission('business.users.manage')); }
  get isGeneralPos(): boolean { return this.canUsePos && this.posExperience === 'General'; }
  /** "Simple" hasta que `get_inventory_configuration` confirme lo contrario. */
  get inventoryMode(): 'Simple' | 'Por Bodega' { return this.state().inventoryMode === 'Por Bodega' ? 'Por Bodega' : 'Simple'; }
  get isWarehouseMode(): boolean { return this.inventoryMode === 'Por Bodega'; }
  /** Restaurante (con restaurante activo y POS no retail): su catálogo e inventario hablan de cocina, no de comercio. */
  get isRestaurantBusiness(): boolean { return this.isEnabled('restaurant') && !this.isRetailPos; }
  /**
   * Los restaurantes en modo Simple no ven nada de bodegas (un solo inventario). Quien necesite
   * varios lugares de almacenamiento lo activa desde Configuración; entonces todo reaparece.
   */
  get warehouseUiVisible(): boolean { return this.isWarehouseMode || !this.isRestaurantBusiness; }
  get warehouses(): any[] { return this.state().warehouses || []; }
  get activeWarehouses(): any[] { return this.warehouses.filter((item: any) => this.isActiveRecord(item)); }
  get defaultWarehouse(): any | null {
    return this.activeWarehouses.find((item: any) => this.toBoolean(item?.is_default))
      || (this.activeWarehouses.length === 1 ? this.activeWarehouses[0] : null);
  }
  /**
   * En modo "Por Bodega" el stock/las ventas siempre usan la bodega del
   * terminal POS activo, nunca la de otro local. `null` en modo Simple (no
   * aplica) o cuando el terminal existe pero no tiene bodega asignada (debe
   * bloquear). Un negocio que NO usa el modelo de terminales (por ejemplo,
   * factura administrativa directa) no tiene de dónde leer una bodega por
   * terminal, así que usa la predeterminada del negocio.
   */
  get activeWarehouse(): any | null {
    if (!this.isWarehouseMode) return null;
    if (!this.usesPosTerminalModel) return this.defaultWarehouse;
    const terminalWarehouseId = String(this.activePosTerminal?.warehouse || '').trim();
    if (!terminalWarehouseId) return null;
    return this.warehouses.find((item: any) => this.referenceId(item) === terminalWarehouseId) || null;
  }
  /** El terminal activo existe pero no tiene bodega asignada: hay que bloquear la venta. */
  get needsWarehouseAssignment(): boolean {
    if (!this.isWarehouseMode || !this.usesPosTerminalModel) return false;
    const terminal = this.activePosTerminal;
    return !!terminal && !String(terminal?.warehouse || '').trim();
  }
  get terminalAccessRequired(): boolean { return this.state().terminalAccessRequired === true; }
  get requiresTerminalSelection(): boolean { return this.state().requiresTerminalSelection === true; }
  get hasTerminalAccess(): boolean { return this.state().hasTerminalAccess !== false; }
  get activePosTerminal(): any | null {
    if (!this.usesPosTerminalModel) return null;
    const business = this.activeBusinessId;
    if (!business) return null;
    const persisted = String(localStorage.getItem(this.posTerminalStorageKey(business)) || '').trim();
    const active = this.posTerminals.filter((item: any) => this.isActiveRecord(item));
    const contextual = this.state().terminal && this.isActiveRecord(this.state().terminal)
      && (!this.state().terminal.business || String(this.state().terminal.business) === business)
      ? this.state().terminal
      : null;
    return active.find((item: any) => String(item?.name || '').trim() === persisted)
      || active.find((item: any) => String(item?.name || '').trim() === String(this.state().terminal?.name || '').trim())
      || (contextual && (!persisted || String(contextual.name || '').trim() === persisted) ? contextual : null)
      || (this.requiresTerminalSelection ? null : active.length === 1 ? active[0] : null);
  }

  /**
   * Ubicación fiscal efectiva que se utilizará al emitir. Cuando existe un
   * terminal POS, sus datos tienen prioridad; de lo contrario se muestran el
   * establecimiento y punto seleccionados en la configuración Lite.
   */
  get activeFiscalLocation(): any | null {
    const terminal = this.activePosTerminal;
    const terminalEstablishment = terminal?.establishment
      ? this.activeEstablishments.find((item: any) => this.recordId(item) === String(terminal.establishment).trim())
      : null;
    const terminalPoint = terminal?.emission_point
      ? this.activeEmissionPointsFor(terminalEstablishment || String(terminal.emission_point).trim())
        .find((item: any) => this.recordId(item) === String(terminal.emission_point).trim())
      : null;
    const establishment = terminalEstablishment
      ? {
          ...terminalEstablishment,
          establishment_code: terminal?.establishment_code || terminalEstablishment.establishment_code,
          establishment_name: terminal?.establishment_name || terminalEstablishment.establishment_name
        }
      : this.selectedLiteEstablishment || (terminal?.establishment ? {
      name: terminal.establishment,
      establishment_code: terminal.establishment_code,
      establishment_name: terminal.establishment_name
    } : null);
    const emissionPoint = terminalPoint
      ? {
          ...terminalPoint,
          emission_point_code: terminal?.emission_point_code || terminalPoint.emission_point_code,
          emission_point_name: terminal?.emission_point_name || terminalPoint.emission_point_name
        }
      : this.selectedLiteEmissionPoint || (terminal?.emission_point ? {
      name: terminal.emission_point,
      emission_point_code: terminal.emission_point_code,
      emission_point_name: terminal.emission_point_name
    } : null);
    const environment = this.business?.environment
      || this.business?.ambiente
      || this.business?.tax_profile?.environment
      || this.business?.tax_profile?.ambiente
      || null;
    if (!terminal && !establishment && !emissionPoint) return null;
    return { terminal, establishment, emissionPoint, environment };
  }

  setActivePosTerminal(terminal: any | null): boolean {
    const business = this.activeBusinessId;
    const name = String(
      terminal?.name
      ?? terminal?.terminal
      ?? terminal?.id
      ?? (typeof terminal === 'string' ? terminal : '')
    ).trim();
    const candidates = this.state().terminal && !this.posTerminals.some((item: any) => String(item?.name || '') === String(this.state().terminal?.name || ''))
      ? [...this.posTerminals, this.state().terminal]
      : this.posTerminals;
    const match = business && candidates.find((item: any) =>
      String(item?.name || '').trim() === name && (!item.business || String(item.business) === business) && this.isActiveRecord(item)
    );
    if (!business || !match) return false;
    localStorage.setItem(this.posTerminalStorageKey(business), name);
    const next = { ...this.state(), terminal: match };
    this.state.set(next);
    localStorage.setItem(this.storageKey, JSON.stringify(next));
    return true;
  }

  clearActivePosTerminal(): void {
    const business = this.activeBusinessId;
    if (business) localStorage.removeItem(this.posTerminalStorageKey(business));
    this.state.set({ ...this.state(), terminal: null });
  }

  /**
   * Un negocio de solo facturación (sin `pos_terminal` habilitado) resuelve
   * su ubicación fiscal con establecimiento + punto de emisión directo y
   * nunca tiene terminales cargados — eso es normal, no una configuración
   * pendiente. Todo lo de esta sección solo aplica al modelo de terminales.
   */
  get usesPosTerminalModel(): boolean {
    return this.isEnabled('pos_terminal');
  }

  /** Terminales activos del negocio actual, sin importar si ya hay uno resuelto o no. */
  get activePosTerminals(): any[] {
    return this.posTerminals.filter((item: any) => this.isActiveRecord(item));
  }

  /** No hay ningún terminal configurado todavía: hay que crear uno antes de poder vender. */
  get needsPosTerminalConfiguration(): boolean {
    return this.usesPosTerminalModel && this.activePosTerminals.length === 0;
  }

  /** Hay más de un terminal activo y ninguno quedó seleccionado: hace falta elegir uno antes de vender. */
  get needsPosTerminalSelection(): boolean {
    return this.usesPosTerminalModel && this.activePosTerminals.length > 1 && !this.activePosTerminal;
  }

  getPosTerminalBlockMessage(): string | null {
    if (!this.usesPosTerminalModel) return null;
    // Sin ningún terminal configurado, no importa si el rol requiere
    // asignación explícita o no: no hay nada que se pueda seleccionar.
    if (this.needsPosTerminalConfiguration) {
      return 'Para utilizar el POS debe configurar al menos un terminal POS asociado a un establecimiento y punto de emisión.';
    }
    if (this.terminalAccessRequired && !this.hasTerminalAccess) {
      return 'No tiene un terminal POS activo asignado. Contacte al administrador.';
    }
    // Con varios terminales activos, elegir uno es obligatorio para vender,
    // sea o no el rol el que requiere asignación explícita del backend.
    if (this.needsPosTerminalSelection) {
      return 'Seleccione un terminal POS para continuar.';
    }
    // El negocio opera "Por Bodega": sin bodega en el terminal no hay de
    // dónde descontar stock real, así que se bloquea la venta igual que
    // cuando falta el establecimiento/punto de emisión.
    if (this.needsWarehouseAssignment) {
      return 'Este terminal no tiene una bodega asignada. El administrador debe asignarla antes de poder vender.';
    }
    return null;
  }
  /**
   * La selección tributaria se conserva por negocio; nunca es una variable
   * global reutilizable entre empresas. Los identificadores se validan de
   * nuevo contra el setup que el backend devuelve para el negocio activo.
   */
  get selectedLiteEstablishment(): any | null {
    const selection = this.getLiteDocumentSelection();
    return this.activeEstablishments.find((item: any) => this.recordId(item) === selection.establishment) || null;
  }

  get selectedLiteEmissionPoint(): any | null {
    const selection = this.getLiteDocumentSelection();
    const establishment = this.selectedLiteEstablishment;
    if (!establishment) return null;
    return this.activeEmissionPointsFor(establishment).find((item: any) => this.recordId(item) === selection.emissionPoint) || null;
  }

  get activeEstablishments(): any[] {
    return this.establishments.filter((item: any) => this.belongsToActiveBusiness(item) && this.isActiveRecord(item));
  }

  activeEmissionPointsFor(establishment: any | string | null): any[] {
    const establishmentId = this.referenceId(establishment);
    if (!establishmentId) return [];
    return this.emissionPoints.filter((item: any) =>
      this.belongsToActiveBusiness(item)
      && this.isActiveRecord(item)
      && this.referenceId(item?.establishment) === establishmentId
    );
  }

  /** Changes the establishment and drops any point from the previous one. */
  selectLiteEstablishment(id: string): boolean {
    if (!id) {
      this.clearLiteDocumentSelection();
      return true;
    }
    if (!this.setLiteDocumentSelection(id)) return false;
    const points = this.activeEmissionPointsFor(id);
    if (points.length === 1) this.setLiteDocumentSelection(id, this.recordId(points[0]));
    return true;
  }

  selectLiteEmissionPoint(id: string): boolean {
    return this.setLiteDocumentSelection(this.recordId(this.selectedLiteEstablishment), id);
  }

  /** Revalidate the saved selection against the current business catalog. */
  restoreLiteDocumentSelection(): void {
    this.ensureLiteDocumentSelection();
  }

  /** Guarda una selección ya validada, exclusivamente bajo el negocio actual. */
  setLiteDocumentSelection(establishmentId?: unknown, emissionPointId?: unknown): boolean {
    const business = this.activeBusinessId;
    if (!business) return false;
    const establishment = this.activeEstablishments.find((item: any) => this.recordId(item) === String(establishmentId || '').trim());
    if (!establishment) return false;
    const normalizedPointId = String(emissionPointId || '').trim();
    // El establecimiento se puede seleccionar antes de que sus puntos estén
    // disponibles. Conservamos esa selección por negocio y completamos el
    // punto cuando el catálogo termine de cargarse.
    if (!normalizedPointId) {
      const selection = {
        establishment: this.recordId(establishment),
        emissionPoint: ''
      };
      localStorage.setItem(this.liteDocumentSelectionKey(business), JSON.stringify(selection));
      localStorage.setItem(this.liteEstablishmentSelectionKey(business), selection.establishment);
      localStorage.removeItem(this.liteEmissionPointSelectionKey(business));
      return true;
    }
    const points = this.activeEmissionPointsFor(establishment);
    const point = points.find((item: any) => this.recordId(item) === normalizedPointId);
    if (!point) return false;
    const selection = {
      establishment: this.recordId(establishment),
      emissionPoint: this.recordId(point)
    };
    localStorage.setItem(this.liteDocumentSelectionKey(business), JSON.stringify(selection));
    localStorage.setItem(this.liteEstablishmentSelectionKey(business), selection.establishment);
    localStorage.setItem(this.liteEmissionPointSelectionKey(business), selection.emissionPoint);
    return true;
  }

  clearLiteDocumentSelection(): void {
    const business = this.activeBusinessId;
    if (business) {
      localStorage.removeItem(this.liteDocumentSelectionKey(business));
      localStorage.removeItem(this.liteEstablishmentSelectionKey(business));
      localStorage.removeItem(this.liteEmissionPointSelectionKey(business));
    }
  }

  /** Devuelve una combinación segura para emitir; no genera secuenciales. */
  getLiteDocumentConfiguration(documentType: FiscalDocumentType, environment?: unknown): {
    business: string;
    establishment: any;
    emissionPoint: any;
    sequence: any;
    environment: 'Pruebas' | 'Produccion';
  } | null {
    const business = this.activeBusinessId;
    const terminal = this.activePosTerminal;
    const terminalEstablishmentId = String(terminal?.establishment || '').trim();
    const terminalPointId = String(terminal?.emission_point || '').trim();
    // Un terminal POS fija la ubicación fiscal. Nunca permitir que una
    // selección guardada en el navegador la reemplace, especialmente para
    // usuarios operativos que no administran la infraestructura.
    const terminalEstablishment = terminalEstablishmentId
      ? (this.activeEstablishments.find((item: any) => this.recordId(item) === terminalEstablishmentId)
        || (terminal?.establishment ? {
          name: terminal.establishment,
          establishment_code: terminal.establishment_code,
          establishment_name: terminal.establishment_name
        } : null))
      : null;
    const establishment = terminalEstablishment || this.selectedLiteEstablishment || null;
    const terminalPoint = terminalPointId && establishment
      ? (this.activeEmissionPointsFor(establishment).find((item: any) => this.recordId(item) === terminalPointId)
        || (terminal?.emission_point ? {
          name: terminal.emission_point,
          emission_point_code: terminal.emission_point_code,
          emission_point_name: terminal.emission_point_name,
          establishment: terminal.establishment
        } : null))
      : null;
    const emissionPoint = terminalPoint || (terminal ? null : this.selectedLiteEmissionPoint) || null;
    const target = this.normalizeEnvironment(environment
      || this.business?.environment
      || this.business?.ambiente
      || this.business?.tax_profile?.environment);
    if (!business || !establishment || !emissionPoint || !target) return null;
    const sequence = this.sequences.find((item: any) =>
      this.belongsToActiveBusiness(item)
      && this.isActiveRecord(item)
      && this.normalize(String(item?.document_type ?? item?.documentType ?? '')) === this.normalize(documentType)
      && this.normalizeEnvironment(item?.environment) === target
      && this.referenceId(item?.establishment) === this.recordId(establishment)
      && this.referenceId(item?.emission_point ?? item?.emissionPoint) === this.recordId(emissionPoint)
    );
    return sequence ? { business, establishment, emissionPoint, sequence, environment: target } : null;
  }

  hasActiveInvoiceSequence(environment?: unknown): boolean {
    return !!this.getLiteDocumentConfiguration('Factura', environment);
  }

  /**
   * Cada tipo documental (Factura SRI 01, Nota de Crédito SRI 04, Guía de
   * Remisión SRI 06) tiene su propia serie por establecimiento + punto de
   * emisión + ambiente: nunca comparten consecutivo aunque usen la misma
   * ubicación fiscal. A diferencia de `getLiteDocumentConfiguration` (que
   * siempre resuelve la ubicación del terminal/selección activa), esto
   * valida una combinación explícita, para pantallas donde el usuario elige
   * establecimiento y punto manualmente (ej. el formulario de Guía de
   * Remisión).
   */
  hasActiveSequence(
    documentType: FiscalDocumentType,
    establishmentId: unknown,
    emissionPointId: unknown,
    environment?: unknown
  ): boolean {
    const establishment = String(establishmentId || '').trim();
    const emissionPoint = String(emissionPointId || '').trim();
    if (!establishment || !emissionPoint) return false;
    const target = this.normalizeEnvironment(environment
      || this.business?.environment
      || this.business?.ambiente
      || this.business?.tax_profile?.environment);
    return this.sequences.some((item: any) =>
      this.belongsToActiveBusiness(item)
      && this.isActiveRecord(item)
      && this.normalize(String(item?.document_type ?? item?.documentType ?? '')) === this.normalize(documentType)
      && this.normalizeEnvironment(item?.environment) === target
      && this.referenceId(item?.establishment) === establishment
      && this.referenceId(item?.emission_point ?? item?.emissionPoint) === emissionPoint
    );
  }
  get businessId(): string | null { return this.business?.name || this.business?.business || null; }
  get isLoaded(): boolean { return this.state().loaded; }
  get isLiteMode(): boolean { return this.businessMode === 'FACTURADA_LITE'; }

  /**
   * Un negocio API-only factura desde el sistema externo del cliente. No
   * necesita usuarios operativos ni terminales POS administrados en FacturADA.
   */
  get isApiOnlyMode(): boolean {
    const features = this.features;
    return features.api === true
      && features.billing !== true
      && features.restaurant !== true;
  }

  /** La configuración tributaria se habilita con el permiso del contexto. */
  get canManageBusinessInfrastructure(): boolean {
    return this.hasPermission('*') || this.hasPermission('business.settings.manage');
  }

  /** Rol autorizado para modificar la configuración tributaria del negocio. */
  get canManageBusinessSetup(): boolean {
    return this.canManageBusinessInfrastructure;
  }

  setFromResponse(response: any): void {
    const selectedBusinessId = this.activeBusinessId;
    // get_user_context entrega el contexto directamente en `response.message`.
    // Algunos endpoints antiguos lo envuelven en `message.data`; aceptar ambos
    // formatos sin perder un contexto válido que casualmente tenga una clave
    // `data` propia.
    const rawMessage = response?.message ?? response ?? {};
    const hasContextShape = rawMessage && typeof rawMessage === 'object' && (
      rawMessage.features !== undefined
      || rawMessage.permissions !== undefined
      || rawMessage.business_role !== undefined
      || rawMessage.terminal !== undefined
      || rawMessage.api_configuration !== undefined
    );
    const message = (hasContextShape ? rawMessage : frappeData<any>(response)) || {};
    // Sitio Frappe del dominio (get_user_context.site): namespace del tiempo real.
    if (message?.site) this.realtimeSocket.setSite(message.site);
    const rawBusiness = message?.business;
    const rawCompany = rawBusiness && typeof rawBusiness === 'object'
      ? rawBusiness
      : (message?.company ?? message?.empresa ?? message?.data ?? message);
    const companyCandidate = Array.isArray(rawCompany) ? (rawCompany[0] ?? {}) : rawCompany;
    const company = companyCandidate && typeof companyCandidate === 'object'
      ? { ...companyCandidate, name: companyCandidate.name ?? (typeof rawBusiness === 'string' ? rawBusiness : companyCandidate.business) }
      : { name: typeof rawBusiness === 'string' ? rawBusiness : String(companyCandidate || '') };
    const nestedCompany = company?.business && typeof company.business === 'object'
      ? company.business
      : (company?.company && typeof company.company === 'object' ? company.company : (company?.empresa && typeof company.empresa === 'object' ? company.empresa : {}));
    const normalizedCompany = nestedCompany && typeof nestedCompany === 'object'
      ? { ...company, ...nestedCompany, tax_profile: company?.tax_profile ?? nestedCompany?.tax_profile }
      : company;
    const responseBusinessId = String(normalizedCompany?.name || normalizedCompany?.business || selectedBusinessId || '').trim();
    const matchesSelectedBusiness = !selectedBusinessId || !responseBusinessId || selectedBusinessId === responseBusinessId;
    // get_user_context puede omitir el perfil tributario. Conservamos el
    // ambiente que ya fue cargado desde get_lite_setup para no perderlo al
    // refrescar el contexto de usuario.
    const contextEnvironment = message?.tax_context?.environment ?? message?.tax_context?.ambiente;
    if (normalizedCompany && !normalizedCompany.environment && !normalizedCompany.ambiente) {
      const previousEnvironment = this.state().business?.environment ?? this.state().business?.ambiente;
      if (contextEnvironment) normalizedCompany.environment = contextEnvironment;
      else if (previousEnvironment) normalizedCompany.environment = previousEnvironment;
    }
    const received = message?.features;
    const features = received && typeof received === 'object'
      ? this.featureKeys.reduce((result, key) => {
          const value = this.coerceOptionalBoolean(received[key]);
          if (value !== undefined) result[key] = value === true;
          return result;
        }, this.emptyFeatures())
      // Si el contexto no entrega features, fallar cerrado. Nunca reutilizar
      // las capacidades de la empresa anterior para decidir el menú.
      : this.emptyFeatures();
    // La modalidad es una vista derivada de las features del contexto. No se
    // toma del nombre del plan, business_model, business_type ni roles Frappe.
    const businessMode = this.resolveBusinessModeFromFeatures(features);

    const plan = this.normalizePlan(message?.plan ?? normalizedCompany?.plan ?? nestedCompany?.plan ?? response?.plan);
    // Algunos contextos resumidos no devuelven `businesses`. Conservamos el
    // catálogo consultado al iniciar sesión para que el combo no se vacíe ni
    // cambie de empresa visualmente.
    // `get_businesses` es la fuente canónica del selector. El contexto puede
    // devolver una lista resumida o atrasada; no debe reemplazar el catálogo
    // ni cambiar visualmente la empresa que el usuario ya seleccionó.
    const businesses = this.state().businesses.length
      ? this.state().businesses
      : (Array.isArray(message?.businesses) ? message.businesses : []);
    const businessRole = message?.business_role ?? null;
    const roles = this.normalizeRoles(message?.roles ?? message?.user_roles ?? normalizedCompany?.roles ?? response?.roles);
    if (businessRole) {
      const normalizedBusinessRole = this.normalize(String(businessRole));
      if (normalizedBusinessRole && !roles.includes(normalizedBusinessRole)) roles.push(normalizedBusinessRole);
    }
    const permissions = message?.permissions && (Array.isArray(message.permissions) || typeof message.permissions === 'object')
      ? message.permissions
      : null;
    const taxProfile = message?.tax_profile ?? normalizedCompany?.tax_profile ?? message?.business?.tax_profile ?? {};
    const setupEnvironment = taxProfile?.environment
      ?? taxProfile?.ambiente
      ?? contextEnvironment;
    const hasCertificatePassword = taxProfile?.has_certificate_password ?? normalizedCompany?.has_certificate_password;
    const certificateStatus = taxProfile?.certificate_status ?? normalizedCompany?.certificate_status
      ?? ((features.billing === true || features.direct_invoice === true) && hasCertificatePassword !== undefined && this.coerceOptionalBoolean(hasCertificatePassword) !== true
        ? 'NO CONFIGURADO'
        : null);
    const terminalContext = message?.terminal && typeof message.terminal === 'object' ? message.terminal : null;
    const posTerminals = Array.isArray(terminalContext?.pos_terminals)
      ? terminalContext.pos_terminals
      : (Array.isArray(message?.pos_terminals)
        ? message.pos_terminals
        : (Array.isArray(terminalContext?.terminals) ? terminalContext.terminals : []));
    const terminalCandidates = posTerminals.filter((item: any) =>
      !responseBusinessId || String(item?.business || '').trim() === responseBusinessId
    );
    const persistedTerminalName = responseBusinessId
      ? String(localStorage.getItem(this.posTerminalStorageKey(responseBusinessId)) || '').trim()
      : '';
    const contextTerminal = terminalContext?.terminal && typeof terminalContext.terminal === 'object'
      ? terminalContext.terminal
      : (terminalContext?.selected_terminal && typeof terminalContext.selected_terminal === 'object'
        ? terminalContext.selected_terminal
        : (terminalContext?.selected && typeof terminalContext.selected === 'object'
          ? terminalContext.selected
          : (terminalContext?.name ? terminalContext : null)));
    const contextTerminalName = typeof message?.terminal === 'string'
      ? String(message.terminal).trim()
      : String(contextTerminal?.name || message?.terminal_name || '').trim();
    const selectedTerminal = terminalCandidates.find((item: any) => String(item?.name || '') === persistedTerminalName)
      || terminalCandidates.find((item: any) => String(item?.name || '') === contextTerminalName)
      || (contextTerminal && (!responseBusinessId || String(contextTerminal.business || '').trim() === responseBusinessId) ? contextTerminal : null);

    const apiConfiguration = message?.api_configuration === undefined
      ? this.state().apiConfiguration
      : this.normalizeApiConfiguration(message.api_configuration);
    const config: CompanyCapabilitiesConfig = {
      businessMode,
      features,
      plan,
      business: matchesSelectedBusiness ? (normalizedCompany || null) : this.state().business,
      activeBusiness: matchesSelectedBusiness ? (normalizedCompany || null) : this.state().activeBusiness,
      businesses,
      roles,
      businessRole: businessRole ? String(businessRole) : null,
      permissions,
      certificateStatus,
      certificateLastError: taxProfile?.certificate_last_error ?? company?.certificate_last_error ?? null,
      liteSetupReady: message?.ready !== undefined || normalizedCompany?.ready !== undefined
        ? this.toBoolean(message?.ready ?? normalizedCompany?.ready)
        : this.state().liteSetupReady,
      liteSetupMissing: message?.missing !== undefined || normalizedCompany?.missing !== undefined
        ? this.normalizeMissing(message?.missing ?? normalizedCompany?.missing)
        : this.state().liteSetupMissing,
      establishments: Array.isArray(message?.establishments) ? message.establishments : (this.state().establishments || []),
      emissionPoints: Array.isArray(message?.emission_points) ? message.emission_points : (this.state().emissionPoints || []),
      sequences: Array.isArray(message?.sequences) ? message.sequences : (this.state().sequences || []),
      posTerminals: terminalCandidates,
      terminalAccessRequired: this.toBoolean(message?.terminal_access_required ?? terminalContext?.terminal_access_required),
      requiresTerminalSelection: this.toBoolean(message?.requires_terminal_selection ?? terminalContext?.requires_terminal_selection),
      hasTerminalAccess: message?.has_terminal_access === undefined && terminalContext?.has_terminal_access === undefined
        ? this.state().hasTerminalAccess
        : this.toBoolean(message?.has_terminal_access ?? terminalContext?.has_terminal_access),
      terminal: selectedTerminal,
      apiConfiguration,
      // `get_user_context` puede traer el modo ya resuelto en el negocio;
      // las bodegas en sí solo llegan por `get_inventory_configuration`
      // (ver `setInventoryConfiguration`), nunca se reemplazan acá.
      inventoryMode: normalizedCompany?.inventory_mode === 'Por Bodega' ? 'Por Bodega' : (this.state().inventoryMode ?? 'Simple'),
      warehouses: this.state().warehouses || [],
      // Preferencia de solo lectura: se configura fuera del frontend y llega
      // como `business.pos_experience` dentro de `get_user_context`.
      posExperience: ['General', 'Retail', 'Restaurante'].includes(normalizedCompany?.pos_experience)
        ? normalizedCompany.pos_experience
        : (this.state().posExperience ?? 'General'),
      uiCapabilities: message?.ui_capabilities !== undefined ? message.ui_capabilities : this.state().uiCapabilities ?? null,
      loaded: true
    };
    this.state.set(config);
    // Diagnóstico temporal de acceso: no registrar credenciales, secretos ni
    // certificados. Estos datos permiten comprobar por qué aparece o no un
    // módulo para el negocio seleccionado.
    console.groupCollapsed('[FacturADA][Contexto de negocio]');
    console.log({
      business: responseBusinessId,
      businessRole,
      permissions,
      features,
      restaurantPos: this.isEnabled('restaurant_pos'),
      restaurant: this.isEnabled('restaurant'),
      orders: this.isEnabled('orders'),
      tables: this.isEnabled('tables'),
      terminalAccessRequired: config.terminalAccessRequired,
      hasTerminalAccess: config.hasTerminalAccess
    });
    console.groupEnd();
    localStorage.setItem(this.storageKey, JSON.stringify(config));
    // get_user_context también puede traer la ubicación fiscal activa, aun
    // cuando no adjunta todo el catálogo de setup. Al llegar posteriormente
    // get_lite_setup, esos IDs se validan contra el catálogo del negocio.
    const taxContext = message?.tax_context && typeof message.tax_context === 'object' ? message.tax_context : {};
    const contextEstablishment = this.extractRecordId(
      taxContext?.establishment ?? normalizedCompany?.establishment ?? normalizedCompany?.establishment_name
    );
    const contextEmissionPoint = this.extractRecordId(
      taxContext?.emission_point ?? normalizedCompany?.emission_point ?? normalizedCompany?.emission_point_name
    );
    const contextEstablishmentIsLoaded = !!contextEstablishment
      && this.activeEstablishments.some((item: any) => this.recordId(item) === contextEstablishment);
    // Si acabamos de cambiar de empresa pero todavía no llegó get_lite_setup,
    // no reutilizamos una lista antigua para decidir la ubicación nueva.
    if (!contextEstablishment || contextEstablishmentIsLoaded) {
      // Preserve the valid selection for this business; backend defaults
      // apply when that selection no longer exists.
      this.ensureLiteDocumentSelection(contextEstablishment, contextEmissionPoint);
    }
    if (setupEnvironment) this.utilsService.cambiarAmbiente(setupEnvironment);
    const businessId = config.business?.name || (typeof config.business?.business === 'string' ? config.business.business : null) || null;
    if (businessId && matchesSelectedBusiness) {
      localStorage.setItem('active_business', businessId);
      localStorage.setItem('businessId', businessId);
    }
  }

  /** Actualiza exclusivamente el estado devuelto por get_lite_setup. */
  setLiteSetupState(response: any): void {
    const data = response?.data && typeof response.data === 'object' ? response.data : (response || {});
    const current = this.state();
    const taxProfile = data?.tax_profile && typeof data.tax_profile === 'object' ? data.tax_profile : {};
    const hasCertificatePassword = taxProfile.has_certificate_password;
    const setupBusiness = data?.business && typeof data.business === 'object' ? data.business : {};
    const selectedBusinessId = this.activeBusinessId;
    const setupBusinessId = String(setupBusiness?.name || setupBusiness?.business || '').trim();
    const matchesSelectedBusiness = !selectedBusinessId || !setupBusinessId || selectedBusinessId === setupBusinessId;
    if (!matchesSelectedBusiness) return;
    const taxContext = data?.tax_context && typeof data.tax_context === 'object' ? data.tax_context : {};
    const setupEnvironment = taxProfile.environment
      ?? taxProfile.ambiente
      ?? taxContext.environment
      ?? taxContext.ambiente;
    const business = matchesSelectedBusiness && (Object.keys(setupBusiness).length || setupEnvironment)
      ? {
          ...(current.business || {}),
          ...setupBusiness,
          // El ambiente de emisión pertenece al perfil tributario. Se copia
          // como alias de lectura para que componentes heredados puedan
          // mostrarlo sin volver a consultar ni inventar otro valor.
          ...(setupEnvironment ? { environment: setupEnvironment, ambiente: setupEnvironment } : {})
        }
      : current.business;
    const next = {
      ...current,
      business,
      // No reemplazar visualmente el negocio del selector con una respuesta
      // ajena o retrasada: la configuración siempre debe corresponder al
      // `business` elegido antes de aplicarse al estado.
      activeBusiness: matchesSelectedBusiness ? (business || current.activeBusiness) : current.activeBusiness,
      // Plan y features vienen del contexto de usuario. get_lite_setup solo
      // actualiza configuración tributaria, readiness e infraestructura.
      // No conservar "NO CONFIGURADO" de un contexto anterior cuando el
      // setup recién consultado confirma que existe contraseña/certificado.
      // Si el backend aún no publica vigencia, queda pendiente de validar y
      // no se inventa ni se bloquea por un estado obsoleto.
      certificateStatus: taxProfile.certificate_status
        ?? (hasCertificatePassword !== undefined && hasCertificatePassword !== null
          ? (this.toBoolean(hasCertificatePassword)
            ? (this.normalize(String(current.certificateStatus || '')) === 'NO CONFIGURADO'
              ? 'PENDIENTE DE VALIDAR'
              : current.certificateStatus)
            : 'NO CONFIGURADO')
          : current.certificateStatus),
      certificateLastError: taxProfile.certificate_last_error ?? current.certificateLastError,
      liteSetupReady: data?.ready === undefined || data?.ready === null ? current.liteSetupReady : this.toBoolean(data.ready),
      liteSetupMissing: data?.missing === undefined ? current.liteSetupMissing : this.normalizeMissing(data.missing),
      establishments: Array.isArray(data?.establishments) ? data.establishments : (current.establishments || []),
      emissionPoints: Array.isArray(data?.emission_points) ? data.emission_points : (current.emissionPoints || []),
      sequences: Array.isArray(data?.sequences) ? data.sequences : (current.sequences || []),
      loaded: true
    };
    this.state.set(next);
    localStorage.setItem(this.storageKey, JSON.stringify(next));
    if (matchesSelectedBusiness) {
      // El setup devuelve la ubicación principal en tax_context. Se utiliza
      // como respaldo para quien no tenga una selección explícita; la
      // selección local válida conserva prioridad durante la emisión.
      const taxContext = data?.tax_context && typeof data.tax_context === 'object' ? data.tax_context : {};
      const contextEstablishment = this.extractRecordId(
        taxContext?.establishment
        ?? setupBusiness?.establishment
        ?? current.business?.establishment
        ?? taxContext?.establishment_name
        ?? data?.establishment
      );
      const contextEmissionPoint = this.extractRecordId(
        taxContext?.emission_point
        ?? setupBusiness?.emission_point
        ?? current.business?.emission_point
        ?? taxContext?.emission_point_name
        ?? data?.emission_point
      );
      // Refreshing setup must not overwrite a valid user selection.
      this.ensureLiteDocumentSelection(contextEstablishment, contextEmissionPoint);
    }
    if (setupEnvironment) this.utilsService.cambiarAmbiente(setupEnvironment);
  }

  /** Actualiza exclusivamente lo devuelto por `get_inventory_configuration`. */
  setInventoryConfiguration(response: any): void {
    const data = frappeData<any>(response) || {};
    const current = this.state();
    const next: CompanyCapabilitiesConfig = {
      ...current,
      inventoryMode: data?.inventory_mode === 'Por Bodega' ? 'Por Bodega' : 'Simple',
      warehouses: Array.isArray(data?.warehouses) ? data.warehouses : []
    };
    this.state.set(next);
    if (next.loaded) localStorage.setItem(this.storageKey, JSON.stringify(next));
  }

  /** Conserva la lista de negocios y selecciona uno antes de consultar el contexto. */
  setActiveBusiness(business: any, businesses?: any[]): void {
    const current = this.state();
    const list = Array.isArray(businesses) ? businesses : current.businesses;
    const selectedId = typeof business === 'string' ? business : (business?.name || business?.business || '');
    const selected = typeof business === 'object'
      ? business
      : list.find((item: any) => String(item?.name || item?.business || '') === String(selectedId));
    if (!selectedId || !selected) return;
    const next = {
      ...current,
      business: selected,
      activeBusiness: selected,
      businesses: list,
      features: this.emptyFeatures(),
      permissions: null,
      businessRole: null,
      plan: null,
      certificateStatus: null,
      certificateLastError: null,
      liteSetupReady: null,
      liteSetupMissing: [],
      establishments: [],
      emissionPoints: [],
      sequences: [],
      posTerminals: [],
      terminalAccessRequired: false,
      requiresTerminalSelection: false,
      hasTerminalAccess: true,
      terminal: null,
      apiConfiguration: null,
      inventoryMode: 'Simple' as const,
      warehouses: [],
      posExperience: 'General' as const,
      uiCapabilities: null
    };
    this.state.set(next);
    localStorage.setItem('active_business', String(selectedId));
    localStorage.setItem('businessId', String(selectedId));
    localStorage.setItem(this.storageKey, JSON.stringify(next));
  }

  setBusinesses(businesses: any[]): void {
    const next = { ...this.state(), businesses: Array.isArray(businesses) ? businesses : [] };
    this.state.set(next);
    if (next.loaded) localStorage.setItem(this.storageKey, JSON.stringify(next));
  }

  useSafeFallback(): void {
    if (this.state().loaded) return;
    this.state.set({ businessMode: 'RESTAURANTE', features: this.emptyFeatures(), plan: null, business: null, activeBusiness: null, businesses: [], roles: [], businessRole: null, permissions: null, certificateStatus: null, certificateLastError: null, liteSetupReady: null, liteSetupMissing: [], establishments: [], emissionPoints: [], sequences: [], posTerminals: [], terminalAccessRequired: false, requiresTerminalSelection: false, hasTerminalAccess: false, terminal: null, apiConfiguration: null, loaded: true });
  }

  setCertificateStatus(status?: unknown, lastError?: unknown): void {
    const current = this.state();
    const next = {
      ...current,
      certificateStatus: status === undefined || status === null ? current.certificateStatus || null : String(status),
      certificateLastError: lastError === undefined || lastError === null ? current.certificateLastError || null : String(lastError)
    };
    this.state.set(next);
    if (next.loaded) localStorage.setItem(this.storageKey, JSON.stringify(next));
  }

  isCertificateEmissionBlocked(): boolean {
    // FacturADA Restaurante también emite mediante la infraestructura Lite;
    // la condición es la capacidad de facturación, no el nombre del modo.
    if (this.features.billing !== true) return false;
    const status = this.normalize(this.certificateStatus || '');
    return ['NO CONFIGURADO', 'VENCIDO', 'NO VIGENTE', 'ERROR DE LECTURA'].includes(status) || !!this.certificateLastError;
  }

  isEnabled(feature?: CompanyFeatureKey): boolean {
    if (!feature) return true;
    const features = this.features;
    const isRestaurant = features.restaurant === true;

    if (feature === 'restaurant') return isRestaurant;
    if (feature === 'restaurant_pos') return isRestaurant && features.restaurant_pos === true;
    if (feature === 'generic_pos') return features.generic_pos === true;
    if (feature === 'pos_terminal') return features.pos_terminal === true;
    // `pos` es la licencia POS; no habilita por sí sola la caja. Se acepta
    // `generic_pos`/`restaurant_pos` como compatibilidad temporal mientras
    // el backend termina de poblar `features.pos` en negocios existentes.
    if (feature === 'pos') return features.pos === true || features.generic_pos === true || features.restaurant_pos === true;
    // La caja de restaurante requiere su bandera explícita.
    if (feature === 'cash_register') return features.cash_register === true;

    // Facturación no depende del modo restaurante. `billing` habilita la
    // experiencia facturable completa; las claves previas se aceptan como
    // compatibilidad granular cuando billing aún no llegue del backend.
    if (feature === 'direct_invoice') return features.direct_invoice === true;
    if (feature === 'credit_note') return features.credit_note === true;

    if (feature === 'tables') {
      return isRestaurant && features.tables === true;
    }

    if (this.restaurantOnlyFeatures.includes(feature)) {
      return isRestaurant && features[feature] === true;
    }
    if (this.isApiOnlyMode && ['customers', 'products', 'inventory', 'additional_fields'].includes(feature)) return false;
    return features[feature] === true;
  }

  hasPermission(permission?: string): boolean {
    if (!permission) return true;
    // Antes de recibir el contexto no bloquear la carga inicial. Cuando el
    // contexto ya está disponible, una ausencia de permisos debe ser segura.
    if (!this.permissions) return !this.isLoaded;
    const permissions = this.permissions;
    const normalizedPermission = String(permission).trim();

    if (Array.isArray(permissions)) {
      const normalized = permissions.map((item) => String(item || '').trim().toLowerCase());
      if (normalized.includes('*')) return true;
      const resource = normalizedPermission.toLowerCase();
      // Los permisos de restaurante pueden tener tres segmentos, por
      // ejemplo `restaurant.orders.create`. Comparar primero el permiso
      // completo evita perder el tercer segmento al separarlo.
      if (normalized.includes(resource)) return true;
      // `restaurant.manage` cubre todo el módulo, igual que en el backend
      // (`require_restaurant_permission`): un Gerente no trae `restaurant.orders.*`.
      if (resource.startsWith('restaurant.') && normalized.includes('restaurant.manage')) return true;
      const [resourceName, ...actionParts] = resource.split('.');
      const action = actionParts.join('.');
      // El contexto Lite usa billing.* para las operaciones de facturación,
      // mientras que las pantallas históricas consultan direct_invoice y
      // credit_note. Ambos nombres representan el mismo permiso funcional.
      const aliases = ['direct_invoice', 'credit_note'].includes(resourceName)
        ? ['billing']
        : [resourceName];
      return aliases.some((alias) => {
        if (action) {
          const aliasPermission = `${alias}.${action}`;
          return normalized.includes(aliasPermission)
            || (action === 'read' && normalized.includes(`${alias}.manage`));
        }
        return normalized.includes(alias)
          || normalized.includes(`${alias}.read`)
          || normalized.includes(`${alias}.create`)
          || normalized.includes(`${alias}.manage`);
      });
    }

    const [resource, action] = normalizedPermission.split('.', 2);
    if (permissions && typeof permissions === 'object') {
      const wildcard = (permissions as any)['*'];
      if (wildcard === true || wildcard === 1 || String(wildcard).toLowerCase() === 'true') return true;
    }
    if (normalizedPermission.startsWith('restaurant.') && this.coerceOptionalBoolean((permissions as any)['restaurant.manage']) === true) return true;
    const candidates = [
      action ? undefined : `${normalizedPermission}.read`,
      action ? undefined : `${normalizedPermission}.manage`,
      action === 'read' && resource ? `${resource}.manage` : undefined,
      normalizedPermission,
      `can_${normalizedPermission}`,
      `view_${normalizedPermission}`,
      resource && action ? `can_${resource}_${action}` : undefined,
      resource && action ? `view_${resource}_${action}` : undefined
    ].filter((key): key is string => !!key);

    for (const key of candidates) {
      if (Object.prototype.hasOwnProperty.call(permissions, key)) {
        return this.coerceOptionalBoolean(permissions[key]) === true;
      }
    }

    // Algunos contextos devuelven permisos agrupados, por ejemplo:
    // { products: { read: true, create: false } }.
    const grouped = permissions[resource];
    if (grouped && typeof grouped === 'object' && action) {
      if (Object.prototype.hasOwnProperty.call(grouped, action)) {
        return this.coerceOptionalBoolean(grouped[action]) === true;
      }
    }

    // El backend es la autoridad: si entregó un mapa y la clave no existe,
    // no se concede acceso por omisión.
    return false;
  }

  /** Regla única para botones y navegación: permiso + feature (si aplica). */
  can(permission?: string, feature?: CompanyFeatureKey): boolean {
    return (!feature || this.isEnabled(feature)) && this.hasPermission(permission);
  }

  hasRole(userRoles: unknown, allowedRoles?: string[]): boolean {
    if (!allowedRoles?.length) return true;
    const current = Array.isArray(userRoles) ? userRoles.map(role => this.normalize(String(role))) : [];
    if (this.hasAdminRole(current)) return true;
    return allowedRoles.some(role => current.includes(this.normalize(role)));
  }

  canAccess(feature: CompanyFeatureKey | undefined, allowedRoles: string[] | undefined, userRoles: unknown): boolean {
    return this.isEnabled(feature) && this.hasRole(userRoles, allowedRoles);
  }

  validateFeatureUse(feature?: CompanyFeatureKey): { allowed: boolean; message?: string } {
    if (feature && !this.isEnabled(feature)) {
      return { allowed: false, message: 'Este módulo no está incluido en el plan de la empresa.' };
    }

    if (!this.isEmissionFeature(feature)) {
      return { allowed: true };
    }

    const readinessMessage = this.getEmissionReadinessMessage();
    return readinessMessage ? { allowed: false, message: readinessMessage } : { allowed: true };
  }

  /**
   * Requisitos comunes a toda emisión electrónica: configuración tributaria,
   * certificado vigente, plan activo compatible y cupo de comprobantes.
   */
  private getEmissionReadinessMessage(): string | null {
    // En Lite la configuración tributaria debe estar lista antes de permitir
    // cualquier intento de emisión, incluso si se invoca la acción por código
    // y no únicamente desde un botón deshabilitado.
    const setupBlockMessage = this.getLiteSetupBlockMessage();
    if (setupBlockMessage) {
      return setupBlockMessage;
    }

    if (this.isCertificateEmissionBlocked()) {
      return this.certificateLastError || `El certificado electrónico está ${this.certificateStatus || 'no vigente'}.`;
    }

    const plan = this.plan;
    if (!plan) {
      return 'La empresa no tiene un plan asignado para emitir comprobantes.';
    }

    const planStatus = this.normalize(String(plan.status || ''));
    if (plan.active === false || ['VENCIDO', 'SUSPENDIDO', 'CANCELADO', 'INACTIVO', 'PENDIENTE', 'PENDING'].includes(planStatus)) {
      return planStatus === 'PENDIENTE' || planStatus === 'PENDING'
        ? 'La suscripción de la empresa está pendiente de activación.'
        : 'El plan de la empresa no está activo.';
    }

    if (this.businessMode === 'RESTAURANTE' && plan.allow_restaurant_mode === false) {
      return 'El plan actual no permite operar en modo restaurante.';
    }

    if (this.businessMode === 'FACTURADOR' && plan.allow_invoice_mode === false) {
      return 'El plan actual no permite operar en modo facturador.';
    }

    const remaining = plan.remaining_authorized_documents ?? plan.remaining_authorized_vouchers;
    if (!this.hasUnlimitedVouchers(plan) && (remaining === null || remaining === undefined || Number(remaining) <= 0)) {
      return 'No quedan comprobantes disponibles en el plan actual.';
    }

    return null;
  }

  /**
   * Control único para cualquier acción que emite un comprobante (el mismo del POS):
   * permiso, funcionalidad del plan, configuración tributaria, certificado, plan
   * activo, cupo y, si se pide, terminal POS. Devuelve el motivo del bloqueo o null.
   * `feature`: la funcionalidad que habilita esa emisión (por defecto `billing`, la
   * misma que exige el backend al emitir); `permission: ''` omite el permiso.
   * El backend vuelve a validar todo; esto evita intentos que van a fallar.
   */
  getEmissionBlockMessage(options: { feature?: CompanyFeatureKey; requireTerminal?: boolean; permission?: string } = {}): string | null {
    const permission = options.permission ?? 'billing.create';
    if (permission && !this.hasPermission(permission)) {
      return 'No tiene permisos para emitir comprobantes.';
    }
    const feature = options.feature ?? 'billing';
    if (!this.isEnabled(feature)) {
      return 'Este módulo no está incluido en el plan de la empresa.';
    }
    const readinessMessage = this.getEmissionReadinessMessage();
    if (readinessMessage) return readinessMessage;
    return options.requireTerminal ? this.getPosTerminalBlockMessage() : null;
  }

  getPlanBlockMessage(feature: CompanyFeatureKey = 'direct_invoice'): string | null {
    const result = this.validateFeatureUse(feature);
    return result.allowed ? null : result.message || 'Acción no permitida por el plan actual.';
  }

  getLiteSetupBlockMessage(): string | null {
    if (this.features.billing !== true || this.liteSetupReady === true) return null;
    if (this.liteSetupMissing.length) {
      const labels: Record<string, string> = {
        tax_profile: 'perfil tributario',
        establishment: 'establecimiento',
        emission_point: 'punto de emisión',
        invoice_sequence: 'secuencia de factura'
      };
      const pending = this.liteSetupMissing.map((item) => labels[item] || item).join(', ');
      return `Completa la configuración pendiente: ${pending}.`;
    }
    return 'Completa la configuración de FacturADA Lite antes de emitir facturas.';
  }

  getLandingRoute(userRoles: unknown): string {
    const landingChecks = {
      business: this.activeBusinessId,
      businessRole: this.businessRole,
      permissions: this.permissions,
      restaurant: this.isEnabled('restaurant'),
      orders: this.isEnabled('orders'),
      restaurantPos: this.isEnabled('restaurant_pos'),
      createOrders: this.hasPermission('restaurant.orders.create'),
      billingCreate: this.hasPermission('billing.create'),
      genericPos: this.isEnabled('generic_pos'),
      directInvoice: this.isEnabled('direct_invoice')
    };
    console.log('[FacturADA][Ruta inicial]', landingChecks);
    // Administrador y Gerente supervisan: entran al panel, no al POS.
    if (['ADMINISTRADOR', 'GERENTE'].includes(this.normalize(this.businessRole || ''))) return '/dashboard/main';
    if (this.isEnabled('restaurant')
      && this.isEnabled('orders')
      && this.hasPermission('restaurant.orders.create')
      && !this.hasPermission('billing.create')) return '/dashboard/pos';
    if (this.isEnabled('restaurant_pos') && this.hasPermission('billing.create')) return '/dashboard/pos';
    if (this.isEnabled('generic_pos') && this.hasPermission('billing.create')) return '/dashboard/pos-generic';
    if (this.isEnabled('direct_invoice') && this.hasPermission('billing.create')) return '/dashboard/invoicing';
    // Cocina trabaja desde su pantalla: la lista de órdenes muestra totales en dinero.
    if (this.normalize(this.businessRole || '') === 'COCINA'
      && this.isEnabled('kitchen')
      && this.hasPermission('restaurant.orders.read')
      && this.hasPermission('restaurant.orders.update')) return '/dashboard/orders-realtime';
    if (this.isEnabled('orders') && this.hasPermission('restaurant.orders.read')) return '/dashboard/orders';
    if (this.isEnabled('kitchen')
      && this.hasPermission('restaurant.orders.read')
      && this.hasPermission('restaurant.orders.update')) return '/dashboard/orders-realtime';
    return '/dashboard/no-access';
  }

  getPosExitRoute(userRoles: unknown): string {
    if (this.isEnabled('restaurant')
      && this.isEnabled('orders')
      && this.hasPermission('restaurant.orders.create')
      && !this.hasPermission('billing.create')) {
      // Para Mesero, salir del POS debe devolver al mapa si el salón tiene
      // mesas configuradas. Cuando no hay mesas, vuelve al panel para no
      // quedar atrapado navegando nuevamente al mismo POS.
      const business = this.activeBusinessId || '';
      const tablesConfigured = business
        && localStorage.getItem(`mesero_tables_available:${business}`) === '1';
      return tablesConfigured ? '/dashboard/tables' : '/dashboard/main';
    }
    // El operador de POS genérico ya está parado en /dashboard/pos-generic al
    // apretar "Salir POS": devolver esa misma ruta es una navegación al mismo
    // URL, que el router ignora por defecto y deja el botón sin efecto.
    if (this.isEnabled('generic_pos') && this.hasPermission('billing.create')) return '/dashboard/main';
    if (this.isEnabled('direct_invoice') && this.hasPermission('billing.create')) return '/dashboard/invoicing';
    if (this.isEnabled('orders') && this.hasPermission('restaurant.orders.read')) return '/dashboard/orders';
    if (this.isEnabled('kitchen')
      && this.hasPermission('restaurant.orders.read')
      && this.hasPermission('restaurant.orders.update')) return '/dashboard/orders-realtime';
    return '/dashboard/no-access';
  }

  clear(): void {
    localStorage.removeItem(this.storageKey);
    localStorage.removeItem('businessId');
    localStorage.removeItem('active_business');
    // Las selecciones de infraestructura son por negocio y por sesión. No
    // deben reaparecer para otro usuario después de cerrar sesión.
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith('lite_document_selection:')
          || key.startsWith('lite_active_establishment:')
          || key.startsWith('lite_active_emission_point:')
          || key.startsWith('pos_terminal:'))
        .forEach((key) => localStorage.removeItem(key));
    } catch { }
    this.state.set(this.defaultState());
  }

  private get featureKeys(): CompanyFeatureKey[] {
    return ['restaurant', 'restaurant_pos', 'generic_pos', 'pos_terminal', 'pos', 'billing', 'api', 'orders', 'tables', 'kitchen', 'cash_register', 'direct_invoice', 'credit_note', 'customers', 'products', 'additional_fields', 'inventory', 'gym', 'digital_menu'];
  }

  /** Actualiza o limpia la configuración API sin tocar el resto del contexto. */
  setApiConfiguration(value: any | null): void {
    const next = { ...this.state(), apiConfiguration: this.normalizeApiConfiguration(value) };
    this.state.set(next);
    if (next.loaded) localStorage.setItem(this.storageKey, JSON.stringify(next));
  }

  private emptyFeatures(): CompanyFeatures {
    return this.featureKeys.reduce((result, key) => {
      result[key] = false;
      return result;
    }, {} as CompanyFeatures);
  }

  private get restaurantOnlyFeatures(): CompanyFeatureKey[] {
    return ['restaurant_pos', 'orders', 'tables', 'kitchen'];
  }

  private readStored(): CompanyCapabilitiesConfig {
    try {
      const stored = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
      if (stored?.features) {
        const features = { ...this.emptyFeatures(), ...stored.features } as CompanyFeatures;
        const businessMode = this.resolveBusinessModeFromFeatures(features);
        return {
          businessMode,
          features,
          plan: this.normalizePlan(stored.plan),
          business: stored.business ?? null,
          activeBusiness: stored.activeBusiness ?? stored.business ?? null,
          businesses: Array.isArray(stored.businesses) ? stored.businesses : [],
          roles: this.normalizeRoles(stored.roles),
          businessRole: stored.businessRole ?? null,
          permissions: stored.permissions && (Array.isArray(stored.permissions) || typeof stored.permissions === 'object') ? stored.permissions : null,
          certificateStatus: stored.certificateStatus ?? null,
          certificateLastError: stored.certificateLastError ?? null,
          liteSetupReady: stored.liteSetupReady ?? null,
          liteSetupMissing: Array.isArray(stored.liteSetupMissing) ? stored.liteSetupMissing : [],
          establishments: Array.isArray(stored.establishments) ? stored.establishments : [],
          emissionPoints: Array.isArray(stored.emissionPoints) ? stored.emissionPoints : [],
          sequences: Array.isArray(stored.sequences) ? stored.sequences : [],
          posTerminals: Array.isArray(stored.posTerminals) ? stored.posTerminals : [],
          terminalAccessRequired: stored.terminalAccessRequired === true,
          requiresTerminalSelection: stored.requiresTerminalSelection === true,
          hasTerminalAccess: stored.hasTerminalAccess !== false,
          terminal: stored.terminal ?? null,
          apiConfiguration: this.normalizeApiConfiguration(stored.apiConfiguration),
          inventoryMode: stored.inventoryMode === 'Por Bodega' ? 'Por Bodega' : 'Simple',
          warehouses: Array.isArray(stored.warehouses) ? stored.warehouses : [],
          posExperience: ['General', 'Retail', 'Restaurante'].includes(stored.posExperience) ? stored.posExperience : 'General',
          uiCapabilities: stored.uiCapabilities ?? null,
          loaded: stored.loaded === true
        };
      }
    } catch { }
    return this.defaultState();
  }

  private defaultState(): CompanyCapabilitiesConfig {
    return { businessMode: 'RESTAURANTE', features: this.emptyFeatures(), plan: null, business: null, activeBusiness: null, businesses: [], roles: [], permissions: null, certificateStatus: null, certificateLastError: null, liteSetupReady: null, liteSetupMissing: [], establishments: [], emissionPoints: [], sequences: [], posTerminals: [], terminalAccessRequired: false, requiresTerminalSelection: false, hasTerminalAccess: false, terminal: null, apiConfiguration: null, loaded: false };
  }

  private normalizePlan(value: unknown): CompanyPlan | null {
    if (!value || typeof value !== 'object') return null;
    const plan = value as CompanyPlan;
    // Lite usa la nomenclatura *_documents; el modelo histórico usa
    // *_authorized_vouchers. Normalizamos ambos al mismo contador interno.
    const unlimited = this.coerceOptionalBoolean(
      plan.unlimited_authorized_vouchers ?? plan.unlimited_documents
    ) === true;
    const rawPurchased = plan.purchased_authorized_vouchers ?? plan.max_authorized_documents;
    const rawUsed = plan.used_authorized_vouchers ?? plan.used_authorized_documents;
    const rawRemaining = plan.remaining_authorized_vouchers ?? plan.remaining_authorized_documents;

    return {
      ...plan,
      status: this.normalize(String(plan.status || '')),
      active: this.coerceOptionalBoolean(plan.active),
      auto_renew: this.coerceOptionalBoolean(plan.auto_renew),
      allow_restaurant_mode: this.coerceOptionalBoolean(plan.allow_restaurant_mode),
      allow_invoice_mode: this.coerceOptionalBoolean(plan.allow_invoice_mode),
      unlimited_authorized_vouchers: unlimited,
      unlimited_documents: unlimited,
      max_authorized_documents: Number(rawPurchased) || 0,
      used_authorized_documents: Number(rawUsed) || 0,
      purchased_authorized_vouchers: Number(rawPurchased) || 0,
      used_authorized_vouchers: Number(rawUsed) || 0,
      remaining_authorized_vouchers: unlimited
        ? -1
        : (rawRemaining === null || rawRemaining === undefined || `${rawRemaining}`.trim() === ''
          ? 0
          : Number(rawRemaining) || 0),
      remaining_authorized_documents: unlimited
        ? -1
        : (rawRemaining === null || rawRemaining === undefined || `${rawRemaining}`.trim() === ''
          ? 0
          : Number(rawRemaining) || 0)
    };
  }

  private toBoolean(value: unknown): boolean {
    return this.coerceOptionalBoolean(value) === true;
  }

  private normalizeMissing(value: unknown): string[] {
    if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
    if (value && typeof value === 'object') {
      return Object.entries(value as Record<string, unknown>)
        .filter(([, present]) => present === true || present === 1 || present === '1'
          || (typeof present === 'string' && present.trim() !== '')
          || (present !== null && typeof present === 'object'))
        .map(([key]) => key);
    }
    return value ? [String(value).trim()].filter(Boolean) : [];
  }

  private liteDocumentSelectionKey(business: string): string {
    return `lite_document_selection:${business}`;
  }

  private liteEstablishmentSelectionKey(business: string): string {
    return `lite_active_establishment:${business}`;
  }

  private liteEmissionPointSelectionKey(business: string): string {
    return `lite_active_emission_point:${business}`;
  }

  private posTerminalStorageKey(business: string): string {
    return `pos_terminal:${business}`;
  }

  private getLiteDocumentSelection(): { establishment: string; emissionPoint: string } {
    const business = this.activeBusinessId;
    if (!business) return { establishment: '', emissionPoint: '' };
    try {
      const saved = JSON.parse(localStorage.getItem(this.liteDocumentSelectionKey(business)) || '{}');
      return {
        establishment: String(saved?.establishment || '').trim(),
        emissionPoint: String(saved?.emissionPoint || '').trim()
      };
    } catch {
      return { establishment: '', emissionPoint: '' };
    }
  }

  /**
   * Solo propone los valores explícitamente marcados por backend (principal /
   * predeterminado), o el único registro activo. Nunca toma arbitrariamente
   * el primer elemento de una lista con varias alternativas.
   */
  private ensureLiteDocumentSelection(
    preferredEstablishmentId = '',
    preferredEmissionPointId = ''
  ): void {
    const business = this.activeBusinessId;
    if (!business) return;
    const stored = this.getLiteDocumentSelection();
    const explicitEstablishment = String(localStorage.getItem(this.liteEstablishmentSelectionKey(business)) || '').trim();
    const explicitPoint = String(localStorage.getItem(this.liteEmissionPointSelectionKey(business)) || '').trim();
    const storedEstablishment = explicitEstablishment || stored.establishment;
    const storedEmissionPoint = explicitPoint || stored.emissionPoint;
    const establishments = this.activeEstablishments;
    const mainEstablishment = establishments.find((item: any) => this.toBoolean(item?.is_main));
    const establishment = establishments.find((item: any) => this.recordId(item) === storedEstablishment)
        || establishments.find((item: any) => this.recordId(item) === preferredEstablishmentId)
        || mainEstablishment
      || (establishments.length === 1 ? establishments[0] : null);
    if (!establishment) {
      this.clearLiteDocumentSelection();
      return;
    }
    const points = this.activeEmissionPointsFor(establishment);
    const defaultPoint = points.find((item: any) => this.toBoolean(item?.is_default));
    const point = points.find((item: any) => this.recordId(item) === storedEmissionPoint)
        || points.find((item: any) => this.recordId(item) === preferredEmissionPointId)
        || defaultPoint
      || (points.length === 1 ? points[0] : null);
    if (!point) {
      this.setLiteDocumentSelection(this.recordId(establishment));
      return;
    }
    this.setLiteDocumentSelection(this.recordId(establishment), this.recordId(point));
  }

  private belongsToActiveBusiness(record: any): boolean {
    const business = this.activeBusinessId;
    const recordBusiness = this.referenceId(record?.business || record?.business_name);
    return !recordBusiness || !business || recordBusiness === business;
  }

  private isActiveRecord(record: any): boolean {
    const status = this.normalize(String(record?.status ?? ''));
    if (status) return ['ACTIVO', 'ACTIVE', '1', 'TRUE', 'SI', 'SÍ'].includes(status);
    return this.toBoolean(record?.active ?? record?.isactive ?? record?.is_active ?? true);
  }

  private recordId(record: any): string {
    return this.referenceId(record);
  }

  private extractRecordId(value: unknown): string {
    return this.referenceId(value);
  }

  /** Acepta tanto el identificador directo como una referencia Frappe. */
  private referenceId(value: unknown): string {
    if (value && typeof value === 'object') {
      const item = value as Record<string, unknown>;
      return String(
        item['name']
        ?? item['id']
        ?? item['value']
        ?? item['establishment']
        ?? item['emission_point']
        ?? item['code']
        ?? ''
      ).trim();
    }
    return String(value ?? '').trim();
  }

  private normalizeEnvironment(value: unknown): 'Pruebas' | 'Produccion' | '' {
    const normalized = this.normalize(String(value || ''));
    if (normalized.includes('PROD')) return 'Produccion';
    if (normalized.includes('PRUEB') || normalized === 'TEST') return 'Pruebas';
    return '';
  }

  private mergeFeatures(current: CompanyFeatures, received: Record<string, unknown>): CompanyFeatures {
    const next = { ...current };
    this.featureKeys.forEach((key) => {
      if (received[key] !== undefined) next[key] = this.toBoolean(received[key]);
    });
    return next;
  }

  private coerceOptionalBoolean(value: unknown): boolean | undefined {
    if (value === undefined || value === null || `${value}`.trim() === '') return undefined;
    const normalized = this.normalize(String(value));
    return value === true || normalized === '1' || normalized === 'TRUE' || normalized === 'SI';
  }

  private isEmissionFeature(feature?: CompanyFeatureKey): boolean {
    return feature === 'direct_invoice' || feature === 'generic_pos' || feature === 'credit_note';
  }

  private hasUnlimitedVouchers(plan: CompanyPlan): boolean {
    return plan.unlimited_authorized_vouchers === true
      || plan.unlimited_documents === true
      || Number(plan.remaining_authorized_vouchers ?? plan.remaining_authorized_documents) === -1;
  }

  private resolveBusinessMode(value: unknown): BusinessMode {
    const normalized = this.normalize(String(value || ''));
    // "Facturacion Simple" es el modelo comercial del nuevo backend Lite.
    // No debe caer en el modo FACTURADOR histórico solo porque contiene
    // la palabra FACTURACION.
    if (
      normalized === 'FACTURACION SIMPLE' ||
      normalized === 'FACTURADA SIMPLE' ||
      normalized === 'FACTURACION LITE'
    ) {
      return 'FACTURADA_LITE';
    }
    if (
      normalized === 'LITE' ||
      normalized === 'FACTURADA_LITE' ||
      normalized === 'FACTURADA LITE' ||
      normalized === 'FACTURADA-LITE' ||
      normalized.includes('LITE')
    ) {
      return 'FACTURADA_LITE';
    }

    if (
      normalized === 'FACTURADOR' ||
      normalized === 'FACTURACION' ||
      normalized === 'FACTURACION_ELECTRONICA' ||
      normalized.includes('FACTUR')
    ) {
      return 'FACTURADOR';
    }

    return 'RESTAURANTE';
  }

  private defaultFeaturesForMode(mode: BusinessMode): CompanyFeatures {
    if (mode === 'FACTURADA_LITE') {
      return {
        orders: false,
        tables: false,
        kitchen: false,
        cash_register: false,
        direct_invoice: true,
        credit_note: false,
        customers: true,
        products: true,
        additional_fields: true,
        inventory: false,
        restaurant: false,
        pos: false,
        restaurant_pos: false,
        generic_pos: false,
        pos_terminal: false,
        billing: false,
        api: false,
        gym: false,
        digital_menu: false
      };
    }

    return { ...RESTAURANT_FALLBACK };
  }

  /** Conserva únicamente los datos públicos que la pantalla de integración necesita. */
  private normalizeApiConfiguration(value: any): any | null {
    if (!value || typeof value !== 'object') return null;
    const enabled = this.toBoolean(value.enabled);
    const canView = value.can_view === undefined ? true : this.toBoolean(value.can_view);
    if (!canView) return { enabled, can_view: false, clients: [] };
    const clients = Array.isArray(value.clients)
      ? value.clients.map((client: any) => ({
          name: client?.name,
          client_name: client?.client_name,
          api_key: client?.api_key,
          status: client?.status,
          environment: client?.environment,
          rate_limit: client?.rate_limit,
          modified: client?.modified
        }))
      : [];
    return {
      enabled,
      can_view: true,
      base_url: value.base_url,
      authentication: value.authentication,
      clients
    };
  }

  private resolveBusinessModeFromFeatures(features: CompanyFeatures): BusinessMode {
    if (features.restaurant === true) return 'RESTAURANTE';
    // Billing y API-only usan la infraestructura Lite. La diferencia entre
    // ambos queda determinada por isApiOnlyMode, también basado únicamente
    // en las banderas del contexto.
    if (features.billing === true || features.api === true || features.direct_invoice === true || features.credit_note === true || features.generic_pos === true || features.pos_terminal === true) {
      return 'FACTURADA_LITE';
    }
    return 'RESTAURANTE';
  }

  private hasExplicitBillingFeature(features: unknown): boolean {
    if (!features || typeof features !== 'object') return false;
    const value = features as Partial<Record<CompanyFeatureKey, unknown>>;
    return this.coerceOptionalBoolean(value.billing) === true;
  }

  private normalizeRoles(value: unknown): string[] {
    const roles = Array.isArray(value) ? value : (value ? [value] : []);
    return roles.map(role => this.normalize(String(role))).filter(Boolean);
  }

  private hasAdminRole(roles: string[]): boolean {
    return roles.includes('SYSTEM MANAGER') || roles.includes('ADMINISTRATOR') || roles.includes('ADMINISTRADOR');
  }

  private normalize(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim();
  }
}
