export const FEEDBACK_QUEUE = 'feedback-processing';
export const PROCESS_FEEDBACK_JOB = 'process-feedback';

export interface ProcessFeedbackJobPayload {
  feedbackId: string;
  tenantId: string;
  processingJobId: string;
}
