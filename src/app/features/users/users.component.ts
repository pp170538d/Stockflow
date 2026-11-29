import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { supabase } from '../../core/supabase/supabase.client';
import { AuthService } from '../../core/auth/auth.service';
import { UsersService, UserRow } from './users.service';
import { BusinessObject } from '../objects/object.model';
import { UserRole } from '../../core/auth/user-profile.model';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { DrawerComponent } from '../../shared/ui/drawer.component';
import { ToastService } from '../../shared/ui/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';

@Component({
  selector: 'app-users',
  standalone: true,
  imports: [DatePipe, BadgeComponent, EmptyStateComponent, DrawerComponent],
  templateUrl: './users.component.html',
})
export class UsersComponent implements OnInit {
  readonly svc = inject(UsersService);
  readonly auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly search = signal('');
  readonly objects = signal<BusinessObject[]>([]);

  readonly drawerOpen = signal(false);
  readonly editingUser = signal<UserRow | null>(null);
  readonly draftRole = signal<UserRole>('SELLER');
  readonly draftObjectId = signal<string>('');
  readonly draftManagerObjectIds = signal<string[]>([]);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const list = this.svc.users();
    if (!q) return list;

    return list.filter(
      (u) =>
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q) ||
        u.manager_objects.some((o) => o.object_name.toLowerCase().includes(q))
    );
  });

  async ngOnInit(): Promise<void> {
    await this.svc.load();
    const { data } = await supabase.from('objects').select('*').eq('active', true).order('name');
    this.objects.set((data ?? []) as BusinessObject[]);
  }

  openEdit(u: UserRow): void {
    if (this.auth.isDemo()) return;

    this.editingUser.set(u);
    this.draftRole.set(u.role);
    this.draftObjectId.set(u.object_id ?? '');
    this.draftManagerObjectIds.set(u.manager_objects.map((o) => o.object_id));
    this.formError.set(null);
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    if (this.saving()) return;
    this.drawerOpen.set(false);
  }

  toggleManagerObject(objectId: string, checked: boolean): void {
    this.draftManagerObjectIds.update((ids) =>
      checked ? [...new Set([...ids, objectId])] : ids.filter((id) => id !== objectId)
    );
  }

  isManagerObjectSelected(objectId: string): boolean {
    return this.draftManagerObjectIds().includes(objectId);
  }

  locationSummary(u: UserRow): string {
    if (u.role === 'ADMIN') return 'All locations';
    if (u.role === 'MANAGER') {
      const names = u.manager_objects.map((o) => o.object_name);
      if (names.length === 0) return 'No locations assigned';
      if (names.length <= 2) return names.join(', ');
      return `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
    }
    return u.object?.name ?? 'No location assigned';
  }

  roleTone(role: UserRole): 'info' | 'warning' | 'success' {
    if (role === 'ADMIN') return 'info';
    if (role === 'MANAGER') return 'warning';
    return 'success';
  }

  async save(): Promise<void> {
    if (this.auth.isDemo()) {
      this.formError.set('This action is disabled in the demo account.');
      return;
    }

    const u = this.editingUser();
    if (!u) return;

    const nextRole = this.draftRole();
    if (this.isSelf(u) && u.role === 'ADMIN' && nextRole !== 'ADMIN') {
      this.formError.set("You can't remove your own admin role.");
      return;
    }

    if (nextRole === 'SELLER' && !this.draftObjectId()) {
      this.formError.set('Choose a location for the seller.');
      return;
    }

    if (nextRole === 'MANAGER' && this.draftManagerObjectIds().length === 0) {
      this.formError.set('Choose at least one location for the manager.');
      return;
    }

    if (nextRole === 'ADMIN' && u.role !== 'ADMIN') {
      const ok = await this.confirm.ask({
        title: 'Grant admin access?',
        message: `${u.full_name || u.email} will get full access to every object and all management actions.`,
        confirmLabel: 'Make admin',
        tone: 'danger',
      });
      if (!ok) return;
    }

    this.saving.set(true);
    this.formError.set(null);

    let err: string | null = null;

    // Clear manager assignments while the profile is still a manager.
    if (u.role === 'MANAGER' && nextRole !== 'MANAGER') {
      err = await this.svc.setManagerObjects(u.id, []);
    }

    if (!err && u.role !== nextRole) {
      err = await this.svc.setRole(u.id, nextRole);
    }

    if (!err) {
      const objectId = nextRole === 'SELLER' ? this.draftObjectId() : null;
      err = await this.svc.setObject(u.id, objectId);
    }

    if (!err && nextRole === 'MANAGER') {
      err = await this.svc.setManagerObjects(u.id, this.draftManagerObjectIds());
    }

    if (!err) await this.svc.load();
    this.saving.set(false);

    if (err) {
      this.formError.set(err);
      this.toast.error(err);
      return;
    }

    this.drawerOpen.set(false);
    this.toast.success(`${u.full_name || u.email} updated.`);
  }

  isSelf(u: UserRow): boolean {
    return u.id === this.auth.profile()?.id;
  }
}
