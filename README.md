# Covey.Town

Covey.Town provides a virtual meeting space where different groups of people can have simultaneous video calls, allowing participants to drift between different conversations, just like in real life.
Covey.Town was built for Northeastern's [Spring 2021 software engineering course](https://neu-se.github.io/CS4530-CS5500-Spring-2021/), and is designed to be reused across semesters.
You can view our reference deployment of the app at [app.covey.town](https://app.covey.town/), and our project showcase ([Fall 2022](https://neu-se.github.io/CS4530-Fall-2022/assignments/project-showcase), [Spring 2022](https://neu-se.github.io/CS4530-Spring-2022/assignments/project-showcase), [Spring 2021](https://neu-se.github.io/CS4530-CS5500-Spring-2021/project-showcase)) highlight select student projects.

![Covey.Town Architecture](docs/covey-town-architecture.png)

The figure above depicts the high-level architecture of Covey.Town.
The frontend client (in the `frontend` directory of this repository) uses the [PhaserJS Game Library](https://phaser.io) to create a 2D game interface, using tilemaps and sprites.
The frontend implements video chat with the [Agora Web SDK](https://www.npmjs.com/package/agora-rtc-sdk-ng) (`frontend/src/classes/video/VideoCallController.ts`); it used Twilio Programmable Video until Nov 2026. The chat window and a few other screens still come from [Twilio's React Starter App](https://github.com/twilio/twilio-video-app-react), which is packaged and reused under the Apache License, 2.0.

A backend service (in the `townService` directory) implements the application logic: tracking which "towns" are available to be joined, and the state of each of those towns.

## Running this app locally

Running the application locally entails running both the backend service and a frontend.

### Setting up the backend

Video chat needs an Agora project. To create one and configure your local environment:

1. Sign in to the [Agora Console](https://console.agora.io/) and create a project with an App Certificate (the secured mode, with tokens).
2. Copy the project's App ID and App Certificate.
3. Create a `.env` file in the `townService` directory (`townService/.env.example` shows the format), setting the values as follows:

| Config Value            | Description                                                                 |
| ----------------------- | --------------------------------------------------------------------------- |
| `AGORA_APP_ID`          | The project's App ID. Without it the towns work, but video is turned off.    |
| `AGORA_APP_CERTIFICATE` | The project's App Certificate. It never leaves the server: the townService uses it to sign a token for each player, valid for that player in that town only. Leave it empty only for a project in testing mode (no tokens). |

Every town is one Agora channel named after the town ID, and every player joins it under their player ID.
Each browser receives audio and video only from the players it may hear (`TownController.nearbyPlayers`).

### Starting the backend

Once your backend is configured, you can start it by running `npm start` in the `townService` directory (the first time you run it, you will also need to run `npm install`).
The backend will automatically restart if you change any of the files in the `townService/src` directory.

### Configuring the frontend

Create a `.env` file in the `frontend` directory, with the line: `NEXT_PUBLIC_TOWNS_SERVICE_URL=http://localhost:8081` (if you deploy the towns service to another location, put that location here instead)

For ease of debugging, you might also set the environmental variable `NEXT_PUBLIC_TOWN_DEV_MODE=true`. When set to `true`, the frontend will
automatically connect to the town with the friendly name "DEBUG_TOWN" (creating one if needed), and will *not* start the video call. This is useful if you want to quickly test changes to the frontend (reloading the page and re-acquiring video devices can be much slower than re-loading without video).

### Running the frontend

In the `frontend` directory, run `npm start` (again, you'll need to run `npm install` the very first time). After several moments (or minutes, depending on the speed of your machine), a browser will open with the frontend running locally.
The frontend will automatically re-compile and reload in your browser if you change any files in the `frontend/src` directory.