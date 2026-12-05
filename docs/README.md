# Graveyard Shift

Graveyard Shift is a multiplayer social-deduction game built into Covey.Town.
Crewmates complete tasks and identify Impostors, while Impostors eliminate
Crewmates and avoid being discovered. Matches support 4 to 10 players.

---

# How to Play

## Entering a Match

1. Open Covey.Town.
2. Find a Graveyard Shift arcade machine.
3. Approach it and press **Space** to enter.
4. Join the lobby and wait for other players.
5. Once at least four players have joined, the host can start the game.

## Roles

- **Crewmates:** Complete assigned tasks, report bodies, and identify Impostors.
- **Impostors:** Eliminate Crewmates, sabotage ship systems, and use fake tasks to
  avoid suspicion. Fake tasks do not count toward the crew's progress.
- **Ghosts:** Eliminated players. Ghosts are hidden from living players but can see
  everyone. They cannot chat with living players outside meetings.
- **Voters:** Not a separate role. Every living player takes part in meetings,
  discusses suspicious behavior, and votes for a suspected Impostor or skips.

## Tasks

Crewmates complete tasks throughout the ship, including puzzles, wiring, and data
transfers. Some tasks require visiting several rooms or completing stations in a
specific order. Your task list shows your assignments, and a shared progress bar
shows the whole crew's progress.

## Meetings and Voting

A meeting starts when a player reports a body or calls an emergency meeting.
Everyone is brought to the cafeteria, and then:

1. Players share information and discuss suspicious behavior.
2. During the voting period, each player votes for a suspected Impostor or skips.
3. Votes are counted when voting ends. The player with the most votes is ejected;
   ties and skips eject no one.

## Sabotage

Impostors press **G** to open the sabotage menu and choose a sabotage (keys 1 to 4).
Only one sabotage runs at a time, and all Impostors share one cooldown.

- **O2:** Enter the same 5-digit code at both keypads (O2 and Admin).
  A 30-second countdown begins; if it expires, Impostors win.
- **Reactor:** Two players hold both hand scanners at the same time.
  A 30-second countdown begins; if it expires, Impostors win.
- **Lights:** Flip every switch at the Electrical panel.
  Living Crewmates see only a small circle around themselves.
- **Comms:** Slide the radio dial in Communications until the signal is clean.
  The task list and task bar are hidden.

O2 and Reactor block emergency meetings; reporting a body ends them. Any living
player, Impostors included, can fix a sabotage.

## Winning Conditions

- **Crewmates win** by completing all tasks or ejecting all Impostors.
- **Impostors win** when living Impostors equal or outnumber living Crewmates, or
  when an O2 or Reactor sabotage is not fixed before its timer runs out.
- If every player on one team disconnects, the other team wins.

The game announces the winner and reveals every player's role when the match ends.

## Winning with Information

Pay attention to player movements, task activity, and suspicious behavior. Share
observations during meetings and use evidence to make informed decisions.
Impostors should use deception and sabotage strategically to avoid detection.

---

# How to Deploy

## Prerequisites

- Node.js 18.x and npm 9.x
- An Agora project (App ID and App Certificate) for voice and video.
  Credentials will be provided with the submission.

## Setup from the Release

1. Download the release `.zip` from the repository's Releases page and unzip it.
2. Open a terminal in the unzipped folder. It contains two parts: `townService`
   (backend) and `frontend`. Install and run each one separately.

## Environment Variables

Backend, in `townService/.env`:

```env
AGORA_APP_ID=your_agora_app_id
AGORA_APP_CERTIFICATE=your_agora_app_certificate
```

Frontend, in `frontend/.env`:

```env
NEXT_PUBLIC_TOWNS_SERVICE_URL=http://localhost:8081
```

Never commit `.env` files or put the Agora certificate in frontend configuration.

## Install

From the project root:

```bash
npm install
```

This installs the backend and shared packages. Then install the frontend:

```bash
cd frontend
npm install
```

## Run the Backend

Start the backend first, in its own terminal:

```bash
cd townService
npm start
```

It listens on port 8081.

## Run the Frontend

In a second terminal:

```bash
cd frontend
npm start
```

Open http://localhost:3000. To test with several players on one machine, open the
page in multiple browser windows.

## Live Deployment

The team's live deployment runs both `townService` (backend) and `frontend` on
an AWS EC2 instance. Cloudflare Quick Tunnels provide HTTPS access, which is
required for browser microphone, camera, and WebRTC functionality.

Quick Tunnel URLs are generated dynamically whenever the EC2 instance starts,
so the deployment does not have permanent public URLs.

The frontend uses `NEXT_PUBLIC_TOWNS_SERVICE_URL` to connect to the backend.
When deploying, this variable must point to the current public backend tunnel
URL.

## Audio

Voice and video use Agora.