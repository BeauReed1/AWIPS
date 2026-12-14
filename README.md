# AWIPS II — NWS Forecaster Desktop (Training Simulation)

Upload the whole awips_v5 folder to your web host (for example the htdocs
folder on InfinityFree). Open the site address in a browser, not the file on
your computer. The Training library will not load from a local file.

Files:
- index.html, login.html (sign-in: NWS / Admin321), pc.html (the desktop)
- training/ — the Training library shown in File Manager
  - files.json — the list of files (name and type: "txt" or "pdf")
  - *.txt — training guides (opened read-only in Notepad)
  - *.pdf — PDFs (open in a new browser tab)

Adding a training file:
1. Upload the .txt or .pdf into the training/ folder with your host's file manager.
2. Add one line to files.json, for example:
   { "name": "PDS_Watch_Procedures.pdf", "type": "pdf" }
3. Reload the site. The file appears in File Manager > Training.

WarnGen: choose a product, draw a box (at least 3 points), choose basis and
threat, then Create Text and Transmit. Warnings are scored against the
storms inside the box at the moment you transmit.

---

## What changed in this version

Fixes
- Student mode now works. pc.html loads student-client.js, so a class's messages and the lock screen reach student desktops.
- The "Standalone" button on the mode chooser (index.html) now opens login.html. It pointed to ../login.html, outside the site folder.
- WarnGen bulletins no longer print "UNTIL 1234Z UTC" (double time-zone label).
- files.json (the fallback list used when index.php is unavailable) now includes "WarnGen and AWIPS Training.pdf" and the aefb1390... PDF.

New radar tools (AWIPS tab, Radar)
- 🔍 Probe: click anywhere on the map to read the reflectivity bin (dBZ), the Doppler velocity (kt, inbound or outbound), range and azimuth from KTLX, approximate beam center height, the nearest town, and whether the point is inside a warned polygon.
- 📏 Measure: click two points for distance (km and nm) and bearing.
- ⏮ Back: step to the previous radar frame.
- Keyboard: ← and → step frames, Space plays or pauses, P starts Probe, M starts Measure, Esc exits a tool.

New apps (Start menu and desktop)
- 🎓 Training Quiz: 10 questions drawn from the training guides and the scoring rules, with explanations.
- 📐 Ops Reference & Converter: unit converter (mph, kt, km/h, m/s, in, mm, cm, ft, mi, km, inHg, hPa, mb, °F, °C) and a warning criteria and hail size reference.

Notes
- Probe and Measure work only in the radar tab. Keyboard shortcuts work only while the AWIPS window is focused.
- New code lives in enhancements.js and loads after pc.html, so the original files stay easy to diff.


## Instructor page (v3)
- Live stats: students, online, locked, and a class timer.
- Roster: search, filter (online, offline, locked), multi-select, and per-student Message, Lock, Unlock, and Remove.
- Class messages: free text, quick presets (Quiet, Break, Start drill, Review, Praise), and Lock or Unlock all.
- Timer: students see a live countdown. Stop it from the same panel.
- Scenario: send a scenario name to students. Switching the simulator itself is not built yet.
- Activity log: the last 50 commands sent, with recipients.
- Tools: copy join link, print a code sheet, export roster as CSV, pause auto-refresh, end class.
- Backend: new api.php actions `history` and `remove`, plus a `timer` command type. Students' desktops show the timer and scenario notices.

## Sample radar scenarios (v4)
Six training days live in scenarios.js. Each is a set of storms with a hidden true type (TOR, SVR, or NONE), so scoring adapts automatically.
- Mixed Storm Day (intermediate): the default day.
- OKC Supercell Drill (beginner): one tornadic supercell and a pulse cell.
- Bow Echo Drill (beginner): wind damage with no rotation. A TOR here is an over-warning.
- QLCS Tornado Drill (intermediate): a line with a spin-up in the middle.
- Tornado Outbreak (advanced): four tornadic supercells and one wind cell.
- False Alarm Trap (advanced): mostly pulse cells. Warning everything costs points.

Load one from the desktop app 🗺️ Radar Scenarios (this restarts the simulation), or have the instructor send one from the instructor page. Students' desktops restart with it after a 5-second notice.

