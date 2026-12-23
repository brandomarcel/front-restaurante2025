import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CompanyCapabilitiesService } from 'src/app/core/services/company-capabilities.service';
import { CajaNavComponent } from './caja-nav.component';

describe('CajaNavComponent — elemento host', () => {
  it('el host es un bloque para que el space-y de la pantalla lo separe', () => {
    TestBed.configureTestingModule({
      imports: [CajaNavComponent],
      providers: [provideRouter([]), { provide: CompanyCapabilitiesService, useValue: { isEnabled: () => true, hasPermission: () => false } }]
    });
    const fixture = TestBed.createComponent(CajaNavComponent);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).classList).toContain('block');
  });
});
