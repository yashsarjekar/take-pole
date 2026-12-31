# Take Pole

A browser racing game on real circuit layouts (Monza, Silverstone, Spa, Suzuka, Interlagos, Yas Marina). Set a lap at Monza, qualify, then challenge for the World No. 1 spot. It is free. Or race a full 22-car grid, alone or with friends by link, or watch a race as a TV-style broadcast.

    npm install
    npm start        # http://localhost:4180
    npm run lan      # same, but people on your Wi-Fi can join
    npm run stats    # visits, games, and how the player test is going
    npm run stats:live   # the same for the game on the web (needs the Railway login)
    npm run backup       # save the live players' records in backups/ on this computer (never in GitHub)
    npm run shade        # after changing the shape of a car: remake public/shade.json
    npm run driver       # after changing tools/driver.mjs: resculpt the hands, sleeves and legs in the cockpit (public/driver.bin)
    npm run body         # after changing tools/body.mjs or public/skeleton.js: remake public/body.bin, the body all people share
    npm test

Needs PostgreSQL running, with an empty database called `takepole` (`createdb takepole`). Another address: `DATABASE_URL=postgresql://...`. `DB=some-file.json` uses a plain file instead, for quick tests. The first start copies an existing `data/db.json` into Postgres once and leaves the file alone.

## How the No. 1 spot changes hands
1. Practice is free and unlimited.
2. Get within 107% of the No. 1 lap to qualify.
3. Challenge the No. 1 ghost as often as you like, free. The prize is the title, never cash.
4. A strictly faster clean lap takes the spot. Ties stay with the holder.

## Counting visits and games
`npm run stats` also shows, for each day, visits, different browsers, new ones, practice sessions, grid races, friend races, No. 1 runs, reaction tests, accounts made and deleted, and which pages people open. A visit is one browser tab. `public/count.js` reports them and `server/game.js` keeps totals only (`meta.daily` in Postgres). Nothing shows them on the site. Counting started with this version, so earlier visits are not in it.

## Counting the player test
"Where people leave" shows how many visits got as far as a loaded game, a first drive and a full lap, and how long loading took.

`npm run stats` shows, for each starting day, how many new players came, finished a lap, came back the next day, and had a friend join their race. The browser remembers what it has reported (`localStorage.seen`); the server keeps only totals, never who. One person on two devices counts twice.

## Accounts and racing friends
- Accounts are a driver name and a password (stored only as a scrypt hash). New accounts also give an email. It is private, only its shape is checked, and nothing is sent yet: confirming addresses and resetting passwords need a mail service.
- "Delete account" on the menu asks for the password and then removes the player, log-ins, email, laps, records, face picture and time as No. 1 for good. No. 1 goes back to the last holder who is left.
- "Race friends" makes a room with a 6-character code: `/#race=CODE`. The host picks circuit, laps, weather and grid size; computer drivers fill the empty places. The race starts when everyone is ready. Up to 6 people, 22 cars.
- `server/rooms.js` runs the race 60 times a second and decides everything. `public/net.js` runs the same physics ahead of it, so your own car reacts at once, and corrects itself when the server disagrees.
- Races are held in memory: restarting the server ends them. Accounts, looks, laps, records and wins are kept in Postgres (`server/store.js`). Only one server may use a database at a time. Players deleted with a database app disappear from the game within about 5 seconds; anything else changed by hand needs a restart.
- To play over the internet the game must be hosted online behind HTTPS. `npm run lan` is plain HTTP, so use it only on a Wi-Fi you trust.

## Racing the grid
- `shared/race.js` holds the rules: tyres (Soft, Medium, Hard, Intermediate, Wet), wear, rain, pit stops, finishing order. `shared/ai.js` drives the computer cars. Both run the same in the browser and on the server.
- P asks for a pit stop, Q picks the next tyres, I shows telemetry, G switches the timing tower between gap ahead and gap to the leader.
- Pace names: Rookie, Club, Pro, Ace. At Monza they lap in about 117, 109, 104 and 101 seconds.
- After the flag `public/ceremony.js` shows the winner climbing out and the podium. Space skips it.

