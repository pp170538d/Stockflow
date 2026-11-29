import { Injectable, signal } from '@angular/core';
import { supabase } from '../../core/supabase/supabase.client';
import { UserProfile, UserRole } from '../../core/auth/user-profile.model';
import { demoFriendly } from '../../core/demo-error';

export interface ManagerObjectAssignment {
  object_id: string;
  object_name: string;
  assigned_at: string;
  assigned_by: string;
}

// Profile joined with its seller location and manager assignments.
export interface UserRow extends UserProfile {
  object?: { name: string } | null;
  manager_objects: ManagerObjectAssignment[];
}

const BLOCKED = 'This action is disabled in the demo account.';

@Injectable({ providedIn: 'root' })
export class UsersService {
  readonly users = signal<UserRow[]>([]);
  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    const { data, error } = await supabase
  .from('profiles')
  .select('*, object:objects!profiles_object_id_fkey ( name )')
  .order('created_at', { ascending: false });

    if (error) {
      this.error.set(error.message);
      this.loading.set(false);
      return;
    }

    const rows = ((data ?? []) as unknown as Omit<UserRow, 'manager_objects'>[]).map((u) => ({
      ...u,
      manager_objects: [] as ManagerObjectAssignment[],
    }));

    const managers = rows.filter((u) => u.role === 'MANAGER');
    const assignmentResults = await Promise.all(
      managers.map(async (manager) => {
        const { data: result, error: assignmentError } = await supabase.rpc('get_manager_objects', {
          p_manager_id: manager.id,
        });

        return {
          managerId: manager.id,
          items: assignmentError
            ? []
            : (((result as { items?: ManagerObjectAssignment[] } | null)?.items ?? [])),
          error: assignmentError?.message ?? null,
        };
      })
    );

    const firstAssignmentError = assignmentResults.find((r) => r.error)?.error;
    if (firstAssignmentError) this.error.set(firstAssignmentError);

    const assignments = new Map(assignmentResults.map((r) => [r.managerId, r.items]));
    this.users.set(
      rows.map((u) => ({
        ...u,
        manager_objects: assignments.get(u.id) ?? [],
      }))
    );
    this.loading.set(false);
  }

  async setRole(userId: string, role: UserRole): Promise<string | null> {
    const { data, error } = await supabase
      .from('profiles')
      .update({ role })
      .eq('id', userId)
      .select('id');

    if (error) return demoFriendly(error.message);
    if (!data || data.length === 0) return BLOCKED;
    return null;
  }

  async setObject(userId: string, objectId: string | null): Promise<string | null> {
    const { data, error } = await supabase
      .from('profiles')
      .update({ object_id: objectId })
      .eq('id', userId)
      .select('id');

    if (error) return demoFriendly(error.message);
    if (!data || data.length === 0) return BLOCKED;
    return null;
  }

  async setManagerObjects(managerId: string, objectIds: string[]): Promise<string | null> {
    const { error } = await supabase.rpc('set_manager_objects', {
      p_manager_id: managerId,
      p_object_ids: objectIds,
    });

    return error ? demoFriendly(error.message) : null;
  }
}
