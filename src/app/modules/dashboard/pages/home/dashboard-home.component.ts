import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { MenuService } from 'src/app/modules/layout/services/menu.service';
import { Observable, Subject, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap, takeUntil, tap } from 'rxjs/operators';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { CompanyService } from 'src/app/services/company.service';
import { FacturadaLiteDashboardService, LiteDashboard } from 'src/app/services/facturada-lite-dashboard.service';
import { InventoryService } from 'src/app/services/inventory.service';
import { OrdersService } from 'src/app/services/orders.service';
import { CASH_OPERATOR_PERMISSIONS } from 'src/app/core/utils/cash-register';
import { ApiPanelComponent } from '../../components/api-panel/api-panel.component';
import { SignatureOfferCardComponent } from 'src/app/shared/components/signature-offer-card/signature-offer-card.component';
import { AttentionListComponent } from '../../components/attention-list/attention-list.component';
import { BillingKpisComponent } from '../../components/billing-kpis/billing-kpis.component';
import { BillingPanelComponent } from '../../components/billing-panel/billing-panel.component';
import { DashboardHeroComponent } from '../../components/dashboard-hero/dashboard-hero.component';
import { OperationsPanelComponent } from '../../components/operations-panel/operations-panel.component';
import { PlanUsageCardComponent } from '../../components/plan-usage-card/plan-usage-card.component';
import { ServicePanelComponent } from '../../components/service-panel/service-panel.component';
import { DashboardLayout, resolveDashboardLayout } from '../../dashboard-view';
import {
  AttentionItem,
  CompanySummary,
  OperationsKind,
  OperationsMetrics,
  PlanSummary,
  RetailStockSummary,
  SignatureStatus
} from '../../dashboard.models';
import { parseCompanySummary, signatureStatus } from '../../utils/company-summary';
import { buildAttentionItems } from '../../utils/dashboard-attention';
import { toIsoDate, toNumber } from '../../utils/dashboard-values';
import { normalizeOperationsMetrics } from '../../utils/operations-metrics';
import { buildPlanSummary } from '../../utils/plan-summary';

type OperationsResult = { metrics: OperationsMetrics } | { error: unknown };

/**
 * Pantalla principal (`/dashboard/main`). Decide el panel con
 * `resolveDashboardLayout` y solo consulta los endpoints de ese panel.
 */
@Component({
  selector: 'app-dashboard-home',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    AttentionListComponent,
    DashboardHeroComponent,
    PlanUsageCardComponent,
    OperationsPanelComponent,
    BillingKpisComponent,
    BillingPanelComponent,
    ApiPanelComponent,
    ServicePanelComponent,
    SignatureOfferCardComponent
  ],
  templateUrl: './dashboard-home.component.html'
})
export class DashboardHomeComponent implements OnInit, OnDestroy {
  layout: DashboardLayout = { view: 'none', billingSummary: false };
  /** Evita mostrar "Sin panel disponible" mientras se carga la empresa. */
  ready = false;
  company: CompanySummary | null = null;
  signature: SignatureStatus = signatureStatus(null);
  plan: PlanSummary | null = null;
  attention: AttentionItem[] = [];

  operationsMetrics: OperationsMetrics | null = null;
  operationsLoading = false;
  operationsError = '';
  needsTerminal = false;
  retailStock: RetailStockSummary | null = null;

  liteDashboard: LiteDashboard | null = null;
  liteLoading = false;
  liteError = '';
  fromDate = '';
  toDate = '';
  readonly billingMonths = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
    .map((label, index) => ({ label, value: String(index + 1).padStart(2, '0') }));

  get billingYears(): string[] {
    const currentYear = Number(this.currentMonth.slice(0, 4));
    const selectedYear = Number(this.billingMonth.slice(0, 4));
    const oldestYear = Math.min(2000, selectedYear || currentYear);
    return Array.from({ length: currentYear - oldestYear + 1 }, (_, index) => String(currentYear - index));
  }

  selectBillingYear(value: string): void {
    if (!/^\d{4}$/.test(value) || Number(value) < 100 || value > this.currentMonth.slice(0, 4)) return;
    const month = `${value}-${this.billingMonth.slice(5, 7)}`;
    this.selectBillingMonth(month > this.currentMonth ? this.currentMonth : month);
  }

  get showBillingPeriod(): boolean {
    return this.layout.view === 'billing' || this.layout.view === 'api'
      || (this.layout.view === 'operations' && this.layout.billingSummary);
  }

  get billingMonth(): string {
    return this.fromDate.slice(0, 7);
  }

  get currentMonth(): string {
    return toIsoDate(new Date()).slice(0, 7);
  }

