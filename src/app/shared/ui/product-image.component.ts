import {
  Component,
  Input,
  OnChanges,
} from '@angular/core';

import {
  ProductImageService,
  ProductImageVariant,
} from '../../features/products/product-image.service';

@Component({
  selector: 'app-product-image',
  standalone: true,
  template: `
    <div
      [class]="containerClass"
      [attr.aria-label]="
        name
          ? name + ' image'
          : 'Product image'
      "
    >
      @if (src && !failed) {
        <img
  [src]="src"
  [alt]="name"
  [loading]="eager ? 'eager' : 'lazy'"
  decoding="async"
  class="h-full w-full object-contain"
  (error)="failed = true"
/>
      } @else {
        <svg
          class="h-[46%] w-[46%] text-slate-300"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path
            d="
              M6 2
              3 6
              v14
              a2 2 0 0 0 2 2
              h14
              a2 2 0 0 0 2-2
              V6
              l-3-4z
            "
          />

          <path
            d="
              M3 6h18
              M16 10
              a4 4 0 0 1-8 0
            "
          />
        </svg>
      }
    </div>
  `,
})
export class ProductImageComponent
  implements OnChanges {
  @Input({ required: true })
  productId = '';

  @Input()
  imagePath: string | null = null;

  @Input()
  imageVersion = 0;

  @Input()
  name = 'Product';

  @Input()
  variant: ProductImageVariant = 'thumb';

  @Input()
  size:
    | 'xs'
    | 'sm'
    | 'table'
    | 'detail'
    | 'md'
    | 'lg'
    | 'xl' = 'sm';

  @Input()
  eager = false;

  src: string | null = null;

  failed = false;

  constructor(
    private images: ProductImageService
  ) { }

  ngOnChanges(): void {
    this.failed = false;

    this.src = this.images.url(
      {
        id: this.productId,
        image_path: this.imagePath,
        image_version: this.imageVersion,
      },
      this.variant
    );
  }

  get containerClass(): string {
    const sizes: Record<
      ProductImageSize,
      string
    > = {
      xs: 'h-8 w-8',
      sm: 'h-10 w-10',
      table: 'h-12 w-12',
      detail: 'h-[72px] w-[72px]',
      md: 'h-14 w-14',
      lg: 'h-24 w-24',
      xl: 'h-40 w-40',
    };

    return [
      sizes[this.size],
      'grid',
      'shrink-0',
      'place-items-center',
      'overflow-hidden',
      'rounded-xl',
      'bg-slate-50',
      'ring-1',
      'ring-inset',
      'ring-slate-200',
    ].join(' ');
  }
}

type ProductImageSize =
  | 'xs'
  | 'sm'
  | 'table'
  | 'md'
  | 'detail'
  | 'lg'
  | 'xl';