## Broadcast
- "Watch as a broadcast" runs a race of computer drivers. Keys 1 to 6 pick Director, Trackside, Helicopter, Kerb, On board, Pit lane; arrows change driver; X opens multi-view. `public/tv.js` has the cameras, `public/broadcast.js` the graphics.
- Team radio (`public/radio.js`) is written lines, triggered by what happens in the race and read by the browser's own speech voices. They are not recordings.

## Driver and car
- `public/garage.js` is the editor, `public/people.js` builds the people, `public/fleet.js` makes light copies of the cars for the full grid.
- Face from a photo: `public/head.js` runs Google's MediaPipe Face Landmarker in the player's browser. It finds the face, turns it straight, uses 468 of the points as the front of a 3D head and grows the skull, ears, neck and hair around it. The full photo is never uploaded. A 360 x 480 face picture with the points added to the end is saved; `server/face.js` checks both and cuts out hidden details. Removing it deletes it. Faces saved before this still show as flat pictures.
- Hair from the same photo: `public/hair.js` runs MediaPipe Hair Segmenter (`public/ai/hair_segmenter.tflite`, 0.8 MB), also in the browser. It keeps a small outline, three colours and how curly the hair looks, and grows a 3D hairstyle from that. The front follows the photo; the sides and back are a guess, because no photo shows them. "Like my photo" in the editor uses it.
- The MediaPipe library tries to report its use to Google. The `connect-src 'self'` rule in `server/server.js` blocks that; keep it.
- The model (`public/ai/face_landmarker.task`, 3.8 MB) and the 14 MB engine load only when someone adds a photo. `tools/face-mesh.mjs` makes `public/facemesh.js`.

## Talking while racing
- Voice (`public/voice.js`) goes straight between players' browsers (WebRTC). Where two networks refuse a direct link (common on mobile data), the sound goes through our server with the race data after about 2.5 seconds (`public/codec.js`, `public/voice-worklet.js`; about 11 KB/s for each listener while someone speaks). It is passed on at once and never stored. Microphones start off; V switches yours, and each friend can be muted in the lobby.
- Browsers allow a microphone only on https or localhost, so on a plain Wi-Fi link friends can listen and type but not speak.
- Connected players' browsers learn each other's internet address, which is normal for direct voice calls. `VOICE_ICE` sets the helper servers (JSON); the default is Cloudflare's free STUN. No paid TURN relay is needed.
- Messages (T while racing) are kept in memory only, last 30 per room.

## Circuits and sound
- `shared/circuits.js` lists the circuits. Monza's surroundings come from map data; the others have real road shape and width, but `public/scenery.js` places their stands, trees and buildings. They are flat apart from Suzuka's bridge.
- To add a circuit: put its data in `shared/tracks/`, add a line to `shared/circuits.js`, and run `npm test`.
- `public/engine.js` computes the engine, crash and tyre sounds with maths; there are no recordings. `public/audio.js` mixes them.
- `public/ambient.js` computes everything around the car the same way: grandstands, rain, spray, wheel guns, the podium. It runs in a worker, so the picture never waits for it. `surround()` in `public/main.js` decides what is heard; `test/sound.test.js` measures the sounds.

## Difficulty
- Driving help (Full / Some / None) blends the player's inputs with the racing line in `shared/assist.js`. It runs before inputs are recorded, so laps are verified exactly the same way.
- `node tools/human-test.mjs` drives laps with a rough model of keyboard players (late reactions, wobbly aim). Use it to compare settings; it is not a substitute for real players.
- `node train/rivals.js` picks the slower AI rivals and THE MACHINE's opening lap from the AI's training history.

## How it works
- `shared/sim.js`: deterministic physics. A lap is just its input bytes; the server re-drives it, so times cannot be faked.
- `train/`: a neural driver learns by evolution strategies, is distilled into a much smaller network, then quantised to int8 (`npm run train`, then `node train/compress.js`). Results: `models/report.json`.
- `tools/`: import the track and its surroundings from open data.

