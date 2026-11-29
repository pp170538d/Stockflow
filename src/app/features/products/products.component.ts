import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { DatePipe, DecimalPipe} from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth/auth.service';
import { ProductsService } from './products.service';
import { Product } from './product.model';
import { BadgeComponent } from '../../shared/ui/badge.component';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { DrawerComponent } from '../../shared/ui/drawer.component';
import { ToastService } from '../../shared/ui/toast.service';
import { ConfirmService } from '../../shared/ui/confirm.service';
import { ProductImageComponent } from '../../shared/ui/product-image.component';
import { ProductImageService } from './product-image.service';

@Component({
  selector: 'app-products',
  standalone: true,
  imports: [DatePipe, DecimalPipe, ReactiveFormsModule, BadgeComponent, EmptyStateComponent, DrawerComponent, ProductImageComponent],
  templateUrl: './products.component.html',
})
export class ProductsComponent implements OnInit {
  readonly svc = inject(ProductsService);
  readonly auth = inject(AuthService);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  private confirm = inject(ConfirmService);
  private images = inject(ProductImageService);

  readonly search = signal('');
  readonly categoryFilter = signal<string>('');
  readonly drawerOpen = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly saving = signal(false);
  readonly formError = signal<string | null>(null);
  readonly imageBusy = signal(false);
  readonly imageError = signal<string | null>(null);
  readonly editingProduct = computed(() => this.svc.products().find((p) => p.id === this.editingId()) ?? null);

  readonly drawerTitle = computed(() => (this.editingId() ? 'Edit product' : 'New product'));

  readonly form = this.fb.nonNullable.group({
    sku: ['', [Validators.required]],
    barcode: ['', [Validators.pattern(/^[0-9]{8,14}$/)]],
    name: ['', [Validators.required]],
    category: [''],

    cost_price: ['', [
      Validators.pattern(/^\d{1,10}([.,]\d{1,2})?$/),
    ]],

    sell_price: ['', [
      Validators.pattern(/^\d{1,10}([.,]\d{1,2})?$/),
    ]],

    active: [true],
  });

  // Unique category list for the filter dropdown
  readonly categories = computed(() => {
    const set = new Set<string>();
    for (const p of this.svc.products()) {
      if (p.category) set.add(p.category);
    }
    return Array.from(set).sort();
  });

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const cat = this.categoryFilter();
    return this.svc.products().filter((p) => {
      const matchesText =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? '').includes(q) ||
        (p.category ?? '').toLowerCase().includes(q);
      const matchesCat = !cat || p.category === cat;
      return matchesText && matchesCat;
    });
  });

  ngOnInit(): void {
    this.svc.load();
  }

  openCreate(): void {
    // Buttons are hidden for the demo account; this also covers console calls.
    if (this.auth.isDemo()) return;

    this.editingId.set(null);
    this.formError.set(null);
    this.form.reset({
      sku: '',
      barcode: '',
      name: '',
      category: '',
      cost_price: '',
      sell_price: '',
      active: true,
    });
    this.drawerOpen.set(true);
  }

  openEdit(p: Product): void {
    if (this.auth.isDemo()) return;

    this.editingId.set(p.id);
    this.formError.set(null);
    this.imageError.set(null);
    this.form.reset({
      sku: p.sku,
      barcode: p.barcode ?? '',
      name: p.name,
      category: p.category ?? '',
      cost_price: p.cost_price?.toString() ?? '',
      sell_price: p.sell_price?.toString() ?? '',
      active: p.active,
    });
    this.drawerOpen.set(true);
  }

  closeDrawer(): void {
    if (this.imageBusy()) return;
    this.drawerOpen.set(false);
  }

  async onImageSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const product = this.editingProduct();
    if (!file || !product || this.imageBusy()) return;

    this.imageBusy.set(true);
    this.imageError.set(null);
    const { error } = await this.images.upload(product, file);
    if (error) {
      this.imageError.set(error);
      this.toast.error(error);
    } else {
      await this.svc.load();
      this.toast.success(product.image_path ? 'Product image replaced.' : 'Product image added.');
    }
    this.imageBusy.set(false);
  }

  async removeImage(): Promise<void> {
    const product = this.editingProduct();
    if (!product?.image_path || this.imageBusy()) return;
    const ok = await this.confirm.ask({
      title: 'Remove product image?',
      message: `${product.name} will use the default product placeholder.`,
      confirmLabel: 'Remove image',
      tone: 'danger',
    });
    if (!ok) return;

    this.imageBusy.set(true);
    this.imageError.set(null);
    const { error } = await this.images.remove(product);
    if (error) {
      this.imageError.set(error);
      this.toast.error(error);
    } else {
      await this.svc.load();
      this.toast.success('Product image removed.');
    }
    this.imageBusy.set(false);
  }

  async save(): Promise<void> {
    if (this.auth.isDemo()) {
      this.formError.set('This action is disabled in the demo account.');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.formError.set(null);
    const v = this.form.getRawValue();
    const input = {
  sku: v.sku.trim(),
  barcode: v.barcode.trim() || null,
  name: v.name.trim(),
  category: v.category.trim() || null,

  cost_price: toPrice(v.cost_price),
  sell_price: toPrice(v.sell_price),

  active: v.active,
};
    const editing = !!this.editingId();
    // Service maps the duplicate-SKU Postgres error to a friendly message,
    // so it surfaces cleanly in both the inline banner and the toast.
    const err = editing
      ? await this.svc.update(this.editingId()!, input)
      : await this.svc.create(input);
    this.saving.set(false);
    if (err) {
      this.formError.set(err);
      this.toast.error(err);
    } else {
      this.drawerOpen.set(false);
      this.toast.success(editing ? 'Product updated.' : 'Product created.');
    }
  }

  async toggleActive(p: Product): Promise<void> {
    if (this.auth.isDemo()) {
      this.toast.error('This action is disabled in the demo account.');
      return;
    }

    if (p.active) {
      const ok = await this.confirm.ask({
        title: 'Deactivate this product?',
        message: `${p.name} will be hidden from new orders and assignments. You can reactivate it anytime.`,
        confirmLabel: 'Deactivate',
        tone: 'danger',
      });
      if (!ok) return;
      const err = await this.svc.deactivate(p.id);
      if (err) { this.toast.error(err); return; }
      this.toast.success(`${p.name} deactivated.`, {
        action: {
          label: 'Undo',
          run: async () => {
            const e = await this.svc.activate(p.id);
            if (e) this.toast.error(e);
            else this.toast.info(`${p.name} reactivated.`);
          },
        },
      });
    } else {
      const err = await this.svc.activate(p.id);
      if (err) { this.toast.error(err); return; }
      this.toast.success(`${p.name} activated.`);
    }
  }
}

function toPrice(value: string): number | null {
  const text = value.trim().replace(',', '.');

  if (!text) return null;

  return Math.round(Number(text) * 100) / 100;
}

