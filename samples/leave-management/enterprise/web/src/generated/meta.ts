// Generated from the confirmed spec. Change the spec, not this file.
import type { AppMeta } from '../lib/runtime';

export const meta: AppMeta = {
  "name": "Leave Management & Absence Tracker",
  "summary": "An internal web application for employees to submit leave requests and for central HR/Operations to review, approve, and track annual leave allowances with automatic balance deductions and a shared absence calendar.",
  "roles": [
    {
      "id": "hrAdmin",
      "name": "HR Operations",
      "isAdmin": true
    },
    {
      "id": "employee",
      "name": "Employee",
      "isAdmin": false
    }
  ],
  "entities": [
    {
      "id": "leaveBalance",
      "name": "Leave Balance",
      "fields": [
        {
          "id": "balanceTitle",
          "type": "text",
          "label": "Balance Label",
          "unique": false,
          "required": true
        },
        {
          "id": "employee",
          "type": "user",
          "label": "Employee",
          "unique": false,
          "required": true
        },
        {
          "id": "category",
          "type": "enum",
          "label": "Category",
          "unique": false,
          "options": [
            "Vacation",
            "Sick",
            "Personal",
            "Unpaid"
          ],
          "required": true
        },
        {
          "id": "year",
          "max": 2040,
          "min": 2020,
          "type": "integer",
          "label": "Calendar Year",
          "unique": false,
          "required": true
        },
        {
          "id": "allocatedDays",
          "min": 0,
          "type": "number",
          "label": "Allocated Days",
          "unique": false,
          "required": true
        },
        {
          "id": "remainingDays",
          "min": 0,
          "type": "number",
          "label": "Remaining Days",
          "unique": false,
          "required": true
        }
      ],
      "plural": "Leave Balances",
      "ownerField": "employee",
      "titleField": "balanceTitle"
    },
    {
      "id": "leaveRequest",
      "name": "Leave Request",
      "fields": [
        {
          "id": "requestTitle",
          "type": "text",
          "label": "Request Title",
          "unique": false,
          "required": true
        },
        {
          "id": "requester",
          "type": "user",
          "label": "Employee",
          "unique": false,
          "required": true
        },
        {
          "id": "leaveBalance",
          "ref": "leaveBalance",
          "type": "ref",
          "label": "Leave Allowance Account",
          "unique": false,
          "required": true
        },
        {
          "id": "category",
          "type": "enum",
          "label": "Leave Category",
          "unique": false,
          "options": [
            "Vacation",
            "Sick",
            "Personal",
            "Unpaid"
          ],
          "required": true
        },
        {
          "id": "startDate",
          "type": "date",
          "label": "Start Date",
          "unique": false,
          "required": true
        },
        {
          "id": "endDate",
          "type": "date",
          "label": "End Date",
          "unique": false,
          "required": true
        },
        {
          "id": "requestedDays",
          "min": 0.5,
          "type": "number",
          "label": "Requested Days Count",
          "unique": false,
          "required": true
        },
        {
          "id": "emergencyContactPhone",
          "type": "text",
          "label": "Emergency Contact Phone",
          "unique": false,
          "required": false
        },
        {
          "id": "reason",
          "type": "longtext",
          "label": "Reason / Handover Notes",
          "unique": false,
          "required": false
        },
        {
          "id": "hrNotes",
          "type": "longtext",
          "label": "HR Review Notes",
          "unique": false,
          "required": false
        }
      ],
      "plural": "Leave Requests",
      "ownerField": "requester",
      "titleField": "requestTitle"
    }
  ],
  "permissions": [
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "read",
      "entity": "leaveBalance"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "create",
      "entity": "leaveBalance"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "update",
      "entity": "leaveBalance"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "delete",
      "entity": "leaveBalance"
    },
    {
      "role": "employee",
      "scope": "own",
      "action": "read",
      "entity": "leaveBalance"
    },
    {
      "role": "employee",
      "scope": "none",
      "action": "create",
      "entity": "leaveBalance"
    },
    {
      "role": "employee",
      "scope": "none",
      "action": "update",
      "entity": "leaveBalance"
    },
    {
      "role": "employee",
      "scope": "none",
      "action": "delete",
      "entity": "leaveBalance"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "read",
      "entity": "leaveRequest"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "create",
      "entity": "leaveRequest"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "update",
      "entity": "leaveRequest"
    },
    {
      "role": "hrAdmin",
      "scope": "all",
      "action": "delete",
      "entity": "leaveRequest"
    },
    {
      "role": "employee",
      "scope": "all",
      "action": "read",
      "entity": "leaveRequest"
    },
    {
      "role": "employee",
      "scope": "all",
      "action": "create",
      "entity": "leaveRequest"
    },
    {
      "role": "employee",
      "scope": "own",
      "action": "update",
      "entity": "leaveRequest"
    },
    {
      "role": "employee",
      "scope": "own",
      "action": "delete",
      "entity": "leaveRequest"
    }
  ],
  "workflows": [
    {
      "entity": "leaveRequest",
      "states": [
        {
          "id": "submitted",
          "label": "Submitted"
        },
        {
          "id": "approved",
          "label": "Approved"
        },
        {
          "id": "rejected",
          "label": "Rejected"
        },
        {
          "id": "cancelled",
          "label": "Cancelled"
        }
      ],
      "initial": "submitted",
      "editableIn": [
        "submitted"
      ],
      "transitions": [
        {
          "id": "approve",
          "to": "approved",
          "from": [
            "submitted"
          ],
          "label": "Approve Request",
          "roles": [
            "hrAdmin"
          ],
          "scope": "all",
          "effects": [
            {
              "by": {
                "kind": "field",
                "field": "requestedDays"
              },
              "op": "subtract",
              "ref": "leaveBalance",
              "field": "remainingDays"
            }
          ]
        },
        {
          "id": "reject",
          "to": "rejected",
          "from": [
            "submitted"
          ],
          "label": "Reject Request",
          "roles": [
            "hrAdmin"
          ],
          "scope": "all",
          "effects": []
        },
        {
          "id": "cancelSubmitted",
          "to": "cancelled",
          "from": [
            "submitted"
          ],
          "label": "Cancel Request",
          "roles": [
            "employee",
            "hrAdmin"
          ],
          "scope": "own",
          "effects": []
        },
        {
          "id": "cancelApproved",
          "to": "cancelled",
          "from": [
            "approved"
          ],
          "label": "Cancel Approved Leave",
          "roles": [
            "hrAdmin"
          ],
          "scope": "all",
          "effects": [
            {
              "by": {
                "kind": "field",
                "field": "requestedDays"
              },
              "op": "add",
              "ref": "leaveBalance",
              "field": "remainingDays"
            }
          ]
        }
      ]
    }
  ],
  "rules": [
    {
      "id": "dateOrderValid",
      "on": [
        "create",
        "update"
      ],
      "op": "lte",
      "left": {
        "kind": "field",
        "field": "startDate"
      },
      "right": {
        "kind": "field",
        "field": "endDate"
      },
      "entity": "leaveRequest",
      "message": "Start date must be earlier than or equal to the end date."
    },
    {
      "id": "positiveRequestedDays",
      "on": [
        "create",
        "update"
      ],
      "op": "gt",
      "left": {
        "kind": "field",
        "field": "requestedDays"
      },
      "right": {
        "kind": "value",
        "value": 0
      },
      "entity": "leaveRequest",
      "message": "Requested days must be greater than zero."
    },
    {
      "id": "balanceSufficiency",
      "on": [
        "create",
        "update",
        "approve"
      ],
      "op": "lte",
      "left": {
        "kind": "field",
        "field": "requestedDays"
      },
      "right": {
        "ref": "leaveBalance",
        "kind": "related",
        "field": "remainingDays"
      },
      "entity": "leaveRequest",
      "message": "Requested days cannot exceed the remaining days on the selected leave balance."
    },
    {
      "id": "positiveAllocation",
      "on": [
        "create",
        "update"
      ],
      "op": "gte",
      "left": {
        "kind": "field",
        "field": "allocatedDays"
      },
      "right": {
        "kind": "value",
        "value": 0
      },
      "entity": "leaveBalance",
      "message": "Allocated allowance days cannot be negative."
    }
  ],
  "screens": [
    {
      "id": "hrDashboard",
      "name": "HR Operations Hub",
      "type": "dashboard",
      "roles": [
        "hrAdmin"
      ],
      "purpose": "Monitor pending leave submissions, organizational leave utilization, and operational balances."
    },
    {
      "id": "teamCalendar",
      "name": "Team Absence Calendar",
      "type": "list",
      "roles": [
        "employee",
        "hrAdmin"
      ],
      "entity": "leaveRequest",
      "purpose": "View all scheduled and approved employee leaves across the organization to avoid coverage overlaps."
    },
    {
      "id": "requestLeaveForm",
      "name": "Submit Leave Request",
      "type": "form",
      "roles": [
        "employee",
        "hrAdmin"
      ],
      "entity": "leaveRequest",
      "purpose": "Submit a new leave application against an available allowance balance."
    },
    {
      "id": "leaveRequestDetail",
      "name": "Leave Request Details",
      "type": "detail",
      "roles": [
        "employee",
        "hrAdmin"
      ],
      "entity": "leaveRequest",
      "purpose": "Review request dates, notes, and approval status, and trigger approval or cancellation transitions."
    },
    {
      "id": "leaveBalancesList",
      "name": "Leave Allowances",
      "type": "list",
      "roles": [
        "employee",
        "hrAdmin"
      ],
      "entity": "leaveBalance",
      "purpose": "View leave allowances and remaining day balances (employees see their own, HR views all)."
    },
    {
      "id": "leaveBalanceDetail",
      "name": "Leave Balance Details",
      "type": "detail",
      "roles": [
        "employee",
        "hrAdmin"
      ],
      "entity": "leaveBalance",
      "purpose": "Inspect total allocation, remaining days, and employee assignment for a leave allowance record."
    },
    {
      "id": "newBalanceForm",
      "name": "New Leave Balance",
      "type": "form",
      "roles": [
        "hrAdmin"
      ],
      "entity": "leaveBalance",
      "purpose": "Assign annual leave allowances and quotas to an employee for a specific category and year."
    }
  ]
};
