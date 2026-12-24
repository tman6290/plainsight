# Organiser updates

What the organisers have said on Slack and by email, relayed by Tofa through the Claude app. Claude Code cannot read Slack, so this file is its copy. Newest first. Last updated: Thu 24 Dec 2026. Since 14 Dec the Claude app reads the organisers' Slack directly.

Where this file and the organisers' repository disagree, this file wins: Slack is newer. Their repository (`Rise-Networks-AI-Labs/-AI4Elections-Hackathon`) still sits at commit `47ea94a` of 21 Nov 2026, checked again on 14 Dec at 00:10 WAT. It still says 13 Dec and never mentions Azure.

## In force now

| Item | Position | Source |
| --- | --- | --- |
| Deadline | **Fri 8 Jan 2027.** Moved from Mon 14 Dec 2026, 12:00 noon. No time of day published by 24 Dec. | Email, 18 Dec |
| Judging | Preliminary judging Mon 11 to Fri 15 Jan 2027. Live judging Mon 18 to Tue 19 Jan 2027. | Tofa, 24 Dec |
| What to submit | A deployment URL on the hackathon's Microsoft Azure, alongside the project repository URL. | Slack, 10 Dec |
| Hosting | Teams host and deploy on the organisers' Azure. Tofa accepted the invitation on 15 Dec: Contributor on `rg-ai4elections-team-Farinu`, Azure subscription 1, South Africa North. Access goes to team leads only. Any extra resource needs a request with five points (resource, purpose, justification, expected usage, deployment needs). Our stack runs there since 22 Dec (`docs/ARCHITECTURE.md`, section 7.1). `Microsoft.CognitiveServices` was not registered on 17 Dec and worked on 22 Dec, when a test Speech resource ran in North Europe and was deleted; we need none. | Slack, 10, 11, 14 to 17 Dec; email of 14 Dec |
| Repository | The team's own repository. No fork of the organisers' template. | Slack, 27 Nov |
| Grand Finale | Wed 27 Jan 2027. Replaces Sat 19 Dec 2026. | Tofa, 24 Dec |
| Mentor | None assigned to the team by 24 Dec. | Tofa, 24 Dec |
| Winners' video | 2 minutes, played at the finale. Separate from the 3-minute demo video. | Slack, 9 Dec |
| Submission form or channel | Link unpublished on 24 Dec. Comms told one team to "just share the link of your project" when submission opens. | Slack, 14 Dec; Tofa, 24 Dec |
| Demo video | Whether the submission needs one is unpublished on 24 Dec (last asked on 17 Dec, no answer). Ours exists: `docs/demo/plainsight-demo.mp4`. | Tofa, 24 Dec |

## Log

### Fri 18 to Thu 24 Dec 2026

Relayed by Tofa on 24 Dec.

- 18 Dec, by email: the deadline moves to Fri 8 Jan 2027.
- The new calendar: preliminary judging 11 to 15 Jan, live judging 18 to 19 Jan, Grand Finale 27 Jan 2027.
- By 24 Dec no mentor is assigned to the team.
- Unpublished on 24 Dec: the submission link, the time of day of the deadline, and whether the submission needs a video.
- Our response: the hosted demo is live since 22 Dec and stays up until the Grand Finale ends. The team builds nothing more and recruits no more volunteers (Tofa, 24 Dec).

### Mon 14 to Thu 17 Dec 2026

Read by the Claude app from Slack and Tofa's inbox. Detail in the project's daily update notes.

- 14 Dec, 10:27 WAT: the sprint "may be extended"; a new date to follow. None followed by 18 Dec, 09:00.
- 14 Dec, 17:47 WAT: the Azure invitation reached Tofa by email. Access is limited to the team's own resource group; no high-cost resource without prior approval.
- 15 Dec: Labs registered `Microsoft.App`, `Microsoft.OperationalInsights` and `Microsoft.ContainerRegistry`. Extra resources need a request with five points. Another team's PostgreSQL Flexible Server (Burstable B1ms) in South Africa North failed for lack of capacity. Tofa asked Labs for a PostgreSQL server at 18:35; no reply by 18 Dec.
- 16 Dec: Labs posted a list of recommended services (virtual machines among them, "where necessary") and asked teams to prefer cost-effective options. Azure access goes to team leads only.
- 17 Dec: another team found `Microsoft.CognitiveServices` not registered, which blocks Azure Speech and Azure OpenAI until Labs registers it.
- Our response: `deploy/azure` (18 Dec) deploys on one virtual machine and needs neither PostgreSQL Flexible Server nor any Azure AI resource.


### Mon 14 Dec 2026, 00:10 WAT: state on deadline day

