# Prompt 11: Deploy to the hackathon's Azure

**When:** the moment the organisers' Azure invitation arrives. **Branch:** `chore/11-azure-deploy`.
**Done when:** the prototype answers on an HTTPS URL on the organisers' Azure, with synthetic data only, and the README carries the URL.

Read `docs/ORGANISER_UPDATES.md` and `docs/ARCHITECTURE.md`, section 7.1, first.

## Step 1: find out what the invitation allows. Create nothing.

Tofa accepts the invitation and signs in himself (`az login`). Then report:

```
az account show
az group list -o table
az role assignment list --assignee <Tofa's sign-in> --all -o table
az vm list-skus --location <region> --size Standard_B --all -o table
```

Say which subscription, which resource groups, which role, which regions and which sizes are open.

## Step 2: propose, then wait for Tofa's go-ahead

Write the proposal in the chat: the service, the size, the region, the cost to the organisers' subscription, and what a judge will see. First choice, from section 7.1: one small Linux virtual machine that runs `docker compose up` in CPU mode. If the role allows no virtual machine, propose the nearest fit (Container Apps or App Service with containers) and name what changes. Create no resource before Tofa says yes.

## Step 3: deploy

- CPU models. `STT_PROVIDER=local`. The Azure Speech provider stays off.
- Fresh passwords and a fresh signing key made on the host. Nothing copied from Tofa's `.env`.
- HTTPS in front of both apps: the microphone, Web Crypto and the service worker need a secure context.
- Only ports 80 and 443 open. The database and the model service stay on the internal network.
- Demo data from the `demo` step only. No test-set recording leaves the laptop.
- Demo credentials: the `demo` step prints a password and three invite links. Give them to Tofa in the chat for the submission form. Do not commit them.

## Step 4: prove it

- `GET /v1/health` over HTTPS returns `{"status":"ok", ...}`.
- Sign in to the dashboard, open one invite link, file one typed report, see it in the queue, open its receipt.
- `docker compose ps` shows `ai` as healthy. File one voice report and time it.
- Response headers match `packages/shared/src/headers.ts`.

## Step 5: record it

- `README.md`, Demo section: the URL, and a line on how a judge gets an invite link.
- `docs/ARCHITECTURE.md`, section 7.1 and the decisions log: what was deployed.
- `docs/submission-form-draft.md`: the URL.

## Out of scope

Any resource beyond the proposal. Real data. A custom domain bought with money.

## Stop and ask

A role that cannot create the proposed resource. A quota too small for the CPU models (about 8 GB of memory). Anything that would send data outside the organisers' subscription.

## Finish

Entry in `docs/AI_ASSISTANCE_LOG.md`. Remind Tofa to keep the deployment untouched until the Grand Finale on Sat 19 Dec ends.
