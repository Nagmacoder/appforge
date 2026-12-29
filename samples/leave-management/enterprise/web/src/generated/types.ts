// Generated from the confirmed spec. Change the spec, not this file.

export interface LeaveBalance {
  id: string;
  person: string;
  daysLeft: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeaveRequest {
  id: string;
  employee: string;
  balance: string;
  leaveType: "Annual" | "Sick" | "Unpaid";
  startDate: string;
  endDate: string;
  reason: string | null;
  status: "submitted" | "approved" | "rejected" | "cancelled";
  createdAt: string;
  updatedAt: string;
}

export interface EntityMap {
  leaveBalance: LeaveBalance;
  leaveRequest: LeaveRequest;
}
export type EntityId = keyof EntityMap;
