import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators,
  AbstractControl, ValidationErrors,
} from '@angular/forms';
import { supabase } from '../../core/supabase/supabase.client';
import { AuthService } from '../../core/auth/auth.service';
import { StockCountService } from './stock-count.service';
import { StockCountLineInput } from './stock-count.model';
import { BusinessObject } from '../objects/object.model';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { ToastService } from '../../shared/ui/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { LocationPickerComponent } from '../../shared/ui/location-picker.component';
import { ProductImageComponent } from '../../shared/ui/product-image.component';
import {
  COUNT_OVER_REASONS, COUNT_SHORT_REASONS, CountReasonCode, ReasonOption,
} from '../../core/stock/reason-codes';

type View = 'all' | 'todo' | 'diff';

interface LineValue {
  expected_qty: number;
  counted_qty: number | null;
}

/**
 * A reason CODE is required whenever counted ≠ expected (mirrors the DB rule),
 * and it must fit the direction (e.g. "Found stock" only when counted is higher).
 * The free-text note stays optional.
 */
function reasonRequiredOnVariance(group: AbstractControl): ValidationErrors | null {
  const expected = group.get('expected_qty')?.value ?? 0;
  const counted = group.get('counted_qty')?.value;
  if (counted === null || counted === '' || counted === undefined) return null;
  const diff = Number(counted) - expected;
  if (diff === 0) return null;
  const code = group.get('reason_code')?.value as string;
  const allowed = (diff < 0 ? COUNT_SHORT_REASONS : COUNT_OVER_REASONS).map((r) => r.code as string);
  return code && allowed.includes(code) ? null : { reasonRequired: true };
}

