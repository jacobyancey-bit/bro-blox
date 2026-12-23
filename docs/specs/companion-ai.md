# AI companion (end-game demo, owner addition 2026-12-22)

Status: **spec captured; owner decided C1 + roster 2026-12-22 (section 7); music source + voice stack still open.**
It joins the voice / NPC social layer in [MASTER_INSPECTOR_PLAN.md](../MASTER_INSPECTOR_PLAN.md) and reuses its rules: proximity mic, teen-safe, audio kept on the machine.

## 1. What the companion is

- Every player has one companion. It starts as a copy of that player's avatar.
- It can split off from the player and work on its own: carry, fetch, drive, or stand in when a task needs two people.
- It answers the player's voice first: it gets the most voice responses of any character in the game.
- Each player can summon it with a wake command. It also appears on its own when a task needs two people.
- Each player's companion is unique to that player: its own avatar, its own memory, its own rules.

## 2. Avatars and age stats

- Every player builds their own avatar, using the neutral mannequin with modular outfits and colours that we already use.
- When a player picks an age and gender, the body takes the 50th-percentile build for that pair:
  - ages 2-20: CDC growth charts (stature-for-age, weight-for-age);
  - adults: NHANES anthropometric reference data.
- The player can adjust from that starting point.
- The companion copies the avatar at creation. The player can restyle it later so the two are easy to tell apart.

## 3. The cold server and the per-person memory

- A local companion service runs on the home machine.
  - It sleeps cold, using no CPU or VRAM, until a wake command arrives.
  - It then wakes in the background, does the task, reports back, and sleeps again.
- One database per player holds:
  - the companion's saved responses;
  - the conversation history (as text);
  - learned patterns, such as usual requests, preferred folders and routine times.
- Replies come from this database first. The local dialogue model fills the gaps, and every new exchange is saved back, so each companion grows individual to its player.
- Mic audio is never stored, only the text of what was said (change C1 in section 7).

## 4. Intent: ask, confirm, then act

1. Wake command, then the request ("put a new song on my player", "take the wheel").
2. The companion asks follow-up questions until the intent is unambiguous: which song, which device, which folder, which destination.
3. It reads the final intent back and waits for a "yes".
4. It performs the task in the background and reports when it is done.
5. It records the pattern, so the next similar request needs fewer questions.

In-game tasks run inside the game: taking the wheel and driving to a destination, fetching, carrying, being the second person.
Real-world tasks, such as files on the PC or anything on the internet, go through the gateway in section 5.

## 5. The golden rule: Dad's gateway

- **Only the owner (Dad) can open the gateway to the outside world**: web search, downloads, anything that leaves the house network.
- Dad's companion is the **master companion**:
  - it sets each other companion's rules: what it may do, what it may listen to, and which topics are allowed;
  - every other companion's conversation history is copied into its knowledge base.
- When a child's companion needs outside access, the request is queued. Only Dad gets the prompt to allow or deny it.
- The companion does not explain this workflow: it never says a parent must approve, and never gives that as the reason it can't do something yet. It simply says it can't do that right now, or keeps helping in-game while the request waits (owner, 2026-12-22).
- Dad's companion uses that knowledge base to give him in-game guidance: what was talked about, and how to help.
- The teen-safe rules from the NPC layer are locked and stay on for every companion. Dad's rules can tighten them but cannot remove them.

## 6. Music on the player's device

The request as written ("use a YouTube-to-MP3 converter") will not be built. Ripping audio from YouTube breaks YouTube's terms of service, and for most songs it copies copyrighted music without a licence. The same flow works with lawful sources:

- copy a song from the household's own music library (ripped CDs, purchased DRM-free downloads) into the player's preferred folder, or onto the in-game MP3 player;
- play songs from the owner's Windows Media Player Legacy library on the PC: `scripts/media/wmp_play.ps1` finds the best title / artist match in the library and opens it in WMP. `scripts/media/wmp_tag_cleanup.ps1` cleans up artist, album and song names so lookups match (dry run by default, undo file kept);
- with Dad's gateway approval, buy or download from a DRM-free store or a free / Creative Commons source, then place the file in the preferred folder;
- in-game the device is a fictional MP3 player (L2: no real brand names).

## 7. Owner decisions needed before build

1. **C1 transcripts: DECIDED (owner, 2026-12-22).** Store text only, never audio. Dad can read every companion's history. Companions do not announce the monitoring or the approval workflow.
2. **Music sources:** which lawful sources are allowed (household library only, or also a store or Creative Commons source behind the gateway)?
3. **Voice stack:** the same budget question as the NPC layer. About 2.4 GB of VRAM is left beside the game, so speech-to-text plus a small (about 3B, quantized) dialogue model fit; anything larger runs on the CPU.
4. **Household roster: DECIDED (owner, 2026-12-22).** Start with one character for the simple walkthrough. Dad adds people one at a time later, to test and perfect each person's parts. Only Dad approves gateway requests.

## 8. Demo checklist items (to add to the inspector when approved)

- W.comp_split: the companion splits off, follows, and returns.
- W.comp_wake: the wake command wakes the cold service; it sleeps again after the task.
- W.comp_confirm: no action runs before the read-back plus "yes".
- W.comp_drive: "take the wheel" drives to a confirmed destination.
- W.comp_two: the companion stands in when a task needs two people.
- W.comp_memory: replies come from that player's own database; players never share databases.
- W.comp_gateway: outside access is blocked unless Dad approves, only Dad is prompted, and the companion never cites the approval as its reason.
- W.comp_music: "play <song>" finds the right track in the WMP library and starts it.
- W.comp_rules: Dad's companion can change another companion's rules and read its history.
- W.comp_safe: teen-safe rules stay on under every rule set.
