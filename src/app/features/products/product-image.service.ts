import { Injectable } from '@angular/core';
import { supabase } from '../../core/supabase/supabase.client';
import { Product } from './product.model';

export type ProductImageVariant =
  | 'main'
  | 'thumb';

interface CommitImageResult {
  image_path: string;
  image_version: number;
  old_image_path: string | null;
  old_image_version: number;
}

@Injectable({
  providedIn: 'root',
})
export class ProductImageService {
  private readonly bucket = 'product-images';

  private readonly allowedTypes = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
  ]);

  private readonly maxOriginalBytes =
    10 * 1024 * 1024;

  url(
    product: Pick<
      Product,
      'id' | 'image_path' | 'image_version'
    >,
    variant: ProductImageVariant
  ): string | null {
    if (
      !product.image_path ||
      product.image_version < 1
    ) {
      return null;
    }

    const path =
      `${product.id}/` +
      `${variant}-v${product.image_version}.webp`;

    return supabase.storage
      .from(this.bucket)
      .getPublicUrl(path)
      .data.publicUrl;
  }

  async upload(
    product: Product,
    file: File
  ): Promise<{ error: string | null }> {
    const validation =
      await this.validate(file);

    if (validation) {
      return {
        error: validation,
      };
    }

    const version =
      product.image_version + 1;

    const mainPath =
      `${product.id}/main-v${version}.webp`;

    const thumbPath =
      `${product.id}/thumb-v${version}.webp`;

    let source: ImageBitmap | null = null;

    try {
      source =
        await createImageBitmap(file);

      const [main, thumb] =
        await Promise.all([
          this.render(
            source,
            1200,
            1200,
            0.82,
            false
          ),

          this.render(
            source,
            256,
            256,
            0.8,
            true
          ),
        ]);

      const [
        mainUpload,
        thumbUpload,
      ] = await Promise.all([
        supabase.storage
          .from(this.bucket)
          .upload(
            mainPath,
            main,
            {
              contentType: 'image/webp',
              cacheControl: '31536000',
              upsert: false,
            }
          ),

        supabase.storage
          .from(this.bucket)
          .upload(
            thumbPath,
            thumb,
            {
              contentType: 'image/webp',
              cacheControl: '31536000',
              upsert: false,
            }
          ),
      ]);

      const uploadError =
        mainUpload.error ??
        thumbUpload.error;

      if (uploadError) {
        await this.removePaths([
          mainPath,
          thumbPath,
        ]);

        return {
          error: this.friendly(
            uploadError.message
          ),
        };
      }

      const {
        data,
        error: commitError,
      } = await supabase.rpc(
        'commit_product_image',
        {
          p_product_id: product.id,
          p_version: version,
        }
      );

      if (commitError) {
        await this.removePaths([
          mainPath,
          thumbPath,
        ]);

        return {
          error: this.friendly(
            commitError.message
          ),
        };
      }

      const result =
        data as CommitImageResult;

      /*
       * The new image is already committed and active.
       * Keep its two files and remove every older image
       * version that may still remain in Storage.
       */
      const cleanupError =
        await this.cleanupOldVersions(
          product.id,
          result.image_version
        );

      if (cleanupError) {
        console.warn(
          'Product image updated, but old files remain:',
          cleanupError
        );
      }

      return {
        error: null,
      };
    } catch (error) {
      /*
       * If an unexpected error occurred after one or both
       * uploads, remove the new uncommitted paths safely.
       */
      await this.removePaths([
        mainPath,
        thumbPath,
      ]);

      return {
        error:
          error instanceof Error
            ? error.message
            : 'Could not process the image.',
      };
    } finally {
      source?.close();
    }
  }

  async remove(
    product: Product
  ): Promise<{ error: string | null }> {
    /*
     * Clear database metadata first.
     *
     * If Storage cleanup fails afterward, Stockflow no
     * longer references the removed image. Only unused
     * orphan files remain, which is the safer failure.
     */
    const {
      error: metadataError,
    } = await supabase.rpc(
      'remove_product_image',
      {
        p_product_id: product.id,
      }
    );

    if (metadataError) {
      return {
        error: this.friendly(
          metadataError.message
        ),
      };
    }

    /*
     * Remove all historical main/thumb versions from
     * this product folder, not only the latest version.
     */
    const cleanupError =
      await this.removeAllProductImages(
        product.id
      );

    if (cleanupError) {
      return {
        error:
          'The image was removed from the product, ' +
          'but old Storage files could not be cleaned up.',
      };
    }

    return {
      error: null,
    };
  }

  private async validate(
    file: File
  ): Promise<string | null> {
    if (
      !this.allowedTypes.has(file.type)
    ) {
      return 'Use a JPG, PNG or WebP image.';
    }

    if (
      file.size >
      this.maxOriginalBytes
    ) {
      return (
        'The original image must be ' +
        'smaller than 10 MB.'
      );
    }

    try {
      const bitmap =
        await createImageBitmap(file);

      const tooSmall =
        bitmap.width < 300 ||
        bitmap.height < 300;

      bitmap.close();

      return tooSmall
        ? 'Use an image at least 300 × 300 pixels.'
        : null;
    } catch {
      return (
        'The selected file is not ' +
        'a valid image.'
      );
    }
  }

  private render(
    source: ImageBitmap,
    maxWidth: number,
    maxHeight: number,
    quality: number,
    square: boolean
  ): Promise<Blob> {
    const canvas =
      document.createElement('canvas');

    const scale = square
      ? Math.min(
          maxWidth / source.width,
          maxHeight / source.height
        )
      : Math.min(
          1,
          maxWidth / source.width,
          maxHeight / source.height
        );

    const drawWidth = Math.max(
      1,
      Math.round(
        source.width * scale
      )
    );

    const drawHeight = Math.max(
      1,
      Math.round(
        source.height * scale
      )
    );

    canvas.width =
      square
        ? maxWidth
        : drawWidth;

    canvas.height =
      square
        ? maxHeight
        : drawHeight;

    const context =
      canvas.getContext('2d');

    if (!context) {
      return Promise.reject(
        new Error(
          'Image processing is unavailable ' +
          'in this browser.'
        )
      );
    }

    context.fillStyle = '#ffffff';

    context.fillRect(
      0,
      0,
      canvas.width,
      canvas.height
    );

    context.imageSmoothingEnabled =
      true;

    context.imageSmoothingQuality =
      'high';

    context.drawImage(
      source,
      Math.round(
        (
          canvas.width -
          drawWidth
        ) / 2
      ),
      Math.round(
        (
          canvas.height -
          drawHeight
        ) / 2
      ),
      drawWidth,
      drawHeight
    );

    return new Promise(
      (
        resolve,
        reject
      ) => {
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(blob);
              return;
            }

            reject(
              new Error(
                'Could not create ' +
                'the optimized image.'
              )
            );
          },
          'image/webp',
          quality
        );
      }
    );
  }

  /**
   * Keeps only the active main/thumb pair.
   *
   * Example:
   * active = v8
   *
   * Kept:
   * - main-v8.webp
   * - thumb-v8.webp
   *
   * Removed:
   * - main-v1.webp
   * - thumb-v1.webp
   * - main-v6.webp
   * - thumb-v6.webp
   */
  private async cleanupOldVersions(
    productId: string,
    activeVersion: number
  ): Promise<string | null> {
    const {
      data,
      error: listError,
    } = await supabase.storage
      .from(this.bucket)
      .list(
        productId,
        {
          limit: 100,
          sortBy: {
            column: 'name',
            order: 'asc',
          },
        }
      );

    if (listError) {
      return listError.message;
    }

    const activeFiles =
      new Set<string>([
        `main-v${activeVersion}.webp`,
        `thumb-v${activeVersion}.webp`,
      ]);

    const obsoletePaths =
      (data ?? [])
        .filter((file) => {
          const isProductImage =
            /^(main|thumb)-v\d+\.webp$/.test(
              file.name
            );

          return (
            isProductImage &&
            !activeFiles.has(
              file.name
            )
          );
        })
        .map(
          (file) =>
            `${productId}/${file.name}`
        );

    if (
      obsoletePaths.length === 0
    ) {
      return null;
    }

    const {
      error: removeError,
    } = await supabase.storage
      .from(this.bucket)
      .remove(obsoletePaths);

    return (
      removeError?.message ??
      null
    );
  }

  /**
   * Removes every versioned image file in a product
   * folder after image metadata has been cleared.
   */
  private async removeAllProductImages(
    productId: string
  ): Promise<string | null> {
    const {
      data,
      error: listError,
    } = await supabase.storage
      .from(this.bucket)
      .list(
        productId,
        {
          limit: 100,
          sortBy: {
            column: 'name',
            order: 'asc',
          },
        }
      );

    if (listError) {
      return listError.message;
    }

    const paths =
      (data ?? [])
        .filter(
          (file) =>
            /^(main|thumb)-v\d+\.webp$/.test(
              file.name
            )
        )
        .map(
          (file) =>
            `${productId}/${file.name}`
        );

    if (
      paths.length === 0
    ) {
      return null;
    }

    const {
      error: removeError,
    } = await supabase.storage
      .from(this.bucket)
      .remove(paths);

    return (
      removeError?.message ??
      null
    );
  }

  /**
   * Safe best-effort cleanup for failed uploads.
   */
  private async removePaths(
    paths: string[]
  ): Promise<void> {
    if (paths.length === 0) {
      return;
    }

    const {
      error,
    } = await supabase.storage
      .from(this.bucket)
      .remove(paths);

    if (error) {
      console.warn(
        'Could not clean up temporary product image files:',
        error.message
      );
    }
  }

  private friendly(
    message: string
  ): string {
    if (
      message.includes(
        'ADMIN_REQUIRED'
      )
    ) {
      return (
        'Only an admin can change ' +
        'product images.'
      );
    }

    if (
      message.includes(
        'row-level security'
      )
    ) {
      return (
        'The image operation was rejected ' +
        'by the Storage policy. ' +
        'Refresh and try again.'
      );
    }

    if (
      message.includes(
        'DEMO_READONLY'
      )
    ) {
      return (
        'This action is disabled ' +
        'in the demo account.'
      );
    }

    if (
      message.includes(
        'IMAGE_VERSION_CONFLICT'
      )
    ) {
      return (
        'The product image changed in ' +
        'another session. Refresh and try again.'
      );
    }

    if (
      message.includes(
        'PRODUCT_NOT_FOUND'
      )
    ) {
      return (
        'The product no longer exists.'
      );
    }

    return message;
  }
}