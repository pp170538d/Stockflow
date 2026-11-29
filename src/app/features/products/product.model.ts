export interface Product {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  category: string | null;

  cost_price: number | null;
  sell_price: number | null;

  active: boolean;
  image_path: string | null;
  image_version: number;
  image_updated_at: string | null;
  created_at: string;
}

export interface ProductInput {
  sku: string;
  barcode: string | null;
  name: string;
  category: string | null;

  cost_price: number | null;
  sell_price: number | null;

  active: boolean;
}

