import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ChecklistFieldType } from '../entities/checklist-template.entity';

export class ChecklistFieldDto {
  @ApiProperty({ example: 'fire_exit_clear' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  id!: string;

  @ApiProperty({ example: 'Are all fire exits unobstructed?' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(240)
  label!: string;

  @ApiProperty({ enum: ChecklistFieldType })
  @IsEnum(ChecklistFieldType)
  type!: ChecklistFieldType;

  @ApiProperty({ default: true })
  @IsBoolean()
  required!: boolean;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsNumber()
  minRatingPass?: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  expectedBoolean?: boolean;
}

export class CreateChecklistTemplateDto {
  @ApiProperty({ example: 'Daily Store Safety Inspection' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name!: string;

  @ApiProperty({ type: [ChecklistFieldDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ChecklistFieldDto)
  fields!: ChecklistFieldDto[];
}

export class UpdateChecklistTemplateDto {
  @ApiPropertyOptional({ example: 'Daily Store Safety Inspection v2' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @ApiProperty({ type: [ChecklistFieldDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ChecklistFieldDto)
  fields!: ChecklistFieldDto[];
}