## Sign-in and saved progress (v5)
- Opening the desktop (pc.html) requires an Auth0 sign-in. Students and standalone users both sign in.
- After sign-in, the user's saved scores, notes, documents, settings, and stickies load from the database. They save automatically every 10 seconds and when the page closes.
- Each user's data is stored under their Auth0 ID in the `user_progress` table.

Setup checklist
1. Run schema_progress.sql once in phpMyAdmin on your InfinityFree database.
2. In the Auth0 dashboard, under your application's settings, add your pc.html address to Allowed Callback URLs, Allowed Logout URLs, and Allowed Web Origins (origin only). Example: https://yoursite.infinityfreeapp.com/awips_v5/pc.html
3. Rotate your database password, since it's still in config.php.
4. Test sign-in in a private browser window first.

Notes
- The first time someone signs in on a browser, saved data from the server overwrites that browser's local copy.
- If sign-in works but saving fails, your host may be dropping the Authorization header. Add this line to .htaccess in the site folder: RewriteEngine On and RewriteRule .* - [E=HTTP_AUTHORIZATION:%{HTTP:Authorization}]
- The instructor page is not behind sign-in yet. It still uses class codes.

## Sign-in folder (v6)
Sign-in now lives in the auth/ folder.
- auth/index.html is the sign-in page (sign in, create an account, sign out).
- auth/gate.js protects the desktop. Anyone opening the standalone or student desktop who is not signed in goes to the sign-in page. After signing in, they return to the page they asked for.
- login.html now just forwards to auth/index.html, so old links still work.

Auth0 settings (update these, replacing any older URLs)
- Allowed Callback URLs: https://yoursite.infinityfreeapp.com/awips_v5/auth/index.html
- Allowed Logout URLs: the same address
- Allowed Web Origins: https://yoursite.infinityfreeapp.com
Only the sign-in page needs to be listed. pc.html no longer talks to Auth0 directly.

## Live screens, generous scoring (v7)
Scoring
- Start score 60 (was 50). Correct warnings earn +8, a near-miss with partial credit earns +5 (the storm was warned with the wrong type), and misses cost less.
- A clean run with no false alarms earns +5.
- Grades: A 88+, B 78+, C 68+, D 58+.

Live simulator screens
- Each student's desktop sends a picture of the simulator window (not the whole screen) every 15 seconds, along with its last score and scenario. Students see a small notice that their instructor can view it.
- The instructor page shows the latest picture for each student, marks them live or idle, shows scores, and lets you click a picture to enlarge it. It also shows the class average and exports scores as CSV.

Setup
1. Run schema_snapshots.sql once in phpMyAdmin.
2. Live pictures use html2canvas from cdnjs. Tell your students this is how the live view works.

## Grades and remote control (v8)
Grades
- Each student's desktop sends its latest grade and their last 10 attempts with their live picture.
- The instructor page shows a Student grades table: latest score, letter grade, best score, number of attempts, last attempt, and scenario. It also shows the class grade distribution.

Remote control
- Per student (on each live picture): Refresh picture, Close windows, Restart.
- For selected students (Remote control card): open any app (awips, notepad, obs, clock, calc, stickies, scores, browser, scenarios, quiz, reference), close all windows, request a picture, or restart the simulation.
- Students see a banner before a restart. The restart reloads their simulator, which resets the current run.

Setup
- Run schema_control.sql once in phpMyAdmin. It adds the grade and history columns.

## Live screen viewer (v9)
- Instructor page: each student has a View screen button. It opens screen.html?id=STUDENT_ID in a new tab.
- The viewer shows that student's simulator window and refreshes about every 2.5 seconds while it's open.
- Students' desktops send pictures every 2.5 seconds only while they're being watched, and every 15 seconds otherwise. Students see a notice while they're watched.
- The watch stops about 12 seconds after the viewer closes.

Setup
- Run schema_screen.sql once in phpMyAdmin. It adds the watch column to the students table.

## Viewer controls (v10)
The screen viewer now has an instructor toolbar for the student on screen:
- Switch to another student, without going back to the roster.
- Open any simulator app, close all windows, or request a fresh picture.
- Send a message, lock or unlock the screen, or restart the simulator.
