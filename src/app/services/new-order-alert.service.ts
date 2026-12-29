import { Injectable } from '@angular/core';
import { toast } from 'ngx-sonner';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { orderPlace, unconfirmedItems } from 'src/app/core/utils/order-confirmation';
import { OrderConfirmationService, confirmToastId } from './order-confirmation.service';
import { PrintStationService } from './print-station.service';
import { RestaurantRealtimeService } from './restaurant-realtime.service';

const ALERT_SOUND_KEY = 'facturada.caja.sound';
const ALERT_DURATION_MS = 30000;

/**
 * Avisa a Caja de cada pedido nuevo creado por otra persona (mesero), sin importar
 * en qué pantalla esté: sonido, aviso con «Imprimir comanda» a un toque y contador en
 * la pestaña del navegador mientras no se mire.
 *
 * Solo avisa a quien cobra (`billing.create`) y puede ver órdenes. El mesero y
 * Cocina no reciben este aviso; Cocina ya tiene su propia pantalla.
 *
 * Si este equipo es estación de impresión (`PrintStationService`, QZ Tray), además
 * manda la comanda a cocina: también la de los pedidos que crea la propia Caja y
 * también en un equipo de Cocina.
 */
@Injectable({ providedIn: 'root' })
export class NewOrderAlertService {
  private started = false;
  private readonly seen = new Set<string>();
  private unseen = 0;
  private baseTitle = '';
  private audioContext: AudioContext | null = null;

  constructor(
    private realtime: RestaurantRealtimeService,
    private capabilities: CompanyCapabilitiesService,
    private station: PrintStationService,
    private confirmation: OrderConfirmationService
  ) {}

