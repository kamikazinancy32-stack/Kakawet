import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiHost } from './shared/ui';
import { WelcomeCelebration } from './shared/welcome-celebration';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, UiHost, WelcomeCelebration],
  template: `<router-outlet /><app-ui-host /><app-welcome-celebration />`,
})
export class App {}
