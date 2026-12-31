export interface LookupOption {
  id: number;
  code: string;
  label: string;
  /** The row this one belongs to (a GIDC Area belongs to a GIDC Name). */
  parent_id: number | null;
}

export interface MasterLookupItem {
  id: number;
  lookup_type: string;
  code: string;
  label: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  parent_id: number | null;
  parent_label: string | null;
  /** Only a Nature of Business has one; null means it fits every industry. */
  industry_id: number | null;
  industry_name: string | null;
}

export interface CreateMasterLookupInput {
  lookup_type: string;
  code?: string;
  label: string;
  sort_order?: number;
  is_active?: boolean;
  parent_id?: number | null;
  industry_id?: number | null;
  actor_id?: number;
}

export interface UpdateMasterLookupInput {
  id: number;
  code?: string;
  label?: string;
  sort_order?: number;
  is_active?: boolean;
  parent_id?: number | null;
  industry_id?: number | null;
  actor_id?: number;
}

export interface MasterLookupRepositoryPort {
  getOptions(lookupType: string): Promise<LookupOption[]>;
  getAll(lookupType?: string): Promise<MasterLookupItem[]>;
  getById(id: number): Promise<MasterLookupItem | null>;
  create(input: CreateMasterLookupInput): Promise<MasterLookupItem>;
  update(input: UpdateMasterLookupInput): Promise<MasterLookupItem>;
  delete(id: number, actorId?: number): Promise<void>;
  /** Is this an industry that can be picked (not deleted)? */
  industryExists(industryId: number): Promise<boolean>;
  /** How many live rows list this one as their parent (cities of a state). */
  countChildren(id: number): Promise<number>;
}

export const MASTER_LOOKUP_REPOSITORY_PORT = Symbol('MasterLookupRepositoryPort');

