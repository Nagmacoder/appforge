// Generated from the confirmed spec. Change the spec, not this file.

export interface LeaveBalance {
  id: string;
  balanceTitle: string;
  employee: string;
  category: "Vacation" | "Sick" | "Personal" | "Unpaid";
  year: number;
  allocatedDays: number;
  remainingDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  requestTitle: string;
  requester: string;
  leaveBalance: string;
  category: "Vacation" | "Sick" | "Personal" | "Unpaid";
  startDate: string;
  endDate: string;
  requestedDays: number;
  emergencyContactPhone: string | null;
  reason: string | null;
  hrNotes: string | null;
  status: "submitted" | "approved" | "rejected" | "cancelled";
  createdAt: string;
  updatedAt: string;
}

export interface EntityMap {
  leaveBalance: LeaveBalance;
  leaveRequest: LeaveRequest;
}
export type EntityId = keyof EntityMap;