@Component({
  selector: 'app-stock-count',
  standalone: true,
  imports: [ReactiveFormsModule, EmptyStateComponent, LocationPickerComponent, ProductImageComponent],
  templateUrl: './stock-count.component.html',
  styles: [`
    @keyframes rowIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    .row-in { animation: rowIn .45s cubic-bezier(.2,.8,.2,1) backwards; }

    @keyframes pop { 0% { transform: scale(.6); opacity: 0; } 60% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; } }
    .pop { animation: pop .3s cubic-bezier(.2,.8,.2,1); }

    /* hide native number spinners — we have real +/- buttons */
    input[type=number]::-webkit-outer-spin-button,
    input[type=number]::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    input[type=number] { -moz-appearance: textfield; }

    .sk { position: relative; overflow: hidden; background: #f1f5f9; border-radius: .5rem; }
    .sk::after { content: ''; position: absolute; inset: 0; transform: translateX(-100%);
      background: linear-gradient(90deg, transparent, rgba(255,255,255,.7), transparent);
      animation: shimmer 1.3s infinite; }
    @keyframes shimmer { 100% { transform: translateX(100%); } }

    @media (prefers-reduced-motion: reduce) {
      .row-in, .pop, .sk::after { animation: none; }
    }
  `],
})
export class StockCountComponent implements OnInit {
  private fb = inject(FormBuilder);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  readonly svc = inject(StockCountService);
  readonly auth = inject(AuthService);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);

  readonly objects = signal<BusinessObject[]>([]);
  readonly objectId = signal<string | null>(null);
  readonly objectName = signal<string>('');
  readonly search = signal('');
  readonly view = signal<View>('all');
  readonly building = signal(false);
  readonly scanValue = signal('');
  readonly scanError = signal<string | null>(null);
  readonly lastScannedProductId = signal<string | null>(null);

  readonly canSelectLocation = computed(() =>
    this.auth.isAdmin() || this.auth.isManager()
  );

  readonly form: FormGroup = this.fb.group({
    counted_by: [''],
    note: [''],
    lines: this.fb.array([]),
  });

  private readonly formValue = toSignal(this.form.valueChanges, { initialValue: this.form.value });

  get lines(): FormArray {
    return this.form.get('lines') as FormArray;
  }

  /**
   * A person's display name for the audit trail. Prefer full_name; if that's
   * empty, fall back to the part of the email before "@".
   */
  private displayName(): string {
    const p = this.auth.profile();
    const full = (p?.full_name ?? '').trim();
    if (full) return full;
    const email = (p?.email ?? '').trim();
    if (email.includes('@')) return email.split('@')[0];
    return email;
  }

  async ngOnInit(): Promise<void> {
    this.form.patchValue({ counted_by: this.displayName() });

    const paramObject = this.route.snapshot.queryParamMap.get('object');

    if (this.canSelectLocation()) {
      // RLS returns every active object for ADMIN and only assigned objects for MANAGER.
      const { data, error } = await supabase
        .from('objects')
        .select('*')
        .eq('active', true)
        .order('name');

      if (error) {
        this.toast.error(error.message);
        return;
      }

      const objects = (data ?? []) as BusinessObject[];
      this.objects.set(objects);

      const remembered =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('stockflow.activeObjectId')
          : null;

      const chosen =
        objects.find((o) => o.id === paramObject)?.id ??
        objects.find((o) => o.id === remembered)?.id ??
        objects[0]?.id ??
        null;

      if (chosen) await this.selectObject(chosen);
    } else {
      const own = this.auth.profile()?.object_id ?? null;
      if (!own) return;

      const { data } = await supabase
        .from('objects')
        .select('*')
        .eq('id', own)
        .maybeSingle();

      if (data) this.objects.set([data as BusinessObject]);
      await this.selectObject(own);
    }
  }

  async selectObject(objectId: string): Promise<void> {
    this.objectId.set(objectId);
    if (this.canSelectLocation() && typeof localStorage !== 'undefined') {
      localStorage.setItem('stockflow.activeObjectId', objectId);
    }
    this.objectName.set(this.objects().find((o) => o.id === objectId)?.name ?? '');
    this.view.set('all');
    await this.build(objectId);
  }

  /** Every line starts EMPTY — nothing counts until someone actually counts it. */
  private async build(objectId: string): Promise<void> {
    this.building.set(true);

    this.scanValue.set('');
    this.scanError.set(null);
    this.lastScannedProductId.set(null);

    await this.svc.loadCountable(objectId);
    const countable = this.svc.countable();
    const productIds = countable.map((r) => r.product_id);
    const imageMap = new Map<string, { image_path: string | null; image_version: number }>();

    if (productIds.length) {
      const { data, error } = await supabase
        .from('products')
        .select('id, image_path, image_version')
        .in('id', productIds);

      if (error) {
        this.toast.error(error.message);
        this.building.set(false);
        return;
      }

      for (const product of (data ?? []) as {
        id: string;
        image_path: string | null;
        image_version: number | null;
      }[]) {
        imageMap.set(product.id, {
          image_path: product.image_path ?? null,
          image_version: Number(product.image_version ?? 0),
        });
      }
    }

    this.lines.clear();
    for (const r of countable) {
      this.lines.push(
        this.fb.group(
          {
            product_id: [r.product_id],
            product_name: [r.name],
            product_sku: [r.sku],
            product_barcode: [r.barcode ?? null],
            category: [(r as any).category ?? ''],
            image_path: [imageMap.get(r.product_id)?.image_path ?? null],
            image_version: [imageMap.get(r.product_id)?.image_version ?? 0],
            expected_qty: [r.expected_qty],
            counted_qty: [null as number | null, [Validators.required, Validators.min(0)]],
            reason_code: [''],
            reason: [''],
          },
          { validators: reasonRequiredOnVariance }
        )
      );
    }
    this.building.set(false);
  }

  // ---------- row helpers ----------
  isCounted(row: AbstractControl): boolean {
    const v = row.get('counted_qty')?.value;
    return v !== null && v !== '' && v !== undefined;
  }

  variance(row: AbstractControl): number {
    if (!this.isCounted(row)) return 0;
    return Number(row.get('counted_qty')?.value) - (row.get('expected_qty')?.value ?? 0);
  }

  needsReason(row: AbstractControl): boolean {
    return this.isCounted(row) && this.variance(row) !== 0;
  }

  /** 'todo' | 'match' | 'short' | 'over' — drives every colour on the row. */
  state(row: AbstractControl): 'todo' | 'match' | 'short' | 'over' {
    if (!this.isCounted(row)) return 'todo';
    const v = this.variance(row);
    return v === 0 ? 'match' : v < 0 ? 'short' : 'over';
  }

  stateLabel(row: AbstractControl): string {
    const v = this.variance(row);
    switch (this.state(row)) {
      case 'todo': return 'Not counted';
      case 'match': return 'Match';
      case 'short': return `Short ${Math.abs(v)}`;
      default: return `Over ${v}`;
    }
  }

  stateChip(row: AbstractControl): string {
    return {
      todo: 'bg-slate-100 text-slate-500 ring-slate-200',
      match: 'bg-green-50 text-green-700 ring-green-200',
      short: 'bg-amber-50 text-amber-700 ring-amber-200',
      over: 'bg-blue-50 text-blue-700 ring-blue-200',
    }[this.state(row)];
  }

  stateBar(row: AbstractControl): string {
    return {
      todo: 'bg-slate-200',
      match: 'bg-status-delivered',
      short: 'bg-status-pending',
      over: 'bg-status-approved',
    }[this.state(row)];
  }

  // ---------- standardized reasons ----------
  /** Options that fit this row's direction (short vs over). */
  reasonOptions(row: AbstractControl): ReasonOption<CountReasonCode>[] {
    return this.variance(row) < 0 ? COUNT_SHORT_REASONS : COUNT_OVER_REASONS;
  }

  selectedReason(row: AbstractControl): string {
    return row.get('reason_code')?.value ?? '';
  }

  setReason(row: AbstractControl, code: CountReasonCode): void {
    row.get('reason_code')?.setValue(code);
    row.markAsTouched();
  }

  // ---------- barcode / SKU scanner ----------

  onScanInput(value: string): void {
    this.scanValue.set(value);
    this.scanError.set(null);
  }

  /**
   * A physical scanner types the barcode and sends Enter.
   * Exact barcode or exact SKU increments the counted quantity by one.
   */
  onScanEnter(event: Event): void {
    event.preventDefault();

    const raw = this.scanValue().trim();
    const normalized = raw.toLowerCase();

    if (!raw) return;

    const row = this.lines.controls.find((candidate) => {
      const barcode = String(
        candidate.get('product_barcode')?.value ?? ''
      ).trim();

      const sku = String(
        candidate.get('product_sku')?.value ?? ''
      ).trim().toLowerCase();

      return barcode === raw || sku === normalized;
    });

    if (!row) {
      this.scanError.set(`No product found for "${raw}".`);
      this.scanValue.set('');
      this.focusScanner();
      return;
    }

    this.view.set('all');
this.search.set('');

    const productId = String(row.get('product_id')?.value ?? '');

    this.step(row, 1);
    this.scanError.set(null);
    this.scanValue.set('');

    this.lastScannedProductId.set(null);

    setTimeout(() => {
      this.lastScannedProductId.set(productId);

      document
        .getElementById(`count-row-${productId}`)
        ?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });

      this.focusScanner();
    });
  }

  private focusScanner(): void {
    setTimeout(() => {
      document
        .getElementById('count-scan')
        ?.focus();
    });
  }

  // ---------- counting actions ----------
  step(row: AbstractControl, delta: number): void {
    const ctrl = row.get('counted_qty');
    const current = this.isCounted(row) ? Number(ctrl?.value) : 0;
    ctrl?.setValue(Math.max(0, current + delta));
    ctrl?.markAsTouched();
  }

  /** One tap: "I counted it and it is exactly what the system says." */
  confirmExpected(row: AbstractControl): void {
    row.get('counted_qty')?.setValue(row.get('expected_qty')?.value);
    row.get('reason_code')?.setValue('');
    row.get('reason')?.setValue('');
    row.get('counted_qty')?.markAsTouched();
  }

  clearRow(row: AbstractControl): void {
    row.get('counted_qty')?.setValue(null);
    row.get('reason_code')?.setValue('');
    row.get('reason')?.setValue('');
  }

  /** Enter jumps to the next counted input — fast keyboard counting. */
  focusNext(event: Event): void {
    event.preventDefault();
    const current = event.target as HTMLElement;
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('input[data-count]'))
      .filter((el) => el.offsetParent !== null);
    const i = inputs.indexOf(current as HTMLInputElement);
    inputs[i + 1]?.focus();
    inputs[i + 1]?.select();
  }

  /** Search + view filter over the FormArray — hidden rows still submit. */
  visible(row: AbstractControl): boolean {
    const v = this.view();
    if (v === 'todo' && this.isCounted(row)) return false;
    if (v === 'diff' && !this.needsReason(row)) return false;

    const q = this.search().trim().toLowerCase();
    if (!q) return true;
    const name = String(
      row.get('product_name')?.value ?? ''
    ).toLowerCase();

    const sku = String(
      row.get('product_sku')?.value ?? ''
    ).toLowerCase();

    const barcode = String(
      row.get('product_barcode')?.value ?? ''
    ).toLowerCase();

    return (
      name.includes(q) ||
      sku.includes(q) ||
      barcode.includes(q)
    );
  }

  readonly visibleCount = computed(() => {
    this.formValue();
    this.search();
    this.view();
    return this.lines.controls.filter((r) => this.visible(r)).length;
  });

  /** Clear every count and start over. */
  async clearAll(): Promise<void> {
    if (this.summary().counted === 0) return;
    const ok = await this.confirm.ask({
      title: 'Clear all counts?',
      message: 'Every counted quantity and reason on this sheet will be removed.',
      confirmLabel: 'Clear counts',
      tone: 'danger',
    });
    if (!ok) return;
    for (const row of this.lines.controls) this.clearRow(row);
  }

  readonly summary = computed(() => {
    const v = this.formValue() as { lines?: LineValue[] };
    const rows = v?.lines ?? [];
    let counted = 0, match = 0, short = 0, over = 0, netShort = 0, netOver = 0;
    for (const r of rows) {
      if (r.counted_qty === null || (r.counted_qty as unknown) === '') continue;
      counted++;
      const diff = Number(r.counted_qty) - (r.expected_qty ?? 0);
      if (diff === 0) match++;
      else if (diff < 0) { short++; netShort += -diff; }
      else { over++; netOver += diff; }
    }
    const total = rows.length;
    return {
      total, counted, left: total - counted,
      pct: total ? Math.round((counted / total) * 100) : 0,
      match, short, over, netShort, netOver,
      discrepancies: short + over,
    };
  });

  readonly hasDiscrepancies = computed(() => this.summary().discrepancies > 0);
  readonly missingReasons = computed(() => {
    this.formValue();
    return this.lines.controls.filter((r) => r.hasError('reasonRequired')).length;
  });

  cancel(): void {
    this.router.navigate(['/stock-count'], {
      queryParams: this.objectId() ? { object: this.objectId() } : {},
    });
  }

  async submit(): Promise<void> {
    const id = this.objectId();
    if (!id) return;

    if (this.summary().left > 0) {
      this.view.set('todo');
      this.toast.error(`${this.summary().left} product(s) still need to be counted.`);
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.view.set('diff');
      this.toast.error('Pick a reason for every difference.');
      return;
    }

    const s = this.summary();
    const ok = await this.confirm.ask({
      title: 'Submit stock count?',
      message: s.discrepancies > 0
        ? `Stock will be corrected to the counted figures. ${s.discrepancies} product(s) differ (−${s.netShort} / +${s.netOver}). This can't be undone.`
        : 'Everything matches the system — no stock changes will be made. Log the count anyway?',
      confirmLabel: 'Submit count',
      tone: s.discrepancies > 0 ? 'danger' : 'default',
    });
    if (!ok) return;

    const v = this.form.getRawValue();
    const lines: StockCountLineInput[] = (v.lines as any[]).map((l) => ({
      product_id: l.product_id,
      counted_qty: Number(l.counted_qty),
      reason_code: Number(l.counted_qty) !== Number(l.expected_qty) ? (l.reason_code || null) : null,
      reason: (l.reason ?? '').trim() || null,
    }));

    const err = await this.svc.record(
      id, (v.counted_by ?? '').trim() || null, (v.note ?? '').trim() || null, lines
    );
    if (err) {
      this.toast.error(err);
      return;
    }

    this.toast.success(
      s.discrepancies > 0
        ? `Count recorded — stock corrected (${s.short} short, ${s.over} over).`
        : 'Count recorded — everything matched.'
    );
    this.cancel();
  }
}
