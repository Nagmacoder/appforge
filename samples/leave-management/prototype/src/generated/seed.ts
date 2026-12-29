// Generated from the confirmed spec. Change the spec, not this file.
import type { AppUser } from '../lib/data';
import type { EntityMap } from './types';

export const users: AppUser[] = [
  {
    "id": "user-1",
    "name": "Asha Menon",
    "email": "asha.menon@example.com",
    "role": "employee"
  },
  {
    "id": "user-2",
    "name": "Daniel Okoro",
    "email": "daniel.okoro@example.com",
    "role": "employee"
  },
  {
    "id": "user-3",
    "name": "Mei Tanaka",
    "email": "mei.tanaka@example.com",
    "role": "employee"
  },
  {
    "id": "user-4",
    "name": "Rohan Gupta",
    "email": "rohan.gupta@example.com",
    "role": "manager"
  },
  {
    "id": "user-5",
    "name": "Clara Jensen",
    "email": "clara.jensen@example.com",
    "role": "manager"
  },
  {
    "id": "user-6",
    "name": "Omar Haddad",
    "email": "omar.haddad@example.com",
    "role": "manager"
  },
  {
    "id": "user-7",
    "name": "Priya Nair",
    "email": "priya.nair@example.com",
    "role": "admin"
  }
];

export const seed: { [E in keyof EntityMap]: EntityMap[E][] } = {
  "leaveBalance": [
    {
      "id": "leaveBalance-1",
      "person": "user-1",
      "daysLeft": 41,
      "updatedAt": "2026-12-21T19:58:35.106Z",
      "createdAt": "2026-12-21T19:58:35.106Z"
    },
    {
      "id": "leaveBalance-2",
      "person": "user-2",
      "daysLeft": 162,
      "updatedAt": "2026-12-22T19:58:35.106Z",
      "createdAt": "2026-12-22T19:58:35.106Z"
    },
    {
      "id": "leaveBalance-3",
      "person": "user-3",
      "daysLeft": 284,
      "updatedAt": "2026-12-23T19:58:35.106Z",
      "createdAt": "2026-12-23T19:58:35.106Z"
    },
    {
      "id": "leaveBalance-4",
      "person": "user-4",
      "daysLeft": 81,
      "updatedAt": "2026-12-24T19:58:35.106Z",
      "createdAt": "2026-12-24T19:58:35.106Z"
    },
    {
      "id": "leaveBalance-5",
      "person": "user-5",
      "daysLeft": 203,
      "updatedAt": "2026-12-25T19:58:35.106Z",
      "createdAt": "2026-12-25T19:58:35.106Z"
    },
    {
      "id": "leaveBalance-6",
      "person": "user-6",
      "daysLeft": 324,
      "updatedAt": "2026-12-26T19:58:35.106Z",
      "createdAt": "2026-12-26T19:58:35.106Z"
    }
  ],
  "leaveRequest": [
    {
      "id": "leaveRequest-1",
      "employee": "user-1",
      "balance": "leaveBalance-1",
      "leaveType": "Annual",
      "startDate": "2026-12-17",
      "endDate": "2026-12-20",
      "reason": "Family visit",
      "status": "submitted",
      "updatedAt": "2026-12-21T19:58:35.106Z",
      "createdAt": "2026-12-21T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-2",
      "employee": "user-2",
      "balance": "leaveBalance-2",
      "leaveType": "Sick",
      "startDate": "2026-12-21",
      "endDate": "2026-12-24",
      "reason": "Recovering from flu",
      "status": "approved",
      "updatedAt": "2026-12-22T19:58:35.106Z",
      "createdAt": "2026-12-22T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-3",
      "employee": "user-3",
      "balance": "leaveBalance-3",
      "leaveType": "Annual",
      "startDate": "2026-12-25",
      "endDate": "2026-12-28",
      "reason": "Moving house",
      "status": "rejected",
      "updatedAt": "2026-12-23T19:58:35.106Z",
      "createdAt": "2026-12-23T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-4",
      "employee": "user-4",
      "balance": "leaveBalance-4",
      "leaveType": "Annual",
      "startDate": "2026-12-29",
      "endDate": "2027-01-01",
      "reason": "Family visit",
      "status": "cancelled",
      "updatedAt": "2026-12-24T19:58:35.106Z",
      "createdAt": "2026-12-24T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-5",
      "employee": "user-5",
      "balance": "leaveBalance-5",
      "leaveType": "Sick",
      "startDate": "2027-01-02",
      "endDate": "2027-01-05",
      "reason": "Recovering from flu",
      "status": "submitted",
      "updatedAt": "2026-12-25T19:58:35.106Z",
      "createdAt": "2026-12-25T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-6",
      "employee": "user-6",
      "balance": "leaveBalance-6",
      "leaveType": "Annual",
      "startDate": "2027-01-06",
      "endDate": "2027-01-09",
      "reason": "Moving house",
      "status": "approved",
      "updatedAt": "2026-12-26T19:58:35.106Z",
      "createdAt": "2026-12-26T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-7",
      "employee": "user-1",
      "balance": "leaveBalance-1",
      "leaveType": "Annual",
      "startDate": "2027-01-10",
      "endDate": "2027-01-13",
      "reason": "Family visit",
      "status": "rejected",
      "updatedAt": "2026-12-27T19:58:35.106Z",
      "createdAt": "2026-12-27T19:58:35.106Z"
    },
    {
      "id": "leaveRequest-8",
      "employee": "user-2",
      "balance": "leaveBalance-2",
      "leaveType": "Sick",
      "startDate": "2027-01-14",
      "endDate": "2027-01-17",
      "reason": "Recovering from flu",
      "status": "cancelled",
      "updatedAt": "2026-12-28T19:58:35.106Z",
      "createdAt": "2026-12-28T19:58:35.106Z"
    }
  ]
};
