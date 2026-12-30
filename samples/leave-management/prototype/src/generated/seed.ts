// Generated from the confirmed spec. Change the spec, not this file.
import type { AppUser } from '../lib/data';
import type { EntityMap } from './types';

export const users: AppUser[] = [
  {
    "id": "user-1",
    "name": "Asha Menon",
    "email": "asha.menon@example.com",
    "role": "hrAdmin"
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
    "role": "employee"
  }
];

export const seed: { [E in keyof EntityMap]: EntityMap[E][] } = {
  "leaveBalance": [
    {
      "id": "leaveBalance-1",
      "balanceTitle": "2025 Annual Vacation Allowance",
      "employee": "user-2",
      "category": "Vacation",
      "year": 2025,
      "allocatedDays": 25,
      "remainingDays": 18,
      "updatedAt": "2026-12-22T09:12:06.524Z",
      "createdAt": "2026-12-22T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-2",
      "balanceTitle": "2025 Paid Sick Leave",
      "employee": "user-3",
      "category": "Sick",
      "year": 2025,
      "allocatedDays": 10,
      "remainingDays": 8.5,
      "updatedAt": "2026-12-23T09:12:06.524Z",
      "createdAt": "2026-12-23T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-3",
      "balanceTitle": "2025 Personal Floating Days",
      "employee": "user-4",
      "category": "Personal",
      "year": 2025,
      "allocatedDays": 3,
      "remainingDays": 2,
      "updatedAt": "2026-12-24T09:12:06.524Z",
      "createdAt": "2026-12-24T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-4",
      "balanceTitle": "2025 Vacation Allowance - Engineering",
      "employee": "user-2",
      "category": "Vacation",
      "year": 2025,
      "allocatedDays": 22,
      "remainingDays": 14,
      "updatedAt": "2026-12-25T09:12:06.524Z",
      "createdAt": "2026-12-25T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-5",
      "balanceTitle": "2025 Sick Leave - Operations",
      "employee": "user-3",
      "category": "Sick",
      "year": 2025,
      "allocatedDays": 10,
      "remainingDays": 10,
      "updatedAt": "2026-12-26T09:12:06.524Z",
      "createdAt": "2026-12-26T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-6",
      "balanceTitle": "2025 Unpaid Leave Allocation",
      "employee": "user-4",
      "category": "Unpaid",
      "year": 2025,
      "allocatedDays": 15,
      "remainingDays": 15,
      "updatedAt": "2026-12-27T09:12:06.524Z",
      "createdAt": "2026-12-27T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-7",
      "balanceTitle": "2025 Vacation - Senior Management",
      "employee": "user-2",
      "category": "Vacation",
      "year": 2025,
      "allocatedDays": 28,
      "remainingDays": 21,
      "updatedAt": "2026-12-28T09:12:06.524Z",
      "createdAt": "2026-12-28T09:12:06.524Z"
    },
    {
      "id": "leaveBalance-8",
      "balanceTitle": "2025 Annual Vacation Allowance",
      "employee": "user-3",
      "category": "Vacation",
      "year": 2025,
      "allocatedDays": 25,
      "remainingDays": 18,
      "updatedAt": "2026-12-29T09:12:06.524Z",
      "createdAt": "2026-12-29T09:12:06.524Z"
    }
  ],
  "leaveRequest": [
    {
      "id": "leaveRequest-1",
      "requestTitle": "Summer Family Holiday",
      "requester": "user-2",
      "leaveBalance": "leaveBalance-1",
      "category": "Vacation",
      "startDate": "2026-12-18",
      "endDate": "2026-12-21",
      "requestedDays": 5,
      "emergencyContactPhone": "+1 555 0100",
      "reason": "Annual family holiday. Handover notes documented in team wiki.",
      "hrNotes": "Approved; adequate team coverage confirmed.",
      "status": "submitted",
      "updatedAt": "2026-12-22T09:12:06.524Z",
      "createdAt": "2026-12-22T09:12:06.524Z"
    },
    {
      "id": "leaveRequest-2",
      "requestTitle": "Dental Surgery & Recovery",
      "requester": "user-3",
      "leaveBalance": "leaveBalance-5",
      "category": "Sick",
      "startDate": "2026-12-22",
      "endDate": "2026-12-25",
      "requestedDays": 2,
      "emergencyContactPhone": "+1 555 0101",
      "reason": "Scheduled wisdom teeth extraction and rest day.",
      "hrNotes": "Doctor appointment note received.",
      "status": "approved",
      "updatedAt": "2026-12-23T09:12:06.524Z",
      "createdAt": "2026-12-23T09:12:06.524Z"
    },
    {
      "id": "leaveRequest-3",
      "requestTitle": "Apartment Move Day",
      "requester": "user-4",
      "leaveBalance": "leaveBalance-3",
      "category": "Personal",
      "startDate": "2026-12-26",
      "endDate": "2026-12-29",
      "requestedDays": 1,
      "emergencyContactPhone": "+1 555 0102",
      "reason": "Moving into new home and coordinating utility setups.",
      "hrNotes": "Personal float day applied.",
      "status": "rejected",
      "updatedAt": "2026-12-24T09:12:06.524Z",
      "createdAt": "2026-12-24T09:12:06.524Z"
    },
    {
      "id": "leaveRequest-4",
      "requestTitle": "Autumn Hiking Getaway",
      "requester": "user-2",
      "leaveBalance": "leaveBalance-1",
      "category": "Vacation",
      "startDate": "2026-12-30",
      "endDate": "2027-01-02",
      "requestedDays": 4,
      "emergencyContactPhone": "+1 555 0103",
      "reason": "Off-peak travel; project sprint deliverables completed ahead of time.",
      "hrNotes": "",
      "status": "cancelled",
      "updatedAt": "2026-12-25T09:12:06.525Z",
      "createdAt": "2026-12-25T09:12:06.525Z"
    },
    {
      "id": "leaveRequest-5",
      "requestTitle": "Flu Recovery",
      "requester": "user-3",
      "leaveBalance": "leaveBalance-5",
      "category": "Sick",
      "startDate": "2027-01-03",
      "endDate": "2027-01-06",
      "requestedDays": 1.5,
      "emergencyContactPhone": "+1 555 0104",
      "reason": "Fever and doctor-recommended bed rest.",
      "hrNotes": "Self-certification submitted.",
      "status": "submitted",
      "updatedAt": "2026-12-26T09:12:06.525Z",
      "createdAt": "2026-12-26T09:12:06.525Z"
    },
    {
      "id": "leaveRequest-6",
      "requestTitle": "Long Weekend City Break",
      "requester": "user-4",
      "leaveBalance": "leaveBalance-6",
      "category": "Vacation",
      "startDate": "2027-01-07",
      "endDate": "2027-01-10",
      "requestedDays": 2,
      "emergencyContactPhone": "+1 555 0105",
      "reason": "Attending sibling university graduation ceremony.",
      "hrNotes": "",
      "status": "approved",
      "updatedAt": "2026-12-27T09:12:06.525Z",
      "createdAt": "2026-12-27T09:12:06.525Z"
    },
    {
      "id": "leaveRequest-7",
      "requestTitle": "Certification Exam Prep",
      "requester": "user-2",
      "leaveBalance": "leaveBalance-1",
      "category": "Unpaid",
      "startDate": "2027-01-11",
      "endDate": "2027-01-14",
      "requestedDays": 5,
      "emergencyContactPhone": "+1 555 0106",
      "reason": "Study week for cloud architecture board exam.",
      "hrNotes": "Line manager and department lead signed off.",
      "status": "rejected",
      "updatedAt": "2026-12-28T09:12:06.525Z",
      "createdAt": "2026-12-28T09:12:06.525Z"
    },
    {
      "id": "leaveRequest-8",
      "requestTitle": "Summer Family Holiday",
      "requester": "user-3",
      "leaveBalance": "leaveBalance-5",
      "category": "Vacation",
      "startDate": "2027-01-15",
      "endDate": "2027-01-18",
      "requestedDays": 5,
      "emergencyContactPhone": "+1 555 0107",
      "reason": "Annual family holiday. Handover notes documented in team wiki.",
      "hrNotes": "Approved; adequate team coverage confirmed.",
      "status": "cancelled",
      "updatedAt": "2026-12-29T09:12:06.525Z",
      "createdAt": "2026-12-29T09:12:06.525Z"
    }
  ]
};
