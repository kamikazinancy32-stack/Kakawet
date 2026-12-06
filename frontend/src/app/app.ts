import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { UiHost } from './shared/ui';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, UiHost],
  template: `<router-outlet /><app-ui-host />`,
})
export class App {}
