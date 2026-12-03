import type { InternalRateMode } from './internal-rate';
export type Employee = {
  id: string;
  fullName: string;
  department: string;
  hireDate: string;
  active: boolean;
  phone: string;
  iban: string;
  notes: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  monthlyNetKurus: number | null;
  internalRateKurus: number | null;
  internalRateMode: InternalRateMode;
  internalMultiplierBps: number | null;
  monthlyHours: number;
  effectiveMonth: string | null;
};

export type WageHistory = {
  sequence: number;
  effectiveMonth: string;
  monthlyNetKurus: number | null;
  internalRateKurus: number | null;
  internalRateMode: InternalRateMode;
  internalMultiplierBps: number | null;
  monthlyHours: number;
  createdAt: string;
};

export type EmployeeForm = {
  id: string;
  fullName: string;
  department: string;
  hireDate: string;
  active: boolean;
  phone: string;
  iban: string;
  notes: string;
  monthlyNet: string;
  internalRate: string;
  internalRateMode: InternalRateMode;
  internalMultiplier: string;
  version?: number;
};
