// Generated from api/openapi.json. Run "npm run contract" in api to update it.
export type ApiError = { error: { code: string; message: string; fields?: Record<string, string>; requestId: string } };
export type User = { id: string; name: string; email: string; role: "employee" | "manager" | "admin" };
export type Session = { user: { id: string; name: string; email: string; role: "employee" | "manager" | "admin" }; csrf: string };
export type Login = { email: string; password: string };
export type NewUser = { name: string; email: string; role: "employee" | "manager" | "admin"; password: string };
export type EditUser = { name?: string; role?: "employee" | "manager" | "admin"; active?: boolean; password?: string };
export type LeaveBalance = { id: string; person: string; daysLeft: number; createdAt: string; updatedAt: string };
export type LeaveBalanceInput = { person?: string | null; daysLeft?: number | null };
export type LeaveRequest = { id: string; employee: string; balance: string; leaveType: "Annual" | "Sick" | "Unpaid"; startDate: string; endDate: string; reason: string | null; status: "submitted" | "approved" | "rejected" | "cancelled"; createdAt: string; updatedAt: string };
export type LeaveRequestInput = { employee?: string | null; balance?: string | null; leaveType?: "Annual" | "Sick" | "Unpaid" | null; startDate?: string | null; endDate?: string | null; reason?: string | null };

export const operations = {
  health: { method: 'GET', path: '/health' },
  ready: { method: 'GET', path: '/ready' },
  login: { method: 'POST', path: '/api/auth/login' },
  logout: { method: 'POST', path: '/api/auth/logout' },
  me: { method: 'GET', path: '/api/auth/me' },
  directory: { method: 'GET', path: '/api/directory' },
  listUsers: { method: 'GET', path: '/api/users' },
  createUser: { method: 'POST', path: '/api/users' },
  updateUser: { method: 'PATCH', path: '/api/users/{id}' },
  audit: { method: 'GET', path: '/api/audit' },
  listLeaveBalance: { method: 'GET', path: '/api/leaveBalance' },
  createLeaveBalance: { method: 'POST', path: '/api/leaveBalance' },
  getLeaveBalance: { method: 'GET', path: '/api/leaveBalance/{id}' },
  updateLeaveBalance: { method: 'PATCH', path: '/api/leaveBalance/{id}' },
  removeLeaveBalance: { method: 'DELETE', path: '/api/leaveBalance/{id}' },
  listLeaveRequest: { method: 'GET', path: '/api/leaveRequest' },
  createLeaveRequest: { method: 'POST', path: '/api/leaveRequest' },
  getLeaveRequest: { method: 'GET', path: '/api/leaveRequest/{id}' },
  updateLeaveRequest: { method: 'PATCH', path: '/api/leaveRequest/{id}' },
  removeLeaveRequest: { method: 'DELETE', path: '/api/leaveRequest/{id}' },
  actionLeaveRequest: { method: 'POST', path: '/api/leaveRequest/{id}/actions/{step}' },
} as const;
export type Operation = keyof typeof operations;
