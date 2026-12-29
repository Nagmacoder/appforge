import type * as Api from './api';
import type * as App from './types';

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const matches: [Same<Api.LeaveBalance, App.LeaveBalance>, Same<Api.LeaveRequest, App.LeaveRequest>] = [true, true];
