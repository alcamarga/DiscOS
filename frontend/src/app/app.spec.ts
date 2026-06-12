import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AppComponent } from './app';
import { ApiHealthService } from './services/api-health.service';

describe('AppComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [
        {
          provide: ApiHealthService,
          useValue: {
            obtenerSalud: () =>
              of({ status: 'ok', service: 'Pizzeria App Core API' }),
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(AppComponent);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render the main application title', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const logoAlt = compiled.querySelector('.header-isotipo-img')?.getAttribute('alt') ?? '';
    expect(logoAlt).toContain('Seasons Club');
  }, 10000);
});
