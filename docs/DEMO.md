# Demo script (5 to 8 minutes)

Record this with a real model. The "Test mode" label must not be showing. Do one full rehearsal, because wording and timing vary.

| Time | Do | Say |
|---|---|---|
| 0:00 | Open http://localhost:4000 | A team describes what it needs, and gets a working app and a route to production. |
| 0:20 | Type: "We need an app for employees to request leave and managers to approve it." Click **Plan my app**. | Plain language, nothing technical. |
| 0:50 | Answer the questions. Leave one as **You decide**. | It asks only what would change the app. |
| 1:30 | Spec tab: show **Assumptions I made**, then **Who may do what**. | Guesses are kept apart from what I said. Nothing is built yet. |
| 2:00 | Rename the app, add a field, click **Save edits**, then **Confirm and build**. | I can correct it directly or in the chat. |
| 2:40 | Preview: add a request with the dates the wrong way round, then a correct one. | The rules already work. |
| 3:20 | Switch **Preview as** to a manager and approve it. | Roles see different things. Sign-in is simulated here. |
| 3:50 | Ask: "Add a leave balance for each employee, and stop requests that exceed it." | The spec changes first, then the app. |
| 4:50 | Request more days than are left. | Refused, by a rule in the spec. |
| 5:10 | **Enterprise**: read what is added, click **Upgrade**. | A separate application. The prototype stays. |
| 5:50 | Open two lines of the readiness report and their output. Point at anything marked "Not run". | Every result links to its evidence, and it says what was not checked. |
| 6:30 | Download, unzip, fill in `.env`, run `docker compose up -d --build`. Have a second copy already running. | It runs without the tool. |
| 7:00 | Sign in, approve a request, open **Activity log**. | Real accounts, a real database, and a permanent record. |
| 7:30 | Finish on the limits. | What it handles badly, from the report. |
