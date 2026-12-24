export interface TaskMailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface TaskMailPort {
  send(message: TaskMailMessage): Promise<void>;
}
