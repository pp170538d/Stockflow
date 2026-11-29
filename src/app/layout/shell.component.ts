import { Component, computed, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { AuthService } from '../core/auth/auth.service';
import { NAV_ITEMS, NavSection } from './nav-items';
import { CommandPaletteComponent } from '../shared/ui/command-palette.component';
import { ToastHostComponent } from '../shared/ui/toast-host.component';
import { ConfirmHostComponent } from '../shared/ui/confirm-host.component';
import { RequestNotificationBellComponent } from '../shared/ui/request-notification-bell.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    CommandPaletteComponent,
    RequestNotificationBellComponent,
    ToastHostComponent,
    ConfirmHostComponent,
  ],
  templateUrl: './shell.component.html',
})
export class ShellComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly collapsed = signal(false);
  readonly mobileOpen = signal(false);
  readonly shortcut = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K';
  readonly navItems = computed(() => NAV_ITEMS.filter(item => !item.adminOnly || this.auth.isAdmin()));
  readonly navSections: NavSection[] = ['OVERVIEW', 'OPERATIONS', 'MANAGE', 'ADMIN'];
  itemsFor(section: NavSection) { return this.navItems().filter(item => item.section === section); }
  readonly initials = computed(() => { const p = this.auth.profile(); const src = p?.full_name || p?.email || '?'; return src.substring(0, 2).toUpperCase(); });
  toggleCollapse(): void { this.collapsed.update(v => !v); }
  toggleMobile(): void { this.mobileOpen.update(v => !v); }
  closeMobile(): void { this.mobileOpen.set(false); }
  async signOut(): Promise<void> { await this.auth.logout(); await this.router.navigateByUrl('/login'); }
}