  get billingPeriodLabel(): string {
    if (!this.billingMonth) return '';
    const [year, month] = this.billingMonth.split('-').map(Number);
    return new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric' })
      .format(new Date(year, month - 1, 1));
  }

  get billingDateRangeLabel(): string {
    const format = (date: string) => date.split('-').reverse().join('/');
    return `${format(this.fromDate)} al ${format(this.toDate)}`;
  }

  selectBillingMonth(value: string): void {
    if (!this.showBillingPeriod || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)
      || value > this.currentMonth || value === this.billingMonth) return;
    const [year, month] = value.split('-').map(Number);
    if (year < 100) return;
    this.fromDate = toIsoDate(new Date(year, month - 1, 1));
    this.toDate = toIsoDate(new Date(year, month, 0));
    this.liteLoad$.next();
  }

  shiftBillingMonth(offset: number): void {
    const [year, month] = this.billingMonth.split('-').map(Number);
    if (!year || !month) return;
    this.selectBillingMonth(toIsoDate(new Date(year, month - 1 + offset, 1)).slice(0, 7));
  }

  private readonly destroy$ = new Subject<void>();
  private readonly operationsLoad$ = new Subject<void>();
  private readonly liteLoad$ = new Subject<void>();
  /** Cobros, facturas, aperturas y cierres cambian las ventas y la caja del turno. */
  private readonly onRestaurantDataChanged = () => {
    if (this.layout.view === 'operations') this.loadOperations();
  };

  constructor(
    public capabilities: CompanyCapabilitiesService,
    private companyService: CompanyService,
    private ordersService: OrdersService,
    private liteDashboardService: FacturadaLiteDashboardService,
    private inventoryService: InventoryService,
    private router: Router,
    public menuService: MenuService
  ) {}

  ngOnInit(): void {
    this.layout = this.resolveLayout();
    if (this.redirectKitchen()) return;

    this.operationsLoad$.pipe(
      tap(() => {
        this.operationsLoading = true;
        this.operationsError = '';
      }),
      switchMap(() => this.fetchOperations()),
      takeUntil(this.destroy$)
    ).subscribe((result) => this.applyOperations(result));

    this.liteLoad$.pipe(
      tap(() => {
        this.liteLoading = true;
        this.liteError = '';
      }),
      switchMap(() => this.liteDashboardService
        .getDashboard(this.fromDate, this.toDate, this.capabilities.activeBusinessId || undefined)
        .pipe(
          map((dashboard): LiteDashboard | Error => dashboard),
          catchError((error) => of(new Error(this.readErrorMessage(error, 'No se pudo cargar el resumen de comprobantes.'))))
        )),
      takeUntil(this.destroy$)
    ).subscribe((result) => {
      this.liteLoading = false;
      if (result instanceof Error) {
        this.liteDashboard = null;
        this.liteError = result.message;
      } else {
        this.liteDashboard = result;
      }
      this.refreshPlan();
      this.refreshAttention();
    });

    window.addEventListener('facturada:restaurant-data-changed', this.onRestaurantDataChanged);
    this.loadCompanyAndView();
  }

  ngOnDestroy(): void {
    window.removeEventListener('facturada:restaurant-data-changed', this.onRestaurantDataChanged);
    this.destroy$.next();
    this.destroy$.complete();
  }

  get businessName(): string {
    const business = this.capabilities.activeBusiness || {};
    return String(
      this.company?.name || business.business_name || business.businessname || business.name || 'Empresa activa'
    );
  }

  get logo(): string | null {
    return this.capabilities.activeBusiness?.logo || null;
  }

  /** La caja aplica a Restaurante y a POS con `cash_register`. */
  get showCash(): boolean {
    return this.capabilities.isEnabled('restaurant') || this.capabilities.isEnabled('cash_register');
  }

  /** El Cajero ve su turno; el plan interesa a quien administra o factura. */
  get showPlanCard(): boolean {
    if (this.layout.view === 'billing') return true;
    return this.layout.view === 'operations' && this.capabilities.dashboardScreen !== 'cashier_shift';
  }

  /** Sin panel asignado: se ofrecen los accesos del menú en lugar de una pantalla sin salida. */
  get fallbackLinks(): { label: string; route: string }[] {
    return this.menuService.quickActions
      .filter((item) => !!item.route && item.route !== '/dashboard/main')
      .map((item) => ({ label: String(item.label || item.route), route: String(item.route) }));
  }

  get heroCashOpen(): boolean | null {
    if (this.layout.view !== 'operations' || !this.showCash || !this.operationsMetrics) return null;
    return this.operationsMetrics.cash.isOpen;
  }

  /** De qué trata el panel, en palabras de quien lo usa. */
  get heroSubtitle(): string {
    switch (this.layout.view) {
      case 'api': return 'Facturación electrónica por API';
      case 'billing': return 'Facturación electrónica del negocio';
      case 'service': return 'Mesas y pedidos de tu turno';
      default:
        if (this.capabilities.dashboardScreen === 'cashier_shift') return 'Tu turno de hoy';
        return this.operationsKind === 'restaurant'
          ? 'Resumen de hoy: ventas, caja y órdenes'
          : 'Resumen de hoy: ventas y caja';
    }
  }

  /** Lo que puede abrir quien mira; las rutas destino exigen esos permisos. */
  get canOperateCash(): boolean {
    return CASH_OPERATOR_PERMISSIONS.some((permission) => this.capabilities.hasPermission(permission));
  }

  get canSeeOrders(): boolean {
    return this.capabilities.isEnabled('orders') && this.capabilities.hasPermission('restaurant.orders.read');
  }

  get canReadInvoices(): boolean {
    return this.capabilities.hasPermission('billing.read')
      && (['direct_invoice', 'generic_pos', 'api'] as const).some((feature) => this.capabilities.isEnabled(feature));
  }

  /** Oferta de renovación: firma vencida o por vencer, solo para quien puede gestionarla. */
  get showSignatureOffer(): boolean {
    const sig = this.signature;
    if (!sig || sig.missing || this.layout.view === 'service') return false;
    return (sig.expired || (sig.daysLeft !== null && sig.daysLeft <= 30)) && this.capabilities.hasPermission('business.settings.manage');
  }

  /** «Todo en orden» solo cuando terminó de cargar todo lo que se revisa. */
  get attentionSettled(): boolean {
    if (!this.ready) return false;
    if (this.layout.view === 'operations' && (this.operationsLoading || (!this.operationsMetrics && !this.needsTerminal))) return false;
    if (this.showBillingPeriod && (this.liteLoading || !this.liteDashboard)) return false;
    return !this.retailStock?.loading;
  }

  onPeriodChange(): void {
    if (!this.fromDate || !this.toDate || this.fromDate > this.toDate) return;
    this.liteLoad$.next();
  }

  refreshLite(): void {
    this.liteLoad$.next();
  }

  private get operationsKind(): OperationsKind {
    return this.capabilities.isEnabled('restaurant') ? 'restaurant' : 'pos';
  }

  private resolveLayout(): DashboardLayout {
    return resolveDashboardLayout({
      screen: this.capabilities.dashboardScreen,
      restaurant: this.capabilities.isEnabled('restaurant'),
      pos: this.capabilities.isEnabled('pos'),
      billing: this.capabilities.isEnabled('billing'),
      apiOnly: this.capabilities.isApiOnlyMode
    });
  }

  /** Cocina tiene su propia pantalla en tiempo real. */
  private redirectKitchen(): boolean {
    if (this.layout.view !== 'kitchen') return false;
    this.router.navigate(['/dashboard/orders-realtime']);
    return true;
  }

  /**
   * `get_lite_setup` trae la firma (el contexto de usuario no la incluye).
   * En Restaurante además se refresca el contexto, como hacía el panel anterior.
   */
  private loadCompanyAndView(): void {
    const business = this.capabilities.activeBusinessId || undefined;
    const setup$ = this.companyService.getLiteSetup(business).pipe(catchError(() => of(null)));
    const refreshContext = !business || this.capabilities.isEnabled('restaurant');
    const context$: Observable<unknown> = refreshContext
      ? this.companyService.get_empresa(business).pipe(catchError(() => of(null)))
      : of(null);

    forkJoin({ setup: setup$, context: context$ })
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ setup, context }) => {
        if (context) this.capabilities.setFromResponse(context);
        if (setup) this.capabilities.setLiteSetupState(setup);
        this.company = parseCompanySummary(setup);
        this.signature = signatureStatus(this.company);
        this.layout = this.resolveLayout();
        this.refreshPlan();
        this.ready = true;
        if (this.redirectKitchen()) return;
        this.loadViewData();
      });
  }

  private loadViewData(): void {
    const { view, billingSummary } = this.layout;
    if (view === 'operations') this.loadOperations();
    if (view === 'billing' || view === 'api' || billingSummary) {
      if (!this.fromDate || !this.toDate) this.initializeMonthRange();
      this.liteLoad$.next();
    }
    this.refreshAttention();
  }

  /**
   * Un operativo con varios terminales debe elegir uno para ver su turno;
   * Gerente/Administrador ven el agregado del negocio.
   */
  private loadOperations(): void {
    const isManager = this.capabilities.hasPermission('*')
      || this.capabilities.hasPermission('restaurant.manage')
      || this.capabilities.hasPermission('billing.manage');
    this.needsTerminal = this.capabilities.usesPosTerminalModel
      && this.capabilities.needsPosTerminalSelection
      && !isManager;
    if (this.needsTerminal) {
      this.refreshAttention();
      return;
    }
    this.operationsLoad$.next();
    // Alerta de stock para quien opera una tienda (Retail): el cajero y también
    // quien administra, siempre que pueda consultar inventario.
    if (this.capabilities.isRetailPos && this.capabilities.isEnabled('inventory') && this.capabilities.hasPermission('inventory.read')) {
      this.loadRetailStock();
    }
  }

  private fetchOperations(): Observable<OperationsResult> {
    const kind = this.operationsKind;
    return this.ordersService.get_dashboard_metrics().pipe(
      map((response): OperationsResult => ({ metrics: normalizeOperationsMetrics(response, kind) })),
      catchError((error) => of({ error }))
    );
  }

  private applyOperations(result: OperationsResult): void {
    this.operationsLoading = false;
    if ('metrics' in result) {
      this.operationsMetrics = result.metrics;
    } else {
      this.operationsMetrics = null;
      this.operationsError = this.isTerminalError(result.error)
        ? 'Selecciona un terminal POS válido para ver las métricas.'
        : 'No se pudieron cargar las métricas del dashboard.';
    }
    this.refreshAttention();
  }

  /** Bajo stock y agotados de la bodega activa en un POS Retail. */
  private loadRetailStock(): void {
    this.retailStock = { loading: true, lowStock: 0, outOfStock: 0 };
    this.inventoryService.getStockSummary().pipe(takeUntil(this.destroy$)).subscribe({
      next: (response: any) => {
        const data = response?.message?.data ?? response?.data ?? response ?? {};
        const products: any[] = Array.isArray(data?.products) ? data.products : (Array.isArray(data) ? data : []);
        const outOfStock = data?.out_of_stock_items ?? data?.out_of_stock_products;
        this.retailStock = {
          loading: false,
          lowStock: toNumber(data?.low_stock_items ?? data?.low_stock_products ?? products.filter((item) => item?.is_low_stock).length),
          outOfStock: Array.isArray(outOfStock)
            ? outOfStock.length
            : toNumber(outOfStock ?? products.filter((item) => item?.is_out_of_stock).length)
        };
        this.refreshAttention();
      },
      error: () => {
        this.retailStock = { loading: false, lowStock: 0, outOfStock: 0 };
        this.refreshAttention();
      }
    });
  }

  private refreshPlan(): void {
    this.plan = buildPlanSummary(this.capabilities.plan, this.liteDashboard?.plan ?? null);
  }

  private refreshAttention(): void {
    const metrics = this.operationsMetrics;
    const cashClosed = this.layout.view === 'operations'
      && this.showCash
      && !!metrics
      && !metrics.cash.isOpen;
    // Rechazadas y en proceso solo del mes en curso: lo de otro mes elegido no es «para hoy».
    const sales = this.liteDashboard && this.billingMonth === this.currentMonth ? this.liteDashboard.sales : null;
    const inventoryReadable = this.capabilities.isEnabled('inventory') && this.capabilities.hasPermission('inventory.read');
    const retail = this.retailStock && !this.retailStock.loading ? this.retailStock : null;
    const liteLowStock = inventoryReadable && this.liteDashboard ? this.liteDashboard.inventory.low_stock_items : null;

    this.attention = buildAttentionItems({
      view: this.layout.view,
      signature: this.signature,
      cashClosed,
      plan: this.plan,
      showPlan: this.showPlanCard,
      rejected: sales ? sales.rejected_count : null,
      pending: sales ? sales.pending_count : null,
      lowStock: retail ? retail.lowStock : liteLowStock,
      outOfStock: retail ? retail.outOfStock : null,
      billingError: this.liteError,
      can: {
        openCash: this.canOperateCash,
        manageSettings: this.capabilities.hasPermission('business.settings.manage'),
        readInvoices: this.canReadInvoices,
        readInventory: inventoryReadable
      }
    });
  }

  private initializeMonthRange(): void {
    const now = new Date();
    this.fromDate = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
    this.toDate = toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  }

  private isTerminalError(error: any): boolean {
    const message = String(
      error?.error?._server_messages ?? error?.error?.message ?? error?.error?.exc ?? error?.message ?? ''
    ).toLowerCase();
    return message.includes('terminal');
  }

  private readErrorMessage(error: any, fallback: string): string {
    const message = error?.error?.message ?? error?.message;
    return typeof message === 'string' && message.trim() ? message : fallback;
  }
}
