export type FocusSessionErrorCode =
  | 'FOCUS_SESSION_NOT_FOUND'
  | 'ACTIVE_SESSION_EXISTS'
  | 'INVALID_FOCUS_TRANSITION'
  | 'TASK_ALREADY_DONE'
  | 'TASK_NOT_FOUND'
  | 'RECOMMENDATION_NOT_FOUND'
  | 'INVALID_STEP';

export class FocusSessionError extends Error {
  public readonly code: FocusSessionErrorCode;
  public readonly httpStatus: number;

  constructor(params: {
    code: FocusSessionErrorCode;
    message: string;
    httpStatus: number;
  }) {
    super(params.message);
    this.name = 'FocusSessionError';
    this.code = params.code;
    this.httpStatus = params.httpStatus;
  }
}
