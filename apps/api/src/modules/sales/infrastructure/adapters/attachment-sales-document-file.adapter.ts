import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { AttachmentFileStore } from '../../../attachments/public-api';
import { SalesDocumentFilePort } from '../../application/ports/sales-document.repository.port';

/** Keeps catalogue files where all attachments are kept (Cloudinary, or the local disk). */
@Injectable()
export class AttachmentSalesDocumentFileAdapter implements SalesDocumentFilePort {
  constructor(private readonly store: AttachmentFileStore) {}

  save(fileName: string, buffer: Buffer): Promise<string> {
    return this.store.save('sales_document', 0, fileName, buffer);
  }

  read(fileUrl: string): Promise<Buffer | null> {
    return this.store.read(fileUrl);
  }

  async thumbnail(buffer: Buffer): Promise<Buffer | null> {
    try {
      return await sharp(buffer, { limitInputPixels: 60_000_000 }).rotate().resize(320, 320, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    } catch {
      return null;
    }
  }
}
