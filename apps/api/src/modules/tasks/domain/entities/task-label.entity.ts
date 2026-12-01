export interface TaskLabelEntity {
  label_id: number;
  project_id: number;
  name: string;
  color: string;
  description: string | null;
}
