export class AutomationRuleNotFoundError extends Error {
  constructor(ruleId: number) {
    super(`Automation rule #${ruleId} not found`);
    this.name = 'AutomationRuleNotFoundError';
  }
}

export class AutomationValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AutomationValidationError';
  }
}

export class AutomationPermissionDeniedError extends Error {
  constructor(message = 'Only Project Managers or Admins can manage project automation rules.') {
    super(message);
    this.name = 'AutomationPermissionDeniedError';
  }
}
