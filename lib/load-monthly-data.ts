import { api, ClientApiError } from './client-api';
import { unlistedActiveEmployees } from './personnel-availability';
import type { MonthlyData } from './monthly-types';

// GET remains read-only. A versioned POST adds missing active people without
// refreshing existing wages or re-including manually excluded rows.
export async function loadMonthlyData(month: string): Promise<MonthlyData> {
  for (let attempt = 0; ; attempt++) {
    const data = await api<MonthlyData>(`/api/payroll?month=${month}`);
    if (data.period?.status !== 'open' || !unlistedActiveEmployees(data).length) return data;
    try {
      return await api<MonthlyData>('/api/payroll/rows', {
        method: 'POST',
        body: JSON.stringify({ action: 'sync-active', month, periodVersion: data.period.version }),
      });
    } catch (error) {
      // Only roster reconciliation retries a version conflict; financial
      // record submissions retain their existing explicit retry behavior.
      if (!(error instanceof ClientApiError) || error.status !== 409 || attempt >= 1) throw error;
    }
  }
}
