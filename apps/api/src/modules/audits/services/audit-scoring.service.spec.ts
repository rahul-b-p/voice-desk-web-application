import { BadRequestException } from '@nestjs/common';
import {
  ChecklistFieldSchema,
  ChecklistFieldType,
} from '../../checklists/entities/checklist-template.entity';
import { AuditScoringService } from './audit-scoring.service';

describe('AuditScoringService', () => {
  const service = new AuditScoringService();

  const schema: ChecklistFieldSchema[] = [
    {
      id: 'exits_clear',
      label: 'Fire exits clear',
      type: ChecklistFieldType.YES_NO,
      required: true,
      expectedBoolean: true,
    },
    {
      id: 'cleanliness',
      label: 'Cleanliness rating',
      type: ChecklistFieldType.RATING,
      required: true,
      minRatingPass: 3,
    },
    {
      id: 'notes',
      label: 'Inspector notes',
      type: ChecklistFieldType.TEXT,
      required: false,
    },
  ];

  it('computes 100% score when all items pass', () => {
    const result = service.evaluate(schema, [
      { fieldId: 'exits_clear', value: true },
      { fieldId: 'cleanliness', value: 4 },
    ]);

    expect(result.score).toBe(100);
    expect(result.failedItems).toHaveLength(0);
  });

  it('flags non-compliant items and lowers compliance score', () => {
    const result = service.evaluate(schema, [
      { fieldId: 'exits_clear', value: false, notes: 'Blocked by pallets' },
      { fieldId: 'cleanliness', value: 4 },
    ]);

    expect(result.passedCount).toBe(2);
    expect(result.totalCount).toBe(3);
    expect(result.score).toBe(66.67);
    expect(result.failedItems).toEqual([
      { fieldId: 'exits_clear', label: 'Fire exits clear', notes: 'Blocked by pallets' },
    ]);
  });

  it('throws BadRequestException when a required field is missing', () => {
    expect(() => service.evaluate(schema, [{ fieldId: 'exits_clear', value: true }])).toThrow(
      BadRequestException,
    );
  });
});
