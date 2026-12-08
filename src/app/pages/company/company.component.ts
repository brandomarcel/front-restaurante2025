import { CommonModule } from '@angular/common';
import { Component, DoCheck, OnInit } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgxSpinnerService } from 'ngx-spinner';
import { catchError, finalize, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { OnlyNumbersDirective } from 'src/app/core/directives/only-numbers.directive';
import { CompanyService } from 'src/app/services/company.service';
import { AlertService } from '../../core/services/alert.service';
import { UtilsService } from '../../core/services/utils.service';
import { CompanyCapabilitiesService, CompanyPlan } from 'src/app/core/services/company-capabilities.service';
import { MenuService } from 'src/app/modules/layout/services/menu.service';
import { SignatureOfferCardComponent } from 'src/app/shared/components/signature-offer-card/signature-offer-card.component';
import { PlanOverviewComponent } from './plan-overview/plan-overview.component';

interface CertificateInfo {
  subject?: string;
  issuer?: string;
  serialNumber?: string;
  validFrom?: string;
  validTo?: string;
  notAfter?: string;
  status?: string;
  lastError?: string;
  keyUsage?: string;
}

type LiteSettingsTab = 'general' | 'tax-profile' | 'certificate' | 'plan' | 'establishments' | 'emission-points' | 'sequences' | 'pos-terminals' | 'readiness' | 'api';

@Component({
  selector: 'app-company',
  imports: [CommonModule, FormsModule, ReactiveFormsModule, RouterLink, OnlyNumbersDirective, PlanOverviewComponent, SignatureOfferCardComponent],
  templateUrl: './company.component.html',
  styleUrl: './company.component.scss'
})
export class CompanyComponent implements OnInit, DoCheck {
  form!: FormGroup;
  companyId = '';
  submitted = false;
  isLoadingCompany = false;
  isSaving = false;
  currentPlan: CompanyPlan | null = null;
  businesses: any[] = [];
  liteEstablishments: any[] = [];
  liteEmissionPoints: any[] = [];
  liteSequences: any[] = [];
  activeInvoiceSequence: any | null = null;
  liteSequenceError = '';
  /** Valores confirmados por get_lite_setup; se usan para detectar cambios pendientes. */
  private savedLiteEstablishmentCode = '';
  private savedLiteEmissionPointCode = '';

  /** Configuración de integración devuelta por get_user_context. Es solo de lectura. */
  apiConfiguration: any | null = null;
  apiConfigurationLoading = false;
  apiConfigurationError = '';
  apiConfigurationAccessDenied = false;
  private apiConfigurationBusiness = '';
  private loadedCompanyBusiness = '';

  ambiente: 'PRUEBAS' | 'PRODUCCION' = 'PRUEBAS';
  /** Empresa de demostración: solo factura en Pruebas (el backend lo exige). */
  isDemo = false;
  readonly demoProductionMessage = 'Esta es una empresa de demostración: solo puede facturar en el ambiente de Pruebas.';

  logoFile: File | null = null;
  logoPreview: string | null = null;
  logoFileName: string | null = null;

  firmaFile: File | null = null;
  firmaFileName: string | null = null;
  private previousCertificateReference = '';
  private previousCertificateInfo?: CertificateInfo;
  certificateConfigured = false;
  showClave = false;

  certInfo?: CertificateInfo;

  isDraggingLogo = false;
  isDraggingFirma = false;

  constructor(
    private fb: FormBuilder,
    private service: CompanyService,
    private alertService: AlertService,
    private utilsService: UtilsService,
    private spinner: NgxSpinnerService,
    public capabilities: CompanyCapabilitiesService,
    private menuService: MenuService,
    private router: Router
  ) { }

  ngOnInit(): void {
    this.initForm();
    this.apiConfiguration = this.capabilities.apiConfiguration;
    this.loadCompanyInfo();
    this.loadApiConfiguration();
  }

  ngDoCheck(): void {
    const business = String(this.capabilities.activeBusinessId || localStorage.getItem('active_business') || '').trim();
    if (business !== this.loadedCompanyBusiness && !this.isLoadingCompany) {
      this.resetLiteEmissionView();
      // Empresa vacía en caliente = cierre de sesión en curso: limpiar sin alertar
      if (business) this.loadCompanyInfo();
      else this.loadedCompanyBusiness = '';
    }
    if (business !== this.apiConfigurationBusiness && !this.apiConfigurationLoading
      && !(this.apiConfigurationAccessDenied && !business)) {
      this.loadApiConfiguration();
    }
  }

  get f() {
    return this.form.controls;
  }

  get hasFirmaAvailable(): boolean {
    return !!(this.firmaFile || `${this.form.value?.urlfirma || ''}`.trim());
  }

  get activeSettingsTab(): LiteSettingsTab {
    const path = this.router.url.split('?')[0];
    if (path.endsWith('/tax-profile')) return 'tax-profile';
    if (path.endsWith('/certificate')) return 'certificate';
    if (path.endsWith('/plan')) return 'plan';
    if (path.endsWith('/establishments')) return 'establishments';
    if (path.endsWith('/emission-points')) return 'emission-points';
    if (path.endsWith('/sequences')) return 'sequences';
    if (path.endsWith('/pos-terminals')) return 'pos-terminals';
    if (path.endsWith('/readiness')) return 'readiness';
    if (path.endsWith('/api') || path.endsWith('/api-clients') || path.endsWith('/api-logs')) return 'api';
    return 'general';
  }

  get apiConfigurationEnabled(): boolean {
    return this.apiConfiguration?.enabled === true;
  }

  /** Recarga el contexto del negocio activo y reemplaza por completo la vista API. */
  loadApiConfiguration(): void {
    const business = String(this.capabilities.activeBusinessId || localStorage.getItem('active_business') || '').trim();
    this.apiConfigurationBusiness = business;
    this.apiConfiguration = null;
    this.apiConfigurationError = '';
    this.apiConfigurationAccessDenied = false;
    // Evita que una configuración cacheada de otra respuesta aparezca
    // mientras se carga el contexto actual.
    this.capabilities.setApiConfiguration(null);
    if (!business) return;

    this.apiConfigurationLoading = true;
    this.service.getLiteContext(business).pipe(finalize(() => {
      this.apiConfigurationLoading = false;
    })).subscribe({
      next: (context: any) => {
        // Ignorar respuestas tardías de otra empresa.
        const responseBusiness = context?.business;
        const responseBusinessId = typeof responseBusiness === 'string'
          ? responseBusiness
          : responseBusiness?.name || responseBusiness?.business;
        const activeBusiness = String(this.capabilities.activeBusinessId || localStorage.getItem('active_business') || '').trim();
        if (responseBusinessId && activeBusiness && String(responseBusinessId).trim() !== activeBusiness) return;
        // El contrato actual entrega api_configuration directamente en
        // response.message. Usamos también el fallback data para tolerar
        // respuestas transitorias, y siempre sanitizamos antes de guardar.
        const contextConfiguration = context?.api_configuration ?? context?.data?.api_configuration;
        if (contextConfiguration !== undefined) this.capabilities.setApiConfiguration(contextConfiguration);
        // CompanyCapabilitiesService sanitiza el contexto antes de persistirlo:
        // nunca conservar accidentalmente un secret_key recibido por backend.
        const configuration = this.capabilities.apiConfiguration;
        this.apiConfiguration = configuration && typeof configuration === 'object'
          ? configuration
          : { enabled: false, can_view: false, clients: [] };
        try {
          const user = JSON.parse(localStorage.getItem('user') || '{}');
          this.menuService.setMenuForRoles(Array.isArray(user?.roles) ? user.roles : []);
        } catch {
          // El contexto queda disponible aunque no exista el perfil local.
        }
      },
      error: (error: any) => {
        this.apiConfiguration = null;
        this.capabilities.setApiConfiguration(null);
        this.apiConfigurationAccessDenied = Number(error?.status || error?.error?.status || 0) === 403;
        this.apiConfigurationError = this.apiConfigurationAccessDenied
          ? 'No tiene permisos para consultar la integración API de este negocio.'
          : (this.readBackendError(error) || 'No se pudo cargar la configuración API.');
      }
    });
  }

  get activeSettingsTitle(): string {
    const titles: Record<LiteSettingsTab, string> = {
      general: 'Resumen',
      'tax-profile': 'Datos tributarios',
      certificate: 'Firma electrónica',
      plan: 'Plan',
      establishments: 'Establecimientos',
      'emission-points': 'Puntos de emisión',
      sequences: 'Secuencias oficiales',
      'pos-terminals': 'Terminales POS',
      readiness: 'Resumen',
      api: 'Integración API'
    };
    return titles[this.activeSettingsTab];
  }

  /** Para qué sirve la sección, bajo su título. */
  get activeSettingsDescription(): string {
    const descriptions: Partial<Record<LiteSettingsTab, string>> = {
      'tax-profile': 'Cómo aparece tu empresa en los comprobantes y ante el SRI.',
      certificate: 'El archivo con el que FacturADA firma tus comprobantes ante el SRI.',
      plan: 'Tu suscripción y el consumo de comprobantes.'
    };
    return descriptions[this.activeSettingsTab] || '';
  }

  // ------------------ Cambios sin guardar ------------------

  /** Campos que el usuario edita en Datos tributarios; el resto lo define el backend. */
  private static readonly EDITABLE_FIELDS = [
    'businessname', 'trade_name', 'phone', 'address', 'email', 'tax_regime', 'obliged_accounting', 'withholding_agent'
  ];
  private savedValues: Record<string, unknown> = {};

  private editableValues(): Record<string, unknown> {
    const raw = this.form.getRawValue();
    return Object.fromEntries(CompanyComponent.EDITABLE_FIELDS.map((key) => [key, raw[key] ?? '']));
  }

  /** Toma los valores actuales como guardados (al cargar y tras guardar). */
  private markSaved(): void {
    this.savedValues = this.editableValues();
  }

  get hasUnsavedChanges(): boolean {
    if (this.logoFile || this.firmaFile || `${this.form.get('clave')?.value || ''}`.trim()) return true;
    const current = this.editableValues();
    return CompanyComponent.EDITABLE_FIELDS.some((key) => `${current[key]}` !== `${this.savedValues[key] ?? ''}`);
  }

  /** Vuelve a los valores guardados sin tocar el backend. */
  discardChanges(): void {
    if (this.isSaving) return;
    this.form.patchValue(this.savedValues, { emitEvent: false });
    if (this.firmaFile) this.removeFirma();
    if (this.logoFile) this.removeLogo();
    this.form.get('clave')?.reset('', { emitEvent: false });
    this.submitted = false;
    this.updateClaveValidation();
  }

  get businessModeLabel(): string {
    const labels: Record<string, string> = {
      RESTAURANTE: 'Restaurante / POS',
      FACTURADOR: 'Facturador',
      FACTURADA_LITE: 'FacturADA Lite'
    };
    return labels[`${this.form.get('business_mode')?.value || ''}`] || '—';
  }

  showSettingsSection(...sections: LiteSettingsTab[]): boolean {
    return sections.includes(this.activeSettingsTab);
  }

  get requiresCertificatePassword(): boolean {
    return this.isLiteMode ? !!this.firmaFile : this.hasFirmaAvailable;
  }

  get certificateStatusLabel(): string {
    const backendStatus = this.certInfo?.status?.trim();
    if (backendStatus) return backendStatus;
    if (!this.certificateConfigured) return 'No configurado';
    return 'Pendiente de validar';
  }

  get certificateStatusClasses(): string {
    const status = this.normalizeStatus(this.certificateStatusLabel);
    if (status === 'VIGENTE') return 'tone-ok border-success-500/30';
    if (status === 'POR VENCER') return 'tone-warn border-warning-500/30';
    if (status === 'NO CONFIGURADO' || status === 'VENCIDO' || status === 'NO VIGENTE' || status === 'ERROR DE LECTURA') return 'tone-danger border-danger-500/30';
    return 'bg-muted text-muted-foreground border-border';
  }

  get certificateDaysRemaining(): number | null {
    const raw = this.certInfo?.validTo;
    if (!raw) return null;
    const date = this.parseCertificateDate(raw);
    if (!date) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.ceil((date.getTime() - today.getTime()) / 86400000);
  }

  get certificateIsBlocking(): boolean {
    const status = this.normalizeStatus(this.certificateStatusLabel);
    return ['NO CONFIGURADO', 'VENCIDO', 'NO VIGENTE', 'ERROR DE LECTURA'].includes(status) || !!this.certInfo?.lastError;
  }

  get certificateBlockingMessage(): string {
    if (this.certInfo?.lastError) return this.certInfo.lastError;
    if (this.normalizeStatus(this.certificateStatusLabel) === 'NO VIGENTE' && this.certInfo?.validFrom) {
      return `La firma estará vigente desde el ${this.formatCertificateDateTime(this.certInfo.validFrom)}. Si esa hora ya pasó, actualiza la página para consultar su estado.`;
    }
    return 'Revisa el estado del certificado y carga uno vigente.';
  }

  formatCertificateDateTime(value?: string): string {
    if (!value) return '—';
    const date = new Date(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value.replace(' ', 'T')}Z`);
    if (Number.isNaN(date.getTime())) return this.formatCertificateDate(value);
    return new Intl.DateTimeFormat('es-EC', {
      timeZone: 'America/Guayaquil', day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).format(date) + ' (hora de Ecuador continental)';
  }

  formatCertificateDate(value?: string): string {
    const raw = `${value || ''}`.trim();
    if (!raw) return '—';
    const datePart = raw.split(/[T ]/)[0];
    return this.formatPlanDate(datePart);
  }

  get isLiteMode(): boolean {
    // La infraestructura tributaria nueva es compartida por FacturADA Lite,
    // FacturADA Restaurante y negocios que únicamente habilitan API. No se
    // decide por el nombre comercial del modo, sino por sus capacidades.
    return this.capabilities.isLiteMode
      || this.capabilities.isEnabled('restaurant')
      || this.capabilities.isEnabled('billing')
      || this.capabilities.isEnabled('api')
      || this.apiConfigurationEnabled;
  }

  get activeBusiness(): any | null {
    return this.capabilities.activeBusiness;
  }

  get canEditLiteSetup(): boolean {
    return !this.isLiteMode || this.capabilities.canManageBusinessSetup;
  }

  get hasValidLiteInvoiceSequence(): boolean {
    return !!this.activeInvoiceSequence && !this.liteSequenceError;
  }

  get hasPendingLiteEmissionConfiguration(): boolean {
    if (!this.isLiteMode) return false;
    return this.previewEnvironment !== this.ambiente;
  }

  get selectedLiteEstablishmentCode(): string {
    return String(this.selectedLiteEstablishment?.establishment_code || '').trim();
  }

  get selectedLiteEmissionPointCode(): string {
    return String(this.selectedLiteEmissionPoint?.emission_point_code || '').trim();
  }

  get liteSequenceCurrentNumber(): number | null {
    const value = this.activeInvoiceSequence?.current_number;
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : null;
  }

  initForm(): void {
    this.form = this.fb.group({
      businessname: ['', Validators.required],
      business_name: [''],
      legal_name: [''],
      trade_name: [''],
      ruc: ['', [Validators.required, Validators.pattern(/^\d{13}$/)]],
      ambiente: [false],
      address: ['', Validators.required],
      phone: ['', Validators.required],
      email: ['', [Validators.required, Validators.email]],
      business_mode: [{ value: 'RESTAURANTE', disabled: true }, Validators.required],
      establishmentcode: ['', [Validators.required, Validators.pattern(/^\d{3}$/)]],
      emissionpoint: ['', [Validators.required, Validators.pattern(/^\d{3}$/)]],
      selected_establishment: [''],
      selected_emission_point: [''],
      establishment_name: ['Matriz'],
      emission_point_name: ['Caja 001'],
      current_number: [0, [Validators.min(0)]],
      sequence_environment: ['PRUEBAS'],
      invoiceseq_prod: ['', Validators.required],
      invoiceseq_pruebas: ['', Validators.required],
      ncseq_pruebas: ['', Validators.required],
      ncseq_prod: ['', Validators.required],
      logo: [''],
      urlfirma: [''],
      clave: [''],
      service_base_url: [''],
      obligado_a_llevar_contabilidad: ['NO', Validators.required],
      obliged_accounting: [false],
      special_taxpayer_number: [{ value: '', disabled: true }],
      tax_regime: ['Régimen General', Validators.required],
      withholding_agent: [false],
      emission_type: ['Normal'],
      invoice_xml_version: ['2.1.0'],
      software_provider_ruc: ['', Validators.pattern(/^\d{13}$/)],
      enable_provider_ruc: [false],
      // Se muestra únicamente el valor administrado por backend.
      provider_ruc: ['']
    });
  }

  loadCompanyInfo(): void {
    this.isLoadingCompany = true;
    const activeBusiness = this.capabilities.activeBusinessId
      || localStorage.getItem('active_business')
      || localStorage.getItem('businessId')
      || '';
    if (!activeBusiness) {
      this.loadedCompanyBusiness = '';
      this.isLoadingCompany = false;
      this.alertService.error('No hay una empresa activa. Selecciona una empresa desde el inicio de sesión.');
      return;
    }
    // Marcar la solicitud para no convertir un error HTTP en un ciclo de
    // peticiones desde ngDoCheck. Si el negocio cambia, su ID será distinto y
    // se disparará una nueva consulta limpia.
    this.loadedCompanyBusiness = activeBusiness;
    this.service.getLiteSetup(activeBusiness).pipe(finalize(() => {
      this.isLoadingCompany = false;
    })).subscribe({
      next: (response: any) => {
        // Ignorar una respuesta que terminó después de que el usuario cambió
        // de negocio. Así nunca se mezclan listas o selecciones entre empresas.
        if (activeBusiness !== String(this.capabilities.activeBusinessId || '').trim()) return;
        const setupData = response?.data ?? response?.message?.data ?? response ?? {};
        this.capabilities.setLiteSetupState(setupData);
        this.currentPlan = this.capabilities.plan;
        this.businesses = Array.isArray(this.capabilities.businesses) ? this.capabilities.businesses : [];
        const company = this.service.normalizeLiteSetup(setupData);
        if (!company) return;

        this.companyId = company.name || company.business || this.capabilities.businessId || '';
        this.isDemo = setupData?.business?.is_demo === true || setupData?.business?.is_demo === 1;
        // En Lite la fuente de verdad es tax_profile.environment. El servicio
        // ya lo normaliza a `environment`/`ambiente`, pero mantenemos el
        // fallback para respuestas parciales y formatos antiguos.
        const taxProfileEnvironment = setupData?.tax_profile?.environment
          ?? setupData?.tax_profile?.ambiente;
        const ambiente = this.normalizeEnvironment(
          taxProfileEnvironment ?? company.environment ?? company.ambiente
        );
        const ambienteBool = ambiente === 'PRODUCCION';

        this.form.patchValue({
          ...company,
          ambiente: ambienteBool,
          logo: company.logo || '',
          urlfirma: company.urlfirma || company.certificate_reference || '',
          service_base_url: company.service_base_url || '',
          business_mode: this.normalizeBusinessMode(company.business_mode),
          obligado_a_llevar_contabilidad: this.normalizeContabilidad(company.obligado_a_llevar_contabilidad),
          obliged_accounting: this.normalizeCheck(company.obliged_accounting ?? company.obligado_a_llevar_contabilidad),
          special_taxpayer_number: company.special_taxpayer_number || '',
          tax_regime: this.normalizeTaxRegime(company.tax_regime),
          withholding_agent: this.normalizeCheck(company.withholding_agent),
          emission_type: company.emission_type || 'Normal',
          invoice_xml_version: company.invoice_xml_version || '2.1.0',
          software_provider_ruc: company.software_provider_ruc || '',
          enable_provider_ruc: this.normalizeCheck(company.enable_provider_ruc),
          provider_ruc: company.provider_ruc || company.software_provider_ruc || ''
        });
        const hasCertificatePassword = company.has_certificate_password;
        this.certificateConfigured = hasCertificatePassword !== undefined && hasCertificatePassword !== null
          ? this.normalizeCheck(hasCertificatePassword)
          : !!`${company.urlfirma || company.certificate_reference || ''}`.trim();
        this.updateProviderRucValidation();

        this.applyCertificateInfo(company);

        this.ambiente = ambienteBool ? 'PRODUCCION' : 'PRUEBAS';
        this.liteEstablishments = Array.isArray(setupData?.establishments) ? setupData.establishments : [];
        this.liteEmissionPoints = Array.isArray(setupData?.emission_points) ? setupData.emission_points : [];
        this.liteSequences = Array.isArray(setupData?.sequences) ? setupData.sequences : [];
        this.syncLiteDocumentSelection();
        this.syncSavedLiteEmissionConfiguration(setupData);
        this.updateLiteInvoiceSequence(this.ambiente);
        this.form.patchValue({ sequence_environment: this.ambiente }, { emitEvent: false });
        // Mantener sincronizados el indicador global, POS, facturación y el
        // menú de perfil al entrar directamente a Configuración.
        localStorage.setItem('ambiente', this.ambiente);
        this.utilsService.cambiarAmbiente(this.ambiente);
        this.logoPreview = company.logo || null;
        this.updateClaveValidation();
        this.markSaved();
      },
      error: (error: any) => {
        if (error?.status === 403 && !this.isPermissionError(error)) {
          localStorage.removeItem('active_business');
          localStorage.removeItem('businessId');
        }
        this.alertService.error(this.readBackendError(error) || 'No se pudo cargar la información de la empresa');
      }
    });
  }

  get planName(): string {
    return this.currentPlan?.plan_name || this.currentPlan?.plan || 'Sin plan activo';
  }

  get planStatus(): string {
    return `${this.currentPlan?.status || 'SIN PLAN'}`.toUpperCase();
  }

  get hasCurrentPlan(): boolean {
    return !!this.currentPlan;
  }

  get liteSetupReady(): boolean | null {
    return this.capabilities.liteSetupReady;
  }

  /**
   * El backend puede marcar el setup como listo antes de que el perfil de
   * firma se haya cargado en el contexto de la pantalla. Para la interfaz,
   * una empresa no está lista para emitir hasta que ambas condiciones se
   * cumplan.
   */
  get effectiveLiteSetupReady(): boolean | null {
    if (this.liteSetupReady === null || this.liteSetupReady === undefined) return this.liteSetupReady;
    if (!this.certificateConfigured || this.certificateIsBlocking) return false;
    return this.liteSetupReady;
  }

  get liteSetupMissing(): string[] {
    return this.capabilities.liteSetupMissing;
  }

  get liteSetupMissingLabel(): string {
    const labels: Record<string, string> = {
      tax_profile: 'Perfil tributario',
      establishment: 'Establecimiento',
      emission_point: 'Punto de emisión',
      invoice_sequence: 'Secuencia de factura',
      sequence: 'Secuencia de factura',
      certificate: 'Firma electrónica',
      electronic_certificate: 'Firma electrónica',
      signature: 'Firma electrónica',
      logo: 'Logo de la empresa'
    };
    return this.liteSetupMissing.map((item) => {
      const key = this.normalizeStatus(item).toLowerCase();
      return labels[key] || item;
    }).join(', ');
  }

  get liteSetupNeedsCertificate(): boolean {
    return !this.certificateConfigured
      || this.hasLiteSetupMissing('certificate', 'electronic_certificate', 'signature', 'certificate_reference');
  }

  /**
   * Pasos mínimos para emitir. Cada paso se considera completo solo si el
   * backend no lo reporta como pendiente y existe el dato en el contexto.
   */
  get setupSteps(): { label: string; hint: string; done: boolean; route: string }[] {
    const establishments = this.capabilities.activeEstablishments;
    const hasPoints = establishments.some((item: any) => this.capabilities.activeEmissionPointsFor(item).length > 0);
    return [
      { label: 'Datos tributarios', hint: 'Razón social, RUC y régimen', done: !this.hasLiteSetupMissing('tax_profile'), route: '/settings/lite/tax-profile' },
      { label: 'Firma electrónica', hint: 'Archivo .p12 o .pfx vigente', done: !this.liteSetupNeedsCertificate && !this.certificateIsBlocking, route: '/settings/lite/certificate' },
      { label: 'Establecimiento', hint: 'Tu matriz o sucursal', done: !this.hasLiteSetupMissing('establishment') && establishments.length > 0, route: '/settings/lite/establishments' },
      { label: 'Punto de emisión', hint: 'La caja que emite', done: !this.hasLiteSetupMissing('emission_point') && hasPoints, route: '/settings/lite/emission-points' },
      { label: 'Secuencia de factura', hint: 'La numeración oficial', done: !this.hasLiteSetupMissing('invoice_sequence', 'sequence') && this.capabilities.sequences.length > 0, route: '/settings/lite/sequences' }
    ];
  }

  get completedSetupSteps(): number {
    return this.setupSteps.filter((step) => step.done).length;
  }

  /** Secciones editables: solo en ellas se muestra la barra de guardar. */
  /** En Lite la barra aparece solo con cambios sin guardar (o mientras se guarda). */
  get showSaveBar(): boolean {
    if (!this.isLiteMode) return true;
    return this.canEditLiteSetup && this.showSettingsSection('tax-profile', 'certificate')
      && (this.hasUnsavedChanges || this.isSaving);
  }

  get settingsNav(): { group: string; items: { label: string; route: string; active: boolean; status?: 'ok' | 'warn' }[] }[] {
    const tab = this.activeSettingsTab;
    const certificateOk = !this.liteSetupNeedsCertificate && !this.certificateIsBlocking;
    const company = {
      group: 'Empresa',
      items: [
        { label: 'Resumen', route: '/settings/lite', active: tab === 'general' || tab === 'readiness', status: this.effectiveLiteSetupReady ? 'ok' as const : 'warn' as const },
        { label: 'Datos tributarios', route: '/settings/lite/tax-profile', active: tab === 'tax-profile', status: this.hasLiteSetupMissing('tax_profile') ? 'warn' as const : undefined },
        { label: 'Firma electrónica', route: '/settings/lite/certificate', active: tab === 'certificate', status: certificateOk ? 'ok' as const : 'warn' as const },
        { label: 'Plan', route: '/settings/lite/plan', active: tab === 'plan', status: this.planIsInactive ? 'warn' as const : undefined }
      ]
    };
    const emission = {
      group: 'Emisión e integraciones',
      items: [
        { label: 'Establecimientos', route: '/settings/lite/establishments', active: false },
        { label: 'Puntos de emisión', route: '/settings/lite/emission-points', active: false },
        { label: 'Secuencias', route: '/settings/lite/sequences', active: false },
        ...(this.capabilities.isEnabled('pos_terminal') ? [{ label: 'Terminales POS', route: '/settings/lite/pos-terminals', active: false }] : []),
        ...(this.capabilities.isEnabled('api') ? [{ label: 'Integración API', route: '/settings/lite/api', active: false }] : [])
      ]
    };
    return this.canEditLiteSetup ? [company, emission] : [emission];
  }

  hasLiteSetupMissing(...keys: string[]): boolean {
    const expected = keys.map((key) => this.normalizeStatus(key));
    return this.liteSetupMissing.some((item) => expected.includes(this.normalizeStatus(item)));
  }

  formatSequenceNumber(value: unknown): string {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return '—';
    return Math.floor(number).toString().padStart(9, '0');
  }

  formatNextSequenceNumber(value: unknown): string {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? this.formatSequenceNumber(number + 1) : '—';
  }

  establishmentLabel(id: unknown): string {
    const key = String(id || '').trim();
    const establishment = this.liteEstablishments.find((item: any) => String(item?.name || '') === key);
    if (!establishment) return key || '—';
    const code = String(establishment.establishment_code || '').trim();
    const name = establishment.establishment_name || establishment.name || key;
    return code ? `${code} · ${name}` : name;
  }

  emissionPointLabel(id: unknown): string {
    const key = String(id || '').trim();
    const point = this.liteEmissionPoints.find((item: any) => String(item?.name || '') === key);
    if (!point) return key || '—';
    const code = String(point.emission_point_code || '').trim();
    const name = point.emission_point_name || point.name || key;
    return code ? `${code} · ${name}` : name;
  }

  get activeLiteEstablishments(): any[] {
    return this.capabilities.activeEstablishments;
  }

  get activeLiteEmissionPoints(): any[] {
    return this.capabilities.activeEmissionPointsFor(this.form?.get('selected_establishment')?.value || '');
  }

  liteEstablishmentId(establishment: any): string {
    if (typeof establishment === 'string') return establishment.trim();
    return String(establishment?.name ?? establishment?.id ?? establishment?.establishment ?? '').trim();
  }

  liteEmissionPointId(point: any): string {
    if (typeof point === 'string') return point.trim();
    return String(point?.name ?? point?.id ?? point?.emission_point ?? '').trim();
  }

  get selectedLiteEstablishment(): any | null {
    const id = String(this.form?.get('selected_establishment')?.value || '').trim();
    return this.activeLiteEstablishments.find((item: any) => this.liteEstablishmentId(item) === id) || null;
  }

  get selectedLiteEmissionPoint(): any | null {
    const id = String(this.form?.get('selected_emission_point')?.value || '').trim();
    return this.activeLiteEmissionPoints.find((item: any) => this.liteEmissionPointId(item) === id) || null;
  }

  get liteSequenceNextNumber(): string {
    const current = Number(this.activeInvoiceSequence?.current_number);
    return Number.isFinite(current) && current >= 0 ? this.formatSequenceNumber(current + 1) : '—';
  }

  get liteSequenceDocumentNumber(): string {
    const establishment = this.selectedLiteEstablishment?.establishment_code;
    const point = this.selectedLiteEmissionPoint?.emission_point_code;
    const next = this.liteSequenceNextNumber;
    return establishment && point && next !== '—' ? `${establishment}-${point}-${next}` : '—';
  }

  /** Secuencias de la ubicación fiscal elegida actualmente en los combos. */
  get selectedLiteSequences(): any[] {
    const establishmentId = this.liteEstablishmentId(this.selectedLiteEstablishment);
    const emissionPointId = this.liteEmissionPointId(this.selectedLiteEmissionPoint);
    if (!establishmentId || !emissionPointId) return [];
    return this.liteSequences.filter((sequence: any) =>
      this.liteEstablishmentId(sequence?.establishment) === establishmentId
      && this.liteEmissionPointId(sequence?.emission_point) === emissionPointId
    );
  }

  onLiteEstablishmentSelected(value: unknown): void {
    if (!this.canEditLiteSetup || this.isSaving || this.isLoadingCompany) return;
    if (!this.capabilities.selectLiteEstablishment(String(value || '').trim())) return;
    this.patchLiteDocumentSelection();
    this.updateLiteInvoiceSequence(this.previewEnvironment);
  }

  onLiteEmissionPointSelected(value: unknown): void {
    if (!this.canEditLiteSetup || this.isSaving || this.isLoadingCompany) return;
    if (!this.capabilities.selectLiteEmissionPoint(String(value || '').trim())) return;
    this.patchLiteDocumentSelection();
    this.updateLiteInvoiceSequence(this.previewEnvironment);
  }

  get planIsInactive(): boolean {
    return !!this.currentPlan && this.currentPlan.active === false;
  }

  get planStatusClasses(): string {
    return this.getPlanStatusClasses(this.planStatus);
  }

  get planUnlimitedVouchers(): boolean {
    return !!this.currentPlan?.unlimited_authorized_vouchers || Number(this.currentPlan?.remaining_authorized_vouchers) === -1;
  }

  get planUsedVouchers(): number {
    return Number(this.currentPlan?.used_authorized_vouchers) || 0;
  }

  get planPurchasedVouchers(): number {
    return Number(this.currentPlan?.purchased_authorized_vouchers) || 0;
  }

  /** Porcentaje consumido del cupo; null si el plan es ilimitado o no trae cupo. */
  get planUsagePercent(): number | null {
    if (this.planUnlimitedVouchers || this.planPurchasedVouchers <= 0) return null;
    return Math.min(100, Math.round((this.planUsedVouchers / this.planPurchasedVouchers) * 100));
  }

  get planRemainingLabel(): string {
    if (!this.currentPlan) return '—';
    if (this.planUnlimitedVouchers) return 'Ilimitados';
    return `${Number(this.currentPlan.remaining_authorized_vouchers) || 0}`;
  }

  get planVoucherUsageLabel(): string {
    if (!this.currentPlan) return '—';
    if (this.planUnlimitedVouchers) return `${this.planUsedVouchers} usados / Ilimitados`;
    return `${this.planUsedVouchers} usados / ${this.planPurchasedVouchers} incluidos`;
  }

  get planConsumptionLabel(): string {
    if (!this.currentPlan) return '—';
    return this.planUnlimitedVouchers ? 'Ilimitada' : 'Por comprobantes';
  }

  get shouldShowAutoRenew(): boolean {
    return this.currentPlan?.auto_renew !== undefined && this.currentPlan?.auto_renew !== null && `${this.currentPlan?.auto_renew}` !== '';
  }

  get autoRenewLabel(): string {
    const value = this.currentPlan?.auto_renew;
    return value === true || value === 1 || `${value ?? ''}` === '1' ? 'Sí' : 'No';
  }

  cambiarAmbiente(): void {
    if (this.isLiteMode) {
      this.onLiteEnvironmentSelected(this.form.value.ambiente ? 'PRODUCCION' : 'PRUEBAS');
      return;
    }

    if (!this.companyId) return;

    if (this.isDemo && this.form.value.ambiente) {
      this.form.patchValue({ ambiente: false }, { emitEvent: false });
      this.alertService.error(this.demoProductionMessage);
      return;
    }

    this.ambiente = this.form.value.ambiente ? 'PRODUCCION' : 'PRUEBAS';
    this.service.update(this.companyId, { ambiente: this.ambiente }).subscribe({
      next: (res: any) => {
        const nuevoAmbiente = res?.data?.ambiente || this.ambiente;
        this.alertService.success('Ambiente cambiado correctamente');
        localStorage.setItem('ambiente', nuevoAmbiente);
        this.utilsService.cambiarAmbiente(nuevoAmbiente);
      },
      error: () => this.alertService.error('No se pudo cambiar el ambiente')
    });
  }

  onLiteEnvironmentSelected(value: string): void {
    if (!this.canEditLiteSetup || this.isSaving || this.isLoadingCompany) return;
    const target = this.normalizeEnvironment(value);
    if (this.isDemo && target === 'PRODUCCION') return;
    this.updateLiteInvoiceSequence(target);
  }

  get previewEnvironment(): 'PRUEBAS' | 'PRODUCCION' {
    return this.normalizeEnvironment(this.form?.get('sequence_environment')?.value || this.ambiente);
  }

  saveLiteEnvironment(): void {
    if (!this.canEditLiteSetup || this.isSaving || this.isLoadingCompany || !this.companyId) return;
    const value = this.previewEnvironment;
    const target = this.normalizeEnvironment(value);
    const previous = this.ambiente;
    if (!this.hasPendingLiteEmissionConfiguration) {
      this.updateLiteInvoiceSequence(target);
      return;
    }

    if (target === 'PRODUCCION' && this.isDemo) {
      this.alertService.error(this.demoProductionMessage);
      return;
    }

    if (target === 'PRODUCCION') {
      const status = this.normalizeStatus(this.certificateStatusLabel);
      if (this.certificateIsBlocking || !this.certificateConfigured || !['VIGENTE', 'POR VENCER'].includes(status)) {
        this.alertService.error('Configura un certificado vigente antes de cambiar a Produccion.');
        return;
      }
    }

    this.isSaving = true;
    this.alertService.confirm(
      '¿Deseas guardar el ambiente de emisión?',
      `Ambiente: ${target === 'PRODUCCION' ? 'Producción' : 'Pruebas'}. El establecimiento y el punto se elegirán al facturar.`
    ).then((result) => {
      if (!result.isConfirmed) {
        this.isSaving = false;
        return;
      }

      this.isSaving = true;
      this.spinner.show();
      this.service.saveLiteSetup(this.buildLiteEmissionConfigurationPayload(target)).pipe(
        switchMap(() => this.service.getLiteSetup(this.companyId)),
        finalize(() => {
          this.isSaving = false;
          this.spinner.hide();
        })
      ).subscribe({
        next: (response: any) => {
          const data = response?.data ?? response?.message?.data ?? response ?? {};
          this.capabilities.setLiteSetupState(data);
          this.syncLiteDocumentSelection();
          this.syncSavedLiteEmissionConfiguration(data);
          this.ambiente = target;
          this.form.patchValue({
            ambiente: target === 'PRODUCCION',
            sequence_environment: target
          }, { emitEvent: false });
          this.updateLiteInvoiceSequence(target);
          localStorage.setItem('ambiente', target);
          this.utilsService.cambiarAmbiente(target);
          this.alertService.success('Configuración de emisión actualizada correctamente.');
        },
        error: (error: any) => {
          this.form.patchValue({
            sequence_environment: previous,
            ambiente: previous === 'PRODUCCION'
          }, { emitEvent: false });
          this.ambiente = previous;
          this.updateLiteInvoiceSequence(previous);
          this.alertService.error(this.readBackendError(error) || 'No se pudo cambiar el ambiente.');
        }
      });
    }).catch(() => {
      this.isSaving = false;
    });
  }

  save(): void {
    if (this.isLiteMode) {
      if (!this.canEditLiteSetup) {
        this.alertService.error('Solo Administrador o Gerente pueden modificar esta configuración.');
        return;
      }
      this.saveLiteSetup();
      return;
    }

    this.submitted = true;
    this.updateClaveValidation();

    if (this.form.invalid || !this.companyId || this.isSaving) return;

    this.isSaving = true;
    this.spinner.show();

    of(null).pipe(
      switchMap(() => this.uploadFirmaIfNeeded()),
      switchMap(() => this.uploadLogoIfNeeded()),
      switchMap(() => this.analyzeFirmaIfNeeded()),
      switchMap(() => this.doUpdate()),
      switchMap(() => this.refreshCompanyCapabilities()),
      finalize(() => {
        this.isSaving = false;
        this.spinner.hide();
      })
    ).subscribe({
      next: () => {
        this.alertService.success('Datos actualizados correctamente');
        this.submitted = false;
      },
      error: () => { }
    });
  }

  onLogoSelected(event: Event): void {
    if (!this.canEditLiteSetup) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.setLogoFile(file);
    input.value = '';
  }

  removeLogo(): void {
    if (this.isLiteMode) {
      // Lite no expone un endpoint de eliminación: conservar el logo vigente
      // hasta que el usuario cargue uno nuevo.
      this.logoFile = null;
      this.logoFileName = null;
      this.logoPreview = `${this.form.get('logo')?.value || ''}`.trim() || null;
      return;
    }
    this.logoFile = null;
    this.logoFileName = null;
    this.logoPreview = null;
    this.form.patchValue({ logo: '' });
  }

  onFirmaSelected(event: Event): void {
    if (!this.canEditLiteSetup) return;
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.setFirmaFile(file);
    input.value = '';
  }

  removeFirma(): void {
    if (this.isLiteMode) {
      // En Lite no existe eliminación desde este formulario: sin un archivo
      // nuevo el certificado vigente debe conservarse en el backend.
      if (!this.firmaFile) return;
      this.firmaFile = null;
      this.firmaFileName = null;
      this.form.patchValue({ urlfirma: this.previousCertificateReference }, { emitEvent: false });
      this.certInfo = this.previousCertificateInfo;
      this.certificateConfigured = !!this.previousCertificateReference || !!this.previousCertificateInfo;
      this.previousCertificateReference = '';
      this.previousCertificateInfo = undefined;
      this.updateClaveValidation();
      return;
    }

    this.firmaFile = null;
    this.firmaFileName = null;
    this.certInfo = undefined;
    this.form.patchValue({ urlfirma: '' });
    this.updateClaveValidation();
  }

  onLogoDragOver(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingLogo = true;
  }

  onLogoDragLeave(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingLogo = false;
  }

  onLogoDrop(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingLogo = false;
    const file = evt.dataTransfer?.files?.[0];
    if (!file) return;
    this.setLogoFile(file);
  }

  onFirmaDragOver(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingFirma = true;
  }

  onFirmaDragLeave(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingFirma = false;
  }

  onFirmaDrop(evt: DragEvent): void {
    evt.preventDefault();
    evt.stopPropagation();
    this.isDraggingFirma = false;
    const file = evt.dataTransfer?.files?.[0];
    if (!file) return;
    this.setFirmaFile(file);
  }

  private setLogoFile(file: File): void {
    if (!this.canEditLiteSetup) return;
    const maxLogoBytes = 2 * 1024 * 1024;
    const validExtension = /\.(png|jpe?g|webp)$/i.test(file.name || '');
    const validMime = ['image/png', 'image/jpeg', 'image/webp'].includes((file.type || '').toLowerCase());
    if (!file.size || !validExtension || (file.type && !validMime)) {
      this.alertService.error('El logo debe ser una imagen PNG, JPG/JPEG o WEBP válida.');
      return;
    }
    if (file.size > maxLogoBytes) {
      this.alertService.error('El logo supera 2MB');
      return;
    }

    this.logoFile = file;
    this.logoFileName = file.name;
    const reader = new FileReader();
    reader.onload = () => (this.logoPreview = reader.result as string);
    reader.readAsDataURL(file);
  }

  private setFirmaFile(file: File): void {
    if (!this.canEditLiteSetup) return;
    const empty = file.size <= 0;
    const tooBig = file.size > 5 * 1024 * 1024;
    const badExt = !/\.(p12|pfx)$/i.test(file.name);
    if (empty || tooBig || badExt) {
      const message = empty
        ? 'El certificado está vacío.'
        : badExt
          ? 'El certificado debe tener extensión .p12 o .pfx'
          : 'El archivo supera 5MB';
      this.alertService.error(message);
      return;
    }

    if (!this.firmaFile) {
      this.previousCertificateReference = `${this.form.get('urlfirma')?.value || ''}`.trim();
      this.previousCertificateInfo = this.certInfo ? { ...this.certInfo } : undefined;
    }
    this.firmaFile = file;
    this.firmaFileName = file.name;
    this.certInfo = undefined;
    // Evita analizar accidentalmente la firma anterior mientras se reemplaza.
    this.form.patchValue({ urlfirma: '' });
    this.updateClaveValidation();
  }

  private updateClaveValidation(): void {
    const claveCtrl = this.form.get('clave');
    if (!claveCtrl) return;

    if (this.requiresCertificatePassword) {
      claveCtrl.setValidators([Validators.required]);
    } else {
      claveCtrl.clearValidators();
      claveCtrl.setValue('', { emitEvent: false });
    }
    claveCtrl.updateValueAndValidity({ emitEvent: false });
  }

  private uploadFirmaIfNeeded(): Observable<void> {
    if (!this.firmaFile) return of(void 0);

    return this.service.uploadFirma(this.firmaFile, this.companyId).pipe(
      tap((res: any) => {
        const fileUrl = res?.message?.file_url || res?.data?.file_url || res?.file_url || '';
        if (!fileUrl) {
          throw new Error('__FIRMA_UPLOAD_NO_URL__');
        }
        this.form.patchValue({ urlfirma: fileUrl });
        this.updateClaveValidation();
      }),
      map(() => void 0),
      catchError((error) => {
        if (error?.message === '__FIRMA_UPLOAD_NO_URL__') {
          this.alertService.error('La firma se subió, pero no se obtuvo la URL del archivo. Intenta nuevamente.');
        } else {
          this.alertService.error('No se pudo subir la firma (.p12)');
        }
        return throwError(() => error);
      })
    );
  }

  private uploadLogoIfNeeded(): Observable<void> {
    if (!this.logoFile) return of(void 0);

    const business = this.companyId || this.capabilities.businessId || localStorage.getItem('businessId') || '';
    if (this.isLiteMode && !business) {
      return throwError(() => new Error('__MISSING_LITE_BUSINESS__'));
    }

    const request$ = this.isLiteMode
      ? this.service.uploadLiteLogo(business, this.logoFile)
      : this.service.uploadLogo(this.logoFile, this.companyId);

    return request$.pipe(
      tap((res: any) => {
        const data = res?.data ?? res?.message?.data ?? res ?? {};
        const logoUrl = data?.file_url || data?.business?.logo || data?.logo || '';
        if (!logoUrl) throw new Error('__LOGO_UPLOAD_NO_URL__');
        this.form.patchValue({ logo: logoUrl }, { emitEvent: false });
        this.logoPreview = logoUrl;
        // Ya subido: no se vuelve a enviar en el próximo guardado.
        this.logoFile = null;
        this.logoFileName = null;
      }),
      map(() => void 0),
      catchError((error) => {
        const message = error?.message === '__LOGO_UPLOAD_NO_URL__'
          ? 'El logo se cargó, pero el backend no devolvió su URL.'
          : this.readBackendError(error) || 'No se pudo subir el logo.';
        this.alertService.error(message);
        return throwError(() => error);
      })
    );
  }

  private analyzeFirmaIfNeeded(): Observable<void> {
    if (!this.hasFirmaAvailable) return of(void 0);

    const clave = `${this.form.value?.clave || ''}`.trim();
    if (!clave) {
      this.alertService.error('Ingresa la clave de la firma para validar el certificado.');
      return throwError(() => new Error('__MISSING_CLAVE__'));
    }

    return this.service.analyzeFirma(clave, this.companyId, undefined, this.form.value.urlfirma, 1).pipe(
      tap((response: any) => {
        const info = response?.message?.info || response?.info || {};

        this.certInfo = {
          subject: info.common_name || info.subject || this.certInfo?.subject,
          notAfter: info.not_after || info.notAfter || this.certInfo?.notAfter,
          serialNumber: info.serial_number_hex || info.serialNumber || this.certInfo?.serialNumber,
          issuer: info.issuer || this.certInfo?.issuer,
          keyUsage: info.key_usage || info.keyUsage || this.certInfo?.keyUsage
        };

        // if (info?.ruc_mismatch) {
        //   this.alertService.error('El RUC de la compañía no coincide con el del certificado.');
        //   throw new Error('__RUC_MISMATCH__');
        // }
      }),
      map(() => void 0),
      catchError((error) => {
        if (error?.message !== '__RUC_MISMATCH__') {
          this.alertService.error('Clave incorrecta o archivo .p12 inválido.');
        }
        return throwError(() => error);
      })
    );
  }

  private doUpdate(): Observable<void> {
    // Ambiente se cambia con su propio switch; business_mode y RUC proveedor son configuración administrada.
    const { ambiente, business_mode, enable_provider_ruc, provider_ruc, ruc, ...payload } = this.form.getRawValue();

    return this.service.update(this.companyId, payload).pipe(
      map(() => void 0),
      catchError((error) => {
        this.alertService.error('No se pudieron guardar los cambios');
        return throwError(() => error);
      })
    );
  }

  private normalizeEnvironment(value: unknown): 'PRUEBAS' | 'PRODUCCION' {
    const normalized = String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
    return normalized.includes('PROD') ? 'PRODUCCION' : 'PRUEBAS';
  }

  private toBackendEnvironment(value: unknown): 'Pruebas' | 'Produccion' {
    return this.normalizeEnvironment(value) === 'PRODUCCION' ? 'Produccion' : 'Pruebas';
  }

  private findLiteInvoiceSequence(environment: 'PRUEBAS' | 'PRODUCCION'): any | null {
    // Settings previews its selected location, even when a POS terminal is active.
    return this.selectedLiteSequences.find((sequence: any) =>
      (!sequence.business || sequence.business === this.capabilities.activeBusinessId)
      && sequence.document_type === 'Factura'
      && (!sequence.status || sequence.status === 'Activo')
      && this.normalizeEnvironment(sequence.environment) === environment
    ) || null;
  }

  private syncLiteDocumentSelection(): void {
    this.capabilities.restoreLiteDocumentSelection();
    this.patchLiteDocumentSelection();
  }

  private patchLiteDocumentSelection(): void {
    const establishment = this.capabilities.selectedLiteEstablishment;
    const point = this.capabilities.selectedLiteEmissionPoint;
    this.form.patchValue({
      selected_establishment: this.liteEstablishmentId(establishment),
      selected_emission_point: this.liteEmissionPointId(point),
      establishmentcode: establishment?.establishment_code || '',
      establishment_name: establishment?.establishment_name || '',
      emissionpoint: point?.emission_point_code || '',
      emission_point_name: point?.emission_point_name || ''
    }, { emitEvent: false });
  }

  private resetLiteEmissionView(): void {
    this.companyId = '';
    this.liteEstablishments = [];
    this.liteEmissionPoints = [];
    this.liteSequences = [];
    this.activeInvoiceSequence = null;
    this.liteSequenceError = '';
    this.savedLiteEstablishmentCode = '';
    this.savedLiteEmissionPointCode = '';
    this.form?.patchValue({
      selected_establishment: '',
      selected_emission_point: '',
      establishmentcode: '',
      establishment_name: '',
      emissionpoint: '',
      emission_point_name: '',
      current_number: null
    }, { emitEvent: false });
  }

  /** Guarda el último principal confirmado por get_lite_setup, nunca el valor
   * temporal que el usuario apenas eligió en los combos. */
  private syncSavedLiteEmissionConfiguration(data: any): void {
    const taxContext = data?.tax_context && typeof data.tax_context === 'object' ? data.tax_context : {};
    const business = data?.business && typeof data.business === 'object'
      ? data.business
      : (this.capabilities.business || this.capabilities.activeBusiness || {});
    const mainEstablishment = this.activeLiteEstablishments.find((item: any) => this.normalizeCheck(item?.is_main));
    const configuredEstablishmentCode = String(
      taxContext?.establishment_code
      ?? business?.establishmentcode
      ?? business?.establishment_code
      ?? mainEstablishment?.establishment_code
      ?? ''
    ).trim();
    const configuredEstablishment = this.activeLiteEstablishments.find((item: any) =>
      String(item?.establishment_code || '').trim() === configuredEstablishmentCode
    ) || mainEstablishment;
    const mainPoint = configuredEstablishment
      ? this.capabilities.activeEmissionPointsFor(configuredEstablishment).find((item: any) => this.normalizeCheck(item?.is_default))
      : null;
    this.savedLiteEstablishmentCode = configuredEstablishmentCode;
    this.savedLiteEmissionPointCode = String(
      taxContext?.emission_point_code
      ?? business?.emissionpoint
      ?? business?.emission_point_code
      ?? mainPoint?.emission_point_code
      ?? ''
    ).trim();
  }

  private updateLiteInvoiceSequence(environment: 'PRUEBAS' | 'PRODUCCION'): void {
    if (!this.isLiteMode) return;
    this.activeInvoiceSequence = this.findLiteInvoiceSequence(environment);
    this.liteSequenceError = this.activeInvoiceSequence
      ? ''
      : 'No existe una secuencia activa para este ambiente';
    if (this.activeInvoiceSequence) {
      this.form.patchValue({
        current_number: this.activeInvoiceSequence.current_number ?? 0,
        sequence_environment: environment
      }, { emitEvent: false });
    } else {
      this.form.patchValue({ current_number: null, sequence_environment: environment }, { emitEvent: false });
    }
  }

  private uploadLiteCertificateIfNeeded(): Observable<void> {
    if (!this.firmaFile) return of(void 0);

    const password = `${this.form.get('clave')?.value || ''}`.trim();
    if (!password) {
      this.alertService.error('Ingresa la contraseña del certificado.');
      return throwError(() => new Error('__MISSING_CERTIFICATE_PASSWORD__'));
    }

    const business = this.companyId || this.capabilities.businessId || localStorage.getItem('businessId') || '';
    if (!business) {
      this.alertService.error('No se encontró el negocio para cargar el certificado.');
      return throwError(() => new Error('__MISSING_LITE_BUSINESS__'));
    }

    return this.service.uploadLiteCertificate(business, this.firmaFile, password).pipe(
      tap((response: any) => {
        const data = response?.data ?? response?.message?.data ?? response ?? {};
        const taxProfile = data?.tax_profile ?? {};
        const fileUrl = data?.file_url || taxProfile?.certificate_reference || data?.certificate_reference || '';
        if (!fileUrl) throw new Error('__CERTIFICATE_UPLOAD_NO_URL__');

        this.form.patchValue({ urlfirma: fileUrl }, { emitEvent: false });
        this.certificateConfigured = taxProfile?.has_certificate_password !== undefined
          ? this.normalizeCheck(taxProfile.has_certificate_password)
          : !!fileUrl;
        this.previousCertificateReference = '';
        this.previousCertificateInfo = undefined;
        this.updateClaveValidation();
      }),
      map(() => void 0),
      catchError((error) => {
        if (this.previousCertificateReference) {
          this.form.patchValue({ urlfirma: this.previousCertificateReference }, { emitEvent: false });
          this.certInfo = this.previousCertificateInfo;
        }
        if (error?.message === '__CERTIFICATE_UPLOAD_NO_URL__') {
          this.alertService.error('El certificado se subió, pero el backend no devolvió su referencia.');
        } else if (error?.message !== '__MISSING_CERTIFICATE_PASSWORD__') {
          this.alertService.error(this.readBackendError(error) || 'No se pudo cargar el certificado.');
        }
        return throwError(() => error);
      })
    );
  }

  private refreshLiteSetupAfterCertificate(): Observable<void> {
    const business = this.companyId || this.capabilities.businessId || localStorage.getItem('businessId') || '';
    if (!business) return throwError(() => new Error('__MISSING_LITE_BUSINESS__'));

    return this.service.getLiteSetup(business).pipe(
      tap((response: any) => this.applyLiteSetupCertificate(response)),
      map(() => void 0),
      catchError((error) => {
        this.alertService.error(this.readBackendError(error) || 'El certificado se cargó, pero no se pudo consultar la configuración actualizada.');
        return throwError(() => error);
      })
    );
  }

  private applyLiteSetupCertificate(response: any): void {
    const data = response?.data ?? response?.message?.data ?? response ?? {};
    this.capabilities.setLiteSetupState(data);
    this.currentPlan = this.capabilities.plan;
    const normalizedCompany = this.service.normalizeLiteSetup(data);
    this.form.patchValue({
      tax_regime: this.normalizeTaxRegime(normalizedCompany.tax_regime),
      special_taxpayer_number: normalizedCompany.special_taxpayer_number || ''
    }, { emitEvent: false });
    this.liteEstablishments = Array.isArray(data?.establishments) ? data.establishments : this.liteEstablishments;
    this.liteEmissionPoints = Array.isArray(data?.emission_points) ? data.emission_points : this.liteEmissionPoints;
    this.liteSequences = Array.isArray(data?.sequences) ? data.sequences : this.liteSequences;
    this.syncLiteDocumentSelection();
    this.syncSavedLiteEmissionConfiguration(data);
    const setupEnvironment = data?.tax_profile?.environment ?? data?.tax_profile?.ambiente;
    if (setupEnvironment) {
      this.ambiente = this.normalizeEnvironment(setupEnvironment);
      this.form.patchValue({
        ambiente: this.ambiente === 'PRODUCCION',
        sequence_environment: this.ambiente
      }, { emitEvent: false });
      this.updateLiteInvoiceSequence(this.ambiente);
    }
    const taxProfile = data?.tax_profile ?? {};
    const fileUrl = data?.file_url || taxProfile?.certificate_reference || data?.certificate_reference || '';
    if (fileUrl) this.form.patchValue({ urlfirma: fileUrl }, { emitEvent: false });
    const profile = { ...data, ...taxProfile };
    this.applyCertificateInfo(profile);
    if (taxProfile?.has_certificate_password !== undefined) {
      this.certificateConfigured = this.normalizeCheck(taxProfile.has_certificate_password);
    } else if (fileUrl) {
      this.certificateConfigured = true;
    }
  }

  private applyCertificateInfo(source: any): void {
    const profile = source?.tax_profile && typeof source.tax_profile === 'object'
      ? { ...source, ...source.tax_profile }
      : (source || {});
    this.certInfo = {
      subject: profile.certificate_subject || profile.cert_common_name || profile.subject || undefined,
      issuer: profile.certificate_issuer || profile.issuer || undefined,
      serialNumber: profile.certificate_serial || profile.serial_number || profile.serialNumber || undefined,
      validFrom: profile.certificate_valid_from || undefined,
      validTo: profile.certificate_valid_to || undefined,
      notAfter: profile.certificate_valid_to || profile.cert_not_after || undefined,
      status: profile.certificate_status || undefined,
      lastError: profile.certificate_last_error || undefined
    };
    const hasInfo = Object.values(this.certInfo).some((value) => `${value ?? ''}`.trim() !== '');
    if (!hasInfo) this.certInfo = undefined;
    this.certificateConfigured = profile.has_certificate_password !== undefined
      ? this.normalizeCheck(profile.has_certificate_password)
      : this.certificateConfigured;
    const hasPassword = profile.has_certificate_password;
    const fallbackStatus = hasPassword !== undefined
      ? (this.normalizeCheck(hasPassword) ? '' : 'NO CONFIGURADO')
      : undefined;
    this.capabilities.setCertificateStatus(
      profile.certificate_status ?? fallbackStatus,
      profile.certificate_last_error
    );
  }

  private readBackendError(error: any): string {
    const direct = error?.error?.message;
    if (typeof direct === 'string' && direct.trim()) return direct;
    const nested = error?.error?._server_messages;
    if (typeof nested === 'string' && nested.trim()) {
      try {
        const parsed = JSON.parse(nested);
        const first = Array.isArray(parsed) ? parsed[0] : parsed;
        const payload = typeof first === 'string' ? JSON.parse(first) : first;
        const message = payload?.message || payload?.error || payload?.title;
        if (message) return String(message);
      } catch { }
    }
    return typeof error?.message === 'string' ? error.message : '';
  }

  private isPermissionError(error: any): boolean {
    const payload = error?.error;
    const raw = [
      typeof payload === 'string' ? payload : undefined,
      payload?.exc_type,
      payload?.exception,
      payload?.exc,
      payload?._server_messages,
      payload?.message
    ].filter(Boolean).join(' ');
    return /permissionerror|permission denied|not permitted|not allowed|rol del usuario no permite/i.test(raw);
  }

  private restorePendingCertificate(): void {
    if (!this.firmaFile || (!this.previousCertificateReference && !this.previousCertificateInfo)) return;
    this.form.patchValue({ urlfirma: this.previousCertificateReference }, { emitEvent: false });
    this.certInfo = this.previousCertificateInfo;
    this.certificateConfigured = !!this.previousCertificateReference || !!this.previousCertificateInfo;
  }

  private buildLiteSetupPayload(environmentOverride?: 'PRUEBAS' | 'PRODUCCION'): any {
    const raw = this.form.getRawValue();
    const selectedEnvironment = environmentOverride || (this.isLiteMode
      ? this.previewEnvironment
      : (raw.ambiente ? 'PRODUCCION' : 'PRUEBAS'));
    const environment = this.toBackendEnvironment(selectedEnvironment);
    const businessName = `${raw.business_name || raw.businessname || ''}`.trim();
    const legalName = `${raw.legal_name || raw.businessname || businessName}`.trim();
    const address = `${raw.address || ''}`.trim();
    const payload: any = {
      business_name: businessName,
      address,
      phone: `${raw.phone || ''}`.trim(),
      email: `${raw.email || ''}`.trim(),
      environment,
      legal_name: legalName,
      trade_name: `${raw.trade_name || businessName}`.trim(),
      main_address: address,
      obliged_accounting: raw.obliged_accounting ? 1 : 0,
      tax_regime: this.normalizeTaxRegime(raw.tax_regime),
      withholding_agent: raw.withholding_agent ? 1 : 0,
      emission_type: `${raw.emission_type || 'Normal'}`.trim(),
      invoice_xml_version: `${raw.invoice_xml_version || '2.1.0'}`.trim(),
      software_provider_ruc: `${raw.software_provider_ruc || ''}`.trim(),
      service_base_url: `${raw.service_base_url || ''}`.trim()
    };

    const business = this.companyId || this.capabilities.businessId || localStorage.getItem('businessId') || '';
    if (business) {
      payload.business = business;
    }

    // Fiscal defaults are saved by their dedicated action, never by general edits.

    return payload;
  }

  /** El ambiente pertenece al negocio; la ubicación se elige al facturar. */
  private buildLiteEmissionConfigurationPayload(environment: 'PRUEBAS' | 'PRODUCCION'): {
    business: string;
    environment: 'Pruebas' | 'Produccion';
  } {
    return {
      business: String(this.companyId || this.capabilities.businessId || '').trim(),
      environment: this.toBackendEnvironment(environment)
    };
  }

  private saveLiteSetup(): void {
    if (!this.canEditLiteSetup) return;
    this.submitted = true;
    this.updateClaveValidation();
    this.updateProviderRucValidation();

    const requiredControls = [
      'businessname',
      'ruc',
      'address',
      'phone',
      'email',
      'tax_regime',
      ...(this.requiresCertificatePassword ? ['clave'] : []),
    ];
    const hasInvalidRequired = requiredControls.some((key) => this.form.get(key)?.invalid);
    const softwareProviderRuc = `${this.form.get('software_provider_ruc')?.value || ''}`.trim();
    const hasInvalidProviderRuc = !!softwareProviderRuc && !!this.form.get('software_provider_ruc')?.invalid;
    if (hasInvalidRequired || hasInvalidProviderRuc || this.isSaving) {
      this.form.markAllAsTouched();
      return;
    }

    this.isSaving = true;
    this.spinner.show();

    of(null).pipe(
      switchMap(() => this.service.saveLiteSetup(this.buildLiteSetupPayload()).pipe(
        tap((response: any) => {
          this.capabilities.setLiteSetupState(response);
          this.currentPlan = this.capabilities.plan;
          const savedCompany = this.service.normalizeLiteSetup(response);
          this.form.patchValue({
            tax_regime: this.normalizeTaxRegime(savedCompany.tax_regime),
            special_taxpayer_number: savedCompany.special_taxpayer_number || ''
          }, { emitEvent: false });
        })
      )),
      switchMap(() => this.uploadLiteCertificateIfNeeded()),
      switchMap(() => this.refreshLiteSetupAfterCertificate()),
      switchMap(() => this.uploadLogoIfNeeded()),
      switchMap(() => this.refreshCompanyCapabilities()),
      finalize(() => {
        this.isSaving = false;
        this.spinner.hide();
      })
    ).subscribe({
      next: () => {
        this.alertService.success('Configuración Lite actualizada correctamente');
        this.form.get('clave')?.reset('', { emitEvent: false });
        this.firmaFile = null;
        this.firmaFileName = null;
        this.updateClaveValidation();
        this.submitted = false;
        this.markSaved();
      },
      error: (error) => {
        this.restorePendingCertificate();
        const message = this.readBackendError(error) || 'No se pudo guardar la configuración Lite.';
        this.alertService.error(message);
      }
    });
  }

  private refreshCompanyCapabilities(): Observable<void> {
    const business = this.companyId || this.capabilities.activeBusinessId || localStorage.getItem('active_business') || '';
    return this.service.getLiteSetup(business).pipe(
      tap((response) => {
        this.applyLiteSetupCertificate(response);
        const user = JSON.parse(localStorage.getItem('user') || '{}');
        this.menuService.setMenuForRoles(Array.isArray(user?.roles) ? user.roles : []);
      }),
      map(() => void 0),
      catchError(() => of(void 0))
    );
  }

  private normalizeContabilidad(value: unknown): 'SI' | 'NO' {
    const normalized = `${value ?? ''}`.trim().toUpperCase();
    if (normalized === 'SI' || normalized === 'SÍ' || normalized === '1' || normalized === 'TRUE') {
      return 'SI';
    }
    return 'NO';
  }

  private normalizeTaxRegime(value: unknown): 'Régimen General' | 'RIMPE Emprendedor' | 'RIMPE Negocio Popular' {
    const normalized = `${value ?? ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();
    if (normalized === 'RIMPE EMPRENDEDOR') return 'RIMPE Emprendedor';
    if (normalized === 'RIMPE NEGOCIO POPULAR') return 'RIMPE Negocio Popular';
    return 'Régimen General';
  }

  private normalizeBusinessMode(value: unknown): 'RESTAURANTE' | 'FACTURADOR' | 'FACTURADA_LITE' {
    const normalized = `${value ?? ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toUpperCase();

    if (normalized === 'LITE' || normalized.includes('FACTURADA') || normalized.includes('LITE')) {
      return 'FACTURADA_LITE';
    }

    if (normalized === 'FACTURADOR' || normalized === 'FACTURACION' || normalized.includes('FACTUR')) {
      return 'FACTURADOR';
    }

    return 'RESTAURANTE';
  }

  formatPlanDate(value?: string | null): string {
    const raw = `${value || ''}`.trim();
    if (!raw) return '—';
    const parts = raw.split('-');
    if (parts.length !== 3) return raw;
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }

  private getPlanStatusClasses(status: string): string {
    const normalized = `${status || ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();

    if (normalized === 'ACTIVO') return 'tone-ok border-success-500/30';
    if (normalized === 'PRUEBA') return 'tone-info border-info-500/30';
    if (normalized === 'VENCIDO') return 'tone-danger border-danger-500/30';
    if (normalized === 'SUSPENDIDO') return 'tone-alert border-warning-500/30';
    if (normalized === 'CANCELADO' || normalized === 'RENOVADO') return 'bg-muted text-muted-foreground border-border';
    return 'bg-muted text-muted-foreground border-border';
  }

  private normalizeCheck(value: unknown): boolean {
    const normalized = `${value ?? ''}`.trim().toUpperCase();
    return value === true || value === 1 || normalized === '1' || normalized === 'TRUE' || normalized === 'SI' || normalized === 'SÍ';
  }

  private normalizeStatus(value: unknown): string {
    return `${value || ''}`
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .trim();
  }

  private parseCertificateDate(value: string): Date | null {
    const raw = `${value || ''}`.trim();
    const datePart = raw.split(/[T ]/)[0];
    const parts = datePart.split('-').map(Number);
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null;
    const [year, month, day] = parts;
    return new Date(year, month - 1, day);
  }

  private updateProviderRucValidation(): void {
    const providerRuc = this.form.get('provider_ruc');
    if (!providerRuc) return;

    providerRuc.clearValidators();
    providerRuc.updateValueAndValidity({ emitEvent: false });
  }
}
