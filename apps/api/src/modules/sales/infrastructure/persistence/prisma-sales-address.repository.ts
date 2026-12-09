import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  AddressInput,
  AddressRecord,
  SalesAddressRepositoryPort,
} from '../../application/ports/sales-address.repository.port';

const SELECT = {
  address_id: true,
  company_id: true,
  label: true,
  full_address: true,
  city: true,
  state: true,
  country: true,
  pin: true,
  google_maps_url: true,
} as const;

@Injectable()
export class PrismaSalesAddressRepository implements SalesAddressRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async companyExists(companyId: number): Promise<boolean> {
    return (await this.prisma.companies.count({ where: { company_id: companyId, deleted_at: null } })) > 0;
  }

  list(companyId: number): Promise<AddressRecord[]> {
    return this.prisma.company_addresses.findMany({
      where: { company_id: companyId, deleted_at: null },
      select: SELECT,
      orderBy: { address_id: 'asc' },
    });
  }

  get(addressId: number): Promise<AddressRecord | null> {
    return this.prisma.company_addresses.findFirst({ where: { address_id: addressId, deleted_at: null }, select: SELECT });
  }

  add(companyId: number, input: AddressInput, actor: number): Promise<AddressRecord> {
    return this.prisma.company_addresses.create({ data: { company_id: companyId, ...input, created_by: actor }, select: SELECT });
  }

  update(addressId: number, input: AddressInput, actor: number): Promise<AddressRecord> {
    return this.prisma.company_addresses.update({
      where: { address_id: addressId },
      data: { ...input, updated_at: new Date(), updated_by: actor },
      select: SELECT,
    });
  }

  async softDelete(addressId: number, actor: number): Promise<void> {
    await this.prisma.company_addresses.update({ where: { address_id: addressId }, data: { deleted_at: new Date(), deleted_by: actor } });
  }
}
