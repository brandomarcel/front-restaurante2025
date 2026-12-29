import { Component, Input } from '@angular/core';
import { OrderGroup } from '../order-status.utils';

/**
 * Marca de etapa: el círculo se va llenando (vacío, a medias, lleno con visto).
 * La forma dice la etapa aunque no se distingan los colores; el nombre va siempre al lado.
 */
@Component({
  selector: 'app-stage-mark',
  standalone: true,
  template: '',
  host: { '[class]': '"is-" + stage', 'aria-hidden': 'true' },
  styles: [`
    :host {
      position: relative; display: inline-block; flex: none; width: 1.25rem; height: 1.25rem;
      border: 3px solid var(--muted-foreground); border-radius: 9999px;
    }
    :host(.is-NEW) { border-color: var(--primary); }
    :host(.is-CONFIRM) { border-color: var(--warning-500); border-style: dashed; }
    :host(.is-PREP) { border-color: var(--warning-500); background: linear-gradient(90deg, var(--warning-500) 50%, transparent 50%); }
    :host(.is-READY) { border-color: var(--success); background: var(--success); }
    :host(.is-SERVED), :host(.is-CLOSED) { background: var(--muted-foreground); }
    :host(.is-READY)::after, :host(.is-SERVED)::after, :host(.is-CLOSED)::after {
      content: ''; position: absolute; left: 50%; top: 44%; width: 0.3rem; height: 0.6rem;
      border: solid var(--background); border-width: 0 2.5px 2.5px 0; transform: translate(-50%, -50%) rotate(45deg);
    }
  `],
})
export class StageMarkComponent {
  @Input({ required: true }) stage!: OrderGroup;
}