  /** Idempotente: el layout lo llama al entrar; solo se engancha una vez. */
  start(): void {
    if (this.started || (!this.shouldAlert() && !this.station.available && !this.capabilities.ordersNeedConfirmation)) return;
    this.started = true;
    this.station.reportStartup();
    this.baseTitle = document.title;
    this.realtime.activate();
    this.realtime.events$.subscribe((event) => {
      if (event.event_type.startsWith('order.')) this.onConfirmation(event.action, event.data);
      if (event.event_type === 'order.created') this.onOrderCreated(event.data);
      else if (event.event_type === 'order.updated' && event.action === 'items_added') this.onItemsAdded(event.data);
      else if (event.event_type === 'order.updated' && event.action === 'item_voided') this.onItemVoided(event.data);
    });
    // Mientras quede un pedido sin confirmar, cocina no sabe que existe: se insiste cada minuto.
    this.confirmation.reminder$.subscribe(() => this.playSound());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.clearTitleBadge(); });
    window.addEventListener('focus', () => this.clearTitleBadge());
    // El navegador solo permite audio tras un gesto: el primero habilita el sonido.
    const unlock = () => {
      this.ensureAudio();
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  }

  get soundEnabled(): boolean {
    try { return localStorage.getItem(ALERT_SOUND_KEY) !== '0'; } catch { return true; }
  }

  setSoundEnabled(enabled: boolean): void {
    try { localStorage.setItem(ALERT_SOUND_KEY, enabled ? '1' : '0'); } catch { /* solo esta sesión */ }
    if (enabled) this.playSound();
  }

  /** El usuario actual recibe avisos de pedidos (cobra y ve órdenes). */
  get available(): boolean {
    return this.shouldAlert();
  }

  private shouldAlert(): boolean {
    return this.capabilities.isEnabled('orders')
      && this.capabilities.hasPermission('restaurant.orders.read')
      && this.capabilities.hasPermission('billing.create');
  }

  /** Pedidos «Por confirmar»: a Caja le llega para confirmarlo; al mesero, lo que Caja decidió. */
  private onConfirmation(action: string, order: any): void {
    const name = String(order?.name || '').trim();
    if (!name) return;
    const toastId = confirmToastId(name);
    const pending = unconfirmedItems(order);
    if (!pending.length) toast.dismiss(toastId);

    if (this.confirmation.available) {
      if (!pending.length || (action !== 'created' && action !== 'items_pending')) return;
      const key = `${name}?${pending.map((row) => row.name).join(',')}`;
      if (this.seen.has(key)) return;
      this.seen.add(key);
      const count = pending.reduce((sum, row) => sum + (Number(row?.qty) || 0), 0);
      this.playSound();
      this.addTitleBadge();
      toast.warning(`Por confirmar · ${orderPlace(order)}`, {
        id: toastId,
        description: [order?.waiter_name || order?.waiter, `${count} ${count === 1 ? 'producto' : 'productos'}`].filter(Boolean).join(' · '),
        duration: ALERT_DURATION_MS,
        action: { label: 'Confirmar', onClick: () => this.confirmation.confirm(order) },
        cancel: { label: 'Revisar', onClick: () => this.confirmation.openDialog(name) },
      });
      return;
    }

    const me = this.currentUserEmail();
    if (!me || String(order?.waiter || '').toLowerCase() !== me) return;
    if (action === 'items_rejected') {
      const items = (order?.rejected_items || []).map((row: any) => `${row.qty} × ${row.item_name}`).join(', ');
      this.playSound();
      toast.error(`Caja no aceptó · ${orderPlace(order)}`, {
        description: [items, order?.reject_reason].filter(Boolean).join(': '),
        duration: ALERT_DURATION_MS,
      });
    } else if (order?.confirmed_by) {
      toast.success(`Caja confirmó · ${orderPlace(order)}`, { duration: 8000 });
    }
  }

  private onOrderCreated(order: any): void {
    const name = String(order?.name || '').trim();
    if (!name || this.seen.has(name)) return;
    this.seen.add(name);
    if (/cancel/i.test(String(order?.status || ''))) return;
    const where = order?.table_name || order?.table ? `Mesa ${order.table_name || order.table}` : (order?.alias || 'Sin mesa');
    // La comanda va a cocina aunque el pedido lo haya creado este mismo equipo.
    const autoPrint = this.station.autoPrintActive;
    // Lo que crea el propio usuario (POS de Caja) no necesita aviso.
    const me = this.currentUserEmail();
    // Lo confirmado por Caja ya se avisó cuando llegó: aquí solo falta la comanda.
    if (!this.shouldAlert() || order?.confirmed_by || (me && String(order?.waiter || '').toLowerCase() === me)) {
      if (autoPrint) this.printQuietly(name, false, name, where);
      return;
    }

    const who = order?.waiter_name || order?.waiter || '';
    const count = (order?.items || []).reduce((sum: number, row: any) => sum + (Number(row?.qty) || 0), 0);
    const detail = [who, count ? `${count} ${count === 1 ? 'producto' : 'productos'}` : ''].filter(Boolean).join(' · ');

    this.playSound();
    this.addTitleBadge();
    if (autoPrint) void this.station.autoPrint(name, false, name, where);
    toast.success(`Nuevo pedido · ${where}`, {
      description: [detail, autoPrint ? 'Comanda enviada a cocina' : ''].filter(Boolean).join(' · ') || undefined,
      duration: ALERT_DURATION_MS,
      action: {
        label: autoPrint ? 'Reimprimir' : 'Imprimir comanda',
        onClick: () => this.station.printComanda(name, false, () => this.station.openWindow(name)),
      },
    });
  }

  /** Un Gerente/Administrador anuló un producto: el total que se cobrará bajó. Sin sonido ni impresión. */
  private onItemVoided(order: any): void {
    const voided = order?.voided_item;
    const name = String(order?.name || '').trim();
    const key = `${name}~${voided?.name || ''}`;
    if (!name || !voided?.name || this.seen.has(key) || !this.shouldAlert()) return;
    this.seen.add(key);
    const me = this.currentUserEmail();
    if (me && String(voided?.voided_by || '').toLowerCase() === me) return;

    const where = order?.table_name || order?.table ? `Mesa ${order.table_name || order.table}` : (order?.alias || 'Sin mesa');
    toast.warning(`Producto anulado · ${where}`, {
      description: `${voided.qty} × ${voided.item_name}: ${voided.reason}. Nuevo total $${Number(order?.total || 0).toFixed(2)}.`,
      duration: ALERT_DURATION_MS,
    });
  }

  /** «El cliente pidió algo más»: avisa y manda a imprimir solo la comanda adicional. */
  private onItemsAdded(order: any): void {
    const name = String(order?.name || '').trim();
    const batch = Number(order?.addition_batch) || 0;
    const key = `${name}#${batch}`;
    if (!name || !batch || this.seen.has(key)) return;
    this.seen.add(key);
    const where = order?.table_name || order?.table ? `Mesa ${order.table_name || order.table}` : (order?.alias || 'Sin mesa');
    const autoPrint = this.station.autoPrintActive;
    const me = this.currentUserEmail();
    if (!this.shouldAlert() || order?.confirmed_by || (me && String(order?.added_by || '').toLowerCase() === me)) {
      if (autoPrint) this.printQuietly(name, true, key, where);
      return;
    }

    const added = (order?.items || []).filter((row: any) => Number(row?.addition_batch) === batch);
    const count = added.reduce((sum: number, row: any) => sum + (Number(row?.qty) || 0), 0);
    const detail = [count ? `+${count} ${count === 1 ? 'producto' : 'productos'}` : '', order?.added_by || ''].filter(Boolean).join(' · ');

    this.playSound();
    this.addTitleBadge();
    if (autoPrint) void this.station.autoPrint(name, true, key, where);
    toast.success(`Pedido ampliado · ${where}`, {
      description: [detail, autoPrint ? 'Comanda adicional enviada a cocina' : ''].filter(Boolean).join(' · ') || undefined,
      duration: ALERT_DURATION_MS,
      action: {
        label: autoPrint ? 'Reimprimir' : 'Imprimir comanda adicional',
        onClick: () => this.station.printComanda(name, true, () => this.station.openWindow(name, true)),
      },
    });
  }

  /** Sin aviso de pedido (lo creó este equipo, o es un equipo de Cocina): solo confirma que salió. */
  private printQuietly(name: string, additional: boolean, key: string, where: string): void {
    void this.station.autoPrint(name, additional, key, where).then((printed) => {
      if (!printed) return;
      toast.success(`${additional ? 'Comanda adicional' : 'Comanda'} enviada a cocina · ${where}`, {
        duration: 6000,
        action: { label: 'Reimprimir', onClick: () => this.station.printComanda(name, additional, () => this.station.openWindow(name, additional)) },
      });
    });
  }

  private currentUserEmail(): string {
    try { return String(JSON.parse(localStorage.getItem('user') || 'null')?.email || '').toLowerCase(); } catch { return ''; }
  }

  private addTitleBadge(): void {
    if (!document.hidden) return;
    this.unseen += 1;
    document.title = `(${this.unseen}) Nuevo pedido · ${this.baseTitle}`;
  }

  private clearTitleBadge(): void {
    if (!this.unseen) return;
    this.unseen = 0;
    document.title = this.baseTitle;
  }

  private ensureAudio(): AudioContext | null {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return null;
      this.audioContext ??= new Ctx();
      void this.audioContext.resume();
      return this.audioContext;
    } catch { return null; }
  }

  /** Tres tonos ascendentes (distintos de Cocina). Si el navegador bloquea el audio, queda el aviso visual. */
  private playSound(): void {
    if (!this.soundEnabled) return;
    const ctx = this.ensureAudio();
    if (!ctx) return;
    [0, 0.16, 0.32].forEach((offset, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = [660, 880, 1100][index];
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.15);
    });
  }
}