## Pages for search engines
- `/`, `/f1-reaction-test`, `/race-with-friends`, `/circuits` and `/racing-words`. The words of the last four are in `tools/pages.mjs`; run `node tools/pages.mjs` after changing them. The home page text is in `public/index.html` (`#about`).
- `server/server.js` makes `/sitemap.xml` and `/robots.txt`, and writes the site's address into every page. The address is `SITE` in the `Dockerfile`; visitors of its www. twin are sent there.
- The game is not an official Formula 1 product. Keep "F1-style" and "unofficial" on the pages, and keep F1 out of the domain name.

## Putting it online (Railway)
- Live at https://takepole.tech (also https://take-pole-production.up.railway.app; game and Postgres, both in Singapore). Every push to `main` on GitHub deploys by itself and ends races that are on.
- The `Dockerfile` builds it. It sets `HOSTED=1`: listen to the outside, trust the proxy's `X-Real-IP` and `X-Forwarded-Host`, and wait for the old version to let go of the database during an update. Never set it on a server without such a proxy.
- Needs a Postgres service, and `DATABASE_URL=${{Postgres.DATABASE_URL}}` on the game's service. Health check path: `/health`.
- Exactly one copy (replica), never put to sleep: races live in memory. An update ends races that are on.
- `.railwayignore` and `.dockerignore` keep `data/` (old player records) and the tests off the host. Records on this Mac are not copied online.
- One 22-car race used about 4% of one M1 core. A first visit downloads about 3.4 MB, plus about 8 MB the first time somebody adds a photo.

## Before going public
- Add a privacy notice. Backups: run `npm run backup` often; restore into an empty database with `DATABASE_URL=... npm run backup -- restore backups/<file>`.
- Face pictures are personal data: add a way to report one, a privacy notice, and an age rule.
- Input replay stops fake times, not bots: a program could still drive a legal lap. Review suspicious No. 1 laps.
- Get legal advice on names, and trademarks.

## Credits
Track geometry (all circuits): [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database), LGPL-3.0. Monza surroundings: © OpenStreetMap contributors, ODbL. Sky and grass photos: [Poly Haven](https://polyhaven.com) (`kloofendal_48d_partly_cloudy_puresky`, `leafy_grass`), CC0, prepared with `tools/prepare-textures.mjs`. Road, wall, roof and bark photos: Poly Haven (`asphalt_track`, `concrete_wall_008`, `white_plaster_02`, `painted_plaster_wall`, `corrugated_iron_02`, `clay_roof_tiles_02`, `bark_brown_02`), CC0, prepared with `tools/prepare-buildings.mjs`. Cockpit materials: [ambientCG](https://ambientcg.com) (`Fabric004`, `Rubber004`, `Fingerprints002`) and Poly Haven (`scuba_suede`, `leather_white`, `stretch_poplin`), CC0, prepared with `tools/prepare-cockpit.mjs`. 3D engine: three.js, MIT. Face finder, its model and face mesh: Google MediaPipe, Apache-2.0. Not affiliated with Formula 1, the FIA or any circuit.

## Look of the game
- `Picture` in `public/fx.js` draws every frame: scene, cockpit, motion blur, glow, finish. If a computer is slow, the size drops step by step, never below 1 pixel per screen pixel on sharp displays; after that edge smoothing and glow go.
- Car paint writes alpha 0 as a mark for the motion blur, so the canvas must stay opaque (`alpha: false`), or the car turns black.
- Test in a real browser window too: headless Chrome hid that fault.
- Full screen: the corner button or F. iPhone browsers do not allow it; there, use Share > Add to Home Screen.
- Cameras: driver's seat (default), behind, roof, nose. Press C to change.
- `public/brands.js` holds every team, sponsor and logo. All are invented; no real racing team or company is shown. Names were picked because their .com address was unregistered on 24 Dec 2026, which is not a trademark check.
- `public/pits.js` builds the eleven team garages and the trackside panels. The car's paint is in `livery()` in `public/car.js`.
