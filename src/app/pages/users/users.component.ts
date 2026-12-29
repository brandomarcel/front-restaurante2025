import { CommonModule } from '@angular/common';
import { Component, DoCheck, HostListener, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { toast } from 'ngx-sonner';
import { AlertService } from 'src/app/core/services/alert.service';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { FrappeErrorService } from 'src/app/core/services/frappe-error.service';
import { CompanyService } from 'src/app/services/company.service';
import {
  FacturadaBusinessRole,
  FacturadaBusinessUser,
  FrappeUserCandidate,
  UserService
} from 'src/app/services/user.service';
import { IconActionButtonComponent } from 'src/app/shared/components/icon-action-button/icon-action-button.component';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [CommonModule, FormsModule, ReactiveFormsModule, IconActionButtonComponent],
  templateUrl: './users.component.html',
})
export class UsersComponent implements OnInit, DoCheck {
  users: FacturadaBusinessUser[] = [];
  roles: FacturadaBusinessRole[] = [];
  frappeUsers: FrappeUserCandidate[] = [];
  filtered: FacturadaBusinessUser[] = [];

  form!: FormGroup;
  selectedUser: FacturadaBusinessUser | null = null;
  selectedFrappeUser: FrappeUserCandidate | null = null;
  mostrarModal = false;
  loading = false;
  saving = false;
  submitted = false;
  showPassword = false;
  error = '';

