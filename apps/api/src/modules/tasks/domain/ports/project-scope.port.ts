export interface ManagedProject {
  project_id: number;
  project_no: string;
  project_name: string;
  /** Active employees of the project, including the Project Manager. */
  member_ids: number[];
}

export interface ProjectScopePort {
  /** Projects where this active employee is the Project Manager. */
  listManagedProjects(empId: number): Promise<ManagedProject[]>;
}
