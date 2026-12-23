# Repo Pager control template

**Start with the [set-up of Repo Pager](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/setup.md),** whose script makes your private copy of this repository for you. You need nothing from here before that.

This is the template of the private control repository of [Repo Pager](https://github.com/Dennis-Otto/repo-pager), the Telegram bot on a Cloudflare Worker that tells you only what needs you in your GitHub repositories. Its jobs run here: the drafts of replies, the fixes of what fails on `main`, the answers to free text and the notes of a release in the language of your pager, with Claude Code and **your own** Claude subscription, never an API key, and the questions and reports of your own agents.

Repo Pager is self-hosted: everyone who uses it runs an instance of their own, with their own Telegram bot, Worker on Cloudflare, GitHub App and private control repository, which the pager's [set-up](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/setup.md) builds step by step. There is no shared app, so your tokens, your chat and the events of your repositories stay yours. Your control repository is a private copy of this template, because the logs of Actions in a public repository are public, and these logs show issues, drafts and what Claude read.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/diagrams/how-a-job-runs.dark.svg">
  <img src="docs/images/diagrams/how-a-job-runs.svg" alt="How a job of the pager runs: You press Draft a reply or Start fix, or write a text, or a release comes whose notes need your language, and the pager's Worker sends an event to this private repository. The job prepare checks the event and collects what Claude reads, with the read-only token of the workflow. The job ask runs Claude Code with your subscription on the egress-firewall runner; Claude only reads, in a fix edits a checkout, and translates with no tool at all. When the data of the job or its checkout doesn't reach it, before Claude has run, the job ask-again runs it once more on a new machine. For a fix with a change, the job pull-request opens a pull request with PAGER_FIX_TOKEN, on another machine. The job answer checks Claude's answer against the allowlist, and a translation against its notes, and sends it to the Worker, signed. The Worker shows it in Telegram: a draft with Send, a note, a proposal with one Confirm button, which acts only when you press it, or the notes of a release in your language.">
</picture>

What the jobs give back shows in Telegram. A draft of a reply in your voice, which ✅ **Send** posts, comes from the job of ✍️ **Draft a reply** here:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-contribution-en.dark.png">
  <img src="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-contribution-en.png" width="100%" alt="A new issue in the topic of its contribution: sam-lee reports that the sync of paperless-sync stops when a tag has a slash, quoted in the message, with the buttons Draft a reply, Assistant again, Later and Ignore. A minute after Draft a reply, the same message, edited, shows the draft of a reply in the maintainer's voice, with the buttons Send, Edit, Later and Ignore">
</picture>

What fails on `main`, a workflow or a release, has 🛠 **Start fix**, whose job here has Claude change a checkout and opens the pull request of the fix; its note comes back in a new message, with the link to the pull request:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-fix-en.dark.png">
  <img src="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-fix-en.png" width="100%" alt="The topic 🚨 repo-blueprint needs you in Telegram: the message of the alarm with the buttons Rerun and Start fix, Later and Ignore, and twelve minutes after Start fix a new message of the alarm, which says that a fix is under way in the control repository, with the note of the fix: the lock file pinned tar 6.2.0, which Socket Security flags, the fix moves it to 7.4.3, and the link to its pull request Dennis-Otto/repo-blueprint/pull/482, then the model, the effort and the tokens of the run, with the buttons Later and Ignore">
</picture>

A text that you write to the bot gets its answer from the job of a free text here, and an action that the answer proposes waits for your ✅ **Confirm**:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-answer-en.dark.png">
  <img src="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-answer-en.png" width="100%" alt="The topic 📦 paperless-sync 1.7.0 in Telegram: the message of the release with the buttons Merge, Later and Ignore, below it the maintainer's question whether 1.7.0 needs anything from those who update from 1.6, with the reaction 👍, and the answer of the control repository: no, renamed tags follow by themselves and every check is green, then Merge 1.7.0 with the link to Dennis-Otto/paperless-sync#312, the model, the effort and the tokens of the run, and the one button Confirm">
</picture>

A release brings its notes in English; while your pager speaks another language, the job of a translation here words them in yours, and the message of the release changes in place:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-release-de.dark.png">
  <img src="https://raw.githubusercontent.com/Dennis-Otto/repo-pager/main/docs/images/screenshots/chat-release-de.png" width="100%" alt="The message of the release 1.7.0 of Dennis-Otto/paperless-sync in its topic, in a pager that speaks German: its notes under Neue Funktionen, translated into German with their references #305 and #309, and that every check is green and Mergen publishes it, with the buttons Mergen, Später and Ignorieren">
</picture>

The four pictures, one for each job of Claude here, come from the [screenshots of Repo Pager](https://github.com/Dennis-Otto/repo-pager/blob/main/scripts/screenshots.sh), which renders them from the texts of the pager; [how it works](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/how-it-works.md) shows the rest.

## What you need

- **A Claude subscription that includes Claude Code,** and its command line `claude` [installed](https://code.claude.com/docs/en/setup) on your machine, for `claude setup-token`: every job runs with that subscription, never with an API key, and counts against its weekly limit, as [What it costs](#what-it-costs) says.
- **`gh`, signed in** as the owner of the control repository, for the commands of [Set it up](#set-it-up).
- **Node 24** only for [`scripts/ask.mjs`](scripts/ask.mjs), with which your own agents ask you; the workflows bring their own Node.
- **A running Worker and its GitHub App,** steps 1 to 4 of the pager's [set-up](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/setup.md): its step 2 names `$WORKER` and its step 3 makes `$CONTROL_SECRET`, which the commands below take, and the app of its step 4 sends the events here.
- **GitHub's egress-firewall runner,** `ubuntu-24.04-firewall`, on which the job of Claude runs, so that its network reaches only the hosts of [`.github/egress-firewall.yaml`](.github/egress-firewall.yaml). GitHub offers it as a technical preview, which may change or end, and in an account without it the job *Ask Claude* waits for a runner that never comes. `PAGER_AI_RUNNER` names another runner, such as `ubuntu-24.04`, and gives up that wall: Claude's tools still run no command and reach no network, but nothing besides Claude Code holds the job to the hosts of the list any more.

## Set it up

The pager's [set-up](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/setup.md) makes your control repository at its start and sets it up in its steps 3, 4 and 7; these are the same steps, for the control repository alone. Name it in a variable of the shell first, your account and a name of your choice:

```sh
CONTROL=octocat/repo-pager-control
gh repo create "$CONTROL" --private --template Dennis-Otto/repo-pager-control-template
```

From now on, the daily check *Health* runs in your copy, and until `PAGER_URL` and `PAGER_CONTROL_SECRET` are set below, it fails every day with *The variable PAGER_URL or the secret PAGER_CONTROL_SECRET isn't set, so the pager can't be checked.*, which GitHub mails you, and opens its issue, as the pager's set-up says of its step 7. That is expected: the first run that passes after them closes the issue.

The new repository has every file of the template, in one commit, and no history of it. GitHub fills it within some seconds after `gh repo create` came back: should the next command answer *Not Found*, run it again a moment later. Delete its `.github/dependabot.yml`: the template's Dependabot keeps the actions and the tools current and the pull request of the workflow *Template* brings them to you, while bumps of your own would only fight it, since that pull request takes each changed file back to the template's pins. The template lists the file in its `own`, so it never comes back:

```sh
gh api -X DELETE "repos/$CONTROL/contents/.github/dependabot.yml" \
  -f message="chore: the template keeps the actions and the tools current" \
  -f sha="$(gh api "repos/$CONTROL/contents/.github/dependabot.yml" --jq .sha)"
```

`CONTRIBUTING.md`, the issue forms in `.github/ISSUE_TEMPLATE/` and `.github/pull_request_template.md` are for the contributors of the template, and `scripts/social-preview.sh` with `.github/social-preview.html` and `.github/social-preview.png` draw the picture that GitHub shows for a link to it; your copy may keep or delete them, since `own` of the template lists them as well, and the workflow *Template* neither changes nor brings them back.

A copy takes the files of the template, not its settings, and GitHub starts it with its defaults: a pull request may be merged with a merge commit or a rebase, and its branch stays after the merge. Allow the squash alone, titled as the pull request, and have GitHub delete the branch of a merged pull request, so that one wrong choice in the merge button can't turn the pull request of the workflow *Template* into a merge commit, and the branches of merged pull requests don't pile up beside `template-sync` and `pager-answers`, which the workflows use. A private repository on GitHub Free has no rulesets, so these settings are what holds the squash there. *Template* makes `template-sync` again when it needs it:

```sh
gh api -X PATCH "repos/$CONTROL" \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY
```

Let GitHub enforce as well what the template promises under [Safety](#safety): only GitHub's own actions run, `anthropics/claude-code-action` and the `oven-sh/setup-bun` that it runs itself, each pinned to a commit. GitHub then refuses a run of any other action, or of one pinned to a tag, before it starts. It checks every action of a job against the list, also one that an allowed action runs itself: `anthropics/claude-code-action` is a composite action whose `action.yml` runs `oven-sh/setup-bun`, so a list without it fails every job of Claude in *Set up job*. A workflow of your own that needs another action adds it to the list:

```sh
gh api -X PUT "repos/$CONTROL/actions/permissions" \
  -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
gh api -X PUT "repos/$CONTROL/actions/permissions/selected-actions" \
  -F github_owned_allowed=true -F verified_allowed=false \
  -f "patterns_allowed[]=anthropics/claude-code-action@*" \
  -f "patterns_allowed[]=oven-sh/setup-bun@*"
```

The second command sets the whole list, so run it again with every action, never with the new one alone. GitHub gives the token of a workflow no *Administration*, which reading this policy takes, so *Check the set-up* can't check it; check it by hand, and see that `patterns_allowed` names both:

```sh
gh api "repos/$CONTROL/actions/permissions" --jq '{allowed_actions, sha_pinning_required}'
gh api "repos/$CONTROL/actions/permissions/selected-actions"
```

A new release of `anthropics/claude-code-action` may run another action. The template's workflow *Tests* reads the `action.yml` of each allowed action at the commit that its workflows pin, and of each allowed action that this one runs in turn, and fails on an action that the list misses, so a pull request of Dependabot that brings such a release waits until the list, these commands and the template's own policy name it. In your copy, the pull request of the workflow *Template* that brings the new pin runs the smoke tests, which run the job of Claude under the policy of your copy: an action that your list misses fails them there, with GitHub's message, before you merge it, and [When something fails](#when-something-fails) says what to add.

Then give it its secrets and variables:

| Name | Kind | Needed | What it is |
| --- | --- | --- | --- |
| `CLAUDE_CODE_OAUTH_TOKEN` | Secret | Yes | The token of your Claude subscription, from `claude setup-token`, valid for a year |
| `PAGER_CONTROL_SECRET` | Secret | Yes | The same random text as `CONTROL_SECRET` of your Worker: both sides sign with it |
| `PAGER_URL` | Variable | Yes | The address of your Worker, such as `https://repo-pager.ACCOUNT.workers.dev` |
| `PAGER_APP` | Variable | Yes | The name of your GitHub App in its address, its slug, such as `repo-pager-of-octocat` for *Repo Pager of octocat*: the only bot whose events start Claude |
| `PAGER_FIX_TOKEN` | Secret | For 🛠 Start fix and the template | A [fine-grained token](https://github.com/settings/personal-access-tokens/new) of yours for the repositories that the pager watches and for this one, with *Contents*, *Pull requests* and *Workflows* read and write. *Workflows* is for the pull request of the workflow *Template*, which changes the workflows of this repository, not for a fix: a fix changes no workflow unless `PAGER_FIX_WORKFLOWS` allows it. GitHub gives a fine-grained token the same permissions on every repository that it names |
| `PAGER_FIX_WORKFLOWS` | Variable | No | `true` lets a fix change what the CI of the target repository runs: a file under `.github/workflows/` or `.github/actions/`, or an `action.yml`. Without it, Claude leaves such a file alone and names the change instead, and the job `pull-request` refuses a change that touches one, since its checks would run it with the secrets of the target repository before you have read it |
| `PAGER_LANGUAGE` | Variable | No | `de` for German, as `LANGUAGE` of your Worker: the language of the report of the workflow *Template*, which no event of the pager names |
| `PAGER_SMOKE_REPOSITORY` | Variable | No | The public repository, as `owner/name`, whose job log and discussions the *Smoke test* reads to prove that the workflow's token still reads them; `Dennis-Otto/repo-pager` without it. Any public repository with a successful run of Actions and discussions does |
| `PAGER_MODEL` | Variable | No | Another model of Claude Code for every kind of job, such as `claude-sonnet-5-5` |
| `PAGER_LIMITS` | Variable | No | Another model, effort, budget or number of turns for one kind of job, as a JSON object by kind, over those of [What it costs](#what-it-costs) and over `PAGER_MODEL`, such as `{"draft": {"model": "claude-sonnet-5-5"}, "fix": {"budget": "1.50", "effort": "high"}}`. The kinds are `text`, `draft`, `fix` and `translate`; `model` is the id of a model, `effort` one of `low`, `medium`, `high`, `xhigh` and `max`, `budget` dollars above 0 such as `"1.50"`, and `turns` a whole number from 1 to 500, or `""` for no limit. The tools and the mode of a kind stay the template's, since they hold Claude to its task. A value that doesn't check out holds every job, as `PAGER_PAUSED` does, with an error of the run and the reason in the chat, until you correct or delete the variable |
| `PAGER_AI_RUNNER` | Variable | No | Another runner for the job of Claude, should GitHub rename or end its egress-firewall runner; on another runner, Claude's network is open |
| `PAGER_PAUSED` | Variable | No | Any value holds every job of Claude, a press of yours too, such as for a week whose limit you need for your own work: the job `prepare` sends nothing to Claude, and the job `answer` tells the pager at once, so a draft or a fix brings its button back and a text of yours gets its 😢, each with the reason. Delete the variable to start the jobs again |
| `PAGER_DAILY_RUNS` | Variable | No | The most runs a day, from 00:00 UTC, of the jobs that start without a press of yours: the draft of a discussion, or of a comment on one, and a translation. A further one is held as with `PAGER_PAUSED`: the discussion brings ✍️ **Draft a reply** back, and the release keeps its notes in English. A press of yours never counts, so `0` runs only what you press; but the pager doesn't tell a press of ✍️ **Draft a reply** on a discussion apart from its draft by itself, so that one counts too. Each such run carries *(by itself)* in its title in the Actions tab, and `prepare` counts those of today that started before its own run, also the ones that the cap or the pause held, so of several that start together the first ones run |

```sh
claude setup-token                                   # prints the token of your subscription
gh secret set CLAUDE_CODE_OAUTH_TOKEN -R "$CONTROL"  # paste it
[ -n "$CONTROL_SECRET" ] && printf %s "$CONTROL_SECRET" | gh secret set PAGER_CONTROL_SECRET -R "$CONTROL"
gh variable set PAGER_URL -R "$CONTROL" --body "${WORKER:?set WORKER as in step 2}"
gh variable set PAGER_APP -R "$CONTROL" --body repo-pager-of-octocat   # the name in the address of your app
gh secret set PAGER_FIX_TOKEN -R "$CONTROL"          # paste the fine-grained token
```

`$WORKER` is that of step 2 of the pager's set-up, and `$CONTROL_SECRET` that of its step 3, which has stored it here already: in a new shell, which has forgotten both, the line of the secret does nothing, so the secret stays, and the line of `PAGER_URL` stops until you set `WORKER` again. Install your GitHub App on this repository as well, so that the Worker can send its events here: its step 4 does it. Then:

1. **Write your voice:** [`pager/voice.md`](pager/voice.md) says how a draft of a reply in your name reads: your language, your tone and what you never promise. The template's copy is an example; write it in your own words, since it is the one file of a draft that is yours alone, and the workflow *Template* never changes it.
2. **Make the README yours:** replace the README of your copy with a few lines about your instance, such as which Worker and which repositories it serves, and a link to the README of the template, which is the current guide. `own` of [`.github/template.json`](.github/template.json) keeps `README.md` out of the workflow *Template*, so the copy of this guide that your repository started with never changes again and goes stale with the next change of the template.
3. **Check the set-up:** `gh workflow run setup.yml -R "$CONTROL"` runs the workflow [Check the set-up](.github/workflows/setup.yml), which checks it all in one run and writes one line per item into its summary: set and working, or what is wrong and how to fix it. Without Claude, its job *Check the set-up* checks that each secret and variable that the table above needs, and `PAGER_FIX_TOKEN`, is set, that `PAGER_MODEL` and `PAGER_LIMITS` check out, that GitHub knows the app of `PAGER_APP` (asked with `PAGER_FIX_TOKEN`, since a private app shows only to a token of its owner), that `PAGER_FIX_TOKEN` may write to this repository and when it expires, that the pager answers its health as *Health* asks for it, that `.github/dependabot.yml` is gone and that `.github/template.json` reads. Then its job *Ask Claude for two words* runs *Check the Claude token* on the runner of the jobs of Claude, which proves the token and the egress-firewall runner, for two words of your limit; should it wait with *Waiting for a runner to pick up this job*, your account has no such runner, as [What you need](#what-you-need) says. GitHub shows no other permission of a fine-grained token, so *Pull requests* and *Workflows* of `PAGER_FIX_TOKEN` show only with the first pull request of a fix and of *Template*, and no check can see whether your app is installed on this repository: the first press of a button shows it.
4. **Try it:** `gh workflow run pager.yml -R "$CONTROL" -f text="What fails on main?"`. Without `PAGER_URL` and `PAGER_CONTROL_SECRET`, the summary of the run shows the answer instead of the chat. The workflow *Check the Claude token* proves on its own that the token of Claude works, for two words of your limit.
5. **Check the health:** `gh workflow run health.yml -R "$CONTROL"` asks the pager for its health at once, and its pass closes the issue that the days before the set-up opened.
6. **Renew the tokens:** the token of Claude a few weeks before its year ends, as the pager reminds, with `claude setup-token` and `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R "$CONTROL"`, and `PAGER_FIX_TOKEN` the same way, whose day the daily check *Health* reads from GitHub for the pager's reminder.

## When something fails

A 😢 under your text means that the job failed, or that no answer came within an hour; a button that comes back means the same for a draft or a fix. The run of the workflow in the Actions tab of this repository says why: the newest run of *Pager*, *Health* or *Template*, its failed step and the `::error::` in it. A run of *Check the set-up*, `gh workflow run setup.yml -R "$CONTROL"`, names each part of the set-up that is wrong at once. These are the failures that the code names, and their fixes:

| What you see | Why | The fix |
| --- | --- | --- |
| *Health* fails every day with *The variable PAGER_URL or the secret PAGER_CONTROL_SECRET isn't set* | The set-up isn't done | Set both, as in [Set it up](#set-it-up), and run *Health* by hand: its pass closes its issue |
| A 😢, or the button back, and no run of *Pager* in the Actions tab at all | Your GitHub App isn't installed on this repository, so the Worker can't send its event here | Add this repository to the installation of your app, as step 4 of the pager's set-up does |
| A 😢, or the button back, with *PAGER_LIMITS …* or *PAGER_MODEL …* as the reason, and an error in the job *Prepare the job* | The variable doesn't check out, so every job is held | Correct it as the error says, as the table of [Set it up](#set-it-up) describes it, or delete it: `gh variable delete PAGER_LIMITS -R "$CONTROL"` |
| A 😢, or the button back, with *Claude stopped: the run reached its budget* or *its turns* | The run took all that its kind of job may take, as [What it costs](#what-it-costs) says | Try it again, or raise the limit of that kind with `PAGER_LIMITS`, such as `gh variable set PAGER_LIMITS -R "$CONTROL" --body '{"fix": {"budget": "5.00"}}'` |
| The step of Claude in the job *Ask Claude* refuses the actor: *Workflow initiated by non-human actor* | `PAGER_APP` isn't the slug of your app, so the action takes your app for a bot that may not start Claude | Set `PAGER_APP` to the name in the address of your app, `github.com/apps/NAME`: `gh variable set PAGER_APP -R "$CONTROL" --body NAME` |
| The job *Ask Claude*, or a smoke test, fails in *Set up job* with *The action OWNER/NAME@… is not allowed in … because all actions must be from a repository owned by …, created by GitHub, or match the pattern: …* | The Actions policy of this repository misses an action that the job runs, such as one that `anthropics/claude-code-action` runs itself, which one of its releases may add | Run the second command of the Actions policy in [Set it up](#set-it-up) again with `-f "patterns_allowed[]=OWNER/NAME@*"` added, for the action that the message names: it sets the whole list, so keep the others. Then run the failed job again |
| The job *Ask Claude* warns that *the data of the job or its checkout didn't arrive*, and *Ask Claude again* runs after it | The checkout of the repository of the job failed, or the data of the job didn't arrive whole: its step *Get the data of the job* then says *didn't arrive whole* with the characters of each part, whose sha256 isn't that of *Prepare the job*, as when GitHub skips an output that it takes for a secret | Nothing, as a rule: Claude hadn't run, so *Pager* tries the job once more on a new machine, and the answer, the draft, the fix or the translation comes a few minutes later. Only when *Ask Claude again* fails in the same step, the pager says *the step of Claude failed*: press the button or write the text again; for a translation, *Re-run failed jobs* of the run in the Actions tab sends it still |
| A 😢, or the button back, with *the data of the job is too large to hand over to Claude* | The data of the job doesn't fit the outputs of *Prepare the job*, even with its older comments, its patches and its logs cut, as [How the data reaches Claude](#what-runs-here) says. The largest thread and the largest logs that the job reads fit, so this would take a thread or a log that the job doesn't cut | Open an issue here with the kind of the job and its size, never its log |
| A fix says *No pull request: the change is too large to hand over* | Claude's change, packed, takes more than the 300,000 characters that the outputs of *Ask Claude* hold for it, about 1 MB of a patch | Make that change yourself: a fix of that size is more than a pull request of the pager should hold |
| The job *Ask Claude* waits with *Waiting for a runner to pick up this job*, and after an hour the pager gives up | Your account has no egress-firewall runner, or GitHub renamed or ended it | Cancel the run and set `PAGER_AI_RUNNER` to `ubuntu-24.04`, with what [What you need](#what-you-need) says that it gives up |
| The job *Answer the pager* or *Health* fails with a 401 of `/control`: *PAGER_CONTROL_SECRET must equal CONTROL_SECRET of the Worker* | `PAGER_CONTROL_SECRET` here and `CONTROL_SECRET` of the Worker differ | Set both to the same text again, as step 3 of the pager's set-up does |
| A fix says *No pull request:* and GitHub's refusal, such as *Resource not accessible by personal access token* or *Not Found* | `PAGER_FIX_TOKEN` doesn't name the target repository, or lacks *Contents* or *Pull requests*; or, for a change of the CI that `PAGER_FIX_WORKFLOWS` allows, *Workflows* | Add the repository or the permission to the token in [your fine-grained tokens](https://github.com/settings/personal-access-tokens); an edit keeps its value, so the secret stays as it is. *PAGER_FIX_TOKEN isn't set* needs `gh secret set PAGER_FIX_TOKEN -R "$CONTROL"` |
| A run of *Template* fails, and its summary lists what waits or its error names `PAGER_FIX_TOKEN` | `PAGER_FIX_TOKEN` isn't set, doesn't name this repository or lacks *Workflows* | Give the token this repository, with *Contents*, *Pull requests* and *Workflows*, and run it again: `gh workflow run template.yml -R "$CONTROL"` |
| With `merge` on, the report of *Template* says that its pull request *waits for you* | A check of the pull request failed, its checks still ran after half an hour, someone else pushed onto `template-sync`, or GitHub refused the merge, such as for a conflict | Look at the pull request: fix what failed or run its checks again, then run *Template* again, which merges it once every check passed; or merge it yourself |

## What runs here

The pager's Worker sends a [repository dispatch](https://docs.github.com/rest/repos/repos#create-a-repository-dispatch-event) with a token of its GitHub App for this repository alone, and the workflow [Pager](.github/workflows/pager.yml) answers it:

| Event | Sent by | Claude | The answer in Telegram |
| --- | --- | --- | --- |
| `pager-draft` | ✍️ **Draft a reply**, and a discussion or a comment on one as it comes | Reads the issue with its comments, the pull request with its comments, reviews, checks and changes, or the discussion with its last comments and their replies, and the repository, and drafts a reply in your voice ([`pager/voice.md`](pager/voice.md)), in the language of the thread | The draft, with ✅ **Send** and ✏️ **Edit** |
| `pager-fix` | 🛠 **Start fix** | Reads why each job failed, in the attempt that failed, also for an issue of the bot-health bot, and fixes it in a checkout, or says why not: an outage of GitHub, a retry that runs already | A note with the pull request of the fix, or why there is none, with 🛠 **Start fix** again, in the topic of its thing; for an outage of GitHub, the proposal of 🔁 **Rerun** with a ✅ **Confirm** button |
| `pager-text` | A text to the bot | Reads the text, the message of the pager that it answers, the thing whose topic it came from, as [below](#a-text-about-a-thing), and the state of your repositories | An answer, and at most one proposed action with a ✅ **Confirm** button, or a reply to the person of the thing with ✅ **Send** and ✏️ **Edit** |
| `pager-translate` | The message of a release, when the pager speaks another language than English | Translates the notes of the release, with no tool at all: they come in its prompt | The message of the release, edited in place, with its notes in your language |

**Discussions:** a draft of a discussion carries `discussion: true` and, when the reply answers a comment, `comment`, the id of that comment in GitHub's GraphQL API. The job reads the discussion, its last 50 comments and the last 20 replies of each through GraphQL, which alone has discussions, and the comment that the reply answers as `answering` of `data/thread.json`, also when it is older than those. The pager's GitHub App posts the reply that you send, in the thread of that comment. A discussion or a comment that is gone fails the job, which brings ✍️ **Draft a reply** back.

**Comments and reviews:** a draft of an issue or a pull request whose thing a comment of someone else opened or changed carries `issueComment`, the id of that comment in GitHub's REST API, never with `discussion`. The job reads that comment as `answering` of `data/thread.json`, also when it is older than the last 50 comments, and goes on without it when it was deleted, since the reply goes below the issue or the pull request all the same. A review of a pull request comes as `review` instead, and a comment in its code, such as a reply in the thread of a review, as `reviewComment`, their ids in the REST API: `answering` then holds the review with its state, or the comment with its file, its line, the code before it and the first comment of its thread. Of every pull request, `pull` in `data/thread.json` holds whether it is a draft or has conflicts, the state of its checks with the names of those that fail, its last 50 reviews and the last 50 threads in its code, each with its last 20 comments and whether it is resolved. Should GitHub not give the reviews and the checks, `unread` there says why, and the draft goes on without them.

**How the data reaches Claude:** the job of Claude runs on GitHub's egress-firewall runner, which now and then doesn't reach the storage of the artifacts of its run for minutes, while the inputs and the outputs of a job travel with the job itself. So *Prepare the job* packs the folder of the data, a tar in gzip in base64, into four outputs of at most 100,000 characters, one variable of the environment each (Linux takes at most 131,072 bytes for one), with its sha256, and *Ask Claude* unpacks it into `data/` before Claude runs, through `env:` alone; the change of a fix comes back the same way in three outputs, and *Open the pull request of the fix* unpacks it ([`pager/pack.mjs`](pager/pack.mjs)). GitHub takes at most 1 MB of the outputs of a job, the size counted in UTF-16, so two bytes for each character of base64, and fails the job beyond it, *Job outputs exceed 1,048,576 bytes*: *Prepare the job* keeps all of its outputs within 768 KiB. Data that doesn't fit is cut, the largest part first, each cut halving it: the older comments of a thread, with their replies in a discussion, the older reviews and threads in the code and the patches of a pull request; the lines of the logs of a fix, read anew from each whole log so that its errors stay, and the texts of the issues of bots. `omitted` of `data/thread.json` says how many comments, reviews, threads and files Claude doesn't see, those that the job never read included. The largest issue that the job reads fits as it is; the largest pull request, the largest discussion and the largest logs of a fix fit once cut. The step *Get the data of the job* shows its pack in its log, since GitHub shows the environment of each step.

**Topics:** the pager gives each thing its own topic in the chat. A text that you write in the topic of a thing comes with that thing as `thing`: its `id`, `kind`, `repo` and `state`, the `number`, the `version` and the `path` of a failing workflow where it has them, its `links` to GitHub and `text`, its message as you see it, in Telegram's HTML. The job hands it to Claude as `data/item.json`, so a short question such as *why?* is about that thing, and the answer goes back into the topic. In the topic of a failing workflow, *run it again* brings the proposal of 🔁 **Rerun** with its ✅ **Confirm** button, *ignore it* that of ✖ **Ignore**, and *fix it* that of 🛠 **Start fix**, where the `thing` says with `fixes` that its pager takes it. A text in General that names a contribution, such as `paperless-sync#724`, comes with that thing as well. A `thing` that doesn't check out is left out, and the text is answered without it, as one that names none.

**The notes of a release:** the repositories write their notes in English. A pager in another language words their headings, such as *Features*, itself, and sends the rest to translate, once for each version of the notes: `item`, the release, `repo`, `number` and `version` of its pull request, `of`, the key of the notes, eight hexadecimal digits, `lines`, each line of the notes that is no heading without its scope, such as `deps: `, 1 to 15 lines of at most 300 characters, and `language`, never `en`. Claude gets the lines in its prompt, as a JSON array between two lines of a random word, which no note can hold, and no tool, so a note that tries to steer it has nothing to act with. Its answer is one line for each, and the job `answer` checks each against its English line, as the pager does: it must say something, fit into 450 characters, keep every reference such as `#12`, every code span between backticks, every name of code such as `anchore/syft`, `check.sh` or `v1.56.0`, and add no reference and no link, not even a host, a mention such as `@a_bot`, a command or an address that Telegram links by itself, and all of them together fit the message. Only a translation in which every line checks out goes to the pager, as `{"type": "translation", "item", "of", "lines"}`, and edits the message in place, which notifies no one; one line that fails may be the mark of a note that steered Claude, so nothing goes, the message keeps its English, and the run says why in a warning.

Under each answer the pager shows on one line what the run took: the model, the effort and every token, with the share of each model when more than one worked. Your text gets a 👀 when it comes here, a 👍 when its answer reaches the pager and a 😢 when none came to be. A run by hand from the Actions tab, *Pager* with a text, is a free text too, to try it.

**Language:** each event carries `language`, `LANGUAGE` of the pager's Worker: `en`, or `de`, and English when it has none; another value refuses the job. Claude answers you in it, in a free text and in the note of a fix, and the frame of an answer that didn't come to be follows it too, such as `❌ Keine Antwort: … Der Lauf: …`; the reason inside, the words of a check, stays as the check says it. A draft of a reply goes to someone else, so it keeps the language of its thread, and the title and the description of a fix's pull request are in English. A run by hand takes the language from its input `language`, English unless you choose German.

### A text about a thing

A text in the topic of a thing, such as *why?* or *what can I answer him?*, is about that thing. The pager names it with its links and sends no text of GitHub, so the job reads it there itself, with the read-only token of the workflow ([`pager/thing.mjs`](pager/thing.mjs)), as data:

- **An issue, a pull request or a discussion:** its text, its newest comments and the one that the message of the pager is about, and of a pull request its reviews, its checks and its files, as a draft reads them.
- **A release, or the pictures of a visual change:** the pull request, whose text is the notes of the release, with its checks and the names of its files.
- **What fails on `main`,** an alarm or a workflow: each run with its failed jobs and the part of their logs that says why, as a fix reads them.
- **An alert:** what the message of the pager says of it, since GitHub shows the alerts of a repository to nobody but its owner.
- **A vulnerability report:** nothing. It is under embargo, and this job never reads it.

The repository of the thing is checked out beside it, except for a vulnerability report. A private repository that the token doesn't reach leaves the answer without all this, and the answer says so.

**A text that asks for a reply gets one:** the answer brings it ready to post, in the language of the person and in your voice, and the pager shows it as a draft of the thing, also when the thing is done, with ✅ **Send** and ✏️ **Edit**. A pager from before that finds the reply in the text of the answer.

## Questions and reports of your agents

Your own agents, such as an orchestrator that works through the night on your PC with `gh` signed in as you, ask you through the pager instead of leaving a line in a report, take back a question that they no longer need, and send the report of a run. They send a repository dispatch here with that `gh`, and the workflow [Agents](.github/workflows/agents.yml) checks it and forwards it to `/control` of the Worker, signed, without Claude:

| Event | Client payload | Body for the pager | In Telegram |
| --- | --- | --- | --- |
| `pager-ask` | `id`, `question`, `options` | `{"type": "ask", "id", "question", "options"}` | A topic *🤔 Decision: …*, with one button per option |
| `pager-withdraw` | `id`, and `reason` if any | `{"type": "withdraw", "id", "reason"}` | The question loses its buttons, and its message says that the agent took it back, with the reason |
| `pager-report` | `text`, and `title` if any | `{"type": "report", "text", "title"}` | A topic *🧾 Run: …*, with the report |

Only an event that the owner of this repository sent goes on; one of the pager's GitHub App, which sends the jobs here, or of anyone else who may write here, fails the run. The owner is the one that GitHub names for this repository, which no variable changes, so your agents ask only through a control repository of your personal account: in a repository of an organization, which has no one person to trust, *Agents* refuses every event. The checks are those of the pager: an `id` of 1 to 64 letters, digits, dots, dashes and underscores, starting with a letter or a digit, which names the answer; a `question` of at most 1000 characters; two to four different `options` of at most 64 characters; a `title` of at most 100, and a `reason` of at most 500. The pager shows the first 3000 characters of a report, and a longer one goes on its way cut to 10,000, since GitHub refuses an event of 64 KB.

When you press an option, or write your own answer in the topic of the question, the pager's GitHub App saves it here as `answers/<id>.json` on the branch `pager-answers`, which its first answer makes without a parent and without the code of this repository, so no workflow runs on it. [`scripts/ask.mjs`](scripts/ask.mjs) does everything with the `gh` of its machine and needs no secret; it sends to the repository of its own checkout, by the address of its remote `origin`, or to the one that `PAGER_CONTROL_REPOSITORY` names:

```sh
node scripts/ask.mjs ask 2026-11-08-merge-order "Which release goes first?" "The library" "The app"
node scripts/ask.mjs wait 2026-11-08-merge-order --since 2026-11-08T07:00:00.000Z --timeout 3600 --every 30
node scripts/ask.mjs answer 2026-11-08-merge-order --since 2026-11-08T07:00:00.000Z
node scripts/ask.mjs withdraw 2026-11-08-merge-order --reason "No answer within the hour: the library went first."
node scripts/ask.mjs report --title "Night run" "Merged: 12 pull requests, 2 waiting for you."
some-command | node scripts/ask.mjs report -
```

`wait` and `answer` print the answer as JSON, with `id`, `question`, `options`, `choice` (the place of the option, from 0, or `null` for an answer in your own words), `answer` (the text of the option, or your words) and `answered` (the time of the press or of the text), and exit with 0; while there is none, they exit with 3. `ask` prints the time of its question, and `wait`, `answer` and `withdraw` with `--since` and that time ignore an answer that is older, that of an earlier question with the same id, with a minute of leeway for the clocks. `withdraw` takes back a question that the agent no longer needs, such as after its `wait` gave up; a question that has an answer already keeps it, and `withdraw` refuses, so that the agent reads it with `answer`. An id is used once: its answer stays on `pager-answers` for good, so `ask` refuses an id that has one already. A refusal of `gh` or of a check exits with 1, a wrong command line with 2. `wait` rides out a failure of `gh` that passes, such as a network error, an error of GitHub's servers or a rate limit: it says so once on the standard error, asks again after `--every` seconds, and exits with 3 at its timeout as ever, naming the last failure when no read came through. A failure that asking again would only repeat, such as a `gh` that isn't signed in, a 401, or a 403 that isn't a rate limit, ends it with 1 at once; `answer`, a single read, refuses every failure. The [contract](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/how-it-works.md#questions-and-reports-of-your-agents) of the pager has the rest.

## Four jobs on four machines

| Job | What it does | Its tokens |
| --- | --- | --- |
| `prepare` | Checks the event: its kind, an item id of the pager, a repository of the owner of this repository, entries that point into it. Holds the job, with its reason for the job `answer`, while `PAGER_PAUSED` is set, or once a job that starts by itself would pass `PAGER_DAILY_RUNS`, or while `PAGER_MODEL` or `PAGER_LIMITS` doesn't check out; otherwise hands on the limits of its kind with them laid over. Collects what Claude reads into a folder: the thread, why the failed jobs failed, the state of the repositories; the notes of a translation go into its prompt. Hands the folder on packed in its outputs, cut to fit them, and keeps it as the artifact `pager-input` for you to look at; hands the job on to the jobs after it | The workflow's token, read-only, which reads public repositories, the logs of their jobs and their discussions; the smoke test checks that it still does. With `actions: read` besides, it counts today's runs of *Pager* for `PAGER_DAILY_RUNS` |
| `ask` ([`ask.yml`](.github/workflows/ask.yml)) | Runs Claude Code on GitHub's egress-firewall runner, whose network reaches only the hosts of [`.github/egress-firewall.yaml`](.github/egress-firewall.yaml). `--restricted` and `--tools` leave Claude the tools that read files, and in a fix those that write them, in the checkout alone: it runs no command and reaches no network. `--permission-prompts none` refuses whatever would wait for a yes, so a fix runs in the mode `acceptEdits`, in which its edits of the checkout need none; Claude Code still refuses a write of its own settings, of git and of the configuration of a tool, such as `.npmrc` or `.husky/`, and the job `answer` warns of each refused write. A translation has no tool at all, and no checkout. It gets its data in its inputs and hands the change of a fix back in its outputs, never through the storage of the artifacts, and its transcript, the artifact `pager-transcript`, can't fail it. When the data of the job or its checkout doesn't arrive, each within a short limit of its own, the job `ask-again` runs the same job once more on a new machine, before Claude has run, so Claude runs once and the jobs after it take the outputs of the try that ran it | `CLAUDE_CODE_OAUTH_TOKEN` and the read-only token |
| `pull-request` | A fix with a change only: unpacks Claude's patch from the outputs of the try that ran Claude, checks its sha256, and applies it to a fresh checkout at the commit that Claude saw, makes what it wrote into the index one commit through the API, which GitHub signs, on a new branch, and opens a pull request that runs the checks and the review of the repository; when the commit or the pull request fails, also by an error of the network, it deletes the branch again, so that none stays without its pull request. It refuses a change of a workflow or an action of the CI unless `PAGER_FIX_WORKFLOWS` is `true` | `PAGER_FIX_TOKEN`, which never reaches the machine of Claude |
| `answer` | Checks Claude's answer against the schema and the allowlist again, and sends it to the pager, signed; when Claude or the job `prepare` failed, or someone cancelled the run, it says why at once. A translation goes only when every line keeps its English line, and otherwise nothing does | `PAGER_CONTROL_SECRET` |

## How the Worker and the control repository trust each other

- **The Worker to this repository:** only who may write here can send a repository dispatch. The Worker sends it with a token of its GitHub App for this repository alone, and the job of Claude runs only for the bot that `PAGER_APP` names; the events of your agents go on only when you sent them.
- **This repository to the Worker:** every answer is a `POST` to `/control` of the Worker, with the headers `X-Pager-Timestamp` (seconds since 1970) and `X-Pager-Signature`: `sha256=` and the HMAC-SHA256, under `PAGER_CONTROL_SECRET`, of the timestamp, a dot and the body. The Worker checks it against its `CONTROL_SECRET` in constant time and refuses a time more than five minutes off, so nobody without the secret can forge an answer or send one again later. An answer and the question of [Health](#the-health-of-the-pager) go again, three times at most and with a new signature each time, after a failure of the network or of the Worker and after a `408` or a `429`, which Cloudflare answers in front of the Worker when a request took too long or met its rate limit: the next try waits 2 and then 4 seconds, or as long as the header `Retry-After` asks, up to a minute. Every other refusal ends it at once; when all tries meet the rate limit, the run says so instead of blaming the secret. A request that only reads from GitHub goes again in the same way after a failure of the network or an error of GitHub's servers, and one that writes goes once; each request to either has a minute.

[How it works](https://github.com/Dennis-Otto/repo-pager/blob/main/docs/how-it-works.md#the-control-repository) of the pager is the contract; the bodies are:

| Body | When |
| --- | --- |
| `{"type": "draft", "item", "text"}` | A draft of a reply |
| `{"type": "note", "item", "text"}` | A fix with its pull request |
| `{"type": "note", "text", "message"}` | An answer to free text |
| `{"type": "note", "text", "message", "reply": {"item", "text"}}` | An answer to free text with a reply to the person of its thing, which the pager shows as a draft with ✅ Send; only to a pager whose event says `drafts` |
| `{"type": "proposal", "text", "action", "target": {"kind", "repo", "number"}, "message"}` | An answer to free text that proposes one action of the allowlist. The `target` has a `number` for a contribution alone, and the `path` of its file in place of it for a failing workflow |
| `{"type": "failed", "text", "message"}` | Free text whose answer didn't come to be |
| `{"type": "failed", "text"}` | The problems that the daily check *Health* found while the pager answered it and Telegram takes its bot, in the main view of the chat |
| `{"type": "failed", "item", "text"}` | A draft or fix that didn't come to be: the pager brings its button back |
| `{"type": "failed", "item", "text", "action": "rerun"}` | A fix of an alarm that found an outage of GitHub or of a download and changed nothing: the pager brings its buttons back and proposes 🔁 Rerun in its topic, with one ✅ Confirm button |
| `{"type": "ask", "id", "question", "options"}` | A question of one of your agents, which [Agents](.github/workflows/agents.yml) forwards |
| `{"type": "withdraw", "id", "reason"}` | The end of a question that its agent no longer needs; the pager answers 409 for an answered question and 404 for one that it doesn't know, which the run logs without failing |
| `{"type": "report", "text", "title"}` | The report of a run of an agent, or of the workflow *Template*, which the pager shows in a topic of its own |
| `{"type": "translation", "item", "of", "lines"}` | The notes of a release in the language of the pager, one line for each line that it sent; the pager answers 409 for notes that changed since, which the run logs without failing, and 422 for lines that don't fit them, which fails it |
| `{"type": "health"}` | The daily check *Health*, below |

`message` is the id of your text, from the event, and the pager turns its 👀 into 👍, or into 😢 for a failure. Each body may carry `"usage": {"turns", "seconds", "effort", "models": [{"model", "tokens"}]}`: the turns, the time and each model with every token that it read and wrote, the most first.

**Why the answer goes to the Worker and not to Telegram itself:** the token of the bot stays in Cloudflare alone, and this repository holds no secret that can write to the chat or act on GitHub in the pager's name. The Worker keeps the state of each thing, so a draft lands in the message of its contribution with the version that ✅ **Send** posts, a failed job brings its button back, and a proposal gets a button only while its thing still offers that action. A leaked `PAGER_CONTROL_SECRET` can only show text with buttons of the allowlist; it can't press one.

## The health of the pager

The pager writes only when something needs you, so a quiet day looks the same whether all is well or the pager is dead. The workflow [Health](.github/workflows/health.yml) runs once a day, though GitHub may start a scheduled run hours late, and by hand from the Actions tab, and asks the pager's Worker, signed with `PAGER_CONTROL_SECRET` as every answer, for its health. The run fails, with one `::error::` per problem that names it and how to fix it, when the pager doesn't answer after three tries or refuses the signature, the one refusal that names `PAGER_CONTROL_SECRET`; its schedule last ran to its end more than an hour ago, or never; Telegram refuses the bot, no webhook is set, or the webhook reported an error in the last day; GitHub refuses the pager's app; or a token expires within a week, or GitHub refuses it: `CLAUDE_CODE_OAUTH_TOKEN`, the Worker's `GITHUB_USER_TOKEN` or `PAGER_FIX_TOKEN`.

A failed run reaches you in three ways, so that one broken part can't silence it:

- **An issue of this repository,** *The health check of the pager fails*, which the job `issue` opens with `GITHUB_TOKEN` and the problems of the run, and which names the owner of this repository, so that GitHub notifies you of it and of every comment; a repository of an organization has no person to name, so there, watch the repository's issues to hear of it. Each further failed run adds a comment with its problems, and the next run that passes closes it with a last comment. It needs neither the Worker nor Telegram, nor GitHub's mails of Actions, which you may well have turned off since the pager reports red runs; and it stays as the record of when the pager broke and when it was well again. A run that broke before the check could name a problem still opens it and points to its log. Keep the issues of this repository turned on, as a new repository has them; the pager leaves an issue of a bot alone, so the issue makes no message of its own in the chat.
- **The chat:** when the pager answered and Telegram takes its bot, but something else is wrong, such as a token that expires within a week or a webhook that failed, the job sends the problems to `/control` as `{"type": "failed", "text"}`, and the pager says them in its main view. When that doesn't arrive, the run warns; the issue is there all the same.
- **GitHub's own notification** of a failed run of a schedule, by mail and on github.com, when you have it on.

The job also asks GitHub with `PAGER_FIX_TOKEN` for `GET /rate_limit`, which counts against no limit, reads the day on which the token expires from the header `github-authentication-token-expiration`, and sends it as `tokens.fix`, so the pager reminds three weeks before it. No token goes into the log or the summary, and no Claude runs.

## The changes of the template

This template is the one source of the code of every control repository, so a fix or a new feature reaches yours without a copy by hand. [`.github/template.json`](.github/template.json) names the template, the commit of it that your repository took last, and `own`, the files of your own:

```json
{
  "template": "Dennis-Otto/repo-pager-control-template",
  "commit": "",
  "own": [
    ".github/dependabot.yml",
    "README.md",
    "pager/voice.md",
    "CONTRIBUTING.md",
    ".github/ISSUE_TEMPLATE/",
    ".github/pull_request_template.md",
    ".github/social-preview.html",
    ".github/social-preview.png",
    "scripts/social-preview.sh"
  ]
}
```

Add `"merge": true` to have the workflow merge its own pull request once its checks pass; without it, you merge it.

The workflow [Template](.github/workflows/template.yml) runs every Monday, at an hour that GitHub may delay as it does for *Health*, and by hand from the Actions tab. It compares the files of your default branch with those of the template's newest commit, and brings each file that differs, and deletes each that the template deleted since the commit taken last, or, before the first, since the commit that your repository was made from, as one pull request of the branch `template-sync`, titled *chore: take the template up to …*. Its description names what changed in the template since then, each change by its title with a link to its commit, the newest first, and lists the files. Its one commit comes through the API, which GitHub signs, with `PAGER_FIX_TOKEN`, since only a token with *Workflows* may change a workflow; the pull request runs the tests of your repository, and you merge it, or, with `merge`, the workflow does. A newer change of the template comes onto the same branch and pull request, which stays open: its commit comes to be on the branch `template-sync-next`, on your default branch, and `template-sync` moves to it in one step, after which `template-sync-next` goes again; should someone have closed the pull request meanwhile, the run opens it again, or a new one when GitHub won't. The pager gets a report, *🧾 Run: Template …*, with the link, in the language of `PAGER_LANGUAGE`.

- **Your files stay yours:** each path of `own`, or each folder with a slash at its end, the `own` of the template, and every file that the template never had, such as a workflow of your own. The template names `.github/dependabot.yml`, `README.md` and `pager/voice.md`, and the files for its own contributors, `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/` and `.github/pull_request_template.md`, and those of its social preview; add a file that you change on purpose.
- **Everything else is the template's:** a file of the template that your repository changed goes back to the template's with the next pull request, which shows it in its diff. Propose a change that every control repository needs to the template, or keep the file apart in `own`.
- **Without `PAGER_FIX_TOKEN`,** or when GitHub refuses it, the run fails and lists what waits in its summary, so that GitHub tells you; give the token this repository too.
- **It merges by itself with `"merge": true`,** which is off unless you add it to `.github/template.json`: after it opened or updated the pull request, the same run looks at its checks once a minute, for up to half an hour, past a look that GitHub or the network fails, and merges it with a squash, with `PAGER_FIX_TOKEN`, once every workflow run and every check run of its commit ended in success, or was skipped or neutral, a workflow of your own included. It merges only while the head of the pull request is still the commit that the run made, which GitHub checks once more as it merges, so a commit that someone else pushed onto `template-sync` leaves the merge to you. The pager then gets one report: what was merged, or which check failed, that the checks still ran after half an hour, that the head moved, or GitHub's reason for a refused merge, and the pull request waits for you. A later run of *Template* merges a waiting pull request once its checks have passed, such as after you ran a failed one again, and stays quiet while they haven't. A private repository on GitHub Free has no rulesets that could require the checks, so the run itself reads them before it merges; it reads them with the token of the workflow, which gets *actions*, *checks* and *pull-requests* read for it, and the wait counts towards the minutes of Actions. Turn it on only when you trust the template's `main` as far as [Safety](#safety) says.

## Safety

- **Data is never an instruction:** issues, comments, logs and the text of the messages are files in `data/` that Claude reads, and the notes of a release are a block of its prompt between two lines of a random word; [`pager/rules.md`](pager/rules.md), its system prompt, says so, and the task says what the files and the block are. The rules are the template's, so that a better rule reaches every control repository.
- **Claude only proposes.** Its answer is JSON of a schema, checked twice: by Claude Code and by the job `answer` against the same allowlist as the pager's buttons. ✅ **Send** and ✏️ **Edit** can't be proposed; they stay with the message of the draft, which shows the text they post. Nothing is posted in your name without your press.
- **Start fix** is the one job that writes to your other repositories: a branch and a pull request, never a merge, through the rules of the target repository. The pull request comes from a branch of the target repository, so its checks run Claude's change with the secrets of that repository before you have read it, and Claude wrote it after reading logs and files that other people can write into. So a fix changes no workflow or action of the CI, a file under `.github/workflows/` or `.github/actions/` or an `action.yml`: [`pager/rules.md`](pager/rules.md) and the task tell Claude, and the job `pull-request` refuses such a change, which the pager shows. `PAGER_FIX_WORKFLOWS` set to `true` allows it, for an owner who wants fixes of the CI and reads them as such. A script that a workflow runs, such as a test, is still part of a fix, and so is the code that a local action outside `.github/actions/` runs, such as the `index.js` beside a `tools/lint/action.yml`: a repository whose checks give a secret to its scripts in a pull request takes that into its review.
- **Pinned and few:** every action is pinned to a commit; besides GitHub's own, only `anthropics/claude-code-action` runs, with the `oven-sh/setup-bun` that its `action.yml` runs itself. The Actions policy of the template, selected actions with required SHA pinning, has GitHub refuse anything else, as that of your copy does after [Set it up](#set-it-up), and [`test/workflows.test.mjs`](test/workflows.test.mjs) fails on such an action before it reaches `main`, and on a list of the README that isn't `ALLOWED` of [`pager/actions.mjs`](pager/actions.mjs). Since GitHub checks also the actions that an allowed action runs, the workflow *Tests* reads them, at the commit that the workflows pin, and fails on one that the list misses or that isn't pinned to a commit. Harden-Runner would block hosts only with a paid plan in a private repository, so the firewall runner does that. The tests run actionlint and zizmor from images pinned by their digest. Every pin is in a place that Dependabot reads and keeps current with a pull request: the actions in the workflows; Biome in `package.json` and Claude Code of *Check the Claude token* in `tools/claude-code/`, each with a `package-lock.json` whose hashes `npm ci` checks; and the images of actionlint, zizmor and mermaid-cli in the `FROM` of a Dockerfile each in [`tools/`](tools/), which the workflow *Tests* and `scripts/diagrams.sh` read. [`test/pins.test.mjs`](test/pins.test.mjs) fails on a version that a workflow or a script pins anywhere else, and on a pin of npm or Docker below `.github/`: GitHub refuses a pull request of Dependabot that changes a file there from any ecosystem but that of the actions ([dependabot/dependabot-core#15237](https://github.com/dependabot/dependabot-core/issues/15237)), so those pins would never move. A copy that keeps a `dependabot.yml` of its own names `/tools/claude-code` and `/tools` in it, not the folders below `.github/tools/` that the template used before.
- **You trust the template's `main` as an automatic update:** the pull request of the workflow *Template* comes from a branch of your repository, so its checks run the template's new workflows and scripts with your repository's secrets, `CLAUDE_CODE_OAUTH_TOKEN`, `PAGER_CONTROL_SECRET` and `PAGER_FIX_TOKEN` among them, before you have read it. Merging it is your review of what stays; the checks have run by then. With `merge` on, you leave that review to the checks, and a change of the template reaches your `main` without your eyes, the new workflows included; it stays off unless you turn it on. A copy that won't trust the template that far turns the workflow *Template* off and takes its changes by hand.
- **No ruleset holds `main` of a private copy on GitHub Free:** GitHub gives a private repository rulesets and branch protection only with a paid plan, and on GitHub Free its API refuses a ruleset with a 403, *Upgrade to GitHub Pro or make this repository public*. So nothing there requires a pull request or a check that passed before `main` changes: whoever may write to your copy, and `PAGER_FIX_TOKEN`, which may write to it for the workflow *Template*, can push to `main` directly, and the merge button merges a pull request whose checks failed as readily as one whose checks passed. Look at the checks of the pull request of *Template* before you merge it (with `merge` on, the run reads them itself and merges only when every one passed), and keep `PAGER_FIX_TOKEN` to the repositories and the permissions of [Set it up](#set-it-up), never a token for all your repositories. With GitHub Pro, or in an organization with a paid plan, give your copy the ruleset of the template: squash merges only, through a pull request whose check *Tests, lint and workflows* passed, signed commits, and no force push and no deletion of `main`:

  ```sh
  gh api -X POST "repos/$CONTROL/rulesets" --input - <<'EOF'
  {"name": "main", "target": "branch", "enforcement": "active",
   "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
   "rules": [{"type": "deletion"}, {"type": "non_fast_forward"}, {"type": "required_signatures"},
    {"type": "pull_request", "parameters": {"allowed_merge_methods": ["squash"],
     "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": false,
     "require_code_owner_review": false, "require_last_push_approval": false,
     "required_review_thread_resolution": false}},
    {"type": "required_status_checks", "parameters": {"strict_required_status_checks_policy": false,
     "required_status_checks": [{"context": "Tests, lint and workflows"}]}}]}
  EOF
  ```

  The workflows keep working under it: the pull request of *Template* is squashed, its commit and its squash are signed by GitHub, and the answers of your agents go to the branch `pager-answers`, which the ruleset doesn't hold.
- **Least permissions:** every workflow starts with `permissions: {}`, and each job gets `contents: read` at most, which [`test/workflows.test.mjs`](test/workflows.test.mjs) checks. There are four exceptions. The job `prepare` of [Pager](.github/workflows/pager.yml) gets `actions: read` besides, to count today's runs of its own workflow for `PAGER_DAILY_RUNS`; it writes nothing. The jobs of [Health](.github/workflows/health.yml) get `issues: write` besides, for the one issue of a failed check, and only their steps that keep that issue get the token: the step that holds `PAGER_CONTROL_SECRET` and `PAGER_FIX_TOKEN` gets none. The job of [Dependabot](.github/workflows/dependabot.yml) runs in the template alone and never in your copy, and gets `contents: write` and `pull-requests: write`, to turn on auto-merge for the pull request that Dependabot opened. The job of [Template](.github/workflows/template.yml) gets `actions: read`, `checks: read` and `pull-requests: read` besides, to read the checks of its own pull request for `merge`; it writes with `PAGER_FIX_TOKEN` alone.

[SECURITY.md](SECURITY.md) says how to report a vulnerability.

## What it costs

Each job is a run of Claude Code with your subscription and counts against the same weekly limit as your other work; each kind runs with the model and the effort of `LIMITS` in [`pager/core.mjs`](pager/core.mjs), and stops at its budget in dollars of the API, the measure that Claude Code has, and at its turns, where it has any. These fit a plan with Opus; with a smaller plan, or to spare the limit, change them in your copy with `PAGER_LIMITS`, such as drafts on Sonnet and a lower budget for a fix, without a change of `pager/core.mjs`, which stays the template's and keeps its fixes. The footer of each answer names the model and the effort that the run had:

| Job | Model | Effort | Tools of Claude | Turns | Budget |
| --- | --- | --- | --- | --- | --- |
| Free text | Sonnet 5.5 | high | Read, Grep, Glob | 20 | 1.00 |
| Draft | Opus 5.5 | high | Read, Grep, Glob | 16 | 1.00 |
| Fix | Opus 5.5 | extra high (`xhigh`) | Read, Grep, Glob, Edit, Write | no limit | 3.00 |
| Translation | Sonnet 5.5 | medium | none | no limit | 0.30 |

A free text reads what the job prepared, in the topic of a thing its thread or its logs and the repository too, and answers in a few lines, so Sonnet does it well and spares the limit. A draft speaks for you to someone else, and a fix changes code that becomes a pull request: both take Opus, a fix at the deeper effort. The budget is what caps a run; the turns only stop a loop, so a fix, which reads the logs, the code and the tests of a change, runs without `--max-turns`: its budget and the 30 minutes of its job cap it. A translation turns a few lines into another language, which Sonnet does well at medium effort; with no tool, its only turns are the tries of its schema, so it has no limit of turns either.

**What bounds the runs:** the budget caps each run, not how many come. Two kinds start without a press of yours: every discussion of someone else in a repository that the pager watches, and every comment on one, gets its draft with Opus at once, and every release a translation while the pager speaks another language than English. On a busy repository, a wave of discussions could spend much of your week. `PAGER_DAILY_RUNS` caps those runs a day, and `PAGER_PAUSED` holds every job until you delete it; both are variables of this repository, in [Set it up](#set-it-up), and a held job tells the pager at once, so no button waits for the hour after which the pager gives up on a job.

**What a fix reads:** for each job that failed, the part of its log that says why, 400 lines at most: each step with an `##[error]` gets its share first, its last error and its command, then its first 20 errors and the lines before them. When the logs don't fit the outputs of *Prepare the job*, each keeps half its lines, then a quarter, read anew from the whole log. A job that GitHub stopped at its time limit counts as failed when no other did, though GitHub calls it cancelled: its log ends where it hung. A run counts by the attempt that failed, and the newest attempt goes along with its state, so the answer says *already being retried* or *passed on retry* instead of guessing. When the logs show an outage of GitHub or of a download, Claude changes nothing and the pager offers 🔁 **Rerun** with a ✅ **Confirm** button, which runs the failed jobs again without another run of Claude.

The minutes of Actions of a private repository count against the free minutes of your account, 2,000 a month on GitHub Free: a job takes about two to four minutes on four runners. The daily check *Health* takes about a minute a day, some 30 a month, and one more on a day that fails, and the weekly *Template* about a minute a week; with `merge`, a run that brings a change waits for its checks, mostly a few minutes, at most half an hour.

## Development

- `npm test` runs the tests of [`pager/`](pager/) with every line, branch and function covered, with the clock of Node ten years ahead, so that a test that reads the real clock fails at once and not on the day that its fixture names; `npm ci` then `npm run lint` checks the code with Biome, the one dependency of development. Node 24; the scripts of `pager/` need no dependency. Every control repository runs the same tests, which its workflow *Template* brings without the files of `own`, so `npm test` also makes such a copy in a temporary folder, once without those files and once with those that a copy may keep, and runs them there: a test that reads a file of the template alone, such as the social preview, fails here before it reaches a copy.
- The workflow [Tests](.github/workflows/test.yml) runs both, the check of the diagrams below, actionlint and zizmor, and `node pager/job.mjs actions`, which reads the `action.yml` of each allowed action at the commit that the workflows pin, with the token of the workflow, and fails on an action that it runs and that the list of the Actions policy misses; [Smoke test](.github/workflows/smoke.yml) runs the job of Claude for one word in a pull request that changes it, [Smoke test of a translation](.github/workflows/smoke-translate.yml) translates one line and checks that Claude Code had no tool for it, and [Smoke test of a fix](.github/workflows/smoke-fix.yml) has Claude add a line to a workflow and to the README of a checkout of this repository, with the tools and the mode of a fix, and checks the change, which it never commits: a new version of Claude Code or of its action that refuses such a write fails there, not in your next fix. Before it asks Claude, the smoke test reads a job log and the discussions of [Dennis-Otto/repo-pager](https://github.com/Dennis-Otto/repo-pager), or of the repository that `PAGER_SMOKE_REPOSITORY` names, with the workflow's token, as `prepare` reads those of your repositories: the pager's own public repository, which every control repository reaches, whatever its owner's repositories are called.
- `bash scripts/diagrams.sh` draws [`docs/diagrams/`](docs/diagrams/) as the pictures in `docs/images/diagrams/`, with Docker. `npm run diagrams`, which *Tests* runs too, checks them without Docker: it fails on a `mermaid` block in the Markdown, on a picture without its source and on a source that a page shows without both pictures. `npm test` compares the words of each source with those of its pictures, and fails on a picture that is older; neither sees a change of an arrow or a color alone, so draw the pictures anew after every change of a source.
- `bash scripts/social-preview.sh` photographs [`.github/social-preview.html`](.github/social-preview.html), the diagram above with the name of the template, as `.github/social-preview.png`, 1280 × 640 pixels, with Google Chrome or Chromium, or the one that `CHROME` names. GitHub keeps the social preview apart from the files: after a change of the page or of the diagram, run it and upload the picture under *Settings → General → Social preview*, so that a link to the template shows it instead of the card that GitHub draws.
- A change that every control repository needs is a pull request here, as [CONTRIBUTING.md](CONTRIBUTING.md) says: how to test it, how to commit it, signed and signed off with a Conventional title, and why the runs of Claude are tested in a copy, never here; the workflow *Template* of each control repository brings it there. The issue forms ask for a bug or a proposal and warn never to paste the log of a run of a private copy.
- **A pull request of Dependabot merges by itself:** the workflow [Dependabot](.github/workflows/dependabot.yml) turns on its auto-merge with a squash, and the ruleset of `main` holds the merge until the required check *Tests, lint and workflows* passes, so a new pin reaches the control repositories in the next pull request of their workflow *Template*, without waiting for the maintainer. It runs only where GitHub marks the repository as a template, so never in a copy; while the setting *Allow auto-merge* is off, it warns and the pull request waits for a person. Since the workflow's own token turns on the merge, its squash commit starts no run of *Tests* on `main`, and the required check doesn't ask for a branch that is up to date: the next pull request and the pull request of the workflow *Template* in each control repository test the combined result.
- **The settings of the template** are these, as in the other public repositories of the pager; GitHub keeps them apart from the files, so these are the commands that set them, also after a change by hand:

  ```sh
  REPO=Dennis-Otto/repo-pager-control-template
  gh api -X PATCH "repos/$REPO" \
    -F allow_auto_merge=true -F web_commit_signoff_required=true \
    -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=PR_BODY \
    -F has_projects=false -f homepage=https://dennis-otto.github.io/repo-pager/setup.html
  gh api -X PUT "repos/$REPO/topics" \
    -f "names[]=repo-pager" -f "names[]=telegram-bot" -f "names[]=claude-code" \
    -f "names[]=github-actions" -f "names[]=template" -f "names[]=self-hosted"
  gh api -X PUT "repos/$REPO/actions/permissions" \
    -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
  gh api -X PUT "repos/$REPO/actions/permissions/selected-actions" \
    -F github_owned_allowed=true -F verified_allowed=false \
    -f "patterns_allowed[]=anthropics/claude-code-action@*" \
    -f "patterns_allowed[]=oven-sh/setup-bun@*"
  ```

  *Allow auto-merge* lets Dependabot's pull requests merge; the Actions policy has GitHub enforce the pins and the few actions of [Safety](#safety); a commit made on the web carries a sign-off; the squash commit of a pull request takes its title and description, also when it has one commit; and the repository has no empty Projects tab, but topics and the guide of the pager as its homepage, so that it can be found.

## License

[AGPL-3.0-or-later](LICENSE), since 2026-11-29. What a copy took from the template before that day stays under the MIT license that it came with.