Read by the Claude app from Slack (#announcements, #general, #help-and-support, the Track 5 channel).

- The organisers' last post is from Fri 11 Dec, 13:08 WAT. They posted nothing on 12 or 13 Dec.
- Azure: no invitation has reached the team. Several finalists wrote on 12 and 13 Dec that no team had received one.
- Submission: no form, link or channel published. Finalists asked in #announcements and #general on 13 Dec. No answer.
- Deadline: still Mon 14 Dec, 12:00 noon. No extension announced. Some finalists expect one; that is a guess.
- Demo video: the organisers have not said whether the submission needs one. Finalists disagree. The written rules list a 3-minute video, and nothing has withdrawn it.
- Their repository: still at `47ea94a`.

What this means for today: the team cannot produce an Azure URL until the invitation arrives. Prepare everything else, keep the Docker setup as the stated fallback, and deploy the moment access comes (`prompts/11-azure-deploy.md`).

### Fri 11 Dec 2026: follow-ups on Azure access

- 12:23 WAT, #general: the organisers know that teams still wait for the invitation links and ask for patience. Invitations come "as soon as possible".
- 12:29 WAT, #general, and 13:08 WAT, Track 5 channel: teams get no credits. They get access to host and deploy on the hackathon's own Azure without paying for the services.
- 12:33 WAT, #general: a finalist asked whether a team that has already hosted and deployed must host and deploy again on this system. The organisers answered "Yes please."
- Still not said: which services and quotas, which email address receives the link.

### Thu 10 Dec 2026: "Update on Microsoft Azure Access"

- Finalists receive invitation links to the hackathon's own Microsoft Azure, with the cloud resources each solution needs.
- Teams host and deploy there, then submit the deployment URL alongside the project repository URL.
- Not said: which Azure services or quotas the invitation covers, which email address receives it, whether a deployment hosted elsewhere counts, whether the URL must stay up through the finale.
- Status at 14:40 WAT: the team has not confirmed that the invitation arrived. If it has not come by Fri 11 Dec, Tofa asks in #help-and-support.

What this changes in this repo:

- The hosted demo on Azure was a stretch goal and first on the cut list (`docs/SPRINT_PLAN.md`). It is now a submission item.
- `README.md` says "Hosted demo link: none. The Docker setup below stands in for it, as the rules allow." That line needs the Azure URL once one exists.
- `docs/ARCHITECTURE.md`, section 7.1, planned one small Linux virtual machine running the Compose file in CPU mode. Check that plan against what the invitation allows before building on it.
- Tofa's rule stands: propose the deployment and wait for his go-ahead before creating a cloud resource.
- Separate matter: the Azure LLM Speech provider (`apps/api/src/services/stt/azure.ts`) stays off by default. Hosting on Azure does not switch it on.

### Wed 9 Dec 2026: "Development Update and Important Reminders"

- Azure credits would reach finalists on 10 Dec.
- Deadline restated: Monday, 14th December 2026, at 12:00 noon.
- Grand Finale: 19th December 2026.
- Winning teams record a 2-minute video for the finale: the solution, how the team built it, the team's experience, and what building for an electoral challenge was like. Specifications and recording guidelines go to winners after they hear.
- Not said: whether Demo Day on 15 to 16 Dec (from the organisers' older documents) still happens, and when winners hear.

### Fri 4 Dec 2026

- The organisers provide Azure credits only. No other cloud credit.

### Tue 1 Dec 2026: "Important Reminder: Start Working on Your Solutions"

- Deadline: Monday 14 Dec 2026, 12:00 PM.
- Build without waiting for mentors. Assignments follow once final. None had been made by that date.

### Fri 27 Nov 2026

- The organisers' repository is a resource hub. Teams need not fork it. Each team builds and submits from its own repository (#help-and-support). Bunmi holds a screenshot.
- Repository visibility: "guided by the official submission guidelines", which are unpublished. Team plan: private during the sprint, public with the Apache-2.0 licence before the deadline.
- Track channels hold team leads and mentors only. Tofa stays in Track 5 and relays to Bunmi.
- Mentors refine ideas and unblock technical problems. They do not teach foundations.

## Open questions for the organisers

As of 24 Dec 2026. The questions on the Azure invitation and on Demo Day are closed: access came on 14 Dec, and the new calendar replaces Demo Day.

1. Where and how does a team submit the two URLs and the documents?
2. At what time on Fri 8 Jan 2027 does submission close, and in which time zone?
3. Does the submission need a video, and of what length?
4. Does the deployment URL need to stay live until the Grand Finale on 27 Jan 2027?
5. What format do the live judging days of 18 to 19 Jan take?
6. When does the team get a mentor?
