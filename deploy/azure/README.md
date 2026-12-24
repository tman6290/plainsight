# Hosted demo on the hackathon's Azure

One Linux virtual machine in Team Farinu's resource group runs the same Compose stack as a laptop, in CPU mode, behind HTTPS. Two public names, one per app:

- Observer app: `https://plainsight-observer.southafricanorth.cloudapp.azure.com`
- Dashboard: `https://plainsight-dashboard.southafricanorth.cloudapp.azure.com`

Those names work once `create` and `ship` below have run. Until then nothing answers on them.

## What it needs from the organisers, and what it does not

| Needs | Status (24 Dec 2026) |
| --- | --- |
| Contributor on `rg-ai4elections-team-Farinu` | Granted 15 Dec |
| `Microsoft.Compute` and `Microsoft.Network` registered on the subscription | Registered: our machine runs since 22 Dec |
| Quota for 4 vCPUs in South Africa North | None for the Dsv5 family. The Dasv7 family had it on 22 Dec ("Size in use" below) |

It does **not** need a PostgreSQL Flexible Server (the database runs in a container on the machine's disk), Azure Speech or Azure OpenAI (the models run on the machine), a storage account, a container registry or Key Vault. It uses nothing from `Microsoft.CognitiveServices`.

## The shape

| Resource | Name | Size or setting |
| --- | --- | --- |
| Virtual machine | `plainsight-vm` | `Standard_D4s_v5`: 4 vCPUs, 16 GB, not burstable. Ubuntu 24.04 LTS. 64 GB Standard SSD. SSH key only. |
| Two public IPv4 addresses | `plainsight-observer-ip`, `plainsight-dashboard-ip` | Standard, static, each with its `cloudapp.azure.com` name |
| Network card | `plainsight-nic` | Two IP configurations, one per public address |
| Network security group | `plainsight-nsg` | In: 443 and 80 from the internet; 22 from Tofa's current address only, closed after each deploy |
| Virtual network | `plainsight-vnet` | `10.60.0.0/24` |

On the machine: Docker, the Compose plugin and Caddy, all from Ubuntu's own archive. Caddy gets the certificates from Let's Encrypt and forwards each name to the web container on `127.0.0.1`. PostgreSQL, the API and the model service sit on the Compose network and publish nothing. Every resource carries the tags `project=plainsight`, `team=Farinu`, `data=synthetic-only`.

**Size in use.** The subscription has no quota for `Standard_D4s_v5` (22 Dec 2026), so the live machine is a `Standard_D4as_v7`. Add `--size Standard_D4as_v7` to `create` if you run it again.

**Cost to the organisers' subscription.** Azure's retail price list gives US$0.254 an hour for a Linux `Standard_D4s_v5` in South Africa North (read 18 Dec 2026). With the disk and the two addresses, about US$6.50 a day, about US$45 for a week. From 22 Dec 2026 to the Grand Finale on 27 Jan 2027 that comes to about US$235 (36 days). The machine in use is slightly cheaper, at US$0.243 an hour. A burstable `Standard_B4ms` costs US$0.217 an hour, but the CPU speech models would use up its credits and slow voice reports during judging (`--size Standard_B4ms` if Labs prefers it). Stopping the machine (deallocate) stops the compute charge; the disk and addresses stay.

**Why one machine and not managed services.** It is the same stack the fresh-clone test proved (`docs/fresh-clone-test.md`), so nothing new can break on the day. It keeps the model service and the database off the internet. It waits on no capacity request: PostgreSQL Flexible Server in South Africa North was refused for lack of capacity to another team on 15 Dec. And it costs less than the managed parts would.

## Steps

Run on Tofa's laptop, from the repo root, in PowerShell or bash. Needs the Azure CLI (`winget install Microsoft.AzureCLI`), Git, Node 24 and Windows' own OpenSSH.

```
az login                                   # the Gmail address the invitation went to
az account set --subscription "Azure subscription 1"
npm run azure -- check                     # what the subscription allows; creates nothing
npm run azure -- create                    # network, two addresses, the machine (about 3 minutes)
npm run azure -- ship --email you@example.org   # copies the code, starts the install, follows it to HTTPS
npm run azure -- follow                    # if the connection dropped: the install carries on, this shows it again
npm run azure -- status                    # health and security headers of both apps
npm run azure -- password                  # prints the demo admin's password
npm run azure -- ssh-close                 # closes port 22 again
```

`--dry-run` on any command prints the commands without running them. `--size` picks another size if `create` reports the default refused. On a mobile connection the address Azure sees can differ from the one this laptop learns; if SSH times out, pass the network's range, such as `--ssh-from 102.89.0.0/16`.

**The email.** Let's Encrypt limits certificates per registered domain, and every Azure customer's `cloudapp.azure.com` name counts against the same one. When that limit is reached, Caddy falls back to ZeroSSL, which needs an email for the account. `--email` passes it to the machine's Caddy configuration only; it goes into no file in the repository.

The first `ship` builds the images on the machine and downloads about 5 GB of model weights there, not over the laptop's connection: about 15 to 30 minutes. The install runs under systemd on the machine, so a dropped SSH connection stops only the view of it; `follow` picks it up again. Its log, root only, is `/var/log/plainsight-bootstrap.log`. The observer app and the dashboard answer before the model service is ready; voice reports wait in the queue until it is.

`ship` sends the last commit of the current branch (`--ref` picks another). It leaves out the video, the evaluation results and the design images, which the machine does not need. A second `ship` updates the code and keeps the database, the signing key, the passwords and the model weights.

## Secrets

`bootstrap.sh` makes the database passwords and the demo admin's password on the machine, with `openssl rand`, into `/etc/plainsight/plainsight.env` (root only). The server signing key is made on the machine by the setup step. Nothing comes from the laptop's `.env`, and nothing goes into git. The SSH key `~/.ssh/plainsight_azure` is made for this machine only.

## Giving judges access

The dashboard: user name `demo-admin`, and the password from `npm run azure -- password`. Put it in the submission form, not in the repository. A judge signs in, opens "Invites and devices", creates an invite and opens its link on a phone. The demo seed also prints three invite links, valid for 7 days, in the output of the first `ship`. The demo data is synthetic.

## Before the first real report

Sign a checkpoint and keep a copy off the machine (`docs/ARCHITECTURE.md`, section 7.1): the demo seed signs one, and the Integrity page offers "Download checkpoint".

## Teardown, after the Grand Finale (Wed 27 Jan 2027)

Deleting is Tofa's call. Delete in this order, because each depends on the one before:

```
az vm delete --resource-group rg-ai4elections-team-Farinu --name plainsight-vm --yes
az disk list --resource-group rg-ai4elections-team-Farinu -o table      # the OS disk is named plainsight-vm_OsDisk_...
az disk delete --resource-group rg-ai4elections-team-Farinu --name <that disk> --yes
az network nic delete --resource-group rg-ai4elections-team-Farinu --name plainsight-nic
az network public-ip delete --resource-group rg-ai4elections-team-Farinu --name plainsight-observer-ip
az network public-ip delete --resource-group rg-ai4elections-team-Farinu --name plainsight-dashboard-ip
az network nsg delete --resource-group rg-ai4elections-team-Farinu --name plainsight-nsg
az network vnet delete --resource-group rg-ai4elections-team-Farinu --name plainsight-vnet
```

Then confirm in the portal that the resource group holds nothing of ours.

## Request to Labs, if they ask for one

Labs asked teams to state five points before asking for an extra resource (Slack, 15 and 16 Dec). Contributor rights already cover these resources, but Labs also asked for no high-cost resource without approval. The machine exists since 22 Dec. If Labs ask about it, this is the text prepared on 18 Dec, with the size, the quota line and the end date brought up to date:

> Team Farinu (Track 5) plans to deploy in rg-ai4elections-team-Farinu, South Africa North:
> 1. Resource: one Linux VM, Standard_D4as_v7 (4 vCPU, 16 GB), Ubuntu 24.04, 64 GB Standard SSD, with two Standard static public IPs, a NIC, an NSG and a VNet. No other service.
> 2. Purpose: host our prototype (observer PWA, coordinator dashboard, API, PostgreSQL, open-source speech and translation models) for judging.
> 3. Technical justification: the speech models need about 5 GB of memory on CPU; one VM runs our tested Docker Compose stack and keeps the database and model service off the internet. It replaces our earlier request for a PostgreSQL Flexible Server, which you can drop.
> 4. Expected usage: about US$6.50 a day at list price, running until the Grand Finale on 27 January 2027; we delete everything after it.
> 5. Deployment requirements: Microsoft.Compute and Microsoft.Network registered; Dasv7-family vCPU quota of 4 in South Africa North. Synthetic data only.
