export interface ManagedProject {
  project_id: number;
  project_no: string;
  project_name: string;
  /** Active employees of the project, including the Project Manager. */
  member_ids: number[];
}

export interface AccessibleProjectMember {
  emp_id: number;
  name: string;
}

export interface AccessibleProject extends ManagedProject {
  is_pm: boolean;
  project_manager_id?: number;
  members: AccessibleProjectMember[];
}

export interface ProjectScopePort {
  /** Projects where this active employee is the Project Manager. */
  listManagedProjects(empId: number): Promise<ManagedProject[]>;
  /** Active projects this employee can create quick tasks in (PM, member, or Admin). */
  listAccessibleProjects(empId: number, isAdmin: boolean): Promise<AccessibleProject[]>;
  /** Single accessible project check for quick-task creation/conversion. */
  getAccessibleProject(projectId: number, empId: number, isAdmin: boolean): Promise<AccessibleProject | null>;
}
