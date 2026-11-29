
import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { supabase } from '../../core/supabase/supabase.client';
import { AuthService } from '../../core/auth/auth.service';
import { StockCountService } from './stock-count.service';
import { StockCountSummary } from './stock-count.model';
import { BusinessObject } from '../objects/object.model';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { CountSummaryComponent } from './count-summary.component';
import { LocationPickerComponent } from '../../shared/ui/location-picker.component';

@Component({
  selector: 'app-count-history',
  standalone: true,
  imports: [DatePipe, RouterLink, BadgeComponent, EmptyStateComponent, CountSummaryComponent, LocationPickerComponent,],
  templateUrl: './count-history.component.html',
})
export class CountHistoryComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly svc = inject(StockCountService);
  readonly auth = inject(AuthService);

  readonly objects = signal<BusinessObject[]>([]);
  readonly objectId = signal<string | null>(null);
  readonly loading = signal(false);

  // Read-only detail drawer
  readonly detailOpen = signal(false);
  readonly detailCount = signal<StockCountSummary | null>(null);

  readonly isAdmin = computed(() => this.auth.isAdmin());
  readonly canSelectLocation = computed(() => this.auth.isAdmin() || this.auth.isManager());

  async ngOnInit(): Promise<void> {
    const paramObject = this.route.snapshot.queryParamMap.get('object');
    if (this.canSelectLocation()) {
      const { data } = await supabase.from('objects').select('*').eq('active', true).order('name');
      const objects = (data ?? []) as BusinessObject[];
      this.objects.set(objects);
      const remembered = typeof localStorage !== 'undefined' ? localStorage.getItem('stockflow.activeObjectId') : null;
      const chosen = objects.find((o) => o.id === paramObject)?.id ?? objects.find((o) => o.id === remembered)?.id ?? objects[0]?.id ?? null;
      if (chosen) await this.selectObject(chosen);
    } else {
      const own = this.auth.profile()?.object_id ?? null;
      if (own) await this.selectObject(own);
    }
  }

  async selectObject(objectId: string): Promise<void> {
    this.objectId.set(objectId);
    if (this.canSelectLocation() && typeof localStorage !== 'undefined') localStorage.setItem('stockflow.activeObjectId', objectId);
    this.loading.set(true);
    await this.svc.loadSummaries(objectId);
    this.loading.set(false);
  }

  hasVariance(s: StockCountSummary): boolean {
    return s.discrepancies > 0;
  }

  openDetail(s: StockCountSummary): void {
    this.detailCount.set(s);
    this.detailOpen.set(true);
  }

  closeDetail(): void {
    this.detailOpen.set(false);
    this.detailCount.set(null);
  }

  back(): void {
    this.router.navigate(['/stock-count']);
  }
}
