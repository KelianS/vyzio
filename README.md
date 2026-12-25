# Vyzio

> **Your home watches. Your footage stays home.**

[![CI](https://github.com/KelianS/vyzio/actions/workflows/ci.yml/badge.svg)](https://github.com/KelianS/vyzio/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue.svg)](LICENSE)
[![Backend coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FKelianS%2Fvyzio%2Fbadges%2Fbadge-coverage-backend.json)](https://github.com/KelianS/vyzio/actions/workflows/ci.yml)
[![Frontend coverage](https://img.shields.io/endpoint?url=https%3A%2F%2Fraw.githubusercontent.com%2FKelianS%2Fvyzio%2Fbadges%2Fbadge-coverage-frontend.json)](https://github.com/KelianS/vyzio/actions/workflows/ci.yml)

Self-hosted home video surveillance for people who do not want to become network administrators. Vyzio
finds the cameras on your network, recognises the people who live there, and sends only the
notifications that matter. No cloud account, no subscription, and nothing leaves your network unless
you choose to send it.

<p>
  <img src="docs/assets/hub.jpg" width="240" alt="Home screen: the cameras, one cut by its schedule, the Silence button, and the detections and notifications tiles">
  <img src="docs/assets/live.jpg" width="240" alt="Camera view: the live picture, its round steering pad and saved positions">
  <img src="docs/assets/history.jpg" width="240" alt="Detections: the latest clip playing on top, the others grouped by day, each one correctable">
</p>

<details>
<summary>More screens: adding a camera, the camera list, known people</summary>
<p>
  <img src="docs/assets/onboarding-1.png" width="240" alt="Add a camera: search the network, or type the address">
  <img src="docs/assets/onboarding-2.png" width="240" alt="One camera found on the network, ready to add">
  <img src="docs/assets/onboarding-3.png" width="240" alt="Only its name and its account are asked">
  <img src="docs/assets/cameras.png" width="240" alt="Camera list, each with its status mark">
  <img src="docs/assets/people.png" width="240" alt="Known people, and what Vyzio does when it recognises them">
</p>
</details>

## One interface for every camera

Many low-cost cameras give full control only to their vendor's app, so each brand adds one more app
or integration. Vyzio talks to them directly on the home network, in their own protocol where the open
standards fall short, and brings them to the same screen:

- **DVRIP**, for ICSee and XMEye cameras (Xiongmai firmware, sold under many brand names). Video,
  movement, saved positions and image settings, even on models that offer neither RTSP nor ONVIF.
- **V380**, for V380 PRO cameras. Movement in small steps and saved positions, where their
  ONVIF turns the camera for up to three seconds and cannot be stopped.
- **ONVIF and RTSP**, the open standards, for the other brands, TP-Link Tapo included. Video,
  movement, saved positions and image settings, as far as the camera offers them.

Whatever the protocol, privacy mode stops the recording, and a motorised camera can also turn away.

## What it does

- **Guided setup.** Network discovery finds the cameras, and no configuration file is written by hand.
- **Weekly schedules.** Cameras are cut and notifications silenced at the hours you choose.
- **Local person recognition.** Faces are matched on your machine, and a detection names who was seen.
- **Notifications worth reading.** You choose which people, which cameras and which channel.
- **Local recording, offline first.** Clips stay on your disk, and only notifications need internet.

## Where it fits

The goal is that someone with no technical background can run their own cameras. Ideally it is as
simple as a home NAS: a box they plug in, an app they pick from its store, and one interface, with no
Linux or Docker in sight.

Open-source projects already do part of that work well: Vyzio builds on them and does not compete
with them ([SPECS](docs/SPECS.md), in French).

- **[Frigate](https://frigate.video/) analyses and records the video.** Vyzio adds the camera
  setup and control, and an interface a household can read, so you never have to open Frigate. When
  something is missing in Frigate itself, improving it comes before keeping a separate version here.
- **[Home Assistant](https://www.home-assistant.io/) runs the rest of the home, if you use it.**
  Scenarios between devices, such as a light that comes on when a camera sees someone, belong there.
  Vyzio works fully without it. Connecting Vyzio to Home Assistant is not delivered yet
  ([#52](https://github.com/KelianS/vyzio/issues/52)).

## Quick start

Linux with Docker Engine 25+ and Compose v2. At least 4 CPU cores, 4 GB of RAM and 32 GB of disk;
better 6 cores, 8 GB, and 500 GB or more for a long history. Past two or three cameras, a GPU or an
NPU makes a large difference.

```bash
curl -O https://raw.githubusercontent.com/KelianS/vyzio/main/compose.yml
curl -o .env https://raw.githubusercontent.com/KelianS/vyzio/main/.env.example
# Adjust .env: release, data folder, port, time zone, networks searched for cameras
docker compose up -d
```

Open `http://<SERVER_IP>:8080` and choose a password. The rest is set up from the interface.

- **Update:** `docker compose pull`, then `docker compose up -d`. If `.env` pins a release number, set
  the new one first.
- **Forgotten password:** `docker compose exec vyzio-api dotnet Vyzio.Api.dll reset-password` removes
  it and closes every session. Cameras, settings and history are kept. Anyone on the local network can
  then set the new one for a limited time, so run it when you are ready to type it.

Read [`SECURITY.md`](SECURITY.md) before deploying: on the home network, the interface is served over plain
HTTP, by design, and access from outside the home is not delivered yet.

## Under the hood

- **Backend:** .NET 10, EF Core and SQLite. **Frontend:** React 19, TypeScript and Vite. **Video:**
  Frigate. Everything runs under Docker Compose.
- **Architecture:** clean architecture in vertical slices, the same on both sides. The system is
  described in [`docs/SAD.md`](docs/SAD.md), and each structural decision, with the options it
  rejected, in [`docs/adr/`](docs/adr/).
- **Camera protocols:** DVRIP, V380, ONVIF and RTSP each have contract tests that replay exchanges
  captured from real cameras, and what each model was measured to do is in [`docs/hardware/`](docs/hardware/).
- **Quality:** xUnit, Vitest and Playwright, with security scans on every code change.

Vyzio is in active development (`0.x`): a screen can still move between two releases. The plan is in
the [issues](https://github.com/KelianS/vyzio/issues). To take part, start with
[`CONTRIBUTING.md`](CONTRIBUTING.md) and the [code of conduct](CODE_OF_CONDUCT.md). Report a security
flaw privately, as [`SECURITY.md`](SECURITY.md) says.

License: [AGPL-3.0](LICENSE), with no support commitment.