  search = '';
  roleFilter = 'all';
  statusFilter = 'all';
  private loadedBusiness = '';
  private requestId = 0;
  private userSearchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly fb: FormBuilder,
    private readonly usersService: UserService,
    private readonly capabilities: CompanyCapabilitiesService,
    private readonly companyService: CompanyService,
    private readonly frappeError: FrappeErrorService,
    private readonly alertService: AlertService
  ) {}

  ngOnInit(): void {
    this.form = this.fb.group({
      user: ['', [Validators.required, Validators.email]],
      first_name: [''],
      last_name: [''],
      new_password: [''],
      business_role: ['', Validators.required],
      status: ['Activo', Validators.required],
      is_default: [false],
      orders_need_confirmation: [false]
    });
    this.loadForActiveBusiness();
  }

  /** La selección es global. Al cambiarla se descartan siempre datos previos. */
  ngDoCheck(): void {
    const business = this.activeBusinessId;
    if (business !== this.loadedBusiness) this.loadForActiveBusiness();
  }

  get activeBusinessId(): string {
    return String(this.capabilities.activeBusinessId || '').trim();
  }

  get activeBusinessName(): string {
    const business = this.capabilities.activeBusiness;
    return String(business?.business_name || business?.businessname || business?.name || '—');
  }

  get currentBusinessRole(): string {
    return String(this.capabilities.businessRole || '—');
  }

  /** Regla 7: visibilidad/edición del módulo Usuarios. Prioriza `ui_capabilities.modules.users`; sin ese dato cae al permiso legado. */
  get canManageUsers(): boolean {
    return this.capabilities.hasPermission('*')
      || this.capabilities.canManageInModule('users', 'business.users.manage');
  }

  get usersModuleVisible(): boolean {
    return this.capabilities.hasPermission('*') || this.capabilities.usersModuleVisible;
  }

  /**
   * Un Gerente no puede modificar ni quitar el acceso a un Administrador o
   * Gerente (el backend también lo rechaza; aquí solo se evita ofrecer el botón).
   */
  canChange(user: FacturadaBusinessUser): boolean {
    if (this.normalized(this.capabilities.businessRole) !== 'GERENTE') return true;
    return !['ADMINISTRADOR', 'GERENTE'].includes(this.normalized(this.roleName(user)));
  }

  /** Conteos del negocio completo (no de lo filtrado): sirven también como filtro rápido. */
  get activeCount(): number {
    return this.users.filter((item) => this.isActive(item)).length;
  }

  get inactiveCount(): number {
    return this.users.length - this.activeCount;
  }

  get hasActiveFilters(): boolean {
    return !!this.search.trim() || this.roleFilter !== 'all' || this.statusFilter !== 'all';
  }

  /** Alta de un usuario Frappe nuevo (no se eligió uno existente ni se está editando). */
  get isNewUserFlow(): boolean {
    return !this.selectedUser && !this.selectedFrappeUser;
  }

  /** Correo escrito con formato válido: con él ya se puede crear un usuario nuevo. */
  get typedEmailLooksValid(): boolean {
    return !!this.form?.get('user')?.valid;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (!this.mostrarModal || this.saving) return;
    if (this.frappeUsers.length) {
      this.frappeUsers = [];
      return;
    }
    this.closeModal();
  }

  setStatusFilter(value: 'all' | 'Activo' | 'Inactivo'): void {
    this.statusFilter = this.statusFilter === value ? 'all' : value;
    this.applyFilters();
  }

  clearFilters(): void {
    this.search = '';
    this.roleFilter = 'all';
    this.statusFilter = 'all';
    this.applyFilters();
  }

  /** Vuelve a la búsqueda después de haber elegido un usuario existente. */
  clearSelectedFrappeUser(): void {
    if (this.selectedUser) return;
    this.selectedFrappeUser = null;
    this.form.get('user')?.setValue('');
    this.form.get('first_name')?.setValue('');
    this.frappeUsers = [];
  }

  initials(user: FacturadaBusinessUser): string {
    const name = this.fullName(user).replace(/@.*/, '');
    const parts = name.split(/[\s._-]+/).filter(Boolean);
    return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
  }

  /** Etiqueta legible del rol de una asignación, usando el catálogo del backend si existe. */
  roleDisplay(user: FacturadaBusinessUser): string {
    const value = this.normalized(this.roleName(user));
    const match = this.roles.find((role) => this.normalized(this.roleValue(role)) === value);
    return match ? this.roleLabel(match) : this.roleName(user);
  }

  roleDescription(role: FacturadaBusinessRole): string {
    return String(role?.['description'] || role?.['descripcion'] || '');
  }

  /**
   * `this.roles` ya viene filtrado por licencias desde `get_available_business_roles`
   * (el backend decide qué roles tienen sentido para este negocio; el
   * frontend no reconstruye esa regla). Lo único que se aplica acá es una
   * restricción de autoridad: un Gerente nunca puede asignar Administrador
   * ni Gerente.
   */
  get assignableRoles(): FacturadaBusinessRole[] {
    const current = this.normalized(this.capabilities.businessRole);
    if (current !== 'GERENTE') return this.roles;
    return this.roles.filter((role) => !['ADMINISTRADOR', 'GERENTE'].includes(this.normalized(this.roleValue(role))));
  }

  /**
   * Lo que realmente se pinta en el `<select>` del formulario: `assignableRoles`
   * más el rol que ya tenía el usuario en edición, aunque haya dejado de estar
   * disponible — si no, el select mostraría una opción "fantasma" (el valor
   * del control no calzaría con ningún `<option>`) para una asignación que ya
   * existe y que el backend sigue aceptando mientras no se cambie.
   */
  get formRoleOptions(): FacturadaBusinessRole[] {
    if (!this.selectedUser) return this.assignableRoles;
    const currentRole = this.normalized(this.roleName(this.selectedUser));
    const alreadyIncluded = this.assignableRoles.some((role) => this.normalized(this.roleValue(role)) === currentRole);
    if (alreadyIncluded) return this.assignableRoles;
    const existing = this.roles.find((role) => this.normalized(this.roleValue(role)) === currentRole);
    return existing ? [...this.assignableRoles, existing] : this.assignableRoles;
  }

  /** Descripción del rol elegido, tal como la devuelve el backend (nunca un texto inventado en frontend). */
  get selectedRoleDescription(): string {
    const selected = this.normalized(this.form?.value?.business_role);
    const match = this.roles.find((role) => this.normalized(this.roleValue(role)) === selected);
    return String(match?.['description'] || match?.['descripcion'] || '');
  }

  /** «Sus pedidos los confirma Caja» solo tiene sentido para quien toma pedidos sin cobrar. */
  get isWaiterRoleSelected(): boolean {
    return this.normalized(this.form?.value?.business_role) === 'MESERO';
  }

  needsConfirmation(user: FacturadaBusinessUser): boolean {
    return this.toBoolean(user.orders_need_confirmation);
  }

  get selectedRolePermissions(): string[] {
    const selected = this.roles.find((role) => this.roleValue(role) === this.form?.value?.business_role);
    const permissions = selected?.permissions ?? selected?.['permission_list'] ?? [];
    return Array.isArray(permissions) ? permissions.map((item) => String(item)) : [];
  }

  get selectedFrappeUserDisabled(): boolean {
    const enabled = this.selectedUser
      ? (this.selectedUser.user_enabled ?? this.selectedUser.enabled)
      : this.selectedFrappeUser?.enabled;
    if (enabled === undefined || enabled === null) return false;
    return enabled === false || enabled === 0 || String(enabled).toLowerCase() === 'false';
  }

  loadForActiveBusiness(): void {
    const business = this.activeBusinessId;
    const requestId = ++this.requestId;
    this.loadedBusiness = business;
    this.users = [];
    this.roles = [];
    this.filtered = [];
    this.error = '';
    this.mostrarModal = false;
    this.selectedUser = null;
    this.selectedFrappeUser = null;
    this.frappeUsers = [];

    if (!business) {
      this.error = 'Debe seleccionar un negocio antes de administrar usuarios.';
      return;
    }
    if (!this.canManageUsers) {
      this.error = 'No tiene permisos para administrar usuarios en este negocio.';
      return;
    }

    this.loading = true;
    forkJoin({
      users: this.usersService.getBusinessUsers(business),
      roles: this.usersService.getAvailableBusinessRoles(business)
    }).pipe(finalize(() => {
      if (requestId === this.requestId) this.loading = false;
    })).subscribe({
      next: ({ users, roles }) => {
        if (requestId !== this.requestId || business !== this.activeBusinessId) return;
        // El backend ya aísla por business; este filtro evita mostrar datos
        // antiguos o inválidos si una respuesta llega tarde al cambiarlo.
        this.users = users.filter((item) => !item.business || String(item.business) === business);
        this.roles = roles;
        this.applyFilters();
      },
      error: (error) => {
        if (requestId !== this.requestId || business !== this.activeBusinessId) return;
        this.error = this.readError(error);
        toast.error(this.error);
      }
    });
  }

  applyFilters(): void {
    const search = this.search.trim().toLocaleLowerCase();
    this.filtered = this.users.filter((user) => {
      const name = this.fullName(user).toLocaleLowerCase();
      const email = this.email(user).toLocaleLowerCase();
      const matchesSearch = !search || name.includes(search) || email.includes(search);
      const matchesRole = this.roleFilter === 'all' || this.roleName(user) === this.roleFilter;
      const matchesStatus = this.statusFilter === 'all'
        || (this.statusFilter === 'Activo' ? this.isActive(user) : !this.isActive(user));
      return matchesSearch && matchesRole && matchesStatus;
    });
  }

  /**
   * Antes de abrir el formulario se refresca `get_user_context` para este
   * negocio: si las licencias cambiaron desde que se cargó la pantalla, el
   * selector de rol debe reflejarlo, no una foto vieja del contexto.
   */
  openCreate(): void {
    if (!this.canManageUsers) return;
    const business = this.activeBusinessId;
    if (!business) return;
    this.companyService.get_empresa(business).subscribe({
      next: (context) => {
        this.capabilities.setFromResponse(context);
        this.openCreateForm();
      },
      // Si el refresco falla, se abre igual con el contexto ya cargado en
      // memoria en vez de bloquear por completo la asignación de usuarios.
      error: () => this.openCreateForm()
    });
  }

  private openCreateForm(): void {
    this.selectedUser = null;
    this.selectedFrappeUser = null;
    this.submitted = false;
    this.showPassword = false;
    this.form.reset({ user: '', first_name: '', last_name: '', new_password: '', business_role: this.assignableRoles[0] ? this.roleValue(this.assignableRoles[0]) : '', status: 'Activo', is_default: false, orders_need_confirmation: false });
    this.frappeUsers = [];
    this.mostrarModal = true;
  }

  openEdit(user: FacturadaBusinessUser): void {
    if (!this.canManageUsers) return;
    this.selectedUser = user;
    this.selectedFrappeUser = null;
    this.submitted = false;
    this.form.reset({
      user: this.email(user),
      first_name: '',
      last_name: '',
      new_password: '',
      business_role: this.roleName(user),
      status: this.isActive(user) ? 'Activo' : 'Inactivo',
      is_default: this.toBoolean(user.is_default),
      orders_need_confirmation: this.toBoolean(user.orders_need_confirmation)
    });
    this.frappeUsers = [];
    this.form.get('user')?.disable();
    this.mostrarModal = true;
  }

  closeModal(): void {
    this.mostrarModal = false;
    this.submitted = false;
    this.showPassword = false;
    this.selectedUser = null;
    this.selectedFrappeUser = null;
    this.form.get('user')?.enable();
    this.form.reset({ user: '', first_name: '', last_name: '', new_password: '', business_role: '', status: 'Activo', is_default: false, orders_need_confirmation: false });
    this.frappeUsers = [];
  }

  searchFrappeUsers(value?: string): void {
    if (this.selectedUser) return;
    const text = String(value ?? this.form.get('user')?.value ?? '').trim();
    if (this.selectedFrappeUser && text !== this.selectedFrappeUser.user) {
      this.selectedFrappeUser = null;
      this.form.get('first_name')?.setValue('', { emitEvent: false });
    }
    this.form.get('user')?.setValue(text, { emitEvent: false });
    this.frappeUsers = [];
    if (this.userSearchTimer) clearTimeout(this.userSearchTimer);
    if (text.length < 2 || !this.activeBusinessId) return;

    this.userSearchTimer = setTimeout(() => {
      this.usersService.searchFrappeUsers(this.activeBusinessId, text, 20).subscribe({
        next: (candidates) => {
          if (this.selectedUser || text !== String(this.form.get('user')?.value || '').trim()) return;
          this.frappeUsers = candidates;
        },
        error: (error) => {
          this.frappeUsers = [];
          toast.error(this.readError(error));
        }
      });
    }, 250);
  }

  selectFrappeUser(candidate: FrappeUserCandidate): void {
    if (!this.isFrappeUserEnabled(candidate) || !!candidate.assignment) return;
    this.selectedFrappeUser = candidate;
    this.form.get('user')?.setValue(candidate.user);
    this.form.get('first_name')?.setValue(candidate.full_name || '');
    this.frappeUsers = [];
  }

  frappeUserName(candidate: FrappeUserCandidate): string {
    return String(candidate.full_name || candidate.email || candidate.user || '—');
  }

  isFrappeUserEnabled(candidate: FrappeUserCandidate): boolean {
    return candidate.enabled !== false && candidate.enabled !== 0 && String(candidate.enabled).toLowerCase() !== 'false';
  }

  save(): void {
    this.submitted = true;
    if (!this.canManageUsers || this.form.invalid || !this.activeBusinessId) return;
    if (this.selectedFrappeUserDisabled) {
      toast.error('No se puede activar una asignación para un usuario Frappe deshabilitado.');
      return;
    }

    const value = this.form.getRawValue();
    const user = String(value.user || '').trim();
    const role = String(value.business_role || '').trim();
    if (!user || !role) return;
    if (!this.selectedUser && !this.selectedFrappeUser && (!String(value.first_name || '').trim() || !String(value.last_name || '').trim() || !String(value.new_password || ''))) {
      for (const field of ['first_name', 'last_name', 'new_password']) {
        if (!String(value[field] || '').trim()) this.form.get(field)?.setErrors({ required: true });
      }
      toast.error('Para crear un usuario ingrese nombres, apellidos y contraseña.');
      return;
    }
    if (this.normalized(this.capabilities.businessRole) === 'GERENTE' && ['ADMINISTRADOR', 'GERENTE'].includes(this.normalized(role))) {
      toast.error('Un Gerente no puede asignar los roles Administrador ni Gerente.');
      return;
    }
    const duplicate = this.users.find((item) => this.email(item).toLowerCase() === user.toLowerCase() && item.name !== this.selectedUser?.name);
    if (duplicate) {
      toast.error('Este usuario ya está asignado al negocio seleccionado.');
      return;
    }

    // Solo se envía para Mesero; el backend la borra en cualquier otro rol.
    const confirmation: { orders_need_confirmation?: 0 | 1 } = this.isWaiterRoleSelected
      ? { orders_need_confirmation: value.orders_need_confirmation ? 1 : 0 }
      : {};
    this.saving = true;
    const request$ = this.selectedUser
      ? this.usersService.saveBusinessUser({
          name: this.selectedUser.name,
          business: this.activeBusinessId,
          user,
          business_role: role,
          status: value.status === 'Inactivo' ? 'Inactivo' : 'Activo',
          is_default: value.is_default ? 1 : 0,
          ...confirmation
        })
      : this.selectedFrappeUser
      ? this.usersService.saveBusinessUser({
          business: this.activeBusinessId,
          user,
          business_role: role,
          status: value.status === 'Inactivo' ? 'Inactivo' : 'Activo',
          is_default: value.is_default ? 1 : 0,
          ...confirmation
        })
      : this.usersService.createFrappeUser({
          business: this.activeBusinessId,
          email: user,
          first_name: String(value.first_name).trim(),
          last_name: String(value.last_name).trim(),
          business_role: role,
          is_default: value.is_default ? 1 : 0,
          ...confirmation,
          new_password: String(value.new_password),
          send_welcome_email: 0
        });
    request$.pipe(finalize(() => { this.saving = false; })).subscribe({
      next: () => {
        toast.success(this.selectedUser
          ? 'Asignación actualizada.'
          : this.selectedFrappeUser
          ? 'Usuario Frappe asignado al negocio.'
          : 'Usuario Frappe creado y asignado al negocio.');
        this.closeModal();
        this.refreshDataAndContext();
      },
      error: (error) => toast.error(this.readError(error))
    });
  }

  deactivate(user: FacturadaBusinessUser): void {
    if (!this.canManageUsers || !user.name || !this.activeBusinessId || !this.isActive(user)) return;
    const name = user.name;
    const business = this.activeBusinessId;
    this.alertService.confirm(
      `${this.fullName(user)} ya no podrá entrar a ${this.activeBusinessName}. Su cuenta no se elimina y puedes reactivarla cuando quieras.`,
      'Quitar acceso'
    ).then((result) => {
      if (!result.isConfirmed || business !== this.activeBusinessId) return;
      this.saving = true;
      this.usersService.deactivateBusinessUser(name, business)
        .pipe(finalize(() => { this.saving = false; }))
        .subscribe({
          next: () => {
            toast.success('La asignación fue desactivada. El usuario Frappe no fue eliminado.');
            this.refreshDataAndContext();
          },
          error: (error) => toast.error(this.readError(error))
        });
    });
  }

  private refreshDataAndContext(): void {
    const business = this.activeBusinessId;
    this.loadForActiveBusiness();
    this.companyService.get_empresa(business).subscribe({
      next: (context) => this.capabilities.setFromResponse(context),
      error: () => undefined
    });
  }

  fullName(user: FacturadaBusinessUser): string {
    return String(user.full_name || user.user_full_name || user.nombre_completo || user.user_data?.full_name || user.first_name || user.nombre || this.email(user) || '—');
  }

  email(user: FacturadaBusinessUser): string {
    return String(user.email || user.correo || user.user || '').trim();
  }

  roleName(record: FacturadaBusinessRole | FacturadaBusinessUser): string {
    return String(record.business_role || record.role || record.role_name || record.label || record.name || '—').trim();
  }

  /**
   * El valor que se envía al backend como `business_role`. Para un rol del
   * catálogo (`FacturadaBusinessRole`, de `get_available_business_roles`) es
   * siempre `name`, exacto, sin pasar por ningún otro alias — para no romper
   * el contrato si además trae `label`/`description` para mostrar.
   */
  roleValue(role: FacturadaBusinessRole): string {
    return String(role.name || '').trim();
  }

  /** Texto a mostrar para un rol del catálogo: el `label` que trae el backend, o el `name` si no hay label. */
  roleLabel(role: FacturadaBusinessRole): string {
    return String(role.label || role.name || '—').trim();
  }

  isActive(user: FacturadaBusinessUser): boolean {
    const status = this.normalized(user.status);
    return status ? status === 'ACTIVO' : this.toBoolean(user.enabled ?? true);
  }

  isDefault(user: FacturadaBusinessUser): boolean {
    return this.toBoolean(user.is_default);
  }

  trackBy = (_index: number, user: FacturadaBusinessUser): string => String(user.name || user.user || user.email || _index);

  private normalized(value: unknown): string {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
  }

  private toBoolean(value: unknown): boolean {
    return value === true || value === 1 || String(value).toLowerCase() === 'true';
  }

  private readError(error: any): string {
    const message = this.frappeError.handle(error);
    if (Number(error?.status) === 403) return 'No tiene permisos para administrar usuarios en este negocio.';
    return message || 'No se pudo completar la operación.';
  }
}
