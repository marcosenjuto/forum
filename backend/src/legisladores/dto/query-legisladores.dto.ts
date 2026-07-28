import { IsOptional, IsInt, IsString, IsBoolean, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

export class QueryLegisladoresDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  limit?: number = 20;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  provinciaId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  bloqueId?: number;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsBoolean()
  @Type(() => Boolean)
  incluirHistoricos?: boolean = false;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  anio?: number;
}