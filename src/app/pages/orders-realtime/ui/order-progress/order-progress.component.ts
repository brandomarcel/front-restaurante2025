import { Component, Input } from '@angular/core';
import { OrderVM } from 'src/app/services/realtime-orders.service';
import { kitchenProgress } from '../order-status.utils';

/** «1 de 3 platos listos» con su barra; igual en Cocina y en Caja. */
@Component({
  selector: 'app-order-progress',
  standalone: true,
  template: `
    <span class="text">{{ progress.done }} de {{ progress.total }} {{ progress.total === 1 ? 'plato listo' : 'platos listos' }}</span>
    <span class="track" aria-hidden="true"><i [style.width.%]="progress.total ? (100 * progress.done) / progress.total : 0"></i></span>
  `,
  styles: [`
    :host { display: block; }
    .text { font-size: 0.875rem; font-weight: 600; color: var(--foreground); }
    .track { display: block; height: 0.5rem; margin-top: 0.25rem; overflow: hidden; border-radius: 9999px; background: var(--warning-100); }
    .track i { display: block; height: 100%; background: var(--warning-500); transition: width .25s ease-out; }
    @media (prefers-reduced-motion: reduce) { .track i { transition: none; } }
  `],
})
export class OrderProgressComponent {
  @Input({ required: true }) order!: OrderVM;

  get progress(): { done: number; total: number } {
    return kitchenProgress(this.order);
  }
}
