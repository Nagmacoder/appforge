// Generated from the confirmed spec. Change the spec, not this file.
import type { AppMeta } from '../lib/runtime';

export const meta: AppMeta = {
  "name": "Leave Desk",
  "summary": "Employees request time off. Managers approve or reject requests. An administrator manages people.",
  "roles": [
    {
      "id": "employee",
      "name": "Employee",
      "isAdmin": false
    },
    {
      "id": "manager",
      "name": "Manager",
      "isAdmin": false
    },
    {
      "id": "admin",
      "name": "Administrator",
      "isAdmin": true
    }
  ],
  "entities": [
    {
      "id": "leaveBalance",
      "name": "Leave balance",
      "fields": [
        {
          "id": "person",
          "type": "user",
          "label": "Employee",
          "unique": true,
          "required": true
        },
        {
          "id": "daysLeft",
          "max": 365,
          "min": 0,
          "type": "number",
          "label": "Days left",
          "unique": false,
          "required": true
        }
      ],
      "plural": "Leave balances",
      "ownerField": "person",
      "titleField": "person"
    },
    {
      "id": "leaveRequest",
      "name": "Leave request",
      "fields": [
        {
          "id": "employee",
          "type": "user",
          "label": "Employee",
          "unique": false,
          "required": true
        },
        {
          "id": "balance",
          "ref": "leaveBalance",
          "type": "ref",
          "label": "Leave balance",
          "unique": false,
          "required": true
        },
        {
          "id": "leaveType",
          "type": "enum",
          "label": "Type of leave",
          "unique": false,
          "options": [
            "Annual",
            "Sick",
            "Unpaid"
          ],
          "required": true
        },
        {
          "id": "startDate",
          "type": "date",
          "label": "First day",
          "unique": false,
          "required": true
        },
        {
          "id": "endDate",
          "type": "date",
          "label": "Last day",
          "unique": false,
          "required": true
        },
        {
          "id": "reason",
          "type": "longtext",
          "label": "Reason",
          "unique": false,
          "required": false
        }
      ],
      "plural": "Leave requests",
      "ownerField": "employee",
      "titleField": "leaveType"
    }
  ],
  "permissions": [
    {
      "role": "employee",
      "scope": "own",
      "action": "read",
      "entity": "leaveRequest"
    },
    {
      "role": "employee",
      "scope": "own",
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
    },
    {
      "role": "manager",
      "scope": "all",
      "action": "read",
      "entity": "leaveRequest"
    },
    {
      "role": "manager",
      "scope": "own",
      "action": "create",
      "entity": "leaveRequest"
    },
    {
      "role": "manager",
      "scope": "own",
      "action": "update",
      "entity": "leaveRequest"
    },
    {
      "role": "manager",
      "scope": "own",
      "action": "delete",
      "entity": "leaveRequest"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "read",
      "entity": "leaveRequest"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "create",
      "entity": "leaveRequest"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "update",
      "entity": "leaveRequest"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "delete",
      "entity": "leaveRequest"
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
      "role": "manager",
      "scope": "all",
      "action": "read",
      "entity": "leaveBalance"
    },
    {
      "role": "manager",
      "scope": "none",
      "action": "create",
      "entity": "leaveBalance"
    },
    {
      "role": "manager",
      "scope": "none",
      "action": "update",
      "entity": "leaveBalance"
    },
    {
      "role": "manager",
      "scope": "none",
      "action": "delete",
      "entity": "leaveBalance"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "read",
      "entity": "leaveBalance"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "create",
      "entity": "leaveBalance"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "update",
      "entity": "leaveBalance"
    },
    {
      "role": "admin",
      "scope": "all",
      "action": "delete",
      "entity": "leaveBalance"
    }
  ],
  "workflows": [
    {
      "entity": "leaveRequest",
      "states": [
        {
          "id": "submitted",
          "label": "Waiting"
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
          "label": "Approve",
          "roles": [
            "manager",
            "admin"
          ],
          "scope": "notOwn",
          "effects": [
            {
              "by": {
                "to": "endDate",
                "from": "startDate",
                "kind": "days"
              },
              "op": "subtract",
              "ref": "balance",
              "field": "daysLeft"
            }
          ]
        },
        {
          "id": "reject",
          "to": "rejected",
          "from": [
            "submitted"
          ],
          "label": "Reject",
          "roles": [
            "manager",
            "admin"
          ],
          "scope": "notOwn",
          "effects": []
        },
        {
          "id": "cancel",
          "to": "cancelled",
          "from": [
            "submitted"
          ],
          "label": "Cancel",
          "roles": [
            "employee",
            "manager"
          ],
          "scope": "own",
          "effects": []
        }
      ]
    }
  ],
  "rules": [
    {
      "id": "datesInOrder",
      "on": [
        "create",
        "update"
      ],
      "op": "gte",
      "left": {
        "kind": "field",
        "field": "endDate"
      },
      "right": {
        "kind": "field",
        "field": "startDate"
      },
      "entity": "leaveRequest",
      "message": "The last day cannot be before the first day."
    },
    {
      "id": "withinBalance",
      "on": [
        "create",
        "update",
        "approve"
      ],
      "op": "lte",
      "left": {
        "to": "endDate",
        "from": "startDate",
        "kind": "days"
      },
      "right": {
        "ref": "balance",
        "kind": "related",
        "field": "daysLeft"
      },
      "entity": "leaveRequest",
      "message": "This request is longer than the days left."
    }
  ],
  "screens": [
    {
      "id": "overview",
      "name": "Overview",
      "type": "dashboard",
      "roles": [
        "employee",
        "manager",
        "admin"
      ],
      "entity": "leaveRequest",
      "purpose": "What is waiting and what was decided."
    },
    {
      "id": "requests",
      "name": "Requests",
      "type": "list",
      "roles": [
        "employee",
        "manager",
        "admin"
      ],
      "entity": "leaveRequest",
      "purpose": "Every leave request you can see."
    },
    {
      "id": "newRequest",
      "name": "New request",
      "type": "form",
      "roles": [
        "employee",
        "manager"
      ],
      "entity": "leaveRequest",
      "purpose": "Ask for time off."
    },
    {
      "id": "requestDetail",
      "name": "Request",
      "type": "detail",
      "roles": [
        "employee",
        "manager",
        "admin"
      ],
      "entity": "leaveRequest",
      "purpose": "One leave request."
    },
    {
      "id": "balances",
      "name": "Leave balances",
      "type": "list",
      "roles": [
        "employee",
        "manager",
        "admin"
      ],
      "entity": "leaveBalance",
      "purpose": "Days each person has left."
    }
  ]
};
