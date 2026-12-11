import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ChecklistFieldSchema,
  ChecklistFieldType,
} from '../../checklists/entities/checklist-template.entity';
import { AuditAnswerEntry } from '../entities/audit.entity';

export interface FailedAuditItem {
  fieldId: string;
  label: string;
  notes?: string;
}

export interface AuditEvaluationResult {
  score: number;
  passedCount: number;
  totalCount: number;
  failedItems: FailedAuditItem[];
}

@Injectable()
export class AuditScoringService {
  evaluate(schema: ChecklistFieldSchema[], answers: AuditAnswerEntry[]): AuditEvaluationResult {
    const answerMap = new Map<string, AuditAnswerEntry>();
    for (const ans of answers) {
      answerMap.set(ans.fieldId, ans);
    }

    const failedItems: FailedAuditItem[] = [];
    let passedCount = 0;

    for (const field of schema) {
      const answer = answerMap.get(field.id);

      if (field.required && (answer === undefined || answer.value === null || answer.value === '')) {
        throw new BadRequestException(`Missing required audit field "${field.label}"`);
      }

      if (answer === undefined || answer.value === null || answer.value === '') {
        passedCount += 1;
        continue;
      }

      const compliant = this.isFieldCompliant(field, answer.value);
      if (compliant) {
        passedCount += 1;
      } else {
        failedItems.push({
          fieldId: field.id,
          label: field.label,
          notes: answer.notes,
        });
      }
    }

    const totalCount = schema.length;
    const score = totalCount === 0 ? 100 : Number(((passedCount / totalCount) * 100).toFixed(2));

    return {
      score,
      passedCount,
      totalCount,
      failedItems,
    };
  }

  private isFieldCompliant(field: ChecklistFieldSchema, value: unknown): boolean {
    switch (field.type) {
      case ChecklistFieldType.YES_NO: {
        const expected = field.expectedBoolean ?? true;
        return Boolean(value) === expected;
      }
      case ChecklistFieldType.RATING: {
        const numeric = Number(value);
        const minPass = field.minRatingPass ?? 3;
        return Number.isFinite(numeric) && numeric >= minPass;
      }
      case ChecklistFieldType.NUMBER: {
        return Number.isFinite(Number(value));
      }
      case ChecklistFieldType.SINGLE_SELECT: {
        if (field.options && field.options.length > 0) {
          return typeof value === 'string' && field.options.includes(value);
        }
        return typeof value === 'string' && value.trim().length > 0;
      }
      case ChecklistFieldType.MULTI_SELECT: {
        return Array.isArray(value) && value.length > 0;
      }
      case ChecklistFieldType.TEXT:
      case ChecklistFieldType.PHOTO:
      default:
        return typeof value === 'string' ? value.trim().length > 0 : Boolean(value);
    }
  }
}
