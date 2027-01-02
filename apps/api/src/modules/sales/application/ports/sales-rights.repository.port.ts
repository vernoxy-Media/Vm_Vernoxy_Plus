export interface SalesRights {
  can_import: boolean;
  can_export: boolean;
  can_manage_campaigns: boolean;
}

export interface SalesUserRights extends SalesRights {
  emp_id: number;
  /** The stored Employee ID, e.g. EMP-0013. */
  employee_code?: string | null;
  name: string;
  is_admin: boolean;
  /** Works in the Sales department. Import and Export are only for Sales users. */
  is_sales: boolean;
  /** Manages at least one project. */
  is_project_manager: boolean;
}

export interface SalesRightsRepositoryPort {
  get(empId: number): Promise<SalesRights>;
  /** Every active Sales user, Project Manager and Admin with their rights (the Admin has all of them by role). */
  listUsers(): Promise<SalesUserRights[]>;
  /** Sales users, Project Managers and Admins can be given rights; returns null for anyone else. */
  set(empId: number, rights: Partial<SalesRights>, actorEmpId: number): Promise<SalesUserRights | null>;
}

export const SALES_RIGHTS_REPOSITORY_PORT_TOKEN = Symbol('SalesRightsRepositoryPort');
